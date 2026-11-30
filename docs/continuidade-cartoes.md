# Continuidade — cartões e faturas

Leia `plano-cartoes-faturas.md`, `regras-cartoes-faturas.md`, `validacao-flyway.md` e `flyway/README.md` antes de continuar.

- Fase 1 concluída. V1 contém a estrutura inicial; destino existente tem baseline 1 e V2 aplicada. Não editar versões aplicadas ou repetir baseline. Criação local, reexecução e restauração testadas; limites documentados.
- Destino independente: `omduuwlmkyfdupzgqtpq`. Origem compartilhada preservada, fora do escopo. Credenciais e backup em `.migration-private/`, fora do Git; nunca imprimir segredos.
- `flyway/run.py` executa info/validate/migrate no destino com guarda de host. O container local `jubarte-flyway-fase1` foi parado e preservado.
- V2 cria cartões e preferências com RLS. Tipos e carregamento foram integrados ao ledger; telas ainda não existem. Regra de preferência preserva o modo de faturas já existentes.
- V3 aplicada pelo Flyway: compras, parcelas, faturas e pagamentos, com RPCs atômicas, leitura RLS e proibição de escrita direta. Ler `dados-cartoes-faturas.md`. Não editar versões aplicadas.
- Próxima etapa: telas de cartões e preferências (fase 4). Depois compras com prévia e faturas/pagamentos. Correções/edições ainda precisam de RPC própria; tabelas V3 estão imutáveis. Não declarar o módulo concluído apenas por build.
- Parcelamento iniciado deve registrar as parcelas anteriores apenas como histórico: 10 x R$ 130,00 com 2 pagas gera pendências 3/10 a 10/10. Não alterar saldos retroativamente.
- Cadastro público permanece desabilitado. Dados e preferências isolados por usuário. Não publicar ou fazer push sem autorização. Commits exigem pedido explícito.
- Última validação funcional local: 48 testes passaram e build passou, com avisos preexistentes de Zod e tamanho de chunks. Teste de interface autenticada e isolamento com dois usuários reais permanecem pendentes.
- A derivação `withCardEntries` está testada, mas ainda não conectada às telas/relatórios. Ao integrar, impedir abertura de lançamentos derivados no formulário comum e não persistir em `jubarte_entries`. `loadLedger` carrega os novos dados; preferências ordenam por `user_id`.
- PostgreSQL local V1–V3, teste SQL transacional remoto com rollback e pagamento concorrente local passaram. Backup pré-V3 local documentado no plano. Containers de testes permanecem preservados, sem reinício automático.
- Skills instaladas pelo usuário em `.agents/` e `skills-lock.json` permanecem locais, fora dos commits desta tarefa.
