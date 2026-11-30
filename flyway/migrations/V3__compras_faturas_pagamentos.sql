-- Escrita somente pelas operações transacionais abaixo; leitura por RLS.
create schema if not exists jubarte_private;
revoke all on schema jubarte_private from public, anon, authenticated;
grant usage on schema jubarte_private to authenticated;

create table public.jubarte_invoices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id),
  card_id uuid not null,
  month date not null check (extract(day from month) = 1),
  closing_date date not null,
  due_date date not null check (due_date > closing_date),
  mode text not null check (mode in ('manual','detailed')),
  description text not null check (length(trim(description)) between 1 and 100),
  manual_cents bigint check (manual_cents between 1 and 100000000000),
  category_id uuid,
  unique(user_id,id), unique(user_id,card_id,month),
  foreign key(user_id,card_id) references public.jubarte_cards(user_id,id),
  foreign key(user_id,category_id) references public.jubarte_categories(user_id,id),
  check ((mode='manual' and manual_cents is not null and category_id is not null)
    or (mode='detailed' and manual_cents is null and category_id is null))
);
create index jubarte_invoices_category on public.jubarte_invoices(user_id,category_id);
create table public.jubarte_purchases (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id),
  card_id uuid not null, category_id uuid not null,
  description text not null check(length(trim(description)) between 1 and 100),
  purchase_date date not null,
  total_cents bigint not null check(total_cents between 1 and 100000000000),
  installment_count integer not null check(installment_count between 1 and 1200),
  previous_paid integer not null check(previous_paid >= 0 and previous_paid < installment_count),
  archived boolean not null default false,
  unique(user_id,id), unique(user_id,id,card_id),
  foreign key(user_id,card_id) references public.jubarte_cards(user_id,id),
  foreign key(user_id,category_id) references public.jubarte_categories(user_id,id),
  check(total_cents >= installment_count)
);
create index jubarte_purchases_card on public.jubarte_purchases(user_id,card_id);
create index jubarte_purchases_category on public.jubarte_purchases(user_id,category_id);
-- card_id faz parte das duas referências: uma parcela nunca mistura cartões.
alter table public.jubarte_invoices add unique(user_id,id,card_id);
create table public.jubarte_installments (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id),
  card_id uuid not null, purchase_id uuid not null, invoice_id uuid not null,
  number integer not null check(number > 0),
  amount_cents bigint not null check(amount_cents between 1 and 100000000000),
  unique(user_id,purchase_id,number),
  foreign key(user_id,purchase_id,card_id) references public.jubarte_purchases(user_id,id,card_id),
  foreign key(user_id,invoice_id,card_id) references public.jubarte_invoices(user_id,id,card_id)
);
create index jubarte_installments_invoice on public.jubarte_installments(user_id,invoice_id,card_id);
create table public.jubarte_card_payments (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id),
  invoice_id uuid not null, account_id uuid not null,
  paid_date date not null,
  amount_cents bigint not null check(amount_cents between 1 and 100000000000),
  unique(user_id,invoice_id),
  foreign key(user_id,invoice_id) references public.jubarte_invoices(user_id,id),
  foreign key(user_id,account_id) references public.jubarte_accounts(user_id,id)
);
create index jubarte_card_payments_account on public.jubarte_card_payments(user_id,account_id);

-- Somente SELECT para clientes: nem chamadas REST diretas podem contornar as RPCs.
do $$ declare t text; begin
  foreach t in array array['jubarte_invoices','jubarte_purchases','jubarte_installments','jubarte_card_payments'] loop
    execute format('alter table public.%I enable row level security',t);
    execute format('revoke all on public.%I from public, anon, authenticated',t);
    execute format('grant select on public.%I to authenticated',t);
    execute format('create policy owner_read on public.%I for select to authenticated using (user_id=(select auth.uid()) and (select public.jubarte_is_authorized()))',t);
  end loop;
end $$;

create function jubarte_private.actor() returns uuid language plpgsql stable security invoker set search_path='' as $$
begin
  if auth.uid() is null or not public.jubarte_is_authorized() then raise exception 'Usuário não autorizado.'; end if;
  return auth.uid();
end $$;

