---
feature: gate2-anti-forja-env-schemas
issue: "#113"
cross_repo: "estudemarxismo/schemas#26"
range: 2a7d3919d88e4121997c2bc2e331750c0a5af914..fcc07f2ce734a4fc4176944ac397f6c71c6f604f
head: fcc07f2ce734a4fc4176944ac397f6c71c6f604f
reviewed_at: 2026-12-26T00:45:00-03:00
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
  - achado: "S3 [SUGESTÃO] (rodada 2 do parecer gate2-anti-forja-schemas, card t_8d6ec4eb) — teste comportamental não fixava GATE2_TARGET_REF nem fetch-depth: 0 do YAML: mutar o env do job para o head do PR deixava a suíte verde (3 passed)"
    commit: fcc07f2ce734a4fc4176944ac397f6c71c6f604f
    teste: "tests/infra-config.test.ts:89-106 (gateTargetRef/checkoutFetchDepth leem o YAML) + :181 (runGateStep usa o env do job como default) + :214-215 (asserções); mutação env→head sha ⇒ 1 failed | 2 passed; fetch-depth 0→1 ⇒ 1 failed | 2 passed; sem mutação ⇒ 3 passed"
---

# Review `@sec` — `gate2-anti-forja-env` (schemas) — PR #26

> **Cross-repo (D2 do PO, 26/12/2026):** o `estudemarxismo/schemas` não hospeda `docs/reviews/`; este parecer vive no irmão `cms` e declara `cross_repo: "estudemarxismo/schemas#26"` com `head:` = SHA do PR do `schemas` (convenção do `docs/runbooks/gate2-review-check.md` do `schemas`, §Modo cross-repo).

- **Card:** `t_471a921a` (rodada 1) · origem: S3 do parecer do card `t_8d6ec4eb` · implementação `t_45dca0d3` (`@infra`) · **Issue:** `estudemarxismo/site#113` · **PR:** `estudemarxismo/schemas#26` (`main` ← `fix/gate2-anti-forja-env-t_45dca0d3`)
- **Head congelado:** `fcc07f2ce734a4fc4176944ac397f6c71c6f604f` (`test(gate2): o teste anti-forja le GATE2_TARGET_REF/fetch-depth do YAML (S3 do parecer t_8d6ec4eb)`, filho de `2a7d391`)
- **Base do commit / merge-base:** `2a7d3919d88e4121997c2bc2e331750c0a5af914` (`= origin/main`)
- **Range congelado:** `2a7d3919d88e4121997c2bc2e331750c0a5af914..fcc07f2ce734a4fc4176944ac397f6c71c6f604f` — **1 commit**, **1 arquivo**, +76/−10 (`tests/infra-config.test.ts`; blob base `08c8eb51`, head `028e12bb` — **byte-idêntico** ao `apps/api/tests/gate2-anti-forja.test.ts` do `cms#240`)
- **Revisor:** @sec (AppSec + QA) · **Rodada:** 1 · **Data:** 26/12/2026
- **Veredito:** **`APROVADO`** para o range congelado — 0 `[BLOQUEANTE]`, 0 `[ALTO]`, 0 `[MÉDIO]`, **1 `[SUGESTÃO]`** (S4, nova — resíduo de cobertura da mesma classe, subsumido pela dívida N3); **S3 fechada** em `fcc07f2`.
- **Estado do PR no veredito:** OPEN; `headRefOid=fcc07f2`, `baseRefOid=2a7d391`; `mergeable=MERGEABLE` / `mergeStateStatus=BLOCKED` — **só** pelo check obrigatório `GATE 2 — parecer @sec` (run `51889691754`, `failure`: `❌ Sem parecer APROVADO cobrindo este head`), que este parecer fecha (via cross-repo) quando entrar na `main` do `cms`. Check-runs do head: **5 SUCCESS** (`verify`, `docs`, `Semgrep`, `Trivy`, `Gitleaks`) + **1 FAILURE por design** (`GATE 2`). `git merge-tree --write-tree 2a7d391 fcc07f2` = exit 0 (limpo).

## Resumo executivo

