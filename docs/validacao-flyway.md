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

O backup é restrito a `public`: não inclui Auth, Storage, configurações da plataforma ou histórico do mecanismo de migrações Supabase. Em outro projeto Supabase, Auth deve ser provisionado antes da restauração e os proprietários devem existir ou ser remapeados explicitamente. Restauração sobre um banco com dados exige procedimento próprio; não usar `--clean` nem sobrescrever o destino atual. Para recuperar após novas gravações, preservar o estado atual e reconciliar diferenças antes de retornar a um backup.

A instalação e restauração locais validam o domínio Jubarte, não um clone completo da plataforma. A comparação é com o backup do destino de 30/11/2026, não com todas as configurações atuais do serviço. Segredos e dumps continuam fora do Git.

## Validação V3 — 30/11/2026

A criação completa V1–V3 e `validate` passaram no banco local `v3check`, PostgreSQL 17.12. O teste versionado `flyway/tests/cartoes.sql` passou localmente e no destino independente, usando um membro existente e terminando com rollback; não criou usuários Auth. Duas conexões locais tentaram pagar simultaneamente uma fatura de 13.000 centavos: somente um pagamento foi gravado, com a segunda tentativa recusada pela unicidade.

A V3 foi aplicada pelo executor Flyway no Supabase PostgreSQL 17.11, sem alterar V1/V2. Backup local anterior: `.migration-private/backups/jubarte-pre-v3-20261130T233946Z.dump`, 58.790 bytes, schema public, excluindo Auth/Storage/configurações. Foi criado via container `jubarte-backup-v3`, com rede do host por falta de rota IPv6 na rede Docker padrão; container preservado parado, sem reinício automático. Não foi feito novo teste de restauração desse arquivo.

48 testes Vitest/PGlite e build passaram. Advisors de segurança mantiveram os achados já existentes, sem novos avisos para V3. SQL sob identidade autenticada não equivale a testar duas sessões Auth reais pela API ou a interface; essas validações permanecem pendentes. Contrato e restrições em `dados-cartoes-faturas.md`.
