# Migrações com Flyway

O Maven executa Flyway 12.11.0 com suporte PostgreSQL. As migrações ficam em `flyway/migrations/`: a V1 reúne a estrutura anterior aos cartões e a V2 adiciona cartões e preferências. Os SQL históricos em `supabase/migrations/` não são executados por esta configuração. A V1 depende dos recursos Supabase `auth.users`, `auth.uid()` e dos papéis `anon` e `authenticated`.

O baseline registra o estado existente, não confere se o esquema corresponde ao esperado e não recria as tabelas. Antes de executá-lo no destino, confirmar a identidade da conexão, conferir o esquema e obter backup adequado. `baselineOnMigrate` está desabilitado; `clean` também está desabilitado.

Configure `FLYWAY_URL`, `FLYWAY_USER` e `FLYWAY_PASSWORD` em ambiente privado, fora do repositório. Use JDBC com TLS e a conexão direta ou pooler de sessão obtidos em **Connect** no Supabase. Não use chave de API ou credenciais `VITE_*` como senha do banco. Não passe senhas na linha de comando nem as compartilhe no chat.

Após verificar o destino e a conexão, os comandos são:

```sh
mvn -f flyway/pom.xml flyway:info
mvn -f flyway/pom.xml flyway:baseline
mvn -f flyway/pom.xml flyway:info
```

As migrações futuras serão aplicadas com `mvn -f flyway/pom.xml flyway:migrate`, após revisão e confirmação do destino. O histórico Flyway, `public.jubarte_flyway_schema_history`, é separado do histórico de migrações do Supabase. A V2 de cartões e preferências foi testada localmente e aplicada ao destino independente em 30/11/2026; compras e faturas ainda não estão contempladas nela.

No destino independente, o baseline versão 1 foi registrado e conferido. Como os privilégios padrão expuseram inicialmente a tabela de histórico, foi aplicado `proteger-historico.sql` pelo histórico de migrações do Supabase: a tabela possui RLS e não concede acesso a `anon` ou `authenticated`. Essa proteção deve ser considerada ao preparar outro ambiente. O baseline não confirma a equivalência integral do esquema e não é um backup.

O Flyway reconhece a V1 como `Ignored (Baseline)` no destino existente: ela não será reaplicada ali. O callback `afterMigrate.sql` protege o histórico após migrações. A criação por V1/V2 e a restauração do backup foram testadas em PostgreSQL 17 local. Consulte [resultados e limites](../docs/validacao-flyway.md).

Para operação no destino, prefira `python3 flyway/run.py info`, `python3 flyway/run.py validate` e `python3 flyway/run.py migrate`. O executor lê as credenciais privadas, verifica o alvo e define TLS e timeouts. A URL no arquivo deve estar sem parâmetros. Não repetir baseline no destino existente.

## V3 — compras e faturas

A V3 acrescenta compras, parcelas, faturas e pagamentos com leitura protegida por RLS e escrita por RPC transacional. Consulte [contrato e testes](../docs/dados-cartoes-faturas.md). Não editar V1/V2 nem repetir baseline. Os novos objetos não modificam lançamentos financeiros existentes. O teste `tests/cartoes.sql` termina com rollback e requer um membro autorizado.

## V4 — correção de compras

V4 acrescenta RPCs de edição de compras sem parcelas pagas e cancelamento apenas das pendências, com histórico preservado. Foi aplicada no destino pelo executor seguro e validada; não editar V1–V4 ou repetir baseline. `tests/compras.sql` verifica o fluxo com rollback, exigindo membro autorizado. Contratos e limites em [dados](../docs/dados-cartoes-faturas.md), resultados em [validação](../docs/validacao-flyway.md).


## V5 — correção de fatura manual

V5 acrescenta `jubarte_update_manual_invoice` para descrição/categoria/valor de fatura manual aberta, com datas e modo preservados. Pagamento vazio/duplicado recebe erro explícito. V5 aplicada no destino independente via `flyway/run.py migrate` e checksums validados; não editar V1–V5 nem repetir baseline. `tests/faturas.sql` executa cenário com rollback, exigindo membro autorizado. Backup inclui public e jubarte_private; resultados e limites na documentação de validação.
