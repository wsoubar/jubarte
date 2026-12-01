-- Correções são atômicas e mantêm o cartão, a compra e o histórico pago.
create function jubarte_private.update_purchase(p_purchase uuid,p_category uuid,p_description text,p_date date,p_total bigint,p_count integer,p_paid integer,p_first_month date)
returns uuid language plpgsql security definer set search_path='' as $$
declare u uuid:=jubarte_private.actor(); p public.jubarte_purchases; cid uuid; iid uuid; n integer; m date; amount bigint;
begin
  if p_date is null or p_date>(current_timestamp at time zone 'America/Sao_Paulo')::date
    or p_total is null or p_total not between 1 and 100000000000
    or p_count is null or p_count not between 1 and 1200 or p_count>p_total
    or p_paid is null or p_paid<0 or p_paid>=p_count
    or p_first_month is null or extract(day from p_first_month)<>1 then raise exception 'Dados de parcelamento inválidos.'; end if;
  select card_id into cid from public.jubarte_purchases where user_id=u and id=p_purchase;
  if not found then raise exception 'Compra inválida.'; end if;
  -- Todas as mutações deste cartão (inclusive pagamento) usam o mesmo bloqueio.
  perform 1 from public.jubarte_cards where user_id=u and id=cid and not archived for update;
  if not found then raise exception 'Cartão inválido ou arquivado.'; end if;
  select * into p from public.jubarte_purchases where user_id=u and id=p_purchase for update;
  if p.archived then raise exception 'Compra cancelada: histórico protegido.'; end if;
  if exists(select 1 from public.jubarte_installments i join public.jubarte_card_payments pay
    on pay.user_id=i.user_id and pay.invoice_id=i.invoice_id
    where i.user_id=u and i.purchase_id=p_purchase) then
    raise exception 'Compra com parcela paga: histórico protegido.';
  end if;
  perform 1 from public.jubarte_categories where user_id=u and id=p_category and kind='expense' and not archived for update;
  if not found then raise exception 'Categoria de despesa inválida ou arquivada.'; end if;
  update public.jubarte_purchases set category_id=p_category,description=p_description,purchase_date=p_date,
    total_cents=p_total,installment_count=p_count,previous_paid=p_paid where user_id=u and id=p_purchase;
  -- As parcelas que continuam com o mesmo número mantêm seus IDs.
  delete from public.jubarte_installments where user_id=u and purchase_id=p_purchase and (number<=p_paid or number>p_count);
  for n in (p_paid+1)..p_count loop
    m := (p_first_month+make_interval(months=>n-p_paid-1))::date;
    iid := jubarte_private.invoice(cid,m,'detailed','Fatura do cartão');
    if n=p_paid+1 and p_date>(select closing_date from public.jubarte_invoices where user_id=u and id=iid) then
      raise exception 'Compra posterior ao fechamento da primeira fatura.';
    end if;
    amount := p_total/p_count + case when n<=p_total%p_count then 1 else 0 end;
    insert into public.jubarte_installments(user_id,card_id,purchase_id,invoice_id,number,amount_cents)
    values(u,cid,p_purchase,iid,n,amount)
    on conflict(user_id,purchase_id,number) do update set invoice_id=excluded.invoice_id,amount_cents=excluded.amount_cents;
  end loop;
  -- Conferir após todas as realocações evita contar temporariamente parcelas antigas.
  if exists(select 1 from public.jubarte_installments i where i.user_id=u and i.invoice_id in
    (select invoice_id from public.jubarte_installments where user_id=u and purchase_id=p_purchase)
    group by i.invoice_id having sum(i.amount_cents)>100000000000) then
    raise exception 'Fatura excede o limite de valor.';
  end if;
  return p_purchase;
end $$;

create function jubarte_private.cancel_purchase(p_purchase uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare u uuid:=jubarte_private.actor(); cid uuid;
begin
  select card_id into cid from public.jubarte_purchases where user_id=u and id=p_purchase;
  if not found then raise exception 'Compra inválida.'; end if;
  -- Cancelar pendências é permitido até em cartão arquivado, sem tocar nos pagamentos.
  perform 1 from public.jubarte_cards where user_id=u and id=cid for update;
  perform 1 from public.jubarte_purchases where user_id=u and id=p_purchase for update;
  delete from public.jubarte_installments i where i.user_id=u and i.purchase_id=p_purchase
    and not exists(select 1 from public.jubarte_card_payments pay where pay.user_id=u and pay.invoice_id=i.invoice_id);
  update public.jubarte_purchases set archived=true where user_id=u and id=p_purchase;
  return p_purchase;
end $$;

create function public.jubarte_update_purchase(p_purchase uuid,p_category uuid,p_description text,p_date date,p_total bigint,p_count integer,p_paid integer,p_first_month date)
returns uuid language sql security invoker set search_path='' as $$ select jubarte_private.update_purchase(p_purchase,p_category,p_description,p_date,p_total,p_count,p_paid,p_first_month) $$;
create function public.jubarte_cancel_purchase(p_purchase uuid)
returns uuid language sql security invoker set search_path='' as $$ select jubarte_private.cancel_purchase(p_purchase) $$;
revoke all on function jubarte_private.update_purchase(uuid,uuid,text,date,bigint,integer,integer,date),jubarte_private.cancel_purchase(uuid),
  public.jubarte_update_purchase(uuid,uuid,text,date,bigint,integer,integer,date),public.jubarte_cancel_purchase(uuid) from public,anon,authenticated;
grant execute on function jubarte_private.update_purchase(uuid,uuid,text,date,bigint,integer,integer,date),jubarte_private.cancel_purchase(uuid),
  public.jubarte_update_purchase(uuid,uuid,text,date,bigint,integer,integer,date),public.jubarte_cancel_purchase(uuid) to authenticated;
