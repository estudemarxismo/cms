---
feature: gate2-anti-forja-schemas
issue: "#113"
cross_repo: "estudemarxismo/schemas#24"
range: 46530b901d462d4e31da037354342e659ed6b998..1e41f03bf82c05e2a1fd4dadc701b9ca13f1c031
head: 1e41f03bf82c05e2a1fd4dadc701b9ca13f1c031
reviewed_at: 2026-12-25T23:58:00-03:00
verdict: APROVADO
rounds: 2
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
    commit: 1e41f03bf82c05e2a1fd4dadc701b9ca13f1c031
    teste: "tests/infra-config.test.ts vira prova comportamental (parseia o workflow, extrai o run do passo e o executa em repo git temporário: E-A/E-B/E-C); mutação do passo para o script da árvore do PR ⇒ 2 failed | 1 passed (E-A recebe MARCADOR-ARVORE-DO-PR, exit 0); reformat do YAML ⇒ 3 passed"
  - achado: "S2 [SUGESTÃO] (rodada 1) — commit citava só o card kanban, sem a Issue estudemarxismo/site#113"
    commit: 1e41f03bf82c05e2a1fd4dadc701b9ca13f1c031
    teste: "git show -s --format=%s 1e41f03 = test(gate2): prova comportamental do anti-forja — executa o passo do ref base (refs estudemarxismo/site#113, refs t_8fbe4e4c); runbook §Anti-forja registra a convenção de commit"
---

# Review `@sec` — `gate2-anti-forja` (schemas) — PR #24

> **Cross-repo (D2 do PO, 26/12/2026):** o `estudemarxismo/schemas` não hospeda `docs/reviews/`; este parecer vive no irmão `cms` e declara `cross_repo: "estudemarxismo/schemas#24"` com `head:` = SHAs do PR do `schemas` (convenção do `docs/runbooks/gate2-review-check.md` do `schemas`, §Modo cross-repo).

- **Card:** `t_8d6ec4eb` (rodada 2; S1/S2 `t_8fbe4e4c`; implementação `t_37f37a63`) · **Issue:** `estudemarxismo/site#113` · **PR:** `estudemarxismo/schemas#24` (`main` ← `infra/gate2-anti-forja-t_37f37a63`)
- **Head congelado:** `1e41f03bf82c05e2a1fd4dadc701b9ca13f1c031` (`test(gate2): prova comportamental do anti-forja — executa o passo do ref base (refs estudemarxismo/site#113, refs t_8fbe4e4c)`, filho de `6678ddf`)
- **Base do commit / merge-base:** `46530b901d462d4e31da037354342e659ed6b998` (`= origin/main`, `baseRefOid` do PR)
- **Range congelado:** `46530b901d462d4e31da037354342e659ed6b998..1e41f03bf82c05e2a1fd4dadc701b9ca13f1c031` — **2 commits** (`6678ddf` + `1e41f03`), **6 arquivos**, +257/−2. Delta desta rodada desde a rodada 1: `6678ddf..1e41f03` = **4 arquivos**, +193/−24 (`tests/infra-config.test.ts` reescrito; `docs/runbooks/gate2-review-check.md` +16/−1; `package.json` +1; `package-lock.json` +1).
- **Revisor:** @sec (AppSec + QA) · **Rodada:** 2 · **Data:** 25/12/2026
- **Veredito:** **`APROVADO`** para o range congelado — 0 `[BLOQUEANTE]`, 0 `[ALTO]`, 0 `[MÉDIO]` e 1 `[SUGESTÃO]` (S3, nova); **S1 e S2 fechadas** em `1e41f03`.
- **Estado do PR no veredito:** OPEN; `headRefOid=1e41f03`, `baseRefOid=46530b90`; `mergeable=MERGEABLE` / `mergeStateStatus=BLOCKED` — **só** pelo check obrigatório `GATE 2 — parecer @sec` (run `51881526584`, `failure`: `❌ Sem parecer APROVADO cobrindo este head`), que este parecer fecha (via cross-repo) quando entrar na `main` do `cms`. Check-runs do head: **5 SUCCESS** (`verify`, `docs`, `Semgrep`, `Trivy`, `Gitleaks`) + **1 FAILURE por design** (`GATE 2`). `git merge-tree --write-tree origin/main 1e41f03` = exit 0 (limpo).

