---
feature: followups-consolidado
issue: "#198"
pr: "#226"
range: 9507eb5c36d1fcda2fff0c751ed38d1d52053c37..a2e2f725a9e891e4d2fb98226b46a6b8190ea5ef
head: a2e2f725a9e891e4d2fb98226b46a6b8190ea5ef
reviewed_at: 2026-12-25T11:35:00-03:00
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
  - achado: "A8 [MÉDIO] (pré-existente, P4 do parecer redesign-shell-dashboard) — contraste 2,47:1 do rótulo 'Exibir Original' desabilitado no MdxPreview (text-[var(--ink-muted)] opacity-60 sobre #fafafa; WCAG 1.4.3 AA exige 4,5:1) — ex-PR #212, parecer docs/reviews/mdxpreview-contrast-a8-review.md, consolidado no PR #226"
    commit: e879bd6d72463f2e89874fa30255874df4d3371d
    teste: "apps/web/tests/mdx-preview-contrast.test.tsx (2 casos) + e2e/editorial-flow.spec.ts:639 (axe sem exclude) e :644-648 (measureTextContrast >= 4,5:1); mutação reversa opacity-60 no head consolidado -> jsdom 1 failed / 1 passed"
  - achado: "A10 [SUGESTÃO] (P6 do parecer redesign-shell-dashboard) — recentActivity no escopo global (revisor/webmaster) = SCAN revision_events + USE TEMP B-TREE FOR ORDER BY, sem índice em revision_events(created_at) — ex-PR #211, issue #210, parecer docs/reviews/a10-revision-events-index-review.md, consolidado no PR #226"
    commit: e4eeb7caf5490e19539d035a92e947cfc01ba047
    teste: "apps/api/tests/dashboard.test.ts:723-763 (EXPLAIN QUERY PLAN no SQL real do drizzle: revisor/webmaster usam idx_revision_events_created_at sem TEMP B-TREE) + apps/api/tests/migrations-hygiene.test.ts:331-365 (0014 cria o índice em base nova e é idempotente); mutação (0014 fora de ALL_MIGRATIONS) -> 2 failed"
  - achado: "A12 [SUGESTÃO] (P8 do parecer redesign-shell-dashboard) — toast de sucesso do toggle de manutenção mesmo quando a releitura do GET pós-POST falha — ex-PR #214, parecer docs/reviews/redesign-shell-dashboard-a12-review.md, consolidado no PR #226"
    commit: 074c6c479e51ce5f629053b0a4c0809dcb5de87b
    teste: "apps/web/tests/webmaster-maintenance.test.tsx:179-239 (POST 200 + GET 503 => sem toast de sucesso, Indisponível com aviso próprio, Tentar de novo relê sem novo POST) e :241-268 (releitura divergente => toast error e switch no estado real); mutação (reloaded?.enabled === target -> if (reloaded)) -> 1 failed / 8 passed"
  - achado: "A13 [SUGESTÃO] (P9 do parecer redesign-shell-dashboard) — mapa de rótulo de papel triplicado em App.tsx, AppSidebar.tsx e LoginScreen.tsx — ex-PR #215, parecer docs/reviews/a13-role-labels-review.md, consolidado no PR #226"
    commit: 7177df8bcbfd55019acfbf8e0ed2847cf1aa7bbb
    teste: "apps/web/tests/role-labels.test.ts (8 casos: ROLE_LABELS/roleLabel, paridade com USER_ROLES, fallback, guarda do literal revisor: Editor e guarda de import nos 3 consumidores); mutação (?? role -> ?? '') -> 1 failed / 7 passed"
---

# Review — followups-consolidado (PR #226: união dos follow-ups A8/A10/A12/A13 do parecer redesign-shell-dashboard)

