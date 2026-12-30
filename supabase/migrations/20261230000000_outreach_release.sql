-- Outreach release gate and unsubscribe. The owner approved applying this on Dec 29, 2026 for the unsubscribe test. Sending stays off.
--
-- The rule this file enforces: an email can only be released by outreach.claim_release(), and that
-- function refuses unless every condition is true at that moment. A status shown on a screen or in the
-- lead workbook is never read here as permission. Anything unknown or missing is a refusal.
--
-- The schema is private: it is not in the API's exposed schemas, every table has row level security with
-- no policies, and only service_role (the edge functions) may call the 5 entry functions.

create schema if not exists outreach;
revoke all on schema outreach from public, anon, authenticated;
grant usage on schema outreach to service_role;

create function outreach.norm(p text) returns text language sql immutable as
$$ select lower(btrim(coalesce(p, ''))) $$;

create function outreach.is_email(p text) returns boolean language sql immutable as
$$ select outreach.norm(p) ~ '^[a-z0-9._%+''-]+@[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*\.[a-z]{2,}$' $$;

-- Exactly what was approved: sender, recipient, subject, message and footer version. Changing one letter changes this.
create function outreach.digest(p_from text, p_to text, p_subject text, p_body text, p_footer text) returns text
language sql immutable as $$
  select encode(sha256(convert_to(jsonb_build_array(outreach.norm(p_from), outreach.norm(p_to), p_subject, p_body, p_footer)::text, 'UTF8')), 'hex')
$$;

-- One row. Sending starts off and stays off until the owner approves turning it on.
create table outreach.settings (
  id boolean primary key default true check (id),
  sending_on boolean not null default false,
  not_before timestamptz not null default timestamptz '2027-01-04 05:00 America/Chicago',
  ceo_uid uuid,
  postal_lines text not null default E'Gulf Coast Safety Solutions\n300 Enclave Drive, Suite 2410\nConroe, TX 77304\nCommercial advertisement',
  page_url text,       -- https page with the Unsubscribe button
  one_click_url text,  -- https address mail programs post to (RFC 8058)
  link_verified_at timestamptz,
  link_verified_by text,
  footer_version text not null default 'F1'
);
insert into outreach.settings default values;

create table outreach.senders (email text primary key check (email = outreach.norm(email)), active boolean not null default true);
insert into outreach.senders (email) values ('stacy@gcsafetygroup.com'), ('admin@getgcsafety.com');

-- The 1 shared opt out list. A row is an email address or a whole domain. It has no sender column on purpose:
-- an opt out from 1 of our mailboxes is an opt out from all of them.
create table outreach.suppression (
  who text primary key check (who = outreach.norm(who) and who <> ''),
  reason text not null check (reason in ('unsubscribed', 'bounced', 'complained', 'do_not_contact')),
  source text not null,
  at timestamptz not null default now()
);

create table outreach.recipients (
  email text primary key check (email = outreach.norm(email) and outreach.is_email(email)),
  lead_ref text not null unique,
  organization text not null,
  contact_confirmed boolean not null default false,
  fit_confirmed boolean not null default false,
  mailbox_status text not null default 'unknown',  -- only 'valid' passes
  open_hold text,                                   -- a written reason, or null when nothing is on hold
  checked_at timestamptz,
  created_at timestamptz not null default now()
);

create table outreach.prior_contact (
  email text not null check (email = outreach.norm(email)),
  mailbox text not null,
  at timestamptz not null,
  proof text not null,
  primary key (email, mailbox, at)
);

-- Only the fingerprint of a token is kept. The token itself exists only inside that person's email.
create table outreach.tokens (
  token_hash text primary key check (token_hash ~ '^[0-9a-f]{64}$'),
  email text not null check (email = outreach.norm(email)),
  created_at timestamptz not null default now()
);

create table outreach.drafts (
  id uuid primary key default gen_random_uuid(),
  lead_ref text not null,
  created_at timestamptz not null default now()
);

