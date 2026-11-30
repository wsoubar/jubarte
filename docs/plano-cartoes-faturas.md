# Plano de cartões e faturas

## Objetivo e limites

Permitir o controle de cartões vinculados às contas, com compras detalhadas ou faturas cadastradas como despesa única. Cada usuário terá seus próprios dados e preferências; não haverá cadastro externo. O acesso continuará sujeito à criação e autorização administrativas.

A execução será dividida em fases para controlar o contexto. Ao final de cada fase, registrar neste documento o que foi feito, os testes, decisões e pendências. Atualizar também o README e os demais documentos afetados. Não iniciar a execução deste plano sem autorização.

## Contexto do Supabase

- [Discovery](migracao-supabase/discovery.md) descreve a origem compartilhada e um inventário histórico; suas informações são um retrato de 06/11/2026, não o estado atual.
- [Execução](migracao-supabase/execucao.md) registra que o destino independente `omduuwlmkyfdupzgqtpq` foi criado e recebeu os dados, estruturas e triggers; a origem `ytaafzzgstwmnozsdfcw` foi preservada. A configuração local foi apontada ao destino e a publicação no GitHub Pages foi adiada naquela execução.
- No destino, a estrutura e a finalização foram aplicadas separadamente; as migrações SQL históricas não foram alteradas. Não presumir que seus nomes ou checksums correspondam ao histórico de migração efetivamente registrado. Confirmar o estado atual antes de qualquer alteração remota.
- O documento de execução registra cadastro público desabilitado no destino. Confirmar o estado atual sem habilitá-lo. Nunca executar `supabase db reset`, reaplicar a importação ou modificar a origem compartilhada.

## Fase 1 — Flyway e diagnóstico

1. Inventariar, em leitura, o esquema e os históricos locais e do destino, as versões de PostgreSQL e as ferramentas disponíveis. Identificar diferenças entre as migrações históricas e a estrutura efetivamente aplicada no destino.
2. Definir uma estratégia de baseline que represente o banco existente sem reaplicar scripts ou marcar alterações futuras como executadas. Validar a estratégia em uma cópia ou ambiente local representativo antes de executá-la remotamente.
3. Configurar o Flyway e um procedimento reproduzível para migrações futuras, com credenciais fora do repositório e confirmação explícita do alvo. Não colocar senhas em variáveis `VITE_*`.
4. Documentar comandos, pré-requisitos, validação, recuperação e limites. Preparar e testar o procedimento antes de qualquer aplicação no destino; registrar resultados e pendências.

## Fase 2 — Regras e desenho

- Detalhar cartões, compras, parcelas, faturas e pagamentos, inclusive datas de fechamento e vencimento, meses curtos e divisão de centavos.
- Definir a troca da preferência quando houver faturas em aberto e proteger o histórico já pago. Uma fatura deverá ter uma única origem: detalhada ou manual.
- Definir edição, cancelamento e correção de compras e parcelas já pagas, sem alterar pagamentos silenciosamente. Definir a contabilização em saldos, despesas e relatórios sem duplicidade.
- Documentar as decisões e eventuais pontos que precisem de escolha do usuário.

## Fase 3 — Dados e segurança

- Preparar migração versionada com Flyway para os dados necessários, sem alterar registros financeiros existentes.
- Aplicar RLS, autorização por `jubarte_members`, referências por proprietário e validações coerentes entre banco e aplicação.
- Testar migração e regras localmente, incluindo tentativas de acesso e associação entre usuários. Preparar o procedimento de aplicação e validação no destino real.

## Fase 4 — Cartões e preferências

- Permitir vários cartões por conta, com nome, fechamento, vencimento e arquivamento que preserve o histórico.
- Adicionar preferência individual entre **compras detalhadas** e **fatura como despesa única**. Alterar a preferência não apagará o histórico.
- Manter demonstração em memória, responsividade e temas. Atualizar documentação e validar os fluxos.

## Fase 5 — Compras e parcelamentos

- Cadastrar descrição, data, categoria, valor total e quantidade de parcelas, com prévia de valores e faturas antes de salvar.
- Permitir registrar compra já em andamento, informando parcelas já pagas e a fatura da primeira parcela pendente. Preservar os dados originais sem lançar novamente parcelas anteriores nem alterar o saldo atual.
- Exemplo: compra de R$ 1.300,00 em 10 parcelas de R$ 130,00, com duas pagas, gera parcelas pendentes de 3/10 a 10/10. As duas anteriores são informação histórica.
- Testar distribuição de centavos, datas e limites, e documentar o uso.

## Fase 6 — Faturas e pagamentos

- Exibir os cartões de cada conta e suas faturas por mês, com vencimento, valor e situação. As faturas detalhadas listam compras e parcelas; as manuais registram valor e vencimento sem exigir compras.
- Permitir registrar manualmente o pagamento e a conta de saída. Integrar saldos, projeções e relatórios de modo que compras e pagamento não dupliquem despesas.
- Validar os fluxos completos, a troca de modo e a preservação de histórico. Atualizar a documentação.

## Fase 7 — Validação e entrega

- Executar testes relevantes de domínio, banco, interface e build; revisar o diff e a documentação.
- Validar no Supabase real a migração, a autenticação, o isolamento entre usuários e os fluxos de cartões, distinguindo essas verificações dos testes locais.
- Registrar resultados, limitações e etapas externas pendentes. Não publicar, fazer commit ou push sem autorização específica.

## Acompanhamento

| Fase | Situação | Resultados e pendências |
| --- | --- | --- |
| 1 | Em andamento | Conexão PostgreSQL validada e baseline Flyway versão 1 registrado no destino independente. Histórico protegido com RLS e revogação de acesso público; proteção registrada também no histórico Supabase. Backup local do schema public criado em 30/11/2026 em `.migration-private/backups/`; `pg_restore --list` confirmou leitura do arquivo. A pedido do usuário, o teste de restauração fica para depois. Auth e Storage não estão incluídos. Ainda faltam consolidar o procedimento operacional e validar migrações posteriores. |
| 2 | Em andamento | Regras iniciais registradas em `docs/regras-cartoes-faturas.md`; ainda precisam ser refletidas na implementação e nos testes. |
| 3 e 4 | Não iniciadas | Aguardam implementação e validação. |
| 5 | Em andamento | Cálculos de datas e parcelas iniciados em `src/cards.ts`; ainda não integrados à interface ou ao banco. |
| 6 e 7 | Não iniciadas | Aguardam implementação e validação. |
