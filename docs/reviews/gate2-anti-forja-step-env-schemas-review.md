---
feature: gate2-anti-forja-step-env-schemas
issue: "#113"
cross_repo: "estudemarxismo/schemas#27"
range: e8e9fc828b79a5f91d20a30fcae2310265902bbf..03f115008052ab4a1451872714d96a309a5d1ae7
head: 03f115008052ab4a1451872714d96a309a5d1ae7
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
  - achado: "S4 [SUGESTÃO] (rodada 1 do parecer gate2-anti-forja-env-schemas, card t_471a921a) — o teste lia só o env do JOB: um env GATE2_TARGET_REF no PASSO do gate sobrescreve o do job no runner (precedência step > job) e a suíte ficava 3 passed"
    commit: 31574e90219f70b3948324d0da343259ebdb9988
    teste: "tests/infra-config.test.ts:75-111 (gateStep + gateTargetRef leem o env efetivo { ...job.env, ...gateStep(job).env }) + :199 (runGateStep usa o efetivo como default) + :233 (E-A afirma origin/main); mutação env no PASSO ⇒ 1 failed | 2 passed; env no job ⇒ 1 failed | 2 passed; sem mutação ⇒ 3 passed; head congelado 03f115008052 (merge de origin/main, blob 7332d6be)"
---

# Review `@sec` — `gate2-anti-forja-step-env` (schemas) — PR #27

> **Cross-repo (D2 do PO, 26/12/2026):** o `estudemarxismo/schemas` não hospeda `docs/reviews/`; este parecer vive no irmão `cms` e declara `cross_repo: "estudemarxismo/schemas#27"` com `head:` = SHA do PR do `schemas` (convenção do `docs/runbooks/gate2-review-check.md` do `schemas`, §Modo cross-repo).

- **Card:** `t_ace88bc5` (rodada 1) · origem: S4 `[SUGESTÃO]` do parecer `gate2-anti-forja-env-schemas` (card `t_471a921a`) · implementação `t_a8d92cf0` (`@infra`) · **Issue:** `estudemarxismo/site#113` · **PR:** `estudemarxismo/schemas#27` (`main` ← `fix/gate2-anti-forja-step-env-t_a8d92cf0`)
- **Head congelado:** `03f115008052ab4a1451872714d96a309a5d1ae7` (`merge: integra origin/main na branch (resolve conflito do teste anti-forja mantendo a versao da branch — S4, t_a8d92cf0)`), filho do fix `31574e9` (`test(gate2): o teste anti-forja le o env EFETIVO do passo (job + step) — S4 do parecer t_471a921a`) e de `e8e9fc8` (squash da S3 `#26` na main)
- **Base do commit / merge-base:** `e8e9fc828b79a5f91d20a30fcae2310265902bbf` (`baseRefOid` do PR; `merge-base` com `origin/main` = `e8e9fc8`; `origin/main` no veredito = `5d26ffc`)
- **Range congelado:** `e8e9fc828b79a5f91d20a30fcae2310265902bbf..03f115008052ab4a1451872714d96a309a5d1ae7` — `git diff` = **1 arquivo**, +38/−19 (`tests/infra-config.test.ts`; blob base `028e12bb` → head `7332d6be` — **byte-idêntico** ao `apps/api/tests/gate2-anti-forja.test.ts` do `cms#243`). Topologia: `fcc07f2` (S3, conteúdo já squashado em `e8e9fc8`) + `31574e9` (fix S4) + merge `03f1150` (sem mudança de árvore: `git diff 31574e9 03f1150` vazio)
- **Revisor:** @sec (AppSec + QA) · **Rodada:** 1 · **Data:** 26/12/2026
- **Veredito:** **`APROVADO`** para o range congelado — 0 `[BLOQUEANTE]`, 0 `[ALTO]`, 0 `[MÉDIO]`, **1 `[SUGESTÃO]`** (S5, nova — sonda vizinha da S4, subsumida pela dívida N3); **S4 fechada** em `31574e9` (head congelado `03f1150`).
- **Estado do PR no veredito:** OPEN; `headRefOid=03f1150`, `baseRefOid=e8e9fc8`; `mergeable=MERGEABLE` / `mergeStateStatus=BLOCKED` — **só** pelo check obrigatório `GATE 2 — parecer @sec` (run `51896822332`, `failure`: `❌ Sem parecer APROVADO cobrindo este head`, candidatos `cross_repo=estudemarxismo/schemas#24/#25/#26 ≠ #27`), que este parecer fecha (via cross-repo) quando entrar na `main` do `cms`. Check-runs do head: **5 SUCCESS** (`verify`, `docs`, `Semgrep`, `Trivy`, `Gitleaks`) + **1 FAILURE por design** (`GATE 2`). `git merge-tree --write-tree 5d26ffc 03f1150` = exit 0 (limpo, tree `59a07d1`); preview de merge `19692c1` (`5d26ffc` + head) ⇒ `git diff 5d26ffc 19692c1 --stat` = 1 arquivo +38/−19 e suíte **6 arquivos / 74 testes** (a `main` já traz `tests/gate2-self-review-forge.test.ts` do `#25`).

