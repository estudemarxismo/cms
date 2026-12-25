---
feature: mdxpreview-contrast-a8
issue: "#198"
pr: "#212"
range: aa54cbf2cea258ed5270d980c81bd4109f9763ab..e879bd6d72463f2e89874fa30255874df4d3371d
head: e879bd6d72463f2e89874fa30255874df4d3371d
reviewed_at: 2026-12-25T09:00:00-03:00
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
  - achado: "A8 [MÉDIO] (pré-existente, P4 do parecer redesign-shell-dashboard-review.md) — contraste 2,47:1 do rótulo \"Exibir Original\" desabilitado no MdxPreview (text-[var(--ink-muted)] opacity-60 sobre #fafafa; WCAG 1.4.3 AA exige 4,5:1)"
    commit: e879bd6d72463f2e89874fa30255874df4d3371d
    teste: "apps/web/tests/mdx-preview-contrast.test.tsx (2 casos) + e2e/editorial-flow.spec.ts:613 (axe sem exclude em :639; measureTextContrast >= 4,5:1 em :644-648; mutação reversa com opacity-60 → 2,47:1)"
---

# Review — mdxpreview-contrast-a8 (A8: contraste do rótulo "Exibir Original" desabilitado no `MdxPreview`)

- **Spec:** `docs/specs/redesign-shell-dashboard.md` (`status: implementado`; `risco_provisorio: baixo`; o A8 ficou **fora do escopo** daquele PR e virou o card `t_055d0192`) · **UX:** `docs/ux/redesign-shell-dashboard.md` §5 — `--ink-muted` `#67665F` é o piso de texto (5,14:1 em `--bg-paper`, 5,52:1 em `--surface-card`/`--surface-pure`, 4,74:1 em `--surface-subtle`; SC 1.4.3 AA ≥ 4,5:1).
- **Issue:** `#198` · **PR:** `#212` (`main` ← `fix/mdxpreview-contrast-a8-t_055d0192`, head `e879bd6`) · **Card:** `t_055d0192`
- **Range congelado:** `aa54cbf2cea258ed5270d980c81bd4109f9763ab..e879bd6d72463f2e89874fa30255874df4d3371d` (**1 commit**, **4 arquivos**, +130/−16: `apps/web/src/components/MdxPreview.tsx` +5/−1, `e2e/editorial-flow.spec.ts` +58/−15, `apps/web/tests/mdx-preview-contrast.test.tsx` +63, `CHANGELOG.md` +4; `merge-base(origin/main, e879bd6d) = aa54cbf = origin/main`; `parent(e879bd6d) = aa54cbf`).
- **Revisor:** @sec · **Rodada:** 1 · **Data:** 25/12/2026
- **Veredito:** **APROVADO** para o range `aa54cbf..e879bd6d`. Abertos: **0 `[BLOQUEANTE]`**, **0 `[ALTO]`**, **0 `[MÉDIO]`**, **0 `[SUGESTÃO]`**. Fecha o achado **A8** (`[MÉDIO]` pré-existente, pendência **P4**) do parecer `docs/reviews/redesign-shell-dashboard-review.md`.
- **Estado do PR no veredito:** head `e879bd6d72463f2e89874fa30255874df4d3371d`, OPEN, **`mergeable=MERGEABLE`**, **`mergeStateStatus=BLOCKED`** apenas pelo check obrigatório `GATE 2 — parecer @sec`; base `aa54cbf2cea258ed5270d980c81bd4109f9763ab` (= `origin/main`); CI no head: **6/7 `success`** (Supply-chain/Lint/Typecheck/Unit&Build, E2E editorial, Autodoc, Semgrep, Gitleaks, Trivy) + `GATE 2 — parecer @sec` `failure` **por design** ("Sem parecer APROVADO cobrindo este head"; candidatos: `publicacao-via-pr-review.md` verdict REPROVADO e `redesign-shell-dashboard-review.md` com `pr=#206 ≠ #212`). O PR **não** foi mergeado por este parecer.

## Resumo executivo

