---
feature: gate2-anti-forja-step-env-cms
issue: "#113"
pr: "#243"
range: 86682779ededf68de36040a66c60675d28f455da..d5bb3cf84ea3c091181d29434afff035a9d3c809
head: d5bb3cf84ea3c091181d29434afff035a9d3c809
reviewed_at: 2026-12-26T01:55:00-03:00
verdict: APROVADO
rounds: 1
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
  - achado: "S4 [SUGESTÃO] (rodada 1 do parecer gate2-anti-forja-env-cms, card t_471a921a) — o teste lia só o env do JOB: um env GATE2_TARGET_REF no PASSO do gate sobrescreve o do job no runner (precedência step > job) e a suíte ficava 3 passed"
    commit: 9cffb60c4bba21447523a25a1d16503b66c59b2d
    teste: "apps/api/tests/gate2-anti-forja.test.ts:75-111 (gateStep + gateTargetRef leem o env efetivo { ...job.env, ...gateStep(job).env }) + :199 (runGateStep usa o efetivo como default) + :233 (E-A afirma origin/main); mutação env no PASSO ⇒ 1 failed | 2 passed; env no job ⇒ 1 failed | 2 passed; sem mutação ⇒ 3 passed; head congelado d5bb3cf84ea3 (merge de origin/main, blob 7332d6be)"
---

# Review `@sec` — `gate2-anti-forja-step-env` (cms) — PR #243

- **Card:** `t_ace88bc5` (rodada 1) · origem: S4 `[SUGESTÃO]` do parecer `gate2-anti-forja-env-cms` (card `t_471a921a`) · implementação `t_a8d92cf0` (`@infra`) · **Issue:** `estudemarxismo/site#113` · **PR:** `estudemarxismo/cms#243` (`main` ← `fix/gate2-anti-forja-step-env-t_a8d92cf0`)
- **Head congelado:** `d5bb3cf84ea3c091181d29434afff035a9d3c809` (`merge: integra origin/main na branch (resolve conflito do teste anti-forja mantendo a versao da branch — S4, t_a8d92cf0)`), filho do fix `9cffb60` (`test(gate2): o teste anti-forja le o env EFETIVO do passo (job + step) — S4 do parecer t_471a921a`) e de `8668277` (squash da S3 `#240` na main)
- **Base do commit / merge-base:** `86682779ededf68de36040a66c60675d28f455da` (`baseRefOid` do PR; `merge-base` com `origin/main` = `8668277`; `origin/main` no veredito = `ce90958`)
- **Range congelado:** `86682779ededf68de36040a66c60675d28f455da..d5bb3cf84ea3c091181d29434afff035a9d3c809` — `git diff` = **1 arquivo**, +38/−19 (`apps/api/tests/gate2-anti-forja.test.ts`; blob base `028e12bb` → head `7332d6be` — **byte-idêntico** ao `tests/infra-config.test.ts` do `schemas#27`). Topologia: `893396d` (S3, conteúdo já squashado em `8668277`) + `9cffb60` (fix S4) + merge `d5bb3cf` (traz 4 docs da `main`, +628 linhas, nada de código)
- **Revisor:** @sec (AppSec + QA) · **Rodada:** 1 · **Data:** 26/12/2026
- **Veredito:** **`APROVADO`** para o range congelado — 0 `[BLOQUEANTE]`, 0 `[ALTO]`, 0 `[MÉDIO]`, **1 `[SUGESTÃO]`** (S5, nova — sonda vizinha da S4, subsumida pela dívida N3); **S4 fechada** em `9cffb60` (head congelado `d5bb3cf`).
- **Estado do PR no veredito:** OPEN; `headRefOid=d5bb3cf`, `baseRefOid=8668277`; `mergeable=MERGEABLE` / `mergeStateStatus=BLOCKED` — **só** pelo check obrigatório `GATE 2 — parecer @sec` (run `51896803101`, `failure`: `❌ Sem parecer APROVADO cobrindo este head`, candidato antigo `pr=#240 ≠ #243`), que este parecer fecha quando entrar na `main`. Check-runs do head: **6 SUCCESS** (`Supply-chain, Lint, Typecheck, Unit & Build`, `Autodoc`, `E2E editorial`, `Semgrep`, `Trivy`, `Gitleaks`) + **1 FAILURE por design** (`GATE 2`). `git merge-tree --write-tree ce90958 d5bb3cf` = exit 0 (limpo, tree `c2604f3`); preview de merge `5bab4ff` (`ce90958` + head) ⇒ `git diff ce90958 5bab4ff --stat` = 1 arquivo +38/−19 e suíte **115 arquivos / 965 testes** (a `main` já traz `apps/api/tests/gate2-self-review-forge.test.ts` do `#235`).