## Resumo executivo

A rodada 2 cobre o delta `6678ddf..1e41f03` (card `t_8fbe4e4c`, achados S1/S2 da rodada 1): o teste de invariante deixou de ser asserção **textual** sobre o YAML e virou **prova comportamental**, espelhando o `cms#234`. `tests/infra-config.test.ts` parseia `.github/workflows/gate2-review.yml` com o parser `yaml`, extrai o `run` do passo anti-forja e o **executa** (`bash -e -c`) num repositório git temporário com scripts-sentinela: o do ref base imprime `MARCADOR-REF-BASE` e sai **7**; o forjado na árvore do PR imprime `MARCADOR-ARVORE-DO-PR` e sai **0**. E-A prova que o passo executa o do ref base (e nunca o da árvore do PR); E-B (ref alvo inexistente) e E-C (ref alvo sem `scripts/check-gate2-review.mjs`) provam o *fail-closed*.

O **workflow não mudou nesta rodada** (`git diff 6678ddf..1e41f03 -- .github/workflows/gate2-review.yml` = vazio): o passo anti-forja é o aprovado na rodada 1 (`:69-81`; `GATE2_TARGET_REF: origin/main` em `:38`, `fetch-depth: 0` em `:57`, `GATE2_SIBLINGS` em `:44`). O delta toca o teste, o runbook e declara `yaml@2.9.1` em `devDependencies` (usado pelo parser do teste; já presente no lock como transitivo).

**Verificado por reprodução própria (não pelo relato do autor):**

- **Mutação S1 (o teste é réguas de verdade):** no worktree descartável `rev-24r2-mut-schemas` (1e41f03, `node_modules` junctionado do worktree do mesmo commit), troquei o passo por `run: node scripts/check-gate2-review.mjs` (o bypass) e rodei o teste → **2 failed | 1 passed**: E-A falha (`expected 'MARCADOR-REF-BASE' … received 'MARCADOR-ARVORE-DO-PR'`, exit 0 em vez de 7) e E-B também falha; E-C passa. Sem a mutação, **3 passed**.
- **Reformat não quebra o teste (claim do runbook):** `run:` bloco escalar com chomp `|-` + `name:` entre aspas → **3 passed**.
- **Mutação S3 (gap de cobertura):** trocando no YAML `GATE2_TARGET_REF: origin/main` por `${{ github.event.pull_request.head.sha }}` a suíte continua **3 passed** — o teste injeta o ref pelo próprio env (`runGateStep(repo, 'origin/main')`), então o valor do env do job deixou de ser fixado. Achado S3 abaixo.
- **Dependência nova:** `yaml@2.9.1` é a `latest` do npm (`npm view yaml dist-tags` → `latest: 2.9.1`; `next: 3.0.0-2`, não usado) — estável, sem pré-release; já resolvida no lock antes do PR (`node_modules/yaml` 2.9.1, `dev`, via `typedoc`/`vite`); `npm ls yaml` → `yaml@2.9.1` direto + deduped; `npm audit` 0 vulnerabilidades; o lock só ganha a linha do `devDependencies` da raiz (`package-lock.json:19`).
- **Suíte completa no head:** `npx vitest run` → **5 arquivos / 68 testes passed** (2,17 s).
- **Checks do revisor no `1e41f03`:** typecheck exit 0, build exit 0, lint exit 0, docs:check ok (2 warnings no baseline), `npm audit --audit-level=high` exit 0 (0 vulnerabilities), Semgrep 1.190.0 = 0 findings, Trivy 0.77.0 = 0 findings (1 target), Gitleaks 8.30.1 = 0 leaks (delta e range completo).
- **CI do head `1e41f03`:** `CI` (run `51881526621`) e `Security` (run `51881526657`) **success**; `GATE 2` (run `51881526584`) FAIL por design, com o log `GATE 2: executando o gate do ref base 'origin/main' (46530b9) — árvore do PR ignorada.` → `❌ Sem parecer APROVADO cobrindo este head` (`Irmãos (cross-repo): estudemarxismo/cms, estudemarxismo/site`).
- **Dry-run cross-repo com este parecer:** `scripts/check-gate2-review.mjs` do `schemas` com `--siblings estudemarxismo/cms` e `--api-base` apontando para um mock local que serve este arquivo como `cms:docs/reviews/gate2-anti-forja-schemas-review.md` → **PASS (exit 0)** (`cross_repo` casa, `head 1e41f03… = head do PR`); com o mock servindo um parecer sem o `head` atual → **FAIL (exit 1)**.