- **O que o PR entrega (A8):**
  - **`apps/web/src/components/MdxPreview.tsx:597-603`** — o `<label>` do switch "Exibir Original" deixou de aplicar `opacity-60` no estado desabilitado (rascunho sem bloco `<TextoParalelo>`): a classe virou `text-[var(--ink-muted)]` cheio (`#67665F` sobre a barra `--surface-card` `#fafafa` = **5,52:1**; era `#a2a19d` = **2,47:1**, abaixo do 4,5:1 do SC 1.4.3 AA). O estado desabilitado fica com o `disabled` do switch (`:617`, `disabled:cursor-not-allowed`) e o `title` existente (`:605-610`); nenhum token novo, nenhuma mudança de lógica, props ou contrato.
  - **`e2e/editorial-flow.spec.ts`** — `expectNoBlockingViolations` (`:117-137`) **perdeu o parâmetro `exclude`** (o único uso era `.opacity-60 > span`, o nó do A8; `grep -rn exclude e2e/*.ts` = 0 ocorrências no head); o teste `editor com sidebar auto-colapsada (64px), Preview OFF/ON e restauração ao fechar` (`:613`) audita `Editor · Preview ligado` **sem exclusão** (`:639`) e ganhou `measureTextContrast` (`:139-179`), que compõe a `opacity` acumulada dos ancestrais sobre o primeiro fundo opaco e afirma `ratio >= 4.5` (`:644-648`).
  - **`apps/web/tests/mdx-preview-contrast.test.tsx`** (novo, 2 casos) — guarda jsdom do contrato de classes: desabilitado → `text-[var(--ink-muted)]` sem `opacity-\d`, `aria-checked="false"`, sem `cursor-pointer` (`:36-51`); habilitado (com bloco `<TextoParalelo>`) → `cursor-pointer text-[var(--ink-secondary)]` sem `opacity-\d` (`:53-59`). O jsdom não mede contraste (`color-contrast` desligado em `tests/helpers/a11y.ts`), então a medição real é o e2e — declarado no cabeçalho do teste.
  - **`CHANGELOG.md:39-43`** — entrada em `## [Unreleased] › ### Corrigido`, sem bump de versão (bump é no commit de release).
- **Verificação independente (reproduzida por mim):** worktree `rev-212` (scratch do perfil `sec`) em `e879bd6d` (detached; `git status --short` = **0 linhas**), `node_modules` = junction do repo principal (mesmo `package.json`/lockfile do head — o range não toca dependência). Suíte **110 arquivos / 925 testes** exit 0; foco jsdom **2/2**; e2e foco **1 passed (10,3 s)**; suíte e2e **7 passed (24,5 s)**; **controle negativo (mutação reversa)**: reintroduzi `opacity-60` → e2e vermelho com `color-contrast [serious] 1 nó(s)` em `#a2a19d`/`#fafafa` **2,47:1** (esperado `4.5:1`) e jsdom **1 failed / 1 passed**; arquivo restaurado byte a byte (`sha256 0f584951…` antes = depois); lint **0 erros / 46 warnings** (baseline `complexity`); `lint:md` **90 arquivos / 0 issues**; `typecheck` + `typecheck:e2e` exit 0; `check:exports-doc` **633/633** (sem export novo); `build` exit 0 + `check:bundle` **453,35 kB bruto / 133,59 kB gzip** (orçamento 460/140; folga 6,65 kB); `npm audit --audit-level=high` exit 0 (**2 moderate** `typedoc`→`minimatch`, pré-existentes; nenhuma dependência nova); Semgrep **214 regras / 3 arquivos / 0 findings**; Gitleaks no range **1 commit, ~7,17 KB, no leaks found**.
- **Contraste recalculado por mim (fórmula WCAG 2.x, hex do `index.css` do head):** `--ink-muted #67665f` sobre `--surface-card` `#fafafa` **5,52:1**; sobre `--bg-paper` `#f2f2f0` **5,14:1**; sobre `--surface-subtle` `#e9e9e5` **4,74:1** — ≥ 4,5:1 nas três superfícies, igual à tabela do §5 da UX. Com `opacity-60` (`0,6 × #67665f + 0,4 × #fafafa`) = `#a2a19d` sobre `#fafafa` **2,48:1** (o axe arredonda **2,47:1**). O fundo do rótulo é a barra `bg-[var(--surface-card)] px-4 py-2` (`MdxPreview.tsx:529`), confirmado pelo `relatedNodes` do próprio axe na mutação.
- **Escopo cirúrgico:** 4 arquivos, todos no tema do card/A8 (classe CSS + comentário; helper e asserção de e2e; teste novo; `CHANGELOG.md`); **nenhum** arquivo em `apps/api`, `scripts/`, `.github/`, `package.json`/`package-lock.json`; nenhuma dependência nova; nada removido silenciosamente; o único parâmetro removido (`exclude`) era o escape do próprio A8, documentado para remoção no card.
- **Rastreabilidade (regras do PO):** Issue `#198` no commit (`fix(web): … (A8, #198)`); card `t_055d0192` citado no código, no `CHANGELOG` e no PR; corpo do PR #212 com **tabela de checks**, **TDD RED→GREEN + mutação reversa**, **roteiro de validação manual (4 passos)** e **Accuracy Score 99/100**; handoff reproduzido no comentário de `#198` (`issuecomment-8064772215`: verificação, RED/GREEN, roteiro, Accuracy 99/100, regras do PO).
- **Aderência ao card/spec:** A8 pedia exatamente I. contraste ≥ 4,5:1 do rótulo desabilitado e II. e2e sem exclusão + medição real; ambos atendidos e reproduzidos. O card autorizava "sem código de produção a alterar além do diff do PR" — cumprido (o único arquivo de produção é `MdxPreview.tsx`, 1 linha efetiva).