## Resumo executivo

Fecha a **S4** do parecer da rodada 1 do `gate2-anti-forja-env` (`t_471a921a`): o teste comportamental passou a resolver o **env efetivo do passo** como o runner do GitHub Actions.

- `gateStep()` (`apps/api/tests/gate2-anti-forja.test.ts:75-83`) localiza o passo anti-forja pelo `run` (fonte de `run` e `env`); `gateStepRun()` (`:86-92`) foi refatorado sobre ele.
- `gateTargetRef()` (`:104-111`) resolve `{ ...job.env, ...gateStep(job).env }.GATE2_TARGET_REF` — precedência **step > job**; ausente ou vazio ⇒ `throw` (fail-closed).
- `runGateStep(repo, targetRef = gateTargetRef())` (`:199`) usa o ref **efetivo** como default dos casos; E-A afirma `origin/main` (`:233`) e `fetch-depth: 0` (`:234`).
- **E-A/E-B/E-C mantidos e nenhum `it` novo**: o arquivo segue com **3 casos**; suítes **114 arquivos / 961 testes** (cms) e **5 arquivos / 68 testes** (schemas); workflow intocado (sha256 `143530e8…` em main e head).

**Verificado por reprodução própria (não pelo relato do autor).** Harness próprio `s4-mut.cjs` (scratch do revisor) sobre worktrees descartáveis `cms-mut` (detached `d5bb3cf`) e `schemas-mut` (detached `03f1150`), `node_modules` = junction de `t_a8d92cf0/wt-cms` e `t_a8d92cf0/wt-schemas` (mesmo commit/lock); cada mutação é aplicada só no `.github/workflows/gate2-review.yml` do scratch e restaurada por bytes ao fim (`restored: true`, `git status --porcelain` vazio em todos os casos):

| Cenário (mutação no YAML do scratch) | cms | schemas | Efeito / mensagem |
| :--- | :--- | :--- | :--- |
| Sem mutação | **3 passed** | **3 passed** | — |
| S3 — `GATE2_TARGET_REF: origin/main` → `${{ github.event.pull_request.head.sha }}` no **job** | **1 failed \| 2 passed** | **1 failed \| 2 passed** | E-A: `expected '${{ github.event.pull_request.head.sh…' to be 'origin/main'` |
| **S4** — `env: GATE2_TARGET_REF: ${{ github.event.pull_request.head.sha }}` no **passo** do gate | **1 failed \| 2 passed** | **1 failed \| 2 passed** | E-A falha em `gateTargetRef() === 'origin/main'` — **na base dava 3 passed** |
| Passo → `run: node scripts/check-gate2-review.mjs` (bloco inteiro) | **2 failed \| 1 passed** | **2 failed \| 1 passed** | E-A (`MARCADOR-ARVORE-DO-PR`) e E-B; E-C passa |
| `GATE2_TARGET_REF` movido para `env:` de topo (workflow-level), removido do job | **3 failed** | **3 failed** | fail-closed: `gateTargetRef` lança `env GATE2_TARGET_REF ausente no passo/job` |
| Reformat YAML (chomp `-` no bloco `run`, `name:` entre aspas) | **3 passed** | **3 passed** | não quebra o teste |
| **Sonda S5** — passo ANTERIOR escreve `GATE2_TARGET_REF=…head.sha` em `$GITHUB_ENV` | **3 passed** | **3 passed** | a suíte não vê — `[SUGESTÃO]`, subsumida pelo N3 |
| Compat — teste S4 contra o workflow do `cms#244` (`dfa0a2f`; sha256 `31fe8097…`, idêntico em `690b80a`) e do `schemas#28` (`5811642`) | **3 passed** | **3 passed** | compatível com a migração `pull_request_target` |

