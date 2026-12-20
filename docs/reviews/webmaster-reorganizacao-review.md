---
feature: webmaster-reorganizacao
issue: "#153"
pr: "#157"
range: 85a422b8fc9aa05910e7a35a07d3341e27c06617..781acdfcece18a2cdd11df13693ff87ba776849c
head: 781acdfcece18a2cdd11df13693ff87ba776849c
reviewed_at: 2026-12-20T16:32:00-03:00
verdict: APROVADO
rounds: 4
findings:
  bloqueante: 0
  alto: 0
  medio: 1
  sugestao: 0
checks:
  tests: PASS
  lint: PASS
  semgrep: PASS
  trivy: PASS
  gitleaks: PASS
fechados:
  - achado: "O6 [MÉDIO] (pré-existente, fora do range da rodada 3) — ValidationSummary com ≥2 itens falha target-size (2.5.8)"
    commit: 758bccf597f6bc1865d923449c273df07958514f
    teste: e2e/editorial-flow.spec.ts
  - achado: "N-7 [SUGESTÃO] — e2e não asserta que target-size rodou"
    commit: 6aa25240201c3da9adc9b4a6471e79abf940d892
    teste: e2e/editorial-flow.spec.ts
  - achado: "N-8 [SUGESTÃO] — 5º painel sem teste direto do default fail-closed"
    commit: 85aebbef7cc679e22c7de03f614376bae65c25a8
    teste: apps/web/tests/webmaster-maintenance.test.tsx
  - achado: "N-9 [SUGESTÃO] — justificativa de 2.5.7 dizia N/A"
    commit: 1c9f47a0fcff6c7dc2ed0917e1a8fd7b8515ce14
    teste: docs/arquitetura-cms.md
  - achado: "N-10 [SUGESTÃO] — sem teste da cadeia cause de isChunkLoadError"
    commit: 781acdfcece18a2cdd11df13693ff87ba776849c
    teste: apps/web/tests/tab-error-boundary.test.tsx
---

# Review — webmaster-reorganizacao (Área do Webmaster em abas)

- **Spec:** `docs/specs/webmaster-reorganizacao.md` · **UX:** `docs/ux/webmaster-reorganizacao.md`
- **Issue:** `#153` · **Branch:** `feat/issue-153-webmaster-reorganizacao` · **PR:** `#157` (base `main`, head `781acdf`)
- **Range congelado (rodada 4):** `85a422b8fc9aa05910e7a35a07d3341e27c06617..781acdfcece18a2cdd11df13693ff87ba776849c` (**8 commits**): O6 (`da3835d` test, `758bccf` fix, `af51e42` docs), N-7 (`6aa2524` test, `5bc8ce4` docs), N-9 (`1c9f47a` docs), N-8 (`85aebbe` test) e N-10 (`781acdf` test).
  - O card pedia `85a422b..af51e42` (3 commits, O6). Quando a rodada começou, o head do PR já era `781acdf` (fast-forward com os commits de N-7 a N-10, cards `t_c2e93543`, `t_7b74a0ef`, `t_ea538c95` e `t_ad4c99a5`). O parecer cobre o range até o head observado, re-checado antes do veredito (`gh pr view 157 --json headRefOid`).
- **Rodadas anteriores:** 1 `e9261624..277df93` REPROVADO (`38f7af0`); 2 `e9261624..aadeade` APROVADO (na `main` via `#158`/`987ec50`); 3 `aadeade..85a422b` APROVADO (PR `#165`, consolidado no PR `#168`).
- **Revisor:** @sec · **Rodada:** 4 (1 `REPROVADO` nas rodadas anteriores; circuit breaker não acionado) · **Data:** 20/12/2026
- **Veredito:** **APROVADO** para o escopo de código do range. Abertos: 0 `[BLOQUEANTE]`, 0 `[ALTO]`, **1 `[MÉDIO]` de processo/integração (P1, não é achado de código)**, 0 `[SUGESTÃO]`. Fechados nesta rodada: **O6, N-7, N-8, N-9 e N-10**.
- **Merge:** **este parecer não autoriza o merge.** Pré-condições: **(a) P1** — o PR `#157` está `DIRTY` (conflito em `CHANGELOG.md` com a `main` desde o merge do `#160`) e o GitHub não dispara CI em PR conflitante: o head `781acdf` **não tem CI remoto**. É preciso integrar a `main` na branch (merge, sem force-push), resolver o `CHANGELOG.md`, push e CI 6/6 no novo head; push novo ⇒ **rodada 5** do @sec (curta) sobre o novo head. Card `t_656e7080`. **(b) GATE 2** (autorização do PO).

## Resumo executivo

