-- Estrutura anterior aos cartões para instalações novas.
-- Exige auth.users, auth.uid(), anon e authenticated fornecidos pelo Supabase.
do $$
begin
  if to_regclass('public.jubarte_members') is not null
     or to_regclass('public.jubarte_accounts') is not null
     or to_regclass('public.jubarte_categories') is not null
     or to_regclass('public.jubarte_entries') is not null
     or to_regclass('public.jubarte_debtors') is not null
     or to_regclass('public.jubarte_loans') is not null
     or to_regclass('public.jubarte_loan_receipts') is not null then
    raise exception 'Destino contém objetos Jubarte; estrutura interrompida sem alterações.';
  end if;
end
$$;
create table public.jubarte_members (
 user_id uuid primary key references auth.users(id) on delete cascade
);
alter table public.jubarte_members enable row level security;
create policy jubarte_member_self on public.jubarte_members for select to authenticated using (user_id = (select auth.uid()));
revoke all on public.jubarte_members from anon, authenticated;
grant select on public.jubarte_members to authenticated;
create function public.jubarte_is_authorized() returns boolean language sql stable security definer set search_path = '' as $$
 select exists(select 1 from public.jubarte_members where user_id = (select auth.uid()));
$$;
revoke all on function public.jubarte_is_authorized() from public, anon, authenticated;
grant execute on function public.jubarte_is_authorized() to authenticated;
create table public.jubarte_accounts (
 id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade,
 name text not null check(length(trim(name)) between 1 and 100), initial_cents bigint not null check(initial_cents between 0 and 100000000000),
 initial_date date not null, color text not null default '#267dba' check(color ~ '^#[0-9a-fA-F]{6}$'), archived boolean not null default false,
 unique(user_id,id)
);
create table public.jubarte_categories (
 id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade,
 name text not null check(length(trim(name)) between 1 and 100), kind text not null check(kind in ('income','expense')),
 color text not null default '#267dba' check(color ~ '^#[0-9a-fA-F]{6}$'), icon text not null default 'wallet' check(icon in ('wallet','home','utensils','car','coffee','heart','book')),
 archived boolean not null default false, unique(user_id,id)
);
create table public.jubarte_entries (
 id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade,
 kind text not null check(kind in ('income','expense','transfer')),
 description text not null check(length(trim(description)) between 1 and 100), amount_cents bigint not null check(amount_cents between 1 and 100000000000),
 account_id uuid not null, destination_id uuid, category_id uuid,
 due_date date not null, paid_date date, notes text not null default '' check(length(notes)<=2000),
 foreign key(user_id,account_id) references public.jubarte_accounts(user_id,id),
 foreign key(user_id,destination_id) references public.jubarte_accounts(user_id,id),
 foreign key(user_id,category_id) references public.jubarte_categories(user_id,id),
 check((kind='transfer' and destination_id is not null and destination_id<>account_id and category_id is null) or (kind in ('income','expense') and destination_id is null and category_id is not null))
);
create index jubarte_entries_user_dates on public.jubarte_entries(user_id,due_date,paid_date);
create index jubarte_entries_account on public.jubarte_entries(user_id,account_id);
create index jubarte_entries_destination on public.jubarte_entries(user_id,destination_id);
create index jubarte_entries_category on public.jubarte_entries(user_id,category_id);
alter table public.jubarte_accounts enable row level security;
alter table public.jubarte_categories enable row level security;
alter table public.jubarte_entries enable row level security;
create policy jubarte_accounts_owner on public.jubarte_accounts for all to authenticated using (user_id=(select auth.uid()) and (select public.jubarte_is_authorized())) with check (user_id=(select auth.uid()) and (select public.jubarte_is_authorized()));
create policy jubarte_categories_owner on public.jubarte_categories for all to authenticated using (user_id=(select auth.uid()) and (select public.jubarte_is_authorized())) with check (user_id=(select auth.uid()) and (select public.jubarte_is_authorized()));
create policy jubarte_entries_owner on public.jubarte_entries for all to authenticated using (user_id=(select auth.uid()) and (select public.jubarte_is_authorized())) with check (user_id=(select auth.uid()) and (select public.jubarte_is_authorized()));
revoke all on public.jubarte_accounts, public.jubarte_categories, public.jubarte_entries from anon, authenticated;
grant select,insert,update,delete on public.jubarte_accounts, public.jubarte_categories, public.jubarte_entries to authenticated;
create table public.jubarte_debtors (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 100),
  kind text not null check (kind in ('person', 'company')),
  phone text not null default '' check (length(phone) <= 50),
  notes text not null default '' check (length(notes) <= 2000),
  archived boolean not null default false,
  unique (user_id, id)
);
create table public.jubarte_loans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  debtor_id uuid not null,
  account_id uuid not null,
  date date not null,
  amount_cents bigint not null check (amount_cents between 1 and 100000000000),
  due_date date,
  notes text not null default '' check (length(notes) <= 2000),
  closed boolean not null default false,
  closed_date date,
  closing_notes text not null default '' check (length(closing_notes) <= 2000),
  unique (user_id, id),
  foreign key (user_id, debtor_id) references public.jubarte_debtors(user_id, id),
  foreign key (user_id, account_id) references public.jubarte_accounts(user_id, id),
  check (due_date is null or due_date >= date),
  check (closed or (closed_date is null and closing_notes = '')),
  check (closed_date is null or closed_date >= date)
);
create table public.jubarte_loan_receipts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  loan_id uuid not null,
  account_id uuid not null,
  date date not null,
  amount_cents bigint not null check (amount_cents between 1 and 100000000000),
  notes text not null default '' check (length(notes) <= 2000),
  foreign key (user_id, loan_id) references public.jubarte_loans(user_id, id),
  foreign key (user_id, account_id) references public.jubarte_accounts(user_id, id)
);
create index jubarte_loans_debtor on public.jubarte_loans(user_id, debtor_id);
create index jubarte_loans_account on public.jubarte_loans(user_id, account_id, date);
create index jubarte_receipts_loan on public.jubarte_loan_receipts(user_id, loan_id);
create index jubarte_receipts_account on public.jubarte_loan_receipts(user_id, account_id, date);

