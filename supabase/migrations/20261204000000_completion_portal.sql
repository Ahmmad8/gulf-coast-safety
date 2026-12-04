-- Employee Safety Briefing Completion Portal (gcsafetygroup.com/complete).
-- One QR per safety category (/complete?briefing=FALL001). The company access code decides which company a record
-- belongs to. Records are written only by the portal server function (service role). GCSG admins
-- (profiles.is_admin) see every record; a company's safety admins see only their own company's.
-- A record shows a submitted completion and knowledge check. It does not prove the full video was
-- watched and is not an OSHA certification.

create table public.portal_companies (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0),
  admin_emails text[] not null default '{}', -- lowercase; who receives records and may sign in to the company report
  require_employee_id boolean not null default false,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- Kept apart from portal_companies so no browser role can ever read a hash. No policies: server only.
create table public.portal_company_codes (
  company_id uuid primary key references public.portal_companies(id) on delete cascade,
  code_hash text not null unique  -- sha256 hex of the normalized access code; the code itself is never stored
);

-- One row per SAFETY CATEGORY (Fall Protection, Electrical, Confined Space...). Every video in a
-- category shares the category's one QR (/complete?briefing=FALL001) and its one Knowledge Check.
-- Id format: category letters plus 3 digits (FALL001, CONF001, TRENCH001). Ids are permanent.
create table public.portal_briefings (
  id text primary key check (id ~ '^[A-Z]{2,10}[0-9]{3}$'),
  title text not null check (length(trim(title)) > 0),
  title_es text,
  category text not null check (length(trim(category)) > 0),
  created_at timestamptz not null default now()
);