A sonda S5 é o único resíduo novo: um passo ANTERIOR do mesmo job pode exportar `GATE2_TARGET_REF` via `$GITHUB_ENV`; o runner lê esse valor no passo seguinte, mas o teste só parseia `job.env`/`step.env` do YAML. É a mesma classe da S3/S4, subsumida pela dívida **N3** em migração (`cms#244` / `schemas#28` — `pull_request_target`; `gh api repos/estudemarxismo/cms/actions/policies` e `.../schemas/actions/policies` = `total_count: 0`, aguardando a Actions event policy do admin) — registrada como `[SUGESTÃO]`, sem reabrir card.

Nenhum achado novo `[BLOQUEANTE]`/`[ALTO]`/`[MÉDIO]`. Sem segredo, sem dado pessoal, sem dependência nova (`package.json`/lock intocados), sem mudança de runtime.

## Escopo do diff (`8668277..d5bb3cf`: 1 arquivo, +38/−19)

| Arquivo | Δ | O que muda |
| :--- | :--- | :--- |
| `apps/api/tests/gate2-anti-forja.test.ts` | +38/−19 | `WorkflowStep.env?` (`:50`); `gateStep()` (`:75-83`); `gateStepRun()` (`:86-92`) sobre `gateStep()`; `gateTargetRef()` (`:104-111`) resolve `{ ...job.env, ...gateStep(job).env }` (step > job) e lança se ausente; `runGateStep` (`:199`) usa o efetivo; E-A/E-B/E-C preservados (`:226-273`) |

**Escopo cirúrgico:** o range contra a `main` é o arquivo do card; o workflow (`.github/workflows/gate2-review.yml`) é byte-idêntico ao da `main` (`GATE2_TARGET_REF: origin/main` em `:36`, `fetch-depth: 0` em `:50`, passo anti-forja em `:60-72`); sem remoção de teste/asserção (E-A/E-B/E-C preservados; `afterAll` de limpeza inalterado, `:215-223`). O merge `d5bb3cf` só trouxe docs da `main` (`docs/reviews/**` +4 arquivos, +628 linhas).

## Contrato × card (`t_ace88bc5`, origem S4 do parecer `t_471a921a`)

| Pede | Verificado no head | Situação |
| :--- | :--- | :--- |
| S4: computar o env efetivo como o runner (`{ ...job.env, ...step.env }`, passo vence) | `gateTargetRef()` `:104-111` (`const effective = { ...job.env, ...gateStep(job).env }` em `:105`) | OK |
| S4: `runGateStep` usa esse valor como default do ref alvo | `:199` (`targetRef: string = gateTargetRef()`) | OK |
| S4: ausente ⇒ throw, fail-closed | `:107-109`; sonda workflow-level ⇒ **3 failed** | OK |
| S4: manter E-A/E-B/E-C; passo → script continua reprovando; reformat passa | E-A `:226-251`, E-B `:253-262`, E-C `:264-273`; passo ⇒ 2 failed / 1 passed; reformat ⇒ 3 passed | OK |
| Um arquivo por repo, sem `it` novo, contagens inalteradas (cms 114/961, schemas 5/68) | `git diff` = 1 arquivo (+38/−19); vitest 114/961; 3 casos no arquivo | OK |
| PR cita `refs estudemarxismo/site#113` e o card `t_a8d92cf0` | corpo do PR e commit `9cffb60` citam `t_a8d92cf0` e `estudemarxismo/site#113` | OK |
| Nenhuma mudança no workflow, em runtime ou em contrato cross-repo | workflow sha256 `143530e8…` idêntico main × head; `package.json`/lock/schema intocados | OK |
| Parecer `APROVADO` cobrindo o head final `d5bb3cf` + entrada `cross_repo` para `schemas#27` (`head 03f1150`) | este arquivo + `docs/reviews/gate2-anti-forja-step-env-schemas-review.md` (`cross_repo: "estudemarxismo/schemas#27"`, `head: 03f11500…`) | OK |