Fecha a **S3** do parecer da rodada 2 do `gate2-anti-forja` do `schemas` (`t_8d6ec4eb`): o teste comportamental do anti-forja passou a **ler do YAML parseado** o que antes o próprio teste injetava. O arquivo é **byte-idêntico** ao do `cms#240` (mesmo blob `028e12bb`), como já era na rodada anterior (base `08c8eb51` nos dois).

- `gateTargetRef()` (`tests/infra-config.test.ts:89-95`) lê `doc.jobs['gate2-parecer'].env.GATE2_TARGET_REF` e lança se ausente; E-A afirma `=== 'origin/main'` (`:214`).
- `runGateStep(repo, targetRef = gateTargetRef())` (`:181`) usa o **valor do workflow** como ref alvo dos casos — a mutação do env muda o que o teste **executa**, não só uma asserção.
- `checkoutFetchDepth()` (`:98-106`) lê `with['fetch-depth']` do step `actions/checkout`; E-A afirma `=== 0` (`:215`).
- **E-A/E-B/E-C mantidos e nenhum `it` novo**: o arquivo segue com **3 casos**; suíte do `schemas` em **5 arquivos / 68 testes**; nada mais mudou (workflow, runtime ou contrato publicado).

**Verificado por reprodução própria (não pelo relato do autor).** Worktree descartável `rev-26` (detached `fcc07f2`, `node_modules` = junction do worktree `t_37f37a63/wt-schemas` do mesmo commit); mutação aplicada só no `.github/workflows/gate2-review.yml` do scratch e restaurada por bytes a cada caso (`restored: True`, `git status --porcelain` vazio ao fim):

| Cenário (mutação no YAML do scratch) | Resultado no teste anti-forja | Mensagem / efeito |
| :--- | :--- | :--- |
| Sem mutação | **3 passed** | — |
| `GATE2_TARGET_REF: origin/main` → `${{ github.event.pull_request.head.sha }}` | **1 failed \| 2 passed** | `expected '${{ github.event.pull_request.head.sh…' to be 'origin/main'` (E-A) |
| `fetch-depth: 0` → `fetch-depth: 1` | **1 failed \| 2 passed** | `expected 1 to be +0` (E-A) |
| Passo → `run: node scripts/check-gate2-review.mjs` | **2 failed \| 1 passed** | E-A recebe `MARCADOR-ARVORE-DO-PR`; E-B recebe `MARCADOR-REF-BASE` (E-C passa) |
| Reformat (bloco escalar com chomp `-`, `name:` entre aspas) | **3 passed** | não quebra o teste |
| Sonda extra A — `GATE2_TARGET_REF` movido para `env:` de topo (workflow-level) e removido do job | **3 failed** | `gateTargetRef()` lança `env GATE2_TARGET_REF ausente no job gate2-parecer` — **fail-closed** |
| Sonda extra B — `env: GATE2_TARGET_REF: ${{ github.event.pull_request.head.sha }}` no **passo** do gate | **3 passed** | **achado S4** (resíduo; precedência step > job no runner não é lida pelo teste) |

A sonda B é o único resíduo encontrado: no runner o `env:` do passo sobrescreve o do job, e `runGateStep` injeta no bash o valor lido do **job** (`:187`), então o teste não vê o override. É `[SUGESTÃO]` (mesma classe, subsumido pela dívida N3 — o arquivo de workflow ainda vem do merge ref em `pull_request`: `t_9c23e7de`/`t_56f9aaeb`) e vira o card `t_a8d92cf0` (`@infra`).

Nenhum achado novo `[BLOQUEANTE]`/`[ALTO]`/`[MÉDIO]`. Sem segredo, sem dado pessoal, sem dependência nova (`package.json`/lock intocados), sem mudança de runtime.

## Escopo do diff (`2a7d391..fcc07f2`: 1 commit, 1 arquivo, +76/−10)

| Arquivo | Δ | O que muda |
| :--- | :--- | :--- |
| `tests/infra-config.test.ts` | +76/−10 | tipos `WorkflowStep`/`WorkflowJob` (`:44-58`); `gateJob()` (`:62-70`, lança se o job `gate2-parecer` sumir); `gateStepRun(job = gateJob())` (`:72-81`); `gateTargetRef()` (`:89-95`, lê `job.env.GATE2_TARGET_REF`, exige string não-vazia); `checkoutFetchDepth()` (`:98-106`, lê `with['fetch-depth']` do step `actions/checkout`); `runGateStep(repo, targetRef = gateTargetRef())` (`:181`); E-A afirma `origin/main` e `0` (`:214-215`) e usa `runGateStep(repo)` (`:227`); E-B/E-C idem (`:240`, `:251`) |

