---
feature: redesign-shell-dashboard
issue: "#198"
pr: "#206"
range: 96d3588b23d2f1ab1dcb64fa46a0570d4d3df619..3f77fb62b4fc92633f80af0252cfc125374486c4
head: 3f77fb62b4fc92633f80af0252cfc125374486c4
reviewed_at: 2026-12-25T01:45:00-03:00
verdict: APROVADO
rounds: 2
findings:
  bloqueante: 0
  alto: 0
  medio: 1
  sugestao: 5
checks:
  tests: PASS
  lint: PASS
  semgrep: PASS
  trivy: PASS
  gitleaks: PASS
fechados:
  - achado: "A1 [ALTO] (rodada 1) — npm run test:e2e vermelho no head: o e2e esperava o painel removido webmaster-maintenance-panel e o título dizia '5 abas'"
    commit: 819890413e2c6310b560d4c8c3add64883a889fb
    teste: e2e/editorial-flow.spec.ts (:379 e :442 → webmaster-navigation-panel; título "(4 abas)") — npm run test:e2e 7/7 passed
  - achado: "A2 [ALTO] (rodada 1) — npm run lint:md vermelho no head: ADR-0019 linha 5 truncada e com 1 espaço à direita (MD009)"
    commit: 819890413e2c6310b560d4c8c3add64883a889fb
    teste: docs/adr/adr-0019-redesign-shell-sidebar-dashboard.md:5 completa ("…; implementada na issue #198 (PR #206).") sem espaço à direita — npm run lint:md 89 arquivos, 0 issues
  - achado: "A3 [MÉDIO] (rodada 1) — §8: auditoria axe das telas novas ausente (Home expandida/colapsada/drawer/IconActionButton, B1 contenteditable, B6 focus trap + Esc, e2e com sidebar 64px no editor)"
    commit: 3f77fb62b4fc92633f80af0252cfc125374486c4
    teste: apps/web/tests/a11y.test.tsx (4 casos novos) + a11y-keyboard.test.tsx (D1/B1, B6) + e2e/editorial-flow.spec.ts (Home 256↔64px/drawer; editor 64px/Preview OFF-ON/restauração)
  - achado: "A4 [MÉDIO] (rodada 1) — §8: caso B10 (merge_pr sem URL) sem teste de UI"
    commit: 3f77fb62b4fc92633f80af0252cfc125374486c4
    teste: apps/web/tests/dashboard-home.test.tsx (B10 — sem link "Ver PR", "Abrir revisão" permanece; link "Ver PR" com href/target/rel quando há URL)
  - achado: "A5 [MÉDIO] (rodada 1) — §5 de docs/padroes-componentes-e-decisoes.md descrevia o shell antigo; :29 apontava para o WebmasterMaintenancePanel removido"
    commit: bf1d176049b024b982268c9624a87f6f23476e3a
    teste: docs/padroes-componentes-e-decisoes.md §5 (shell em duas colunas + rodapé na sidebar) e :29 (SidebarMaintenanceToggle)
  - achado: "A6 [MÉDIO] processo (rodada 1) — PR #206 CONFLICTING/DIRTY, sem CI no head"
    commit: 7cf04d7b463c16201ae98b27425e342c69731519
    teste: merge de origin/main (96d3588) com conflito só no CHANGELOG.md; CI 6/7 no head 3f77fb6 (GATE 2 fail esperado até este parecer entrar na main)
  - achado: "A7 [MÉDIO] processo (rodada 1) — handoff sem roteiro de validação manual e sem Accuracy Score 0–100"
    commit: "handoff (corpo do PR #206 + issue #198, 25/12 04:06Z)"
    teste: corpo do PR #206 (roteiro manual de 8 passos + Accuracy Score 95/100) + comentários na issue #198 (04:06Z handoff, 04:07Z A3/A4 Accuracy 98, 04:10Z adendo do head 3f77fb6)
---

# Review — redesign-shell-dashboard (sidebar colapsável + Home dashboard A+C + refinamentos editoriais)

