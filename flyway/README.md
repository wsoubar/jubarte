# Migrações com Flyway

O Maven executa Flyway 12.11.0 com suporte PostgreSQL. As novas migrações ficam em `flyway/migrations/` e começam acima da versão de baseline `1`. Os SQL históricos em `supabase/migrations/` não são executados por esta configuração.

O baseline registra o estado existente, não confere se o esquema corresponde ao esperado e não recria as tabelas. Antes de executá-lo no destino, confirmar a identidade da conexão, conferir o esquema e obter backup adequado. `baselineOnMigrate` está desabilitado; `clean` também está desabilitado.

Configure `FLYWAY_URL`, `FLYWAY_USER` e `FLYWAY_PASSWORD` em ambiente privado, fora do repositório. Use JDBC com TLS e a conexão direta ou pooler de sessão obtidos em **Connect** no Supabase. Não use chave de API ou credenciais `VITE_*` como senha do banco. Não passe senhas na linha de comando nem as compartilhe no chat.

Após verificar o destino e a conexão, os comandos são:

```sh
mvn -f flyway/pom.xml flyway:info
mvn -f flyway/pom.xml flyway:baseline
mvn -f flyway/pom.xml flyway:info
```

As migrações futuras serão aplicadas com `mvn -f flyway/pom.xml flyway:migrate`, após revisão e confirmação do destino. O histórico Flyway, `public.jubarte_flyway_schema_history`, é separado do histórico de migrações do Supabase. Nenhuma migração de cartões foi criada ou aplicada ainda.

No destino independente, o baseline versão 1 foi registrado e conferido. Como os privilégios padrão expuseram inicialmente a tabela de histórico, foi aplicado `proteger-historico.sql` pelo histórico de migrações do Supabase: a tabela possui RLS e não concede acesso a `anon` ou `authenticated`. Essa proteção deve ser considerada ao preparar outro ambiente. O baseline não confirma a equivalência integral do esquema e não é um backup.