**Escopo cirúrgico:** o range contra a `main` é o arquivo do card; o workflow (`.github/workflows/gate2-review.yml`) está idêntico ao da `main` (`GATE2_TARGET_REF: origin/main` em `:38`, `fetch-depth: 0` em `:59`, passo anti-forja em `:69-81`); sem remoção de teste/asserção (E-A/E-B/E-C preservados).

## Contrato × card (`t_45dca0d3`)

| Pede | Verificado no head | Situação |
| :--- | :--- | :--- |
| S3: ler `doc.jobs['gate2-parecer'].env.GATE2_TARGET_REF` e afirmar `origin/main`; usar como `targetRef` do `runGateStep` | `tests/infra-config.test.ts:89-95`, `:181`, `:214` | OK |
| S3: afirmar `fetch-depth: 0` no step de checkout | `:98-106`, `:215` | OK |
| S3: manter E-A/E-B/E-C; mutação do passo continua reprovando E-A/E-B; reformat passa | E-A `:208-232`, E-B `:234-243`, E-C `:245-254`; mutações: passo ⇒ 2 failed / 1 passed; reformat ⇒ 3 passed | OK |
| Um arquivo por repo, sem `it` novo, contagens inalteradas (schemas 5/68) | `git diff --stat` = 1 arquivo (+76/−10); vitest 5/68; 3 casos no arquivo | OK |
| PR cita `refs estudemarxismo/site#113` e o card `t_45dca0d3` | corpo do PR cita `refs t_45dca0d3` e `refs estudemarxismo/site#113`; o commit (`git show -s fcc07f2`) cita `refs estudemarxismo/site#113, refs t_8d6ec4eb` | OK |
| Nenhuma mudança no workflow, em runtime ou em contrato cross-repo | `git diff 2a7d391..fcc07f2 --stat` = só o teste; workflow/schema/package/lock intocados | OK |
| Parecer `APROVADO` cobrindo o head `fcc07f2` pelo modo cross-repo (`cross_repo: "estudemarxismo/schemas#26"`) | este arquivo (`cross_repo` no frontmatter, `head: fcc07f2…`) + parecer irmão `gate2-anti-forja-env-cms-review.md` (`pr: "#240"`, `head: 893396d…`) | OK |

## Checks determinísticos

Ambiente do revisor: Windows 11 (Git Bash), `git 2.56.1.windows.1`, `node v26.15.1`, `npm 11.6.2`. Worktree descartável `rev-26` (detached `fcc07f2`; `node_modules` = junction de `t_37f37a63/wt-schemas`, mesmo commit/lock; mutações feitas só nele, restaurado por bytes ao fim). Working tree do clone canônico e do worktree do `@infra` intocados pelo revisor.

