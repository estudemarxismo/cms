---
feature: gate2-anti-forja-env-cms
issue: "#113"
pr: "#240"
range: a9949ccde6278d1f11ceac90fa32aaa2e662729a..893396d774d981ae48307b789fc108e3d74804bc
head: 893396d774d981ae48307b789fc108e3d74804bc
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
  - achado: "S3 [SUGESTÃO] (rodada 3 do parecer gate2-anti-forja-cms, card t_8d6ec4eb) — teste comportamental não fixava GATE2_TARGET_REF nem fetch-depth: 0 do YAML: mutar o env do job para o head do PR deixava a suíte verde (3 passed)"
    commit: 893396d774d981ae48307b789fc108e3d74804bc
    teste: "apps/api/tests/gate2-anti-forja.test.ts:89-106 (gateTargetRef/checkoutFetchDepth leem o YAML) + :181 (runGateStep usa o env do job como default) + :214-215 (asserções); mutação env→head sha ⇒ 1 failed | 2 passed; fetch-depth 0→1 ⇒ 1 failed | 2 passed; sem mutação ⇒ 3 passed"
---

# Review `@sec` — `gate2-anti-forja-env` (cms) — PR #240

- **Card:** `t_471a921a` (rodada 1) · origem: S3 do parecer do card `t_8d6ec4eb` · implementação `t_45dca0d3` (`@infra`) · **Issue:** `estudemarxismo/site#113` · **PR:** `estudemarxismo/cms#240` (`main` ← `fix/gate2-anti-forja-env-t_45dca0d3`)
- **Head congelado:** `893396d774d981ae48307b789fc108e3d74804bc` (`test(gate2): o teste anti-forja le GATE2_TARGET_REF/fetch-depth do YAML (S3 do parecer t_8d6ec4eb)`, filho de `a9949cc`)
- **Base do commit / merge-base:** `a9949ccde6278d1f11ceac90fa32aaa2e662729a` (`= origin/main` na abertura do PR)
- **Range congelado:** `a9949ccde6278d1f11ceac90fa32aaa2e662729a..893396d774d981ae48307b789fc108e3d74804bc` — **1 commit**, **1 arquivo**, +76/−10 (`apps/api/tests/gate2-anti-forja.test.ts`; blob base `08c8eb51`, head `028e12bb` — idêntico ao `tests/infra-config.test.ts` do `schemas#26`)
- **Revisor:** @sec (AppSec + QA) · **Rodada:** 1 · **Data:** 26/12/2026
- **Veredito:** **`APROVADO`** para o range congelado — 0 `[BLOQUEANTE]`, 0 `[ALTO]`, 0 `[MÉDIO]`, **1 `[SUGESTÃO]`** (S4, nova — resíduo de cobertura da mesma classe, subsumido pela dívida N3); **S3 fechada** em `893396d`.
- **Estado do PR no veredito:** OPEN; `headRefOid=893396d`, `baseRefOid=a9949cc`; `mergeable=MERGEABLE` / `mergeStateStatus=BLOCKED` — **só** pelo check obrigatório `GATE 2 — parecer @sec` (run `51889670697`, `failure`: `❌ Sem parecer APROVADO cobrindo este head`), que este parecer fecha quando entrar na `main`. Check-runs do head: **6 SUCCESS** (`Supply-chain, Lint, Typecheck, Unit & Build`, `Autodoc`, `E2E editorial`, `Semgrep`, `Trivy`, `Gitleaks`) + **1 FAILURE por design** (`GATE 2`). `origin/main` no veredito = `2b7394d` (merge do docs-only `cms#241`); `git merge-tree --write-tree origin/main 893396d` = exit 0 (limpo).

## Resumo executivo

Fecha a **S3** do parecer da rodada 3 do `gate2-anti-forja` (`t_8d6ec4eb`): o teste comportamental do anti-forja passou a **ler do YAML parseado** o que antes o próprio teste injetava.

