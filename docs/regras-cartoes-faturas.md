# Regras propostas para cartões e faturas

Este documento registra as regras do plano. V3/V4 implementam criação, pagamento e correções de compras; cartões/preferências e compras já têm interface. Faturas/pagamentos e integração financeira visual seguem para a fase 6. Consulte `dados-cartoes-faturas.md` para o contrato e os limites entregues.

## Cartões e preferência

- Cada cartão pertence a um único usuário e está vinculado a uma conta desse usuário. A conta é a sugestão para pagamento; outra conta ativa do mesmo usuário pode ser escolhida no pagamento.
- A preferência individual determina o modo sugerido para **novas** faturas. Uma fatura já criada mantém seu modo, inclusive quando está aberta; a troca não converte dados nem cria outra fatura para o mesmo cartão e vencimento.
- Uma fatura é manual ou detalhada, nunca ambas. Após trocar a preferência, faturas já existentes continuam sendo editadas no modo original. Faturas seguintes usam a nova preferência.
- Cartões arquivados mantêm histórico e não recebem novas compras ou faturas. Não armazenar número completo, código de segurança ou credenciais do cartão.

## Datas e parcelas

- Fechamento e vencimento são dias de 1 a 31; em meses menores, usar o último dia do mês. Datas são de calendário, sem horário, e o dia atual usa `America/Sao_Paulo`.
- Para calcular a sugestão de fatura da primeira parcela, uma compra até o dia de fechamento, inclusive, pertence à fatura com esse fechamento; após ele, pertence à próxima. O vencimento deve ser posterior ao fechamento: se o dia de vencimento for maior que o de fechamento, ocorre no mesmo mês; caso contrário, no mês seguinte. A prévia permitirá confirmar a fatura sugerida antes de salvar.
- Cada parcela seguinte pertence à fatura do mês seguinte. A fatura recebe datas explícitas no momento de sua criação; alteração da configuração do cartão vale apenas para faturas ainda não criadas.
- Dividir o valor total inteiro em centavos entre as parcelas; distribuir um centavo adicional às primeiras parcelas até esgotar o resto. A soma das parcelas deve ser exatamente igual ao total. O usuário verá essa distribuição antes de confirmar.
- Para uma compra já iniciada, informar total de parcelas, parcelas anteriores já pagas e a primeira fatura pendente. Os números anteriores são informação histórica, sem criar despesas nem movimentações financeiras retroativas. Exemplo: R$ 1.300,00 em 10 parcelas, duas anteriores pagas: parcelas pendentes 3/10 a 10/10 de R$ 130,00.

## Pagamento, histórico e relatórios

- A compra no cartão não altera imediatamente o saldo bancário. O pagamento manual integral da fatura baixa a conta escolhida na data informada; pagamentos parciais, juros, multas e estornos dependem de regras próprias e não estão incluídos nesta etapa.
- Em projeções, uma fatura não paga afeta o saldo previsto no vencimento. No realizado, afeta o saldo na data do pagamento. Uma fatura paga não pode também ser contada como pendência.
- Faturas detalhadas atribuem as despesas às categorias das parcelas na data de pagamento; faturas manuais usam uma categoria de despesa escolhida pelo usuário. O pagamento não deve gerar outra despesa além desses valores. Nas pendências, usar o vencimento.
- Impedir novas compras, edição de valores e exclusão de itens de fatura paga. Impedir a alteração da compra que modifique parcelas pagas. Correções em faturas abertas devem preservar a soma e a identificação das parcelas, sem modificar valores de outras faturas pagas.
- Manter faturas e compras arquivadas no histórico e relatórios. Excluir ou reabrir um pagamento requer ação explícita e regras específicas; não executar ajustes automáticos de saldo.

## Segurança e validação

- Cartões, preferências, faturas, compras e parcelas pertencem ao usuário autenticado e autorizado. Todas as referências entre eles e as contas/categorias devem ser compostas por usuário e identificador; RLS deve proteger leitura e escrita.
- Cadastro público permanece desabilitado. A demonstração conserva os dados somente em memória. Dinheiro usa centavos inteiros em BRL.
- Validar as regras em testes de domínio, banco e interface; a aplicação de migração e o acesso real com dois usuários exigem verificação separada no Supabase.

## Limites da primeira implementação

A V4 permite editar compras sem nenhuma parcela paga neste sistema, conservando IDs por número, e cancelar somente pendências. O cancelamento arquiva a compra, preserva faturas/parcelas pagas/pagamentos e não representa estorno. A interface pede confirmação para cancelar. Faturas vazias são preservadas e não podem ser pagas. Correção de fatura manual e reabertura de pagamentos continuam exigindo operações adicionais; não há correção por escrita direta nas tabelas.


## Entrega da fase 6

- Fatura manual aberta: corrigir descrição, categoria e valor, preservando cartão, mês de fechamento e datas. Trocar preferência não impede corrigir a existente. Cartão arquivado exige restauração para edição.
- Pagamento exige confirmação integral, conta ativa própria e data até hoje, nunca antes do início da conta ou das compras incluídas. Cartão arquivado permite quitar fatura. Fatura vazia não pode ser paga.
- Uma fatura paga não admite edição ou novo pagamento; não existe reabertura, pagamento parcial ou estorno nesta versão.
- A integração financeira utiliza movimentações derivadas em memória, visíveis em relatórios e saldos. Ações comuns de edição, exclusão e efetivação encaminham para a fatura ou ficam indisponíveis.