| Check | Comando · versão | Saída (exit · contagem) | SHA |
| :--- | :--- | :--- | :--- |
| Testes | `node node_modules/vitest/vitest.mjs run` · vitest 4.1.12 | exit 0 · **5 arquivos / 68 testes passed** (2,30 s) | `fcc07f2` |
| Teste anti-forja | `node node_modules/vitest/vitest.mjs run tests/infra-config.test.ts` | exit 0 · **1 arquivo / 3 passed** (2,27 s) | `fcc07f2` |
| Mutação env do job → head do PR | scratch `rev-26` + `vitest run tests/infra-config.test.ts` | exit 1 · **1 failed / 2 passed** (`expected '${{ github.event.pull_request.head.sh…' to be 'origin/main'`) | scratch (`fcc07f2` + mutação) |
| Mutação `fetch-depth: 0` → `1` | idem | exit 1 · **1 failed / 2 passed** (`expected 1 to be +0`) | scratch |
| Mutação passo → `node scripts/check-gate2-review.mjs` | idem | exit 1 · **2 failed / 1 passed** (E-A/E-B; E-C passa) | scratch |
| Reformat do YAML (chomp `-`, `name` com aspas) | idem | exit 0 · **3 passed** | scratch |
| Sonda: env no PASSO (override) | idem | exit 0 · **3 passed** — achado S4 (não detecta) | scratch |
| Sonda: env movido para workflow-level (removido do job) | idem | exit 1 · **3 failed** — fail-closed (`gateTargetRef` lança) | scratch |
| Lint | `npm run lint` · eslint | exit 0 · **0 erros** | `fcc07f2` |
| Typecheck | `node node_modules/typescript/bin/tsc -p tsconfig.json --noEmit` · TypeScript 5.9.3 | exit 0 | `fcc07f2` |
| Build | `node node_modules/typescript/bin/tsc -p tsconfig.json` | exit 0 | `fcc07f2` |
| Semgrep (arquivo do PR) | `semgrep scan --json --metrics=off --config p/default --config p/secrets --config p/owasp-top-ten --config p/typescript tests/infra-config.test.ts` · **1.190.0** | exit 0 · **215 regras · 1 arquivo · 0 findings · 0 errors** | `fcc07f2` |
| Semgrep (baseline) | idem + `--baseline-commit 2a7d391` · **1.190.0** | exit 0 · 1145 regras · **0 arquivos analisados** no worktree (`git worktree` usa `.git` arquivo) — cobertura feita pela linha acima + CI | `fcc07f2` |
| Trivy | `trivy fs --scanners vuln,secret,misconfig --severity CRITICAL,HIGH --exit-code 1 --format json` · **0.77.0** · DB `2026-12-25 19:14:42Z` | exit 0 · flags do CI: `Results 0` (pacotes são dev-only e o Trivy os suprime sem `--include-dev-deps`); com `--include-dev-deps`: **Results 1 target** (`package-lock.json` npm) · **0 vulns / 0 segredos / 0 misconfigs** | `fcc07f2` |
| Gitleaks | `gitleaks detect --config .gitleaks.toml --redact --no-banner --log-opts=2a7d391..fcc07f2` · **8.30.1** | exit 0 · **1 commit · ~2,9 KB · no leaks** | `fcc07f2` |
| CI do head | `gh api repos/estudemarxismo/schemas/commits/fcc07f2/check-runs` | **5 SUCCESS** (`verify`, `docs`, `Semgrep`, `Trivy`, `Gitleaks`) + **1 FAILURE por design** (`GATE 2`, run `51889691754`) | `fcc07f2` |
| Log do CI do GATE 2 | `gh run view 51889691754 --log` | `GATE 2: executando o gate do ref base 'origin/main' (2a7d391) — árvore do PR ignorada.` → `❌ Sem parecer APROVADO cobrindo este head`; candidato antigo `cross_repo=estudemarxismo/schemas#24 ≠ estudemarxismo/schemas#26` | `fcc07f2` |
| Dry-run cross-repo — head congelado | `node scripts/check-gate2-review.mjs --repo estudemarxismo/schemas --pr 26 --base 2a7d391 --head fcc07f2 --author opedropontes --mode enforce --siblings estudemarxismo/cms --api-base http://127.0.0.1:<porta>` (mock local servindo `docs/reviews/` do commit do PR docs-only) | **exit 0** · `✅ Parecer APROVADO localizado — estudemarxismo/cms:docs/reviews/gate2-anti-forja-env-schemas-review.md (head fcc07f2ce734 = head do PR)` | PR docs-only |
| Dry-run cross-repo negativo | idem, mock servindo o parecer antigo (`head 1e41f03`, `cross_repo: …#24`) | **exit 1** · `❌ Sem parecer APROVADO cobrindo este head` (não casa por engano) | PR docs-only |
| Merge-tree `origin/main` × head | `git merge-tree --write-tree 2a7d391 fcc07f2` | **exit 0** (limpo) | `2a7d391` |

**Reprodução do dry-run:** script do `schemas` na `main` (`2a7d391`, `scripts/check-gate2-review.mjs`); a busca cross-repo real via GitHub API só enxerga o parecer depois do merge do PR docs-only na `main` do `cms` — por isso o mock local (mesmo procedimento da rodada 2 do `schemas#24`). O parser casa `cross_repo: "estudemarxismo/schemas#26"` + `head: fcc07f2` (exato) e exige `verdict: APROVADO`.