- `gateTargetRef()` (`apps/api/tests/gate2-anti-forja.test.ts:89-95`) lê `doc.jobs['gate2-parecer'].env.GATE2_TARGET_REF` e lança se ausente; E-A afirma `=== 'origin/main'` (`:214`).
- `runGateStep(repo, targetRef = gateTargetRef())` (`:181`) passa a usar o **valor do workflow** como ref alvo dos casos — a mutação do env muda o que o teste **executa**, não só uma asserção.
- `checkoutFetchDepth()` (`:98-106`) lê `with['fetch-depth']` do step `actions/checkout`; E-A afirma `=== 0` (`:215`).
- **E-A/E-B/E-C mantidos e nenhum `it` novo**: o arquivo segue com **3 casos** e as suítes totais ficam **114 arquivos / 961 testes** (cms) e **5 arquivos / 68 testes** (schemas). Nada mais mudou (workflow, runtime, contrato cross-repo intactos).

**Verificado por reprodução própria (não pelo relato do autor).** Worktree descartável `rev-240` (detached `893396d`, `node_modules` = junction do worktree `t_37f37a63/wt-cms` do mesmo commit — junction removível sem tocar o original); mutação aplicada só no `.github/workflows/gate2-review.yml` do scratch e restaurada por bytes a cada caso (`restored: True`, `git status --porcelain` vazio ao fim):

| Cenário (mutação no YAML do scratch) | Resultado no teste anti-forja | Mensagem / efeito |
| :--- | :--- | :--- |
| Sem mutação | **3 passed** | — |
| `GATE2_TARGET_REF: origin/main` → `${{ github.event.pull_request.head.sha }}` | **1 failed \| 2 passed** | `expected '${{ github.event.pull_request.head.sh…' to be 'origin/main'` (E-A) |
| `fetch-depth: 0` → `fetch-depth: 1` | **1 failed \| 2 passed** | `expected 1 to be +0` (E-A) |
| Passo → `run: node scripts/check-gate2-review.mjs` | **2 failed \| 1 passed** | E-A recebe `MARCADOR-ARVORE-DO-PR`; E-B recebe `MARCADOR-REF-BASE` (E-C passa) |
| Reformat (bloco escalar com chomp `-`, `name:` entre aspas) | **3 passed** | não quebra o teste |
| Sonda extra A — `GATE2_TARGET_REF` movido para `env:` de topo (workflow-level) e removido do job | **3 failed** | `gateTargetRef()` lança `env GATE2_TARGET_REF ausente no job gate2-parecer` — **fail-closed** |
| Sonda extra B — `env: GATE2_TARGET_REF: ${{ github.event.pull_request.head.sha }}` no **passo** do gate | **3 passed** | **achado S4** (resíduo abaixo; precedência step > job no runner não é lida pelo teste) |

A sonda B é o único resíduo encontrado: no runner o `env:` do passo sobrescreve o do job, e `runGateStep` injeta no bash o valor lido do **job** (`:187`), então o teste não vê o override. É `[SUGESTÃO]` (mesma classe, subsumido pela dívida N3 — o arquivo de workflow ainda vem do merge ref em `pull_request`: `t_9c23e7de`/`t_56f9aaeb`) e vira o card `t_a8d92cf0` (`@infra`).

Nenhum achado novo `[BLOQUEANTE]`/`[ALTO]`/`[MÉDIO]`. Sem segredo, sem dado pessoal, sem dependência nova (`package.json`/lock intocados), sem mudança de runtime.

## Escopo do diff (`a9949cc..893396d`: 1 commit, 1 arquivo, +76/−10)