## Resumo executivo

Fecha a **S4** do parecer da rodada 1 do `gate2-anti-forja-env` do `schemas` (`t_471a921a`): o teste comportamental passou a resolver o **env efetivo do passo** como o runner do GitHub Actions. O arquivo é **byte-idêntico** ao do `cms#243` (blob `7332d6be`), como já era na S3 (`028e12bb`).

- `gateStep()` (`tests/infra-config.test.ts:75-83`) localiza o passo anti-forja pelo `run` (fonte de `run` e `env`); `gateStepRun()` (`:86-92`) foi refatorado sobre ele.
- `gateTargetRef()` (`:104-111`) resolve `{ ...job.env, ...gateStep(job).env }.GATE2_TARGET_REF` — precedência **step > job**; ausente ou vazio ⇒ `throw` (fail-closed).
- `runGateStep(repo, targetRef = gateTargetRef())` (`:199`) usa o ref **efetivo** como default dos casos; E-A afirma `origin/main` (`:233`) e `fetch-depth: 0` (`:234`).
- **E-A/E-B/E-C mantidos e nenhum `it` novo**: o arquivo segue com **3 casos**; suíte do `schemas` em **5 arquivos / 68 testes**; workflow intocado (sha256 `1f80da24…` em main e head).

**Verificado por reprodução própria (não pelo relato do autor).** Harness próprio `s4-mut.cjs` (scratch do revisor) sobre worktrees descartáveis `schemas-mut` (detached `03f1150`) e `cms-mut` (detached `d5bb3cf`), `node_modules` = junction de `t_a8d92cf0/wt-schemas` e `t_a8d92cf0/wt-cms` (mesmo commit/lock); cada mutação é aplicada só no `.github/workflows/gate2-review.yml` do scratch e restaurada por bytes ao fim (`restored: true`, `git status --porcelain` vazio em todos os casos):

| Cenário (mutação no YAML do scratch) | schemas | cms | Efeito / mensagem |
| :--- | :--- | :--- | :--- |
| Sem mutação | **3 passed** | **3 passed** | — |
| S3 — `GATE2_TARGET_REF: origin/main` → `${{ github.event.pull_request.head.sha }}` no **job** | **1 failed \| 2 passed** | **1 failed \| 2 passed** | E-A: `expected '${{ github.event.pull_request.head.sh…' to be 'origin/main'` |
| **S4** — `env: GATE2_TARGET_REF: ${{ github.event.pull_request.head.sha }}` no **passo** do gate | **1 failed \| 2 passed** | **1 failed \| 2 passed** | E-A falha em `gateTargetRef() === 'origin/main'` — **na base dava 3 passed** |
| Passo → `run: node scripts/check-gate2-review.mjs` (bloco inteiro) | **2 failed \| 1 passed** | **2 failed \| 1 passed** | E-A (`MARCADOR-ARVORE-DO-PR`) e E-B; E-C passa |
| `GATE2_TARGET_REF` movido para `env:` de topo (workflow-level), removido do job | **3 failed** | **3 failed** | fail-closed: `gateTargetRef` lança `env GATE2_TARGET_REF ausente no passo/job` |
| Reformat YAML (chomp `-` no bloco `run`, `name:` entre aspas) | **3 passed** | **3 passed** | não quebra o teste |
| **Sonda S5** — passo ANTERIOR escreve `GATE2_TARGET_REF=…head.sha` em `$GITHUB_ENV` | **3 passed** | **3 passed** | a suíte não vê — `[SUGESTÃO]`, subsumida pelo N3 |
| Compat — teste S4 contra o workflow do `schemas#28` (`5811642`) e do `cms#244` (`dfa0a2f`; sha256 `31fe8097…`, idêntico em `690b80a`) | **3 passed** | **3 passed** | compatível com a migração `pull_request_target` |