Nenhum achado novo `[BLOQUEANTE]`/`[ALTO]`/`[MÉDIO]`. Sem segredo, sem dado pessoal. O único achado novo é a `[SUGESTÃO]` S3 (cobertura do env do job pelo teste), cujo vetor é subsumido pela dívida N2 já rastreada (arquivo de workflow vem do merge ref em `pull_request` → `t_9c23e7de`/`t_56f9aaeb`).

## Escopo do diff (`46530b9..1e41f03`: 2 commits, 6 arquivos, +257/−2)

| Arquivo | Δ | O que muda | Rodada |
| :--- | :--- | :--- | :--- |
| `.github/workflows/gate2-review.yml` | +21/−2 | passo do gate renomeado para `Gate — parecer do @sec (scripts do ref base — anti-forja)` e reescrito (`:69-81`) com `set -euo pipefail`, `rev-parse --verify`, `mktemp -d`, `git archive … scripts`, `test -f`, `node "$gate_tmp/scripts/check-gate2-review.mjs"`; env `GATE2_TARGET_REF: origin/main` (`:38`); `GATE2_SIBLINGS` inalterado (`:44`) | rodada 1 (inalterado) |
| `tests/infra-config.test.ts` | +189 | prova **comportamental**: `gateStepRun()` (`:44-52`) parseia o YAML e acha o passo pelo basename; `runGateStep()` (`:123-137`) executa o `run` com `bash -e -c` em repo git temporário; E-A `:150-166`, E-B `:168-177`, E-C `:179-188`; `CLEAN_ENV` (`:60-73`) limpa `GIT_DIR`/`MSYS_*` dos fixtures | rodada 2 (reescrito do textual da rodada 1) |
| `docs/runbooks/gate2-review-check.md` | +44 | §`Anti-forja — de onde o gate roda` (`:38-67`: execução do ref base, `fetch-depth: 0`, prova comportamental E-A/E-B/E-C, convenção de commit com a Issue) + dois bullets em §`Limites conhecidos` (`:149-163`: workflow do merge ref e auto-parecer) | rodada 1 + rodada 2 (texto da prova comportamental) |
| `package.json` | +1 | `"yaml": "2.9.1"` em `devDependencies` (`:54`) — parser do teste | rodada 2 |
| `package-lock.json` | +1 | `"yaml": "2.9.1"` no `packages[""].devDependencies` (`:19`) — `node_modules/yaml` 2.9.1 já constava do lock (`:2792`, transitivo de `typedoc`/`vite`) | rodada 2 |
| `CHANGELOG.md` | +1 | `[Unreleased]` › `### Segurança` (`:16`) | rodada 1 (inalterado) |

**Escopo cirúrgico:** os 6 arquivos são os do card; o delta `6678ddf..1e41f03` não toca workflow, `src/**` nem `scripts/**`; sem remoção de teste/asserção além da substituição pedida (S1: 3 asserções textuais trocadas por 3 casos comportamentais mais fortes — a única cobertura perdida está em S3). A dependência nova é dev, pinada na `latest`, já presente no lock.

## Contrato × card (`t_8d6ec4eb` + `t_8fbe4e4c`)