| Arquivo | Δ | O que muda |
| :--- | :--- | :--- |
| `apps/api/tests/gate2-anti-forja.test.ts` | +76/−10 | tipos `WorkflowStep`/`WorkflowJob` (`:44-58`); `gateJob()` (`:62-70`, lança se o job `gate2-parecer` sumir); `gateStepRun(job = gateJob())` (`:72-81`); `gateTargetRef()` (`:89-95`, lê `job.env.GATE2_TARGET_REF`, exige string não-vazia); `checkoutFetchDepth()` (`:98-106`, lê `with['fetch-depth']` do step `actions/checkout`); `runGateStep(repo, targetRef = gateTargetRef())` (`:181`); E-A afirma `origin/main` e `0` (`:214-215`) e usa `runGateStep(repo)` (`:227`); E-B/E-C idem (`:240`, `:251`) |

**Escopo cirúrgico:** o range contra a `main` é o arquivo do card; o workflow (`.github/workflows/gate2-review.yml`) está idêntico ao da `main` (`GATE2_TARGET_REF: origin/main` em `:36`, `fetch-depth: 0` em `:50`, passo anti-forja em `:60-72`); sem remoção de teste/asserção (E-A/E-B/E-C preservados; as asserções textuais da rodada 1, que a S1 tinha substituído, voltam agora como asserções de **config** lidas do YAML, `:214-215`).

## Contrato × card (`t_45dca0d3`)

| Pede | Verificado no head | Situação |
| :--- | :--- | :--- |
| S3: ler `doc.jobs['gate2-parecer'].env.GATE2_TARGET_REF` e afirmar `origin/main`; usar como `targetRef` do `runGateStep` | `apps/api/tests/gate2-anti-forja.test.ts:89-95`, `:181`, `:214` | OK |
| S3: afirmar `fetch-depth: 0` no step de checkout | `:98-106`, `:215` | OK |
| S3: manter E-A/E-B/E-C; mutação do passo continua reprovando E-A/E-B; reformat passa | E-A `:208-232`, E-B `:234-243`, E-C `:245-254`; mutações: passo ⇒ 2 failed / 1 passed; reformat ⇒ 3 passed | OK |
| Um arquivo por repo, sem `it` novo, contagens inalteradas (cms 114/961, schemas 5/68) | `git diff --stat` = 1 arquivo (+76/−10); vitest 114/961; 3 casos no arquivo | OK |
| PR cita `refs estudemarxismo/site#113` e o card `t_45dca0d3` | corpo do PR cita `refs t_45dca0d3` e `refs estudemarxismo/site#113`; o commit (`git show -s 893396d`) cita `refs estudemarxismo/site#113, refs t_8d6ec4eb` | OK |
| Nenhuma mudança no workflow, em runtime ou em contrato cross-repo | `git diff a9949cc..893396d --stat` = só o teste; workflow/schema/package/lock intocados | OK |
| Parecer `APROVADO` cobrindo o head `893396d`; entrada `cross_repo` para o `schemas#26` (`head fcc07f2`) | este arquivo + `docs/reviews/gate2-anti-forja-env-schemas-review.md` (`cross_repo: "estudemarxismo/schemas#26"`, `head: fcc07f2…`) | OK |

## Checks determinísticos

Ambiente do revisor: Windows 11 (Git Bash), `git 2.56.1.windows.1`, `node v26.15.1`, `npm 11.6.2`. Worktree descartável `rev-240` (detached `893396d`; `node_modules` = junction de `t_37f37a63/wt-cms`, mesmo commit/lock; mutações feitas só nele, restaurado por bytes ao fim). Working tree do clone canônico e do worktree do `@infra` intocados pelo revisor.