create function jubarte_private.invoice(p_card uuid,p_month date,p_mode text,p_description text,p_cents bigint default null,p_category uuid default null)
returns uuid language plpgsql security invoker set search_path='' as $$
declare u uuid := jubarte_private.actor(); c public.jubarte_cards; inv public.jubarte_invoices; closing date; due date; dm date; pref text;
begin
  if p_month is null or extract(day from p_month)<>1 or p_mode not in ('manual','detailed') then raise exception 'Mês ou modo inválido.'; end if;
  select * into c from public.jubarte_cards where user_id=u and id=p_card for update;
  if not found or c.archived then raise exception 'Cartão inválido ou arquivado.'; end if;
  select * into inv from public.jubarte_invoices where user_id=u and card_id=p_card and month=p_month;
  if found then
    if inv.mode<>p_mode then raise exception 'Esta fatura já possui outro modo.'; end if;
    if exists(select 1 from public.jubarte_card_payments where user_id=u and invoice_id=inv.id) then raise exception 'Fatura paga: histórico protegido.'; end if;
    if p_mode='manual' then raise exception 'Fatura manual já cadastrada.'; end if;
    return inv.id;
  end if;
  select card_mode into pref from public.jubarte_preferences where user_id=u;
  if coalesce(pref,'detailed')<>p_mode then raise exception 'Modo diferente da preferência para novas faturas.'; end if;
  closing := least(p_month+c.closing_day-1,(p_month+interval '1 month - 1 day')::date);
  dm := (p_month + case when c.due_day>c.closing_day then interval '0 months' else interval '1 month' end)::date;
  due := least(dm+c.due_day-1,(dm+interval '1 month - 1 day')::date);
  if due<=closing then
    dm := (p_month+interval '1 month')::date;
    due := least(dm+c.due_day-1,(dm+interval '1 month - 1 day')::date);
  end if;
  perform 1 from public.jubarte_accounts where user_id=u and id=c.account_id and initial_date<=due for update;
  if not found then raise exception 'Fatura anterior ao saldo inicial da conta.'; end if;
  insert into public.jubarte_invoices(user_id,card_id,month,closing_date,due_date,mode,description,manual_cents,category_id)
  values(u,p_card,p_month,closing,due,p_mode,p_description,p_cents,p_category) returning id into inv.id;
  return inv.id;
end $$;

create function jubarte_private.create_purchase(p_card uuid,p_category uuid,p_description text,p_date date,p_total bigint,p_count integer,p_paid integer,p_first_month date)
returns uuid language plpgsql security definer set search_path='' as $$
declare u uuid:=jubarte_private.actor(); pid uuid; iid uuid; n integer; m date; amount bigint;
begin
  if p_date is null or p_date>(current_timestamp at time zone 'America/Sao_Paulo')::date
    or p_total is null or p_total not between 1 and 100000000000
    or p_count is null or p_count not between 1 and 1200 or p_count>p_total
    or p_paid is null or p_paid<0 or p_paid>=p_count
    or p_first_month is null or extract(day from p_first_month)<>1 then raise exception 'Dados de parcelamento inválidos.'; end if;
  -- Mesma ordem de bloqueio em todas as gravações: cartão, categoria, faturas.
  perform 1 from public.jubarte_cards where user_id=u and id=p_card and not archived for update;
  if not found then raise exception 'Cartão inválido ou arquivado.'; end if;
  perform 1 from public.jubarte_categories where user_id=u and id=p_category and kind='expense' and not archived for update;
  if not found then raise exception 'Categoria de despesa inválida ou arquivada.'; end if;
  insert into public.jubarte_purchases(user_id,card_id,category_id,description,purchase_date,total_cents,installment_count,previous_paid)
  values(u,p_card,p_category,p_description,p_date,p_total,p_count,p_paid) returning id into pid;
  for n in (p_paid+1)..p_count loop
    m := (p_first_month+make_interval(months=>n-p_paid-1))::date;
    iid := jubarte_private.invoice(p_card,m,'detailed','Fatura do cartão');
    if n=p_paid+1 and p_date>(select closing_date from public.jubarte_invoices where id=iid) then raise exception 'Compra posterior ao fechamento da primeira fatura.'; end if;
    amount := p_total/p_count + case when n<=p_total%p_count then 1 else 0 end;
    insert into public.jubarte_installments(user_id,card_id,purchase_id,invoice_id,number,amount_cents) values(u,p_card,pid,iid,n,amount);
    if (select sum(amount_cents) from public.jubarte_installments where user_id=u and invoice_id=iid)>100000000000 then raise exception 'Fatura excede o limite de valor.'; end if;
  end loop;
  return pid;
end $$;

create function jubarte_private.create_manual_invoice(p_card uuid,p_month date,p_category uuid,p_description text,p_cents bigint)
returns uuid language plpgsql security definer set search_path='' as $$
declare u uuid:=jubarte_private.actor();
begin
  perform 1 from public.jubarte_cards where user_id=u and id=p_card and not archived for update;
  if not found then raise exception 'Cartão inválido ou arquivado.'; end if;
  perform 1 from public.jubarte_categories where user_id=u and id=p_category and kind='expense' and not archived for update;
  if not found then raise exception 'Categoria de despesa inválida ou arquivada.'; end if;
  return jubarte_private.invoice(p_card,p_month,'manual',p_description,p_cents,p_category);
end $$;