| Pede | Verificado no head | Situação |
| :--- | :--- | :--- |
| S1: teste textual → comportamental (parseia o workflow, extrai o `run` e o executa em repo git temp) | `tests/infra-config.test.ts:44-52,123-137,149-189`; 3 passed | OK |
| S1: script do ref base com sentinela (`exit 7`) × script forjado na árvore do PR (`exit 0`) | `BASE_REF_SCRIPT` `:36`; `PR_TREE_SCRIPT` `:37`; E-A `:150-166` | OK |
| S1: E-A prova que roda o do ref base; E-B e E-C provam fail-closed | E-A: `MARCADOR-REF-BASE`, exit 7; E-B `:168-177`; E-C `:179-188` | OK |
| S1: confirmar por **mutação** que trocar o passo por `node scripts/check-gate2-review.mjs` faz E-A falhar | mutação no worktree scratch: 2 failed / 1 passed (E-A e E-B falham) | OK |
| S1: reformat do YAML não quebra o teste; variante inline coberta | chomp `-` no bloco escalar + `name` com aspas → 3 passed; inline = a própria mutação do passo (E-A falha) | OK |
| S2/S4: commit cita `refs estudemarxismo/site#113` além do card | `git show -s --format=%s 1e41f03` → `… (refs estudemarxismo/site#113, refs t_8fbe4e4c)`; corpo descreve S1/S2/S4 e a devDependency | OK |
| S2/S4: runbook registra a convenção de commit da feature | `docs/runbooks/gate2-review-check.md:64-67` | OK |
| `yaml@2.9.1` declarado em devDependency, estável, lock coerente | `package.json:54`; `package-lock.json:19`; `npm view yaml` → `latest: 2.9.1`; `npm ls yaml` ok; `npm audit` 0 | OK |
| Suítes verdes (schemas 5/68) | vitest 4.1.12: 5 arquivos / 68 testes passed | OK |
| Parecer `APROVADO` cobrindo o head `1e41f03` com `cross_repo: "estudemarxismo/schemas#24"`; PR docs-only em `cms`/`site`; re-disparar o GATE 2 após o parecer na `main` | este arquivo (PR docs-only `cms#236`, atualizado em lugar); dry-run cross-repo PASS com `--head 1e41f03`; re-disparo do run `51881526584` após o merge do #236 | OK |

## Checks determinísticos

Ambiente do revisor: Windows 11 (Git Bash), `git 2.56.1.windows.1`, `node v26.15.1`, `npm 11.6.2`. Worktrees descartáveis em scratch: `rev-24r2-mut-schemas` (detached `1e41f03`; `node_modules` = junction do worktree `t_37f37a63/wt-schemas` do mesmo commit/lock — mutações feitas só nele) e o worktree do head `t_37f37a63/wt-schemas` para a suíte/checks (working tree limpo ao fim: `git status --porcelain` vazio). Working tree do clone canônico intocado pelo revisor (o `scripts/check-gate2-review.mjs` modificado lá pertence ao card irmão `t_3625ab93`, não deste diff).

