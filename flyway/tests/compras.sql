-- Cenário V4 como administrador em ambiente autorizado; termina com rollback.
-- Reutiliza um membro existente sem criar usuários Auth ou alterar configurações.
begin;
create temporary table purchase_test_context (u uuid,a uuid,c uuid,cat uuid,p uuid,i uuid,original_installment uuid);
insert into purchase_test_context(u) select user_id from public.jubarte_members limit 1;
do $$ begin if not exists(select 1 from purchase_test_context) then raise exception 'Teste requer membro autorizado.'; end if; end $$;
grant select,update on purchase_test_context to authenticated;
select set_config('request.jwt.claim.sub',(select u::text from purchase_test_context),true);
set local role authenticated;
with a as (insert into public.jubarte_accounts(user_id,name,initial_cents,initial_date)
  select u,'Teste transacional V4',0,'2020-01-01' from purchase_test_context returning id)
update purchase_test_context set a=(select id from a);
with cat as (insert into public.jubarte_categories(user_id,name,kind)
  select u,'Teste V4','expense' from purchase_test_context returning id)
update purchase_test_context set cat=(select id from cat);
with c as (insert into public.jubarte_cards(user_id,account_id,name,closing_day,due_day)
  select u,a,'Teste V4',31,10 from purchase_test_context returning id)
update purchase_test_context set c=(select id from c);
insert into public.jubarte_preferences(user_id,card_mode) select u,'detailed' from purchase_test_context
on conflict(user_id) do update set card_mode='detailed';
update purchase_test_context set p=public.jubarte_create_purchase(c,cat,'Compra 10x130','2026-01-10',130000,10,2,'2026-03-01');
update purchase_test_context set original_installment=(select id from public.jubarte_installments where purchase_id=p and number=3);
select public.jubarte_update_purchase(p,cat,'Compra corrigida','2026-01-10',150000,10,2,'2026-03-01') from purchase_test_context;
do $$ declare ctx record; begin
  select * into ctx from purchase_test_context;
  if (select count(*) from public.jubarte_installments where purchase_id=ctx.p)<>8
    or (select sum(amount_cents) from public.jubarte_installments where purchase_id=ctx.p)<>120000
    or (select id from public.jubarte_installments where purchase_id=ctx.p and number=3)<>ctx.original_installment then
    raise exception 'Edição não preservou valores/numeração/identificação.';
  end if;
end $$;
update purchase_test_context set i=(select invoice_id from public.jubarte_installments where purchase_id=p and number=3);
select public.jubarte_pay_invoice(i,a,'2026-03-10') from purchase_test_context;
do $$ declare ctx record; begin
  select * into ctx from purchase_test_context;
  begin
    perform public.jubarte_update_purchase(ctx.p,ctx.cat,'Edição proibida','2026-01-10',1000,3,1,'2026-03-01');
    raise exception 'Edição de compra paga permitida.';
  exception when raise_exception then
    if sqlerrm<>'Compra com parcela paga: histórico protegido.' then raise; end if;
  end;
end $$;
select public.jubarte_cancel_purchase(p) from purchase_test_context;
select public.jubarte_cancel_purchase(p) from purchase_test_context;
do $$ declare ctx record; begin
  select * into ctx from purchase_test_context;
  if (select count(*) from public.jubarte_installments where purchase_id=ctx.p)<>1
    or (select id from public.jubarte_installments where purchase_id=ctx.p)<>ctx.original_installment
    or (select amount_cents from public.jubarte_card_payments where invoice_id=ctx.i)<>15000
    or not (select archived from public.jubarte_purchases where id=ctx.p) then
    raise exception 'Cancelamento não preservou histórico pago.';
  end if;
  begin
    update public.jubarte_purchases set archived=false where id=ctx.p;
    raise exception 'Escrita direta permitida.';
  exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub','eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',true);
do $$ declare ctx record; begin
  select * into ctx from purchase_test_context;
  if exists(select 1 from public.jubarte_purchases where id=ctx.p) then raise exception 'Vazamento de compra.'; end if;
  begin
    perform public.jubarte_cancel_purchase(ctx.p);
    raise exception 'Não autorizado conseguiu cancelar.';
  exception when raise_exception then
    if sqlerrm<>'Usuário não autorizado.' then raise; end if;
  end;
end $$;
rollback;
