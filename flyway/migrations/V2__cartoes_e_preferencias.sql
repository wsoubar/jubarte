create table public.jubarte_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  card_mode text not null default 'detailed' check (card_mode in ('detailed', 'manual'))
);

create table public.jubarte_cards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  account_id uuid not null,
  name text not null check (length(trim(name)) between 1 and 100),
  closing_day integer not null check (closing_day between 1 and 31),
  due_day integer not null check (due_day between 1 and 31),
  archived boolean not null default false,
  unique (user_id, id),
  foreign key (user_id, account_id) references public.jubarte_accounts(user_id, id)
);

create index jubarte_cards_account on public.jubarte_cards(user_id, account_id);
alter table public.jubarte_preferences enable row level security;
alter table public.jubarte_cards enable row level security;

create policy jubarte_preferences_owner on public.jubarte_preferences for all to authenticated
  using (user_id = (select auth.uid()) and (select public.jubarte_is_authorized()))
  with check (user_id = (select auth.uid()) and (select public.jubarte_is_authorized()));
create policy jubarte_cards_owner on public.jubarte_cards for all to authenticated
  using (user_id = (select auth.uid()) and (select public.jubarte_is_authorized()))
  with check (user_id = (select auth.uid()) and (select public.jubarte_is_authorized()));

revoke all on public.jubarte_preferences, public.jubarte_cards from public, anon, authenticated;
grant select, insert, update on public.jubarte_preferences, public.jubarte_cards to authenticated;

create function public.jubarte_validate_card() returns trigger language plpgsql set search_path = '' as $$
declare a record;
begin
  if tg_op = 'UPDATE' and new.user_id <> old.user_id then
    raise exception 'Não é permitido trocar o proprietário.';
  end if;
  select * into a from public.jubarte_accounts where user_id = new.user_id and id = new.account_id for update;
  if not found then raise exception 'Conta inválida.'; end if;
  if a.archived and (tg_op = 'INSERT' or new.account_id is distinct from old.account_id) then
    raise exception 'Conta arquivada.';
  end if;
  return new;
end $$;
create trigger jubarte_validate_card before insert or update on public.jubarte_cards
  for each row execute function public.jubarte_validate_card();
revoke all on function public.jubarte_validate_card() from public, anon, authenticated;