create table outreach.draft_versions (
  draft_id uuid not null references outreach.drafts,
  version int not null check (version > 0),
  from_email text not null,
  to_email text not null,
  subject text not null,
  body text not null,
  footer_version text not null,
  digest text not null,
  author text not null,
  created_at timestamptz not null default now(),
  primary key (draft_id, version)
);

create table outreach.decisions (
  id bigint generated always as identity primary key,
  draft_id uuid not null,
  version int not null,
  digest text not null,
  decision text not null check (decision in ('approved', 'declined')),
  decided_by uuid not null,
  at timestamptz not null default now(),
  foreign key (draft_id, version) references outreach.draft_versions
);

create table outreach.releases (
  id uuid primary key default gen_random_uuid(),
  draft_id uuid not null,
  version int not null,
  to_email text not null,
  state text not null check (state in ('claimed', 'sent', 'failed')),
  at timestamptz not null default now(),
  done_at timestamptz,
  provider_id text,
  foreign key (draft_id, version) references outreach.draft_versions
);
-- A person can be claimed or sent to once. A failed try has to be looked at by a person before another one.
create unique index releases_one_per_person on outreach.releases (to_email);
create unique index releases_one_per_draft on outreach.releases (draft_id);

create table outreach.audit (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  kind text not null,
  subject_ref text,
  detail jsonb not null default '{}'::jsonb
);

-- History is only ever added to.
create function outreach.no_rewrite() returns trigger language plpgsql as
$$ begin raise exception 'outreach history can not be changed or removed' using errcode = '42501'; end $$;
create trigger keep_audit before update or delete or truncate on outreach.audit for each statement execute function outreach.no_rewrite();
create trigger keep_decisions before update or delete or truncate on outreach.decisions for each statement execute function outreach.no_rewrite();
create trigger keep_versions before update or delete or truncate on outreach.draft_versions for each statement execute function outreach.no_rewrite();
create trigger keep_suppression before update or delete or truncate on outreach.suppression for each statement execute function outreach.no_rewrite();

create function outreach.is_suppressed(p_email text) returns boolean language sql stable as $$
  select exists (select 1 from outreach.suppression
    where who in (outreach.norm(p_email), split_part(outreach.norm(p_email), '@', 2)))
$$;

-- Future imports: someone who opted out can not be loaded again.
create function outreach.stop_suppressed_import() returns trigger language plpgsql as $$
begin
  if outreach.is_suppressed(new.email) then
    raise exception 'this address opted out and can not be imported' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger import_check before insert or update of email on outreach.recipients
  for each row execute function outreach.stop_suppressed_import();

-- ENTRY 1. Save a draft or a new version of it. A new version never carries the old approval.
create function outreach.save_version(p_draft uuid, p_lead text, p_from text, p_to text, p_subject text, p_body text, p_author text)
returns table (draft_id uuid, version int, digest text) language plpgsql as $$
#variable_conflict use_column
declare d uuid := p_draft; v int; f text; g text;
begin
  select footer_version into f from outreach.settings;
  if d is null then
    insert into outreach.drafts (lead_ref) values (p_lead) returning id into d;
  else
    perform 1 from outreach.drafts where id = d for update;
    if not found then raise exception 'no such draft'; end if;
  end if;
  select coalesce(max(x.version), 0) + 1 into v from outreach.draft_versions x where x.draft_id = d;
  g := outreach.digest(p_from, p_to, p_subject, p_body, f);
  insert into outreach.draft_versions values (d, v, outreach.norm(p_from), outreach.norm(p_to), p_subject, p_body, f, g, p_author);
  insert into outreach.audit (kind, subject_ref, detail) values ('version', d::text, jsonb_build_object('version', v, 'digest', g, 'author', p_author));
  return query select d, v, g;
end $$;