| Check | Comando · versão | Saída (exit · contagem) | SHA |
| :--- | :--- | :--- | :--- |
| Testes | `npx vitest run` · vitest 4.1.12 | exit 0 · **5 arquivos / 68 testes passed** (2,17 s) | `1e41f03` |
| Teste anti-forja | `npx vitest run tests/infra-config.test.ts` | exit 0 · **1 arquivo / 3 passed** (1,98 s) | `1e41f03` |
| Mutação S1 (passo ⇒ script da árvore do PR) | worktree scratch + `npx vitest run tests/infra-config.test.ts` | exit 1 · **2 failed / 1 passed** — E-A recebeu `MARCADOR-ARVORE-DO-PR` (exit 0) em vez de `MARCADOR-REF-BASE` (7); E-B também falha; E-C passa | scratch (`1e41f03` + mutação) |
| Reformat do YAML | chomp `-` no bloco escalar + `name:` entre aspas + `vitest run …` (cms, teste idêntico) | exit 0 · **3 passed** | scratch (cms `6e15f60`) |
| Mutação S3 (env `GATE2_TARGET_REF` ⇒ head do PR) | YAML com `GATE2_TARGET_REF: ${{ github.event.pull_request.head.sha }}` + `vitest run …` (cms, teste idêntico) | exit 0 · **3 passed** — suíte não detecta (achado S3) | scratch (cms `6e15f60`) |
| Typecheck | `npm run typecheck` (`tsc --noEmit`) | exit 0 | `1e41f03` |
| Build | `npm run build` (`tsc`) | exit 0 | `1e41f03` |
| Lint | `npm run lint` · eslint 10 | exit 0 (0 erros) | `1e41f03` |
| Autodoc | `npm run docs:check` | exit 0 · `Autodoc sem warning novo (2 no baseline, 2 no código)` | `1e41f03` |
| `npm audit` | `npm audit --audit-level=high` | exit 0 · **0 vulnerabilities** | `1e41f03` |
| Semgrep | `semgrep scan --json --metrics=off --config p/default --config p/secrets --config p/owasp-top-ten --config p/typescript --baseline-commit 46530b9` · **1.190.0** | exit 0 · **0 findings · 0 errors** (5 paths do baseline) + scan explícito dos 6 arquivos do PR: **256 regras · 0 findings** | `1e41f03` |
| Trivy | `trivy fs --scanners vuln,secret,misconfig --include-dev-deps --severity CRITICAL,HIGH --exit-code 1 --format json` · **0.77.0** · DB `2026-12-25 19:14:42Z` | exit 0 · **Results 1 target** (`package-lock.json` lang-pkgs npm) · **0 vulns / 0 segredos / 0 misconfigs** | `1e41f03` |
| Gitleaks | `gitleaks detect --config .gitleaks.toml --redact --log-opts=6678ddf..1e41f03` · **8.30.1** | exit 0 · **1 commit · 7,85 KB · no leaks**; range completo `46530b9..1e41f03` → 2 commits · 13,77 KB · no leaks | `1e41f03` |
| CI do head | `gh api repos/estudemarxismo/schemas/commits/1e41f03/check-runs` | **5 SUCCESS** (`verify`, `docs`, `Semgrep`, `Trivy`, `Gitleaks`) + **1 FAILURE por design** (`GATE 2`, run `51881526584`) | `1e41f03` |
| Log do CI do GATE 2 | `gh run view 51881526584 --log` | `GATE 2: executando o gate do ref base 'origin/main' (46530b9) — árvore do PR ignorada.` → `❌ Sem parecer APROVADO cobrindo este head` (irmãos: `estudemarxismo/cms`, `estudemarxismo/site`) | `1e41f03` |
| Dry-run cross-repo com este parecer | `node scripts/check-gate2-review.mjs --repo estudemarxismo/schemas --pr 24 --base 46530b9… --head 1e41f03… --author opedropontes --mode enforce --siblings estudemarxismo/cms --api-base http://127.0.0.1:<mock>` | **exit 0** · `✅ Parecer APROVADO localizado — estudemarxismo/cms:docs/reviews/gate2-anti-forja-schemas-review.md (head 1e41f03… = head do PR)` | mock local |
| Dry-run cross-repo sem o head atual | idem, mock servindo o parecer da rodada 1 (`head 6678ddf…`) | **exit 1** · `❌ Sem parecer APROVADO cobrindo este head` — `estudemarxismo/cms:docs/reviews/gate2-anti-forja-schemas-review.md` — `drift pós-review toca código: package-lock.json, package.json, tests/infra-config.test.ts` | mock local |
| Merge-tree `origin/main` × head | `git merge-tree --write-tree 46530b9 1e41f03` | **exit 0** (limpo) | `46530b9` |

**Reprodução do dry-run cross-repo:** o check do `schemas` (script da `main`, `46530b9`) consulta os irmãos via API (`${API_BASE}/repos/estudemarxismo/cms/contents/docs/reviews?ref=main` e o conteúdo cru do arquivo). O mock local do revisor serviu a listagem com `gate2-anti-forja-schemas-review.md` e, no `raw`, o texto **deste** arquivo (o mesmo que vai ao PR `cms#236`) — a leitura real da API acontece no `GATE 2` do #24 após o merge na `main` do `cms`.

## Rodadas

### Rodada 1 — 2026-12-25 — `APROVADO` · 0 `[BLOQUEANTE]` · 0 `[ALTO]` · 0 `[MÉDIO]` · 2 `[SUGESTÃO]` (head `6678ddf`, histórico)

| # | Severidade | Local (`Arquivo:linha`) | Achado | Evidência |
| :--- | :--- | :--- | :--- | :--- |
| S1 | `[SUGESTÃO]` | `tests/infra-config.test.ts:16-35` (em `6678ddf`) | Teste de invariante **textual** (`toContain`/`lines.toContain` sobre o YAML): prova o texto, não o comportamento — reformat quebra o teste e uma variante do bypass (`run:` inline) não é detectada | **FECHADO nesta rodada 2** (`1e41f03`) |
| S2 | `[SUGESTÃO]` | commit `6678ddf` (`refs t_37f37a63`) | O commit cita apenas o card Kanban, não a Issue `estudemarxismo/site#113` | **FECHADO nesta rodada 2** (`1e41f03`) |