- **O6 fechado, com prova em navegador real (antes → depois).** O `<a>` de cada item do `ValidationSummary` passou de `inline-flex ... items-baseline gap-1` (16 px) para `inline-flex min-h-6 ... items-center gap-1 py-1` (24 px). Medido por mim em Chromium 160 com axe-core 4.14.1 (`wcag22aa`): em `85a422b`, aba Categorias com catálogo vazio (7 itens) → `target-size` `serious` em 4 nós, links de 16 px, "safe clickable space 23.8px"; em `781acdf` → 0 violações, 7/7 links com 24 px de altura (mínimo 245 px de largura) e `target-size` em `passes`. Estado válido (6 categorias), 1 item e 2 itens: 0 violações nos dois lados; 24 px no head.
- **RED/GREEN independente.** O caso novo do e2e (spec do head) falha contra o código de `85a422b`: `altura do alvo #category-issue-0: Expected >= 24, Received 16`; passa no head (e2e local 5/5, 28,6 s).
- **N-7 fechado.** O helper `expectNoBlockingViolations` passou a exigir `target-size` em `results.passes` (além do filtro de `violations`). Prova de que a asserção tem dentes: removendo `wcag22aa` do `withTags` (remapeamento simulado), o caso do summary falha em `toContain('target-size')`.
- **N-8 fechado.** O painel de manutenção ganhou o teste direto "sem `canManage` não renderiza e não faz GET"; ele falha em `aadeade` (pré-N-2) e passa no head.
- **N-9 fechado.** O registro de 2.5.7 virou "conforme (alternativa sem arrastar)" e confere com o código: `FilesView.tsx:226-231` tem `onDrop`, e há o botão `Enviar arquivo` com `input type=file` (`:189-193`).
- **N-10 fechado.** Dois casos exercitam a cadeia `cause` de `isChunkLoadError` (chunk embrulhado → mensagem de chunk; `TypeError` embrulhado → mensagem de render); ambos falham em `aadeade` (sem a travessia de `cause`) e passam no head.
- **Delta pequeno e de baixo risco:** 6 arquivos — 1 linha em `apps/web/src` (`ValidationSummary.tsx:70`, só `className`), 2 testes unitários, 1 spec e2e, `docs/arquitetura-cms.md`, `CHANGELOG.md`. Nenhum arquivo de `apps/api`, workflow, dependência, env ou migração.
- **P1 `[MÉDIO]` (processo):** o PR `#157` está conflitante com a `main` em `CHANGELOG.md` (o merge do `#160` em `6a0984e` tocou o mesmo bloco do `[Unreleased]`). GitHub não roda `pull_request` workflow em PR conflitante: `85aebbe` e `781acdf` estão sem CI. Não é defeito do código do range; bloqueia o merge até resolver (card `t_656e7080`). O merge do `#160` também apagou da `main` a entrada `### Alterado` da `#153`; a resolução do conflito precisa restaurá-la.

## Decisão e critério

`APROVADO` exige zero `[BLOQUEANTE]`, zero `[ALTO]` e checks sem `FAIL`. Atendido: 0/0 e os cinco checks (tests, lint, semgrep, trivy, gitleaks) PASS, todos rodados **por mim** no head `781acdf` (o `node_modules` é o mesmo de `aadeade`: `git diff aadeade..781acdf -- package.json package-lock.json apps/*/package.json .npmrc` vazio). Não há dado de menor no escopo.

P1 é `[MÉDIO]` de **processo/integração** (o PR não é mesclável e o CI não roda no head) e não reprova o código pela regra do `docs/reviews/README.md` (MÉDIO não reprova, vira pendência com card); fica contado em `findings.medio` e na §Pendências com o card `t_656e7080`. O parecer vale para o range: integrar a `main` muda o head e exige a rodada 5.

## Checks determinísticos

Ambiente: Windows 11 · Node v26.14.0 · npm 11.6.2 · worktree de review `rev-head-r4` (detached) no SHA `781acdf`; `node_modules` = junction do worktree `rev-head` (`npm ci` em `aadeade`; `package.json`/`package-lock.json`/`.npmrc` idênticos entre `aadeade` e `781acdf`). Todas as linhas abaixo são no SHA `781acdf`.

