-- Correção manual não converte modo nem recalcula datas congeladas.
create function jubarte_private.update_manual_invoice(p_invoice uuid,p_category uuid,p_description text,p_cents bigint)
returns uuid language plpgsql security definer set search_path='' as $$
declare u uuid:=jubarte_private.actor(); cid uuid; inv public.jubarte_invoices;
begin
  if p_cents is null or p_cents not between 1 and 100000000000
    or p_description is null or length(trim(p_description)) not between 1 and 100 then
    raise exception 'Dados da fatura manual inválidos.';
  end if;
  select card_id into cid from public.jubarte_invoices where user_id=u and id=p_invoice;
  if not found then raise exception 'Fatura inválida.'; end if;
  -- Mesmo bloqueio de criação, correção de compra e pagamento.
  perform 1 from public.jubarte_cards where user_id=u and id=cid and not archived for update;
  if not found then raise exception 'Cartão inválido ou arquivado.'; end if;
  select * into inv from public.jubarte_invoices where user_id=u and id=p_invoice for update;
  if inv.mode<>'manual' then raise exception 'Somente faturas manuais podem ser editadas.'; end if;
  if exists(select 1 from public.jubarte_card_payments where user_id=u and invoice_id=p_invoice) then
    raise exception 'Fatura paga: histórico protegido.';
  end if;
  perform 1 from public.jubarte_categories where user_id=u and id=p_category and kind='expense' and not archived for update;
  if not found then raise exception 'Categoria de despesa inválida ou arquivada.'; end if;
  update public.jubarte_invoices set category_id=p_category,description=trim(p_description),manual_cents=p_cents
    where user_id=u and id=p_invoice;
  return p_invoice;
end $$;

create function public.jubarte_update_manual_invoice(p_invoice uuid,p_category uuid,p_description text,p_cents bigint)
returns uuid language sql security invoker set search_path='' as $$ select jubarte_private.update_manual_invoice(p_invoice,p_category,p_description,p_cents) $$;
revoke all on function jubarte_private.update_manual_invoice(uuid,uuid,text,bigint),public.jubarte_update_manual_invoice(uuid,uuid,text,bigint) from public,anon,authenticated;
grant execute on function jubarte_private.update_manual_invoice(uuid,uuid,text,bigint),public.jubarte_update_manual_invoice(uuid,uuid,text,bigint) to authenticated;

create or replace function jubarte_private.pay_invoice(p_invoice uuid,p_account uuid,p_date date)
returns uuid language plpgsql security definer set search_path='' as $$
declare u uuid:=jubarte_private.actor(); inv public.jubarte_invoices; a public.jubarte_accounts; total bigint; pid uuid; cid uuid;
begin
  select card_id into cid from public.jubarte_invoices where user_id=u and id=p_invoice;
  if not found then raise exception 'Fatura inválida.'; end if;
  -- Serializa pagamento com novas compras no mesmo cartão, inclusive faturas futuras.
  perform 1 from public.jubarte_cards where user_id=u and id=cid for update;
  select * into inv from public.jubarte_invoices where user_id=u and id=p_invoice for update;
  if exists(select 1 from public.jubarte_card_payments where user_id=u and invoice_id=p_invoice) then raise exception 'Fatura já paga: histórico protegido.'; end if;
  select * into a from public.jubarte_accounts where user_id=u and id=p_account for update;
  if not found or a.archived then raise exception 'Conta inválida ou arquivada.'; end if;
  if p_date is null or p_date<a.initial_date or p_date>(current_timestamp at time zone 'America/Sao_Paulo')::date then raise exception 'Data de pagamento inválida.'; end if;
  if exists(select 1 from public.jubarte_purchases p join public.jubarte_installments i on i.purchase_id=p.id and i.user_id=p.user_id where i.user_id=u and i.invoice_id=p_invoice and p.purchase_date>p_date) then raise exception 'Pagamento anterior à compra.'; end if;
  if inv.mode='manual' then total:=inv.manual_cents;
  else select sum(amount_cents) into total from public.jubarte_installments where user_id=u and invoice_id=p_invoice; end if;
  if total is null or total<=0 then raise exception 'Fatura sem parcelas: não há valor a pagar.'; end if;
  insert into public.jubarte_card_payments(user_id,invoice_id,account_id,paid_date,amount_cents)
  values(u,p_invoice,p_account,p_date,total) returning id into pid;
  return pid;
end $$;