alter table public.jubarte_debtors enable row level security;
alter table public.jubarte_loans enable row level security;
alter table public.jubarte_loan_receipts enable row level security;
create policy jubarte_debtors_owner on public.jubarte_debtors for all to authenticated
  using (user_id = (select auth.uid()) and (select public.jubarte_is_authorized()))
  with check (user_id = (select auth.uid()) and (select public.jubarte_is_authorized()));
create policy jubarte_loans_owner on public.jubarte_loans for all to authenticated
  using (user_id = (select auth.uid()) and (select public.jubarte_is_authorized()))
  with check (user_id = (select auth.uid()) and (select public.jubarte_is_authorized()));
create policy jubarte_receipts_owner on public.jubarte_loan_receipts for all to authenticated
  using (user_id = (select auth.uid()) and (select public.jubarte_is_authorized()))
  with check (user_id = (select auth.uid()) and (select public.jubarte_is_authorized()));
revoke all on public.jubarte_debtors, public.jubarte_loans, public.jubarte_loan_receipts from anon, authenticated;
grant select, insert, update, delete on public.jubarte_debtors, public.jubarte_loans, public.jubarte_loan_receipts to authenticated;



create function public.jubarte_validate_entry() returns trigger language plpgsql set search_path = '' as $$
declare a record; c record;
begin
 if tg_op='UPDATE' and new.user_id<>old.user_id then raise exception 'Não é permitido trocar o proprietário.'; end if;
 if new.paid_date > (now() at time zone 'America/Sao_Paulo')::date then raise exception 'Pagamento não pode estar no futuro.'; end if;
 for a in select * from public.jubarte_accounts where user_id=new.user_id and id in (new.account_id,new.destination_id) order by id for update loop
  if new.due_date<a.initial_date or new.paid_date<a.initial_date then raise exception 'Movimentação anterior ao saldo inicial.'; end if;
  if a.archived and (tg_op='INSERT') then raise exception 'Conta arquivada.'; end if;
  if a.archived and tg_op='UPDATE' and a.id<>old.account_id and a.id is distinct from old.destination_id then raise exception 'Conta arquivada.'; end if;
 end loop;
 if new.kind<>'transfer' then
  select * into c from public.jubarte_categories where id=new.category_id and user_id=new.user_id for update;
  if c.id is null or c.kind<>new.kind then raise exception 'Categoria incompatível com o tipo do lançamento.'; end if;
  if c.archived and tg_op='INSERT' then raise exception 'Categoria arquivada.'; end if;
  if c.archived and tg_op='UPDATE' and new.category_id is distinct from old.category_id then raise exception 'Categoria arquivada.'; end if;
 end if;
 return new;
end $$;
create trigger jubarte_validate_entry before insert or update on public.jubarte_entries for each row execute function public.jubarte_validate_entry();
create function public.jubarte_validate_parent() returns trigger language plpgsql set search_path = '' as $$
begin
 if new.user_id<>old.user_id then raise exception 'Não é permitido trocar o proprietário.'; end if;
 if tg_table_name='jubarte_accounts' then
  if exists(select 1 from public.jubarte_entries e where e.user_id=new.user_id and (e.account_id=new.id or e.destination_id=new.id) and (e.due_date<new.initial_date or e.paid_date<new.initial_date)) then raise exception 'Data inicial posterior a movimentações existentes.'; end if;
 else
  if exists(select 1 from public.jubarte_entries e where e.user_id=new.user_id and e.category_id=new.id and e.kind<>new.kind) then raise exception 'Categoria utilizada: preserve o tipo original.'; end if;
 end if;
 return new;
