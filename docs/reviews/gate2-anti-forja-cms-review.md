---
feature: gate2-anti-forja-cms
issue: "#113"
pr: "#234"
range: ef307acf299f8569609d91a27e2c5008a51818ee..6e15f60c5a15e2964fb7952218d362162eb72146
head: 6e15f60c5a15e2964fb7952218d362162eb72146
reviewed_at: 2026-12-25T23:58:00-03:00
verdict: APROVADO
rounds: 3
risco_efetivo: alto
findings:
  bloqueante: 0
  alto: 0
  medio: 0
  sugestao: 1
checks:
  tests: PASS
  lint: PASS
  semgrep: PASS
  trivy: PASS
  gitleaks: PASS
fechados:
  - achado: "S1 [SUGESTÃO] (rodada 1, card t_8fbe4e4c) — teste de invariante textual (toContain sobre o YAML) em vez de prova comportamental"
    commit: 6e15f60c5a15e2964fb7952218d362162eb72146
    teste: "apps/api/tests/gate2-anti-forja.test.ts vira prova comportamental (parseia o workflow, extrai o run do passo e o executa em repo git temporário: E-A/E-B/E-C); mutação do passo para o script da árvore do PR ⇒ 2 failed | 1 passed (E-A recebe MARCADOR-ARVORE-DO-PR, exit 0); reformat do YAML ⇒ 3 passed"
  - achado: "S2 [SUGESTÃO] (rodada 1) — commit citava só o card kanban, sem a Issue estudemarxismo/site#113"
    commit: 6e15f60c5a15e2964fb7952218d362162eb72146
    teste: "git show -s --format=%s 6e15f60 = test(gate2): prova comportamental do anti-forja — executa o passo do ref base (refs estudemarxismo/site#113, refs t_8fbe4e4c); runbook §Anti-forja registra a convenção de commit da feature"
---

# Review `@sec` — `gate2-anti-forja` (cms) — PR #234

- **Card:** `t_8d6ec4eb` (rodada 3; S1/S2 `t_8fbe4e4c`; implementação `t_37f37a63`; merge da main `t_10a6a8cb`) · **Issue:** `estudemarxismo/site#113` · **PR:** `estudemarxismo/cms#234` (`main` ← `infra/gate2-anti-forja-t_37f37a63`)
- **Head congelado:** `6e15f60c5a15e2964fb7952218d362162eb72146` (`test(gate2): prova comportamental do anti-forja — executa o passo do ref base (refs estudemarxismo/site#113, refs t_8fbe4e4c)`, filho de `86a443d`)
- **Base do commit / merge-base:** `ef307acf299f8569609d91a27e2c5008a51818ee` (`= origin/main`, `baseRefOid` do PR)
- **Range congelado:** `ef307acf299f8569609d91a27e2c5008a51818ee..6e15f60c5a15e2964fb7952218d362162eb72146` — **3 commits** (`9115fc5` + merge `86a443d` + `6e15f60`), **4 arquivos**, +259/−2. Delta desta rodada desde a rodada 2: `86a443d..6e15f60` = **2 arquivos**, +192/−24 (`apps/api/tests/gate2-anti-forja.test.ts` +176/−23; `docs/runbooks/gate2-review-check.md` +16/−1).
- **Revisor:** @sec (AppSec + QA) · **Rodada:** 3 · **Data:** 25/12/2026
- **Veredito:** **`APROVADO`** para o range congelado — 0 `[BLOQUEANTE]`, 0 `[ALTO]`, 0 `[MÉDIO]` e 1 `[SUGESTÃO]` (S3, nova); **S1 e S2 fechadas** em `6e15f60`.
- **Estado do PR no veredito:** OPEN; `headRefOid=6e15f60`, `baseRefOid=ef307ac`; `mergeable=MERGEABLE` / `mergeStateStatus=BLOCKED` — **só** pelo check obrigatório `GATE 2 — parecer @sec` (run `51881523945`, `failure`: `❌ Sem parecer APROVADO cobrindo este head`), que este parecer fecha quando entrar na `main`. Check-runs do head: **6 SUCCESS** (`Supply-chain, Lint, Typecheck, Unit & Build`, `E2E editorial`, `Autodoc`, `Semgrep`, `Trivy`, `Gitleaks`) + **1 FAILURE por design** (`GATE 2`). `git merge-tree --write-tree origin/main 6e15f60` = exit 0 (limpo).

## Resumo executivo