- **Spec:** `docs/specs/redesign-shell-dashboard.md` (`status: implementado`) · **UX:** `docs/ux/redesign-shell-dashboard.md` · **ADR:** `docs/adr/adr-0019-redesign-shell-sidebar-dashboard.md`
- **Issue:** `#198` (pai) e `#210` (follow-up do A10; `Closes #210` no corpo do PR) · **PR:** `#226` (`main` ← `fix/issue-198-followups-consolidado`, head `a2e2f725`)
- **Range congelado:** `9507eb5c36d1fcda2fff0c751ed38d1d52053c37..a2e2f725a9e891e4d2fb98226b46a6b8190ea5ef` (**8 commits** — 4 commits originais + 4 merges; **20 arquivos**, +589/−87; `merge-base(origin/main, a2e2f725) = 9507eb5 = origin/main`; as 4 pontas `e4eeb7c`/`e879bd6`/`074c6c4`/`7177df8` são ancestrais do head).
- **Revisor:** @sec · **Rodada:** 1 · **Data:** 25/12/2026
- **Veredito:** **APROVADO** para o range `9507eb5..a2e2f725`. Abertos: **0 `[BLOQUEANTE]`**, **0 `[ALTO]`**, **0 `[MÉDIO]`**, **0 `[SUGESTÃO]`**. O range consolida os quatro follow-ups **A8** (ex-PR #212), **A10** (ex-PR #211, issue #210), **A12** (ex-PR #214) e **A13** (ex-PR #215), cada um com parecer individual `APROVADO` já na `main` (`docs/reviews/mdxpreview-contrast-a8-review.md`, `a10-revision-events-index-review.md`, `redesign-shell-dashboard-a12-review.md`, `a13-role-labels-review.md`).
- **Estado do PR no veredito:** head `a2e2f725a9e891e4d2fb98226b46a6b8190ea5ef`, base `9507eb5c36d1fcda2fff0c751ed38d1d52053c37`, OPEN, `mergeable=MERGEABLE`, `mergeStateStatus=BLOCKED` **apenas** pelo check obrigatório `GATE 2 — parecer @sec` (`failure`: "Sem parecer APROVADO cobrindo este head" — os 4 pareceres individuais são recusados por `pr=#211/#212/#214/#215` diferente de `#226`); CI com `head_sha=a2e2f725`: **6 `success`** (Supply-chain/Lint/Typecheck/Unit & Build, E2E editorial, Autodoc, Semgrep, Gitleaks, Trivy) + GATE 2 `failure` **por design**. O GATE 2 fica verde quando **este parecer** entrar na `main` por PR docs-only (mesmo SHA, sem commit novo no #226).

## Resumo executivo

- **O que o PR entrega.** Um único PR contra `main` que faz 4 merges reais, na ordem #211 → #212 → #214 → #215, das 4 pontas já aprovadas individualmente, com o conflito de `CHANGELOG.md` resolvido por **união das entradas**: `### Alterado` = A9 (já na main, #209) + A10 + A13; `### Corrigido` = A8 + A12 — um subtítulo por categoria, bullets byte-idênticos aos originais, sem duplicação. É o PR que o Maestro mergeia no lugar de #211/#212/#214/#215 (todos abertos e `CONFLICTING` só no `CHANGELOG.md`).
- **Conferência da união (reproduzida por mim — 11/11 PASS, ver tabela em §Rodadas):** todo arquivo do diff `9507eb5..a2e2f725` é tocado por pelo menos um dos 4 PRs e vice-versa; só `CHANGELOG.md` é multiproposto; os **19 arquivos não-CHANGELOG têm blob idêntico ao da ponta de origem** (zero divergência) — ou seja, o conteúdo de cada follow-up é **byte-idêntico** ao head que já recebeu parecer `APROVADO`; 13 dos 14 arquivos que a `main` moveu entre `aa54cbf` e `9507eb5` estão preservados (o 14º é o próprio `CHANGELOG.md`), inclusive as remoções do #209; fora da `[Unreleased]` o `CHANGELOG.md` é byte-idêntico à `main`; os 10 bullets da `[Unreleased]` são únicos (6 da main, com A9, + 4 novos), byte-idênticos às origens e cada um na categoria certa.
- **Re-verificação do conteúdo no head consolidado:** com os blobs idênticos às pontas aprovadas, o mérito de cada follow-up já estava provado nos 4 pareceres individuais; ainda assim re-conferi no head os pontos sensíveis — **A10** (migração `0014` idempotente `CREATE INDEX IF NOT EXISTS`, registrada em `ALL_MIGRATIONS`, `buildRecentActivityQuery` com escopo por papel inalterado, testes de `EXPLAIN QUERY PLAN` e de higiene da 0014), **A8** (`MdxPreview.tsx:597-604` sem `opacity-*`, e2e sem `exclude` + `measureTextContrast` ≥ 4,5:1, teste jsdom de classes), **A12** (`load` devolve `MaintenanceState` ou `null`, toast de sucesso só com `reloaded?.enabled === target`, teste dos dois ramos), **A13** (`lib/role-labels.ts` como fonte única, 3 consumidores importam, teste anti-drift de literal e de import) — e rodei **4 controles negativos** (mutações reversas numa cópia de review, restauradas byte a byte): as 4 mutações derrubam exatamente o teste do seu follow-up (A8 1 failed, A10 2 failed, A12 1 failed, A13 1 failed).
- **Gates reproduzidos por mim no head (`rev-226`, detached, `git status` = 0 linhas):** suíte **112 arquivos / 941 testes** exit 0; e2e **7 passed**; lint **0 erros / 46 warnings** (baseline `complexity`); `lint:md` **96 arquivos / 0 issues**; `typecheck` + `typecheck:e2e` exit 0; `check:exports-doc` **637/94**; build exit 0; bundle **453,30 kB bruto / 133,57 kB gzip** (orçamento 460/140; 6,70 kB de folga); `npm audit --audit-level=high` exit 0 (2 moderate pré-existentes); Semgrep **214 regras / 17 arquivos / 0 findings**; Gitleaks **8/8 commits do range** (4 commits caminhados pelo `--log-opts` + 4 merges escaneados um a um) **sem leaks**.
- **Escopo cirúrgico:** `git diff --name-only 9507eb5..a2e2f725` = **20 arquivos**, exatamente a união dos 4 diffs aprovados; nenhum arquivo em `scripts/`, `.github/`, `package.json`/`package-lock.json`/`.npmrc` (0 linhas nesses caminhos); nenhuma dependência nova; nada removido silenciosamente; `docs/README.md` e `docs/performance-queries.md` são do A10.
- **LGPD/STRIDE:** sem tratamento novo de dado pessoal (o range já aprovado individualmente não adiciona campo, coleta, log, URL ou `console.*`; o diff não contém e-mail, token ou `dangerouslySetInnerHTML`); fixtures `@estudemarxismo.test`; `risco_efetivo: baixo` — §LGPD preenchida, §STRIDE `N/A — risco baixo`.
- **Rastreabilidade (regras do PO):** PR #226 traz `Closes #210` + `refs #198`, nota "supersede #211, #212, #214, #215", tabela de risco (5×Não, `risco_efetivo: baixo`), **conferência da consolidação** (script + `merge-base --is-ancestor` das 4 pontas), **tabela de checks** e plano de rollback; issue #198 comentada pelo card pai (`issuecomment-8068355434`) e snapshot de CI no PR (`issuecomment-8067417340`). Commits com issue no subject/corpo (`(#210)`, `(A8, #198)`, `(A12, #198)`, `(A13, #198)`).

## Decisão e critério

`APROVADO` exige zero `[BLOQUEANTE]`, zero `[ALTO]` e **checks sem `FAIL`** (`docs/reviews/README.md`) — atendido no range `9507eb5..a2e2f725`: `bloqueante: 0`, `alto: 0`, `medio: 0`, `sugestao: 0`; `tests/lint/semgrep/trivy/gitleaks = PASS` (comandos em §Checks determinísticos); LGPD preenchida (com `N/A` explícito) e STRIDE `N/A — risco baixo`.

**Rubrica de severidade usada neste parecer:** `[ALTO]` = quebra de gate determinístico obrigatório no head ou de critério de aceite, ou condição de segurança (alcance remoto sem auth / por usuário comum, exposição de dado pessoal, quebra de fronteira de confiança); `[MÉDIO]` = exige precondição e não expõe dado pessoal; `[SUGESTÃO]` = sem impacto demonstrado de segurança/gate.

O parecer aprova a **consolidação**: (i) o diff é a união exata dos 4 diffs aprovados (blobs idênticos, `CHANGELOG` por união); (ii) os gates determinísticos passam no head; (iii) os 4 achados de origem (A8/A10/A12/A13) continuam **fechados**, com o teste de cada um provado por mutação reversa no head consolidado. Nada foi rebaixado por fadiga: os 4 achados já estavam fechados pelos pareceres individuais e o que este parecer acrescenta é a prova de que a união não corrompeu nenhum deles.

**Base de cada verificação (critério → evidência):**

| Critério do card `t_d6794aa5` | Evidência |
| :--- | :--- |
| Diff = união exata dos 4 diffs aprovados (nada a mais, nada de conflito mal resolvido) | §Rodadas — conferência 11/11 PASS (ancestralidade das 4 pontas, 20 arquivos, 19 blobs idênticos, 13/14 main-only preservados, `CHANGELOG` fora da `[Unreleased]` byte-idêntico à main, 10 bullets únicos e byte-idênticos às origens) |
| A10: migração 0014 idempotente/runner/EXPLAIN; testes de higiene | `0014_...ts:21-34`, `runner.ts:15,37`, `dashboard.ts:284-312` e `:431`, `dashboard.test.ts:723-763`, `migrations-hygiene.test.ts:331-365`, `health-deep.test.ts:118,128`, `normalized-schema-and-pages.test.ts:45,73,514`; mutação (0014 fora de `ALL_MIGRATIONS`) → 2 failed |
| A8: contraste ≥ 4,5:1 e teste | `MdxPreview.tsx:597-604` (`text-[var(--ink-muted)]` cheio, sem `opacity-*`); `e2e/editorial-flow.spec.ts:117` (helper sem `exclude`), `:639` (axe sem exclusão), `:145` (`measureTextContrast`), `:644-648` (≥ 4,5:1); `mdx-preview-contrast.test.tsx:35-62`; mutação `opacity-60` → 1 failed / 1 passed; e2e 7 passed |
| A12: toast só após releitura; teste | `SidebarMaintenanceToggle.tsx:30`, `:57-61`, `:151-173` (`load` devolve estado ou `null`), `:202-218` (sucesso só com `reloaded?.enabled === target`; senão toast `error` + aviso); `webmaster-maintenance.test.tsx:179-239` e `:241-268`; mutação `if (reloaded)` → 1 failed / 8 passed |
| A13: rótulo único; textos idênticos; teste | `lib/role-labels.ts:20-24`, `:38-40`; imports em `App.tsx:48`, `LoginScreen.tsx:4`, `AppSidebar.tsx:16`; `role-labels.test.ts:38-76` (8 casos; guardas `:62-67` e `:69-75`); mutação `?? ''` → 1 failed / 7 passed |
| Gates verdes no head (statusCheckRollup + saídas) | §Checks — 6/7 `success` no `head_sha=a2e2f725` + GATE 2 `failure` esperado; reproduzidos localmente (tabela abaixo) |
| Checagens usuais do @sec (segredos, PII, a11y, determinismo) | Gitleaks 8/8 commits do range sem leaks; Semgrep 0 findings; diff sem e-mail/token/`console.*`/`dangerouslySetInnerHTML`; e2e axe sem exclusões; nenhum artefato gerado/derivado no diff (determinismo não se aplica além do `CHANGELOG` e dos testes) |
| Parecer novo com `pr: #226` e `head` do consolidado + índice | este arquivo + linha em `docs/reviews/README.md` (PR docs-only); parser do `scripts/check-gate2-review.mjs` exercitado com `--target HEAD` antes do push |

## Checks determinísticos

Ambiente: Windows 11 · Node **v26.15.1** · npm **11.6.2** (binário do host; CI usa Node 24 do `.node-version`) · vitest **4.1.12** · eslint **9.39.5** · tsc **5.9.3** · Playwright **1.66.0** · markdownlint-cli2 **0.24.2** · semgrep **1.190.0** · gitleaks **8.30.1**. Worktree de review `sec/cache/scratch/rev-226` em `a2e2f725` (detached; `git status --short` = **0 linhas** após as mutações; `sha256sum` conferido antes = depois dos 4 arquivos mutados), `node_modules` = junction do worktree do card pai `t_4f0ac9c5` (mesmo commit `a2e2f725` ⇒ mesmo `package.json`/`package-lock.json`). Scripts de conferência em `sec/cache/scratch`: `union_check_226.py`, `changelog_check_226.py`, `mainonly_check_226.py`. O parecer (docs-only) vive em `sec/cache/scratch/rev-226-docs` (branch `docs/reviews-followups-consolidado-clean`, base `origin/main` = `9507eb5`).

| Check | Comando · versão | Saída (exit · contagem) | SHA |
| :--- | :--- | :--- | :--- |
| Escopo do diff | `git diff --stat 9507eb5..a2e2f725` | exit 0 · **20 arquivos**, +589/−87 | `a2e2f725` |
| União (ancestralidade) | `union_check_226.py` — `git merge-base --is-ancestor <ponta> HEAD` (4 pontas) + `merge-base(9507eb5, HEAD)` | **4/4 ancestrais PASS**; `merge-base = 9507eb5` PASS | `a2e2f725` |
| União (arquivos/blobs) | `union_check_226.py` — diff por PR (`aa54cbf..ponta`) vs diff do head | **0 arquivos extra**, **0 ausentes**, só `CHANGELOG.md` multiproposto, **19/19 blobs idênticos à ponta de origem** | `a2e2f725` |
| Main preservada | `mainonly_check_226.py` — 14 arquivos movidos em `aa54cbf..9507eb5` | **13/14 preservados** (o 14º é `CHANGELOG.md`, esperado) | `a2e2f725` |
| `CHANGELOG.md` | `changelog_check_226.py` — fora da `[Unreleased]` vs `9507eb5`; bullets vs main + 4 pontas | byte-idêntico fora da `[Unreleased]` PASS · **10 bullets únicos** (6 main + 4 novos), todos byte-idênticos às origens, `Alterado` = A9/A10/A13, `Corrigido` = A8/A12 PASS | `a2e2f725` |
| Commits do range | `git log --oneline --graph 9507eb5..a2e2f725`; `git diff --name-status <merge>^1 <merge>` | **8 commits** (4 tips + 4 merges); cada merge toca só os arquivos do seu PR + `CHANGELOG.md` | `a2e2f725` |
| Testes (suíte) | `VITEST_MAX_WORKERS=4 npm test` · vitest 4.1.12 | exit 0 · **112 arquivos / 941 testes passed** (48,53 s) | `a2e2f725` |
| Controle negativo A8 | reintroduzido `opacity-60` no `<label>` de `MdxPreview.tsx:603` → `npx vitest run apps/web/tests/mdx-preview-contrast.test.tsx` | **1 failed / 1 passed (2)** — `expected … not to match` a regex de `opacity-\d`; restaurado (`sha256 0f584951…` = original) | `a2e2f725` |
| Controle negativo A12 | `if (reloaded?.enabled === target)` → `if (reloaded)` em `SidebarMaintenanceToggle.tsx:204` → `npx vitest run apps/web/tests/webmaster-maintenance.test.tsx` | **1 failed / 8 passed (9)** — caso da releitura divergente; restaurado (`sha256 244445f2…`) | `a2e2f725` |
| Controle negativo A13 | `?? role` → `?? ''` em `lib/role-labels.ts:39` → `npx vitest run apps/web/tests/role-labels.test.ts` | **1 failed / 7 passed (8)** — fallback (`expected '' to be 'desconhecido'`); restaurado (`sha256 77c92985…`) | `a2e2f725` |
| Controle negativo A10 | `migration0014RevisionEventsCreatedAtIndex` removida de `ALL_MIGRATIONS` (`runner.ts:37`) → `npx vitest run apps/api/tests/dashboard.test.ts apps/api/tests/migrations-hygiene.test.ts` | **2 failed / 25 passed (27)** — `EXPLAIN` do revisor/webmaster e criação do índice pelo runner; restaurado (`sha256 0fd175e9…`) | `a2e2f725` |
| E2E | `npm run test:e2e` · Playwright 1.66.0 / axe-core 4.14.1 | exit 0 · **7 passed** (27,3 s) — inclui `editor com sidebar auto-colapsada (64px), Preview OFF/ON e restauração ao fechar` com axe sem `exclude` + `measureTextContrast` ≥ 4,5:1 | `a2e2f725` |
| Lint | `npm run lint` · eslint 9.39.5 | exit 0 · **0 erros · 46 warnings** `complexity` (baseline) | `a2e2f725` |
| Markdown | `npm run lint:md` · markdownlint-cli2 0.24.2 | exit 0 · **96 arquivos · 0 issues** | `a2e2f725` |
| Typecheck | `npm run typecheck` + `npm run typecheck:e2e` · tsc 5.9.3 | exit 0 (api, web) · exit 0 (e2e) | `a2e2f725` |
| TSDoc dos exports | `npm run check:exports-doc` | exit 0 · **637 exports · 94 arquivos** | `a2e2f725` |
| Build / Bundle | `npm run build` + `npm run check:bundle` | exit 0 · built in 312ms · **453,30 kB bruto / 133,57 kB gzip** (orçamento 460/140; 6,70 kB de folga) · 25 lazy · CSS 73,11 kB | `a2e2f725` |
| `npm audit` | `npm audit --audit-level=high` | exit 0 · **2 moderate** (`typedoc`→`minimatch`, pré-existentes; `git diff --name-only 9507eb5..HEAD -- package.json package-lock.json .npmrc apps/*/package.json` = 0 linhas) | `a2e2f725` |
| Semgrep (local) | `semgrep scan --config p/default --config p/secrets --config p/owasp-top-ten --config p/typescript --metrics=off --json` nos 17 `.ts/.tsx` do diff · 1.190.0 | exit 0 · **214 regras / 17 arquivos / 0 findings / 0 erros** | `a2e2f725` |
| Semgrep (CI) | job `Semgrep (SAST — fail-on ERROR)` · run `51797495227` · check-run `160132786637` | `success` no mesmo head | `a2e2f725` |
| Gitleaks (range) | `gitleaks detect --config .gitleaks.toml --log-opts=9507eb5..a2e2f725 --redact --no-banner --exit-code 1` · 8.30.1; + `git show <merge> \| gitleaks stdin` nos 4 merges | exit 0 · **4 commits scanned** · ~31,39 KB · **no leaks found**; **4/4 merges** sem leaks (**8/8 commits do range** cobertos) | `a2e2f725` |
| Gitleaks (CI) | job `Gitleaks (secret scan)` · run `51797495227` · check-run `160132786553` | `success` | `a2e2f725` |
| Trivy | local **não repetido** (`trivy` não instalado; Docker daemon desligado no host) · evidência = job `Trivy (fs — vuln,secret,misconfig · fail CRITICAL/HIGH)` · run `51797495227` · check-run `160132786289` | `success` no mesmo head; range sem delta de manifesto/lockfile | `a2e2f725` |
| Autodoc (CI) | job `Autodoc (TypeDoc + baseline)` · run `51797495226` · check-run `160132786938` | `success` | `a2e2f725` |
| Supply-chain (CI) | job `Supply-chain, Lint, Typecheck, Unit & Build` · run `51797495226` · check-run `160132786497` | `success` | `a2e2f725` |
| E2E (CI) | job `E2E editorial (Playwright + axe-core)` · run `51797495226` · check-run `160132786855` | `success` | `a2e2f725` |
| CI no head | `gh api repos/estudemarxismo/cms/commits/a2e2f725…/check-runs`; `gh run list --commit a2e2f725…` | **6/7 `success`** com `head_sha=a2e2f725`; **GATE 2 — parecer @sec** `160132785865` `failure` ("Sem parecer APROVADO cobrindo este head"; candidatos: `a10-revision-events-index-review.md` `pr=#211 ≠ #226`, `mdxpreview-contrast-a8-review.md` `pr=#212 ≠ #226`, `redesign-shell-dashboard-a12-review.md` `pr=#214 ≠ #226`, `a13-role-labels-review.md` `pr=#215 ≠ #226`, `redesign-shell-dashboard-review.md` `pr=#206 ≠ #226`) — esperado até **este parecer** entrar na `main` | `a2e2f725` |
| Estado do PR | `gh pr view 226 --json headRefOid,baseRefOid,mergeable,mergeStateStatus,state`; `git merge-base --is-ancestor 9507eb5 a2e2f725` | head `a2e2f725a9e891…`, base `9507eb5c36d1…`, OPEN, `mergeable=MERGEABLE`, `mergeStateStatus=BLOCKED` (só GATE 2); base ancestral | `a2e2f725` |

**Leitura dos checks:** o range não altera dependência nem lockfile; os 19 arquivos de código/teste/doc-spec são byte-idênticos aos 4 heads já aprovados individualmente; o único arquivo resolvido à mão é o `CHANGELOG.md`, conferido bullet a bullet (união, sem duplicata, categoria certa, resto do arquivo igual à main). O `GATE 2 — parecer @sec` é o único check vermelho e é exatamente o que este PR docs-only fecha.

## Rodadas

### Rodada 1 — 2026-12-25 — `APROVADO` · 0 `[BLOQUEANTE]` · 0 `[ALTO]` · 0 `[MÉDIO]` · 0 `[SUGESTÃO]`

**Nenhum achado nesta rodada.** Conferência da consolidação (reproduzida por mim com script próprio — `union_check_226.py`, `changelog_check_226.py`, `mainonly_check_226.py`):

| # | Verificação | Resultado |
| :--- | :--- | :--- |
| 1 | As 4 pontas (`e4eeb7c`/`e879bd6`/`074c6c4`/`7177df8`) são ancestrais de `a2e2f725` | **PASS** (4/4) |
| 2 | `9507eb5` é ancestral do head e `merge-base(9507eb5, head) = 9507eb5` | **PASS** |
| 3 | Diff `9507eb5..a2e2f725` = 20 arquivos, +589/−87 | **PASS** |
| 4 | Nenhum arquivo no diff do head fora da união dos 4 PRs; nenhum arquivo da união ausente | **PASS** (extra = [], faltando = []) |
| 5 | Só `CHANGELOG.md` é tocado por mais de um PR | **PASS** |
| 6 | 19 arquivos não-CHANGELOG com blob idêntico à ponta de origem | **PASS** (0 divergências) |
| 7 | 14 arquivos movidos pela main em `aa54cbf..9507eb5` preservados no head (inclusive remoções do #209) | **PASS** (13/14; exceção esperada = `CHANGELOG.md`) |
| 8 | `CHANGELOG.md` fora da `[Unreleased]` byte-idêntico à main (`9507eb5`) | **PASS** |
| 9 | `[Unreleased]`: 10 bullets únicos (6 da main, com A9, + 4 novos), todos byte-idênticos às origens; `Alterado` = A9/A10/A13, `Corrigido` = A8/A12; sem duplicata | **PASS** |
| 10 | Cada merge commit toca só os arquivos do seu PR + `CHANGELOG.md` | **PASS** (4/4) |
| 11 | Range tem exatamente 8 commits (4 tips + 4 merges), nada mais | **PASS** |

Re-verificação do conteúdo no head consolidado (os blobs são idênticos às pontas aprovadas; o que segue é a re-conferência dos pontos sensíveis + os controles negativos):

| # | Follow-up | O que foi re-conferido no head `a2e2f725` | Evidência (reproduzida por mim) |
| :--- | :--- | :--- | :--- |
| A10 | Índice `revision_events(created_at DESC)` | `0014_revision_events_created_at_index.ts:21-34` (`CREATE INDEX IF NOT EXISTS … ON revision_events(created_at DESC)`; `version: '0014'`, `source`/`legacySource`/`up` no padrão das demais); registrada em `runner.ts:15` (import) e `:37` (`ALL_MIGRATIONS`); `dashboard.ts:284-312` (`buildRecentActivityQuery`, `export`, TSDoc com `@param`/`@returns`/`@example`) chamada em `:431` — `select`/`leftJoin`s/`user.role === 'escritor'` idênticos ao bloco anterior; `dashboard.test.ts:723-763` (2 casos de `EXPLAIN QUERY PLAN` no SQL real do drizzle; revisor/webmaster usam `idx_revision_events_created_at` sem `TEMP B-TREE`; escritor segue por `idx_content_revisions_author` + `idx_revision_events_content_rev`); `migrations-hygiene.test.ts:331-365` (cria o índice em base nova e `up()` idempotente); listas de versões atualizadas em `health-deep.test.ts:118,128` e `normalized-schema-and-pages.test.ts:45,73,514`; docs `docs/performance-queries.md:90-108` e `docs/README.md:15` | mutação: 0014 fora de `ALL_MIGRATIONS` → **2 failed** (plano do revisor/webmaster + criação pelo runner) / 25 passed; suíte 941/941 |
| A8 | Contraste do rótulo "Exibir Original" | `MdxPreview.tsx:597-604` — `<label>` usa `text-[var(--ink-muted)]` cheio (sem `opacity-*`) no estado desabilitado; switch mantém `role=switch`, `aria-checked`, `disabled` e `disabled:cursor-not-allowed` (`:611-622`); `e2e/editorial-flow.spec.ts:117` (`expectNoBlockingViolations` sem `exclude`; `grep -rn exclude e2e/*.ts` = 0), `:639` (axe sem exclusão no editor com Preview ligado), `:145-179` (`measureTextContrast` compõe `opacity` dos ancestrais e primeiro fundo opaco), `:644-648` (asserção `>= 4.5` com mensagem `fg/bg/opacity`); `apps/web/tests/mdx-preview-contrast.test.tsx:35-62` (2 casos jsdom: desabilitado sem `opacity-\\d` e com `--ink-muted`; habilitado com `--ink-secondary` + `cursor-pointer`) | mutação: `opacity-60` reintroduzido → **1 failed / 1 passed** no jsdom; e2e **7 passed** no head |
| A12 | Toast do toggle de manutenção | `SidebarMaintenanceToggle.tsx:30-31` (`UNCONFIRMED_AFTER_TOGGLE_MESSAGE`), `:57-61` (`describeToggleMismatch`), `:151-173` (`load` devolve `MaintenanceState` ou `null`, inclusive no unmount/erro/não configurado), `:202-218` — sucesso só com `reloaded?.enabled === target`; divergência → toast `error` (`:213`) e switch no estado real; releitura falha → `Indisponível` + aviso próprio + toast `error` (`:216-217`), sem sucesso; `webmaster-maintenance.test.tsx:179-239` (POST 200 + GET 503 ⇒ sem toast de sucesso, `Indisponível`, `Tentar de novo` relê sem novo POST) e `:241-268` (releitura divergente ⇒ toast `error`, switch `aria-checked=false`) | mutação: `if (reloaded)` → **1 failed / 8 passed** (caso divergente) |
| A13 | Rótulo de papel em fonte única | `apps/web/src/lib/role-labels.ts:20-24` (`ROLE_LABELS`) e `:38-40` (`roleLabel`, fallback para o código cru), TSDoc + `@example` nos dois exports; `grep -rn ROLE_DISPLAY apps/web/src` = 0 e `DASHBOARD_ROLE_LABELS` = 0 no head; imports em `App.tsx:48` (uso `:548`), `LoginScreen.tsx:4` (uso `:158`), `AppSidebar.tsx:16` (uso `:289`); `UsersView.tsx` mantém `Revisor / Editor` (outro rótulo, não é cópia); textos visíveis idênticos (`Escritor`/`Editor`/`Webmaster`); `role-labels.test.ts:38-76` (8 casos; guarda do literal `revisor: 'Editor'` `:62-67`; guarda de import nos 3 consumidores `:69-75`) | mutação: `?? ''` → **1 failed / 7 passed** (fallback) |
| Transversal | Nada fora do tema | 20 arquivos, todos dos 4 follow-ups; `docs/reviews/redesign-shell-dashboard-review.md` já marca P4–P9 fechadas pelos pareceres individuais (sem edição necessária aqui); nenhum artefato gerado/derivado; nenhuma dependência/lockfile/`.npmrc`/workflow/script | `git diff --name-only 9507eb5..a2e2f725`; `npm audit`; gitleaks; semgrep |

**Aderência ao critério de aceite do card `t_d6794aa5`:** (1) parecer novo `docs/reviews/followups-consolidado-review.md` com `verdict: APROVADO`, `pr: "#226"` e `head: a2e2f725…` + linha no índice `docs/reviews/README.md` → este arquivo e o diff docs-only; (2) PR docs-only aberto contra `main` (o Maestro mergeia); (3) `lint:md` verde no PR docs-only (rodado antes do push). Após o merge do docs-only, **re-disparar o GATE 2 no #226 sem push** → 7/7.

## Fechados

| Achado | Commit | Teste / evidência que prova o fechamento | Parecer individual (já na main) |
| :--- | :--- | :--- | :--- |
| A8 `[MÉDIO]` (pré-existente, P4) — contraste 2,47:1 do rótulo "Exibir Original" desabilitado no `MdxPreview` | `e879bd6d72463f2e89874fa30255874df4d3371d` | `apps/web/tests/mdx-preview-contrast.test.tsx` (2 casos) + `e2e/editorial-flow.spec.ts:639` (axe sem `exclude`) e `:644-648` (`measureTextContrast` ≥ 4,5:1); mutação reversa `opacity-60` no head consolidado → jsdom 1 failed | `docs/reviews/mdxpreview-contrast-a8-review.md` (PR #212) |
| A10 `[SUGESTÃO]` (P6, issue #210) — `recentActivity` global com `SCAN` + `TEMP B-TREE` | `e4eeb7caf5490e19539d035a92e947cfc01ba047` | `apps/api/tests/dashboard.test.ts:723-763` (`EXPLAIN QUERY PLAN` no SQL real: revisor/webmaster usam `idx_revision_events_created_at`, sem `TEMP B-TREE`; escritor indexado por autor/alvo) + `apps/api/tests/migrations-hygiene.test.ts:331-365` (0014 cria o índice em base nova e é idempotente); mutação (0014 fora de `ALL_MIGRATIONS`) → 2 failed | `docs/reviews/a10-revision-events-index-review.md` (PR #211) |
| A12 `[SUGESTÃO]` (P8) — toast de sucesso com releitura do GET pós-POST falhando | `074c6c479e51ce5f629053b0a4c0809dcb5de87b` | `apps/web/tests/webmaster-maintenance.test.tsx:179-239` (POST 200 + GET 503 ⇒ sem toast de sucesso; `Indisponível`; `Tentar de novo` relê sem novo POST) e `:241-268` (releitura divergente ⇒ toast `error` e switch no estado real); mutação `if (reloaded)` → 1 failed | `docs/reviews/redesign-shell-dashboard-a12-review.md` (PR #214) |
| A13 `[SUGESTÃO]` (P9) — mapa de rótulo de papel triplicado | `7177df8bcbfd55019acfbf8e0ed2847cf1aa7bbb` | `apps/web/tests/role-labels.test.ts` (8 casos; guarda do literal `revisor: 'Editor'` e guarda de import nos 3 consumidores); mutação `?? ''` → 1 failed | `docs/reviews/a13-role-labels-review.md` (PR #215) |

## Pendências

**Nenhuma pendência nova** (0 `[MÉDIO]`, 0 `[SUGESTÃO]` abertos neste range). Os 4 follow-ups estão **fechados** (acima) e o parecer `docs/reviews/redesign-shell-dashboard-review.md` já registra P4–P9 fechadas. As observações dos 4 pareceres individuais (microcopy nova fora do §4 do doc UX, `docs/performance-queries.md` §2 intitulado só à 0008, `Accuracy Score` ausente no handoff do #215) seguem como lá registradas, sem card novo e sem relação com a consolidação.

## LGPD

| # | Item | Resultado | Evidência / motivo do N/A |
| :--- | :--- | :--- | :--- |
| 1 | Base legal e finalidade | `N/A` | Sem tratamento novo de dado pessoal — o range é a união dos 4 diffs já aprovados (índice aditivo + extração de query, classe CSS + e2e, ramo de UI do toggle, módulo de rótulos) e o `CHANGELOG.md`; nenhum campo, coleta ou finalidade nova. |
| 2 | Minimização | `N/A` | Nenhum campo novo coletado/armazenado/exibido; `buildRecentActivityQuery` mantém exatamente as colunas do bloco anterior (`actorName` só `users.name`, nunca e-mail). |
| 3 | PII em logs/URLs | `OK` | Diff sem e-mail (`grep` de e-mails nas linhas `+` = 0), sem `console.*` (0), sem `dangerouslySetInnerHTML` (0), sem token/segredo (gitleaks 8/8 commits do range sem leaks; semgrep 0 findings); as mensagens novas do A12 são constantes estáticas (sem `error.message`/e-mail/token). |
| 4 | Dado de menor | `N/A` | `sem dado de menor no ecossistema`. |
| 5 | Retenção e descarte | `N/A` | Nenhum dado novo persistido; o índice 0014 não guarda dado (derivado; cai com `DROP INDEX`). |
| 6 | Direitos do titular | `N/A` | Sem cadastro/titular novo no escopo. |
| 7 | Fixtures e ambientes não-produção | `OK` | Testes novos usam título literário sintético (A8), papéis do contrato `USER_ROLES` (A13) e `*@estudemarxismo.test` (A12, fixtures existentes); e2e usa seed sintético e DB descartável; nenhum dado real. |

## STRIDE

`N/A — risco baixo` (`risco_efetivo: baixo`, igual ao `risco_provisorio` da spec e à triagem 5×Não do PR). O range é a união de 4 diffs já aprovados individualmente: índice SQLite aditivo + extração literal de query (sem mudar escopo de autorização — `user.role === 'escritor'` intacto em `dashboard.ts:306-309`), classe de `<label>` + testes (A8), ramo de UI do `SidebarMaintenanceToggle` atrás de `canManageWebmaster` na UI e `requireRole('webmaster')` na API, ambos inalterados (A12), e módulo de constantes de rótulo com 3 imports (A13, apresentação — quem decide acesso é `ROLE_PERMISSIONS`/guards da API, intactos). Sem rota nova, sem nova chamada de rede, sem nova permissão, sem novo log.

## Observações (não são achados)

- **GATE 2 e sequência do merge:** o check obrigatório `GATE 2 — parecer @sec` falha no head `a2e2f725` com "Sem parecer APROVADO cobrindo este head" e lista os candidatos — os 4 pareceres individuais são recusados porque o parser só aceita parecer cujo `pr:` seja igual ao número do PR (`pr=#211/#212/#214/#215 ≠ #226`). Este parecer traz `pr: "#226"`, `head: a2e2f725…`, `verdict: APROVADO`, então o gate o reconhece assim que este arquivo entrar na `main` por PR docs-only. Depois do merge, **re-disparar o GATE 2 no #226 sem push novo** (ex.: `gh run rerun` do run vermelho) — qualquer push que mude código depois deste parecer invalida o range e exige nova rodada.
- **PRs originais #211/#212/#214/#215 seguem abertos e `CONFLICTING`** (só no `CHANGELOG.md`) no GitHub: o PR #226 declara "supersede #211, #212, #214, #215" no corpo; fechá-los é ação do Maestro depois do merge do #226 (não é achado nem altera este parecer).
- **`CHANGELOG.md` sem bump de versão:** entradas em `## [Unreleased]` (`Alterado`: A9/A10/A13; `Corrigido`: A8/A12) — bump é commit de release (D5).
- **Hook pré-commit:** o worktree do card pai não tinha `.husky/_` (hook não rodou; gates rodados à mão, declarado no PR). O parecer não se apoia nisso: todos os checks do head foram reproduzidos por mim na tabela §Checks.
- **Trivy local não repetido:** `trivy` não instalado e Docker daemon desligado no host; evidência = job `Trivy (fs)` `success` no mesmo `head_sha=a2e2f725`, com o guard de `lang-pkgs` ≥ 1; o range não altera `package.json`/`package-lock.json`/`.npmrc`.
- **`Accuracy Score` ausente no corpo do PR #226:** o PR traz título/escopo, risco, conferência da consolidação (script + ancestralidade), tabela de checks, plano de rollback, `Closes #210` + `refs #198` e aponta o card de review; falta só a linha literal `Accuracy Score 0–100` do runbook `gate-merge.md`. Subtância presente e reproduzida por mim ⇒ observação ao `@infra` (padronizar o bloco nos próximos handoffs), não achado — mesmo critério do parecer `a13-role-labels`.
- **Índice `docs/reviews/README.md`:** este PR docs-only acrescenta a linha `followups-consolidado (PR #226)` ao índice e cria `docs/reviews/followups-consolidado-review.md` — nada mais (o restante do índice e o `redesign-shell-dashboard-review.md` já estão atualizados pelos pareceres individuais).

## Referências

- PR [`estudemarxismo/cms#226`](https://github.com/estudemarxismo/cms/pull/226) · Issues `#198` (pai) e `#210` (follow-up do A10) · branch `fix/issue-198-followups-consolidado` · card pai `t_4f0ac9c5` (dev) · card `t_d6794aa5` (este review).
- Pareceres individuais (na `main`): `docs/reviews/mdxpreview-contrast-a8-review.md` (PR #212, head `e879bd6d`) · `docs/reviews/a10-revision-events-index-review.md` (PR #211, head `e4eeb7c`) · `docs/reviews/redesign-shell-dashboard-a12-review.md` (PR #214, head `074c6c4`) · `docs/reviews/a13-role-labels-review.md` (PR #215, head `7177df8`).
- `docs/reviews/redesign-shell-dashboard-review.md` (rodada 2, A8–A13 / P4–P9) · `docs/reviews/README.md` · `docs/reviews/TEMPLATE.md`.
- `docs/specs/redesign-shell-dashboard.md` · `docs/ux/redesign-shell-dashboard.md` · `docs/adr/adr-0019-redesign-shell-sidebar-dashboard.md` · `docs/performance-queries.md` §3.6.
- Handoff do card pai: comentário em `estudemarxismo/cms#198` (`issuecomment-8068355434`) e snapshot de CI em `estudemarxismo/cms#226` (`issuecomment-8067417340`).
