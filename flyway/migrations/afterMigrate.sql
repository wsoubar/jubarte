-- O histórico não é uma API de aplicação, inclusive em instalações novas.
alter table public.jubarte_flyway_schema_history enable row level security;
revoke all on table public.jubarte_flyway_schema_history from public, anon, authenticated;