**Rodada 1 — checks (histórico, head `6678ddf`):** vitest 5/68, lint no CI `verify` success, typecheck 0, build 0, audit 0, Semgrep 0 (2 arquivos), Trivy 0 (`--include-dev-deps`, target `package-lock.json`), Gitleaks 1 commit 0 leaks, CI 5 SUCCESS + GATE 2 FAIL por design (run `51864206354`).

### Rodada 2 — 2026-12-25 — head `1e41f03` — `APROVADO` · 0 `[BLOQUEANTE]` · 0 `[ALTO]` · 0 `[MÉDIO]` · 1 `[SUGESTÃO]` (S3 nova; S1/S2 fechadas)

| # | Severidade | Local (`Arquivo:linha`) | Achado | Evidência |
| :--- | :--- | :--- | :--- | :--- |
| — | — | — | **Nenhum achado novo `[BLOQUEANTE]`/`[ALTO]`/`[MÉDIO]`**: o delta `6678ddf..1e41f03` troca o teste textual pela prova comportamental, atualiza o runbook e declara `yaml@2.9.1` em devDependency; o workflow anti-forja está inalterado | `git diff 6678ddf..1e41f03`; suíte 5/68; mutação E-A/E-B |
| S3 | `[SUGESTÃO]` (nova) | `tests/infra-config.test.ts:123-137` × `.github/workflows/gate2-review.yml:38,57` | O teste comportamental injeta `GATE2_TARGET_REF=origin/main` **pelo próprio teste** (`runGateStep(repo, 'origin/main')`) e não lê o env do job no YAML; as asserções textuais da rodada 1 sobre `GATE2_TARGET_REF: origin/main` e `fetch-depth: 0` deixaram de existir. **Mutação:** trocar o env do job para `${{ github.event.pull_request.head.sha }}` ⇒ suíte segue **3 passed** (o gate real passaria a arquivar `scripts/` do head do PR = forja). Vetor **subsumido** pela dívida N2 (o **arquivo de workflow** vem do merge ref do PR em `pull_request`; cards `t_9c23e7de`/`t_56f9aaeb`) — por isso `[SUGESTÃO]`, não `[MÉDIO]`: não abre caminho de elevação além do já rastreado. **Sugestão:** em `gateStepRun()` ler `doc.jobs?.['gate2-parecer']?.env?.GATE2_TARGET_REF` e afirmar que é `origin/main`, usando-o como `targetRef` do `runGateStep`; idem `fetch-depth: 0` no step de checkout. | mutação de env (3 passed); `git show 1e41f03:.github/workflows/gate2-review.yml` (`:38,57`) |

**S1 — antes → depois:** antes (`6678ddf`): `toContain`/`lines.toContain` sobre o texto do YAML. Depois (`1e41f03`): o teste parseia o YAML (`yaml@2.9.1`), pega o `run` do passo (`:44-52`) e o executa num repo git temporário (`:123-137`), com sentinelas de exit 7 × exit 0; mutação do passo reprova E-A e E-B.

**S2 — antes → depois:** antes (`6678ddf`): `ci(gate2): executa o check do ref base, nunca da arvore do PR (anti-forja, refs t_37f37a63)`. Depois (`1e41f03`): `test(gate2): prova comportamental do anti-forja — executa o passo do ref base (refs estudemarxismo/site#113, refs t_8fbe4e4c)`; o runbook `:64-67` registra a convenção (Issue de origem + card).

## Fechados

| Achado | Commit | Evidência do fechamento |
| :--- | :--- | :--- |
| S1 `[SUGESTÃO]` (rodada 1, `t_8fbe4e4c`) | `1e41f03bf82c05e2a1fd4dadc701b9ca13f1c031` | `tests/infra-config.test.ts` vira prova comportamental (E-A/E-B/E-C, 3 passed); **mutação** do passo para `node scripts/check-gate2-review.mjs` → 2 failed / 1 passed (E-A recebe `MARCADOR-ARVORE-DO-PR`, exit 0; E-B falha); reformat do YAML → 3 passed; `git diff 6678ddf..1e41f03 --stat` = 4 arquivos (+193/−24) |
| S2 `[SUGESTÃO]` (rodada 1, `t_8fbe4e4c`) | `1e41f03bf82c05e2a1fd4dadc701b9ca13f1c031` | `git show -s --format=%s 1e41f03` cita `refs estudemarxismo/site#113` e `refs t_8fbe4e4c`; `docs/runbooks/gate2-review-check.md:64-67` registra a convenção |