-- ENTRY 2. The CEO's decision on 1 exact version. p_uid comes from the verified sign in, never from the request body.
create function outreach.decide(p_draft uuid, p_version int, p_digest text, p_decision text, p_uid uuid)
returns text language plpgsql as $$
declare ceo uuid; cur record;
begin
  select ceo_uid into ceo from outreach.settings;
  if ceo is null or p_uid is null or p_uid <> ceo then
    insert into outreach.audit (kind, subject_ref, detail) values ('decision_refused', p_draft::text, jsonb_build_object('why', 'not the CEO'));
    return 'not_ceo';
  end if;
  perform 1 from outreach.drafts where id = p_draft for update;
  select * into cur from outreach.draft_versions x where x.draft_id = p_draft order by x.version desc limit 1;
  if cur is null or cur.version <> p_version or cur.digest <> p_digest then return 'stale'; end if;
  insert into outreach.decisions (draft_id, version, digest, decision, decided_by) values (p_draft, p_version, p_digest, p_decision, p_uid);
  insert into outreach.audit (kind, subject_ref, detail) values (p_decision, p_draft::text, jsonb_build_object('version', p_version, 'digest', p_digest));
  return p_decision;
end $$;

-- Every reason this email can not go right now. Empty means it can.
create function outreach.release_blocks(p_draft uuid, p_version int, p_from text, p_now timestamptz default now())
returns text[] language plpgsql stable as $$
declare s outreach.settings; v record; r record; d record; b text[] := '{}';
begin
  select * into s from outreach.settings;
  if s is null then return array['settings_missing']; end if;
  if s.sending_on is not true then b := b || 'sending_off'::text; end if;
  if s.not_before is null or p_now < s.not_before then b := b || 'before_start_time'::text; end if;
  if coalesce(s.postal_lines, '') !~ '300 Enclave Drive, Suite 2410\s+Conroe, TX 77304' then b := b || 'postal_address_missing'::text; end if;
  if coalesce(s.page_url, '') !~ '^https://[^/]+/' or coalesce(s.one_click_url, '') !~ '^https://[^/]+/' then b := b || 'unsubscribe_link_missing'::text; end if;
  if s.link_verified_at is null or s.link_verified_at > p_now then b := b || 'unsubscribe_link_unverified'::text; end if;

  select * into v from outreach.draft_versions x where x.draft_id = p_draft order by x.version desc limit 1;
  if v is null then return b || 'no_such_draft'::text; end if;
  if v.version is distinct from p_version then b := b || 'stale_version'::text; end if;
  if v.digest <> outreach.digest(v.from_email, v.to_email, v.subject, v.body, s.footer_version) then b := b || 'footer_changed_since_draft'::text; end if;
  if outreach.norm(p_from) <> v.from_email or not exists (select 1 from outreach.senders x where x.email = v.from_email and x.active) then b := b || 'wrong_sender'::text; end if;
  if btrim(v.subject) = '' or btrim(v.body) = '' or v.subject ~ '[\r\n]' or (v.subject || v.body) ~* '(link pending|HOLD:|\[[A-Z][A-Z ]+\])' then b := b || 'unfinished_text'::text; end if;
  if not outreach.is_email(v.to_email) then b := b || 'invalid_email'::text; end if;

  select * into r from outreach.recipients x where x.email = v.to_email;
  if r is null then b := b || 'recipient_not_on_file'::text;
  else
    if r.lead_ref <> (select x.lead_ref from outreach.drafts x where x.id = p_draft) then b := b || 'lead_mismatch'::text; end if;
    if r.mailbox_status <> 'valid' then b := b || 'email_not_validated'::text; end if;
    if not r.contact_confirmed then b := b || 'contact_not_confirmed'::text; end if;
    if not r.fit_confirmed then b := b || 'fit_not_confirmed'::text; end if;
    if r.open_hold is not null then b := b || 'open_hold'::text; end if;
  end if;
  if outreach.is_suppressed(v.to_email) then b := b || 'opted_out'::text; end if;
  if exists (select 1 from outreach.prior_contact x where x.email = v.to_email) then b := b || 'already_emailed'::text; end if;
  if exists (select 1 from outreach.releases x where x.to_email = v.to_email or x.draft_id = p_draft) then b := b || 'already_released'::text; end if;
  if exists (select 1 from outreach.draft_versions x where x.to_email = v.to_email and x.draft_id <> p_draft
             and x.version = (select max(y.version) from outreach.draft_versions y where y.draft_id = x.draft_id)) then b := b || 'duplicate_draft'::text; end if;

  select * into d from outreach.decisions x where x.draft_id = p_draft order by x.id desc limit 1;
  if d is null or d.decision <> 'approved' or d.version <> v.version or d.digest <> v.digest or d.decided_by is distinct from s.ceo_uid then b := b || 'no_exact_ceo_approval'::text; end if;
  return b;
