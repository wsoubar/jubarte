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
| 1 | Concluída | Criação por V1/V2, validação e reexecução Flyway testadas em PostgreSQL 17 local; backup restaurado localmente e estrutura anterior comparada. Histórico real validado pelo executor seguro. Resultados e limites em `docs/validacao-flyway.md`. |
| 2 | Desenho inicial concluído | Regras e contrato inicial documentados em `docs/regras-cartoes-faturas.md` e `docs/dados-cartoes-faturas.md`. Correções de compras abertas entregues na V4; edição de fatura manual aberta entregue na V5. |
| 3 | Base inicial concluída | V3 de compras, parcelas, faturas e pagamentos e V4 de correções de compras aplicadas pelo Flyway no destino. RLS, referências e RPCs transacionais verificadas; criação completa V1–V3 e concorrência testadas em PostgreSQL 17 local. Cenário SQL remoto executado com rollback. Correção de fatura manual entregue na V5; isolamento com dois usuários Auth reais pendente na fase 7. |
| 4 | Interface implementada | Telas de cartões agrupados por conta, cadastro/edição, arquivamento/restauração, atalhos por conta e preferência individual em Configurações. Demonstração em memória, temas e responsividade validados. 48 testes de domínio/banco e 11 de navegador passaram; build passou. Verificação autenticada real descrita no registro da fase abaixo. |
| 5 | Concluída; validação Auth real na fase 7 | Interface de compras por cartão, cadastro e prévia, parcelamento iniciado, edição aberta e cancelamento de pendências. V4 aplicada no destino. 61 testes de domínio/banco, 16 de navegador, build e SQL remoto com rollback passaram. Login real continua recusado; detalhes abaixo. |
| 6 | Concluída; Auth real na fase 7 | Faturas manuais/detalhadas, edição manual aberta, pagamento integral por conta escolhida e integração financeira. V5 aplicada pelo Flyway; resultados no registro abaixo. |
| 7 | Em andamento | Regressão local e histórico Flyway validados em 01/12/2026. Aceitação com Auth real e isolamento entre dois usuários autorizados permanecem pendentes por credenciais recusadas. Cadastro externo continua fechado. |

### Validação e entrega — fase 7 — 01/12/2026

- Passaram 72 testes Vitest/PGlite, 21 testes Playwright e o build; este manteve os avisos de anotações do Zod e tamanho dos chunks. Os testes de navegador usam demonstração ou Auth/REST simulados.
- No destino independente, `flyway info` confirmou V2–V5 com sucesso e `flyway validate` aprovou seis migrações. A tentativa de login com as credenciais locais retornou `invalid_credentials`.
- Permanecem pendentes a aceitação autenticada dos fluxos de cartões e o isolamento por API entre dois usuários Auth reais autorizados. Não houve alteração de senha, criação de usuários, publicação ou push. A fase não pode ser considerada concluída até essas verificações.

### Plano registrado para possível retomada

Por decisão do usuário, as atividades abaixo não serão executadas agora. Este registro não constitui autorização para iniciá-las.

1. Preparar acesso a dois usuários autorizados no Supabase, sem compartilhar senhas no chat, e definir a limpeza dos dados de teste antes de criá-los.
2. Validar com sessão real cartões, compras, faturas e pagamentos, incluindo saldos, projeções e relatórios.
3. Conferir o isolamento de leitura e alteração dos dados entre as duas sessões reais.
4. Corrigir eventuais falhas, repetir os cenários afetados e executar os testes automatizados pertinentes.
5. Revisar trechos desatualizados da documentação e registrar os resultados antes de considerar a fase 7 concluída.

Para avaliação futura, fora do escopo necessário para concluir esta fase: pagamento parcial de fatura, estorno e reabertura de pagamentos. Esses recursos dependem de definição de regras antes de qualquer implementação.

### Entrega da base V3 — 30/11/2026