## Checks determinísticos

Ambiente do revisor: Windows 11 (Git Bash), `git 2.56.1.windows.1`, `node v26.15.1`, `npm 11.6.2`. Worktrees descartáveis: `cms-head` (detached `d5bb3cf`), `schemas-head` (detached `03f1150`), `cms-mut`/`schemas-mut` (mesmos commits, mutações), `cms-preview` (`5bab4ff` = merge `ce90958` + `d5bb3cf`) e `schemas-preview` (`19692c1` = merge `5d26ffc` + `03f1150`); `node_modules` = junction de `t_a8d92cf0/wt-cms|wt-schemas` (mesmo commit/lock). Working tree do clone canônico e do worktree do `@infra` intocados pelo revisor.

| Check | Comando · versão | Saída (exit · contagem) | SHA |
| :--- | :--- | :--- | :--- |
| Testes | `VITEST_MAX_WORKERS=4 npm run test` · vitest 4.1.12 | exit 0 · **114 arquivos / 961 testes passed** (46,58 s) | `d5bb3cf` |
| Teste anti-forja | `node node_modules/vitest/vitest.mjs run apps/api/tests/gate2-anti-forja.test.ts` | exit 0 · **1 arquivo / 3 passed** (2,32 s) | `d5bb3cf` |
| Suíte no preview de merge | `VITEST_MAX_WORKERS=4 npm run test` em `5bab4ff` (main `ce90958` + head) | exit 0 · **115 arquivos / 965 testes passed** (46,35 s) | `5bab4ff` |
| Mutação S4 (env no PASSO) | `cms-mut` + `vitest run apps/api/tests/gate2-anti-forja.test.ts` | exit 1 · **1 failed / 2 passed** (E-A em `gateTargetRef()`) | scratch (`d5bb3cf` + mutação) |
| Mutação S3 (env no job) | idem | exit 1 · **1 failed / 2 passed** | scratch |
| Mutação passo → `node scripts/check-gate2-review.mjs` | idem | exit 1 · **2 failed / 1 passed** (E-A/E-B; E-C passa) | scratch |
| Sonda workflow-level env | idem | exit 1 · **3 failed** (fail-closed) | scratch |
| Reformat do YAML (chomp `-`, `name` com aspas) | idem | exit 0 · **3 passed** | scratch |
| Sonda S5 (`$GITHUB_ENV` de passo anterior) | idem | exit 0 · **3 passed** — não detecta (SUGESTÃO, subsumida pelo N3) | scratch |
| Compat `cms#244` (`dfa0a2f`) / `schemas#28` (`5811642`) | idem, YAML substituído pelo do PR de migração | exit 0 · **3 passed** nos dois | scratch |
| Lint | `npm run lint` · eslint 9 | exit 0 · **0 erros / 46 warnings** (pré-existentes) | `d5bb3cf` |
| Typecheck | `npm run typecheck` | exit 0 | `d5bb3cf` |
| Markdown | `npm run lint:md` · markdownlint-cli2 0.24.2 | exit 0 · **105 arquivos · 0 issues** | `d5bb3cf` |
| Semgrep (arquivo do PR) | `semgrep scan --json --metrics=off --config p/default --config p/secrets --config p/owasp-top-ten --config p/typescript apps/api/tests/gate2-anti-forja.test.ts` · **1.190.0** | exit 0 · **214 regras · 1 arquivo · 0 findings · 0 errors** | `d5bb3cf` |
| Trivy | `trivy fs --scanners vuln,secret,misconfig --severity CRITICAL,HIGH --exit-code 1 --format json .` · **0.77.0** · DB `2026-12-25 19:14:42Z` | exit 0 · **Results 2 targets** (`package-lock.json` npm; `Dockerfile` config) · **0 vulns / 0 segredos / 0 misconfigs** | `d5bb3cf` |
| Gitleaks | `gitleaks detect --config .gitleaks.toml --redact --no-banner --log-opts=8668277..d5bb3cf` · **8.30.1** | exit 0 · **2 commits** (o merge é pulado pelo `--log-opts`) · ~5,1 KB · **no leaks** | `d5bb3cf` |
| Gitleaks (merge) | `git show d5bb3cf` piped to `gitleaks stdin --config .gitleaks.toml --redact --no-banner` | exit 0 · ~281 bytes · **no leaks** | `d5bb3cf` |
| CI do head | `gh api repos/estudemarxismo/cms/commits/d5bb3cf/check-runs` | **6 SUCCESS** + **1 FAILURE por design** (`GATE 2`, run `51896803101`) | `d5bb3cf` |
| Log do CI do GATE 2 | `gh run view 51896803101 --log` | `GATE 2: executando o gate do ref base 'origin/main' (8668277) — árvore do PR ignorada.` → `❌ Sem parecer APROVADO cobrindo este head` (candidato antigo `pr=#240 ≠ #243`) | `d5bb3cf` |
| Merge-tree main × head | `git merge-tree --write-tree ce90958 d5bb3cf` | **exit 0** (limpo; tree `c2604f3`) | `ce90958` |
| Blob do teste | `git rev-parse d5bb3cf:apps/api/tests/gate2-anti-forja.test.ts` | `7332d6be8365785f0bed3751429c68f222d927b6` (idêntico ao `schemas#27`) | `d5bb3cf` |
| Workflow | sha256 em main e head | `143530e86fc2cba93a627613ae7ffc79fe63079f9486af8c9d44f4a948a77647` (idêntico) | `d5bb3cf` |
| Dry-run do gate — head congelado | `node scripts/check-gate2-review.mjs --repo estudemarxismo/cms --pr 243 --base ce90958 --head d5bb3cf84ea3c091181d29434afff035a9d3c809 --author opedropontes --mode report --target HEAD` (no commit do PR docs-only) | **exit 0** · `✅ Parecer APROVADO localizado — docs/reviews/gate2-anti-forja-step-env-cms-review.md (head d5bb3cf84ea3 = head do PR)` | PR docs-only |
| Dry-run negativo | idem, `--head 9cffb60c4bba21447523a25a1d16503b66c59b2d --mode enforce` | **exit 1** · `❌ Sem parecer APROVADO cobrindo este head` (head anterior ao merge não casa) | PR docs-only |