- **Spec:** `docs/specs/redesign-shell-dashboard.md` (§1–§10; critérios de aceite §8 R1–R13/B1–B10) · **UX:** `docs/ux/redesign-shell-dashboard.md` (11 telas, estados, microcopy, WCAG 2.2 AA) · **ADR:** `docs/adr/adr-0019-redesign-shell-sidebar-dashboard.md` (flip para **Aceito** em `96390d9`; linha 5 completa em `8198904`).
- **Issue:** `#198` (`Closes #198` no PR) · **PR:** `#206` (`main` ← `feat/issue-198-redesign-shell-dashboard`, head `3f77fb6`)
- **Range congelado:** `96d3588b23d2f1ab1dcb64fa46a0570d4d3df619..3f77fb62b4fc92633f80af0252cfc125374486c4` (**6 commits**: `f7361c7` feat · `96390d9` docs(adr) · `bf1d176` docs(padroes) · `7cf04d7` merge da main · `8198904` fix(review) · `3f77fb6` test(web); **58 arquivos**, +6300/−1979 vs `origin/main`; `git merge-base origin/main 3f77fb6` = `96d3588` = `origin/main` (release 0.14.0 / #205); delta desde a rodada 1 (`96390d9..3f77fb6`) = **4 commits, 9 arquivos, +583/−113** — só testes, docs e `CHANGELOG.md`, **zero arquivo de produção**).
- **Revisor:** @sec · **Rodada:** 2 · **Data:** 25/12/2026 (01:45 −03:00)
- **Veredito:** **APROVADO** para o range `96d3588..3f77fb6`. Abertos: **0 `[BLOQUEANTE]`**, **0 `[ALTO]`**, **1 `[MÉDIO]`** (A8 — pré-existente, fora do range, card `t_055d0192`), **5 `[SUGESTÃO]`** (A9–A13 — cards `t_9199fd50`, `t_e372832b`, `t_6cdb71fd`, `t_d76bd01a`, `t_b1c19189`). **Fechados nesta rodada:** A1, A2, A3, A4, A5, A6, A7 (rodada 1). **Atualização pós-parecer (25/12/2026):** A8/P4 **fechado** pelo PR #212 (head `e879bd6d`; parecer `docs/reviews/mdxpreview-contrast-a8-review.md`); A10/P6 **fechado** pelo PR #211 (head `e4eeb7c`; parecer `docs/reviews/a10-revision-events-index-review.md`).
- **Por que APROVADO:** regra v2 (`docs/reviews/README.md`): `bloqueante: 0`, `alto: 0` e `checks` sem `FAIL` — todos os checks determinísticos rodaram **PASS** no head `3f77fb6` (tabela §Checks, reproduzidos por mim), os dois `[ALTO]` da rodada 1 foram corrigidos e reproduzidos verdes (A1/A2), e os `[MÉDIO]/[SUGESTÃO]` abertos têm card (P4–P9). **Este parecer vale para `96d3588..3f77fb6`**; qualquer push que mude código invalida e exige nova rodada.
- **Estado do PR no veredito:** head `3f77fb62b4fc92633f80af0252cfc125374486c4`, OPEN, **`mergeable=MERGEABLE`**, **`mergeStateStatus=BLOCKED`** apenas pelo check `GATE 2 — parecer @sec` (`fail`: "Sem parecer APROVADO cobrindo este head"); `git merge-tree --write-tree origin/main 3f77fb6` → exit 0 (sem conflito); os 7 checks rodaram com `head_sha=3f77fb6`: **6 success** (Supply-chain/Lint/Typecheck/Unit&Build, E2E editorial, Autodoc, Semgrep, Gitleaks, Trivy) + GATE 2 failure. O GATE 2 fica verde quando **este parecer** entrar na `main` por PR docs-only (mesmo SHA, sem commit novo no #206).
- **Atualização (25/12/2026, pós-parecer):** A12/P8 (card `t_d76bd01a`) foi **fechado** no commit `074c6c479e51ce5f629053b0a4c0809dcb5de87b` (PR #214, range `aa54cbf..074c6c4`), parecer `docs/reviews/redesign-shell-dashboard-a12-review.md` — ver R7 e P8 abaixo. O restante deste parecer (veredito, contagem de abertos e checks) vale para o range `96d3588..3f77fb6`.

## Resumo executivo (rodada 2)

- **Escopo da rodada.** Delta `96390d9..3f77fb6` = 4 commits, 9 arquivos, +583/−113: `apps/web/tests/a11y.test.tsx` (+174/−1), `a11y-keyboard.test.tsx` (+80), `dashboard-home.test.tsx` (+44), `e2e/editorial-flow.spec.ts` (+139), `docs/padroes-componentes-e-decisoes.md` (bf1d176, +9/−8), `docs/adr/adr-0019…md` (1 linha), `CHANGELOG.md` (+4 vs main), `docs/README.md` e `docs/design-system/README.md` (merge da main, idênticos à `main`). **Nenhum arquivo em `apps/api`, `apps/web/src`, `scripts/`, `.github/`, `package.json`/lockfile** — `git diff --name-only 96390d9..3f77fb6` fora de `docs/`, `apps/web/tests/` e `e2e/` = só `CHANGELOG.md`.
- **CHANGELOG / merge da main (A6) conferidos por diff.** `git diff origin/main..3f77fb6 -- CHANGELOG.md` = **+4 linhas** (`### Adicionado` + a linha da #198 em `[Unreleased]`); `[0.14.0]` e `[0.13.0]` **byte-idênticos à main** (o diff vs main só tem esse hunk). `git diff 96390d9..7cf04d7` = só `CHANGELOG.md`, `docs/README.md`, `docs/design-system/README.md` (conteúdo da main) e `padroes` (bf1d176) — o merge **não alterou nenhum arquivo de código do PR**. `git merge-tree --write-tree origin/main 3f77fb6` → exit 0.
- **A1 fechado (`8198904`).** `e2e/editorial-flow.spec.ts:379` e `:442` passam a esperar `webmaster-navigation-panel`; título e comentário dizem "(4 abas)". `npm run test:e2e` → **7 passed (23,4 s)**, incluindo `a11y (axe-core): Área do Webmaster (4 abas)…`.
- **A2 fechado (`8198904`).** `docs/adr/adr-0019-redesign-shell-sidebar-dashboard.md:5` = `…; implementada na issue #198 (PR #206).` (sem espaço à direita); `npm run lint:md` → **89 arquivos · 0 issues**.
- **A3 fechado (`3f77fb6`).** Novos: 4 casos `auditA11y` em `a11y.test.tsx` (Home 256px expandida; Home colapsada via `Ctrl+B` 64px + nome acessível do trilho; drawer aberto com toggle lazy do webmaster; linha de rascunho com `IconActionButton`); 2 casos de teclado em `a11y-keyboard.test.tsx` (D1/B1 com `contenteditable`; B6 focus trap + `Esc` devolvendo foco ao `☰`); 2 testes e2e novos (Home pós-login 256↔64px + drawer em 390px, com asserção de que `target-size` **rodou**; editor com sidebar 64px sem gravar preferência, Preview ligado/desligado e restauração a 256px ao fechar) e, no fluxo (a–f), asserção de sidebar expandida/64px no editor. O único `exclude` axe do e2e é o nó do A8 (`.opacity-60 > span`, pré-existente, card `t_055d0192`), documentado no código — **corrigido depois no PR #212 (head `e879bd6d`): o `exclude` e o parâmetro foram removidos e o contraste é medido no Chromium (≥ 4,5:1)**.
- **A4 fechado (`3f77fb6`).** `dashboard-home.test.tsx` ganha: (i) caso **B10** com `merge_pr` sem URL (`prNumber/prUrl: null`) — sem `PR #`, sem link algum, "Abrir revisão" presente e funcional; (ii) no caso com URL, `Ver PR` com `href`, `target="_blank"` e `rel="noopener noreferrer"`.
- **A5 fechado (`bf1d176`).** §5 de `docs/padroes-componentes-e-decisoes.md` reescrito para o shell em duas colunas (`flex min-h-dvh` + `<aside id="cms-sidebar">` + coluna direita; rodapé no fim do `AppSidebar`) e `:29` troca `WebmasterMaintenancePanel` por `SidebarMaintenanceToggle` (arquivo removido citado só como histórico). Conferi as referências de linha citadas no doc contra o head: `App.tsx:1037,1045-1060,1091,1110-1112,1114-1120`, `AppSidebar.tsx:150,203-269,271-280,282-319,318`, `AppVersionFooter.tsx:104-105`, `shell-sticky-footer.test.tsx:120-167` (3 casos) — todas corretas.
- **A6/A7 fechados.** CI rodou nos 7 checks com `head_sha=3f77fb6` (6 success, GATE 2 fail esperado); corpo do PR #206 tem o **roteiro de validação manual** (8 passos URL → esperado) + **Accuracy Score 95/100**; issue #198 tem os handoffs de 04:06Z (A6/A7), 04:07Z (A3/A4, Accuracy 98/100) e o adendo 04:10Z do head `3f77fb6`.
- **Mutações reversas (meu controle negativo, worktree de review).** 5 mutações independentes em `src` (restauradas byte a byte; sha256 antes = depois; `git status` 0 linhas), cada uma derrubando o teste novo que o card diz cobrir: ver tabela §Checks (`Mutação reversa (minha)`).
- **A8–A13 permanecem abertos com card** (não foram tocados neste head; são de outros cards, hoje `scheduled` pelo Maestro): A8 `[MÉDIO]` pré-existente fora do range (`MdxPreview` contraste 2,47:1; `t_055d0192`) — **fechado depois pelo PR #212 (head `e879bd6d`; parecer `docs/reviews/mdxpreview-contrast-a8-review.md`)** — e A9–A13 `[SUGESTÃO]` (`t_9199fd50`, `t_e372832b`, `t_6cdb71fd`, `t_d76bd01a`, `t_b1c19189`). Nenhum bloqueia o `APROVADO` (regra v2).
- **Herdado da rodada 1 (ainda válido, sem mudança de runtime no delta):** contrato de `GET /api/dashboard/summary` conforme (auth, escopo por papel, sem query string, sem `actorEmail`/`audit_logs`), p95 2,3–2,5 ms com 1.000 revisões/3.000 eventos (alvo `< 80 ms`), bundle 453,35 kB bruto / 133,59 kB gzip (folga 6,65 kB; re-medido no head), LGPD 7 itens e STRIDE verificados. **Nenhum achado novo nesta rodada.**

## Decisão e critério

`APROVADO` exige zero `[BLOQUEANTE]`, zero `[ALTO]` e **checks sem `FAIL`** (`docs/reviews/README.md`) — atendido no head `3f77fb6`: `bloqueante: 0`, `alto: 0`, `tests/lint/semgrep/trivy/gitleaks = PASS` (comandos colados em §Checks), A1/A2 (os dois `[ALTO]` da rodada 1) em `fechados` com commit + teste, LGPD preenchida (com `N/A` explícito) e STRIDE simplificado preenchido (`risco_efetivo: baixo`).

**Rubrica de severidade usada neste parecer** (escrita para que rebaixamento não seja fadiga): `[ALTO]` = quebra de **gate determinístico obrigatório** no head ou de **critério de aceite** da spec §8, ou condição de segurança (alcance remoto sem auth / por usuário comum, exposição de dado pessoal, quebra de fronteira de confiança); `[MÉDIO]` = exige precondição (rodar a suíte, contexto específico) e não expõe dado pessoal; `[SUGESTÃO]` = sem impacto demonstrado de segurança/gate (higiene, concisão, perf futura). Nenhum achado é `[BLOQUEANTE]` (nenhum segredo, nenhuma exploração).

A8 segue `[MÉDIO]` **fora do range e pré-existente** (`MdxPreview.tsx` não está no diff; card `t_055d0192`), **fechado pelo PR #212 (head `e879bd6d`; parecer `docs/reviews/mdxpreview-contrast-a8-review.md`)**; A9–A13 seguem `[SUGESTÃO]` com card. Nada foi rebaixado por fatiga: os `[ALTO]` da rodada 1 saíram da contagem por **fechamento verificado** (reprodução verde no head).

## Checks determinísticos

Ambiente: Windows 11 · Node **v26.15.1** · npm **11.6.2** (CI usa Node 24 do `.node-version`) · vitest **4.1.12** · eslint **9.39.5** · tsc **5.9.3** · Playwright **1.66.0** · semgrep **1.190.0** · gitleaks **8.30.1** · trivy **0.77.0** (DB `2026-12-24T13:16:52Z`; Docker daemon desligado no host). Worktree de review `rev-198-r2` (scratch do perfil `sec`) em `3f77fb6` (detached; `git status --short` = **0 linhas**), `node_modules` = junction do worktree do card `t_505b83c3` (mesmo commit `3f77fb6`; `package.json`/lockfile iguais por serem o mesmo tree). Mutações feitas só no worktree de review e restauradas com `git checkout --` + `sha256sum` conferido.

### Rodada 2 — head `3f77fb6` (range `96d3588..3f77fb6`, delta `96390d9..3f77fb6`)

| Check | Comando · versão | Saída (exit · contagem) | SHA |
| :--- | :--- | :--- | :--- |
| Testes (unit) | `VITEST_MAX_WORKERS=4 npm test` · vitest 4.1.12 | exit 0 · **109 arquivos / 923 testes** (40,70 s) — +7 vs rodada 1 | `3f77fb6` |
| Cobertura | `VITEST_MAX_WORKERS=4 npm run test:coverage` · v8 | exit 0 · 109/923 · **stmts 80,85%** (8806/10891) · br 73,12% (6944/9496) · fn 75,98% (1883/2478) · lin 82,59% (8223/9956) | `3f77fb6` |
| E2E (Playwright + axe) | `npm run test:e2e` · Playwright 1.66.0 | exit 0 · **7 passed (23,4 s)**: (a–f) fluxo editorial · a11y login · a11y listagem · a11y Webmaster (4 abas) · ValidationSummary target-size · **no** a11y Home 256↔64px/drawer · **no** a11y editor 64px/Preview OFF-ON/restauração | `3f77fb6` |
| Lint | `npm run lint` · eslint 9.39.5 | exit 0 · **0 erros · 46 warnings** (baseline; `complexity`) | `3f77fb6` |
| Markdown | `npm run lint:md` · markdownlint-cli2 0.24.2 | exit 0 · **89 arquivos · 0 issues** | `3f77fb6` |
| Typecheck | `npm run typecheck` + `npm run typecheck:e2e` · tsc 5.9.3 | exit 0 (api, web, e2e) | `3f77fb6` |
| TSDoc dos exports | `npm run check:exports-doc` | exit 0 · **633/633 exports** · 92 arquivos | `3f77fb6` |
| Autodoc | `npm run docs:build` + `npm run docs:check` · TypeDoc | exit 0 · 0 erros · 4 warnings (= baseline); "Autodoc sem warning novo (4 no baseline, 4 no código)" | `3f77fb6` |
| Build / Bundle | `npm run build` + `npm run check:bundle` | exit 0 · **453,35 kB bruto / 133,59 kB gzip** (orçamento 460/140; **folga 6,65 kB**) · 4 iniciais · 25 lazy (807,99 kB) · CSS 73,11 kB | `3f77fb6` |
| `npm audit` | `npm audit --audit-level=high` | exit 0 · 2 moderate (`typedoc`→`minimatch`, pré-existente; sem dependência nova) | `3f77fb6` |
| Coerência do lock | `NODE_AUTH_TOKEN=*** npm ci --dry-run` | exit 0 (lock coerente com `package.json`) | `3f77fb6` |
| Semgrep | `semgrep scan --config p/default --config p/secrets --config p/owasp-top-ten --config p/typescript --json .` · 1.190.0 | exit 0 · 278 regras / 288 arquivos · **5 findings: 0 ERROR** — 2 WARNING (`deploy-cms.yml:49`; `check-gate2-review.mjs:73`) + 3 INFO (`alert.ts:104`) — todos fora do diff; 7 `PartialParsing` pré-existentes | `3f77fb6` |
| Trivy | `trivy fs --scanners vuln,secret,misconfig --severity CRITICAL,HIGH --exit-code 1` · 0.77.0 (DB 24/12 13:16Z) | exit 0 · **0 CRITICAL/HIGH** · Results 2: `package-lock.json` (vuln 0 · secret 0 · misconfig 0) + `Dockerfile` (misconfig 0) | `3f77fb6` |
| Gitleaks (range) | `gitleaks detect --config .gitleaks.toml --log-opts=96d3588..3f77fb6 --redact --no-banner --exit-code 1` · 8.30.1 | exit 0 · **5 commits** (o merge `7cf04d7` é pulado pelo gitleaks) · ~282 KB · **no leaks found**; merge auditado à parte (`git show 7cf04d7` → `gitleaks stdin`) → ~5,2 KB · no leaks found | `3f77fb6` |
| Mutação reversa (minha) | 5 mutações em `src` do worktree (ver tabela abaixo) | **5/5 RED** no teste esperado; arquivos restaurados byte a byte (sha256 antes = depois) | `3f77fb6` |
| CI no head | `gh api repos/estudemarxismo/cms/commits/3f77fb6…/check-runs`; `gh pr checks 206` | **6/7 success** com `head_sha=3f77fb6`: Supply-chain/Lint/Typecheck/Unit&Build · E2E editorial · Autodoc · Semgrep · Gitleaks · Trivy · **GATE 2 — parecer @sec: failure** ("Sem parecer APROVADO cobrindo este head" — esperado até este parecer na `main`) | `3f77fb6` |
| Estado do PR | `gh pr view 206 --json headRefOid,mergeable,mergeStateStatus`; `git merge-tree --write-tree origin/main 3f77fb6` | head `3f77fb62b4fc…`, OPEN, `mergeable=MERGEABLE`, `mergeStateStatus=BLOCKED` (só GATE 2); `merge-tree` exit 0 | `3f77fb6` |

**Mutações reversas (controle negativo — cada uma derruba o teste que fecha A3/A4):**

| Mutação (aplicada e revertida no worktree) | Arquivo | Teste | Resultado | Restauração |
| :--- | :--- | :--- | :--- | :--- |
| remover `&& item.prUrl` do link "Ver PR" | `DashboardHome.tsx:440` | `npx vitest run apps/web/tests/dashboard-home.test.tsx` | **1 failed** (B10: sem URL) / 6 passed | sha256 `5e9ecadb…` = original |
| remover `el.isContentEditable === true` | `App.tsx:120` | `npx vitest run apps/web/tests/a11y-keyboard.test.tsx` | **1 failed** (D1/B1) / 4 passed | sha256 `4083228d…` = original |
| não fechar o drawer no `Esc` | `App.tsx:412` | `npx vitest run apps/web/tests/a11y-keyboard.test.tsx` | **1 failed** (B6) / 4 passed | sha256 `4083228d…` = original |
| remover `'aria-label': label` | `IconActionButton.tsx:107` | `npx vitest run apps/web/tests/a11y.test.tsx` | **3 failed** (inclui o caso novo "linha de rascunho com botões-ícone IconActionButton") / 6 passed | sha256 `1c2bcab7…` = original |
| `editorSidebarOverride ?? true` → `?? false` | `App.tsx:981` | `npx playwright test -g "editor com sidebar auto-colapsada"` | **1 failed** (`data-collapsed` = "false", esperado "true") | sha256 `4083228d…` = original |

### Rodada 1 — head `96390d9` (histórico — `REPROVADO`)

Ambiente da rodada 1: Windows 11 · Node v26.15.1 · npm 11.6.2 · vitest 4.1.12 · eslint 9.39.5 · tsc 5.9.3 · Playwright 1.66.0 · semgrep 1.190.0 · gitleaks 8.30.1 · trivy 0.77.0 (DB 24/12 13:16Z). Worktree de review `t_7f64f034/repo` em `96390d9` (detached, `git status` = 0 linhas), `node_modules` = junction do worktree do dev `t_622f99a2/repo` (mesmo commit). Sonda de perf e sonda de axe em arquivos temporários (apagados).

| Check | Comando · versão | Saída (exit · contagem) | SHA |
| :--- | :--- | :--- | :--- |
| Testes (unit) | `VITEST_MAX_WORKERS=4 npm test` · vitest 4.1.12 | exit 0 · **109 arquivos / 916 testes** (40,81 s) | `96390d9` |
| **E2E (Playwright + axe)** | `npm run test:e2e` · Playwright 1.66.0 | **FAIL** · exit 1 · **1 failed / 3 passed / 1 did not run** (24,2 s) — `e2e/editorial-flow.spec.ts:379` `getByTestId('webmaster-maintenance-panel')` não encontrado (componente removido no PR); ValidationSummary não rodou (serial) | `96390d9` |
| Sonda axe (minha) | `npx playwright test e2e/zz-probe-198.spec.ts` (spec temporário, apagado ao fim) | Home expandida **0** · colapsada **0** · drawer aberto **0** · editor Preview ON **1 serious** (`color-contrast` `.opacity-60 > span` "Exibir Original" 2,47:1) · Preview OFF **0**; `target-size` em `passes` nos 5 | `96390d9` |
| Lint | `npm run lint` · eslint 9.39.5 | exit 0 · **0 erros · 46 warnings** (baseline D8 = 43; +3 `complexity`) | `96390d9` |
| **Markdown** | `npm run lint:md` · markdownlint-cli2 0.24.2 | **FAIL** · exit 1 · **89 arquivos · 1 issue**: `docs/adr/adr-0019-redesign-shell-sidebar-dashboard.md:5:104 error MD009/no-trailing-spaces` | `96390d9` |
| Typecheck | `npm run typecheck` + `npm run typecheck:e2e` · tsc 5.9.3 | exit 0 (api, web, e2e) | `96390d9` |
| TSDoc dos exports | `npm run check:exports-doc` | exit 0 · **633/633 exports** · 92 arquivos | `96390d9` |
| Autodoc | `npm run docs:build` + `npm run docs:check` · TypeDoc | exit 0 · 0 erros · 4 warnings (= baseline) | `96390d9` |
| Build / Bundle | `npm run build` + `npm run check:bundle` | exit 0 · **453,35 kB bruto / 133,59 kB gzip** (orçamento 460/140; folga 6,65 kB) · 4 iniciais · 25 lazy (807,99 kB) · CSS 73,11 kB | `96390d9` |
| `npm audit` | `npm audit --audit-level=high` | exit 0 · 2 moderate (`typedoc`→`minimatch`, pré-existente) | `96390d9` |
| Coerência do lock | `NODE_AUTH_TOKEN=*** npm ci --dry-run` | exit 0 | `96390d9` |
| Semgrep | `semgrep scan --config p/default --config p/secrets --config p/owasp-top-ten --config p/typescript --json .` · 1.190.0 | exit 0 · 278 regras / 288 arquivos · **5 findings: 0 ERROR** — 2 WARNING + 3 INFO, todos fora do diff; 7 `PartialParsing` pré-existentes | `96390d9` |
| Trivy | `trivy fs --scanners vuln,secret,misconfig --severity CRITICAL,HIGH --exit-code 1` · 0.77.0 (DB 24/12 13:16Z) | exit 0 · **0 CRITICAL/HIGH** · Results 2 · vulns 0 · secrets 0 · misconfig 0 | `96390d9` |
| Gitleaks (range) | `gitleaks detect --config .gitleaks.toml --log-opts=0e3f8cc..96390d9 --redact --no-banner --exit-code 1` · 8.30.1 | exit 0 · **2 commits** · ~256 KB · **no leaks found** | `96390d9` |
| Perf (sonda) | tsx sobre `createApp` real + SQLite em memória (1.000 revisões · 1.000 itens [500 pub] · 3.000 eventos) ×50/papel | **p95 2,3 ms** (webmaster) · 2,5 ms (revisor) · 1,6 ms (escritor) — alvo `< 80 ms` ✓ · `EXPLAIN QUERY PLAN`: `recentActivity` = `SCAN re` + `USE TEMP B-TREE FOR ORDER BY` (A10) | `96390d9` |
| CI no head | `gh pr view 206 --json statusCheckRollup,mergeable`; `gh run list --commit f7361c7` / `96390d9` | **AUSENTE** — PR `CONFLICTING`/`DIRTY` (conflito em `CHANGELOG.md`), 0 checks, `[]` runs nos dois commits (A6) | — |
| Estado do PR | `gh pr view 206 --json headRefOid,state,reviews` | `96390d92e796…`, OPEN, `mergeable=CONFLICTING`, `mergeStateStatus=DIRTY`, 0 reviews | `96390d9` |

## Rodadas

### Rodada 1 — 2026-12-25 — `REPROVADO` · 0 `[BLOQUEANTE]` · 2 `[ALTO]` · 6 `[MÉDIO]` · 5 `[SUGESTÃO]`

| # | Severidade | Local (`Arquivo:linha`) | Achado | Evidência |
| :--- | :--- | :--- | :--- | :--- |
| A1 | `[ALTO]` | `e2e/editorial-flow.spec.ts:379` (título `:367`) | **`npm run test:e2e` vermelho no head**: o teste `a11y (axe-core): Área do Webmaster (5 abas) …` ainda esperava `getByTestId('webmaster-maintenance-panel')` — o PR **removeu** `WebmasterMaintenancePanel.tsx` (R11/D2) e atualizou o comentário e a lista de abas, mas não a asserção nem o título "(5 abas)". O handoff dizia E2E atualizado/verde; CI nunca rodou (A6) e a execução local **falhava**. | `npm run test:e2e` → **1 failed / 3 passed / 1 did not run** (24,2 s); `Locator: getByTestId('webmaster-maintenance-panel') … element(s) not found` em `e2e/editorial-flow.spec.ts:379:65`. |
| A2 | `[ALTO]` | `docs/adr/adr-0019-redesign-shell-sidebar-dashboard.md:5` | **`npm run lint:md` vermelho no head**: a linha de Aprovação terminava truncada em `…; implementada na issue ` e com **1 espaço à direita** → MD009. O defeito existia desde `f7361c7` e persistia em `96390d9`. O handoff afirmava `lint:md` verde — **falso nos dois commits**. | `npm run lint:md` → `Summary: 1 issue in 1 file` · `…adr-0019…md:5:104 error MD009/no-trailing-spaces` · exit 1. |
| A3 | `[MÉDIO]` | `apps/web/tests/a11y.test.tsx` · `a11y-keyboard.test.tsx` · `e2e/editorial-flow.spec.ts` | **Critério de aceite §8 (bullet 9) não atendido — auditoria axe das telas novas ausente.** Os casos existentes cobriam só preview MDX, estúdio, lista de rascunhos, drawer de histórico e controle negativo; no e2e nenhum teste axe na Home e o §8 bullet 10 (sidebar 64px no editor) não era assertado. UX §5 R3 atribui ao `@dev` "adiciona `auditA11y` nos testes das telas novas (spec §8) e amplia o e2e; `@sec` confere no GATE 2". **Comportamento medido: 0 violações** — a lacuna era de **proteção automatizada**. | `grep -rn auditA11y apps/web/tests` (5 usos, nenhum em Home/sidebar/drawer); sonda axe: Home expandida 0, colapsada 0, drawer 0, editor Preview OFF 0. Card `t_505b83c3`. |
| A4 | `[MÉDIO]` | `apps/web/tests/dashboard-home.test.tsx` | **Critério de aceite §8 (bullet 4) não atendido — caso B10 sem teste de UI.** Nenhum teste renderizava `merge_pr` com `prUrl: null` e assertava que "Ver PR" **não** aparece e "Abrir revisão" permanece. O backend cobre B10 (`dashboard.test.ts:568-572`); o código da UI estava correto (`DashboardHome.tsx:440-458`). | `grep -rn "Aguardando merge no site" apps/web/tests e2e` → 0; `dashboard-home.test.tsx:29` só tinha `merge_pr` **com** `prUrl`. Card `t_505b83c3`. |
| A5 | `[MÉDIO]` | `docs/padroes-componentes-e-decisoes.md:105-112` (+ `:29`) | **Decisão R1 (GATE 1) parcialmente não cumprida / docs fora do mesmo diff.** §5 continuava descrevendo o shell antigo (`flex min-h-dvh flex-col`, rodapé "último filho do shell"); `:29` e mais 5 docs ainda apontavam para o `WebmasterMaintenancePanel.tsx` deletado (esses para o `@documentador` no GATE 2; `padroes:29` é o mesmo arquivo do §5). | Leitura de `docs/padroes-componentes-e-decisoes.md:105-112`; `git diff --name-only 0e3f8cc..96390d9 -- docs` = só o ADR; `grep -rn WebmasterMaintenancePanel docs` (20+ linhas). Card `t_0c971e2a`. |
| A6 | `[MÉDIO]` processo | PR `#206` · `f7361c7`,`96390d9` | **PR conflitante ⇒ nenhum CI rodou no head.** `mergeable=CONFLICTING`, `mergeStateStatus=DIRTY`, 0 checks; `gh run list --commit` = `[]` nos dois commits; `git merge-tree --write-tree origin/main 96390d9` → conflito em `CHANGELOG.md`. Sem CI, os 7 checks obrigatórios estavam sem rodar. | `gh pr view 206 --json mergeable,mergeStateStatus,statusCheckRollup`; `git merge-tree`. Card `t_bdb1d873`. |
| A7 | `[MÉDIO]` processo | issue `#198` comentário de 25/12 03:30Z · corpo do PR `#206` | **Handoff sem roteiro de validação manual e sem Accuracy Score 0–100** (regra do PO, 22/12/2026). O comentário e o PR tinham só "Verificação (terminal)"; sem passos de UI nem nota de acurácia; as linhas de lint:md/e2e estavam erradas (A1/A2) e a de bundle superestimava o bruto em 5,76 kB. | `gh issue view 198 --json comments`; corpo do PR (`gh pr view 206 --json body`). Card `t_bdb1d873`. |
| A8 | `[MÉDIO]` fora do range (pré-existente) | `apps/web/src/components/MdxPreview.tsx:597-601`,`:619` | **Contraste do rótulo "Exibir Original" desabilitado = 2,47:1** (WCAG 1.4.3 AA exige 4,5:1). `text-[var(--ink-muted)] opacity-60` sobre `#fafafa`; axe acusa `color-contrast` serious em `.opacity-60 > span`. `MdxPreview.tsx` **não está no diff** e o problema é anterior ao PR; `a11y.test.tsx` não pega (jsdom desliga `color-contrast`, `helpers/a11y.ts:34-36`) e o e2e não auditava o editor. | Sonda axe em Chromium real (estado `editor-preview-on`): `color-contrast` serious em `.opacity-60 > span` ("Exibir Original", 2,47:1); `Preview OFF` → 0. Card `t_055d0192`. |
| A9 | `[SUGESTÃO]` | `apps/web/public/fonts/fraunces-latin-normal-400-700.woff2` · `fraunces-latin-ext-normal-400-700.woff2` | **Assets mortos ainda servidos**: o PR removeu `Fraunces` de `fonts.css`/`index.css` (U4, `--font-display: "Archivo"`) mas os dois WOFF2 continuam em `public/fonts` e são copiados para `dist/fonts`. O `archivo-latin-normal-400-900.woff2` novo confere (sha256 `e3a28ead…` = site). | `git diff --name-only … -- apps/web/public/fonts` (só o Archivo); `ls apps/web/public/fonts`. Remoção pede OK do PO. Card `t_9199fd50`. |
| A10 | `[SUGESTÃO]` | `apps/api/src/routes/dashboard.ts:381-406` · `apps/api/src/db/migrations/0001_normalized_schema.ts:693` | **`recentActivity` (revisor/webmaster) = `SCAN re` + `USE TEMP B-TREE FOR ORDER BY`**: não há índice em `revision_events(created_at)`. Alvo cumprido com folga (p95 2,3–2,5 ms em 3.000 eventos), mas o custo cresce linear no nº de eventos. | Sonda de perf + `EXPLAIN QUERY PLAN`. Card `t_e372832b`. |
| A11 | `[SUGESTÃO]` | `package-lock.json` (26 linhas removidas) | **Churn de lockfile sem mudança de dependência**: além das 4 linhas de versão (0.15.0), o diff **remove** `node_modules/@tailwindcss/oxide-wasm32-wasi/node_modules/@emnapi/core` e `…/@emnapi/runtime` (1.11.3), embora o pai continue declarando-os. Nulo em x64 (`npm ci --dry-run` exit 0, Trivy `lang-pkgs` = 1); pode faltar dependência em alvo wasm. | `git diff 0e3f8cc..96390d9 -- package-lock.json`; `node -e` sobre o lock. Card `t_6cdb71fd` (`@infra`). |
| A12 | `[SUGESTÃO]` | `apps/web/src/components/shell/SidebarMaintenanceToggle.tsx:170-193` (`load` `:129-149`) | **Toast de sucesso mesmo quando a releitura do GET pós-POST falha**: `load(true)` engole o erro (`setErrorInfo` + `setPhase('error')`) e retorna; `handleConfirmToggle` segue e dispara o toast de sucesso — o operador vê "Modo manutenção ATIVADO" e "Indisponível" ao mesmo tempo. Padrão herdado do `WebmasterMaintenancePanel`. | Código citado; `webmaster-maintenance.test.tsx:141-178` cobre só o caminho feliz. Card `t_d76bd01a`. |
| A13 | `[SUGESTÃO]` | `App.tsx:161-165` · `AppSidebar.tsx:80-88` · `LoginScreen.tsx:8-12` | **Mapa de rótulo de papel triplicado** (`{escritor:'Escritor', revisor:'Editor', webmaster:'Webmaster'}`): no `App`, na `AppSidebar` e no `LoginScreen` (extraído do `App` neste PR — criou a 3ª cópia em vez de exportar uma). Concisão: fonte única em `lib/`. | `grep -n "revisor: 'Editor'"` nos três arquivos. Card `t_b1c19189`. |

#### Antes → depois (fechamento dos achados da rodada 1 — verificado no head `3f77fb6`)

| # | Severidade | Antes (`96390d9`) | Depois (`3f77fb6`, verificado) | Evidência (reproduzida por mim) |
| :--- | :--- | :--- | :--- | :--- |
| A1 | `[ALTO]` | `e2e/editorial-flow.spec.ts:379` e `:442` esperavam `webmaster-maintenance-panel`; título "5 abas"; e2e FAIL | `:379` e `:442` → `getByTestId('webmaster-navigation-panel')`; título e comentário "(4 abas)" (commit `8198904`) | `npm run test:e2e` → **7 passed (23,4 s)**; o teste "Área do Webmaster (4 abas)" passa |
| A2 | `[ALTO]` | `adr-0019…md:5` truncada com 1 espaço à direita; lint:md FAIL (1 issue) | `…; implementada na issue #198 (PR #206).` sem espaço (commit `8198904`) | `npm run lint:md` → **exit 0 · 89 arquivos · 0 issues**; `sed -n 5p` sem trailing space |
| A3 | `[MÉDIO]` | Sem axe na Home/sidebar/drawer/IconActionButton; sem B1 contenteditable nem B6 no jsdom; sem sidebar 64px no e2e | 4 casos de axe jsdom + 2 de teclado (B1/B6) + 2 testes e2e de axe (Home 256↔64px/drawer; editor 64px/Preview OFF-ON/restauração) + asserções do fluxo (commit `3f77fb6`) | `npm test` 923 (109 arquivos); e2e 7/7; **5 mutações reversas minhas** (tabela §Checks) provam os testes novos |
| A4 | `[MÉDIO]` | B10 sem teste de UI | `dashboard-home.test.tsx`: caso B10 (sem URL → sem link, "Abrir revisão" permanece) + link "Ver PR" com href/target/rel quando há URL (commit `3f77fb6`) | `npx vitest run apps/web/tests/dashboard-home.test.tsx` 7 testes; mutação `&& item.prUrl` derruba o B10 |
| A5 | `[MÉDIO]` | §5 descrevia o shell antigo; `:29` apontava para o arquivo removido | §5 reescrito (duas colunas + rodapé na sidebar) e `:29` = `SidebarMaintenanceToggle` (commit `bf1d176`) | `git show bf1d176 --stat` (1 arquivo, +9/−8); refs de linha conferidas contra `App.tsx`, `AppSidebar.tsx`, `AppVersionFooter.tsx`, `shell-sticky-footer.test.tsx`; `lint:md` 0 issues |
| A6 | `[MÉDIO]` processo | PR CONFLICTING/DIRTY; 0 checks; `[]` runs | merge de `origin/main` (`96d3588`) em `7cf04d7` (conflito só no `CHANGELOG.md`; +4 linhas vs main; 0.14.0/0.13.0 preservados); CI 6/7 no head (`GATE 2` fail esperado) | `git diff origin/main..3f77fb6 -- CHANGELOG.md` = +4 linhas; `git diff 96390d9..7cf04d7` = só docs/CHANGELOG; `merge-tree` exit 0; check-runs com `head_sha=3f77fb6` |
| A7 | `[MÉDIO]` processo | Handoff só com "Verificação (terminal)"; sem roteiro/Accuracy Score; números de e2e/lint errados | Corpo do PR #206: roteiro manual de 8 passos + Accuracy Score 95/100; issue #198: handoffs 04:06Z/04:07Z (Accuracy 98/100 em A3/A4) + adendo 04:10Z do head `3f77fb6` | `gh pr view 206 --json body`; `gh issue view 198 --json comments` |

**Achados novos na rodada 2:** nenhum. **Abertos (herdados, com card):** A8 `[MÉDIO]` (fora do range — **fechado no PR #212**, head `e879bd6d`, parecer `docs/reviews/mdxpreview-contrast-a8-review.md`) e A9–A13 `[SUGESTÃO]` — sem alteração no delta.

## Conformidade com a spec (§8 R1–R13 / §4 B1–B10)

Legenda: ✅ conforme com evidência · ⚠️ conforme com ressalva (achado apontado). Coluna "R2" indica o que mudou entre as rodadas.

| Item | Verificado no head | Evidência (`arquivo:linha` / teste) | Situação | R2 |
| :--- | :--- | :--- | :-: | :--- |
| R1 | Home é a seção inicial pós-login; antes da sessão nenhum componente do shell monta | `App.tsx:194` (`useState<ActiveSection>('home')`); `app.test.tsx:63` e `:95`; e2e `:532` (login sem `app-sidebar`/`app-topbar`) | ✅ | = |
| R2 | 256↔64, `Ctrl+B` fora de campo editável, `Ctrl+\` global, persistência `cms.sidebar.collapsed` | `App.tsx:116-121,268-278,418-435`; `sidebar.test.tsx:63,:85`; `shell-preferences.ts:35-66`; `a11y-keyboard.test.tsx` D1/B1 (`contenteditable` não colapsa; `Ctrl+\` é global); e2e `:532` (256↔64 medidos) | ✅ | A3 fechado |
| R3 | Auto-colapso no editor sem sobrescrever a preferência; restaura ao fechar | `App.tsx:981`, `:299-300`; `sidebar.test.tsx:102-118`; e2e fluxo `:188` e teste `:576` (64px, localStorage `null`, restaura 256px ao fechar) | ✅ | + e2e |
| R4 | Navegação pela sidebar/topbar/atalhos com alterações não salvas → `navigateWithEditorGuard` | `App.tsx:509-516,726-751,1008-1011`; `forms-ux.test.tsx:617-639` | ✅ | = |
| R5 | Escopo por papel no servidor; `publishedCatalogCount` global; `recentDrafts` do próprio | `dashboard.ts:155-165,305-330,349-378,399-403`; `dashboard.test.ts:432-580,:605-634` | ✅ | = |
| R6 | `recentActivity` só `revision_events`; `actorName` = `users.name` c/ fallback; sem e-mail/`audit_logs` | `dashboard.ts:380-414,181-184`; `dashboard.test.ts:666-702` | ✅ | = |
| R7 | Toggle só com `canManageWebmaster`; GET real; `InlineConfirm`; POST `{enabled, confirm:true}`; releitura | `SidebarMaintenanceToggle.tsx:106-193`; `App.tsx:1026-1031`; `webmaster-maintenance.test.tsx:96-276` | ⚠️ A12 (fechado no PR #214, `074c6c4`) | = |
| R8 | Preview liga/desliga preservando o texto; rodapé palavras/caracteres/tempo | `TextAnalysisEditor.tsx:346-348,:1425-1441,:1858-1865`; `editorial-text.ts:58-77`; `editor-and-preview.test.tsx`; e2e `:576` (Preview ON→OFF preserva) | ✅ | + e2e |
| R9 | Ações de linha em `IconActionButton` com `aria-label` = tooltip; nenhuma ação removida | `IconActionButton.tsx:72-143`; `App.tsx:1687-1846`; `SiteCatalogView.tsx:601-658`; `app.test.tsx:245-290`; `a11y.test.tsx` linha com `IconActionButton` | ✅ | + axe |
| R10 | `Blocos` / `Lista` preserva filtros e pref `cms.files.viewMode` | `FilesView.tsx:136-165,429-438`; `forms-ux.test.tsx:653-660` | ✅ | = |
| R11 | 4 abas, `header` padrão; `?wm=maintenance` → header + foco no toggle | `WebmasterTabs.tsx:56-76,138-157,188-323`; `webmaster-tabs.test.tsx:187,:303-325`; `webmaster-tab-parse.test.ts:29-71`; `useWebmasterDeepLink.ts:76-84`; e2e `:417` ("4 abas") | ✅ | A1 fechado |
| R12 | `Archivo` self-hosted, zero chamada externa | `fonts.css:3-13`; `index.css:5`; woff2 sha256 `e3a28ead…` = arquivo do site | ✅ | = |
| R13 | Router só atrás do `authMiddleware`; handler não lê query | `app.ts:280-281,308`; `dashboard.ts:283`; `dashboard.test.ts:391-428` | ✅ | = |
| B1 | `Ctrl+B` no TipTap aplica negrito e não colapsa | `App.tsx:116-121` (`isContentEditable`), `:424-427`; `a11y-keyboard.test.tsx` D1/B1 (alvo `contenteditable` com `isContentEditable` espelhado) | ✅ | A3 fechado |
| B2 | Estado zero: KPIs 0, "Tudo em dia por aqui", CTA `+ Novo Conteúdo` | `DashboardHome.tsx:419-422,514-522,591-594`; `dashboard-home.test.tsx:129-142`; API `dashboard.test.ts:582-603` | ✅ | = |
| B3 | 500/rede → banner `role="alert"` + `Tentar de novo`; shell segue operacional | `DashboardHome.tsx:329-345,349-358`; `App.tsx:373-396`; `dashboard-home.test.tsx:114-127` | ✅ | = |
| B4 | 503/502 no GET → `Indisponível` + switch disabled + retry | `SidebarMaintenanceToggle.tsx:129-149,219-272`; `webmaster-maintenance.test.tsx:179,194-225,227-258` | ✅ | = |
| B5 | Editor + navegar com dirty → `InlineConfirm`; cancelar fica em 64px; descartar restaura | `App.tsx:509-516`; `forms-ux.test.tsx:617-639`; `sidebar.test.tsx:102-118` | ✅ | = |
| B6 | Drawer + `Esc`: fecha só o drawer e devolve foco ao `☰` | `App.tsx:403-416,1062-1089`; `sidebar.test.tsx:130-171`; `sidebar-maintenance.test.tsx:44-78`; `a11y-keyboard.test.tsx` B6 (focus trap + `Esc` → foco no `☰`); e2e `:532` (390px, drawer, Esc, foco) | ✅ | A3 fechado |
| B7 | `?wm=maintenance` legado: abre header, anuncia e foca o toggle | `webmaster-tabs.test.tsx:303-325`; `App.tsx:259-265,366-369,1110-1112` | ✅ | = |
| B8 | Query string arbitrária não altera o recorte | `dashboard.test.ts:416-428` | ✅ | = |
| B9 | `users.name` vazio → `"Equipe editorial"`, nunca e-mail | `dashboard.ts:181-184`; `dashboard.test.ts:666-702` | ✅ | = |
| B10 | `pr_open` sem PR → `prNumber/prUrl = null`; UI esconde "Ver PR" | API `dashboard.test.ts:568-572`; UI `DashboardHome.tsx:440-458`; `dashboard-home.test.tsx` caso B10 (sem link; "Abrir revisão" permanece) + link com URL (href/target/rel) | ✅ | A4 fechado |

**Cobertura do §8 (bullets 9 e 10):** bullet 9 (axe nas telas novas) e bullet 10 (editor 64px; login sem shell) — **atendidos** pelos commits `3f77fb6` e `8198904`; 12 de 13 regras R e 10 de 10 bordas B conformes; R7 segue ⚠️ apenas por A12 (`[SUGESTÃO]`, card `t_d76bd01a`) — **fechado depois no PR #214 (commit `074c6c4`, parecer `docs/reviews/redesign-shell-dashboard-a12-review.md`)**.

## Fechados

| Achado | Commit | Teste / evidência que prova o fechamento |
| :--- | :--- | :--- |
| A1 `[ALTO]` — e2e esperava `webmaster-maintenance-panel` (removido) e título "5 abas" | `819890413e2c6310b560d4c8c3add64883a889fb` | `e2e/editorial-flow.spec.ts:379,:442` → `webmaster-navigation-panel`; título "(4 abas)"; `npm run test:e2e` 7/7 |
| A2 `[ALTO]` — ADR-0019 linha 5 truncada e com MD009 | `819890413e2c6310b560d4c8c3add64883a889fb` | `docs/adr/adr-0019-redesign-shell-sidebar-dashboard.md:5` completa; `npm run lint:md` 89 arquivos · 0 issues |
| A3 `[MÉDIO]` — §8: auditoria axe das telas novas ausente | `3f77fb62b4fc92633f80af0252cfc125374486c4` | `a11y.test.tsx` (4 casos) + `a11y-keyboard.test.tsx` (D1/B1, B6) + `e2e/editorial-flow.spec.ts` (Home 256↔64px/drawer; editor 64px/Preview/restauração) — provados por mutação reversa |
| A4 `[MÉDIO]` — §8: caso B10 sem teste de UI | `3f77fb62b4fc92633f80af0252cfc125374486c4` | `dashboard-home.test.tsx` caso B10 + link "Ver PR" com URL |
| A5 `[MÉDIO]` — §5 de `padroes-componentes-e-decisoes.md` desatualizado; `:29` no painel removido | `bf1d176049b024b982268c9624a87f6f23476e3a` | `docs/padroes-componentes-e-decisoes.md` §5 (duas colunas + rodapé na sidebar) e `:29` (`SidebarMaintenanceToggle`) |
| A6 `[MÉDIO]` processo — PR CONFLICTING/DIRTY, sem CI | `7cf04d7b463c16201ae98b27425e342c69731519` | merge de `origin/main` (`96d3588`), conflito só no `CHANGELOG.md` (+4 linhas vs main; 0.14.0/0.13.0 preservados); CI 6/7 no head `3f77fb6`; `merge-tree` exit 0 |
| A7 `[MÉDIO]` processo — handoff sem roteiro e sem Accuracy Score | handoff (PR #206 + issue #198, 04:06Z) | corpo do PR #206: roteiro manual de 8 passos + Accuracy Score 95/100; issue #198: 04:06Z, 04:07Z (Accuracy 98/100), 04:10Z (adendo head `3f77fb6`) |

## Pendências

Fechadas nesta rodada: P1 (`t_505b83c3` — A3, A4), P2 (`t_0c971e2a` — A5), P3 (`t_bdb1d873` — A6, A7). **Atualização pós-parecer (25/12/2026):** P4 (A8) **fechado** pelo PR #212 (head `e879bd6d`; parecer `docs/reviews/mdxpreview-contrast-a8-review.md`); P5 (A9) **fechado** pelo PR #209 (head `49ccd7e`; parecer `docs/reviews/a9-fraunces-woff2-review.md`); P6 (A10) **fechado** pelo PR #211 (head `e4eeb7c`; parecer `docs/reviews/a10-revision-events-index-review.md`); P7 (A11) **fechado** pelo PR #213 (head `5fc61a6`; parecer `docs/reviews/lockfile-emnapi-review.md`); P8 (A12) **fechado** pelo PR #214 (commit `074c6c4`; parecer `docs/reviews/redesign-shell-dashboard-a12-review.md`); P9 (A13) **fechado** pelo PR #215 (head `7177df8`; parecer `docs/reviews/a13-role-labels-review.md`). **P1–P9 fechadas** — a tabela abaixo fica como registro histórico.

| # | Severidade | Descrição | Card | Dono |
| :--- | :--- | :--- | :--- | :--- |
| P4 | `[MÉDIO]` | Contraste 2,47:1 do rótulo "Exibir Original" desabilitado no `MdxPreview` (pré-existente, fora do range) (A8) — **fechado** pelo PR #212 (head `e879bd6d`; parecer `docs/reviews/mdxpreview-contrast-a8-review.md`) | `t_055d0192` | `@dev` |
| P5 | `[SUGESTÃO]` | Remover os 2 woff2 do Fraunces mortos em `apps/web/public/fonts` (A9) — **fechado** pelo PR #209 (head `49ccd7e`; parecer `docs/reviews/a9-fraunces-woff2-review.md`) | `t_9199fd50` | `@dev` |
| P6 | `[SUGESTÃO]` | **Fechada (PR #211, commit `e4eeb7c`)** — Índice `revision_events(created_at DESC)` para o `recentActivity` (hoje `SCAN` + TEMP B-TREE) (A10) · parecer `docs/reviews/a10-revision-events-index-review.md` | `t_e372832b` | `@dev` |
| P7 | `[SUGESTÃO]` | Churn de lockfile: `@emnapi/{core,runtime}` removidos do lock do `oxide-wasm32-wasi` (A11) — **fechado** pelo PR #213 (head `5fc61a6`; parecer `docs/reviews/lockfile-emnapi-review.md`) | `t_6cdb71fd` | `@infra` |
| P8 | `[SUGESTÃO]` | **Fechada (PR #214, commit `074c6c4`)** — Toast de sucesso do toggle de manutenção quando a releitura do GET pós-POST falha (A12) · parecer `docs/reviews/redesign-shell-dashboard-a12-review.md` | `t_d76bd01a` | `@dev` |
| P9 | `[SUGESTÃO]` | Mapa de rótulo de papel triplicado (`App`/`AppSidebar`/`LoginScreen`) (A13) — **fechado** pelo PR #215 (head `7177df8`; parecer `docs/reviews/a13-role-labels-review.md`) | `t_b1c19189` | `@dev` |

## LGPD

| # | Item | Resultado | Evidência / motivo do N/A |
| :--- | :--- | :--- | :--- |
| 1 | Base legal e finalidade | `N/A — sem tratamento novo`: o endpoint só agrega contagens e títulos já exibidos (drafts/revisão), sob a mesma finalidade editorial e a mesma sessão autenticada; o delta da rodada 2 não tem arquivo de runtime | `dashboard.ts:283-441` (nenhum campo novo); `git diff --name-only 96390d9..3f77fb6` sem `apps/*/src` |
| 2 | Minimização | `OK` — DTO com `id/title/targetType/status/updatedAt`, `subtitle` só com `users.name`, `actorName` = `users.name`; `bodyMdx` fora (`dashboard.test.ts:469`); nenhum `audit_logs`/`metadata_json` | `dashboard.ts:46-136,408-414`; `dashboard.test.ts:680-688` |
| 3 | PII em logs/URLs | `OK` — nenhuma PII em URL (endpoint sem parâmetros); log de falha só grava `error.message` (`dashboard.ts:443-445`, sem e-mail/query); o logger de request do app mascara e-mail (`w***@…`, visto na suíte); `actorName` nunca cai em e-mail (fallback `Equipe editorial`, B9) | `dashboard.ts:181-184,443-445`; `dashboard.test.ts:666-702` |
| 4 | Dado de menor | `N/A` | sem dado de menor no ecossistema |
| 5 | Retenção e descarte | `N/A` | nenhum armazenamento novo; nada é persistido pelo endpoint |
| 6 | Direitos do titular | `N/A` | sem cadastro/dado novo; os campos já são exibidos nas telas atuais |
| 7 | Fixtures e ambientes não-produção | `OK` | `dashboard.test.ts`: e-mails `@estudemarxismo.test` + `:memory:`; e2e usa `e2e/.artifacts/cms-e2e.db` e usuários `qa.*@estudemarxismo.test` (`e2e/paths.ts:37-64`); fixtures novas (`a11y.test.tsx`, `a11y-keyboard.test.tsx`, `dashboard-home.test.tsx`, e2e) usam `wm@estudemarxismo.test`/`@estudemarxismo.test` sintéticos — nenhum dado real |

## STRIDE (simplificado — `risco_efetivo: baixo`, triagem 5×false; verificado item a item)

| Categoria | Ameaça | Mitigação verificada | Evidência (`path:line`) / teste | Situação |
| :--- | :--- | :--- | :--- | :--- |
| **S** — Falsificação | Chamar `GET /api/dashboard/summary` sem sessão / forjar identidade | Router atrás de `authMiddleware` (`app.use('/api/dashboard', …)` + `'/api/dashboard/*'`), JWT Access conferido no middleware existente; sem verificador ⇒ 503 fail closed | `app.ts:280-281,308`; `dashboard.test.ts:392` (401 `MISSING_ACCESS_TOKEN`), `:403` (403 `USER_INACTIVE`) | OK |
| **T** — Adulteração | `?view=`/`?authorId=` para ler escopo alheio; forjar toggle | Handler não lê query; papel/id só de `c.get('user')`; `POST /maintenance/toggle` exige `requireRole('webmaster')` + `confirm: true` no servidor | `dashboard.ts:283`; `dashboard.test.ts:416-428`; `api.ts:859-863`; `webmaster.ts:46,141` (existente, inalterado) | OK |
| **R** — Repúdio | Webmaster negar o toggle; apagar rastro | Toggle continua chamando o endpoint existente (auditoria na mesma transação); `recentActivity` é leitura da trilha append-only `revision_events` | `webmaster.ts:161` (inalterado); `dashboard.ts:380-406` | OK |
| **I** — Vazamento | `actorEmail`/`audit_logs`/nome vazio caindo em e-mail | DTO sem e-mail; `audit_logs` nunca lido; fallback fixo; teste serializa a resposta e nega `@`/`actorEmail`/marcador | `dashboard.ts:5-12,181-184,408-414`; `dashboard.test.ts:680-688` | OK |
| **D** — Negação de serviço | Agregações pesadas na Home; `DashboardHome` inflando o chunk | p95 2,3–2,5 ms (1.000 revisões/3.000 eventos, medido); `DashboardHome` e `SidebarMaintenanceToggle` em `lazy`; bundle 453,35 kB/133,59 kB gzip (folga 6,65 kB, re-medido no head) | sonda de perf (tabela de checks); `App.tsx:89-96`; `check:bundle` | OK (índice — A10) |
| **E** — Elevação de privilégio | Escritor/revisor ver a fila global ou acionar o toggle; `?wm=` contornar RBAC | Escopo no servidor por `user.role`/`user.id`; toggle só com `canManageWebmaster` (UI) e `requireRole('webmaster')` (API); `?wm=` lido só depois do gate `canManageWebmaster` | `dashboard.ts:155-165,326-330`; `dashboard.test.ts:432-531`; `useWebmasterDeepLink.ts:74-84`; `webmaster-tabs.test.tsx:326` | OK |

Delta da rodada 2: `git diff --name-only 96390d9..3f77fb6` = zero arquivo em `apps/api`, `apps/web/src`, `scripts`, `.github` — nenhuma mitigação acima mudou; re-verificado por semgrep/trivy/gitleaks/audit no head.

## Segurança — notas fora do range (sem achado)

- **`prUrl` vem do corpo do `PATCH` de status** (`apps/api/src/routes/drafts.ts:1279-1290`), validado por `z.url()` do `@estudemarxismo/shared` (`api-contracts.d.ts:257`) — `z.url()` **aceita** `javascript:`/`data:` (testado com zod 4.6.7). Mitigado: React 19 aplica `sanitizeURL` em `href`, o link novo tem `target="_blank" rel="noopener noreferrer"` e o Chrome bloqueia navegação top-frame para `data:`. É **pré-existente** (o `App.tsx` da base já tinha `href={d.prUrl}`; o PR só repete o padrão na Home). Hardening sugerido (fora deste parecer, exige release do `shared`): restringir `prUrl` a `https://github.com/…`.
- **`SidebarMaintenanceToggle`** exibe `errorInfo.detail` (mensagem da Cloudflare redigida `***` pelo backend + `cfCode`) só no estado de erro (A12 é sobre o toast; o detalhe é o mesmo padrão do painel antigo).
- **`AppTopbar`** `+ Novo Conteúdo` não passa pelo `navigateWithEditorGuard` — mas a Home não fica visível com editor aberto (`activeDraft` tem precedência no `<main>`, `App.tsx:1141-1210`), então não há alteração não salva para perder.
- **Warnings de lint**: 46 (vs 43 no D8), todos `complexity` em componentes grandes — não bloqueantes; nenhum warning novo em arquivo de lógica pura (`lib/`).

## Observações de processo

- **`@documentador` (GATE 2):** depois de `bf1d176` (§5 + `padroes:29` fechados), ficam para a etapa dele o inventário dos 5 componentes novos no DS (`docs/design-system/README.md`), `docs/arquitetura-cms.md:985`, `docs/design-system/README.md:278,303`, `docs/ux/area-webmaster.md` (7 linhas) e `docs/ux/webmaster-reorganizacao.md` (4 linhas) — referências ao `WebmasterMaintenancePanel` removido — e o texto de "WCAG 2.1"/"só 2 telas no e2e" do DS §7.5/P-5 (UX §5 R3). (`docs/specs/*` e `docs/ux/redesign-shell-dashboard.md` são registro de design/histórico e não entram na varredura.)
- **Exclusão pontual do A8 no e2e:** o teste `editor com sidebar auto-colapsada (64px), Preview OFF/ON…` usa `exclude: '.opacity-60 > span'` (o rótulo "Exibir Original" desabilitado, contraste 2,47:1, pré-existente, card `t_055d0192`), com comentário no código; o restante do editor + Preview segue auditado (inclui a asserção de que `target-size` rodou). Ao corrigir o A8 (card `t_055d0192`), remover o `exclude` — a nota já está no card. **Feito no PR #212 (head `e879bd6d`): helper e parâmetro removidos; axe sem exclusão + `measureTextContrast` ≥ 4,5:1 (`docs/reviews/mdxpreview-contrast-a8-review.md`).**
- **B1 no jsdom:** o caso D1/B1 espelha `isContentEditable` num `div contenteditable` porque o jsdom não implementa a propriedade; o TipTap real não é exercitado (limitação de ambiente, declarada no card do A3/A4 e na Accuracy 98/100). O `App.tsx:116-121` cobre `el.isContentEditable === true` e o `keydown` real está coberto pelo e2e em Chromium.
- **Nota sobre o corpo do PR #206:** as seções "Verificação (terminal)" e "Roteiro" ainda rotulam o head `8198904`; o adendo de 04:10Z na issue #198 registra o head real `3f77fb6` (CI 6/7). Sem impacto no diff nem no parecer — os números do `3f77fb6` estão nos comentários 04:07Z/04:09Z e foram reproduzidos por mim na tabela §Checks.
- **Deleção de `WebmasterMaintenancePanel.tsx`**: coberta por R11/D2 (o controle foi para a `SidebarMaintenanceToggle` e a UX §0.1 tela 09 diz que a aba sai do `tablist`); o PR sinaliza para confirmação do PO (AGENTS §5.5) — o parecer não a considera achado.
- **Gitleaks e o merge `7cf04d7`:** `gitleaks detect --log-opts` pulou o commit de merge (5 de 6 commits varridos); o diff do merge foi auditado à parte (`git show 7cf04d7` → `gitleaks stdin`, no leaks found) e é só CHANGELOG + 2 docs da main.
- **Nº de checks do CI:** o ruleset exige 7 checks; no head `3f77fb6` há **6 success** + `GATE 2 — parecer @sec` failure ("Sem parecer APROVADO cobrindo este head"). Ao mergear o PR docs-only deste parecer (`#207`, branch `docs/reviews-redesign-shell-dashboard`), re-executar o GATE 2 no PR #206 (mesmo SHA, sem push novo) → deve ficar 7/7. Qualquer push que mude código depois deste parecer invalida o range e exige rodada 3.