- Backup local pré-V3 do schema public: `.migration-private/backups/jubarte-pre-v3-20261130T233946Z.dump` (58.790 bytes), sem Auth/Storage. Não substitui backup integral do projeto.
- V3 validada com criação V1–V3 em banco vazio PostgreSQL 17.12 e aplicada por Flyway no destino PostgreSQL 17.11; checksums verificados. V1/V2 preservadas.
- 48 testes locais passaram; build passou com avisos preexistentes de Zod e tamanho de chunks. O cenário `flyway/tests/cartoes.sql` passou localmente e no Supabase e terminou com rollback. Teste de pagamento concorrente em duas conexões locais aceitou somente um pagamento.
- Advisors de segurança sem novos achados: permanecem proteção contra senhas vazadas desabilitada, RPC de autorização SECURITY DEFINER intencional e histórico Flyway com RLS sem policy intencional. Nenhuma configuração Auth foi alterada.
- Próxima execução: telas de cartões e preferências (fase 4); depois compras com prévia e faturas/pagamentos, conectando a derivação financeira e implementando correções transacionais antes de permitir edição. Não há módulo utilizável pela interface ainda.

### Interface de cartões e preferências — fase 4

- Commit da etapa anterior: `60c29b7` (base transacional V3). Sem push. As alterações da interface constituem a próxima entrega.
- `src/CardsPage.tsx` implementa os cartões por conta e o formulário com prévia de datas. Conta arquivada preserva cartões e permite editar o vínculo atual, mas não recebe novos cartões. Arquivamento de cartão é reversível e preserva histórico.
- Configurações salva a preferência por usuário com upsert em `jubarte_preferences`. A preferência vale para novas faturas; nenhuma fatura existente é convertida. A demonstração conserva o modo apenas em memória.
- Os três novos testes `e2e/cards.spec.ts` cobrem múltiplos cartões, troca de conta, edição, arquivamento/restauração, preferência entre páginas e descarte ao recarregar, conta arquivada e layout móvel/tema escuro. A suíte completa passou: 11 testes de navegador, além dos 48 Vitest/PGlite. Build passou com os avisos preexistentes de Zod/chunks.
- Neste ambiente não existe `/usr/bin/chromium`; os testes passaram com `CI=true npm run test:e2e`, usando o Chromium já instalado pelo Playwright. Nenhum pacote foi instalado.
- Não houve nova migração, alteração de Auth ou gravação financeira remota nesta fase. Compras/faturas/pagamentos e integração financeira visual continuam pendentes nas fases 5 e 6.
- A tentativa de login real em modo somente leitura foi recusada pelo Supabase com `Invalid login credentials` usando `.migration-private/login.json`. Portanto carregamento e gravação de cartões/preferências com sessão real não foram validados nesta fase. Não houve reset de senha, criação de usuários ou modificação financeira remota. Após atualizar as credenciais locais, repetir o teste autenticado; o isolamento A/B real permanece na fase 7.

### Compras e parcelamentos — fase 5 — 30/11/2026

- Em **Cartões → Compras**, a lista do cartão permite buscar, consultar parcelas e mostrar compras canceladas. O formulário recebe descrição, data, categoria de despesa, total original, quantidade, parcelas anteriores pagas e primeira fatura pendente, identificada pelo mês de fechamento.
- A prévia mostra numeração, valor, fechamento, vencimento e total pendente. R$ 1.300,00 em 10 parcelas, com duas já pagas, gera somente 3/10 a 10/10 e R$ 1.040,00 pendentes. Nenhum lançamento retroativo ou ajuste de saldo inicial é criado. Datas de faturas existentes são preservadas.
- Integração real usa RPCs de criação, edição e cancelamento, sem escrita direta nas tabelas. A demonstração usa o mesmo domínio, em memória. A lista é paginada; temas e celular foram verificados.
- V4 acrescenta `jubarte_update_purchase` e `jubarte_cancel_purchase`. Edição conserva a compra/cartão e IDs das parcelas que mantêm o número; exige que nenhuma parcela tenha sido paga neste sistema. Cancelamento exige confirmação na tela, arquiva a compra e retira apenas pendências, preservando parcelas pagas e pagamentos. É idempotente, inclusive em cartão arquivado. Não constitui estorno.
- Faturas vazias após correção permanecem gravadas com datas originais. A fase 6 deve distinguir esse estado e impedir pagamento de valor zero; a restrição do banco já recusa esse pagamento.
- Submit duplicado é bloqueado. Falha de transporte com resposta incerta bloqueia novos cadastros/edições em todos os cartões até recarregar a página e conferir o resultado. Não existe repetição automática nem chave de idempotência de criação.
- Backup local pré-V4: `.migration-private/backups/jubarte-pre-v4-20261201T013610Z.dump`, 87.269 bytes, schema public; sem Auth/Storage/configurações. Não foi repetido o teste de restauração deste arquivo. V1–V3 preservadas. V4 aplicada pelo Flyway e `validate` aprovado no destino PostgreSQL 17.11.
- Validações: 61 Vitest/PGlite, 16 Playwright e build passaram. Os testes de navegador incluem demonstração e Auth/REST **simulados** (payloads das três RPCs, recarga, submit duplicado e falha de conexão). Não equivalem a login real.
- PostgreSQL 17.12 local executou V4 e o cenário `flyway/tests/compras.sql`, com rollback. Quatro cenários com duas conexões confirmaram serialização de pagamento/edição/cancelamento. O cenário SQL também passou no Supabase com rollback; as quatro tabelas financeiras de cartões continuaram vazias após o teste. Advisors de segurança sem novos achados, preservando os três avisos conhecidos.
- A tentativa de Auth real, em leitura, voltou a retornar `Invalid login credentials`. Não houve reset de senha, criação de usuários ou alteração de configuração Auth. Validação de UI autenticada e de dois usuários reais fica registrada para a fase 7, após atualização das credenciais locais.
- Próxima fase: faturas manuais/detalhadas, correção de manual aberta, pagamento integral e integração com saldos, projeções e relatórios. A derivação `withCardEntries` continua sem conexão às telas nesta fase. Publicação e push não realizados; commits somente mediante autorização específica.