end $$;

-- ENTRY 3. The only door out. Checks and claims in 1 locked step, so 2 presses can not both pass.
create function outreach.claim_release(p_draft uuid, p_version int, p_from text)
returns table (release_id uuid, blocks text[]) language plpgsql as $$
declare b text[]; rid uuid; v record;
begin
  perform pg_advisory_xact_lock(hashtext('outreach.release'));
  b := outreach.release_blocks(p_draft, p_version, p_from);
  if b is null or cardinality(b) > 0 then
    insert into outreach.audit (kind, subject_ref, detail) values ('release_refused', p_draft::text, jsonb_build_object('version', p_version, 'blocks', b));
    return query select null::uuid, coalesce(b, array['check_failed']);
    return;
  end if;
  select * into v from outreach.draft_versions x where x.draft_id = p_draft and x.version = p_version;
  insert into outreach.releases (draft_id, version, to_email, state) values (p_draft, p_version, v.to_email, 'claimed') returning id into rid;
  insert into outreach.audit (kind, subject_ref, detail) values ('release_claimed', p_draft::text, jsonb_build_object('version', p_version, 'release', rid));
  return query select rid, '{}'::text[];
end $$;

-- ENTRY 4. Write down how the send ended.
create function outreach.finish_release(p_release uuid, p_ok boolean, p_provider text) returns void language plpgsql as $$
declare r record;
begin
  update outreach.releases set state = case when p_ok then 'sent' else 'failed' end, done_at = now(), provider_id = p_provider
    where id = p_release and state = 'claimed' returning * into r;
  if r is null then raise exception 'no open release'; end if;
  if p_ok then
    insert into outreach.prior_contact select r.to_email, x.from_email, now(), 'release ' || r.id
      from outreach.draft_versions x where x.draft_id = r.draft_id and x.version = r.version;
  end if;
  insert into outreach.audit (kind, subject_ref, detail) values (case when p_ok then 'sent' else 'send_failed' end, r.draft_id::text, jsonb_build_object('release', r.id));
end $$;

-- ENTRY 5. The person pressed Unsubscribe, or their mail program did it for them. Never called by opening the page.
create function outreach.unsubscribe(p_token_hash text, p_how text) returns text language plpgsql as $$
declare e text; fresh int;
begin
  select email into e from outreach.tokens where token_hash = p_token_hash;
  if e is null then
    -- This address is open to the internet, so bad tokens are only written down 100 times an hour.
    if (select count(*) from outreach.audit where kind = 'unsubscribe_invalid' and at > now() - interval '1 hour') < 100 then
      insert into outreach.audit (kind, detail) values ('unsubscribe_invalid', jsonb_build_object('how', p_how));
    end if;
    return 'invalid';
  end if;
  insert into outreach.suppression (who, reason, source) values (e, 'unsubscribed', p_how) on conflict (who) do nothing;
  get diagnostics fresh = row_count;
  insert into outreach.audit (kind, subject_ref, detail) values (case when fresh = 1 then 'unsubscribed' else 'unsubscribe_repeat' end, left(p_token_hash, 12), jsonb_build_object('how', p_how));
  return case when fresh = 1 then 'done' else 'already' end;
end $$;

do $$ declare t text; begin
  for t in select tablename from pg_tables where schemaname = 'outreach' loop
    execute format('alter table outreach.%I enable row level security', t);
  end loop;
end $$;
revoke all on all tables in schema outreach from public, anon, authenticated;
revoke all on all functions in schema outreach from public, anon, authenticated;
grant select, insert, update, delete on all tables in schema outreach to service_role;
grant usage on all sequences in schema outreach to service_role;
grant execute on all functions in schema outreach to service_role;