| Check | Comando · versão | Saída (exit · contagem) | SHA |
| :--- | :--- | :--- | :--- |
| Testes | `VITEST_MAX_WORKERS=4 node node_modules/vitest/vitest.mjs run` · vitest 4.1.12 | exit 0 · **114 arquivos / 961 testes passed** (52,00 s) | `893396d` |
| Teste anti-forja | `node node_modules/vitest/vitest.mjs run apps/api/tests/gate2-anti-forja.test.ts` | exit 0 · **1 arquivo / 3 passed** (2,25 s) | `893396d` |
| Mutação env do job → head do PR | scratch `rev-240` + `vitest run apps/api/tests/gate2-anti-forja.test.ts` | exit 1 · **1 failed / 2 passed** (`expected '${{ github.event.pull_request.head.sh…' to be 'origin/main'`) | scratch (`893396d` + mutação) |
| Mutação `fetch-depth: 0` → `1` | idem | exit 1 · **1 failed / 2 passed** (`expected 1 to be +0`) | scratch |
| Mutação passo → `node scripts/check-gate2-review.mjs` | idem | exit 1 · **2 failed / 1 passed** (E-A/E-B; E-C passa) | scratch |
| Reformat do YAML (chomp `-`, `name` com aspas) | idem | exit 0 · **3 passed** | scratch |
| Sonda: env no PASSO (override) | idem | exit 0 · **3 passed** — achado S4 (não detecta) | scratch |
| Sonda: env movido para workflow-level (removido do job) | idem | exit 1 · **3 failed** — fail-closed (`gateTargetRef` lança) | scratch |
| Lint | `npm run lint` · eslint 9 | exit 0 · **0 erros / 46 warnings** (pré-existentes) | `893396d` |
| Typecheck | `npm run typecheck` | exit 0 | `893396d` |
| Markdown | `npm run lint:md` · markdownlint-cli2 0.24.2 | exit 0 · **102 arquivos · 0 issues** | `893396d` |
| Semgrep (arquivo do PR) | `semgrep scan --json --metrics=off --config p/default --config p/secrets --config p/owasp-top-ten --config p/typescript apps/api/tests/gate2-anti-forja.test.ts` · **1.190.0** | exit 0 · **214 regras · 1 arquivo · 0 findings · 0 errors** | `893396d` |
| Semgrep (baseline) | idem + `--baseline-commit a9949cc` · **1.190.0** | exit 0 · 1145 regras · **0 arquivos analisados** no worktree (`git worktree` usa `.git` arquivo) — cobertura feita pela linha acima + CI | `893396d` |
| Trivy | `trivy fs --scanners vuln,secret,misconfig --severity CRITICAL,HIGH --exit-code 1 --format json` · **0.77.0** · DB `2026-12-25 19:14:42Z` | exit 0 · **Results 2 targets** (`package-lock.json` npm; `Dockerfile`) · **0 vulns / 0 segredos / 0 misconfigs** | `893396d` |
| Gitleaks | `gitleaks detect --config .gitleaks.toml --redact --no-banner --log-opts=a9949cc..893396d` · **8.30.1** | exit 0 · **1 commit · ~2,9 KB · no leaks** | `893396d` |
| CI do head | `gh api repos/estudemarxismo/cms/commits/893396d/check-runs` | **6 SUCCESS** + **1 FAILURE por design** (`GATE 2`, run `51889670697`) | `893396d` |
| Log do CI do GATE 2 | `gh run view 51889670697 --log` | `GATE 2: executando o gate do ref base 'origin/main' (a9949cc) — árvore do PR ignorada.` → `❌ Sem parecer APROVADO cobrindo este head` | `893396d` |
| Dry-run do gate — head congelado | `node scripts/check-gate2-review.mjs --repo estudemarxismo/cms --pr 240 --base a9949cc --head 893396d --author opedropontes --mode enforce --target HEAD` (no commit do PR docs-only) | **exit 0** · `✅ Parecer APROVADO localizado — docs/reviews/gate2-anti-forja-env-cms-review.md (head 893396d774d9 = head do PR)` | PR docs-only |
| Dry-run negativo | idem, `--head 81cba09b80c8d91b0fe3f9969dd5291190040a6d` (head do `cms#235`) | **exit 1** · `❌ Sem parecer APROVADO cobrindo este head` (não casa por engano) | PR docs-only |
| Merge-tree `origin/main` × head | `git merge-tree --write-tree 2b7394d 893396d` | **exit 0** (limpo) | `2b7394d` |