## Pendências

| # | Severidade | Descrição | Card | Dono |
| :--- | :--- | :--- | :--- | :--- |
| S3 | `[SUGESTÃO]` | Teste comportamental não fixa o `GATE2_TARGET_REF` (nem `fetch-depth: 0`) do YAML: mutar o env do job para o head do PR deixa a suíte verde — sugerir ler `env.GATE2_TARGET_REF` de `gateStepRun()` e afirmar `origin/main` | `t_45dca0d3` (subsumido por `t_9c23e7de`) | `@infra` |
| N1 | `[MÉDIO]` (fora do diff) | Auto-parecer via `inPr`/`preferHead` no check (`schemas`/`cms`) | `t_3625ab93` | `@infra` |
| N2 | `[MÉDIO]` (fora do diff) | Definição do workflow vem do merge ref em `pull_request` | `t_9c23e7de` / `t_56f9aaeb` | `@infra` |

## LGPD

| # | Item | Resultado | Evidência / motivo do N/A |
| :--- | :--- | :--- | :--- |
| 1 | Base legal e finalidade | `N/A` | Sem tratamento novo de dado pessoal: diff é CI/CD (workflow, teste, runbook, CHANGELOG, devDependency de teste). |
| 2 | Minimização | `N/A` | Nenhum dado novo coletado ou armazenado. |
| 3 | PII em logs/URLs/analytics | `OK` | A saída do gate lista caminhos `docs/reviews/*` e short SHAs; nenhum nome, e-mail, IP ou token. Fixtures do teste usam `gate2@test.local` (`gate2-fixture`) — sintético, TLD `.local`. |
| 4 | Dado de menor | `N/A` | `sem coleta de dado de menor no portal` — inalterado. |
| 5 | Retenção e descarte | `OK` | Repos sintéticos dos fixtures ficam em `mkdtemp` e são removidos no `afterAll` (`:139-147`); worktrees/probes do revisor ficam no scratch (fora do repo); `mktemp -d` no runner é efêmero. |
| 6 | Direitos do titular | `N/A` | Nenhum dado pessoal novo; direitos inalterados. |
| 7 | Fixtures e ambientes não-produção | `OK` | Teste cria repos git descartáveis com identidade sintética (`gate2@test.local`); mock do dry-run é servidor local em 127.0.0.1 com o próprio parecer; nenhum dado real; nenhuma credencial em evidência. |

## STRIDE

`risco_efetivo: alto` (endurecimento de gate de segurança que governa o merge na `main`; card de infra/CI, sem spec).

| Categoria | Ameaça | Mitigação verificada | Evidência (`path:line`) / teste | Situação |
| :--- | :--- | :--- | :--- | :--- |
| **S** — Falsificação | PR substitui `scripts/check-gate2-review.mjs` por `process.exit(0)` e fica verde sem parecer | O passo executa o script materializado do ref base (`origin/main`) num tmp; a árvore do PR é ignorada; `test -f` + `pipefail` | `workflows/gate2-review.yml:69-81`; E-A (`:150-166`) provado por mutação | **OK** |
| **T** — Adulteração | PR adultera o allowlist (`docs/release-paths.txt`) ou o próprio script para se auto-isentar | Allowlist é lida de `TARGET_REF` via `git show` no script; script do ref base; paths do diff são só leitura | `scripts/check-gate2-review.mjs` (loadAllowlist) na `main`; E-A | **OK** — ressalva S3 (o teste não fixa o env `GATE2_TARGET_REF` do YAML) |
| **R** — Repúdio | Não fica registrado qual script/ref julgou o PR | O passo imprime `GATE 2: executando o gate do ref base '<ref>' (<short-sha>) — árvore do PR ignorada.` no log e o `GITHUB_STEP_SUMMARY` lista os candidatos | log CI run `51881526584`; dry-run desta rodada | **OK** |
| **I** — Vazamento | A mudança passa a expor segredo/dado | Diff sem segredo (Gitleaks 0 no delta e no range); saída só caminhos e SHAs; fixtures sem dado real; sem nova permissão (job `contents: read`, `pull-requests: read`) | Gitleaks 8.30.1; `git diff 46530b9..1e41f03` | **OK** |
| **D** — Negação de serviço | O teste cria repos/commits temporários e spawna bash; a devDependency `yaml` engorda a instalação | 3 casos locais (2,0 s); `yaml@2.9.1` (~686 kB unpacked, já presente no lock como transitivo); `timeout-minutes: 5` inalterado; CI GATE 2 11 s | vitest 1,98 s; CI `51881526584` | **OK** |
| **E** — Elevação de privilégio | Gate tornar-se bypassável e liberar merge sem revisão | Script do ref base + fail-closed; resíduos (workflow do merge ref / auto-parecer / env do job) rastreados fora do diff | dry-run cross-repo (PASS com `1e41f03`, FAIL com `6678ddf`); N1/N2/S3 | **OK** — ressalvas S3/N1/N2 documentadas |