| Check | Comando · versão | Resultado | SHA |
| :--- | :--- | :--- | :--- |
| Lint | `npm run lint` · eslint 9.39.5 | exit 0 · **0 erros · 41 warnings** (= baseline `e9261624`: 41; mesmos arquivos/warnings da rodada 3) | `781acdf` |
| Typecheck | `npm run typecheck` · tsc 5.9.3 | exit 0 (api e web) | `781acdf` |
| Typecheck E2E | `npm run typecheck:e2e` | exit 0 | `781acdf` |
| Testes | `VITEST_MAX_WORKERS=4 npm run test:coverage` · vitest 4.1.12 | exit 0 · **99/99 arquivos · 784/784 testes** (781 em `85a422b` + 3: 2 N-10 + 1 N-8). lcov: lines 81,60% (7766/9517), branches 71,58% (6460/9025), functions 75,16% (1767/2351) | `781acdf` |
| Build | `npm run build` · vite | exit 0 (292 ms) | `781acdf` |
| Bundle (U4) | `npm run check:bundle` | exit 0 · **456,53 kB bruto / 132,32 kB gzip** · orçamento 460 / 140 · **folga 3,47 kB** · 21 chunks lazy (780,49 kB) · CSS 70,32 kB | `781acdf` |
| TSDoc dos exports | `npm run check:exports-doc` | exit 0 · 599 exports · 88 arquivos | `781acdf` |
| Markdown | `npm run lint:md` · markdownlint-cli2 0.24.2 | exit 0 · 71 arquivos · 0 issues | `781acdf` |
| Autodoc | `npm run docs:build` + `npm run docs:check` · typedoc | exit 0 · "Autodoc sem warning novo (4 no baseline, 4 no código)" | `781acdf` |
| Gitleaks (range) | `gitleaks detect --config .gitleaks.toml --log-opts=85a422b..781acdf --redact --no-banner --exit-code 1` · gitleaks 8.30.1 | exit 0 · **8 commits** · no leaks found | `781acdf` |
| Semgrep | `semgrep scan --config p/default --config p/secrets --config p/owasp-top-ten --config p/typescript --json` · semgrep 1.190.0 | exit 0 · 277 regras / 256 arquivos · **5 achados: 0 ERROR**; 1 WARNING (`deploy-cms.yml:49` = O4, FP pré-existente), 1 MEDIUM (`.npmrc:1` `min-release-age` = O3, pré-existente nesta branch; a `main` já adota a chave via `#160`), 3 INFO (`alert.ts:104` = O5). Nenhum achado novo no delta | `781acdf` |
| Trivy | `trivy fs --scanners vuln,secret,misconfig --severity CRITICAL,HIGH --exit-code 1` · trivy 0.77.0 (DB updated 2026-12-20T07:12Z) | exit 0 · **0 CRITICAL/HIGH** (vuln, secret, misconfig) | `781acdf` |
| `npm audit` | `npm audit --audit-level=high` | exit 0 · 0 high/critical · 2 moderate (idêntico à rodada 2; lock inalterado no range) | `781acdf` |
| E2E Playwright | `npx playwright test` · Playwright 1.66.0 · Chromium 160.0.8195.19 | exit 0 · **5/5** (28,6 s), incluindo o caso novo "ValidationSummary com ≥2 itens (Categorias vazias)" (1,3 s) e a auditoria das 5 abas (6,0 s). Portas 3100/5273 (a 3000 está ocupada no host); `e2e/paths.ts` e `apps/web/vite.config.ts` alterados só no worktree de review e restaurados | `781acdf` |
| RED O6 | e2e do head contra o código de `85a422b` (`red-r4`, `git worktree add --detach 85a422b`) | **1 failed**: `altura do alvo #category-issue-0: Expected >= 24, Received 16` (`editorial-flow.spec.ts:456`) | `85a422b` |
| RED N-8/N-10 | testes do head contra o código de `aadeade` (`red-r3`) | **7 failed / 7 passed** em 2 arquivos: 6 de `tab-error-boundary` (inclui os 2 N-10) e 1 de `webmaster-maintenance` (caso do painel de manutenção, N-8). No head: 784/784 | `aadeade` |
| Mutação N-7 | e2e do head com `wcag22aa` removido do `withTags` (remapeamento simulado) | **1 failed** em `toContain('target-size')` (`editorial-flow.spec.ts:474`) — a asserção tem dentes | `781acdf` |
| CI remoto | `gh run list --commit 781acdf` + `gh run view` | **AUSENTE no head**: nenhum run para `85aebbe`/`781acdf`. Último CI: `1c9f47a` 6/6 `success` (runs `50666237288` e `50666237294`); antes, `5bc8ce4` e `af51e42` também 6/6. Motivo: PR `#157` `DIRTY` desde 18:57Z (P1) | — |
| GATE 1 | `git log origin/main` | `423f777` (`#156`); spec e UX com `status: aprovado` (inalterado) | `main` |

## Relatório de análise

### O6 — ValidationSummary (o fix)