A rodada 3 cobre o delta `86a443d..6e15f60` (card `t_8fbe4e4c`, achados S1/S2 da rodada 1): o teste de invariante deixou de ser asserção **textual** sobre o YAML e virou **prova comportamental**. `apps/api/tests/gate2-anti-forja.test.ts` parseia `.github/workflows/gate2-review.yml` com o parser `yaml`, extrai o `run` do passo anti-forja e o **executa** (`bash -e -c`) num repositório git temporário com scripts-sentinela: o do ref base imprime `MARCADOR-REF-BASE` e sai **7**; o forjado na árvore do PR imprime `MARCADOR-ARVORE-DO-PR` e sai **0**. E-A prova que o passo executa o do ref base (e nunca o da árvore do PR); E-B (ref alvo inexistente) e E-C (ref alvo sem `scripts/check-gate2-review.mjs`) provam o *fail-closed*.

O **workflow não mudou nesta rodada** (`git diff 86a443d..6e15f60 -- .github/workflows/gate2-review.yml` = vazio): o passo anti-forja é exatamente o aprovado nas rodadas 1/2 (`:60-72`; `GATE2_TARGET_REF: origin/main` em `:36`, `fetch-depth: 0` em `:50`). O delta toca só o teste e o runbook.

**Verificado por reprodução própria (não pelo relato do autor):**

- **Mutação S1 (o teste é réguas de verdade):** no worktree descartável `rev-234r3-mut-cms` (6e15f60, `node_modules` junctionado do worktree do mesmo commit), troquei o passo por `run: node scripts/check-gate2-review.mjs` (o bypass: rodar o script da árvore do PR) e rodei o teste → **2 failed | 1 passed**: E-A falha (`expected 'MARCADOR-REF-BASE' … received 'MARCADOR-ARVORE-DO-PR'`, exit 0 em vez de 7) e E-B também falha (recebe `MARCADOR-REF-BASE`); E-C passa (árvore sem script ⇒ `node` falha, não-zero). Sem a mutação, **3 passed**.
- **Reformat não quebra o teste (claim do runbook):** `run:` bloco escalar com chomp `|-` + `name:` entre aspas → **3 passed**.
- **Mutação S3 (gap de cobertura):** trocando no YAML `GATE2_TARGET_REF: origin/main` por `${{ github.event.pull_request.head.sha }}` a suíte continua **3 passed** — o teste injeta o valor do ref pelo próprio env (`runGateStep(repo, 'origin/main')`), então o valor do env do job deixou de ser fixado (a asserção textual da rodada 1 que fazia isso foi removida). Achado S3 abaixo.
- **Suíte completa no head:** `VITEST_MAX_WORKERS=4 npx vitest run` → **114 arquivos / 961 testes passed** (52,49 s).
- **Checks do revisor no `6e15f60`:** lint 0 erros/46 warnings, typecheck e typecheck:e2e exit 0, lint:md 100 arquivos/0 issues, check:exports-doc 637/94, build exit 0, bundle 453,30 kB bruto / 133,57 kB gzip (orçamento 460/140), `npm audit --audit-level=high` exit 0 (2 moderate pré-existentes), Semgrep 1.190.0 = 0 findings, Trivy 0.77.0 = 0 findings (2 targets), Gitleaks 8.30.1 = 0 leaks (delta e range completo).
- **CI do head `6e15f60`:** `CI` (run `51881523875`) e `Security` (run `51881523900`) **success**; `GATE 2` (run `51881523945`) FAIL por design, com o log `GATE 2: executando o gate do ref base 'origin/main' (ef307ac) — árvore do PR ignorada.` → `❌ Sem parecer APROVADO cobrindo este head`.
- **Dry-run do gate com este parecer:** `--head 6e15f60 --target HEAD` (o commit deste PR) → **PASS (exit 0)** (`head 6e15f60… = head do PR`); `--head 6e15f60 --target 96821fb` (só o parecer da rodada 2, head `86a443d`) → **FAIL (exit 1)** com `drift pós-review toca código: apps/api/tests/gate2-anti-forja.test.ts` — o parecer antigo não casa por engano com o head novo.

Nenhum achado novo `[BLOQUEANTE]`/`[ALTO]`/`[MÉDIO]`. Sem segredo, sem dado pessoal, sem dependência nova (`package.json`/lock intocados; `yaml@2.9.1` já é dependência de runtime de `apps/api` desde antes deste PR). O único achado novo é a `[SUGESTÃO]` S3 (cobertura do env do job pelo teste), cujo vetor é subsumido pela dívida N3 já rastreada (arquivo de workflow vem do merge ref em `pull_request` → `t_9c23e7de`/`t_56f9aaeb`).