A sonda S5 é o único resíduo novo: um passo ANTERIOR do mesmo job pode exportar `GATE2_TARGET_REF` via `$GITHUB_ENV`; o runner lê esse valor no passo seguinte, mas o teste só parseia `job.env`/`step.env` do YAML. É a mesma classe da S3/S4, subsumida pela dívida **N3** em migração (`cms#244` / `schemas#28` — `pull_request_target`; `gh api repos/estudemarxismo/schemas/actions/policies` = `total_count: 0`, aguardando a Actions event policy do admin) — registrada como `[SUGESTÃO]`, sem reabrir card.

Nenhum achado novo `[BLOQUEANTE]`/`[ALTO]`/`[MÉDIO]`. Sem segredo, sem dado pessoal, sem dependência nova (`package.json`/lock intocados), sem mudança de runtime nem do contrato publicado.

## Escopo do diff (`e8e9fc8..03f1150`: 1 arquivo, +38/−19)

| Arquivo | Δ | O que muda |
| :--- | :--- | :--- |
| `tests/infra-config.test.ts` | +38/−19 | `WorkflowStep.env?` (`:50`); `gateStep()` (`:75-83`); `gateStepRun()` (`:86-92`) sobre `gateStep()`; `gateTargetRef()` (`:104-111`) resolve `{ ...job.env, ...gateStep(job).env }` (step > job) e lança se ausente; `runGateStep` (`:199`) usa o efetivo; E-A/E-B/E-C preservados (`:226-273`) |

**Escopo cirúrgico:** o range contra a `main` é o arquivo do card; o workflow (`.github/workflows/gate2-review.yml`) é byte-idêntico ao da `main` (`GATE2_TARGET_REF: origin/main` em `:38`, `fetch-depth: 0` em `:59`, passo anti-forja em `:69-81`); sem remoção de teste/asserção (E-A/E-B/E-C preservados; `afterAll` de limpeza inalterado, `:215-223`). O merge `03f1150` não altera a árvore.

## Contrato × card (`t_ace88bc5`, origem S4 do parecer `t_471a921a`)

| Pede | Verificado no head | Situação |
| :--- | :--- | :--- |
| S4: computar o env efetivo como o runner (`{ ...job.env, ...step.env }`, passo vence) | `gateTargetRef()` `:104-111` (`const effective = { ...job.env, ...gateStep(job).env }` em `:105`) | OK |
| S4: `runGateStep` usa esse valor como default do ref alvo | `:199` (`targetRef: string = gateTargetRef()`) | OK |
| S4: ausente ⇒ throw, fail-closed | `:107-109`; sonda workflow-level ⇒ **3 failed** | OK |
| S4: manter E-A/E-B/E-C; passo → script continua reprovando; reformat passa | E-A `:226-251`, E-B `:253-262`, E-C `:264-273`; passo ⇒ 2 failed / 1 passed; reformat ⇒ 3 passed | OK |
| Um arquivo por repo, sem `it` novo, contagens inalteradas (schemas 5/68) | `git diff` = 1 arquivo (+38/−19); vitest 5/68; 3 casos no arquivo | OK |
| PR cita `refs estudemarxismo/site#113` e o card `t_a8d92cf0` | corpo do PR e commit `31574e9` citam `t_a8d92cf0` e `estudemarxismo/site#113` | OK |
| Nenhuma mudança no workflow, em runtime ou em contrato cross-repo | workflow sha256 `1f80da24…` idêntico main × head; `package.json`/lock/schema intocados | OK |
| Parecer `APROVADO` cobrindo o head final `03f1150` pelo modo cross-repo (`cross_repo: "estudemarxismo/schemas#27"`) | este arquivo (`cross_repo` no frontmatter, `head: 03f11500…`) + parecer irmão `gate2-anti-forja-step-env-cms-review.md` (`pr: "#243"`, `head: d5bb3cf…`) | OK |

## Checks determinísticos