- **Mudança:** uma linha, `apps/web/src/components/forms/ValidationSummary.tsx:70`. Antes `inline-flex flex-wrap items-baseline gap-1 ...`; depois `inline-flex min-h-6 flex-wrap items-center gap-1 py-1 ...`. `min-h-6` = 1,5 rem = 24 px; `py-1` = 4 px em cima e embaixo sobre `text-xs` (16 px de linha) → 24 px de caixa; `items-center` centraliza os dois filhos (`<strong>` e `<span>`). Markup (`<a href="#fieldId">`, `role="alert"`, `ul.space-y-1`) inalterado.
- **Antes (medido por mim, `85a422b`):** catálogo vazio → 7 links (1 "sem categorias" + 6 canônicas ausentes), todos 16 px de altura; axe `wcag22aa` → `target-size` `serious`, 4 nós, `a[href$="#category-issue-1"]` "532.6px by 16px, should be at least 24px by 24px", espaço clicável seguro 23.8 px.
- **Depois (medido por mim, `781acdf`):** 7 links, 7/7 com 24 px de altura e ≥ 245 px de largura; axe `wcag22aa` → **0 violations, 0 incomplete**, `target-size` e `color-contrast` em `passes`. Catálogo válido (6 canônicas, sem summary): 0 violações. Uma categoria sem descrição (1 item): 0 violações, link 24 px. Duas sem descrição (2 itens, fronteira do "≥2 itens"): 0 violações, 2/2 links 24 px.
- **Regressão de layout:** o `space-y-1` do `ul` continua 4 px; cada item cresce 8 px de altura (16 → 24). Nada mais no componente mudou; não há `fetch`, `console.*`, `localStorage`, `innerHTML` nem `dangerouslySetInnerHTML` no diff de `apps/web/src` (`git diff 85a422b..781acdf -- apps/web/src` = 1 linha de `className`).

### N-7 — a auditoria do e2e deixa de poder passar vazia

- `e2e/editorial-flow.spec.ts:392-396`: depois do filtro de `violations` `serious`/`critical`, o helper `expectNoBlockingViolations` asserta que `results.passes` contém `target-size`, com mensagem que nomeia a aba. O caso do `ValidationSummary` faz o mesmo em `:472-474`.
- Prova de que a asserção tem dentes (mutação reversa feita por mim): com `wcag22aa` fora do `withTags`, o e2e falha em `toContain('target-size')`. Com a tag, 5/5.

### N-8 — teste direto do 5º painel

- `apps/web/tests/webmaster-maintenance.test.tsx:306-323`: renderiza `<WebmasterMaintenancePanel />` sem a prop `canManage`, dentro de `ToastProvider`; asserta que o painel não está no DOM e que o `fetch` stubado não recebeu chamada alguma (`calls` vazio). Falha em `aadeade` ("expected document not to contain element, found `<section …`"), passa no head (784/784). É o caso que faltava aos 4 já existentes (Categorias, FAQ, Rodapé, Navegação).

### N-9 — 2.5.7 conforme com alternativa

- `docs/arquitetura-cms.md:646-648`: "**conforme (alternativa sem arrastar)** — o upload aceita arrastar-e-soltar (`FilesView.tsx:226-231`), mas a mesma ação é feita pelo botão `Enviar arquivo` (`input type=file`)". Confere com o código: `onDragOver`/`onDragLeave`/`onDrop` em `FilesView.tsx:226-231`; botão com `input type="file"` e `aria-label="Enviar arquivo para a biblioteca"` em `:189-193`.

### N-10 — cadeia `cause` de `isChunkLoadError`

- `apps/web/tests/tab-error-boundary.test.tsx:146-194`: dois casos novos. (1) `new Error('wrapper', { cause: new Error('Failed to fetch dynamically imported module') })` → alerta com a mensagem de chunk, não a de render. (2) `new Error('wrapper', { cause: new TypeError('Cannot read properties of undefined') })` → mensagem de render. Ambos falham em `aadeade`, onde `isChunkLoadError` não percorre `cause`; passam no head (`TabErrorBoundary.tsx:56-66` percorre até 4 elos).

### Segurança (OWASP / STRIDE)

- **Superfície do delta.** `git diff --name-status 85a422b..781acdf` = 6 arquivos: `CHANGELOG.md`, `ValidationSummary.tsx`, 2 testes unitários, `e2e/editorial-flow.spec.ts`, `docs/arquitetura-cms.md`. Nenhum arquivo de `apps/api`, `.github/workflows`, `Dockerfile`, `package.json`, lock, `.npmrc` ou migração. Sem endpoint, segredo, env ou dependência nova.
- **Entrada/saída.** O único código de produção alterado é um `className`. O teste e2e novo intercepta `GET /api/catalog/categories` com `{ categories: [] }` (sintético, no contexto do teste) e não persiste nada.
- **Segredos.** Gitleaks no range (8 commits): limpo. Semgrep `p/secrets`: 0. Trivy `secret`: 0.
- **STRIDE.** N/A — risco baixo (ver Triagem). O delta não toca autenticação, autorização, sessão, CSRF, CSP ou superfície de rede.

### Robustez e concorrência

- Nada novo em runtime: a única mudança de produto é a classe CSS. Os testes novos são determinísticos (sem timers, sem ordem obrigatória — `tab-error-boundary` e `webmaster-maintenance` rodam em arquivo próprio).
- O e2e novo usa `page.route` por teste (contexto isolado do Playwright); o `{ categories: [] }` só vale para aquele teste.

### Qualidade dos testes