## Escopo do diff (`ef307ac..6e15f60`: 3 commits, 4 arquivos, +259/−2)

| Arquivo | Δ | O que muda | Rodada |
| :--- | :--- | :--- | :--- |
| `.github/workflows/gate2-review.yml` | +21/−2 | passo do gate renomeado para `Gate — parecer do @sec (scripts do ref base — anti-forja)` e reescrito (`:60-72`) com `set -euo pipefail`, `rev-parse --verify`, `mktemp -d`, `git archive … scripts`, `test -f`, `node "$gate_tmp/scripts/check-gate2-review.mjs"`; env `GATE2_TARGET_REF: origin/main` (`:36`) | rodada 1 (inalterado) |
| `apps/api/tests/gate2-anti-forja.test.ts` | +189 | prova **comportamental**: `gateStepRun()` (`:44-52`) parseia o YAML e acha o passo pelo basename; `runGateStep()` (`:123-137`) executa o `run` com `bash -e -c` em repo git temporário; E-A `:150-166`, E-B `:168-177`, E-C `:179-188`; `CLEAN_ENV` (`:60-73`) limpa `GIT_DIR`/`MSYS_*` dos fixtures | rodada 3 (reescrito do textual da rodada 1) |
| `docs/runbooks/gate2-review-check.md` | +45 | §`Anti-forja — de onde o gate roda` (`:39-69`: execução do ref base, `fetch-depth: 0`, prova comportamental E-A/E-B/E-C, convenção de commit com a Issue) + dois bullets em §`Limites conhecidos` (`:103-117`: workflow do merge ref e auto-parecer) | rodada 1 + rodada 3 (texto da prova comportamental) |
| `CHANGELOG.md` | +4 | `[Unreleased]` › `### Segurança` (`:48`), entrada do GATE 2 anti-forja | rodada 1 (inalterado) |

**Escopo cirúrgico:** o range contra a `main` são os mesmos 4 arquivos do card; o delta `86a443d..6e15f60` não toca workflow, `package.json`/lock, `scripts/**` nem `src/**`; sem remoção de teste/asserção além da substituição pedida (S1: as 3 asserções textuais foram trocadas por 3 casos comportamentais mais fortes — a única cobertura perdida está registrada em S3).

## Contrato × card (`t_8d6ec4eb` + `t_8fbe4e4c`)

| Pede | Verificado no head | Situação |
| :--- | :--- | :--- |
| S1: teste textual → comportamental (parseia o workflow, extrai o `run` e o executa em repo git temp) | `apps/api/tests/gate2-anti-forja.test.ts:44-52,123-137,149-189`; 3 passed | OK |
| S1: script do ref base com sentinela (`exit 7`) × script forjado na árvore do PR (`exit 0`) | `BASE_REF_SCRIPT` `:36`; `PR_TREE_SCRIPT` `:37`; E-A `:150-166` | OK |
| S1: E-A prova que roda o do ref base; E-B e E-C provam fail-closed | E-A: `MARCADOR-REF-BASE`, exit 7; E-B `:168-177`; E-C `:179-188` | OK |
| S1: confirmar por **mutação** que trocar o passo por `node scripts/check-gate2-review.mjs` faz E-A falhar | mutação no worktree scratch: 2 failed / 1 passed (E-A e E-B falham) | OK |
| S1: reformat do YAML não quebra o teste; variante inline coberta | chomp `-` no bloco escalar + `name` com aspas → 3 passed; inline = a própria mutação do passo (E-A falha) | OK |
| S2/S4: commit cita `refs estudemarxismo/site#113` além do card | `git show -s --format=%s 6e15f60` → `… (refs estudemarxismo/site#113, refs t_8fbe4e4c)`; corpo descreve S1/S2 | OK |
| S2/S4: runbook registra a convenção de commit da feature | `docs/runbooks/gate2-review-check.md:66-69` | OK |
| Suítes verdes (cms 114/961) | vitest 4.1.12: 114 arquivos / 961 testes passed | OK |
| Parecer `APROVADO` cobrindo o head `6e15f60`; PR docs-only em `cms`/`site`; re-disparar o GATE 2 após o parecer na `main` | este arquivo (PR docs-only `cms#236`, atualizado em lugar); dry-run PASS com `--head 6e15f60`; re-disparo do run `51881523945` após o merge do #236 | OK |