**Reprodução do dry-run:** worktree `rev-240-docs` (branch do PR docs-only, base `origin/main` `2b7394d`); `scripts/check-gate2-review.mjs` é o da `main` (`2b7394d`). O gate casa `pr: "#240"` + `head: 893396d` (exato); o parecer antigo (`gate2-anti-forja-cms-review.md`, `pr: #234`) é descartado por `pr=#234 ≠ #240`, e um head diferente do #240 não casa.

## Rodadas

### Rodada 1 — 2026-12-26 — head `893396d` — `APROVADO` · 0 `[BLOQUEANTE]` · 0 `[ALTO]` · 0 `[MÉDIO]` · 1 `[SUGESTÃO]` (S4 nova; S3 fechada)

| # | Severidade | Local (`Arquivo:linha`) | Achado | Evidência |
| :--- | :--- | :--- | :--- | :--- |
| — | — | — | **Nenhum achado novo `[BLOQUEANTE]`/`[ALTO]`/`[MÉDIO]`**: o commit única troca o teste para ler o env do job e o `fetch-depth` do checkout e usar o ref do workflow; workflow e runtime intocados | `git diff a9949cc..893396d`; suíte 114/961; tabela de mutações acima |
| S3 | `[SUGESTÃO]` **(fechada)** | `apps/api/tests/gate2-anti-forja.test.ts:89-106,181,214-215` × `.github/workflows/gate2-review.yml:36,50` | Era: o teste injetava `GATE2_TARGET_REF=origin/main` por si (`runGateStep(repo, 'origin/main')`) e não lia o env do job no YAML; mutar o env do job para o head do PR deixava a suíte **3 passed** | Mutação do env do job agora ⇒ **1 failed \| 2 passed**; `fetch-depth` ⇒ **1 failed \| 2 passed**; ver §Fechados |
| S4 | `[SUGESTÃO]` (nova) | `apps/api/tests/gate2-anti-forja.test.ts:89-95,181` × `.github/workflows/gate2-review.yml:60` | O teste lê o env **do job**; um `env: GATE2_TARGET_REF: ${{ github.event.pull_request.head.sha }}` no **passo** do gate sobrescreve o do job no runner (precedência step > job) e a suíte fica **3 passed** — `runGateStep` injeta o valor do job no bash (`:187`), ignorando o env do passo. Mesma classe da S3, subsumido pela dívida N3 (workflow do merge ref: `t_9c23e7de`/`t_56f9aaeb`); por isso `[SUGESTÃO]`. **Sugestão:** computar o env **efetivo** como o runner (`{ ...job.env, ...step.env }`, passo vence) e afirmar `GATE2_TARGET_REF === 'origin/main'`; ou afirmar `step.env?.GATE2_TARGET_REF === undefined`. Card `t_a8d92cf0` (`@infra`) | Sonda `step_env_override` (mutação no YAML do scratch): **3 passed** (não detecta); sonda workflow-level: **3 failed** (fail-closed) |

**S3 — antes → depois:** antes (`6e15f60`, já na `main` por `#234`): `runGateStep(repo, 'origin/main')` com literal do teste; `gateStepRun()` só `doc.jobs['gate2-parecer'].steps`. Depois (`893396d`): `gateTargetRef()`/`checkoutFetchDepth()` leem `job.env.GATE2_TARGET_REF` e `with['fetch-depth']` do YAML; `runGateStep(repo)` usa o default `gateTargetRef()`; E-A afirma o valor exato (`origin/main`) e `0`. A propriedade anti-forja do passo (E-A/E-B/E-C) continua valendo e agora uma mutação do **env** também torna a suíte vermelha.

## Fechados