- Backup atualizado pós-V4: `.migration-private/backups/jubarte-v4-public-private-20261201T014204Z.dump` (107.494 bytes), incluindo **public e jubarte_private**. A lista do dump foi conferida e contém as implementações de criação/edição/cancelamento; Auth/Storage/configurações continuam excluídos. Nenhuma restauração executada. O dump pré-V4 de public foi preservado, mas isoladamente não contém as implementações privadas das RPCs.


### Faturas e pagamentos — fase 6 — 30/11/2026

- `src/InvoicesPanel.tsx` lista faturas por cartão, mês de fechamento e situação, com paginação, datas, total e detalhes das parcelas/categorias. Faturas vazias após cancelamento conservam o histórico e não oferecem pagamento.
- Cadastro manual respeita a preferência para novas faturas; edição da existente conserva modo, cartão, mês e datas. Permite corrigir descrição, categoria e valor somente enquanto aberta e em cartão ativo.
- Pagamento integral exige conta ativa, data válida e confirmação. Pode usar conta diferente da vinculada ao cartão e quitar cartão arquivado. Histórico pago permanece protegido; não há pagamento parcial, estorno ou reabertura.
- `withCardEntries` foi conectado ao ledger utilizado em saldos, projeções, dashboard e relatórios PDF. Não grava em `jubarte_entries` e não soma pagamento como despesa adicional. Lançamentos derivados abrem a fatura e não oferecem edição/exclusão/efetivação comuns.
- V5 acrescenta `jubarte_update_manual_invoice(p_invoice,p_category,p_description,p_cents)` e erros explícitos de pagamento vazio/duplicado. V1–V4 preservadas. V5 aplicada por Flyway no destino PostgreSQL 17.11; `validate` aprovado. `flyway/tests/faturas.sql` passou no destino com rollback, sem persistir dados fictícios.
- Backup local pré-V5: `.migration-private/backups/jubarte-pre-v5-public-private-20261201T015034Z.dump`, 107.494 bytes, inclui public e jubarte_private. Lista conferida; Auth/Storage/configurações excluídos. Restauração não repetida.
- Advisors de segurança antes/depois sem novos achados; permanecem os três avisos conhecidos documentados na fase 5. Nenhuma alteração de Auth, senha ou cadastro externo.
- Validação de autenticação real e isolamento entre sessões A/B permanecem para a fase 7; testes SQL de papéis/JWT e REST simulado não equivalem a sessões reais. Sem commit, push ou publicação nesta execução.

- Validação final da fase: 72 testes Vitest/PGlite e 21 Playwright passaram; build aprovado com avisos preexistentes de Zod/chunks. Cinco novos testes de navegador cobrem demonstração e Auth/REST simulados (payloads, recarga, duplo envio e resposta incerta). Screenshots móveis/desktop nos dois temas conferidas, sem overflow.
- PostgreSQL 17.12 local recebeu V5 por psql transacional em v3check (sem registro Flyway local); smoke com rollback e concorrência edição→pagamento/pagamento→edição passaram. Container preservado, parado, restart=no. Destino possui V5 registrada normalmente no Flyway.