## Checks determinísticos

Ambiente do revisor: Windows 11 (Git Bash), `git 2.56.1.windows.1`, `node v26.15.1`, `npm 11.6.2`. Worktrees descartáveis em scratch: `rev-234r3-mut-cms` (detached `6e15f60`; `node_modules` = junction do worktree `t_37f37a63/wt-cms` do mesmo commit/lock — mutações feitas só nele) e o worktree do head `t_37f37a63/wt-cms` para a suíte/checks (working tree limpo ao fim: `git status --porcelain` vazio). Working tree do clone canônico intocado pelo revisor.

| Check | Comando · versão | Saída (exit · contagem) | SHA |
| :--- | :--- | :--- | :--- |
| Testes | `VITEST_MAX_WORKERS=4 npx vitest run` · vitest 4.1.12 | exit 0 · **114 arquivos / 961 testes passed** (52,49 s) | `6e15f60` |
| Teste anti-forja | `npx vitest run apps/api/tests/gate2-anti-forja.test.ts` | exit 0 · **1 arquivo / 3 passed** (2,12 s) | `6e15f60` |
| Mutação S1 (passo ⇒ script da árvore do PR) | worktree scratch + `npx vitest run apps/api/tests/gate2-anti-forja.test.ts` | exit 1 · **2 failed / 1 passed** — E-A recebeu `MARCADOR-ARVORE-DO-PR` (exit 0) em vez de `MARCADOR-REF-BASE` (7); E-B também falha; E-C passa | scratch (`6e15f60` + mutação) |
| Reformat do YAML | chomp `-` no bloco escalar + `name:` entre aspas + `vitest run …` | exit 0 · **3 passed** | scratch |
| Mutação S3 (env `GATE2_TARGET_REF` ⇒ head do PR) | YAML com `GATE2_TARGET_REF: ${{ github.event.pull_request.head.sha }}` + `vitest run …` | exit 0 · **3 passed** — suíte não detecta (achado S3) | scratch |
| Lint | `npm run lint` · eslint 9 | exit 0 · **0 erros / 46 warnings** (pré-existentes) | `6e15f60` |
| Typecheck | `npm run typecheck` e `npm run typecheck:e2e` | exit 0 / exit 0 | `6e15f60` |
| Markdown | `npm run lint:md` · markdownlint-cli2 0.24.2 | exit 0 · **100 arquivos · 0 issues** | `6e15f60` |
| TSDoc | `npm run check:exports-doc` | exit 0 · **637 exports / 94 arquivos** documentados | `6e15f60` |
| Build | `npm run build` (api + web) | exit 0 · Vite built | `6e15f60` |
| Bundle budget | `npm run check:bundle` | exit 0 · **453,30 kB bruto / 133,57 kB gzip** (orçamento 460/140; 6,70 kB de folga no bruto) | `6e15f60` |
| `npm audit` | `npm audit --audit-level=high` | exit 0 · **0 high/critical** (2 moderate pré-existentes: `minimatch`, `typedoc` — dev) | `6e15f60` |
| Semgrep | `semgrep scan --json --metrics=off --config p/default --config p/secrets --config p/owasp-top-ten --config p/typescript --baseline-commit ef307ac` · **1.190.0** | exit 0 · **0 findings · 0 errors** (3 paths do baseline) + scan explícito dos 4 arquivos do PR: **252 regras · 0 findings** | `6e15f60` |
| Trivy | `trivy fs --scanners vuln,secret,misconfig --severity CRITICAL,HIGH --exit-code 1 --format json` · **0.77.0** · DB `2026-12-25 19:14:42Z` | exit 0 · **Results 2 targets** (`package-lock.json` lang-pkgs npm; `Dockerfile` config) · **0 vulns / 0 segredos / 0 misconfigs** | `6e15f60` |
| Gitleaks | `gitleaks detect --config .gitleaks.toml --redact --log-opts=86a443d..6e15f60` · **8.30.1** | exit 0 · **1 commit · 7,82 KB · no leaks**; range completo `ef307ac..6e15f60` → 2 commits · 13,93 KB · no leaks (o merge `86a443d` é pulado pelo `--log-opts`; escaneado por `gitleaks stdin` na rodada 2) | `6e15f60` |
| CI do head | `gh api repos/estudemarxismo/cms/commits/6e15f60/check-runs` | **6 SUCCESS** + **1 FAILURE por design** (`GATE 2`, run `51881523945`) | `6e15f60` |
| Log do CI do GATE 2 | `gh run view 51881523945 --log` | `GATE 2: executando o gate do ref base 'origin/main' (ef307ac) — árvore do PR ignorada.` → `❌ Sem parecer APROVADO cobrindo este head` | `6e15f60` |
| Dry-run do gate — head congelado | `node scripts/check-gate2-review.mjs --repo estudemarxismo/cms --pr 234 --base ef307ac --head 6e15f60 --author opedropontes --mode enforce --target <probe>` | **exit 0** · `✅ Parecer APROVADO localizado — docs/reviews/gate2-anti-forja-cms-review.md (head 6e15f60… = head do PR)` | probe |
| Dry-run do gate — parecer da rodada 2 (head `86a443d`) | idem, `--target 96821fb` | **exit 1** · `❌ Sem parecer APROVADO cobrindo este head` · `docs/reviews/gate2-anti-forja-cms-review.md` — `drift pós-review toca código: apps/api/tests/gate2-anti-forja.test.ts` | `96821fb` |
| Merge-tree `origin/main` × head | `git merge-tree --write-tree ef307ac 6e15f60` | **exit 0** (limpo) | `ef307ac` |