- **O6 (e2e, `:415-475`).** Asserta comportamento: `toHaveCount(7)` nos links do summary, caixa real via `getBoundingClientRect` ≥ 24×24 em cada link, axe `wcag22aa` sem `serious`/`critical` e `target-size` em `passes`. RED no pré-fix (16 px) e GREEN no head.
- **N-7.** Asserção de `passes` (não de constante); mutação reversa confirmada por mim.
- **N-8.** Asserta DOM ausente E zero chamadas de fetch (não só um snapshot); RED em `aadeade`.
- **N-10.** Asserta o texto do alerta (chunk × render) para erro embrulhado; RED em `aadeade`.
- **Suíte.** 784/784 (781 + 3), 0 removidos. Nenhum `test.skip`.

### Aderência ao contrato (UX, spec, AGENTS)

| Contrato | Onde | Situação |
| :--- | :--- | :--- |
| WCAG 2.5.8 AA (alvo ≥ 24×24 px) no `ValidationSummary` | probe `probe-categories-axe.mjs` + e2e O6 | **Atendido**: 24 px nos estados de 1, 2 e 7 itens; `target-size` em `passes` |
| `docs/arquitetura-cms.md` § 2.5.8: e2e cobre também o estado de erro com ≥2 itens | `:649-658` | **Atendido** (texto confere com o teste) |
| `docs/arquitetura-cms.md` § 2.5.7: critério registrado com o motivo correto | `:646-648` | **Atendido** (N-9) |
| AGENTS §4: `CHANGELOG.md` em `[Unreleased] › ### Corrigido` | `CHANGELOG.md:39-43` | **Atendido** no head; ver P1 (conflito com a `main`) |
| R2-2 (rodada 3): auditoria de WCAG 2.2 em navegador real no e2e | e2e 5 abas + O6 | **Atendido**, agora sem risco de vácuo (N-7) |

### Performance

- Bundle: **456,53 kB bruto / 132,32 kB gzip** (456,52 em `85a422b`; +0,01 kB de diferença de hash) · orçamento 460 / 140 · folga 3,47 kB · 21 chunks lazy (780,49 kB) preservados.
- Nenhum chunk novo, nenhuma consulta nova, nenhum laço. O e2e roda a mais em 1,3 s.

### Acessibilidade (medida por mim em navegador real)

- Chromium 160.0.8195.19 via Playwright 1.66.0, 1280×900, `apps/web/dist` do head e do pré-fix, axe-core 4.14.1 com `wcag2a, wcag2aa, wcag21a, wcag21aa, wcag22aa`.
- **Antes (`85a422b`):** `categories_empty` (7 itens) → violation `target-size` `serious` 4 nós, links 16 px; `invalid-one` e `invalid-two` → 0 violações com links de 16 px (exceção de espaçamento).
- **Depois (`781acdf`):** `categories_empty` → 0 violations, 7/7 links 24 px, `target-size` em `passes`; `invalid-one` → 24 px; `invalid-two` → 24 px; `categories_valid` → 0 violações; manutenção → 0 violações (1 `incomplete` pré-existente `label-content-name-mismatch` no switch `maintenance-toggle`); rodapé → 0 violações.
- **Não verificado:** leitor de tela real (NVDA/JAWS/VoiceOver); zoom de 200%; Firefox e WebKit; mobile 320 px não re-medido (o range não altera classes responsivas das abas).

## Achados da rodada 4

### Código do range

Nenhum: 0 `[BLOQUEANTE]`, 0 `[ALTO]`, 0 `[MÉDIO]`, 0 `[SUGESTÃO]`.

### Processo / integração

| # | Sev | Local | Achado | Evidência | Correção mínima | Card |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| P1 | `[MÉDIO]` (processo) | PR `#157` × `main` (`CHANGELOG.md`) | O PR está `DIRTY`/`CONFLICTING` desde o merge do `#160` (18:57Z). GitHub não dispara `pull_request` workflow em PR conflitante → **`85aebbe` e `781acdf` sem CI**. O merge está travado e o head aprovado não tem CI remoto. O `#160` também apagou da `main` a entrada `### Alterado` da `#153` | `gh pr view 157`: `mergeStateStatus: DIRTY`, `mergeable: CONFLICTING`. `git merge-tree --write-tree origin/main 781acdf` → `CONFLICT (content)` só em `CHANGELOG.md` (docs auto-mergeiam). `gh run list --commit 781acdf` → `[]`; `--commit 85aebbe` → `[]`; último em `1c9f47a` (6/6) | Integrar a `main` na branch (`git merge origin/main`, **sem force-push**), resolver o `CHANGELOG.md` mantendo a entrada `### Alterado` da `#153` e as `### Corrigido` das duas pontas (`#160` + O6 + N-7), `lint:md` 0 issues, push, CI 6/6 no novo head; **rodada 5** do @sec sobre o novo head | `t_656e7080` |

## Fechados nesta rodada