-- A quiz is exactly 5 questions with 3 choices and one correct answer (index 0, 1 or 2).
create function public.portal_valid_quiz(q jsonb) returns boolean language plpgsql immutable as $$
declare e jsonb;
begin
  if jsonb_typeof(q) <> 'array' or jsonb_array_length(q) <> 5 then return false; end if;
  for e in select * from jsonb_array_elements(q) loop
    if jsonb_typeof(e->'q') <> 'string' or length(trim(e->>'q')) = 0
       or jsonb_typeof(e->'choices') <> 'array' or jsonb_array_length(e->'choices') <> 3
       or exists (select 1 from jsonb_array_elements(e->'choices') c where jsonb_typeof(c) <> 'string' or length(trim(c #>> '{}')) = 0)
       or jsonb_typeof(e->'answer') <> 'number' or (e->>'answer') not in ('0','1','2')
       or (e ? 'choices_es' and (jsonb_typeof(e->'choices_es') <> 'array' or jsonb_array_length(e->'choices_es') <> 3)) then
      return false;
    end if;
  end loop;
  return true;
end $$;

-- Every quiz version is kept. Only one version per briefing is published at a time; records keep the
-- version number they were taken on. Drafts never reach employees. Publishing is GCSG's decision.
create table public.portal_briefing_versions (
  briefing_id text not null references public.portal_briefings(id),
  version int not null check (version > 0),
  script text,                                   -- approved final script or transcript the questions come from
  -- [{"q":"...","q_es":"...","choices":["a","b","c"],"choices_es":["a","b","c"],"answer":0}, x5]
  questions jsonb not null check (public.portal_valid_quiz(questions)),
  status text not null default 'draft' check (status in ('draft','published','retired')),
  created_at timestamptz not null default now(),
  published_at timestamptz,
  published_by text,
  primary key (briefing_id, version)
);
create unique index portal_one_published on public.portal_briefing_versions (briefing_id) where status = 'published';

-- A published version's questions can never be edited (old records point at it). Make a new version instead.
create function public.portal_versions_guard() returns trigger language plpgsql as $$
begin
  if old.status <> 'draft' and (new.questions is distinct from old.questions or new.script is distinct from old.script) then
    raise exception 'published quiz versions cannot be edited; create a new version';
  end if;
  if new.status = 'published' and old.status <> 'published' then
    new.published_at := now();
  end if;
  return new;
end $$;
create trigger portal_versions_guard before update on public.portal_briefing_versions
  for each row execute function public.portal_versions_guard();


-- Videos in each category. Employees may say which they watched; that is self reported, never proof.
create table public.portal_category_videos (
  id uuid primary key default gen_random_uuid(),
  briefing_id text not null references public.portal_briefings(id),
  title text not null check (length(trim(title)) > 0),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (briefing_id, title)
);

-- Which categories each company bought. An employee can only submit for a category their company has.
create table public.portal_company_briefings (
  company_id uuid not null references public.portal_companies(id) on delete cascade,
  briefing_id text not null references public.portal_briefings(id),
  primary key (company_id, briefing_id)
);

-- Server only: a company's briefings with their published quiz (answer key included; the server strips it).
create function public.portal_company_quizzes(p_company uuid)
  returns table (id text, title text, title_es text, category text, version int, questions jsonb, videos jsonb)
  language sql stable security definer set search_path = public as $$
  select b.id, b.title, b.title_es, b.category, v.version, v.questions,
    coalesce((select jsonb_agg(jsonb_build_object('id', cv.id, 'title', cv.title) order by cv.title)
              from portal_category_videos cv where cv.briefing_id = b.id and cv.active), '[]'::jsonb)
  from portal_company_briefings cb
  join portal_briefings b on b.id = cb.briefing_id
  join portal_briefing_versions v on v.briefing_id = b.id and v.status = 'published'
  where cb.company_id = p_company
  order by b.title
$$;
revoke all on function public.portal_company_quizzes(uuid) from public, anon, authenticated;

-- Public: the title for a QR's briefing id, only once a quiz is published. No quiz content.
create function public.portal_briefing_title(p_id text)
  returns table (id text, title text, title_es text)
  language sql stable security definer set search_path = public as $$
  select b.id, b.title, b.title_es from portal_briefings b
  where b.id = upper(p_id) and exists (select 1 from portal_briefing_versions v where v.briefing_id = b.id and v.status = 'published')
$$;
revoke all on function public.portal_briefing_title(text) from public;
grant execute on function public.portal_briefing_title(text) to anon, authenticated;

-- Every quiz check and every final submission. Snapshots (company name, briefing title, version, the
-- question text and answers) keep old records readable after a quiz is edited.
create table public.portal_records (
  id uuid primary key default gen_random_uuid(),
  ref text not null unique,
  kind text not null check (kind in ('attempt','completion')),
  company_id uuid not null references public.portal_companies(id),
  company_name text not null,
  company_name_typed text,
  briefing_id text not null references public.portal_briefings(id),
  briefing_title text not null,
  briefing_version int not null,
  employee_name text not null check (length(trim(employee_name)) between 2 and 120),
  employee_id text check (employee_id is null or length(employee_id) <= 60),
  lang text not null default 'EN' check (lang in ('EN','ES')),
  videos jsonb not null default '[]'::jsonb,  -- video titles the employee SAID they watched (self reported)
  answers jsonb not null,
  score int not null,
  total int not null,
  passed boolean not null,
  acknowledged boolean not null default false,
  ack_text text,
  submitted_at timestamptz not null default now(),
  notified_at timestamptz,
  notify_error text,
  check (kind = 'attempt' or (passed and acknowledged and ack_text is not null)),
  foreign key (briefing_id, briefing_version) references public.portal_briefing_versions (briefing_id, version)
);
create index portal_records_company_time on public.portal_records (company_id, submitted_at desc);
create index portal_records_name on public.portal_records (company_id, lower(employee_name));

-- Wrong access codes, for rate limiting. Holds only a hash of the caller's IP.
create table public.portal_code_failures (
  ip_hash text not null,
  at timestamptz not null default now()
);
create index portal_code_failures_ip_time on public.portal_code_failures (ip_hash, at desc);

-- Companies whose report the signed in user may read, matched on their verified sign in email.
create function public.portal_my_company_ids() returns setof uuid
  language sql stable security definer set search_path = public as $$
  select c.id from public.portal_companies c
  join auth.users u on u.id = auth.uid()
  where c.active and lower(u.email) = any (c.admin_emails)
$$;
revoke all on function public.portal_my_company_ids() from public;
grant execute on function public.portal_my_company_ids() to anon, authenticated; -- returns nothing without a signed in user

alter table public.portal_companies enable row level security;
alter table public.portal_company_codes enable row level security;
alter table public.portal_briefings enable row level security;
alter table public.portal_briefing_versions enable row level security;
alter table public.portal_company_briefings enable row level security;
alter table public.portal_category_videos enable row level security;
alter table public.portal_records enable row level security;
alter table public.portal_code_failures enable row level security;

create policy portal_companies_admin on public.portal_companies for all using (public.is_admin()) with check (public.is_admin());
create policy portal_companies_own on public.portal_companies for select using (id in (select public.portal_my_company_ids()));
create policy portal_briefings_admin on public.portal_briefings for all using (public.is_admin()) with check (public.is_admin());
create policy portal_versions_admin on public.portal_briefing_versions for all using (public.is_admin()) with check (public.is_admin());
create policy portal_videos_admin on public.portal_category_videos for all using (public.is_admin()) with check (public.is_admin());
create policy portal_cb_admin on public.portal_company_briefings for all using (public.is_admin()) with check (public.is_admin());
create policy portal_records_admin on public.portal_records for select using (public.is_admin());
create policy portal_records_own on public.portal_records for select using (company_id in (select public.portal_my_company_ids()));
-- No insert, update or delete policies on portal_records: only the server function writes, and
-- nobody edits a submitted record from the browser. portal_company_codes and portal_code_failures
-- have no policies at all.

-- Add a company and return its new access code once. Allowed for the server (SQL editor, service
-- role) and for signed in GCSG admins; refused for everyone else. Format GCSG-XXXX-XXXX (no 0, O, 1, I or L).
create function public.portal_create_company(p_name text, p_admin_emails text[], p_require_employee_id boolean,
  p_briefings text[]) returns text
  language plpgsql security definer set search_path = public as $$
declare
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  raw text := '';
  b bytea := decode(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), 'hex');
  -- byte pairs that avoid the fixed version and variant bytes of each uuid (6, 8, 22, 24)
  idx constant int[] := array[0, 2, 4, 9, 11, 13, 16, 18];
  i int;
  cid uuid;
begin
  if auth.uid() is not null and not public.is_admin() then
    raise exception 'not allowed';
  end if;
  for i in 0..7 loop
    raw := raw || substr(alphabet, (get_byte(b, idx[i + 1]) * 256 + get_byte(b, idx[i + 1] + 1)) % length(alphabet) + 1, 1);
  end loop;
  insert into portal_companies (name, admin_emails, require_employee_id)
  values (trim(p_name),
          (select coalesce(array_agg(distinct lower(trim(e))), '{}') from unnest(p_admin_emails) e where trim(e) <> ''),
          coalesce(p_require_employee_id, false))
  returning id into cid;
  insert into portal_company_codes (company_id, code_hash) values (cid, encode(sha256(convert_to('GCSG' || raw, 'UTF8')), 'hex'));
  insert into portal_company_briefings (company_id, briefing_id) select cid, unnest(p_briefings);
  return 'GCSG-' || substr(raw, 1, 4) || '-' || substr(raw, 5, 4);
end $$;
revoke all on function public.portal_create_company(text, text[], boolean, text[]) from public, anon;
grant execute on function public.portal_create_company(text, text[], boolean, text[]) to authenticated;