**Reprodução do dry-run:** worktree `cms-docs` (branch do PR docs-only, base `origin/main` `ce90958`); `scripts/check-gate2-review.mjs` é o da `main` (`ce90958`). O gate casa `pr: "#243"` + `head: d5bb3cf` (exato); o parecer da S3 (`gate2-anti-forja-env-cms-review.md`, `pr: #240`) é descartado por `pr=#240 ≠ #243`, e o head intermediário `9cffb60` não casa.

## Rodadas

### Rodada 1 — 2026-12-26 — head `d5bb3cf` — `APROVADO` · 0 `[BLOQUEANTE]` · 0 `[ALTO]` · 0 `[MÉDIO]` · 1 `[SUGESTÃO]` (S5 nova; S4 fechada)

| # | Severidade | Local (`Arquivo:linha`) | Achado | Evidência |
| :--- | :--- | :--- | :--- | :--- |
| — | — | — | **Nenhum achado novo `[BLOQUEANTE]`/`[ALTO]`/`[MÉDIO]`**: o commit de fix troca o teste para resolver o env efetivo do passo (`step > job`) e usá-lo como ref alvo; workflow e runtime intocados | `git diff 8668277..d5bb3cf`; suíte 114/961; tabela de mutações acima |
| S4 | `[SUGESTÃO]` **(fechada)** | `apps/api/tests/gate2-anti-forja.test.ts:75-111,199,233` × `.github/workflows/gate2-review.yml:60` | Era: o teste lia só o env **do job**; um `env: GATE2_TARGET_REF: ${{ github.event.pull_request.head.sha }}` no **passo** do gate sobrescreve o do job no runner (precedência step > job) e a suíte ficava **3 passed** | Mutação do env no PASSO agora ⇒ **1 failed \| 2 passed**; env no job ⇒ **1 failed \| 2 passed**; ver §Fechados |
| S5 | `[SUGESTÃO]` (nova) | `apps/api/tests/gate2-anti-forja.test.ts:104-111` × `.github/workflows/gate2-review.yml:60-72` | Sonda vizinha da S4: um passo **anterior** do job que escreva `GATE2_TARGET_REF=…head.sha` em `$GITHUB_ENV` é lido pelo runner no passo do gate, mas não está em `job.env`/`step.env` — a suíte fica **3 passed**. Mesma classe, **subsumida pela dívida N3** em migração (`cms#244` / `schemas#28`, `pull_request_target`, aguardando a Actions event policy do admin; `actions/policies` = `total_count: 0`); por isso `[SUGESTÃO]` e **sem card novo** (não reabrir) | Sonda `gh_env_prev_step` (mutação no YAML do scratch): **3 passed** (não detecta) |