**Reprodução do dry-run:** worktree `wt-docs` (branch do PR docs-only `cms#236`, base `ef307ac`); `scripts/check-gate2-review.mjs` é o da `main` (`ef307ac`); `--target HEAD` aponta para o commit do parecer escrito neste PR. O gate casa `pr: "#234"` + `head: 6e15f60` (exato); com só o parecer da rodada 2 no `--target` (`96821fb`, head `86a443d`) o mesmo `--head 6e15f60` é reprovado pelo `drift pós-review toca código` — o PASS não é falso positivo.

## Rodadas

### Rodada 1 — 2026-12-25 — `APROVADO` · 0 `[BLOQUEANTE]` · 0 `[ALTO]` · 1 `[MÉDIO]` · 2 `[SUGESTÃO]` (head `9115fc5`, histórico)

| # | Severidade | Local (`Arquivo:linha`) | Achado | Evidência |
| :--- | :--- | :--- | :--- | :--- |
| M1 | `[MÉDIO]` | processo — PR #234 × `origin/main` | PR `CONFLICTING`/`DIRTY`: conflito de conteúdo em `CHANGELOG.md`; PR `DIRTY` não roda workflows `pull_request` | `git merge-tree --write-tree origin/main 9115fc5` → `CONFLICT (content): Merge conflict in CHANGELOG.md` — **FECHADO na rodada 2** (`86a443d`) |
| S1 | `[SUGESTÃO]` | `apps/api/tests/gate2-anti-forja.test.ts:16-34` (em `9115fc5`) | Teste de invariante **textual** (`toContain` sobre o YAML): prova o texto, não o comportamento | **FECHADO nesta rodada 3** (`6e15f60`) |
| S2 | `[SUGESTÃO]` | commit `9115fc5` (`refs t_37f37a63`) | Commit cita só o card Kanban, não a Issue `estudemarxismo/site#113` | **FECHADO nesta rodada 3** (`6e15f60`) |

### Rodada 2 — 2026-12-25 — head `86a443d` — `APROVADO` · 0 `[BLOQUEANTE]` · 0 `[ALTO]` · 0 `[MÉDIO]` · 2 `[SUGESTÃO]` (histórico)

| # | Severidade | Local (`Arquivo:linha`) | Achado | Evidência |
| :--- | :--- | :--- | :--- | :--- |
| — | — | — | **Nenhum achado novo** neste range: o merge `86a443d` fecha o M1 sem alterar o conteúdo aprovado na rodada 1 | `git diff ef307ac..86a443d`; `git merge-tree` exit 0; dry-run `--head 86a443d` exit 0 |
| S1 | `[SUGESTÃO]` (aberta em `86a443d`) | `apps/api/tests/gate2-anti-forja.test.ts:16-39` | como na rodada 1 (invariante textual) | corrigida em `6e15f60` (fora do range) — **fechada nesta rodada 3** |
| S2 | `[SUGESTÃO]` (aberta em `86a443d`) | commit `9115fc5` | como na rodada 1 (Issue só no corpo do PR) | corrigida em `6e15f60` (fora do range) — **fechada nesta rodada 3** |

