-- Cenário V5: somente em alvo autorizado, com um membro existente; sempre rollback.
begin;
create temporary table invoice_test_context (u uuid,a uuid,other_a uuid,c uuid,cat uuid,i uuid,p uuid,empty_i uuid);
insert into invoice_test_context(u) select user_id from public.jubarte_members limit 1;
do $$ begin if not exists(select 1 from invoice_test_context) then raise exception 'Teste requer membro autorizado.'; end if; end $$;
grant select,update on invoice_test_context to authenticated;
select set_config('request.jwt.claim.sub',(select u::text from invoice_test_context),true);
set local role authenticated;
with a as (insert into public.jubarte_accounts(user_id,name,initial_cents,initial_date)
  select u,'Teste V5 origem',0,'2020-01-01' from invoice_test_context returning id)
update invoice_test_context set a=(select id from a);
with a as (insert into public.jubarte_accounts(user_id,name,initial_cents,initial_date)
  select u,'Teste V5 pagamento',0,'2020-01-01' from invoice_test_context returning id)
update invoice_test_context set other_a=(select id from a);
with cat as (insert into public.jubarte_categories(user_id,name,kind)
  select u,'Teste V5','expense' from invoice_test_context returning id)
update invoice_test_context set cat=(select id from cat);
with c as (insert into public.jubarte_cards(user_id,account_id,name,closing_day,due_day)
  select u,a,'Teste V5',31,10 from invoice_test_context returning id)
update invoice_test_context set c=(select id from c);
insert into public.jubarte_preferences(user_id,card_mode) select u,'manual' from invoice_test_context
on conflict(user_id) do update set card_mode='manual';
update invoice_test_context set i=public.jubarte_create_manual_invoice(c,'2026-02-01',cat,'Manual inicial',500);
update public.jubarte_cards set closing_day=15,due_day=20 where id=(select c from invoice_test_context);
update public.jubarte_preferences set card_mode='detailed' where user_id=(select u from invoice_test_context);
select public.jubarte_update_manual_invoice(i,cat,'Manual corrigida',701) from invoice_test_context;
do $$ declare ctx record; begin
  select * into ctx from invoice_test_context;
  if not exists(select 1 from public.jubarte_invoices where id=ctx.i and mode='manual' and manual_cents=701
    and description='Manual corrigida' and month='2026-02-01' and closing_date='2026-02-28' and due_date='2026-03-10') then
    raise exception 'Correção alterou identificação, datas ou modo da fatura.';
  end if;
end $$;
select public.jubarte_pay_invoice(i,other_a,'2026-03-10') from invoice_test_context;
do $$ declare ctx record; begin
  select * into ctx from invoice_test_context;
  if not exists(select 1 from public.jubarte_card_payments where invoice_id=ctx.i and account_id=ctx.other_a and amount_cents=701) then
    raise exception 'Pagamento não usou a conta escolhida/valor corrigido.';
  end if;
  begin
    perform public.jubarte_update_manual_invoice(ctx.i,ctx.cat,'Proibida',1);
    raise exception 'Edição de fatura paga permitida.';
  exception when raise_exception then
    if sqlerrm<>'Fatura paga: histórico protegido.' then raise; end if;
  end;
  begin
    perform public.jubarte_pay_invoice(ctx.i,ctx.a,'2026-03-10');
    raise exception 'Pagamento duplicado permitido.';
  exception when raise_exception then
    if sqlerrm<>'Fatura já paga: histórico protegido.' then raise; end if;
  end;
end $$;
update invoice_test_context set p=public.jubarte_create_purchase(c,cat,'Compra cancelada','2026-01-01',100,1,0,'2026-04-01');
update invoice_test_context set empty_i=(select invoice_id from public.jubarte_installments where purchase_id=p);
select public.jubarte_cancel_purchase(p) from invoice_test_context;
do $$ declare ctx record; begin
  select * into ctx from invoice_test_context;
  begin
    perform public.jubarte_pay_invoice(ctx.empty_i,ctx.a,'2026-05-10');
    raise exception 'Pagamento de fatura vazia permitido.';
  exception when raise_exception then
    if sqlerrm<>'Fatura sem parcelas: não há valor a pagar.' then raise; end if;
  end;
  if (select count(*) from public.jubarte_card_payments where invoice_id in (ctx.i,ctx.empty_i))<>1 then
    raise exception 'Quantidade de pagamentos inválida.';
  end if;
  begin
    update public.jubarte_invoices set manual_cents=1 where id=ctx.i;
    raise exception 'Escrita direta permitida.';
  exception when insufficient_privilege then null;
  end;
end $$;
rollback;