**S4 — antes → depois:** antes (`8668277`, já na `main` por `#240`): `gateTargetRef()` lia `job.env.GATE2_TARGET_REF` e `runGateStep` injetava esse valor no bash; um `env:` no passo era invisível para o teste (3 passed). Depois (`9cffb60`/`d5bb3cf`): `gateStep()` localiza o passo (`:75-83`); `gateTargetRef()` resolve `{ ...job.env, ...gateStep(job).env }` (`:105`, passo vence) e lança se ausente (`:107-109`); `runGateStep(repo, targetRef = gateTargetRef())` (`:199`) usa o efetivo. A propriedade anti-forja do passo (E-A/E-B/E-C) continua valendo e agora uma mutação do env **no passo** também torna a suíte vermelha.

## Fechados

| Achado | Commit | Evidência do fechamento |
| :--- | :--- | :--- |
| S4 `[SUGESTÃO]` (rodada 1 do parecer `gate2-anti-forja-env-cms`, card `t_471a921a`) | `9cffb60c4bba21447523a25a1d16503b66c59b2d` (head congelado `d5bb3cf84ea3c091181d29434afff035a9d3c809`) | `gateStep()` `:75-83`; `gateTargetRef()` `:104-111` (`effective = { ...job.env, ...gateStep(job).env }` em `:105`; throw `:107-109`); `runGateStep(repo, targetRef = gateTargetRef())` `:199`; E-A afirma `origin/main` (`:233`) e `fetch-depth: 0` (`:234`); **mutações** (worktree scratch, YAML restaurado por bytes): env no PASSO ⇒ 1 failed / 2 passed (`expected '${{ … }}' to be 'origin/main'`), env no job ⇒ 1 failed / 2 passed, passo → script ⇒ 2 failed / 1 passed, workflow-level ⇒ 3 failed, sem mutação ⇒ 3 passed, reformat ⇒ 3 passed; blob `7332d6be` = o do `schemas#27` |

## Pendências

| # | Severidade | Descrição | Card | Dono |
| :--- | :--- | :--- | :--- | :--- |
| S5 | `[SUGESTÃO]` | Sonda vizinha da S4: passo ANTERIOR do job exportando `GATE2_TARGET_REF=…head.sha` em `$GITHUB_ENV` — a suíte não vê (3 passed). Subsumida pela dívida N3 em migração (`pull_request_target`; `cms#244` / `schemas#28` abertos, `actions/policies` = 0, aguardando event policy do admin). Não reabrir card | `t_2b76109d` (PRs `cms#244` / `schemas#28`) | `@infra` |
| N3 | `[MÉDIO]` (fora do diff) | Definição do workflow ainda vem do merge ref em `pull_request`; mitigação em `cms#244` / `schemas#28` (`pull_request_target`, bloqueado pela Actions event policy em repo público) | `t_2b76109d` (PRs `cms#244` / `schemas#28`) | `@infra` |