## Rodadas

### Rodada 1 — 2026-12-26 — head `fcc07f2` — `APROVADO` · 0 `[BLOQUEANTE]` · 0 `[ALTO]` · 0 `[MÉDIO]` · 1 `[SUGESTÃO]` (S4 nova; S3 fechada)

| # | Severidade | Local (`Arquivo:linha`) | Achado | Evidência |
| :--- | :--- | :--- | :--- | :--- |
| — | — | — | **Nenhum achado novo `[BLOQUEANTE]`/`[ALTO]`/`[MÉDIO]`**: o commit único troca o teste para ler o env do job e o `fetch-depth` do checkout e usar o ref do workflow; workflow e runtime intocados | `git diff 2a7d391..fcc07f2`; suíte 5/68; tabela de mutações acima |
| S3 | `[SUGESTÃO]` **(fechada)** | `tests/infra-config.test.ts:89-106,181,214-215` × `.github/workflows/gate2-review.yml:38,59` | Era: o teste injetava `GATE2_TARGET_REF=origin/main` por si (`runGateStep(repo, 'origin/main')`) e não lia o env do job no YAML; mutar o env do job para o head do PR deixava a suíte **3 passed** | Mutação do env do job agora ⇒ **1 failed \| 2 passed**; `fetch-depth` ⇒ **1 failed \| 2 passed**; ver §Fechados |
| S4 | `[SUGESTÃO]` (nova) | `tests/infra-config.test.ts:89-95,181` × `.github/workflows/gate2-review.yml:69` | O teste lê o env **do job**; um `env: GATE2_TARGET_REF: ${{ github.event.pull_request.head.sha }}` no **passo** do gate sobrescreve o do job no runner (precedência step > job) e a suíte fica **3 passed** — `runGateStep` injeta o valor do job no bash (`:187`), ignorando o env do passo. Mesma classe da S3, subsumido pela dívida N3 (workflow do merge ref: `t_9c23e7de`/`t_56f9aaeb`); por isso `[SUGESTÃO]`. **Sugestão:** computar o env **efetivo** como o runner (`{ ...job.env, ...step.env }`, passo vence) e afirmar `GATE2_TARGET_REF === 'origin/main'`; ou afirmar `step.env?.GATE2_TARGET_REF === undefined`. Card `t_a8d92cf0` (`@infra`) | Sonda `step_env_override` (mutação no YAML do scratch): **3 passed** (não detecta); sonda workflow-level: **3 failed** (fail-closed) |

**S3 — antes → depois:** antes (`1e41f03`, já na `main` por `#24`): `runGateStep(repo, 'origin/main')` com literal do teste; `gateStepRun()` só `doc.jobs['gate2-parecer'].steps`. Depois (`fcc07f2`): `gateTargetRef()`/`checkoutFetchDepth()` leem `job.env.GATE2_TARGET_REF` e `with['fetch-depth']` do YAML; `runGateStep(repo)` usa o default `gateTargetRef()`; E-A afirma o valor exato (`origin/main`) e `0`. A propriedade anti-forja do passo (E-A/E-B/E-C) continua valendo e agora uma mutação do **env** também torna a suíte vermelha.

## Fechados

| Achado | Commit | Evidência do fechamento |
| :--- | :--- | :--- |
| S3 `[SUGESTÃO]` (rodada 2 do parecer `gate2-anti-forja-schemas`, card `t_8d6ec4eb`) | `fcc07f2ce734a4fc4176944ac397f6c71c6f604f` | `gateTargetRef()` `:89-95` + `checkoutFetchDepth()` `:98-106`; `runGateStep(repo, targetRef = gateTargetRef())` `:181`; E-A assere `origin/main` e `0` (`:214-215`); **mutações** (worktree scratch, YAML restaurado por bytes): env→head sha ⇒ 1 failed / 2 passed (`expected '${{ … }}' to be 'origin/main'`), `fetch-depth: 0`→`1` ⇒ 1 failed / 2 passed (`expected 1 to be +0`), sem mutação ⇒ 3 passed, reformat ⇒ 3 passed; blob `028e12bb` = o do `cms#240` |

## Pendências