Commits conferidos com `git log --format='%H %s' 85a422b..781acdf` (subjects verificados no range).

| Item | Sev original | Commits (subject) | Evidência |
| :--- | :--- | :--- | :--- |
| O6 | `[MÉDIO]` (pré-existente, fora do range da rodada 3) | `da3835d test(O6): cobre o ValidationSummary com ≥2 itens no e2e (RED)`, `758bccf fix(O6): alvo dos links do ValidationSummary ≥ 24×24 px (2.5.8 AA)`, `af51e42 docs(O6): registra o fix do ValidationSummary no CHANGELOG e na arquitetura` | RED em `85a422b` (`Expected >= 24, Received 16`); GREEN em `781acdf`; probe antes/depois: 0 violations, 7/7 links 24 px, `target-size` em `passes`; e2e 5/5 |
| N-7 | `[SUGESTÃO]` | `6aa2524 test(N-7): assere target-size em passes na auditoria da Área do Webmaster`, `5bc8ce4 docs(N-7): registra a asserção de passes no CHANGELOG e na arquitetura` | `editorial-flow.spec.ts:392-396` e `:472-474`; mutação reversa minha (sem `wcag22aa` → falha em `toContain('target-size')`); CI em `5bc8ce4` 6/6 |
| N-8 | `[SUGESTÃO]` | `85aebbe test(web): N-8 painel manutenção fail-closed sem canManage` | `webmaster-maintenance.test.tsx:306-323`; falha em `aadeade`, passa no head |
| N-9 | `[SUGESTÃO]` | `1c9f47a docs(a11y): 2.5.7 conforme (alternativa sem arrastar)` | `docs/arquitetura-cms.md:646-648` confere com `FilesView.tsx:189-193` e `:226-231` |
| N-10 | `[SUGESTÃO]` | `781acdf test(web): N-10 cadeia cause de isChunkLoadError` | `tab-error-boundary.test.tsx:146-194`; 2 casos falham em `aadeade`, passam no head |

## Bug reports

**BR-4 (O6, `[MÉDIO]` da rodada 3) — fechado.** Reexecutado por mim no head: com o catálogo vazio (7 itens) os links do summary medem 24 px e o axe `wcag22aa` não acusa `target-size`; o e2e novo reproduz o cenário (intercepta `GET /api/catalog/categories` com `{ categories: [] }`) e falha no pré-fix com a mesma mensagem da rodada 3 (`altura do alvo #category-issue-0: Expected >= 24, Received 16`).

**P1 (novo, `[MÉDIO]` processo) — PR conflitante trava o CI.** Reprodução: `gh pr view 157 --json mergeStateStatus,mergeable` → `DIRTY`/`CONFLICTING`; `git merge-tree --write-tree origin/main 781acdf` → conflito em `CHANGELOG.md`; `gh run list --commit 781acdf` → vazio. Esperado: head com CI 6/6 e PR mesclável. Obtido: sem CI desde `85aebbe`.

## Evidências do @sec (verificação própria, rodada 4)

- **`probe-r4/probe-categories-axe.mjs`** (scratch do @sec, fora do repo; Chromium 160 + axe-core 4.14.1, `wcag22aa`), rodado contra o `dist` do head (`rev-head-r4`) e o `dist` do pré-fix (`red-r4`, build de `85a422b`):
  - `85a422b`: `categories_empty` → `violations: [target-size serious 4]`, 7 links de 16 px, `a[href$="#category-issue-1"]` "532.6px by 16px … safe clickable space 23.8px"; `categories_invalid-one` 1 link 16 px, 0 violations; `categories_invalid-two` 2 links 16 px, 0 violations.
  - `781acdf`: `categories_empty` → 0 violations, 0 incomplete, 7 links com 24 px (mín. 245 px), `passes: [color-contrast, target-size]`; `categories_invalid-one` 24 px; `categories_invalid-two` 24 px; `categories_valid` 0 violations; `maintenance` 0 violations (1 incomplete pré-existente); `footer` 0 violations.
- **RED O6:** `npx playwright test -g "ValidationSummary com"` no worktree `red-r4` (código `85a422b` + `editorial-flow.spec.ts` do head): 1 failed, `altura do alvo #category-issue-0: Expected >= 24, Received 16` (`:456`).
- **RED N-8/N-10:** `vitest run tab-error-boundary.test.tsx webmaster-maintenance.test.tsx` no `red-r3` (código `aadeade` + testes do head): 7 failed / 7 passed; falham os 6 de `tab-error-boundary` (R2-1, R2-3, N-1 ×2, N-10 ×2) e o caso do painel de manutenção (`N-2: sem a prop canManage …`).
- **Mutação N-7:** e2e do head sem `wcag22aa` no `withTags` → 1 failed em `toContain('target-size')` (`:474`). Arquivo restaurado (`git checkout -- e2e/editorial-flow.spec.ts`).
- **E2E local:** 5/5 (28,6 s) no head com portas 3100/5273; `e2e/paths.ts` e `apps/web/vite.config.ts` restaurados; `git status` do worktree limpo ao fim.
- **Gates:** saídas em `scratch/gates-r4/` (lint, typecheck, typecheck:e2e, lint:md, exports-doc, docs:build, docs:check, gitleaks, test:coverage, build, check:bundle, e2e, red-o6, red-aadeade-n8-n10, n7-mutation, semgrep-head.json, trivy-head.json, npm-audit.json).
- **Worktrees:** `rev-head-r4` (detached `781acdf`) e `red-r4` (detached `85a422b`), ambos em scratch fora do repo. Nenhum arquivo de `src/` ou `tests/` do repo foi editado pelo @sec.