## LGPD

| # | Item | Resultado | Evidência / motivo do N/A |
| :--- | :--- | :--- | :--- |
| 1 | Base legal e finalidade | `N/A` | Sem tratamento novo de dado pessoal: o diff é um teste de CI (anti-forja do GATE 2). |
| 2 | Minimização | `N/A` | Nenhum dado novo coletado ou armazenado. |
| 3 | PII em logs/URLs/analytics | `OK` | Saída do teste só marcadores sintéticos (`MARCADOR-REF-BASE`/`MARCADOR-ARVORE-DO-PR`) e paths; fixture de identidade usa `gate2@test.local` (`gate2-fixture`) — sintético, TLD `.local`; nenhum nome, e-mail real, IP ou token. |
| 4 | Dado de menor | `N/A` | `sem coleta de dado de menor no portal` — inalterado. |
| 5 | Retenção e descarte | `OK` | Repos sintéticos dos fixtures ficam em `mkdtemp` (`:181`) e são removidos no `afterAll` (`:215-223`); worktrees/probes do revisor ficam no scratch (fora do repo). |
| 6 | Direitos do titular | `N/A` | Nenhum dado pessoal novo; direitos inalterados. |
| 7 | Fixtures e ambientes não-produção | `OK` | Teste cria repos git descartáveis com identidade sintética (`gate2@test.local`); dry-run é worktree local em scratch; nenhum dado real; nenhuma credencial em evidência. |

## STRIDE

`risco_efetivo: alto` (endurecimento de gate de segurança que governa o merge na `main`; card de infra/CI, sem spec).

| Categoria | Ameaça | Mitigação verificada | Evidência (`path:line`) / teste | Situação |
| :--- | :--- | :--- | :--- | :--- |
| **S** — Falsificação | PR troca o env `GATE2_TARGET_REF` do job **ou do passo** para o head do PR e o anti-forja passa a arquivar `scripts/` do PR (forja) | O teste lê o env **efetivo** (`step > job`) do YAML, afirma `origin/main` e o usa como ref alvo dos casos; mutar o env (job ou passo) ⇒ suíte vermelha | `gate2-anti-forja.test.ts:104-111,199,233`; mutações job/passo ⇒ 1 failed / 2 passed; `workflows/gate2-review.yml:36,60-72` | **OK** — ressalvas S5 (`$GITHUB_ENV`) e N3 (workflow do merge ref) |
| **T** — Adulteração | PR adultera o allowlist, o `fetch-depth` do checkout (perde o merge-base) ou o próprio script | Allowlist e script vêm do ref base; `fetch-depth: 0` afirmado no teste; mutações env/fetch/passo reprovam | `checkoutFetchDepth()` `:114-122`, assert `:234`; mutação passo ⇒ 2 failed / 1 passed; `scripts/check-gate2-review.mjs` (loadAllowlist) na `main` | **OK** — ressalvas S5/N3 |
| **R** — Repúdio | Não fica registrado qual script/ref julgou o PR | O passo imprime `GATE 2: executando o gate do ref base '<ref>' (<short-sha>) — árvore do PR ignorada.` no log | log CI run `51896803101`; `workflows/gate2-review.yml:66` | **OK** |
| **I** — Vazamento | A mudança passa a expor segredo/dado | Diff só de teste (1 arquivo, +38/−19); Gitleaks/Trivy 0 no range e no head; saída do teste só marcadores e paths; fixtures sem dado real | Gitleaks 8.30.1; Trivy 0.77.0; `git diff 8668277..d5bb3cf` | **OK** |
| **D** — Negação de serviço | O teste cria repos/commits temporários e spawna bash; novo parse do YAML por caso | 3 casos locais em 2,32 s (suíte inteira 46,58 s); `timeout-minutes: 5` inalterado; o workflow não mudou | vitest 2,32 s; `workflows/gate2-review.yml:27` | **OK** |
| **E** — Elevação de privilégio | Gate tornar-se bypassável e liberar merge sem revisão | Script do ref base + fail-closed; env efetivo (job + passo) e `fetch-depth` fixados pelo teste (mutação reprova); resíduos (S5 `$GITHUB_ENV` / N3 workflow do merge ref) rastreados fora do diff | mutações job/passo/workflow-level; dry-run `--head d5bb3cf` (0) × `--head 9cffb60` (1); S5/N3 | **OK** — ressalvas S5/N3 documentadas |

