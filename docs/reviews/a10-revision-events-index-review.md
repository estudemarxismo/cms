---
feature: a10-revision-events-index
issue: "#198"
pr: "#211"
range: aa54cbf2cea258ed5270d980c81bd4109f9763ab..e4eeb7caf5490e19539d035a92e947cfc01ba047
head: e4eeb7caf5490e19539d035a92e947cfc01ba047
reviewed_at: 2026-12-25T09:20:00-03:00
verdict: APROVADO
rounds: 1
findings:
  bloqueante: 0
  alto: 0
  medio: 0
  sugestao: 0
checks:
  tests: PASS
  lint: PASS
  semgrep: PASS
  trivy: PASS
  gitleaks: PASS
fechados:
  - achado: "A10 [SUGESTÃO] (parecer redesign-shell-dashboard, rodada 2, pendência P6) — recentActivity no escopo global (revisor/webmaster) = SCAN revision_events + USE TEMP B-TREE FOR ORDER BY, sem índice em revision_events(created_at)"
    commit: e4eeb7caf5490e19539d035a92e947cfc01ba047
    teste: "apps/api/tests/dashboard.test.ts:723-763 (EXPLAIN QUERY PLAN no SQL real do drizzle: revisor/webmaster = SCAN revision_events USING INDEX idx_revision_events_created_at, sem TEMP B-TREE; escritor segue indexado por idx_content_revisions_author + idx_revision_events_content_rev) + apps/api/tests/migrations-hygiene.test.ts:331-365 (a 0014 cria o índice em base nova e é idempotente)"
---

# Review — a10-revision-events-index (fechamento do achado A10 / pendência P6 do parecer redesign-shell-dashboard)