Ambiente do revisor: Windows 11 (Git Bash), `git 2.56.1.windows.1`, `node v26.15.1`, `npm 11.6.2`. Worktrees descartáveis: `schemas-head` (detached `03f1150`), `cms-head` (detached `d5bb3cf`), `schemas-mut`/`cms-mut` (mesmos commits, mutações), `schemas-preview` (`19692c1` = merge `5d26ffc` + `03f1150`) e `cms-preview` (`5bab4ff` = merge `ce90958` + `d5bb3cf`); `node_modules` = junction de `t_a8d92cf0/wt-schemas|wt-cms` (mesmo commit/lock). Working tree do clone canônico e do worktree do `@infra` intocados pelo revisor.

| Check | Comando · versão | Saída (exit · contagem) | SHA |
| :--- | :--- | :--- | :--- |
| Testes | `npm test` · vitest 4.1.12 | exit 0 · **5 arquivos / 68 testes passed** (2,24 s) | `03f1150` |
| Teste anti-forja | `node node_modules/vitest/vitest.mjs run tests/infra-config.test.ts` | exit 0 · **1 arquivo / 3 passed** (1,99 s) | `03f1150` |
| Suíte no preview de merge | `npm test` em `19692c1` (main `5d26ffc` + head) | exit 0 · **6 arquivos / 74 testes passed** (5,96 s) | `19692c1` |
| Mutação S4 (env no PASSO) | `schemas-mut` + `vitest run tests/infra-config.test.ts` | exit 1 · **1 failed / 2 passed** (E-A em `gateTargetRef()`) | scratch (`03f1150` + mutação) |
| Mutação S3 (env no job) | idem | exit 1 · **1 failed / 2 passed** | scratch |
| Mutação passo → `node scripts/check-gate2-review.mjs` | idem | exit 1 · **2 failed / 1 passed** (E-A/E-B; E-C passa) | scratch |
| Sonda workflow-level env | idem | exit 1 · **3 failed** (fail-closed) | scratch |
| Reformat do YAML (chomp `-`, `name` com aspas) | idem | exit 0 · **3 passed** | scratch |
| Sonda S5 (`$GITHUB_ENV` de passo anterior) | idem | exit 0 · **3 passed** — não detecta (SUGESTÃO, subsumida pelo N3) | scratch |
| Compat `schemas#28` (`5811642`) / `cms#244` (`dfa0a2f`) | idem, YAML substituído pelo do PR de migração | exit 0 · **3 passed** nos dois | scratch |
| Lint | `npm run lint` · eslint | exit 0 · **0 erros** | `03f1150` |
| Typecheck | `npm run typecheck` · TypeScript 5.9.3 | exit 0 | `03f1150` |
| Build | `npm run build` · TypeScript 5.9.3 | exit 0 | `03f1150` |
| Semgrep (arquivo do PR) | `semgrep scan --json --metrics=off --config p/default --config p/secrets --config p/owasp-top-ten --config p/typescript tests/infra-config.test.ts` · **1.190.0** | exit 0 · **215 regras · 1 arquivo · 0 findings · 0 errors** | `03f1150` |
| Trivy | `trivy fs --scanners vuln,secret,misconfig --severity CRITICAL,HIGH --exit-code 1 --format json .` · **0.77.0** · DB `2026-12-25 19:14:42Z` | exit 0 · flags do CI: `Results 0` (pacotes são dev-only e o Trivy os suprime sem `--include-dev-deps`); com `--include-dev-deps`: **Results 1 target** (`package-lock.json` npm) · **0 vulns / 0 segredos / 0 misconfigs** | `03f1150` |
| Gitleaks | `gitleaks detect --config .gitleaks.toml --redact --no-banner --log-opts=e8e9fc8..03f1150` · **8.30.1** | exit 0 · **2 commits** (o merge é pulado pelo `--log-opts`) · ~5,1 KB · **no leaks** | `03f1150` |
| Gitleaks (merge) | `git show 03f1150` piped to `gitleaks stdin --config .gitleaks.toml --redact --no-banner` | exit 0 · ~281 bytes · **no leaks** | `03f1150` |
| CI do head | `gh api repos/estudemarxismo/schemas/commits/03f1150/check-runs` | **5 SUCCESS** + **1 FAILURE por design** (`GATE 2`, run `51896822332`) | `03f1150` |
| Log do CI do GATE 2 | `gh run view 51896822332 -R estudemarxismo/schemas --log` | `GATE 2: executando o gate do ref base 'origin/main' (e8e9fc8) — árvore do PR ignorada.` → `❌ Sem parecer APROVADO cobrindo este head` (candidatos `cross_repo=…schemas#24/#25/#26 ≠ #27`) | `03f1150` |
| Merge-tree main × head | `git merge-tree --write-tree 5d26ffc 03f1150` | **exit 0** (limpo; tree `59a07d1`) | `5d26ffc` |
| Blob do teste | `git rev-parse 03f1150:tests/infra-config.test.ts` | `7332d6be8365785f0bed3751429c68f222d927b6` (idêntico ao `cms#243`) | `03f1150` |
| Workflow | sha256 em main e head | `1f80da2449ebe0267907db5909b0bde6f5efc0c265425484b4eddf1086a7ed48` (idêntico) | `03f1150` |
| Dry-run cross-repo — head congelado | `node scripts/check-gate2-review.mjs --repo estudemarxismo/schemas --pr 27 --base 5d26ffc8c73e52743ccb7daf91f03775d993a590 --head 03f115008052ab4a1451872714d96a309a5d1ae7 --author opedropontes --mode enforce --siblings estudemarxismo/cms --api-base http://127.0.0.1:<porta>` (mock local servindo `docs/reviews/` do commit do PR docs-only do `cms`) | **exit 0** · `✅ Parecer APROVADO localizado — estudemarxismo/cms:docs/reviews/gate2-anti-forja-step-env-schemas-review.md (head 03f115008052 = head do PR)` | PR docs-only |
| Dry-run cross-repo negativo | idem, mock servindo `docs/reviews/` da `main` do `cms` (`ce90958`, sem o parecer novo) | **exit 1** · `❌ Sem parecer APROVADO cobrindo este head` | PR docs-only |