## Decisão e critério

`APROVADO` exige zero `[BLOQUEANTE]`, zero `[ALTO]` e **checks sem `FAIL`** (`docs/reviews/README.md`) — atendido no head `e879bd6d`: `bloqueante: 0`, `alto: 0`, `tests/lint/semgrep/trivy/gitleaks = PASS` (comandos colados em §Checks determinísticos), LGPD preenchida (com `N/A` explícito) e STRIDE `N/A — risco baixo`.

**Rubrica de severidade usada neste parecer:** `[ALTO]` = quebra de gate determinístico obrigatório no head, quebra de critério de aceite do card ou condição de segurança (alcance remoto, exposição de dado pessoal, quebra de fronteira de confiança); `[MÉDIO]` = exige precondição e não expõe dado pessoal; `[SUGESTÃO]` = sem impacto demonstrado de segurança/gate. **Nenhum achado nesta rodada.**

## Checks determinísticos

Ambiente: Windows 11 · Node **v26.15.1** · npm **11.6.2** (CI usa Node 24 do `.node-version`) · vitest **4.1.12** · eslint **9.39.5** · tsc **5.9.3** · Playwright **1.66.0** · semgrep **1.190.0** · gitleaks **8.30.1** · markdownlint-cli2 **0.24.2**. Worktree de review `rev-212` (scratch do perfil `sec`) em `e879bd6d` (detached; `git status --short` = **0 linhas**), `node_modules` = junction do repo principal (mesmo `package.json`/`package-lock.json`; sem delta de dependência no range). A mutação reversa foi feita só no worktree de review e restaurada do backup (`sha256sum` conferido). O parecer (docs-only) vive em `rev-212-docs`.

