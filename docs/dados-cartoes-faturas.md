# Banco de cartões e faturas — V3

## Modelo e operações

A V3 acrescenta `jubarte_invoices`, `jubarte_purchases`, `jubarte_installments` e `jubarte_card_payments`. Valores inteiros em centavos, limite de R$ 1 bilhão por compra/fatura, de 1 a 1.200 parcelas e ao menos um centavo por parcela. `month` é o primeiro dia do mês de **fechamento**, não necessariamente o mês do vencimento. Fechamento e vencimento ficam gravados na fatura e não são recalculados quando o cartão muda.

Uma compra guarda total, quantidade de parcelas e `previous_paid`. Somente as parcelas restantes são criadas, com a numeração original. As anteriores não criam faturas, pagamentos ou lançamentos retroativos. O resto da divisão em centavos considera a posição original, inclusive das parcelas históricas.

A escrita dos novos registros não é liberada diretamente aos clientes. Usar as RPCs públicas:

- `jubarte_create_purchase(p_card, p_category, p_description, p_date, p_total, p_count, p_paid, p_first_month)`: grava compra, faturas e parcelas numa transação. Qualquer conflito desfaz tudo.
- `jubarte_create_manual_invoice(p_card, p_month, p_category, p_description, p_cents)`: registra uma fatura manual com categoria de despesa, sem compras.
- `jubarte_pay_invoice(p_invoice, p_account, p_date)`: calcula e registra o valor integral. Não recebe um valor arbitrário do cliente. Uma restrição única impede dois pagamentos da mesma fatura.

Todas retornam o UUID criado. Uma repetição de pagamento é recusada; o cliente deve recarregar após erro de rede antes de repetir a operação. A criação de compra não possui chave de idempotência: não repetir automaticamente uma requisição cujo resultado ficou desconhecido.

As entradas públicas são `SECURITY INVOKER`. As implementações transacionais ficam em `jubarte_private`, fora do schema público da API, com `SECURITY DEFINER`, `search_path` vazio, identidade obtida exclusivamente de `auth.uid()` e autorização por `jubarte_members`. Clientes não recebem execução dos auxiliares internos. As tabelas têm somente SELECT com RLS por proprietário; referências compostas também impedem mistura de usuários e cartões.

As gravações bloqueiam o cartão antes de alterar suas faturas, serializando compras e pagamentos concorrentes. Categorias e contas utilizadas são verificadas e bloqueadas. Contas/categorias de outro usuário, categorias de receita, contas de pagamento arquivadas e pagamentos futuros ou anteriores ao saldo inicial são recusados. Compras posteriores ao fechamento da primeira fatura ou posteriores ao pagamento também são recusadas.

## Modos, histórico e correções

Uma fatura existente mantém o modo original. Novas faturas devem seguir a preferência vigente. Se uma compra precisar criar fatura detalhada num mês manual, toda a operação é recusada. A mudança de preferência não converte nem duplica faturas.

Faturas pagas não recebem novas parcelas. Compra, parcelas, fatura e pagamento são imutáveis pelas permissões atuais, inclusive antes do pagamento. Isso protege o histórico enquanto as operações de correção não forem implementadas. Edição/cancelamento de compras abertas, edição de fatura manual, arquivamento de compras e reabertura/exclusão de pagamentos **não estão disponíveis nesta entrega de banco**. Não corrigir pela tabela ou apagar dados para contornar a restrição. Antes de disponibilizar edição na interface, acrescentar RPCs e migração próprias, com proteção das parcelas pagas e testes.

Cartões e contas podem ser arquivados preservando faturas; o pagamento continua permitido com outra conta ativa. Mudanças da data inicial das contas e do tipo das categorias não podem invalidar movimentações de cartões. Trocar a conta vinculada ao cartão preserva a conta dos pagamentos registrados e não pode colocar faturas pendentes antes do início da nova conta.

## Contabilização e integração

`src/invoices.ts` oferece `withCardEntries`: uma despesa derivada por parcela detalhada ou uma por fatura manual. Antes do pagamento, usa conta do cartão e vencimento; depois, conta escolhida e data paga. O pagamento não gera uma despesa adicional e nada é inserido em `jubarte_entries`. A função pode ser reaplicada sem duplicação e preserva categorias e compras arquivadas.

Tipos e carregamento estão em `src/types.ts` e `src/data.ts`. A ordenação das preferências usa `user_id`, pois essa tabela não possui coluna `id`. A derivação financeira ainda não foi conectada às telas, ao dashboard e aos relatórios: será integrada junto aos fluxos de cartões para que lançamentos derivados não abram o formulário de lançamentos comuns.

## Verificação reproduzível

`npm test` executa os cenários de domínio e PGlite em `src/invoices.test.ts` e `src/invoices.database.test.ts`: parcelamento iniciado, divisão de centavos, atomicidade, conflito de modos, datas de fevereiro, pagamento integral, restrições de histórico, pais e isolamento entre dois membros fictícios.

`flyway/tests/cartoes.sql` pode ser executado por administrador em conexão previamente conferida. Exige um membro existente; cria os registros financeiros de teste numa transação e termina com `ROLLBACK`. Não cria nem copia usuários Auth. Testa criação, valor pendente, pagamento duplicado, inclusão em fatura paga, escrita direta e identidade não autorizada. Se uma ferramenta interromper o script, confirmar o rollback/encerramento da conexão.

Os fluxos de cartões/preferências da fase 4 foram testados no navegador em demonstração. Compras/faturas/pagamentos pela interface e a validação com dois usuários **Auth reais pela API** continuam pendentes e separados dos testes SQL e locais. Cadastro externo permanece desabilitado; não houve alteração de configuração Auth.
