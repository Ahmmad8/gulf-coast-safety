-- One email per company. Anyone at a company we already emailed is blocked, not only the same person.
-- Shared mail services (Gmail, Yahoo and so on) are left to the person by person check, because strangers share them.
create function outreach.company_contacted(p_email text) returns boolean language sql stable as $$
  with t as (select split_part(outreach.norm(p_email), '@', 2) as d)
  select t.d <> '' and t.d !~ '^(gmail|yahoo|hotmail|outlook|aol|icloud|att|sbcglobal|comcast|msn|live|me|verizon|bellsouth)\.'
    and (exists (select 1 from outreach.prior_contact x where split_part(x.email, '@', 2) = t.d)
      or exists (select 1 from outreach.releases x where split_part(outreach.norm(x.to_email), '@', 2) = t.d))
  from t
$$;
revoke all on function outreach.company_contacted(text) from public, anon, authenticated;
grant execute on function outreach.company_contacted(text) to service_role;

-- Same function as before with 1 added line, company_already_emailed.
create or replace function outreach.release_blocks(p_draft uuid, p_version int, p_from text, p_now timestamptz default now())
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
  if outreach.company_contacted(v.to_email) then b := b || 'company_already_emailed'::text; end if;
  if exists (select 1 from outreach.releases x where x.to_email = v.to_email or x.draft_id = p_draft) then b := b || 'already_released'::text; end if;
  if exists (select 1 from outreach.draft_versions x where x.to_email = v.to_email and x.draft_id <> p_draft
             and x.version = (select max(y.version) from outreach.draft_versions y where y.draft_id = x.draft_id)) then b := b || 'duplicate_draft'::text; end if;

  select * into d from outreach.decisions x where x.draft_id = p_draft order by x.id desc limit 1;
  if d is null or d.decision <> 'approved' or d.version <> v.version or d.digest <> v.digest or d.decided_by is distinct from s.ceo_uid then b := b || 'no_exact_ceo_approval'::text; end if;
  return b;
end $$;