| Check | Comando · versão | Saída (exit · contagem) | SHA |
| :--- | :--- | :--- | :--- |
| Escopo do diff | `git diff --stat aa54cbf..e879bd6d` · `git diff --name-only aa54cbf..e879bd6d` | exit 0 · **4 arquivos**, +130/−16: `CHANGELOG.md` +4, `MdxPreview.tsx` +5/−1, `mdx-preview-contrast.test.tsx` +63, `e2e/editorial-flow.spec.ts` +58/−15 | `e879bd6d` |
| Suíte unitária | `VITEST_MAX_WORKERS=4 npm test` · vitest 4.1.12 | exit 0 · **110 arquivos / 925 testes passed** (42,46 s) — baseline `aa54cbf`: 109/923 (+1 arquivo, +2 testes) | `e879bd6d` |
| Guarda jsdom (foco) | `npx vitest run apps/web/tests/mdx-preview-contrast.test.tsx` | exit 0 · **2 passed (2)** (642 ms) | `e879bd6d` |
| E2E (foco, axe + contraste) | `npx playwright test -g "editor com sidebar auto-colapsada" --reporter=line` · Playwright 1.66.0 | exit 0 · **1 passed** (10,3 s) — axe `wcag2a/2aa/21a/21aa/22aa` sem `exclude` + `measureTextContrast` ≥ 4,5:1 | `e879bd6d` |
| E2E (suíte) | `npx playwright test` · Playwright 1.66.0 / axe-core 4.14.1 | exit 0 · **7 passed** (24,5 s) — nenhum teste depende mais de `exclude` | `e879bd6d` |
| Mutação reversa (minha) | reintroduzido `opacity-60` no `<label>` de `MdxPreview.tsx:603` (worktree de review; restaurado de backup) → e2e foco + jsdom foco | **e2e FAIL** (`color-contrast [serious] 1 nó(s)`; `#a2a19d` sobre `#fafafa`, `contrastRatio 2.47`, esperado `4.5:1`, nó em `.bg-\[var\(--surface-card\)\]`); **jsdom 1 failed / 1 passed** (`className` não pode casar `/opacity-\d/`); restaurado: `sha256 0f584951…` = original, `git status` 0 linhas | `e879bd6d` |
| Lint | `npm run lint` · eslint 9.39.5 | exit 0 · **0 erros · 46 warnings** (`complexity`; baseline) | `e879bd6d` |
| Markdown | `npm run lint:md` · markdownlint-cli2 0.24.2 | exit 0 · **90 arquivos · 0 issues** | `e879bd6d` |
| Typecheck | `npm run typecheck` + `npm run typecheck:e2e` · tsc 5.9.3 | exit 0 (api, web, e2e) | `e879bd6d` |
| TSDoc dos exports | `npm run check:exports-doc` | exit 0 · **633/633 exports** · 92 arquivos (sem export novo) | `e879bd6d` |
| Build / Bundle | `npm run build` + `npm run check:bundle` | exit 0 · **453,35 kB bruto / 133,59 kB gzip** (orçamento 460/140; folga 6,65 kB) · 4 iniciais · 25 lazy · CSS 73,11 kB | `e879bd6d` |
| `npm audit` | `npm audit --audit-level=high` | exit 0 · **2 moderate** (`typedoc`→`minimatch`, pré-existentes; sem dependência nova) | `e879bd6d` |
| Semgrep (local) | `semgrep scan --config p/default --config p/secrets --config p/owasp-top-ten --config p/typescript --metrics=off` nos 3 arquivos `.ts/.tsx` do diff · 1.190.0 | exit 0 · **214 regras / 3 arquivos / 0 findings** | `e879bd6d` |
| Semgrep (CI) | job `Semgrep (SAST — fail-on ERROR)` · run `51777898105` · job `160070274829` | `success` · 214 regras / 3 arquivos · **0 findings** (incremental desde `aa54cbf`) | `e879bd6d` |
| Gitleaks (range) | `gitleaks detect --config .gitleaks.toml --log-opts=aa54cbf2cea258ed5270d980c81bd4109f9763ab..e879bd6d72463f2e89874fa30255874df4d3371d --redact --no-banner --exit-code 1` · 8.30.1 | exit 0 · **1 commit scanned** · ~7,17 KB · **no leaks found** (igual ao job de CI `160070274919`) | `e879bd6d` |
| Trivy | local **não repetido** (binário ausente; Docker daemon desligado) · evidência = job `Trivy (fs — vuln,secret,misconfig)` · run `51777898105` · job `160070274608` | `success` no mesmo head; guard de `lang-pkgs` ≥ 1 passou; range sem delta de lockfile/`package.json` | `e879bd6d` |
| Autodoc (CI) | job `Autodoc (TypeDoc + baseline)` · run `51777898148` · job `160070274681` | `success` (24 s) | `e879bd6d` |
| Supply-chain (CI) | job `Supply-chain, Lint, Typecheck, Unit & Build` · run `51777898148` · job `160070274177` | `success` (1m49s) · 110/925 testes · bundle 6,65 kB de folga | `e879bd6d` |
| CI no head | `gh pr checks 212`; `gh api repos/estudemarxismo/cms/commits/e879bd6d…/check-runs` | **6/7 `success`** com `head_sha=e879bd6d`: Supply-chain `160070274177` · E2E `160070274614` (7 passed, 28,7 s) · Autodoc `160070274681` · Semgrep `160070274829` · Gitleaks `160070274919` · Trivy `160070274608`; **GATE 2 — parecer @sec** `160071541528`/`160070274531` `failure` ("Sem parecer APROVADO cobrindo este head") — esperado até **este parecer entrar na `main`** | `e879bd6d` |
| Estado do PR | `gh pr view 212 --json headRefOid,baseRefOid,mergeable,mergeStateStatus,state` | head `e879bd6d72463f2e89874fa30255874df4d3371d`, base `aa54cbf…`, OPEN, `mergeable=MERGEABLE`, `mergeStateStatus=BLOCKED` (só GATE 2); 1 commit na frente da `main` | `e879bd6d` |