| Achado | Commit | Evidência do fechamento |
| :--- | :--- | :--- |
| S3 `[SUGESTÃO]` (rodada 3 do parecer `gate2-anti-forja-cms`, card `t_8d6ec4eb`) | `893396d774d981ae48307b789fc108e3d74804bc` | `gateTargetRef()` `:89-95` + `checkoutFetchDepth()` `:98-106`; `runGateStep(repo, targetRef = gateTargetRef())` `:181`; E-A assere `origin/main` e `0` (`:214-215`); **mutações** (worktree scratch, YAML restaurado por bytes): env→head sha ⇒ 1 failed / 2 passed (`expected '${{ … }}' to be 'origin/main'`), `fetch-depth: 0`→`1` ⇒ 1 failed / 2 passed (`expected 1 to be +0`), sem mutação ⇒ 3 passed, reformat ⇒ 3 passed; `git diff a9949cc..893396d --stat` = 1 arquivo (+76/−10) |

## Pendências

| # | Severidade | Descrição | Card | Dono |
| :--- | :--- | :--- | :--- | :--- |
| S4 | `[SUGESTÃO]` | Teste lê o env do **job**; `env:` no **passo** sobrescreve `GATE2_TARGET_REF` no runner e a suíte fica verde (3 passed). Ler o env efetivo (job ∪ step, passo vence) ou afirmar ausência de override no passo | `t_a8d92cf0` | `@infra` |
| N2 | `[MÉDIO]` (fora do diff) | Auto-parecer via `inPr`/`preferHead` no check (`cms`/`schemas`) — fix em PR aberto `cms#235`/`schemas#25` | `t_3625ab93` (PR `cms#235` + `schemas#25`) | `@infra` |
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
| 7 | Fixtures e ambientes não-produção | `OK` | Teste cria repos git descartáveis com identidade sintética (`gate2@test.local`); probe do dry-run é worktree local em scratch; nenhum dado real; nenhuma credencial em evidência. |

## STRIDE

`risco_efetivo: alto` (endurecimento de gate de segurança que governa o merge na `main`; card de infra/CI, sem spec).

| Categoria | Ameaça | Mitigação verificada | Evidência (`path:line`) / teste | Situação |
| :--- | :--- | :--- | :--- | :--- |
| **S** — Falsificação | PR troca o env `GATE2_TARGET_REF` do job para o head do PR e o anti-forja passa a arquivar `scripts/` do PR (forja) | O teste lê `GATE2_TARGET_REF` do YAML, afirma `origin/main` e o usa como ref alvo dos casos; mutar o env ⇒ suíte vermelha | `gate2-anti-forja.test.ts:89-95,181,214`; mutação env ⇒ 1 failed / 2 passed; `workflows/gate2-review.yml:36,60-72` | **OK** — ressalva S4 (env no passo) e N3 (workflow do merge ref) |
| **T** — Adulteração | PR adultera o allowlist, o `fetch-depth` do checkout (perde o merge-base) ou o próprio script | Allowlist e script vêm do ref base; `fetch-depth: 0` agora afirmado no teste; mutações env/fetch/passo reprovam | `checkoutFetchDepth()` `:98-106`, assert `:215`; mutação `fetch-depth: 1` ⇒ 1 failed / 2 passed; `scripts/check-gate2-review.mjs` (loadAllowlist) na `main` | **OK** — ressalvas S4/N3 |
| **R** — Repúdio | Não fica registrado qual script/ref julgou o PR | O passo imprime `GATE 2: executando o gate do ref base '<ref>' (<short-sha>) — árvore do PR ignorada.` no log | log CI run `51889670697`; `workflows/gate2-review.yml:66` | **OK** |
| **I** — Vazamento | A mudança passa a expor segredo/dado | Diff só de teste (1 arquivo, +76/−10); Gitleaks/Trivy 0 no range e no head; saída do teste só marcadores e paths; fixtures sem dado real | Gitleaks 8.30.1; Trivy 0.77.0; `git diff a9949cc..893396d` | **OK** |
| **D** — Negação de serviço | O teste cria repos/commits temporários e spawna bash; ganho de parse do YAML por caso | 3 casos locais em 2,25 s (suíte inteira 52,0 s); `timeout-minutes: 5` inalterado; o workflow não mudou | vitest 2,25 s; `workflows/gate2-review.yml:27` | **OK** |
| **E** — Elevação de privilégio | Gate tornar-se bypassável e liberar merge sem revisão | Script do ref base + fail-closed; env do job e `fetch-depth` fixados pelo teste (mutação reprova); resíduos (env no passo S4 / workflow do merge ref N3 / auto-parecer N2) rastreados fora do diff | mutações env/fetch/passo; dry-run `--head 893396d` (0) × `--head 81cba09` (1); S4/N2/N3 | **OK** — ressalvas S4/N2/N3 documentadas |

