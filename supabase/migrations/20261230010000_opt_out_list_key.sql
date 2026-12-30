-- Lets the private lead workbook read the live opt out list. Read only: nothing here can add, change or remove an opt out.
-- Only the sha256 of the read key is stored. An empty value means nobody can read the list.
alter table outreach.settings add column list_key_hash text check (list_key_hash is null or list_key_hash ~ '^[0-9a-f]{64}$');

-- One row per opt out when the key is right. A wrong or missing key raises, so it can never look like an empty list.
create function outreach.opt_out_list(p_key_hash text) returns table (who text, reason text, source text, at timestamptz)
language plpgsql stable set search_path = '' as $$
begin
  if not exists (select 1 from outreach.settings s where s.list_key_hash is not null and s.list_key_hash = p_key_hash) then
    raise exception 'bad_key' using errcode = '28000';
  end if;
  return query select s.who, s.reason, s.source, s.at from outreach.suppression s order by s.at, s.who;
end $$;
revoke all on function outreach.opt_out_list(text) from public, anon, authenticated;
grant execute on function outreach.opt_out_list(text) to service_role;
