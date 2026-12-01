# Continuidade — cartões e faturas

Leia `plano-cartoes-faturas.md`, `regras-cartoes-faturas.md`, `validacao-flyway.md` e `flyway/README.md` antes de continuar.

- Fase 1 concluída. V1 contém a estrutura inicial; destino existente tem baseline 1 e V2 aplicada. Não editar versões aplicadas ou repetir baseline. Criação local, reexecução e restauração testadas; limites documentados.
- Destino independente: `omduuwlmkyfdupzgqtpq`. Origem compartilhada preservada, fora do escopo. Credenciais e backup em `.migration-private/`, fora do Git; nunca imprimir segredos.
- `flyway/run.py` executa info/validate/migrate no destino com guarda de host. O container local `jubarte-flyway-fase1` foi parado e preservado.
- V2 cria cartões e preferências com RLS. A interface da fase 4 está em `src/CardsPage.tsx`: cartões agrupados por conta, cadastro/edição, arquivamento/restauração, atalhos nas contas e preferência individual nas configurações. Demonstração em memória. Regra de preferência preserva o modo de faturas já existentes.
- V3 aplicada pelo Flyway: compras, parcelas, faturas e pagamentos, com RPCs atômicas, leitura RLS e proibição de escrita direta. Ler `dados-cartoes-faturas.md`. Não editar versões aplicadas.
- Próxima etapa: compras com prévia e parcelamentos iniciados (fase 5), depois faturas/pagamentos (fase 6). Correções/edições ainda precisam de RPC própria; tabelas V3 estão imutáveis. Não declarar o módulo concluído apenas por build.
- Parcelamento iniciado deve registrar as parcelas anteriores apenas como histórico: 10 x R$ 130,00 com 2 pagas gera pendências 3/10 a 10/10. Não alterar saldos retroativamente.
- Cadastro público permanece desabilitado. Dados e preferências isolados por usuário. Não publicar ou fazer push sem autorização. Commits exigem pedido explícito.
- Última validação funcional local: 48 testes de domínio/banco e 11 de navegador passaram, além do build, com avisos preexistentes de Zod e tamanho de chunks. Login real foi recusado com `Invalid login credentials` usando o login.json atual; não houve reset de senha. Revalidar carregamento/gravação da fase 4 após atualizar credenciais. Isolamento com dois usuários Auth reais também permanece pendente.
- Commit da base V3: `60c29b7`. Interface da fase 4 registrada em commit próprio após autorização do usuário. Sem push.
- Para testes de navegador neste ambiente, usar `CI=true npm run test:e2e`; `/usr/bin/chromium` não existe, mas o Chromium do Playwright está instalado.
- A derivação `withCardEntries` está testada, mas ainda não conectada às telas/relatórios. Ao integrar, impedir abertura de lançamentos derivados no formulário comum e não persistir em `jubarte_entries`. `loadLedger` carrega os novos dados; preferências ordenam por `user_id`.
- PostgreSQL local V1–V3, teste SQL transacional remoto com rollback e pagamento concorrente local passaram. Backup pré-V3 local documentado no plano. Containers de testes permanecem preservados, sem reinício automático.
- Skills instaladas pelo usuário em `.agents/` e `skills-lock.json` permanecem locais, fora dos commits desta tarefa.