| # | Severidade | Descrição | Card | Dono |
| :--- | :--- | :--- | :--- | :--- |
| S4 | `[SUGESTÃO]` | Teste lê o env do **job**; `env:` no **passo** sobrescreve `GATE2_TARGET_REF` no runner e a suíte fica verde (3 passed). Ler o env efetivo (job ∪ step, passo vence) ou afirmar ausência de override no passo | `t_a8d92cf0` | `@infra` |
| N2 | `[MÉDIO]` (fora do diff) | Auto-parecer via `inPr`/`preferHead` no check (`schemas`) — fix em PR aberto `schemas#25` | `t_3625ab93` (PR `schemas#25`; parecer no `cms` PR `#241`, já mergeado) | `@infra` |
| N3 | `[MÉDIO]` (fora do diff) | Definição do workflow vem do merge ref em `pull_request` | `t_9c23e7de` / `t_56f9aaeb` | `@infra` |

## LGPD

| # | Item | Resultado | Evidência / motivo do N/A |
| :--- | :--- | :--- | :--- |
| 1 | Base legal e finalidade | `N/A` | Sem tratamento novo de dado pessoal: o diff é um teste de CI (anti-forja do GATE 2). |
| 2 | Minimização | `N/A` | Nenhum dado novo coletado ou armazenado. |
| 3 | PII em logs/URLs/analytics | `OK` | Saída do teste só marcadores sintéticos (`MARCADOR-REF-BASE`/`MARCADOR-ARVORE-DO-PR`) e paths; fixture de identidade usa `gate2@test.local` (`gate2-fixture`) — sintético, TLD `.local`; nenhum nome, e-mail real, IP ou token. |
| 4 | Dado de menor | `N/A` | `sem coleta de dado de menor no portal` — inalterado. |
| 5 | Retenção e descarte | `OK` | Repos sintéticos dos fixtures ficam em `mkdtemp` e são removidos no `afterAll` (`:197-205`); worktrees/probes do revisor ficam no scratch (fora do repo). |
| 6 | Direitos do titular | `N/A` | Nenhum dado pessoal novo; direitos inalterados. |
| 7 | Fixtures e ambientes não-produção | `OK` | Teste cria repos git descartáveis com identidade sintética (`gate2@test.local`); mock do dry-run é servidor local em 127.0.0.1 com o próprio parecer; nenhum dado real; nenhuma credencial em evidência. |

## STRIDE

`risco_efetivo: alto` (endurecimento de gate de segurança que governa o merge na `main`; card de infra/CI, sem spec).

| Categoria | Ameaça | Mitigação verificada | Evidência (`path:line`) / teste | Situação |
| :--- | :--- | :--- | :--- | :--- |
| **S** — Falsificação | PR troca o env `GATE2_TARGET_REF` do job para o head do PR e o anti-forja passa a arquivar `scripts/` do PR (forja) | O teste lê `GATE2_TARGET_REF` do YAML, afirma `origin/main` e o usa como ref alvo dos casos; mutar o env ⇒ suíte vermelha | `infra-config.test.ts:89-95,181,214`; mutação env ⇒ 1 failed / 2 passed; `workflows/gate2-review.yml:38,69-81` | **OK** — ressalva S4 (env no passo) e N3 (workflow do merge ref) |
| **T** — Adulteração | PR adultera o allowlist, o `fetch-depth` do checkout (perde o merge-base) ou o próprio script | Allowlist e script vêm do ref base; `fetch-depth: 0` agora afirmado no teste; mutações env/fetch/passo reprovam | `checkoutFetchDepth()` `:98-106`, assert `:215`; mutação `fetch-depth: 1` ⇒ 1 failed / 2 passed; `scripts/check-gate2-review.mjs` (loadAllowlist) na `main` | **OK** — ressalvas S4/N3 |
| **R** — Repúdio | Não fica registrado qual script/ref julgou o PR | O passo imprime `GATE 2: executando o gate do ref base '<ref>' (<short-sha>) — árvore do PR ignorada.` no log | log CI run `51889691754`; `workflows/gate2-review.yml:75` | **OK** |
| **I** — Vazamento | A mudança passa a expor segredo/dado | Diff só de teste (1 arquivo, +76/−10); Gitleaks/Trivy 0 no range e no head; saída do teste só marcadores e paths; fixtures sem dado real | Gitleaks 8.30.1; Trivy 0.77.0; `git diff 2a7d391..fcc07f2` | **OK** |
| **D** — Negação de serviço | O teste cria repos/commits temporários e spawna bash; ganho de parse do YAML por caso | 3 casos locais em 2,27 s (suíte inteira 2,30 s); `timeout-minutes: 5` inalterado; o workflow não mudou | vitest 2,27 s; `workflows/gate2-review.yml:29` | **OK** |
| **E** — Elevação de privilégio | Gate tornar-se bypassável e liberar merge sem revisão | Script do ref base + fail-closed; env do job e `fetch-depth` fixados pelo teste (mutação reprova); resíduos (env no passo S4 / workflow do merge ref N3 / auto-parecer N2) rastreados fora do diff | mutações env/fetch/passo; dry-run cross-repo `fcc07f2` (0) × parecer antigo `1e41f03` (1); S4/N2/N3 | **OK** — ressalvas S4/N2/N3 documentadas |