**Reprodução do dry-run:** script do `schemas` na `main` (`5d26ffc`, `scripts/check-gate2-review.mjs`); a busca cross-repo real via GitHub API só enxerga o parecer depois do merge do PR docs-only na `main` do `cms` — por isso o mock local (mesmo procedimento da rodada 1 do `#26`). O parser casa `cross_repo: "estudemarxismo/schemas#27"` + `head: 03f1150` (exato) e exige `verdict: APROVADO`.

## Rodadas

### Rodada 1 — 2026-12-26 — head `03f1150` — `APROVADO` · 0 `[BLOQUEANTE]` · 0 `[ALTO]` · 0 `[MÉDIO]` · 1 `[SUGESTÃO]` (S5 nova; S4 fechada)

| # | Severidade | Local (`Arquivo:linha`) | Achado | Evidência |
| :--- | :--- | :--- | :--- | :--- |
| — | — | — | **Nenhum achado novo `[BLOQUEANTE]`/`[ALTO]`/`[MÉDIO]`**: o commit de fix troca o teste para resolver o env efetivo do passo (`step > job`) e usá-lo como ref alvo; workflow e runtime intocados | `git diff e8e9fc8..03f1150`; suíte 5/68; tabela de mutações acima |
| S4 | `[SUGESTÃO]` **(fechada)** | `tests/infra-config.test.ts:75-111,199,233` × `.github/workflows/gate2-review.yml:69` | Era: o teste lia só o env **do job**; um `env: GATE2_TARGET_REF: ${{ github.event.pull_request.head.sha }}` no **passo** do gate sobrescreve o do job no runner (precedência step > job) e a suíte ficava **3 passed** | Mutação do env no PASSO agora ⇒ **1 failed \| 2 passed**; env no job ⇒ **1 failed \| 2 passed**; ver §Fechados |
| S5 | `[SUGESTÃO]` (nova) | `tests/infra-config.test.ts:104-111` × `.github/workflows/gate2-review.yml:69-81` | Sonda vizinha da S4: um passo **anterior** do job que escreva `GATE2_TARGET_REF=…head.sha` em `$GITHUB_ENV` é lido pelo runner no passo do gate, mas não está em `job.env`/`step.env` — a suíte fica **3 passed**. Mesma classe, **subsumida pela dívida N3** em migração (`cms#244` / `schemas#28`, `pull_request_target`, aguardando a Actions event policy do admin; `actions/policies` = `total_count: 0`); por isso `[SUGESTÃO]` e **sem card novo** (não reabrir) | Sonda `gh_env_prev_step` (mutação no YAML do scratch): **3 passed** (não detecta) |