## Não verificado neste range

- **`schemas#26` (head `fcc07f2`):** coberto pelo parecer irmão `docs/reviews/gate2-anti-forja-env-schemas-review.md` (`cross_repo: "estudemarxismo/schemas#26"`).
- **Mitigação plena do arquivo de workflow (`pull_request_target`) e remoção de `inPr`/`preferHead`:** fora deste diff (`t_9c23e7de`/`t_56f9aaeb`; `t_3625ab93`, com PR `cms#235`/`schemas#25` abertos).
- **Re-disparo do `GATE 2` do #240:** feito após o merge deste parecer na `main` — `gh run rerun 51889670697` (o `GATE 2` só dispara em evento de PR ou rerun).

## Checklist de release

- [x] Diff = 1 commit em `fix/gate2-anti-forja-env-t_45dca0d3` (`893396d`); só o teste, sem `package.json`/lock (sem bump — commit `test` não bumpa, D5).
- [x] `CHANGELOG.md` `N/A`: a entrada de Segurança da feature anti-forja já está em `[Unreleased]` do `#234` (mergeado).
- [x] CI do head `893396d`: 6 SUCCESS + `GATE 2` FAIL por design.
- [x] Merge **squash** na `main` (GATE 2 do PO); rollback: `git revert <squash>` em PR de revert com `refs estudemarxismo/site#113` (o diff não toca runtime).
- [x] Condições de merge: (1) este parecer (PR docs-only) e o parecer irmão do `schemas#26` entrarem na `main`; (2) re-disparar o `GATE 2` do `#240` (`gh run rerun 51889670697`) e do `schemas#26` (`gh run rerun 51889691754`) → deve ficar **PASS**; (3) não aplicar `gate2-exempt`; (4) squash no merge do PR de código.
- [x] Pós-merge: acompanhar `t_9c23e7de`/`t_56f9aaeb` (workflow do merge ref), `t_3625ab93` (inPr/preferHead — PR `cms#235`/`schemas#25`) e o card da S4 (`t_a8d92cf0`); não acoplar a este PR.

## Referências

- Card `t_471a921a` (parecer) · origem: S3 do parecer do card `t_8d6ec4eb` (`docs/reviews/gate2-anti-forja-cms-review.md`) · implementação `t_45dca0d3` · S4: `t_a8d92cf0` · Issue `estudemarxismo/site#113` · PR `estudemarxismo/cms#240` (head congelado `893396d`)
- Parecer irmão: [`gate2-anti-forja-env-schemas-review.md`](./gate2-anti-forja-env-schemas-review.md) (cross-repo PR `estudemarxismo/schemas#26`, head `fcc07f2`)
- `.github/workflows/gate2-review.yml` · `scripts/check-gate2-review.mjs` · `apps/api/tests/gate2-anti-forja.test.ts`
- Evidência do revisor (scratch, fora do repo): `mut_t471.py`/`mut_t471.out`, `semgrep-240*.json`, `trivy-240.json`; worktrees `rev-240` (mutações) e `rev-240-docs` (dry-run)