## Não verificado neste range

- **Leitura cross-repo real via GitHub API:** o dry-run usou mock local em 127.0.0.1; o caminho real (`GATE2_SIBLINGS=estudemarxismo/cms,estudemarxismo/site`) será exercido pelo próprio `GATE 2` do `#26` após este parecer (cross-repo) entrar na `main` do `cms` — é o teste real do marker `cross_repo`.
- **Mitigação plena do arquivo de workflow (`pull_request_target`) e remoção de `inPr`/`preferHead`:** fora deste diff (`t_9c23e7de`/`t_56f9aaeb`; `t_3625ab93`, com PR `schemas#25` aberto).
- **Re-disparo do `GATE 2` do `#26`:** feito após o merge deste parecer na `main` do `cms` — `gh run rerun 51889691754`.

## Checklist de release

- [x] Diff = 1 commit em `fix/gate2-anti-forja-env-t_45dca0d3` (`fcc07f2`); só o teste, sem `package.json`/lock (sem bump — commit `test` não bumpa, D5).
- [x] `CHANGELOG.md` `N/A`: a entrada de Segurança da feature anti-forja já está em `[Unreleased]` do `#24` (mergeado).
- [x] CI do head `fcc07f2`: 5 SUCCESS + `GATE 2` FAIL por design.
- [x] Merge **squash** na `main` do `schemas` (GATE 2 do PO); rollback: `git revert <squash>` em PR de revert com `refs estudemarxismo/site#113` (o diff não toca runtime nem o contrato publicado).
- [x] Condições de merge: (1) este parecer (e o irmão do `cms#240`) entrar na `main` do `cms`; (2) re-disparar o `GATE 2` do `#26` (`gh run rerun 51889691754`) e do `cms#240` (`gh run rerun 51889670697`) → deve ficar **PASS**; (3) não aplicar `gate2-exempt` (o caminho previsto é o parecer cross-repo); (4) squash no merge do PR de código.
- [x] Pós-merge: acompanhar `t_9c23e7de`/`t_56f9aaeb` (workflow do merge ref), `t_3625ab93` (inPr/preferHead — PR `schemas#25`) e o card da S4 (`t_a8d92cf0`); não acoplar a este PR.

## Referências

- Card `t_471a921a` (parecer) · origem: S3 do parecer do card `t_8d6ec4eb` (`docs/reviews/gate2-anti-forja-schemas-review.md`) · implementação `t_45dca0d3` · S4: `t_a8d92cf0` · Issue `estudemarxismo/site#113` · PR `estudemarxismo/schemas#26` (head congelado `fcc07f2`)
- Parecer irmão: [`gate2-anti-forja-env-cms-review.md`](./gate2-anti-forja-env-cms-review.md) (PR `estudemarxismo/cms#240`, head `893396d`)
- `docs/runbooks/gate2-review-check.md` (schemas) · `.github/workflows/gate2-review.yml` · `scripts/check-gate2-review.mjs` · `tests/infra-config.test.ts`
- Evidência do revisor (scratch, fora do repo): `mut_t471.py`/`mut_t471.out`, `semgrep-26*.json`, `trivy-26*.json`; worktree `rev-26` (mutações); mock cross-repo `mock_crossrepo_471.mjs`
