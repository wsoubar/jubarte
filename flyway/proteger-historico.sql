-- Aplicado após o baseline ao projeto Supabase independente.
alter table public.jubarte_flyway_schema_history enable row level security;
revoke all on table public.jubarte_flyway_schema_history from public, anon, authenticated;
