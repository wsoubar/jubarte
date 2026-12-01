# Validação da fase 1 — 30/11/2026

## Resultado

- PostgreSQL 17 local, container `jubarte-flyway-fase1`, sem reinício automático, porta restrita a `127.0.0.1:55439`. Container parado ao terminar, preservado para inspeção.
- Banco `fresh`: criação pelas migrações Flyway V1 e V2, execução de `validate` e segunda execução de `migrate` aprovadas; a segunda execução não reaplicou versões.
- Callback executado na instalação nova; histórico com RLS. Papéis `anon`, `authenticated`, `service_role`, `supabase_admin` e substitutos mínimos de `auth.users`/`auth.uid()` foram provisionados apenas no banco de teste. Isso não valida o serviço Supabase Auth.
- Banco `restored`: backup privado `jubarte-20261130T230557Z.dump` restaurado com `pg_restore --exit-on-error --no-owner`, em três etapas: `pre-data`, `data`, `post-data`. O item `SCHEMA public` foi excluído da lista de restauração porque o schema já existe no PostgreSQL novo. Antes de `post-data`, foi provisionado o usuário Auth referenciado em `jubarte_members`.
- Restauração confirmou 1 membro, 1 conta e 2 lançamentos. Colunas, funções de negócio, constraints e políticas anteriores aos cartões foram comparadas entre o banco criado por Flyway e o backup restaurado: iguais. A comparação excluiu cartões, preferências e histórico Flyway, pois o backup antecede a V2.
- Destino real: `python3 flyway/run.py validate` aprovado com PostgreSQL 17.11. V1 permanece coberta pelo baseline e V2 aplicada; nenhuma alteração em dados financeiros durante essa validação.

## Operação

Use `python3 flyway/run.py info`, `validate` ou `migrate`, na raiz do projeto. O executor lê `.migration-private/flyway.env`, verifica o host do destino independente, exige URL sem parâmetros, acrescenta TLS e timeouts e oculta a senha no resultado. Não aceita `clean`, `repair` ou novo baseline. `migrate` altera o banco e deve ser executado somente para versões revisadas. Migrações já aplicadas são imutáveis.

Os backups iniciais são restritos a `public`. Após a V4 foi gerado também um dump de `public` + `jubarte_private`, pois as RPCs dependem das implementações privadas. Nenhum desses arquivos inclui Auth, Storage, configurações da plataforma ou histórico do mecanismo de migrações Supabase. Em outro projeto Supabase, Auth deve ser provisionado antes da restauração e os proprietários devem existir ou ser remapeados explicitamente. Restauração sobre um banco com dados exige procedimento próprio; não usar `--clean` nem sobrescrever o destino atual. Para recuperar após novas gravações, preservar o estado atual e reconciliar diferenças antes de retornar a um backup.

A instalação e restauração locais validam o domínio Jubarte, não um clone completo da plataforma. A comparação é com o backup do destino de 30/11/2026, não com todas as configurações atuais do serviço. Segredos e dumps continuam fora do Git.

## Validação V3 — 30/11/2026

A criação completa V1–V3 e `validate` passaram no banco local `v3check`, PostgreSQL 17.12. O teste versionado `flyway/tests/cartoes.sql` passou localmente e no destino independente, usando um membro existente e terminando com rollback; não criou usuários Auth. Duas conexões locais tentaram pagar simultaneamente uma fatura de 13.000 centavos: somente um pagamento foi gravado, com a segunda tentativa recusada pela unicidade.

A V3 foi aplicada pelo executor Flyway no Supabase PostgreSQL 17.11, sem alterar V1/V2. Backup local anterior: `.migration-private/backups/jubarte-pre-v3-20261130T233946Z.dump`, 58.790 bytes, schema public, excluindo Auth/Storage/configurações. Foi criado via container `jubarte-backup-v3`, com rede do host por falta de rota IPv6 na rede Docker padrão; container preservado parado, sem reinício automático. Não foi feito novo teste de restauração desse arquivo.

48 testes Vitest/PGlite e build passaram. Advisors de segurança mantiveram os achados já existentes, sem novos avisos para V3. SQL sob identidade autenticada não equivale a testar duas sessões Auth reais pela API ou a interface; essas validações permanecem pendentes. Contrato e restrições em `dados-cartoes-faturas.md`.

## Validação V4 — 30/11/2026