**Rodada 2 — checks (histórico, head `86a443d`):** vitest 114/961, lint 0/46, typecheck ok, lint:md 100/0, check:exports-doc 637/94, build ok, bundle 453,30 kB, audit 0 high/critical, Semgrep 0, Trivy 0 (2 targets), Gitleaks 0 (1 commit + merge), CI 6 SUCCESS + GATE 2 FAIL por design (run `51880108689`).

### Rodada 3 — 2026-12-25 — head `6e15f60` — `APROVADO` · 0 `[BLOQUEANTE]` · 0 `[ALTO]` · 0 `[MÉDIO]` · 1 `[SUGESTÃO]` (S3 nova; S1/S2 fechadas)

| # | Severidade | Local (`Arquivo:linha`) | Achado | Evidência |
| :--- | :--- | :--- | :--- | :--- |
| — | — | — | **Nenhum achado novo `[BLOQUEANTE]`/`[ALTO]`/`[MÉDIO]`**: o delta `86a443d..6e15f60` só troca o teste textual pela prova comportamental e atualiza o runbook; o workflow anti-forja está inalterado | `git diff 86a443d..6e15f60`; suíte 114/961; mutação E-A/E-B |
| S3 | `[SUGESTÃO]` (nova) | `apps/api/tests/gate2-anti-forja.test.ts:123-137` × `.github/workflows/gate2-review.yml:36,50` | O teste comportamental injeta `GATE2_TARGET_REF=origin/main` **pelo próprio teste** (`runGateStep(repo, 'origin/main')`) e não lê o env do job no YAML; as asserções textuais da rodada 1 sobre `GATE2_TARGET_REF: origin/main` e `fetch-depth: 0` deixaram de existir. **Mutação:** trocar o env do job para `${{ github.event.pull_request.head.sha }}` ⇒ suíte segue **3 passed** (o gate real passaria a arquivar `scripts/` do head do PR = forja). Vetor **subsumido** pela dívida N3 (o **arquivo de workflow** vem do merge ref do PR em `pull_request`; cards `t_9c23e7de`/`t_56f9aaeb`) — por isso `[SUGESTÃO]`, não `[MÉDIO]`: não abre caminho de elevação além do já rastreado. **Sugestão:** em `gateStepRun()` ler `doc.jobs?.['gate2-parecer']?.env?.GATE2_TARGET_REF` e afirmar que é `origin/main`, usando-o como `targetRef` do `runGateStep`; idem `fetch-depth: 0` no step de checkout. | mutação de env (3 passed); `git show 6e15f60:.github/workflows/gate2-review.yml` (`:36,50`) |

**S1 — antes → depois:** antes (`9115fc5`): `toContain` sobre o texto do YAML (`expect(lines).not.toContain('node scripts/check-gate2-review.mjs')` etc.); reformat quebrava o teste e uma variante inline não era detectada. Depois (`6e15f60`): o teste parseia o YAML (`yaml@2.9.1`, já dep de runtime de `apps/api`), pega o `run` do passo (`:44-52`) e o executa num repo git temporário (`:123-137`), com sentinelas de exit 7 × exit 0; mutação do passo reprova E-A e E-B.

**S2 — antes → depois:** antes (`9115fc5`): `ci(gate2): executa o check do ref base, nunca da arvore do PR (anti-forja, refs t_37f37a63)`. Depois (`6e15f60`): `test(gate2): prova comportamental do anti-forja — executa o passo do ref base (refs estudemarxismo/site#113, refs t_8fbe4e4c)`; o runbook `:66-69` registra a convenção (Issue de origem + card).

## Fechados

| Achado | Commit | Evidência do fechamento |
| :--- | :--- | :--- |
| M1 `[MÉDIO]` (rodada 1, `t_10a6a8cb`) | `86a443dbaa65b812b889401a3df4cfc50b1671e9` | `git merge-tree --write-tree origin/main 86a443d` = exit 0; `git diff 9115fc5 86a443d -- <3 arquivos>` vazio; `git diff 9115fc5 86a443d -- CHANGELOG.md` = +4 (só `### Adicionado` da main); sem marcadores de conflito; `git diff --stat ef307ac..86a443d` = 4 arquivos (+91/−2); `9115fc5` ancestral de `86a443d` |
| S1 `[SUGESTÃO]` (rodada 1, `t_8fbe4e4c`) | `6e15f60c5a15e2964fb7952218d362162eb72146` | `apps/api/tests/gate2-anti-forja.test.ts` vira prova comportamental (E-A/E-B/E-C, 3 passed); **mutação** do passo para `node scripts/check-gate2-review.mjs` → 2 failed / 1 passed (E-A recebe `MARCADOR-ARVORE-DO-PR`, exit 0; E-B falha); reformat do YAML → 3 passed; `git diff 86a443d..6e15f60 --stat` = 2 arquivos (+192/−24) |
| S2 `[SUGESTÃO]` (rodada 1, `t_8fbe4e4c`) | `6e15f60c5a15e2964fb7952218d362162eb72146` | `git show -s --format=%s 6e15f60` cita `refs estudemarxismo/site#113` e `refs t_8fbe4e4c`; `docs/runbooks/gate2-review-check.md:66-69` registra a convenção |