**Leitura dos checks:** o range não altera dependência nem lockfile (então `npm audit`/Trivy/`npm ci` não têm delta); o único arquivo de produção muda uma string de classe; os testes novos têm dentes (mutação reversa acima). O `GATE 2 — parecer @sec` é o único check vermelho e é o que este PR docs-only fecha.

## Rodadas

### Rodada 1 — 2026-12-25 — `APROVADO` · 0 `[BLOQUEANTE]` · 0 `[ALTO]` · 0 `[MÉDIO]` · 0 `[SUGESTÃO]`

**Nenhum achado nesta rodada.** Verificação do fechamento do A8:

| Item do A8 | Antes (`aa54cbf`) | Depois (`e879bd6d`, verificado) | Evidência (reproduzida por mim) |
| :--- | :--- | :--- | :--- |
| Contraste do rótulo "Exibir Original" desabilitado | `text-[var(--ink-muted)] opacity-60` → `#a2a19d`/`#fafafa` = **2,47:1** (SC 1.4.3 AA exige 4,5:1) | `text-[var(--ink-muted)]` cheio → `#67665f`/`#fafafa` = **5,52:1**; 5,14:1 em `--bg-paper`, 4,74:1 em `--surface-subtle` | `MdxPreview.tsx:597-603`; cálculo WCAG meu (5,52/5,14/4,74); mutação reversa → axe `contrastRatio 2.47` |
| e2e sem escape de `exclude` | `expectNoBlockingViolations(page, state, { exclude })`; teste do editor excluía `.opacity-60 > span` | helper sem o parâmetro (`:117-137`); nenhum `exclude` em `e2e/`; teste `:639` audita `Editor · Preview ligado` sem exclusão | `grep -rn exclude e2e/*.ts` = 0; e2e **7 passed**; mutação derruba o axe em `.bg-\[var\(--surface-card\)\]` |
| Medição explícita no Chromium | não havia | `measureTextContrast` (`:139-179`) compõe `opacity` dos ancestrais + primeiro fundo opaco; asserção `>= 4.5` (`:644-648`) com mensagem `fg/bg/opacity` | e2e foco **1 passed**; mutação → e2e vermelho com a mensagem do contraste; helper e axe concordam (2,47:1) |
| Guarda no jsdom | `a11y.test.tsx` não pega (`color-contrast` desligado no jsdom) | novo `mdx-preview-contrast.test.tsx` (2 casos): desabilitado sem `opacity-\d` + `--ink-muted`; habilitado `--ink-secondary` + `cursor-pointer` | `npx vitest run …` **2/2**; mutação → **1 failed / 1 passed** |
| Estado desabilitado e a11y | switch `disabled` | switch mantém `role=switch`, `aria-checked=false`, `disabled`, `disabled:cursor-not-allowed` (`:614-621`) + `title` explica como habilitar (`:605-610`); rótulo visível em `--ink-muted` cheio | axe sem violação; `aria-checked="false"` e `toBeDisabled()` no teste jsdom `:38-40` |
| `CHANGELOG.md` | sem entrada para o A8 | `## [Unreleased] › ### Corrigido` (`:39-43`) descrevendo o antes/depois, sem bump de versão | `git diff aa54cbf..e879bd6d -- CHANGELOG.md` = +4 linhas |
| Escopo / documentação viva | — | 4 arquivos, zero deps/API/contrato; P4/A8 marcado como fechado em `docs/reviews/redesign-shell-dashboard-review.md`; linha nova no índice `docs/reviews/README.md` | `git diff --stat`; este parecer |

