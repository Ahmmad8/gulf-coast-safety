-- TEST ONLY. Mirrors Supabase's default table grants so row level security is what protects data.
grant usage on schema public to anon, authenticated, service_role;
grant select, insert, update, delete on all tables in schema public to anon, authenticated, service_role;