## Pendências

| # | Severidade | Descrição | Card | Dono |
| :--- | :--- | :--- | :--- | :--- |
| S3 | `[SUGESTÃO]` | Teste comportamental não fixa o `GATE2_TARGET_REF` (nem `fetch-depth: 0`) do YAML: mutar o env do job para o head do PR deixa a suíte verde — sugerir ler `env.GATE2_TARGET_REF` de `gateStepRun()` e afirmar `origin/main` | `t_45dca0d3` (subsumido por `t_9c23e7de`) | `@infra` |
| N2 | `[MÉDIO]` (fora do diff) | Auto-parecer via `inPr`/`preferHead` no check (`cms`/`schemas`) | `t_3625ab93` | `@infra` |
| N3 | `[MÉDIO]` (fora do diff) | Definição do workflow vem do merge ref em `pull_request` | `t_9c23e7de` / `t_56f9aaeb` | `@infra` |

## LGPD

| # | Item | Resultado | Evidência / motivo do N/A |
| :--- | :--- | :--- | :--- |
| 1 | Base legal e finalidade | `N/A` | Sem tratamento novo de dado pessoal: o diff é CI/CD (workflow, teste, runbook, CHANGELOG) e o merge só carrega mudanças já revisadas da `main`. |
| 2 | Minimização | `N/A` | Nenhum dado novo coletado ou armazenado. |
| 3 | PII em logs/URLs/analytics | `OK` | A saída do gate lista caminhos `docs/reviews/*` e short SHAs; nenhum nome, e-mail, IP ou token. Fixtures do teste usam `gate2@test.local` (`gate2-fixture`) — sintético, TLD `.local`. |
| 4 | Dado de menor | `N/A` | `sem coleta de dado de menor no portal` — inalterado. |
| 5 | Retenção e descarte | `OK` | Repos sintéticos dos fixtures ficam em `mkdtemp` e são removidos no `afterAll` (`:139-147`); worktrees/probes do revisor ficam no scratch (fora do repo); `mktemp -d` no runner é efêmero. |
| 6 | Direitos do titular | `N/A` | Nenhum dado pessoal novo; direitos inalterados. |
| 7 | Fixtures e ambientes não-produção | `OK` | Teste cria repos git descartáveis com identidade sintética (`gate2@test.local`); probe do dry-run é worktree local em scratch; nenhum dado real; nenhuma credencial em evidência. |

## STRIDE

`risco_efetivo: alto` (endurecimento de gate de segurança que governa o merge na `main`; card de infra/CI, sem spec).

