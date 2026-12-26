---
feature: gate2-anti-forja-cms
issue: "#113"
pr: "#234"
range: ef307acf299f8569609d91a27e2c5008a51818ee..86a443dbaa65b812b889401a3df4cfc50b1671e9
head: 86a443dbaa65b812b889401a3df4cfc50b1671e9
reviewed_at: 2026-12-25T23:45:00-03:00
verdict: APROVADO
rounds: 2
risco_efetivo: alto
findings:
  bloqueante: 0
  alto: 0
  medio: 0
  sugestao: 2
checks:
  tests: PASS
  lint: PASS
  semgrep: PASS
  trivy: PASS
  gitleaks: PASS
fechados:
  - achado: "M1 [MÉDIO] (rodada 1, card t_10a6a8cb) — PR #234 CONFLICTING/DIRTY contra a main (conflito em CHANGELOG.md)"
    commit: 86a443dbaa65b812b889401a3df4cfc50b1671e9
    teste: "git merge-tree --write-tree origin/main 86a443d = exit 0 (limpo); 3 arquivos do PR idênticos a 9115fc5; CHANGELOG = união (### Adicionado da main + ### Segurança do PR) sem marcadores; git diff ef307ac..86a443d = só os 4 arquivos do PR (+91/−2); check-runs do head: 6 SUCCESS + GATE 2 FAIL por design"
---

# Review `@sec` — `gate2-anti-forja` (cms) — PR #234

- **Card:** `t_9f137cb0` (rodada 2; implementação `t_37f37a63`; merge da main `t_10a6a8cb`, `@infra`) · **Issue:** `estudemarxismo/site#113` · **PR:** `estudemarxismo/cms#234` (`main` ← `infra/gate2-anti-forja-t_37f37a63`)
- **Head congelado:** `86a443dbaa65b812b889401a3df4cfc50b1671e9` (`Merge origin/main into infra/gate2-anti-forja-t_37f37a63`; pais `9115fc5` + `ef307ac`)
- **Base do commit / merge-base:** `ef307acf299f8569609d91a27e2c5008a51818ee` (`baseRefOid` do PR)
- **Range congelado:** `ef307acf299f8569609d91a27e2c5008a51818ee..86a443dbaa65b812b889401a3df4cfc50b1671e9` — **2 commits** (`9115fc5` + merge `86a443d`), **4 arquivos**, +91/−2 (diff de conteúdo idêntico ao da rodada 1)
- **Revisor:** @sec (AppSec + QA) · **Rodada:** 2 · **Data:** 25/12/2026
- **Veredito:** **`APROVADO`** para o range congelado — 0 `[BLOQUEANTE]`, 0 `[ALTO]`, 0 `[MÉDIO]` (M1 fechado) e 2 `[SUGESTÃO]` (S1/S2 seguem abertas neste range; resolvidas fora dele em `6e15f60` — ver Estado do PR).
- **Estado do PR no veredito:** OPEN; `baseRefOid=ef307ac` (`origin/main`); `mergeable=MERGEABLE` / `mergeStateStatus=BLOCKED` (só checks). **O head mudou depois do handoff desta rodada:** `gh pr view 234 --json headRefOid` → **`6e15f60c5a15e2964fb7952218d362162eb72146`** (`test(gate2): prova comportamental do anti-forja…`, card `t_8fbe4e4c`, filho de `86a443d`). Drift `86a443d..6e15f60` = `apps/api/tests/gate2-anti-forja.test.ts` (+176/−23) e `docs/runbooks/gate2-review-check.md` (+16/−1) — **toca código** (fora de `docs/**` e `CHANGELOG.md`), então o GATE 2 **descarta este candidato** com `drift pós-review toca código: apps/api/tests/gate2-anti-forja.test.ts` (dry-run abaixo). **Este parecer não fecha o GATE 2 do #234 no head atual**; quem fecha é a rodada do head `6e15f60` (card `t_8d6ec4eb`, `ready`, `@sec`). O `estudemarxismo/schemas#24` também andou (`6678ddf` → `1e41f03`; GATE 2 FAIL por falta de parecer para o novo head) — o parecer irmão `gate2-anti-forja-schemas-review.md` segue rodada 1 e entra na mesma rodada do `t_8d6ec4eb`.

## Resumo executivo