create function jubarte_private.pay_invoice(p_invoice uuid,p_account uuid,p_date date)
returns uuid language plpgsql security definer set search_path='' as $$
declare u uuid:=jubarte_private.actor(); inv public.jubarte_invoices; a public.jubarte_accounts; total bigint; pid uuid; cid uuid;
begin
  select card_id into cid from public.jubarte_invoices where user_id=u and id=p_invoice;
  if not found then raise exception 'Fatura inválida.'; end if;
  -- Serializa pagamento com novas compras no mesmo cartão, inclusive faturas futuras.
  perform 1 from public.jubarte_cards where user_id=u and id=cid for update;
  select * into inv from public.jubarte_invoices where user_id=u and id=p_invoice for update;
  select * into a from public.jubarte_accounts where user_id=u and id=p_account for update;
  if not found or a.archived then raise exception 'Conta inválida ou arquivada.'; end if;
  if p_date is null or p_date<a.initial_date or p_date>(current_timestamp at time zone 'America/Sao_Paulo')::date then raise exception 'Data de pagamento inválida.'; end if;
  if exists(select 1 from public.jubarte_purchases p join public.jubarte_installments i on i.purchase_id=p.id and i.user_id=p.user_id where i.user_id=u and i.invoice_id=p_invoice and p.purchase_date>p_date) then raise exception 'Pagamento anterior à compra.'; end if;
  if inv.mode='manual' then total:=inv.manual_cents;
  else select sum(amount_cents) into total from public.jubarte_installments where user_id=u and invoice_id=p_invoice; end if;
  insert into public.jubarte_card_payments(user_id,invoice_id,account_id,paid_date,amount_cents)
  values(u,p_invoice,p_account,p_date,total) returning id into pid;
  return pid;
end $$;

-- Entrada pública sem privilégios elevados; rotinas elevadas ficam fora do schema exposto.
create function public.jubarte_create_purchase(p_card uuid,p_category uuid,p_description text,p_date date,p_total bigint,p_count integer,p_paid integer,p_first_month date)
returns uuid language sql security invoker set search_path='' as $$ select jubarte_private.create_purchase(p_card,p_category,p_description,p_date,p_total,p_count,p_paid,p_first_month) $$;
create function public.jubarte_create_manual_invoice(p_card uuid,p_month date,p_category uuid,p_description text,p_cents bigint)
returns uuid language sql security invoker set search_path='' as $$ select jubarte_private.create_manual_invoice(p_card,p_month,p_category,p_description,p_cents) $$;
create function public.jubarte_pay_invoice(p_invoice uuid,p_account uuid,p_date date)
returns uuid language sql security invoker set search_path='' as $$ select jubarte_private.pay_invoice(p_invoice,p_account,p_date) $$;
revoke all on all functions in schema jubarte_private from public,anon,authenticated;
grant execute on function jubarte_private.create_purchase(uuid,uuid,text,date,bigint,integer,integer,date), jubarte_private.create_manual_invoice(uuid,date,uuid,text,bigint), jubarte_private.pay_invoice(uuid,uuid,date) to authenticated;
revoke all on function public.jubarte_create_purchase(uuid,uuid,text,date,bigint,integer,integer,date), public.jubarte_create_manual_invoice(uuid,date,uuid,text,bigint), public.jubarte_pay_invoice(uuid,uuid,date) from public,anon,authenticated;
grant execute on function public.jubarte_create_purchase(uuid,uuid,text,date,bigint,integer,integer,date), public.jubarte_create_manual_invoice(uuid,date,uuid,text,bigint), public.jubarte_pay_invoice(uuid,uuid,date) to authenticated;

-- Pais não podem invalidar o histórico de cartões por uma edição posterior.
create function public.jubarte_validate_card_parent() returns trigger language plpgsql set search_path='' as $$
begin
  if tg_table_name='jubarte_accounts' then
    if exists(select 1 from public.jubarte_card_payments where user_id=new.user_id and account_id=new.id and paid_date<new.initial_date)
      or exists(select 1 from public.jubarte_invoices i join public.jubarte_cards c on c.id=i.card_id and c.user_id=i.user_id
        where c.user_id=new.user_id and c.account_id=new.id and i.due_date<new.initial_date
        and not exists(select 1 from public.jubarte_card_payments p where p.user_id=i.user_id and p.invoice_id=i.id)) then
      raise exception 'Data inicial posterior a movimentações de cartão.';
    end if;
  elsif tg_table_name='jubarte_categories' then
    if new.kind<>'expense' and (exists(select 1 from public.jubarte_purchases where user_id=new.user_id and category_id=new.id)
      or exists(select 1 from public.jubarte_invoices where user_id=new.user_id and category_id=new.id)) then
      raise exception 'Categoria utilizada por cartão: preserve o tipo.';
    end if;
  elsif tg_table_name='jubarte_cards' then
    if exists(select 1 from public.jubarte_invoices i join public.jubarte_accounts a on a.user_id=i.user_id and a.id=new.account_id
      where i.user_id=new.user_id and i.card_id=new.id and i.due_date<a.initial_date
      and not exists(select 1 from public.jubarte_card_payments p where p.user_id=i.user_id and p.invoice_id=i.id)) then
      raise exception 'Conta com início posterior às faturas pendentes.';
    end if;
  end if;
  return new;
end $$;
create trigger jubarte_card_account_parent before update on public.jubarte_accounts for each row execute function public.jubarte_validate_card_parent();
create trigger jubarte_card_category_parent before update on public.jubarte_categories for each row execute function public.jubarte_validate_card_parent();
create trigger jubarte_card_invoice_parent before update on public.jubarte_cards for each row execute function public.jubarte_validate_card_parent();
revoke all on function public.jubarte_validate_card_parent() from public,anon,authenticated;