end $$;
create trigger jubarte_validate_account before update on public.jubarte_accounts for each row execute function public.jubarte_validate_parent();
create trigger jubarte_validate_category before update on public.jubarte_categories for each row execute function public.jubarte_validate_parent();
revoke all on function public.jubarte_validate_entry(),public.jubarte_validate_parent() from public;
create function public.jubarte_validate_loan() returns trigger language plpgsql set search_path = '' as $$
declare a record; d record;
begin
  if tg_op = 'DELETE' then
    if old.closed then raise exception 'Reabra o empréstimo antes de excluí-lo.'; end if;
    return old;
  end if;
  if tg_op = 'UPDATE' then
    if new.user_id <> old.user_id then raise exception 'Não é permitido trocar o proprietário.'; end if;
    if old.closed and (new.closed or (to_jsonb(new) - array['closed','closed_date','closing_notes']) is distinct from (to_jsonb(old) - array['closed','closed_date','closing_notes'])) then
      raise exception 'Reabra o empréstimo antes de alterá-lo.';
    end if;
  end if;
  if new.date > (now() at time zone 'America/Sao_Paulo')::date or new.closed_date > (now() at time zone 'America/Sao_Paulo')::date then
    raise exception 'A saída e o fechamento não podem estar no futuro.';
  end if;
  select * into a from public.jubarte_accounts where user_id = new.user_id and id = new.account_id for update;
  if not found then raise exception 'Conta inválida.'; end if;
  if new.date < a.initial_date then raise exception 'O empréstimo não pode ser anterior ao saldo inicial da conta.'; end if;
  if a.archived and (tg_op = 'INSERT' or new.account_id is distinct from old.account_id) then raise exception 'Conta arquivada.'; end if;
  select * into d from public.jubarte_debtors where user_id = new.user_id and id = new.debtor_id for update;
  if not found then raise exception 'Devedor inválido.'; end if;
  if d.archived and (tg_op = 'INSERT' or new.debtor_id is distinct from old.debtor_id) then raise exception 'Devedor arquivado.'; end if;
  if exists (select 1 from public.jubarte_loan_receipts where loan_id = new.id and user_id = new.user_id and (date < new.date or (new.closed_date is not null and date > new.closed_date))) then
    raise exception 'As datas devem respeitar os recebimentos existentes.';
  end if;
  return new;
end $$;
create trigger jubarte_validate_loan before insert or update or delete on public.jubarte_loans for each row execute function public.jubarte_validate_loan();

create function public.jubarte_validate_receipt() returns trigger language plpgsql set search_path = '' as $$
declare l record; a record;
begin
  if tg_op = 'DELETE' then
    select * into l from public.jubarte_loans where user_id = old.user_id and id = old.loan_id for update;
    if l.closed then raise exception 'Reabra o empréstimo antes de excluir recebimentos.'; end if;
    return old;
  end if;
  if tg_op = 'UPDATE' and (new.user_id <> old.user_id or new.loan_id <> old.loan_id) then raise exception 'Não é permitido trocar o proprietário ou o empréstimo.'; end if;
  select * into l from public.jubarte_loans where user_id = new.user_id and id = new.loan_id for update;
  if not found then raise exception 'Empréstimo inválido.'; end if;
  if l.closed then raise exception 'Reabra o empréstimo antes de registrar ou alterar recebimentos.'; end if;
  if new.date < l.date or new.date > (now() at time zone 'America/Sao_Paulo')::date then raise exception 'A data do recebimento deve estar entre a saída e hoje.'; end if;
  select * into a from public.jubarte_accounts where user_id = new.user_id and id = new.account_id for update;
  if not found then raise exception 'Conta inválida.'; end if;
  if new.date < a.initial_date then raise exception 'O recebimento não pode ser anterior ao saldo inicial da conta.'; end if;
  if a.archived and (tg_op = 'INSERT' or new.account_id is distinct from old.account_id) then raise exception 'Conta arquivada.'; end if;
  return new;
end $$;
create trigger jubarte_validate_receipt before insert or update or delete on public.jubarte_loan_receipts for each row execute function public.jubarte_validate_receipt();

create function public.jubarte_validate_loan_account() returns trigger language plpgsql set search_path = '' as $$
begin
  if exists (select 1 from public.jubarte_loans where user_id = new.user_id and account_id = new.id and date < new.initial_date)
    or exists (select 1 from public.jubarte_loan_receipts where user_id = new.user_id and account_id = new.id and date < new.initial_date) then
    raise exception 'A data inicial não pode ficar depois de empréstimos ou recebimentos existentes.';
  end if;
  return new;
end $$;
create trigger jubarte_validate_loan_account before update on public.jubarte_accounts for each row execute function public.jubarte_validate_loan_account();
revoke all on function public.jubarte_validate_loan(), public.jubarte_validate_receipt(), public.jubarte_validate_loan_account() from public;
revoke all on function public.jubarte_is_authorized() from public, anon, authenticated;
grant execute on function public.jubarte_is_authorized() to authenticated;
revoke all on function public.jubarte_validate_entry(), public.jubarte_validate_parent(), public.jubarte_validate_loan(), public.jubarte_validate_receipt(), public.jubarte_validate_loan_account() from public, anon, authenticated;