| Categoria | Ameaça | Mitigação verificada | Evidência (`path:line`) / teste | Situação |
| :--- | :--- | :--- | :--- | :--- |
| **S** — Falsificação | PR substitui `scripts/check-gate2-review.mjs` por `process.exit(0)` e fica verde sem parecer | O passo executa o script materializado do ref base (`origin/main`) num tmp; a árvore do PR é ignorada; `test -f` + `pipefail` | `workflows/gate2-review.yml:60-72`; E-A (`:150-166`) provado por mutação | **OK** |
| **T** — Adulteração | PR adultera o allowlist (`docs/release-paths.txt`) ou o próprio script para se auto-isentar | Allowlist é lida de `TARGET_REF` via `git show` no script; script do ref base; paths do diff são só leitura | `scripts/check-gate2-review.mjs` (loadAllowlist) na `main`; E-A | **OK** — ressalva S3 (o teste não fixa o env `GATE2_TARGET_REF` do YAML) |
| **R** — Repúdio | Não fica registrado qual script/ref julgou o PR | O passo imprime `GATE 2: executando o gate do ref base '<ref>' (<short-sha>) — árvore do PR ignorada.` no log; o `GITHUB_STEP_SUMMARY` lista os candidatos | log CI run `51881523945`; dry-run desta rodada | **OK** |
| **I** — Vazamento | A mudança passa a expor segredo/dado | Diff sem segredo (Gitleaks 0 no delta e no range); saída só caminhos e SHAs; fixtures sem dado real; sem nova permissão (`contents: read`, `pull-requests: read`) | Gitleaks 8.30.1; `git diff ef307ac..6e15f60` | **OK** |
| **D** — Negação de serviço | O teste cria repos/commits temporários e spawna bash; o passo `git archive`/`tar` de `scripts/` encarece o job | 3 casos locais (2,1 s); `git init` em tmpdir; `timeout-minutes: 5` inalterado; CI GATE 2 5–10 s | vitest 2,12 s; CI `51881523945` | **OK** |
| **E** — Elevação de privilégio | Gate tornar-se bypassável e liberar merge sem revisão | Script do ref base + fail-closed; o gate descarta candidato cujo drift pós-review toca código; resíduos (workflow do merge ref / auto-parecer / env do job) rastreados fora do diff | dry-run `--head 6e15f60` (0) × `--target origin/main` (1); N2/N3/S3 | **OK** — ressalvas S3/N2/N3 documentadas |

## Não verificado neste range

- **Mitigação plena do arquivo de workflow (`pull_request_target`) e remoção de `inPr`/`preferHead`:** fora deste diff (`t_9c23e7de`/`t_56f9aaeb`; `t_3625ab93`).
- **`schemas#24` no head `1e41f03`:** coberto pelo parecer irmão `gate2-anti-forja-schemas-review.md` (rodada 2, mesmo card `t_8d6ec4eb`).
- **Re-disparo do `GATE 2` do #234:** feito após o merge deste parecer na `main` — `gh run rerun 51881523945` (o `GATE 2` só dispara em evento de PR ou rerun; o `GATE 2` do #236 não dispara com push na base).

## Checklist de release

- [x] Diff = 3 commits em `infra/gate2-anti-forja-t_37f37a63` (`9115fc5` + merge `86a443d` + `6e15f60`); sem `package.json`/lock (sem bump — `ci`).
- [x] `CHANGELOG.md` `[Unreleased]` › `Segurança` preenchido e `### Adicionado` da `main` preservado (união sem marcadores).
- [x] CI do head `6e15f60`: 6 SUCCESS + `GATE 2` FAIL por design.
- [x] Merge **squash** na `main` (GATE 2 do PO); rollback: `git revert <squash>` em PR de revert com `Refs #113` (o diff não toca runtime).
- [x] Condições de merge: (1) este parecer (PR docs-only **#236**, atualizado nesta rodada) entra na `main`; (2) re-disparar o `GATE 2` do #234 (`gh run rerun 51881523945`) → deve ficar **PASS**; (3) não aplicar `gate2-exempt`; (4) squash no merge do PR de código.
- [x] Pós-merge: executar `t_3625ab93` (inPr/preferHead) e acompanhar `t_9c23e7de`/`t_56f9aaeb`; card da S3 aberto (`t_45dca0d3`).

## Referências

- Card `t_8d6ec4eb` (rodada 3) · rodada 2: `t_9f137cb0` · rodada 1: `t_a779790e` · S1/S2: `t_8fbe4e4c` · implementação `t_37f37a63` · merge da main `t_10a6a8cb` · Issue `estudemarxismo/site#113` · PR `estudemarxismo/cms#234` (head congelado `6e15f60`)
- Parecer irmão: [`gate2-anti-forja-schemas-review.md`](./gate2-anti-forja-schemas-review.md) (PR `estudemarxismo/schemas#24`, rodada 2, head `1e41f03`)
- `docs/runbooks/gate2-review-check.md` · `.github/workflows/gate2-review.yml` · `scripts/check-gate2-review.mjs` · `CHANGELOG.md`
- Ruleset `protege-main` (`id 30055286`): `GATE 2 — parecer @sec` em `required_status_checks`; bypass `OrganizationAdmin` e a integração GitHub App do CMS
- Evidência de repro do revisor (scratch, fora do repo): `rev-234r3-semgrep.json`, `rev-234r3-semgrep-files.json`, `rev-234r3-trivy.json`, `rev-234r3-gitleaks-delta.json`, `rev-234r3-gitleaks.json`; worktrees `rev-234r3-mut-cms` (mutações) e `wt-docs` (dry-run)