- **Spec:** `docs/specs/redesign-shell-dashboard.md` (§3.2 — alvo `p95 < 80 ms` do `GET /api/dashboard/summary`) · **UX:** `docs/ux/redesign-shell-dashboard.md` (Home) · **ADR:** `docs/adr/adr-0019-redesign-shell-sidebar-dashboard.md` (sem decisão estrutural nova)
- **Issue:** `#198` (fechada no PR #206; o follow-up tem issue própria, `#210`, fechada pelo commit — `Closes #210`) · **PR:** `#211` (`main` ← `fix/issue-198-index-revision-events-t_e372832b`, head `e4eeb7c`)
- **Range congelado:** `aa54cbf2cea258ed5270d980c81bd4109f9763ab..e4eeb7caf5490e19539d035a92e947cfc01ba047` (**1 commit**, 10 arquivos, +199/−30; `merge-base(origin/main, e4eeb7c) = aa54cbf` = `origin/main` (release 0.15.0 / #208); `parent(e4eeb7c) = aa54cbf`; `git merge-tree --write-tree origin/main e4eeb7c` → exit 0).
- **Revisor:** @sec · **Rodada:** 1 · **Data:** 25/12/2026
- **Veredito:** **APROVADO** para o range `aa54cbf..e4eeb7c`. Abertos: **0 `[BLOQUEANTE]`**, **0 `[ALTO]`**, **0 `[MÉDIO]`**, **0 `[SUGESTÃO]`**. **Fechado neste range:** A10 `[SUGESTÃO]` (pendência P6 do parecer `redesign-shell-dashboard`, card `t_e372832b`).
- **Estado do PR no veredito:** head `e4eeb7caf5490e19539d035a92e947cfc01ba047`, OPEN, `mergeable=MERGEABLE`, `mergeStateStatus=BLOCKED` **apenas** pelo check `GATE 2 — parecer @sec` (`fail`: "Sem parecer APROVADO cobrindo este head"); CI com `head_sha=e4eeb7c`: **6 success** (Supply-chain/Lint/Typecheck/Unit&Build, E2E editorial, Autodoc, Semgrep, Gitleaks, Trivy) + GATE 2 failure esperado. O GATE 2 fica verde quando **este parecer** entrar na `main` por PR docs-only (mesmo SHA, sem commit novo no #211).

## Resumo executivo

- **O que o PR entrega (A10 / P6).** O achado do parecer `redesign-shell-dashboard-review.md` (rodada 2, linha 152): o `recentActivity` do escopo global (revisor/webmaster) fazia `SCAN revision_events` + `USE TEMP B-TREE FOR ORDER BY` — os índices da 0001 são todos compostos por alvo (`(content_item_id|page_id|content_revision_id|page_revision_id, created_at DESC)`), não havia índice por `created_at`.
  - **Migração 0014** (`apps/api/src/db/migrations/0014_revision_events_created_at_index.ts:26-34`): `CREATE INDEX IF NOT EXISTS idx_revision_events_created_at ON revision_events(created_at DESC)` — aditiva, idempotente, mesmo formato da 0008 (`version`/`name`/`source`/`legacySource`/`up`), registrada em `ALL_MIGRATIONS` (`runner.ts:15,37`). Nada destrutivo, nenhuma coluna ou contrato mudou.
  - **`buildRecentActivityQuery` (export novo)** (`apps/api/src/routes/dashboard.ts:264-312`, chamada em `:431`): extração literal da query que já vivia no handler — mesmos `select`, `leftJoin`s, recorte `created_by = sessão` para `escritor`, `ORDER BY created_at DESC LIMIT 6`. TSDoc com `@param`/`@returns`/`@example`. Comportamento idêntico (o handler passou a chamar a função).
  - **Testes** (`apps/api/tests/dashboard.test.ts:723-763`): 2 casos de `EXPLAIN QUERY PLAN` no SQL real (`buildRecentActivityQuery(...).toSQL()`): (i) revisor/webmaster ⇒ `SCAN revision_events USING INDEX idx_revision_events_created_at`, sem `SCAN revision_events` puro e sem `USE TEMP B-TREE`; (ii) escritor ⇒ `idx_content_revisions_author` + `idx_revision_events_content_rev`, sem `SCAN` puro. `migrations-hygiene.test.ts:331-365`: a 0014 cria o índice `(created_at DESC)` em base nova e re-executar `up()` não lança. Listas hardcoded de versões atualizadas: `normalized-schema-and-pages.test.ts:45,73,514` e `health-deep.test.ts:118,128` (`pending`/`lastApplied`).
  - **Docs:** `docs/performance-queries.md:90-108` (§3.6 — antes/depois por escopo + p95), `docs/README.md` (índice), `CHANGELOG.md:43` (`[Unreleased] › Alterado`, sem bump de versão — D5).
- **Verificação independente (reproduzida por mim, worktree `rev-211` em `e4eeb7c`):** foco **4 arquivos / 38 testes**; suíte **109 arquivos / 927 testes** exit 0 (+4 vs `aa54cbf` = 109/923: +2 plano em `dashboard.test.ts` +2 higiene da 0014); **RED pré-fix** (head com a 0014 fora de `ALL_MIGRATIONS`) → `dashboard.test.ts` **1 failed / 12 passed** na asserção do índice; **controle negativo** (`DROP INDEX` em base populada) → plano volta a `SCAN revision_events` + `USE TEMP B-TREE FOR ORDER BY`; **sonda de volume** (1.000 revisões · 1.000 `content_items` [500 publicados] · 3.000 `revision_events`, `×50`/papel): plano global `SCAN revision_events USING INDEX idx_revision_events_created_at` sem `TEMP B-TREE`, escritor inalterado; **p95** webmaster 1,4 ms · revisor 1,3 ms · escritor 1,5 ms (alvo `< 80 ms`); **upgrade path** simulado (base em 0013 com 200 eventos/sem índice → boot do head): `appliedNow=['0014']`, 200/200/200 linhas preservadas, `integrity_check ok`, `foreign_key_check` 0 linhas, ledger `0014` com checksum de 64 hex, 2º boot `appliedNow=[]`.
- **Escopo cirúrgico:** `git diff --name-status aa54cbf..e4eeb7c` = 10 arquivos, todos no tema A10 — 1 migração nova, 1 registro no runner, a extração em `dashboard.ts`, 4 arquivos de teste (2 com casos novos, 2 só com listas de versões), `CHANGELOG.md`, `docs/README.md`, `docs/performance-queries.md`. **Nenhum** arquivo em `apps/web`, `e2e/`, `scripts/`, `.github/`, `package.json`/`package-lock.json`/`.npmrc` (diff 0 linhas); nenhuma dependência nova ou alterada; nenhuma remoção de funcionalidade.
- **Rastreabilidade (regras do PO):** issue `#210` criada e referenciada no commit (`Closes #210`) e no PR; commit `e4eeb7c` com corpo descritivo; PR #211 com tabela de risco (5×Não, `risco_efetivo: baixo`), evidência de checks, plano de rollback (`DROP INDEX` + revert) e handoff na issue #198 (comentário de 25/12 11:30Z) com **roteiro de validação manual** (5 passos comando → resultado) e **Accuracy Score 97/100**.
- **LGPD/STRIDE:** sem tratamento novo de dado pessoal (a query é a mesma; só o plano mudou), sem log/URL/mensagem com PII, fixtures `@estudemarxismo.test`; `risco_efetivo: baixo` — §LGPD preenchida, §STRIDE `N/A — risco baixo`. Nenhuma superfície de auth/RBAC/contrato tocada.

## Decisão e critério

`APROVADO` exige zero `[BLOQUEANTE]`, zero `[ALTO]` e **checks sem `FAIL`** (`docs/reviews/README.md`) — atendido no range `aa54cbf..e4eeb7c`: `bloqueante: 0`, `alto: 0`, `medio: 0`, `sugestao: 0`; `tests/lint/semgrep/trivy/gitleaks = PASS` (comandos em §Checks determinísticos); LGPD preenchida (com `N/A` explícito) e STRIDE `N/A — risco baixo`.

**Rubrica de severidade usada neste parecer:** `[ALTO]` = quebra de gate determinístico obrigatório no head ou de critério de aceite, ou condição de segurança (alcance remoto sem auth / por usuário comum, exposição de dado pessoal, quebra de fronteira de confiança); `[MÉDIO]` = exige precondição e não expõe dado pessoal; `[SUGESTÃO]` = sem impacto demonstrado de segurança/gate.

O fechamento de A10 foi aceito por **plano reproduzido e controles negativos**: o plano do head usa o índice novo; removida a migração de `ALL_MIGRATIONS`, o teste novo falha; removido o índice numa base populada, o plano volta ao `SCAN` + `TEMP B-TREE` de antes. Nada foi rebaixado por fadiga: A10 era `[SUGESTÃO]` e sai da contagem por **fechamento verificado** (commit `e4eeb7c` + testes).

## Checks determinísticos

Ambiente: Windows 11 · Node **v26.15.1** · npm **11.6.2** (binário do host; CI usa Node 24 do `.node-version`) · vitest **4.1.12** · eslint **9.39.5** · tsc **5.9.3** · markdownlint-cli2 **0.24.2** · semgrep **1.190.0** · gitleaks **8.30.1**. Worktree de review `rev-211` em `e4eeb7c` (detached; `git status --short` = **0 linhas** após todos os probes; `node_modules` = junction do worktree `rev-212`, que está em `e879bd6d` sobre o mesmo `aa54cbf` — `git diff e879bd6d e4eeb7c -- package.json package-lock.json .npmrc` = **0 linhas**). Worktree de docs `rev-211-docs` (este parecer). Sondas em `sec/cache/scratch`: `probe211.mts` (plano + p95 + `DROP INDEX`), `probe211b.mts` (planos vizinhos + `ANALYZE` + integridade), `probe211c.mts` (upgrade path 0013→0014); controle negativo em `rev-211-neg2` (árvore de `e4eeb7c` com a 0014 removida de `ALL_MIGRATIONS`).

| Check | Comando · versão | Saída (exit · contagem) | SHA |
| :--- | :--- | :--- | :--- |
| Testes (foco) | `npx vitest run apps/api/tests/dashboard.test.ts apps/api/tests/migrations-hygiene.test.ts apps/api/tests/health-deep.test.ts apps/api/tests/normalized-schema-and-pages.test.ts` · vitest 4.1.12 | exit 0 · **4 arquivos / 38 testes** (1,04 s) | `e4eeb7c` |
| Testes (suíte) | `VITEST_MAX_WORKERS=4 npx vitest run` · vitest 4.1.12 | exit 0 · **109 arquivos / 927 testes** (38,13 s) — +4 vs `aa54cbf` (**109/923**) | `e4eeb7c` |
| RED pré-fix | árvore de `e4eeb7c` com `migration0014RevisionEventsCreatedAtIndex` fora de `ALL_MIGRATIONS` (`rev-211-neg2`) → `npx vitest run apps/api/tests/dashboard.test.ts` | **1 failed / 12 passed (13)** — `revisor/webmaster: usa idx_revision_events_created_at…` (`AssertionError: expected false to be true` na asserção do índice) | `e4eeb7c` (src) |
| Controle negativo (plano) | `probe211.mts` — base populada (3.000 eventos), `DROP INDEX idx_revision_events_created_at` + `EXPLAIN QUERY PLAN` do SQL do drizzle | revisor/webmaster voltam a **`SCAN revision_events`** + **`USE TEMP B-TREE FOR ORDER BY`** (p95 1,8–2,0 ms vs 1,3–1,4 ms com o índice) | `e4eeb7c` |
| Plano no head (volume) | `probe211.mts` — `buildRecentActivityQuery(...).toSQL()` + `EXPLAIN QUERY PLAN` | revisor: `SCAN revision_events USING INDEX idx_revision_events_created_at` + 3 `SEARCH … LEFT-JOIN`, **sem `TEMP B-TREE`**; webmaster idem; escritor: `SEARCH content_revisions USING INDEX idx_content_revisions_author` + `SEARCH revision_events USING INDEX idx_revision_events_content_rev` + `USE TEMP B-TREE` (inalterado vs pai) | `e4eeb7c` |
| p95 do endpoint | `probe211.mts` — `GET /api/dashboard/summary` ×50/papel (1.000 revisões · 1.000 itens [500 pub] · 3.000 eventos) | webmaster p50 1,1 / **p95 1,4** / max 2,3 ms · revisor 1,1 / **1,3** / 1,8 · escritor 1,3 / **1,5** / 2,2 — alvo `< 80 ms` ✓ | `e4eeb7c` |
| Planos vizinhos | `probe211b.mts` — timeline de rascunho (`content_revision_id = ?`), timeline de página (`page_id = ?`), `PRAGMA integrity_check`, `PRAGMA foreign_key_check` | `SEARCH re USING INDEX idx_revision_events_content_rev` e `… idx_revision_events_page_timeline` (os índices compostos continuam sendo os escolhidos); `integrity_check ok`; `foreign_key_check` 0 linhas; ledger `0014` checksum 64 hex (`2e0995305ab1…`) | `e4eeb7c` |
| Upgrade path (prod) | `probe211c.mts` — base em 0013 com 200 eventos/sem índice → `createDatabase` do head | `appliedNow=['0014']`; 200/200/200 linhas antes = depois; índice criado; ledger `0014` (64 hex); `integrity_check ok`; FK 0; plano pós-upgrade = `SCAN revision_events USING INDEX idx_revision_events_created_at`; 2º boot `appliedNow=[]` | `e4eeb7c` |
| Lint | `npx eslint .` · eslint 9.39.5 | exit 0 · **0 erros · 46 warnings** (baseline; `complexity` pré-existente) | `e4eeb7c` |
| Markdown | `npm run lint:md` · markdownlint-cli2 0.24.2 | exit 0 · **90 arquivos · 0 issues** | `e4eeb7c` |
| Typecheck | `npm run typecheck` + `npm run typecheck:e2e` · tsc 5.9.3 | exit 0 (api, web, e2e) | `e4eeb7c` |
| TSDoc dos exports | `npm run check:exports-doc` | exit 0 · **635 exports** · 93 arquivos (+2 vs `aa54cbf`: `buildRecentActivityQuery` e `migration0014RevisionEventsCreatedAtIndex`, ambos documentados) | `e4eeb7c` |
| Autodoc | `npm run docs:check` | exit 0 · **sem warning novo** (4 no baseline, 4 no código) | `e4eeb7c` |
| Build / Bundle | `npm run build` + `npm run check:bundle` | exit 0 · **453,35 kB bruto / 133,59 kB gzip** (orçamento 460/140; folga 6,65 kB) — web sem diff no range | `e4eeb7c` |
| `npm audit` | `npm audit --audit-level=high` | exit 0 · 2 moderate (`typedoc`→`minimatch`, pré-existente; sem dependência nova) | `e4eeb7c` |
| Gitleaks (range) | `gitleaks detect --config .gitleaks.toml --log-opts=aa54cbf..e4eeb7c --redact --no-banner --exit-code 1` · 8.30.1 | exit 0 · **1 commit** · ~10,35 KB · **no leaks found** | `e4eeb7c` |
| Semgrep (arquivos do diff) | `semgrep scan --config p/default --config p/secrets --config p/owasp-top-ten --config p/typescript --json` nos 5 `.ts` do diff (migração, runner, `dashboard.ts`, `dashboard.test.ts`, `migrations-hygiene.test.ts`) · 1.190.0 | exit 0 · **0 findings** · 5 paths · 0 errors | `e4eeb7c` |
| Trivy (local) | — | **não repetido**: Docker daemon desligado no host e `trivy` não instalado; `package.json`/`package-lock.json`/`.npmrc` sem diff no range (0 linhas). Evidência = job `Trivy (fs — vuln,secret,misconfig · fail CRITICAL/HIGH)` **success** no mesmo `head_sha=e4eeb7c` (check-run `160069932795`) | `e4eeb7c` |
| CI no head | `gh api repos/estudemarxismo/cms/commits/e4eeb7c…/check-runs`; `gh pr checks 211` | **6 success** com `head_sha=e4eeb7c`: Supply-chain/Lint/Typecheck/Unit&Build (`160069932944`) · E2E editorial (`160069933002`) · Autodoc (`160069932567`) · Semgrep (`160069933060`) · Gitleaks (`160069933035`) · Trivy (`160069932795`) · **GATE 2 — parecer @sec: failure** (`160069933115`, "Sem parecer APROVADO cobrindo este head" — esperado até este parecer na `main`) | `e4eeb7c` |
| Estado do PR | `gh pr view 211 --json headRefOid,mergeable,mergeStateStatus`; `git merge-tree --write-tree origin/main e4eeb7c` | head `e4eeb7caf549…`, OPEN, `mergeable=MERGEABLE`, `mergeStateStatus=BLOCKED` (só GATE 2); `merge-tree` exit 0 | `e4eeb7c` |

## Rodadas

### Rodada 1 — 2026-12-25 — `APROVADO` · 0 `[BLOQUEANTE]` · 0 `[ALTO]` · 0 `[MÉDIO]` · 0 `[SUGESTÃO]`

**Nenhum achado novo.** Conferência do fechamento de A10 (antes → depois):

| # | Severidade | Antes (`aa54cbf`) | Depois (`e4eeb7c`, verificado) | Evidência (reproduzida por mim) |
| :--- | :--- | :--- | :--- | :--- |
| A10 | `[SUGESTÃO]` | `recentActivity` (revisor/webmaster) = `SCAN revision_events` + `USE TEMP B-TREE FOR ORDER BY` (sem índice por `created_at`); p95 2,3–2,5 ms em 3.000 eventos, custo linear no nº de eventos | Migração 0014 cria `idx_revision_events_created_at` em `revision_events(created_at DESC)` (`0014_revision_events_created_at_index.ts:26-34`, registrada em `runner.ts:15,37`); plano global = `SCAN revision_events USING INDEX idx_revision_events_created_at`, **sem `TEMP B-TREE`**; escritor inalterado (índices por autor/alvo); p95 1,3–1,5 ms | `dashboard.test.ts:723-763` (2 casos, SQL real do drizzle); `migrations-hygiene.test.ts:331-365`; RED pré-fix **1 failed / 12 passed**; `DROP INDEX` devolve `SCAN` + `TEMP B-TREE`; upgrade 0013→0014 com dados preservados; foco 38/38; suíte 927/927 |

**Correlatos preservados (não alterados pelo diff):** contrato de `GET /api/dashboard/summary` (autenticação, escopo por papel — `escritor` só vê eventos de revisões criadas por ele, `revisor`/`webmaster` globais; `actorName` só por `users.name`, sem e-mail), tipos e campos de `DashboardRecentActivityItem`, `RECENT_ACTIVITY_LIMIT`, ordenação `created_at DESC` e `LIMIT 6` — a extração para `buildRecentActivityQuery` é cópia literal do bloco que estava inline no handler (`:431`). `migrations-hygiene`, `health-deep` e `normalized-schema-and-pages` seguem verdes.

## Fechados

| Achado | Commit | Teste / evidência que prova o fechamento |
| :--- | :--- | :--- |
| A10 `[SUGESTÃO]` — `recentActivity` no escopo global com `SCAN revision_events` + `USE TEMP B-TREE FOR ORDER BY` (P6, card `t_e372832b`) | `e4eeb7caf5490e19539d035a92e947cfc01ba047` | `apps/api/tests/dashboard.test.ts:723-763` (`EXPLAIN QUERY PLAN` do SQL real: revisor/webmaster usam `idx_revision_events_created_at` sem `TEMP B-TREE`; escritor indexado por autor/alvo) + `apps/api/tests/migrations-hygiene.test.ts:331-365` (0014 cria o índice em base nova; `up()` idempotente); RED pré-fix 1 failed; `DROP INDEX` = controle negativo; upgrade 0013→0014 com 200/200/200 linhas preservadas |

## Pendências

**Nenhuma pendência nova** (0 `[MÉDIO]`, 0 `[SUGESTÃO]` abertos neste range). A10/P6 está **fechada** (acima). As demais pendências do parecer `redesign-shell-dashboard-review.md` seguem como lá registradas (P5 `t_9199fd50`, P8 `t_d76bd01a` — fechada no PR #214 — e P9 `t_b1c19189`) — fora deste range, sem relação com o diff.

## LGPD

| # | Item | Resultado | Evidência / motivo do N/A |
| :--- | :--- | :--- | :--- |
| 1 | Base legal e finalidade | `N/A` | Sem tratamento novo de dado pessoal — o diff muda o **plano** de uma consulta já existente e cria um índice; nenhum campo, coleta ou finalidade nova. |
| 2 | Minimização | `N/A` | Nenhum campo novo lido ou exposto; a lista de colunas do `select` em `buildRecentActivityQuery` (`dashboard.ts:289-300`) é idêntica à do handler anterior. |
| 3 | PII em logs/URLs | `OK` | Nenhum log, URL ou mensagem novos; `actorName` continua só `users.name` (nunca `email`); `gitleaks` no range sem leaks; nenhum `console.*` no diff. |
| 4 | Dado de menor | `N/A` | `sem dado de menor no ecossistema`. |
| 5 | Retenção e descarte | `N/A` | Nenhum dado novo persistido; o índice não guarda dado — é derivado e cai com `DROP INDEX`. |
| 6 | Direitos do titular | `N/A` | Sem novo titular/dado pessoal no escopo. |
| 7 | Fixtures e ambientes não-produção | `OK` | `dashboard.test.ts:16-19` usa `webmaster@estudemarxismo.test`, `revisor@estudemarxismo.test`, `escritor@estudemarxismo.test`, `escritor2@estudemarxismo.test` (TLD reservado); `migrations-hygiene.test.ts` usa `:memory:`/temp; sonda de review com `fixture@estudemarxismo.test`. Nenhum dado real. |

## STRIDE

`N/A — risco baixo` (triagem 5×Não na spec/PR: não muda auth/RBAC/sessão, não trata PII/menor, não muda contrato cross-repo, não mexe em dinheiro, migração aditiva). O range é um índice aditivo + extração literal de query: sem rota nova, sem mudança de escopo de autorização (`user.role === 'escritor'` inalterado em `dashboard.ts:306-309`), sem nova chamada de rede, sem novo log. O único vetor considerado — negação de serviço por custo de leitura (`SCAN` linear no nº de eventos) — é o que o índice reduz (p95 1,3–1,5 ms em 3.000 eventos; plano deixa de fazer `TEMP B-TREE`).

## Observações (não são achados)

- **`ANALYZE` muda o plano do escritor na sonda:** em `probe211b.mts`, após `ANALYZE` o plano do escritor começa em `SCAN cr` em vez de `SEARCH content_revisions USING INDEX idx_content_revisions_author`. É efeito das estatísticas do fixture enviesado (500 revisões todas de um mesmo autor) e **não** do índice 0014 (o plano do escritor não referencia o índice novo — o `SELECT` continua com `SEARCH re USING INDEX idx_revision_events_content_rev`). O test do escritor roda sem `ANALYZE` (banco novo), que é o regime real do boot.
- **Índice criado no boot (migração) em transação:** `CREATE INDEX` dentro do `BEGIN IMMEDIATE` do runner (`runner.ts:108-160`) bloqueia escrita por instantes com a tabela populada. Em base de 3.000 eventos o custo é desprezível (probe de upgrade em ~ms); segue o padrão da 0008 (7 índices na mesma transação).
- **Custo de escrita:** um índice a mais em `revision_events` (append-heavy). Trade-off esperado e documentado no parecer de origem (ganho de leitura); a tabela recebe poucos `INSERT` por requisição.
- **`docs/performance-queries.md` §2** (linha 25) continua intitulado "Índices adicionados (migração `0008_perf_indexes`)" e não lista o `idx_revision_events_created_at`; o índice está coberto na §3.6 (linha 90) e no `docs/README.md`. Cosmético — sugere-se renomear a §2 num próximo toque do `@documentador`; não bloqueia (sem perda de informação).
- **`migrations-hygiene.test.ts` só exercita `0014.up` em base nova:** o caminho `schema_migrations` 0013→0014 com dados foi verificado por mim (`probe211c.mts`) e o runner é o mesmo das demais migrações; não há lacuna de cobertura que exija teste extra.
- **Trivy local não repetido:** Docker daemon desligado no host e `trivy` não instalado; manifestos/lockfile sem diff no range. Evidência = job `Trivy (fs)` `success` no mesmo `head_sha=e4eeb7c` (check-run `160069932795`). Mesmo critério dos pareceres `paleta-d8` e `redesign-shell-dashboard-a12`.
- **Sem bump de versão:** `fix`/perf de review entra no próximo release; `CHANGELOG.md:43` em `[Unreleased] › Alterado` — conforme D5.
- **Hook pré-commit:** o worktree do dev não tinha `.husky/_` (declarado no PR e no handoff); todos os checks do head foram reproduzidos por mim na tabela §Checks.

## Referências

- PR `estudemarxismo/cms#211` · Issue `#210` (follow-up) e `#198` (pai) · branch `fix/issue-198-index-revision-events-t_e372832b` · card `t_e372832b` (dev) · card `t_897d6288` (este review).
- Achado de origem: `docs/reviews/redesign-shell-dashboard-review.md` (rodada 2, A10 — linha 152; pendência P6 — linha 223).
- `docs/specs/redesign-shell-dashboard.md` (§3.2 — alvo de p95) · `docs/performance-queries.md` §3.6 · `docs/reviews/README.md` · `docs/reviews/TEMPLATE.md` · `AGENTS.md` §3.
- Handoff do dev: corpo do PR #211 e [issuecomment-8064740665](https://github.com/estudemarxismo/cms/issues/198#issuecomment-8064740665) (handoff A10/P6, roteiro de validação, Accuracy Score 97/100).