A rodada 2 cobre apenas o **fechamento do M1** (conflito do PR com a `main`): `git merge origin/main` (`ef307ac`) na branch `infra/gate2-anti-forja-t_37f37a63`, formando o merge commit `86a443d` com pais `9115fc5` + `ef307ac`, e o conflito de `CHANGELOG.md` resolvido por **união**. O diff de conteúdo do PR não mudou: os 4 arquivos seguem exatamente o que foi aprovado na rodada 1 (workflow anti-forja, teste de invariante, runbook e a entrada `Segurança` do CHANGELOG).

**Verificado por reprodução própria (não pelo relato do autor):**

- `git diff --stat ef307ac..86a443d` = **exatamente os 4 arquivos do PR** (+91/−2) — nada da `main` foi revertido ou alterado.
- `git diff 9115fc5 86a443d -- .github/workflows/gate2-review.yml apps/api/tests/gate2-anti-forja.test.ts docs/runbooks/gate2-review-check.md` = **vazio** (os 3 arquivos não-CHANGELOG são byte-idênticos a `9115fc5`).
- `git diff 9115fc5 86a443d -- CHANGELOG.md` = **+4 linhas**: apenas o bloco `### Adicionado` vindo da `main` (#232); o bloco `### Segurança` do PR está intacto; **sem marcadores de conflito** (`<<<<<<<`/`=======`/`>>>>>>>` ausentes); ordem `### Adicionado` → `### Segurança` (Keep a Changelog).
- `git merge-base --is-ancestor 9115fc5 86a443d` = **true** e `git rev-list --parents -n 1 86a443d` = `9115fc5 ef307ac` — merge real, **sem force-push**.
- `git merge-tree --write-tree origin/main 86a443d` = **exit 0** (limpo) — o `CONFLICT (content)` em `CHANGELOG.md` que definia o M1 não existe mais.
- `git diff --stat 9115fc5..86a443d` = 11 arquivos: o merge carrega a `main` (#232/#233, já revisados e mergeados); a única resolução manual foi a união do `CHANGELOG.md`.
- Checks do revisor no `86a443d` (worktree descartável, `node_modules` junctionado do mesmo commit/lock): testes **114 arquivos / 961 testes**, lint 0 erros, typecheck/typecheck:e2e exit 0, lint:md 100/0, `check:exports-doc` 637/94, build exit 0, bundle 453,30 kB (orçamento 460), `npm audit --audit-level=high` exit 0, Semgrep 0 findings, Trivy 0 findings (2 targets), Gitleaks 0 leaks (range + merge commit).
- CI do head `86a443d` (`gh api …/check-runs`): **6 SUCCESS** (`Supply-chain…`, `E2E editorial`, `Autodoc`, `Semgrep`, `Trivy`, `Gitleaks`) + **1 FAILURE por design** (`GATE 2 — parecer @sec`, run `51880108689` — é este parecer que o fecha, se o head ainda fosse `86a443d`).
- Dry-run do gate com este parecer em `--target`: `--head 86a443d` → **exit 0** (`head 86a443d… = head do PR`); `--head 6e15f60` (head atual) → **exit 1** com `drift pós-review toca código: apps/api/tests/gate2-anti-forja.test.ts` — o gate **não** casa por engano com o head atual.

Nenhum achado novo `[BLOQUEANTE]`/`[ALTO]`/`[MÉDIO]` neste range. Nenhum segredo, nenhum dado pessoal, nenhuma dependência nova (`package.json`/lock intocados entre `9115fc5` e `86a443d`). As 2 `[SUGESTÃO]` abertas (S1/S2) são as da rodada 1 e foram endereçadas **fora** deste range pelo commit `6e15f60` (card `t_8fbe4e4c`); a confirmação por comportamento/fechamento é da rodada que cobre `6e15f60` (`t_8d6ec4eb`).

## Escopo do diff (`ef307ac..86a443d`: 2 commits, 4 arquivos, +91/−2)

| Arquivo | Δ | O que muda (idêntico à rodada 1) |
| :--- | :--- | :--- |
| `.github/workflows/gate2-review.yml` | +21/−2 | passo do gate renomeado para `Gate — parecer do @sec (scripts do ref base — anti-forja)` e reescrito com `set -euo pipefail`, `rev-parse --verify`, `mktemp -d`, `git archive … scripts`, `test -f`, `node "$gate_tmp/scripts/check-gate2-review.mjs"` (`:52-72`); env `GATE2_TARGET_REF: origin/main` já existia (`:36`) |
| `apps/api/tests/gate2-anti-forja.test.ts` | +36 | invariante textual (lê o YAML e proíbe `node scripts/check-gate2-review.mjs`; exige `GATE2_TARGET_REF: origin/main`, `set -euo pipefail`, `git rev-parse --verify "${ref}^{commit}"`, `git archive --format=tar "$ref" scripts`, `test -f`, `node "$gate_tmp/scripts/check-gate2-review.mjs"` e `fetch-depth: 0`) |
| `docs/runbooks/gate2-review-check.md` | +30 | §`Anti-forja — de onde o gate roda` (`:39-55`) + dois bullets em §`Limites conhecidos` (`:88-105`): workflow do merge ref e auto-parecer |
| `CHANGELOG.md` | +4 | `[Unreleased]` › `### Segurança` (`:42-44`), com `### Adicionado` da `main` acima (`:40-41`) — união do merge |

**Escopo cirúrgico:** o range contra a `main` são os mesmos 4 arquivos do card; o merge não tocou código da `main`; única resolução manual = união do CHANGELOG (pedida pelo M1). Sem `package.json`/lock, sem `.npmrc`, sem `scripts/**`, sem workflow novo.

## Contrato × card (`t_9f137cb0` + `t_10a6a8cb`)

| Pede | Verificado no head | Situação |
| :--- | :--- | :--- |
| `git merge origin/main` na branch, sem force-push | merge commit `86a443d` com pais `9115fc5` + `ef307ac`; `9115fc5` é ancestral de `86a443d` | OK |
| Conflito de `CHANGELOG.md` resolvido por união (`### Adicionado` + `### Segurança`) | `git show 86a443d:CHANGELOG.md` (`:40-48`); sem marcadores de conflito | OK |
| 3 arquivos do PR preservados idênticos a `9115fc5` | `git diff 9115fc5 86a443d -- <3 arquivos>` vazio | OK |
| `CHANGELOG.md` só ganhou o bloco da `main` | `git diff 9115fc5 86a443d -- CHANGELOG.md` = +4 linhas | OK |
| `git diff --stat origin/main..HEAD` = 4 arquivos (91+/2−) | `git diff --shortstat ef307ac..86a443d` = `4 files changed, 91 insertions(+), 2 deletions(-)` | OK |
| Nada da `main` revertido | `git diff --stat ef307ac..86a443d` = só os 4 arquivos do PR | OK |
| CI no head novo: CI + Security success; GATE 2 FAIL por design | check-runs de `86a443d`: 6 SUCCESS + GATE 2 FAILURE (run `51880108689`) | OK |
| `schemas#24` não é afetado (head `6678ddf` já aprovado) | **não se confirmou no veredito:** head `1e41f03` (`6678ddf` → `1e41f03`), GATE 2 FAIL — sem parecer cobrindo o novo head | registrado; entra em `t_8d6ec4eb` |

## Checks determinísticos

Ambiente do revisor: Windows 11 (Git Bash), `git 2.56.1.windows.1`, `node v26.15.1`, `npm 11.6.2`. Worktree descartável `t_9f137cb0/wt-cms` (detached em `86a443d`; `node_modules` = junction do worktree `t_37f37a63/wt-cms` — `git diff 9115fc5 86a443d -- package.json package-lock.json apps/*/package.json` vazio, mesmo lock). Working tree do clone canônico intocado.

| Check | Comando · versão | Saída (exit · contagem) | SHA |
| :--- | :--- | :--- | :--- |
| Testes | `VITEST_MAX_WORKERS=4 npx vitest run` · vitest 4.1.12 | exit 0 · **114 arquivos / 961 testes passed** (50,31 s) | `86a443d` |
| Teste anti-forja | `npx vitest run apps/api/tests/gate2-anti-forja.test.ts` | exit 0 · **1 arquivo / 3 passed** (264 ms) | `86a443d` |
| Lint | `npm run lint` · eslint 9 | exit 0 · **0 erros / 46 warnings** (pré-existentes) | `86a443d` |
| Typecheck | `npm run typecheck` e `npm run typecheck:e2e` | exit 0 / exit 0 | `86a443d` |
| Markdown | `npm run lint:md` · markdownlint-cli2 0.24.2 | exit 0 · **100 arquivos · 0 issues** | `86a443d` |
| TSDoc | `npm run check:exports-doc` | exit 0 · **637 exports / 94 arquivos** documentados | `86a443d` |
| Build | `npm run build` (api + web) | exit 0 · Vite built | `86a443d` |
| Bundle budget | `npm run check:bundle` | exit 0 · **453,30 kB bruto / 133,57 kB gzip** (orçamento 460/140) | `86a443d` |
| `npm audit` | `npm audit --audit-level=high` | exit 0 · **0 high/critical** (2 moderate pré-existentes: `minimatch`, `typedoc` — dev) | `86a443d` |
| Semgrep | `semgrep scan --json --metrics=off --config p/default --config p/secrets --config p/owasp-top-ten --config p/typescript --baseline-commit ef307ac` · **1.190.0** | exit 0 · **89 regras em 3 arquivos · 0 findings · 0 errors** | `86a443d` |
| Trivy | `trivy fs --scanners vuln,secret,misconfig --severity CRITICAL,HIGH --exit-code 1 --format json` · **0.77.0** · DB `2026-12-25T19:14:42Z` | exit 0 · **Results 2 targets** (`package-lock.json` lang-pkgs npm; `Dockerfile` config) · **0 vulns / 0 segredos / 0 misconfigs** | `86a443d` |
| Gitleaks | `gitleaks detect --config .gitleaks.toml --redact --log-opts=ef307ac..86a443d` · **8.30.1** | exit 0 · **1 commit (9115fc5) · 6,11 KB · no leaks** (o merge commit é pulado pelo `--log-opts`: `git show 86a443d` por `gitleaks stdin` → 3,89 KB, no leaks) | `86a443d` |
| CI do head | `gh api repos/estudemarxismo/cms/commits/86a443d/check-runs` | **6 SUCCESS** + **1 FAILURE por design** (`GATE 2`, run `51880108689`) | `86a443d` |
| Dry-run do gate — head congelado | `node scripts/check-gate2-review.mjs --repo estudemarxismo/cms --pr 234 --base ef307ac --head 86a443d --author opedropontes --mode enforce --target <probe>` | **exit 0** · `✅ Parecer APROVADO localizado — docs/reviews/gate2-anti-forja-cms-review.md (head 86a443d… = head do PR)` | probe |
| Dry-run do gate — head atual | idem, `--head 6e15f60` | **exit 1** · `❌ Sem parecer APROVADO cobrindo este head` · `drift pós-review toca código: apps/api/tests/gate2-anti-forja.test.ts` | probe |
| Merge-tree `origin/main` × head | `git merge-tree --write-tree ef307ac 86a443d` | **exit 0** (limpo — M1 fechado) | `ef307ac` |

**Reprodução do dry-run do gate:** clone descartável do repo canônico em scratch (`rev-234r2-gate`), `origin/main` = `ef307ac`, branch `probe` = `origin/main` + este arquivo (`docs/reviews/gate2-anti-forja-cms-review.md`) + a linha atualizada do índice; `scripts/check-gate2-review.mjs` é o da `main` (`ef307ac`, executa `git ls-tree`/`git show` em `TARGET_REF` = `probe`). A prova cobre o comportamento do gate com o parecer na base: `head=86a443d` casa; `head=6e15f60` é descartado pelo drift de código.

## Rodadas

### Rodada 1 — 2026-12-25 — `APROVADO` · 0 `[BLOQUEANTE]` · 0 `[ALTO]` · 1 `[MÉDIO]` · 2 `[SUGESTÃO]` (head `9115fc5`, histórico)

| # | Severidade | Local (`Arquivo:linha`) | Achado | Evidência |
| :--- | :--- | :--- | :--- | :--- |
| M1 | `[MÉDIO]` | processo — PR #234 × `origin/main` | PR `CONFLICTING`/`DIRTY`: `git merge-tree --write-tree origin/main 9115fc5` acusava `CONFLICT (content)` em `CHANGELOG.md` (entrada `[Unreleased] › Segurança` × entrada do `#232`); PR `DIRTY` não roda workflows `pull_request` | `gh pr view 234 --json mergeable,mergeStateStatus` → `CONFLICTING`/`DIRTY`; `git merge-tree` → `CONFLICT (content): Merge conflict in CHANGELOG.md` — **FECHADO nesta rodada 2** (`86a443d`) |
| S1 | `[SUGESTÃO]` | `apps/api/tests/gate2-anti-forja.test.ts:16-34` (em `9115fc5`) | Teste de invariante **textual** (`toContain` sobre o YAML): prova o texto, não o comportamento; variante do bypass (`run:` inline) não é detectada | **em aberto neste range**; endereçado fora dele em `6e15f60` (`t_8fbe4e4c`) — confirmação em `t_8d6ec4eb` |
| S2 | `[SUGESTÃO]` | commit `9115fc5` (`refs t_37f37a63`) | Commit cita só o card Kanban, não a Issue `estudemarxismo/site#113` (regra do PO) | **em aberto neste range**; endereçado fora dele em `6e15f60` (`t_8fbe4e4c`) |

### Rodada 2 — 2026-12-25 — head `86a443d` — `APROVADO` · 0 `[BLOQUEANTE]` · 0 `[ALTO]` · 0 `[MÉDIO]` · 2 `[SUGESTÃO]` (abertas em `86a443d`)

| # | Severidade | Local (`Arquivo:linha`) | Achado | Evidência |
| :--- | :--- | :--- | :--- | :--- |
| — | — | — | **Nenhum achado novo `[BLOQUEANTE]`/`[ALTO]`/`[MÉDIO]`** neste range: o merge resolve o M1 sem alterar o conteúdo aprovado na rodada 1 | `git diff ef307ac..86a443d`; `git diff 9115fc5 86a443d`; dry-run do gate |
| S1 | `[SUGESTÃO]` (aberta em `86a443d`) | `apps/api/tests/gate2-anti-forja.test.ts:16-39` | como na rodada 1 (invariante textual) | corrigida **fora do range** em `6e15f60` (`t_8fbe4e4c`); confirmação por mutação em `t_8d6ec4eb` |
| S2 | `[SUGESTÃO]` (aberta em `86a443d`) | commit `9115fc5` | como na rodada 1 (Issue só no corpo do PR) | corrigida **fora do range** em `6e15f60` (`t_8fbe4e4c`) |

**M1 — antes → depois:** antes (`9115fc5` × `origin/main` `ef307ac`): `mergeable=CONFLICTING`, `mergeStateStatus=DIRTY`, `git merge-tree` acusa `CONFLICT (content)` em `CHANGELOG.md`, e um push novo a partir de `DIRTY` ficaria sem CI. Depois (`86a443d`): `mergeable=MERGEABLE`, `merge-tree` exit 0, CI de `pull_request` rodou (runs `51880108652`/`51880108798`/`51880108689`) com 6 SUCCESS + GATE 2 FAIL por design; conflito resolvido por união (as duas seções preservadas, sem marcadores).

**Nota de processo (não é achado do diff):** o head avançou para `6e15f60` durante a revisão (push do card `t_8fbe4e4c`, filho de `86a443d`; drift de código em `apps/api/tests/gate2-anti-forja.test.ts` e de doc em `docs/runbooks/gate2-review-check.md`). O veredito desta rodada vale para o range congelado `ef307ac..86a443d` e **não** é ampliado; o head `6e15f60` é o objeto do card `t_8d6ec4eb`.

## Fechados

| Achado | Commit | Evidência do fechamento |
| :--- | :--- | :--- |
| M1 `[MÉDIO]` (rodada 1, `t_10a6a8cb`) | `86a443dbaa65b812b889401a3df4cfc50b1671e9` | `git merge-tree --write-tree origin/main 86a443d` = exit 0; `git diff 9115fc5 86a443d -- <3 arquivos>` vazio; `git diff 9115fc5 86a443d -- CHANGELOG.md` = +4 (só `### Adicionado` da main); sem marcadores de conflito; `git diff --stat ef307ac..86a443d` = 4 arquivos (+91/−2); `9115fc5` ancestral de `86a443d`; `gh api …/commits/86a443d/check-runs` = 6 SUCCESS + GATE 2 FAIL por design |

## Pendências

| # | Severidade | Descrição | Card | Dono |
| :--- | :--- | :--- | :--- | :--- |
| S1 | `[SUGESTÃO]` | Teste de invariante textual (YAML) — trocar por prova comportamental do passo (repo git temporário) ou parsear o YAML | `t_8fbe4e4c` (**done** — commit `6e15f60`, fora deste range); confirmação por mutação na rodada de `t_8d6ec4eb` | `@infra` / `@sec` |
| S2 | `[SUGESTÃO]` | Commits do #234/#24 citam só o card kanban; referenciar a Issue `estudemarxismo/site#113` | `t_8fbe4e4c` (**done** — `6e15f60`, fora deste range) | `@infra` |
| — | nota de processo | Head mudou para `6e15f60` durante a revisão (drift de código) — este parecer não fecha o GATE 2 do head atual; rodada do `6e15f60` (e do `schemas#24` `1e41f03`) pendente | `t_8d6ec4eb` (`ready`, `@sec`) | `@sec` |
| N2 | `[MÉDIO]` (fora do diff) | Auto-parecer via `inPr`/`preferHead` no check (`cms`/`schemas`) | `t_3625ab93` | `@infra` |
| N3 | `[MÉDIO]` (fora do diff) | Definição do workflow vem do merge ref em `pull_request` | `t_9c23e7de` / `t_56f9aaeb` | `@infra` |

## LGPD

| # | Item | Resultado | Evidência / motivo do N/A |
| :--- | :--- | :--- | :--- |
| 1 | Base legal e finalidade | `N/A` | Sem tratamento novo de dado pessoal: o diff é CI/CD (workflow, teste, runbook, CHANGELOG) e o merge só carrega mudanças já revisadas da `main`. |
| 2 | Minimização | `N/A` | Nenhum dado novo coletado ou armazenado. |
| 3 | PII em logs/URLs/analytics | `OK` | A saída do gate lista caminhos `docs/reviews/*` e short SHAs; nenhum nome, e-mail, IP ou token. `GITHUB_STEP_SUMMARY` inalterado no formato. |
| 4 | Dado de menor | `N/A` | `sem coleta de dado de menor no portal` — inalterado. |
| 5 | Retenção e descarte | `OK` | Worktrees/probes do revisor ficam no scratch (fora do repo); `mktemp -d` no runner é efêmero. |
| 6 | Direitos do titular | `N/A` | Nenhum dado pessoal novo; direitos inalterados. |
| 7 | Fixtures e ambientes não-produção | `OK` | Probe do dry-run é clone local em scratch; nenhum dado real; nenhuma credencial em evidência. |

## STRIDE

`risco_efetivo: alto` (endurecimento de gate de segurança que governa o merge na `main`; card de infra/CI, sem spec).

| Categoria | Ameaça | Mitigação verificada | Evidência (`path:line`) / teste | Situação |
| :--- | :--- | :--- | :--- | :--- |
| **S** — Falsificação | PR substitui `scripts/check-gate2-review.mjs` por `process.exit(0)` e fica verde sem parecer | O passo executa o script materializado do ref base (`origin/main`) num tmp; a árvore do PR é ignorada; `test -f` + `pipefail` | `workflows/gate2-review.yml:61-72`; E-A da rodada 1 (0 → 1) | **OK** |
| **T** — Adulteração | PR adultera o allowlist (`docs/release-paths.txt`) ou o próprio script para se auto-isentar | Allowlist é lida de `TARGET_REF` via `git show` no script; script do ref base; paths do diff são só leitura | `scripts/check-gate2-review.mjs` (loadAllowlist) na `main`; E-A | **OK** |
| **R** — Repúdio | Não fica registrado qual script/ref julgou o PR | O passo imprime `GATE 2: executando o gate do ref base '<ref>' (<short-sha>) — árvore do PR ignorada.` no log; o `GITHUB_STEP_SUMMARY` lista os candidatos | log CI run `51880108689`; dry-run desta rodada | **OK** — ressalva S1 (teste textual; corrigido fora do range em `6e15f60`) |
| **I** — Vazamento | A mudança passa a expor segredo/dado | Diff sem segredo (Gitleaks 0 no range e no merge); saída só caminhos e SHAs; sem nova permissão (`contents: read`, `pull-requests: read`) | Gitleaks 8.30.1 (1 commit + merge, no leaks); `git diff ef307ac..86a443d` | **OK** |
| **D** — Negação de serviço | `git archive`/`tar` de `scripts/` ou o scan de pareceres encarece o job | `scripts/` tem 10 arquivos; `timeout-minutes: 5` inalterado; execução local ~1 s; CI 5–10 s | dry-run; CI GATE 2 (runs `51880108689`, `51881523945`) | **OK** |
| **E** — Elevação de privilégio | Gate tornar-se bypassável e liberar merge sem revisão | Script do ref base + fail-closed; o gate descarta candidato cujo drift pós-review toca código (dry-run `--head 6e15f60` → exit 1); resíduos (workflow do merge ref / auto-parecer) rastreados fora do diff | dry-run `--head 86a443d` (0) × `--head 6e15f60` (1); N2/N3 | **OK** — ressalvas N2/N3 documentadas |

## Não verificado neste range

- **Head `6e15f60` (drift pós-review):** `apps/api/tests/gate2-anti-forja.test.ts` (+176/−23) e `docs/runbooks/gate2-review-check.md` (+16/−1) — objeto do card `t_8d6ec4eb`; este parecer não o cobre (o gate o descarta).
- **`schemas#24` no head `1e41f03`:** o parecer irmão `gate2-anti-forja-schemas-review.md` segue rodada 1 (`6678ddf`); o novo head entra em `t_8d6ec4eb`.
- **Re-disparo do `GATE 2` do #234 após o merge na `main`:** com o head atual (`6e15f60`) o check continua **FAIL** (drift de código — não é regressão); só fica **PASS** depois de o parecer que cobre `6e15f60` entrar na `main` (rodada `t_8d6ec4eb`) e o check ser re-disparado. O workflow dispara em `opened`/`synchronize`/`reopened`/`ready_for_review`/`labeled`/`unlabeled`/`edited` — re-disparar via `gh run rerun` ou evento `edited` depois disso.
- **Mitigação plena do arquivo de workflow (`pull_request_target`) e remoção de `inPr`/`preferHead`:** fora deste diff (`t_9c23e7de`/`t_56f9aaeb`; `t_3625ab93`).
- **Revisão do #235** (irmão `ci/gate2-base-ref-t_3625ab93`, head `ff80e07`): card `t_0a608b1c`.

## Checklist de release

- [x] Diff = 2 commits em `infra/gate2-anti-forja-t_37f37a63` (`9115fc5` + merge `86a443d`); sem `package.json`/lock (sem bump — `ci`).
- [x] `CHANGELOG.md` `[Unreleased]` › `Segurança` preenchido e `### Adicionado` da `main` preservado (união sem marcadores).
- [x] CI do head `86a443d`: 6 SUCCESS + `GATE 2` FAIL por design.
- [x] Merge **squash** na `main` (GATE 2 do PO); rollback: `git revert <squash>` em PR de revert com `Refs #113` (o diff não toca runtime).
- [x] Condições de merge: (1) este parecer (PR docs-only **#236**, atualizado nesta rodada) entra na `main`; (2) a rodada do head vigente `6e15f60`/`1e41f03` (`t_8d6ec4eb`) entra na `main`; (3) **só então** re-disparar o `GATE 2` do #234 (e do `schemas#24`) → deve ficar **PASS**; (4) não aplicar `gate2-exempt`; (5) squash no merge.
- [x] Pós-merge: executar `t_3625ab93` (inPr/preferHead) e acompanhar `t_9c23e7de`/`t_56f9aaeb`.

## Referências

- Card `t_9f137cb0` (rodada 2) · rodada anterior: card `t_a779790e` (rodada 1) · implementação `t_37f37a63` · merge da main `t_10a6a8cb` · Issue `estudemarxismo/site#113` · PR `estudemarxismo/cms#234` (head congelado `86a443d`; head atual `6e15f60`)
- Parecer irmão: [`gate2-anti-forja-schemas-review.md`](./gate2-anti-forja-schemas-review.md) (PR `estudemarxismo/schemas#24`, rodada 1 head `6678ddf`; head atual `1e41f03`)
- `docs/runbooks/gate2-review-check.md` · `.github/workflows/gate2-review.yml` · `scripts/check-gate2-review.mjs` · `CHANGELOG.md`
- Ruleset `protege-main` (`id 30055286`): `GATE 2 — parecer @sec` em `required_status_checks`; bypass `OrganizationAdmin` e a integração GitHub App do CMS
- Evidência de repro do revisor (scratch, fora do repo): `rev-234r2-semgrep.json`, `rev-234r2-trivy.json`, `rev-234r2-gitleaks.json`, probe do dry-run em `rev-234r2-gate`