## Não verificado neste range

- **`schemas#27` (head `03f1150`):** coberto pelo parecer irmão `docs/reviews/gate2-anti-forja-step-env-schemas-review.md` (`cross_repo: "estudemarxismo/schemas#27"`).
- **Mitigação plena do arquivo de workflow (`pull_request_target`):** fora deste diff — PRs `cms#244` / `schemas#28` abertos (`t_2b76109d`), aguardando a Actions event policy do admin (`actions/policies` = `total_count: 0` nos dois repos).
- **Re-disparo do `GATE 2` do #243:** feito após o merge deste parecer na `main` — `gh run rerun 51896803101` (ou `edited`/reopen no PR); o `GATE 2` só avalia em evento de PR.

## Checklist de release

- [x] Diff = commit de fix `9cffb60` (S4) + merge de `origin/main` `d5bb3cf` na branch `fix/gate2-anti-forja-step-env-t_a8d92cf0`; só o teste, sem `package.json`/lock (sem bump — commit `test` não bumpa, D5).
- [x] `CHANGELOG.md` `N/A`: a entrada de Segurança da feature anti-forja já está em `[Unreleased]` do `#234` (mergeado).
- [x] CI do head `d5bb3cf`: 6 SUCCESS + `GATE 2` FAIL por design.
- [x] Merge **squash** na `main` (GATE 2 do PO); rollback: `git revert <squash>` em PR de revert com `refs estudemarxismo/site#113` (o diff não toca runtime).
- [x] Condições de merge: (1) `#243` e `schemas#27` `MERGEABLE` (`CLEAN`) e CI verde no head final `d5bb3cf` / `03f1150` — verificado: 6 e 5 SUCCESS + `GATE 2` vermelho por design; (2) este PR docs-only entra na `main` **primeiro** (isento do GATE 2 — `docs/**` na allowlist); (3) re-disparar o `GATE 2` do `#243` (`gh run rerun 51896803101`) e do `schemas#27` (`gh run rerun 51896822332`) após o merge do parecer → deve ficar **PASS**; (4) não aplicar `gate2-exempt`; (5) squash no merge dos PRs de código.
- [x] Pós-merge: acompanhar `t_2b76109d` (`cms#244` / `schemas#28` — `pull_request_target` + event policy do admin); não acoplar a este PR.

## Referências

- Card `t_ace88bc5` (parecer) · origem: S4 do parecer `docs/reviews/gate2-anti-forja-env-cms-review.md` (card `t_471a921a`) · implementação `t_a8d92cf0` · Issue `estudemarxismo/site#113` · PR `estudemarxismo/cms#243` (head congelado `d5bb3cf`)
- Parecer irmão: [`gate2-anti-forja-step-env-schemas-review.md`](./gate2-anti-forja-step-env-schemas-review.md) (cross-repo PR `estudemarxismo/schemas#27`, head `03f1150`)
- `.github/workflows/gate2-review.yml` · `scripts/check-gate2-review.mjs` · `apps/api/tests/gate2-anti-forja.test.ts`
- Evidência do revisor (scratch/workspace, fora do repo): harness `s4-mut.cjs`, `cms-probes.jsonl`/`schemas-probes.jsonl`, `semgrep-243.json`/`semgrep-27.json`, `trivy-243.json`/`trivy-27*.json`; worktrees `cms-head`, `schemas-head`, `cms-mut`, `schemas-mut`, `cms-preview`, `schemas-preview`, `cms-docs`