**S4 — antes → depois:** antes (`e8e9fc8`, já na `main` por `#26`): `gateTargetRef()` lia `job.env.GATE2_TARGET_REF` e `runGateStep` injetava esse valor no bash; um `env:` no passo era invisível para o teste (3 passed). Depois (`31574e9`/`03f1150`): `gateStep()` localiza o passo (`:75-83`); `gateTargetRef()` resolve `{ ...job.env, ...gateStep(job).env }` (`:105`, passo vence) e lança se ausente (`:107-109`); `runGateStep(repo, targetRef = gateTargetRef())` (`:199`) usa o efetivo. A propriedade anti-forja do passo (E-A/E-B/E-C) continua valendo e agora uma mutação do env **no passo** também torna a suíte vermelha.

## Fechados

| Achado | Commit | Evidência do fechamento |
| :--- | :--- | :--- |
| S4 `[SUGESTÃO]` (rodada 1 do parecer `gate2-anti-forja-env-schemas`, card `t_471a921a`) | `31574e90219f70b3948324d0da343259ebdb9988` (head congelado `03f115008052ab4a1451872714d96a309a5d1ae7`) | `gateStep()` `:75-83`; `gateTargetRef()` `:104-111` (`effective = { ...job.env, ...gateStep(job).env }` em `:105`; throw `:107-109`); `runGateStep(repo, targetRef = gateTargetRef())` `:199`; E-A afirma `origin/main` (`:233`) e `fetch-depth: 0` (`:234`); **mutações** (worktree scratch, YAML restaurado por bytes): env no PASSO ⇒ 1 failed / 2 passed (`expected '${{ … }}' to be 'origin/main'`), env no job ⇒ 1 failed / 2 passed, passo → script ⇒ 2 failed / 1 passed, workflow-level ⇒ 3 failed, sem mutação ⇒ 3 passed, reformat ⇒ 3 passed; blob `7332d6be` = o do `cms#243` |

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
| 7 | Fixtures e ambientes não-produção | `OK` | Teste cria repos git descartáveis com identidade sintética (`gate2@test.local`); mock do dry-run é servidor local em 127.0.0.1 com o próprio parecer; nenhum dado real; nenhuma credencial em evidência. |

## STRIDE

`risco_efetivo: alto` (endurecimento de gate de segurança que governa o merge na `main`; card de infra/CI, sem spec).

| Categoria | Ameaça | Mitigação verificada | Evidência (`path:line`) / teste | Situação |
| :--- | :--- | :--- | :--- | :--- |
| **S** — Falsificação | PR troca o env `GATE2_TARGET_REF` do job **ou do passo** para o head do PR e o anti-forja passa a arquivar `scripts/` do PR (forja) | O teste lê o env **efetivo** (`step > job`) do YAML, afirma `origin/main` e o usa como ref alvo dos casos; mutar o env (job ou passo) ⇒ suíte vermelha | `infra-config.test.ts:104-111,199,233`; mutações job/passo ⇒ 1 failed / 2 passed; `workflows/gate2-review.yml:38,69-81` | **OK** — ressalvas S5 (`$GITHUB_ENV`) e N3 (workflow do merge ref) |
| **T** — Adulteração | PR adultera o allowlist, o `fetch-depth` do checkout (perde o merge-base) ou o próprio script | Allowlist e script vêm do ref base; `fetch-depth: 0` afirmado no teste; mutações env/fetch/passo reprovam | `checkoutFetchDepth()` `:114-122`, assert `:234`; mutação passo ⇒ 2 failed / 1 passed; `scripts/check-gate2-review.mjs` (loadAllowlist) na `main` | **OK** — ressalvas S5/N3 |
| **R** — Repúdio | Não fica registrado qual script/ref julgou o PR | O passo imprime `GATE 2: executando o gate do ref base '<ref>' (<short-sha>) — árvore do PR ignorada.` no log | log CI run `51896822332`; `workflows/gate2-review.yml:75` | **OK** |
| **I** — Vazamento | A mudança passa a expor segredo/dado | Diff só de teste (1 arquivo, +38/−19); Gitleaks/Trivy 0 no range e no head; saída do teste só marcadores e paths; fixtures sem dado real | Gitleaks 8.30.1; Trivy 0.77.0; `git diff e8e9fc8..03f1150` | **OK** |
| **D** — Negação de serviço | O teste cria repos/commits temporários e spawna bash; novo parse do YAML por caso | 3 casos locais em 1,99 s (suíte inteira 2,24 s); `timeout-minutes: 5` inalterado; o workflow não mudou | vitest 1,99 s; `workflows/gate2-review.yml:29` | **OK** |
| **E** — Elevação de privilégio | Gate tornar-se bypassável e liberar merge sem revisão | Script do ref base + fail-closed; env efetivo (job + passo) e `fetch-depth` fixados pelo teste (mutação reprova); resíduos (S5 `$GITHUB_ENV` / N3 workflow do merge ref) rastreados fora do diff | mutações job/passo/workflow-level; dry-run cross-repo `03f1150` (0) × docs da main sem o parecer (1); S5/N3 | **OK** — ressalvas S5/N3 documentadas |

