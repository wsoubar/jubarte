-- Executar como administrador somente num ambiente autorizado. Todos os dados são revertidos.
-- Requer ao menos um membro. Não cria usuários Auth nem habilita cadastro externo.
begin;
create temporary table card_test_context (u uuid, a uuid, c uuid, cat uuid, inv uuid);
insert into card_test_context(u) select user_id from public.jubarte_members limit 1;
do $$ begin if not exists(select 1 from card_test_context) then raise exception 'Teste requer membro autorizado.'; end if; end $$;
grant select,update on card_test_context to authenticated;
select set_config('request.jwt.claim.sub',(select u::text from card_test_context),true);
set local role authenticated;
with a as (insert into public.jubarte_accounts(user_id,name,initial_cents,initial_date)
  select u,'Teste transacional V3',0,'2020-01-01' from card_test_context returning id)
update card_test_context set a=(select id from a);
with c as (insert into public.jubarte_cards(user_id,account_id,name,closing_day,due_day)
  select u,a,'Teste V3',31,10 from card_test_context returning id)
update card_test_context set c=(select id from c);
with cat as (insert into public.jubarte_categories(user_id,name,kind)
  select u,'Teste V3','expense' from card_test_context returning id)
update card_test_context set cat=(select id from cat);
insert into public.jubarte_preferences(user_id,card_mode) select u,'detailed' from card_test_context
on conflict(user_id) do update set card_mode='detailed';
select public.jubarte_create_purchase(c,cat,'Compra 10x130','2026-01-10',130000,10,2,'2026-03-01') from card_test_context;
update card_test_context set inv=(select id from public.jubarte_invoices where card_id=card_test_context.c order by month limit 1);
do $$ declare cxt record; begin
  select * into cxt from card_test_context;
  if (select count(*) from public.jubarte_installments where card_id=cxt.c)<>8
    or (select sum(amount_cents) from public.jubarte_installments where card_id=cxt.c)<>104000 then raise exception 'Parcelamento incorreto.'; end if;
  if exists(select 1 from public.jubarte_installments where card_id=cxt.c and number<3) then raise exception 'Histórico anterior recriado.'; end if;
  perform public.jubarte_pay_invoice(cxt.inv,cxt.a,'2026-03-10');
  if (select amount_cents from public.jubarte_card_payments where invoice_id=cxt.inv)<>13000 then raise exception 'Pagamento incorreto.'; end if;
  begin
    perform public.jubarte_pay_invoice(cxt.inv,cxt.a,'2026-03-10');
    raise exception 'Pagamento duplicado permitido.';
  exception when unique_violation then null; end;
  begin
    perform public.jubarte_create_purchase(cxt.c,cxt.cat,'Tentativa','2026-01-10',100,1,0,'2026-03-01');
    raise exception 'Inclusão em fatura paga permitida.';
  exception when raise_exception then
    if sqlerrm <> 'Fatura paga: histórico protegido.' then raise; end if;
  end;
  begin
    update public.jubarte_card_payments set amount_cents=1 where invoice_id=cxt.inv;
    raise exception 'Escrita direta permitida.';
  exception when insufficient_privilege then null; end;
end $$;
-- Identidade sem autorização não pode ler os registros nem usar RPC elevada.
select set_config('request.jwt.claim.sub','eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',true);
do $$ declare cxt record; begin
  select * into cxt from card_test_context;
  if exists(select 1 from public.jubarte_invoices where card_id=cxt.c) then raise exception 'Vazamento entre usuários.'; end if;
  begin
    perform public.jubarte_pay_invoice(cxt.inv,cxt.a,'2026-03-10');
    raise exception 'Não autorizado conseguiu pagar.';
  exception when raise_exception then
    if sqlerrm <> 'Usuário não autorizado.' then raise; end if;
  end;
end $$;
rollback;