**Aderência ao critério de aceite do card:** (1) `APROVADO` cobrindo `e879bd6d` + P4/A8 atualizado + checks colados → este arquivo e o diff docs-only; (2) após o merge do docs-only, re-disparar o `GATE 2 — parecer @sec` no #212 (mesmo head, sem push) → 7/7. **Nenhum item ficou fora do diff por falta de escopo.**

## Fechados

| Achado | Commit | Teste / evidência que prova o fechamento |
| :--- | :--- | :--- |
| A8 `[MÉDIO]` (pré-existente, P4 do parecer `redesign-shell-dashboard-review.md`) — contraste 2,47:1 do rótulo "Exibir Original" desabilitado no `MdxPreview` | `e879bd6d72463f2e89874fa30255874df4d3371d` | `apps/web/tests/mdx-preview-contrast.test.tsx` (2 casos jsdom) + `e2e/editorial-flow.spec.ts:613` (axe sem `exclude` em `:639`; `measureTextContrast` ≥ 4,5:1 em `:644-648`); mutação reversa minha com `opacity-60` → axe 2,47:1 e jsdom 1 failed; arquivo restaurado (`sha256 0f584951…`) |

## Pendências

**Nenhuma pendência nova** (0 `[MÉDIO]`, 0 `[SUGESTÃO]`). O A8/P4 está **fechado** por este range e a linha correspondente de `docs/reviews/redesign-shell-dashboard-review.md` foi atualizada para **fechado**. Permanecem válidas, sem relação com este diff, as pendências daquele parecer que ainda têm card: P5/A9 (`t_9199fd50`, `@dev`), P6/A10 (`t_e372832b`, `@dev`), P7/A11 (`t_6cdb71fd`, `@infra` — fechado pelo PR #213), P8/A12 (`t_d76bd01a`, `@dev`) e P9/A13 (`t_b1c19189`, `@dev`).

## LGPD

| # | Item | Resultado | Evidência / motivo do N/A |
| :--- | :--- | :--- | :--- |
| 1 | Base legal e finalidade | `N/A` | Sem tratamento novo de dado pessoal — o range muda uma classe CSS, testes, um helper de e2e e o `CHANGELOG`; nenhum campo, coleta ou finalidade. |
| 2 | Minimização | `N/A` | Nenhum campo novo coletado/armazenado/exibido. |
| 3 | PII em logs/URLs | `OK` | Nenhum log/URL/mensagem novo; o diff não contém string de PII; `gitleaks` no range = no leaks found; sem `dangerouslySetInnerHTML`; nenhum valor dinâmico novo de produção. |
| 4 | Dado de menor | `N/A` | `sem dado de menor no ecossistema`. |
| 5 | Retenção e descarte | `N/A` | Nenhum dado novo persistido; nada é gravado por esta mudança. |
| 6 | Direitos do titular | `N/A` | Sem cadastro/titular novo no escopo. |
| 7 | Fixtures e ambientes não-produção | `OK` | O teste jsdom novo usa título literário sintético e corpo estático (sem fixture de pessoa, rede ou e-mail); o e2e reusa o seed sintético existente (`qa.*@estudemarxismo.test` e DB descartável em `e2e/.artifacts`); nenhum dado real. |

## STRIDE

`N/A — risco baixo` (`risco_efetivo: baixo`, igual ao `risco_provisorio` da spec). O range não toca autenticação, autorização, papéis, sessão, PII, dado de menor, contrato cross-repo, dinheiro nem migração: é uma string de classe em um `<label>`, testes, helper de e2e e `CHANGELOG`. Sem nova entrada de usuário, sem nova rota/rede, sem novo log. O `measureTextContrast` só lê `getComputedStyle` no código de teste.

## Observações (não são achados)

- **GATE 2 e sequência do merge:** no head `e879bd6d` o check obrigatório `GATE 2 — parecer @sec` falha com "Sem parecer APROVADO cobrindo este head" e lista como candidatos `publicacao-via-pr-review.md` (verdict REPROVADO) e `redesign-shell-dashboard-review.md` (`pr=#206 ≠ #212` — o script só aceita um parecer com `pr:` igual ao número do PR). Este parecer traz `pr: "#212"`, `head: e879bd6d…` e `verdict: APROVADO`, então o gate o reconhece assim que este arquivo entrar na `main` por PR docs-only. Depois do merge, **re-disparar o GATE 2 no #212 sem push novo** (ex.: `gh run rerun` do run vermelho) — o head `e879bd6d` não muda e o range continua válido; qualquer push que altere código depois deste parecer invalida o range e exige nova rodada.
- **`measureTextContrast` — limites declarados:** o helper compõe a `opacity` acumulada dos ancestrais e usa o primeiro fundo opaco; não modela camadas de fundo translúcidas (não há nenhuma na barra — `bg-[var(--surface-card)]` é opaco) e usa o limiar WCAG 2.x `0.03928`. O e2e mantém também o `color-contrast` do axe (implementação independente) — na minha mutação os dois concordaram (2,47:1), então a medição explícita é guarda adicional e não substitui o axe.
- **Sinalização visual do estado desabilitado (opção A):** o rótulo deixa de escurecer; o estado fica por conta do `disabled` do switch (`cursor: not-allowed`) + `title`. Não é violação de WCAG (controles desabilitados são isentos de contraste e o SC 1.4.3 é atendido com folga); a escolha está registrada no corpo do PR e no `CHANGELOG`. O contraste alto do rótulo é o objetivo do A8.
- **Trivy local não repetido:** binário ausente no host e Docker daemon desligado; evidência = job `Trivy (fs — vuln,secret,misconfig · fail CRITICAL/HIGH)` `160070274608` `success` no mesmo `head_sha`, com o guard de `lang-pkgs` ≥ 1; o range não altera `package.json`/`package-lock.json`.
- **Documentação viva:** `docs/reviews/redesign-shell-dashboard-review.md` (P4/A8 → **fechado** pelo PR #212 + anotações nas menções ao A8) e `docs/reviews/README.md` (linha do índice) são atualizados neste mesmo PR docs-only; `docs/specs/redesign-shell-dashboard.md` e `docs/ux/redesign-shell-dashboard.md` já descrevem `--ink-muted` como piso de texto ≥ 4,5:1 nas 3 superfícies — nenhum ajuste de spec/UX necessário.

## Referências

- PR [`estudemarxismo/cms#212`](https://github.com/estudemarxismo/cms/pull/212) · Issue `#198` · branch `fix/mdxpreview-contrast-a8-t_055d0192` · card `t_055d0192` (dev) · card `t_4d0d42bf` (este review).
- Handoff do dev: comentário em `estudemarxismo/cms#issuecomment-8064772215`.
- `docs/reviews/redesign-shell-dashboard-review.md` (A8/P4; rodada 2) · `docs/reviews/README.md` · `docs/reviews/TEMPLATE.md`.
- `docs/specs/redesign-shell-dashboard.md` · `docs/ux/redesign-shell-dashboard.md` §5 · `apps/web/src/index.css:17-23` (`--surface-card`, `--ink-muted`).