## Não verificado neste range

- **Leitura cross-repo real via GitHub API:** o dry-run usou mock local em 127.0.0.1; o caminho real (`GATE2_SIBLINGS=estudemarxismo/cms,…`) será exercido pelo próprio `GATE 2` do `#27` após este parecer (cross-repo) entrar na `main` do `cms` — é o teste real do marker `cross_repo` para `estudemarxismo/schemas#27`.
- **Mitigação plena do arquivo de workflow (`pull_request_target`):** fora deste diff — PRs `schemas#28` / `cms#244` abertos (`t_2b76109d`), aguardando a Actions event policy do admin (`actions/policies` = `total_count: 0` nos dois repos).
- **Re-disparo do `GATE 2` do #27:** feito após o merge deste parecer na `main` do `cms` — `gh run rerun 51896822332` (ou `edited`/reopen no PR).

## Checklist de release

- [x] Diff = commit de fix `31574e9` (S4) + merge de `origin/main` `03f1150` na branch `fix/gate2-anti-forja-step-env-t_a8d92cf0`; só o teste, sem `package.json`/lock (sem bump — commit `test` não bumpa, D5).
- [x] `CHANGELOG.md` `N/A`: a entrada de Segurança da feature anti-forja já está em `[Unreleased]` do `#24` (mergeado).
- [x] CI do head `03f1150`: 5 SUCCESS + `GATE 2` FAIL por design.
- [x] Merge **squash** na `main` do `schemas` (GATE 2 do PO); rollback: `git revert <squash>` em PR de revert com `refs estudemarxismo/site#113` (o diff não toca runtime nem o contrato publicado).
- [x] Condições de merge: (1) `schemas#27` e `cms#243` `MERGEABLE` (`CLEAN`) e CI verde no head final `03f1150` / `d5bb3cf` — verificado: 5 e 6 SUCCESS + `GATE 2` vermelho por design; (2) o PR docs-only do `cms` entra na `main` **primeiro** (isento do GATE 2 — `docs/**` na allowlist); (3) re-disparar o `GATE 2` do `#27` (`gh run rerun 51896822332`) e do `#243` (`gh run rerun 51896803101`) após o merge do parecer → deve ficar **PASS**; (4) não aplicar `gate2-exempt`; (5) squash no merge dos PRs de código.
- [x] Pós-merge: acompanhar `t_2b76109d` (`schemas#28` / `cms#244` — `pull_request_target` + event policy do admin); não acoplar a este PR.

## Referências

- Card `t_ace88bc5` (parecer) · origem: S4 do parecer `docs/reviews/gate2-anti-forja-env-schemas-review.md` (card `t_471a921a`) · implementação `t_a8d92cf0` · Issue `estudemarxismo/site#113` · PR `estudemarxismo/schemas#27` (head congelado `03f1150`)
- Parecer irmão: [`gate2-anti-forja-step-env-cms-review.md`](./gate2-anti-forja-step-env-cms-review.md) (PR `estudemarxismo/cms#243`, head `d5bb3cf`)
- `docs/runbooks/gate2-review-check.md` (`schemas`) · `.github/workflows/gate2-review.yml` · `scripts/check-gate2-review.mjs` · `tests/infra-config.test.ts`
- Evidência do revisor (scratch/workspace, fora do repo): harness `s4-mut.cjs`, `schemas-probes.jsonl`/`cms-probes.jsonl`, `semgrep-27.json`/`semgrep-243.json`, `trivy-27*.json`/`trivy-243.json`; worktrees `schemas-head`, `cms-head`, `schemas-mut`, `cms-mut`, `schemas-preview`, `cms-preview`, `cms-docs`