- Backup local pré-V4: `.migration-private/backups/jubarte-pre-v4-20261201T013610Z.dump`, 87.269 bytes, schema public, sem Auth/Storage/configurações. Container `jubarte-backup-v4`, rede host, sem reinício automático, preservado encerrado. O horário UTC no nome corresponde a 30/11 em São Paulo. Não houve novo teste de restauração deste arquivo.
- Destino PostgreSQL 17.11: V4 aplicada por `python3 flyway/run.py migrate`; `validate` aprovado. Baseline/V1–V3 preservados, callback de proteção do histórico executado.
- PostgreSQL 17.12 local, `v3check`: V4 executada transacionalmente por `psql -1`, sem registrar nova versão no histórico Flyway **local**. O destino real registra V4 normalmente via Flyway. `flyway/tests/compras.sql` passou localmente e remotamente, com rollback. As tabelas purchases/installments/invoices/card_payments do destino continuaram com zero registros após o teste.
- Quatro cenários de duas conexões locais passaram: pagamento seguido de cancelamento preserva a parcela paga; pagamento seguido de edição bloqueia a edição; edição seguida de pagamento usa o valor corrigido; cancelamento seguido de pagamento recusa fatura vazia. Fixtures permanecem apenas no banco local. Container `jubarte-flyway-fase1` voltou a ficar parado, restart=no.
- 61 testes Vitest/PGlite, 16 Playwright e build passaram. Build mantém avisos preexistentes de anotações Zod e chunks grandes. Advisors de segurança antes/depois da V4 sem novos achados; mantidos os três anteriores documentados na V3. A revisão considerou ator autorizado, proprietário, referências compostas, funções elevadas em schema privado, search_path vazio e grants mínimos.
- Login Auth real retestado sem gravação financeira: `Invalid login credentials`. Não houve alteração de senha/usuários/configuração Auth. Testes HTTP simulados, SQL com JWT configurado e PGlite não equivalem a sessão Auth real ou isolamento A/B pela API. Pendência registrada para fase 7.

- Backup atualizado pós-V4: `.migration-private/backups/jubarte-v4-public-private-20261201T014204Z.dump` (107.494 bytes), incluindo **public e jubarte_private**. A lista do dump foi conferida e contém as implementações de criação/edição/cancelamento; Auth/Storage/configurações continuam excluídos. Nenhuma restauração executada. O dump pré-V4 de public foi preservado, mas isoladamente não contém as implementações privadas das RPCs.


## Fase 6 — V5 — 30/11/2026

- Destino PostgreSQL 17.11 conferido em versão 4; V5 aplicada com executor seguro e histórico/checksums validados. V1–V4 preservadas.
- Backup pré-V5 de public+jubarte_private: `.migration-private/backups/jubarte-pre-v5-public-private-20261201T015034Z.dump` (107.494 bytes), lista conferida. Sem Auth/Storage/configurações; restauração não repetida.
- `flyway/tests/faturas.sql` passou no destino com rollback: corrige manual mantendo snapshots após trocar dias/preferência, paga valor corrigido em outra conta, bloqueia edição paga, duplicação, escrita direta e fatura vazia.
- Sete novos PGlite validam V1–V5, regras e autorização por proprietário/membro. PostgreSQL 17.12 local recebeu V5 via psql -1 em v3check, sem novo registro de histórico Flyway local; smoke passou. Duas conexões confirmaram serialização nas duas ordens: pagamento protege histórico; edição anterior altera o total usado pelo pagamento.
- 72 testes Vitest/PGlite, 21 Playwright e build aprovados. Browser inclui demonstração e API simulada; não substitui Auth real A/B da fase 7. Avisos de build preexistentes de Zod e chunks grandes.

## Revisão da fase 7 — 01/12/2026

No destino independente, `flyway info` confirmou V2–V5 com sucesso e `flyway validate` aprovou seis migrações. Passaram novamente 72 testes Vitest/PGlite, 21 Playwright e build. O login real retornou `invalid_credentials`; a aceitação dos fluxos e o isolamento entre duas sessões Auth reais continuam pendentes. Nenhuma migração ou configuração Auth foi alterada nesta revisão.
- Advisors antes/depois sem novos achados. Auth/cadastro público não alterados. Containers de teste/backup preservados; container PostgreSQL local parado com restart=no.