**Limites declarados:** só Chromium; leitor de tela real, zoom de 200%, Firefox e WebKit não testados; mobile 320 px não re-medido nesta rodada; CI remoto ausente no head (P1) — os checks foram rodados por mim localmente no mesmo SHA.

## LGPD (7 itens, rodada 4)

| # | Item | Resultado | Evidência / motivo |
| :--- | :--- | :--- | :--- |
| 1 | Base legal e finalidade | N/A | Sem tratamento novo de dado pessoal. O delta muda uma classe CSS, testes e docs; nenhum `fetch`/`cmsApi` novo em `apps/web/src` |
| 2 | Minimização | N/A | Nada coletado |
| 3 | PII em logs, erros e URLs | OK | Nenhum `console.*` nem log novo no delta; o e2e usa fixture `qa.webmaster@estudemarxismo.test`; o stub `{ categories: [] }` é sintético |
| 4 | Dado de menor | N/A | Sem dado de menor no ecossistema (AGENTS §4) |
| 5 | Retenção e descarte | N/A | Nada persistido; e2e em DB descartável |
| 6 | Direitos do titular | N/A | Sem dado pessoal novo |
| 7 | Fixtures e ambientes não-produção | OK | `@estudemarxismo.test` (TLD `.test`); probes com `webmaster@estudemarxismo.test` e nome fictício; nenhum dado real neste parecer |

## Triagem de risco e STRIDE

Triagem `risco_provisorio: baixo` mantida. As cinco perguntas seguem sem SIM: nenhuma mudança de autenticação ou autorização (`apps/api` intacto no delta); nenhum PII novo; nenhum contrato cross-repo mudou (`package.json`/lock intactos); sem dinheiro; sem migração. **STRIDE: N/A — risco baixo (triagem sem SIM).**

## Plano de correção priorizado

1. **P1 `[MÉDIO]` (processo):** integrar a `main` na branch (`git merge origin/main`, sem force-push), resolver o `CHANGELOG.md` (restaurar a entrada `### Alterado` da `#153`, manter as `### Corrigido` das duas pontas), push, CI 6/6 no novo head. Card `t_656e7080`.
2. **Rodada 5 do @sec** (curta) sobre o novo head: conferir que o delta é só `CHANGELOG.md`/docs + o que veio da `main`, e o CI 6/6.
3. **GATE 2:** autorização do PO; fora do @sec.

**Se o código mudar antes do merge**, este veredito cai: ele vale para `85a422b..781acdf`.

## Casos de teste (matriz da rodada 4)

| Caso | Onde é provado | Situação |
| :--- | :--- | :--- |
| O6: links do summary ≥ 24×24 com 7 itens (catálogo vazio) | e2e O6 + probe antes/depois | **OK** (RED em `85a422b`; 24 px no head) |
| O6: 1 item e 2 itens sem violação | probe `invalid-one`/`invalid-two` | **OK** (24 px; 0 violations) |
| Estado válido (6 categorias) com `wcag22aa` | probe `categories_valid` + e2e 5 abas | **OK** (0 violations; `target-size` em `passes`) |
| N-7: auditoria falha se a regra não rodar | mutação reversa | **OK** (falha em `toContain('target-size')`) |
| N-8: painel de manutenção sem `canManage` não renderiza nem faz GET | teste N-8 (RED em `aadeade`) | **OK** |
| N-10: `cause` embrulhada (chunk e `TypeError`) | 2 testes N-10 (RED em `aadeade`) | **OK** |
| N-9: 2.5.7 conforme com alternativa | leitura de `FilesView.tsx` + doc | **OK** |
| Suíte completa | `VITEST_MAX_WORKERS=4 npm run test:coverage` | **OK** 784/784 |
| E2E completo | `npx playwright test` | **OK** 5/5 |
| CI remoto no head | `gh run list --commit 781acdf` | **AUSENTE** (P1) |
| PR mesclável | `gh pr view 157 --json mergeStateStatus` | **NÃO** — `DIRTY` (P1) |

## Checklist de release (estado no head `781acdf`)