## Não verificado neste range

- **Leitura cross-repo real via GitHub API:** o dry-run usou mock local; o caminho real (`GATE2_SIBLINGS=estudemarxismo/cms,estudemarxismo/site`) será exercido pelo próprio `GATE 2` do #24 após este parecer entrar na `main` do `cms` — é o teste real do marker `cross_repo`.
- **Mitigação plena do arquivo de workflow (`pull_request_target`) e remoção de `inPr`/`preferHead`:** fora deste diff (`t_9c23e7de`/`t_56f9aaeb`; `t_3625ab93`).
- **Re-disparo do `GATE 2` do #24:** feito após o merge deste parecer na `main` do `cms` — `gh run rerun 51881526584`.

## Checklist de release

- [x] Diff = 2 commits em `infra/gate2-anti-forja-t_37f37a63` (`6678ddf` + `1e41f03`); `package.json`/lock só com `yaml@2.9.1` devDependency (estável, `latest`, já no lock; `npm audit` 0).
- [x] `CHANGELOG.md` `[Unreleased]` › `Segurança` preenchido (sem bump de versão).
- [x] CI do head: 5 SUCCESS + `GATE 2` FAIL por design (fecha com este parecer cross-repo na `main` do `cms`).
- [x] Merge **squash** na `main` (GATE 2 do PO); rollback: `git revert <squash>` em PR de revert com `Refs #113` (o diff não toca runtime).
- [x] Condições de merge: (1) este parecer entrar na `main` do `cms` (PR docs-only); (2) re-disparar o `GATE 2` do #24 (`gh run rerun 51881526584`) → deve ficar **PASS**; (3) não aplicar `gate2-exempt` (o caminho previsto é o parecer cross-repo).
- [x] Pós-merge: executar `t_3625ab93` (inPr/preferHead) e acompanhar `t_9c23e7de`/`t_56f9aaeb`; card da S3 aberto (`t_45dca0d3`).

## Referências

- Card `t_8d6ec4eb` (rodada 2) · rodada 1: `t_a779790e` · S1/S2: `t_8fbe4e4c` · implementação `t_37f37a63` · Issue `estudemarxismo/site#113` · PR `estudemarxismo/schemas#24` (head congelado `1e41f03`)
- Parecer irmão: [`gate2-anti-forja-cms-review.md`](./gate2-anti-forja-cms-review.md) (PR `estudemarxismo/cms#234`, rodada 3, head `6e15f60`)
- `docs/runbooks/gate2-review-check.md` (schemas) · `.github/workflows/gate2-review.yml` · `scripts/check-gate2-review.mjs` · `CHANGELOG.md`
- Ruleset `protege-main` (`id 30040968`): `GATE 2 — parecer @sec` em `required_status_checks`; bypass `OrganizationAdmin`
- Evidência de repro do revisor (scratch, fora do repo): `rev-24r2-semgrep.json`, `rev-24r2-semgrep-files.json`, `rev-24r2-trivy.json`, `rev-24r2-gitleaks-delta.json`, `rev-24r2-gitleaks.json`; worktree `rev-24r2-mut-schemas` (mutações); mock cross-repo `mock-crossrepo-dryrun.mjs`
