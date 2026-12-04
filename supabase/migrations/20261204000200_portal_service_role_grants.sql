-- The portal server function runs as service_role. Hosted Supabase does not give service_role
-- execute on functions whose public grant was revoked, so grant it explicitly.
grant execute on function public.portal_company_quizzes(uuid) to service_role;
grant execute on function public.portal_briefing_title(text) to service_role;

-- This project grants table access per table (no blanket grants to API roles). Row level security
-- still decides which rows each person sees: GCSG admins everything, company admins only their own.
grant select on public.portal_records to authenticated;
grant select, update on public.portal_companies to authenticated;
grant select, insert, update, delete on public.portal_briefings, public.portal_briefing_versions,
  public.portal_category_videos, public.portal_company_briefings to authenticated;
-- portal_company_codes and portal_code_failures: no grants, server only.