- [x] Gates locais verdes: lint (0 erros/41 warnings), typecheck, typecheck:e2e, test:coverage com W=4 (784/784), build, check:bundle (456,53/460 kB; 3,47 kB de folga), check:exports-doc, lint:md (71 arquivos), docs:build + docs:check.
- [x] Gitleaks no range (8 commits) limpo; Semgrep local 0 ERROR (5 achados conhecidos); Trivy local 0 CRITICAL/HIGH; `npm audit` 0 high/critical.
- [x] E2E local 5/5, incluindo o caso novo do `ValidationSummary` e a auditoria das 5 abas com `wcag22aa`.
- [x] RED/GREEN independente: O6 em `85a422b`; N-8 e N-10 em `aadeade`.
- [x] Bundle dentro do orçamento (456,53 / 460 kB bruto; 132,32 / 140 kB gzip).
- [x] `CHANGELOG.md` com `### Corrigido` (O6 e N-7); `docs/arquitetura-cms.md` § 2.5.7 e § 2.5.8 atualizados.
- [x] GATE 1 na `main` (`423f777`).
- [ ] **CI remoto no head `781acdf`: AUSENTE** — PR `DIRTY` (P1). Último CI: `1c9f47a` 6/6.
- [ ] **PR `#157` mesclável: NÃO** (conflito em `CHANGELOG.md`, P1) → integrar a `main` → novo head → rodada 5.
- [ ] GATE 2: merge só com `APROVADO` e autorização do PO. **Não executado pelo @sec.**

## Política de segredos e acessos

- **Segredos:** gitleaks 8.30.1 no range (8 commits): limpo; Semgrep `p/secrets`: 0; Trivy `secret`: 0. Nenhum segredo, token ou e-mail real neste parecer; tokens do `gh` não foram impressos.
- **Acessos:** o delta não toca autorização (`apps/api` intacto). A UI segue gated por `canManageWebmaster` e os 5 painéis fail-closed (rodadas 2 e 3, inalterados).
- **Escopo do revisor:** nenhum arquivo de `src/` ou `tests/` do repositório foi editado pelo @sec. Worktrees de review em scratch, `git status` limpo ao fim (as duas linhas de porta em `e2e/paths.ts` e `apps/web/vite.config.ts` foram restauradas).

## Pendências (cards)

| # | Sev | Descrição | Card | Dono |
| :--- | :--- | :--- | :--- | :--- |
| P1 | `[MÉDIO]` (processo) | Integrar a `main` na branch do PR `#157` (conflito `CHANGELOG.md`), destravar CI 6/6 no novo head, rodada 5 do @sec | `t_656e7080` | `@dev` |

### Fora do range / herança das rodadas anteriores

| # | Sev | Descrição | Card | Dono |
| :--- | :--- | :--- | :--- | :--- |
| O1 | `[MÉDIO]` (pré-existente) | Leituras de `/api/webmaster/*` sem `requireRole` — resolvido na `main` (`25b0c02`, `#159`) | — | — |
| O2, O3 | flake e `.npmrc` (Semgrep MEDIUM) | `test:coverage` sem W=4 e `.npmrc` sem `min-release-age` — resolvidos na `main` via `#160` (`6a0984e`) | `t_9fe1208b` | `@infra` |
| O4, O5 | falso positivo e INFO pré-existente | Semgrep em `deploy-cms.yml:49` e `alert.ts:104` | n/a | n/a |

## Rodadas anteriores (resumo)

- **Rodada 1** (`e9261624..277df93`, 20/12/2026): **REPROVADO** — A1 `[ALTO]` (falha de chunk derrubava o CMS), M1/M2/M3 `[MÉDIO]`, S1–S4 `[SUGESTÃO]`. Texto integral em `38f7af0` (mergeado via `#158`).
- **Rodada 2** (`e9261624..aadeade`, 20/12/2026): **APROVADO** — A1, M1 e S1–S4 fechados; M2 parcial virou R2-2; abertos R2-1, R2-2, R2-3, M3 `[MÉDIO]` e N-1..N-6 `[SUGESTÃO]`. Texto integral em `a3eb55b` (mergeado via `#158`/`987ec50`).
- **Rodada 3** (`aadeade..85a422b`, 20/12/2026): **APROVADO** — R2-1, R2-2, R2-3, N-1..N-6 e M3 fechados; abertos N-7..N-10 `[SUGESTÃO]`; fora do range O6 `[MÉDIO]`. Texto em `docs/reviews/webmaster-reorganizacao-review.md` da branch do PR `#165` (consolidado no PR `#168`).

---

Assinado: @sec (AppSec + QA). Veredito **APROVADO** no range `85a422b..781acdf`, escopo de código. Abertos: 0 `[BLOQUEANTE]`, 0 `[ALTO]`, 1 `[MÉDIO]` de processo (P1), 0 `[SUGESTÃO]`. Merge não autorizado: P1 (integrar a `main` + CI 6/6 + rodada 5) e GATE 2.
