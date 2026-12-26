---
feature: gate2-prt-schemas
issue: "#113"
cross_repo: "estudemarxismo/schemas#28"
range: 5d26ffc8c73e52743ccb7daf91f03775d993a590..d2271c9384b3d59375e08685ced99c0031f5e139
head: d2271c9384b3d59375e08685ced99c0031f5e139
reviewed_at: 2026-12-26T02:30:00-03:00
verdict: APROVADO
rounds: 1
risco_efetivo: alto
findings:
  bloqueante: 0
  alto: 0
  medio: 0
  sugestao: 2
checks:
  tests: PASS
  lint: PASS
  typecheck: PASS
  semgrep: PASS
  trivy: PASS
  gitleaks: PASS
  docs: PASS
fechados:
  - achado: "S2 [SUGESTÃO] (rodada 1) — runbook §Limites mantinha o bullet obsoleto 'Auto-parecer no diff do PR', falso desde schemas#25; contradiz §O que o check verifica"
    commit: d2271c9384b3d59375e08685ced99c0031f5e139
    teste: "docs/runbooks/gate2-review-check.md: grep 'Auto-parecer' no runbook do head d2271c9 = 0 (bullet removido, +0/−4); workflow .github/workflows/gate2-review.yml com blob idêntico 75e6e5a18fc102f8da44dbb7475532e05d08912c em 29b5a95 e d2271c9"
---

# Review `@sec` — `gate2-prt-schemas` (cross-repo) — PR `estudemarxismo/schemas#28` — rodada 1 (`pull_request_target` no GATE 2; espelho do `site#125`)

- **Card:** `t_8663f71b` (pareceres finais da fila) · **Implementação:** `t_2b76109d` (`@infra`) · **Issue:** `estudemarxismo/site#113` · **PR:** `estudemarxismo/schemas#28` (`main` ← `ci/gate2-prt-t_2b76109d`) · **Parecer irmão (cms):** `docs/reviews/gate2-prt-cms-review.md` (PR `cms#244`) · **Parecer de desenho (site):** `estudemarxismo/site` `docs/reviews/gate2-prt-review.md` (PR `site#125`, rodada 2)
- **Cross-repo (decisão D2):** o `schemas` não hospeda `docs/reviews/`; este parecer vive no `cms` com `cross_repo: "estudemarxismo/schemas#28"` e é lido pelo GATE 2 do `schemas` via `GATE2_SIBLINGS=estudemarxismo/cms,estudemarxismo/site` (API de contents na `main` dos irmãos).
- **Head congelado:** `d2271c9384b3d59375e08685ced99c0031f5e139` (`docs(runbook): remove bullet obsoleto 'Auto-parecer no diff do PR' do §Limites`; fix da S2, card `t_b402da28`) — em cima do head da rodada 1 `29b5a95e6f5216fa8c30a6854ace24d3a94b0fea` (`Merge remote-tracking branch 'origin/main' into ci/gate2-prt-t_2b76109d`; commit próprio `5811642`). Delta docs-only → §Adendo
- **Base congelada / merge-base:** `5d26ffc8c73e52743ccb7daf91f03775d993a590` (`= baseRefOid` = `origin/main` no veredito; `git merge-tree --write-tree origin/main 29b5a95` = árvore `51c8990b`, limpa)
- **Range congelado:** `5d26ffc8c73e52743ccb7daf91f03775d993a590..d2271c9384b3d59375e08685ced99c0031f5e139` — **3 commits** (próprio + merge da `main` + fix docs da S2), **4 arquivos**, +221/−25. Na rodada 1 o veredito cobria `5d26ffc..29b5a95` (2 commits, +221/−21); o delta `29b5a95..d2271c9` é só `docs/runbooks/gate2-review-check.md` (+0/−4) → §Adendo
- **Revisor:** @sec (AppSec + QA) · **Rodada:** 1 · **Data:** 26/12/2026 (adendo pós-veredito em 26/12/2026 02:43 UTC-3)
- **Veredito:** **`APROVADO`** para o range congelado — 0 `[BLOQUEANTE]`, 0 `[ALTO]`, 0 `[MÉDIO]`, **2 `[SUGESTÃO]`** novas (S1–S2), **S2 fechada** em `d2271c9` (`fechados`). Desenho idêntico ao `site#125`/`cms#244` (blob do workflow difere do `cms#244` só em comentários, no `env` cross-repo pré-existente e no pin do checkout do próprio repo) — **sob pré-requisito operacional** (Actions event policy antes do merge; § abaixo). Sem a policy, o pré-requisito volta a `[ALTO]` e o merge está proibido.
- **Estado do PR no veredito (26/12/2026 02:30 UTC-3):** OPEN, `MERGEABLE`, `mergeStateStatus: BLOCKED`; `headRefOid=29b5a95`; `gh pr checks 28`: **5 checks = 5 pass** (`verify` · `docs` · `Gitleaks` · `Semgrep` · `Trivy`) — **sem o contexto `GATE 2 — parecer @sec`**, por desenho: o workflow do merge ref só tem `on: pull_request_target`, que não dispara em evento `pull_request` (`gh run list --commit 29b5a95`: sem run de GATE 2). O contexto obrigatório do ruleset `protege-main` (`30040968`) não é reportado ⇒ merge por bypass `OrganizationAdmin` (§ Pré-requisito).

## Adendo pós-veredito — 26/12/2026 02:43 UTC-3 — drift docs-only e S2 fechada (`APROVADO` mantido)

- **O que mudou:** depois do veredito (02:30), a mesma branch `ci/gate2-prt-t_2b76109d` recebeu **1 commit**: `d2271c9384b3d59375e08685ced99c0031f5e139` — `docs(runbook): remove bullet obsoleto 'Auto-parecer no diff do PR' do §Limites` (fix da S2, card `t_b402da28`, `@infra`). `gh pr view 28 -R estudemarxismo/schemas --json headRefOid` = `d2271c9` (OPEN, `MERGEABLE`, `BLOCKED`).
- **Delta medido:** `git diff --name-status 29b5a95..d2271c9` = só `M docs/runbooks/gate2-review-check.md` (`--shortstat`: **4 deletions**, +0/−4); `git merge-base --is-ancestor 29b5a95 d2271c9` = exit 0 (histórico linear, sem force-push). Caminho dentro da allowlist `docs/**` → drift **docs-only**.
- **Workflow revisado idêntico ao da rodada 1:** blob de `.github/workflows/gate2-review.yml` = `75e6e5a18fc102f8da44dbb7475532e05d08912c` em `29b5a95` **e** em `d2271c9`; `tests/gate2-trigger.test.ts`, `package.json` e `package-lock.json` intocados. Nenhum código, teste ou workflow mudou → os checks da rodada 1 (vitest 7/78 · typecheck 0 · CI 5/5 · Semgrep 0 · Gitleaks 0) seguem válidos para o head `d2271c9`.
- **S2 fechada:** no runbook do head `d2271c9`, `grep -c 'Auto-parecer no diff do PR'` = **0**; §Limites agora abre em "Anti-forja do passo *e* do workflow" e segue coerente com §O que o check verifica (o script lê só de `TARGET_REF`). Era o único resíduo do achado.
- **Checks no delta:** Gitleaks `--log-opts=29b5a95..d2271c9` = **1 commit · no leaks found** (exit 0). Sem diff de código, Semgrep não tem alvo novo (baseline `5d26ffc`, 0 findings na rodada 1).
- **Veredito:** **`APROVADO` mantido** para o head `d2271c9` (range `5d26ffc..d2271c9`); frontmatter atualizado (`head`/`range`/`fechados`), `rounds: 1` mantido — o adendo é errata datada do mesmo veredito, não uma nova rodada. **S1 segue aberta** (corpo do PR, card `t_8808b3dc`, `@infra`).
- **Gate parser (dry-run local com mock da API de contents do irmão `cms`):** `node scripts/check-gate2-review.mjs --repo estudemarxismo/schemas --pr 28 --base 5d26ffc --head d2271c9 --mode report --siblings estudemarxismo/cms` → `✅ Parecer APROVADO localizado — estudemarxismo/cms:docs/reviews/gate2-prt-schemas-review.md (head d2271c9384b3 = head do PR)` · `RESULT: PASS (exit 0)`.

## Pré-requisito operacional — Actions event policy (como no `site#125`, A1)

Desde **02/12/2026** o GitHub **bloqueia `pull_request_target` por padrão em repositórios públicos** salvo uma **Actions event policy** aplicável. Sem ela o run morre em **`startup_failure`** antes de qualquer job, o contexto obrigatório `GATE 2 — parecer @sec` **não é publicado** e **todo PR fica `BLOCKED`** (só resta o bypass `OrganizationAdmin`, que ignora o ruleset inteiro).

| Prova (veredito) | Resultado |
| :--- | :--- |
| `gh api repos/estudemarxismo/schemas/actions/policies` | `{"total_count":0,"policies":[]}` — **policy ainda não existe** (é pré-requisito do merge, decisão do PO) |
| `gh api orgs/estudemarxismo --jq .plan.name` / `gh repo view estudemarxismo/schemas --json isPrivate` | `free` · `isPrivate=false` (repo público) |
| Modelo que funcionou no `site`: policy `41268` | `enforcement: active`, `conditions.workflow_path.include: [".github/workflows/gate2-review.yml"]`, `rules: [{type: restrict_action_events, parameters: {allowed_events: ["pull_request_target"]}}]` — criada 04:03Z; `site#125` mergeado 04:04Z; PR de prova `site#146` rodou como `pull_request_target` e ficou **vermelho** (run `51894655456`, `RESULT: FAIL (exit 1)`, zero `GATE 2 FORJADO`) |
| `gh api repos/estudemarxismo/schemas/rulesets/30040968` | `required_status_checks` inclui **`GATE 2 — parecer @sec`** (além de `verify`, `docs`, Gitleaks, Semgrep, Trivy); bypass `OrganizationAdmin:always` |
| `gh api repos/estudemarxismo/schemas/actions/policies` **antes do merge** | tem de haver ≥1 policy `active` com `workflow_path` = `.github/workflows/gate2-review.yml` e `allowed_events` contendo `pull_request_target` |

**Condições de merge** (verificáveis antes do bypass; card `t_6b00e2c6`, `@maestro`):

1. **Policy criada e ativa** no `schemas` (`POST /repos/estudemarxismo/schemas/actions/policies`; exige admin/OrganizationAdmin) — imediatamente antes do merge.
2. **Merge squash com bypass `OrganizationAdmin`** — o `GATE 2 — parecer @sec` não é reportado neste PR por desenho.
3. **Pós-merge (ao vivo):** PR de prova que edite `.github/workflows/gate2-review.yml` (passo do gate → `echo ok`) tem de **executar** sob `pull_request_target` e ficar **VERMELHO**; `startup_failure` = regressão.

Se a policy **não** existir no momento do merge, o pré-requisito volta a `[ALTO]` e o merge está proibido.

## Resumo executivo

O PR migra o gatilho do GATE 2 de `pull_request` para `pull_request_target`, **espelhando o `site#125` e o `cms#244`**. Em `pull_request` o GitHub executa a definição de workflow **trazida pelo PR**: trocar o `run:` do gate por `echo ok` deixava o check obrigatório verde sem parecer. Em `pull_request_target` a definição vem sempre do **branch padrão** — a edição do PR é ignorada.

- **Paridade com o desenho já aprovado:** `git diff` do workflow `schemas#28` × `cms#244` normalizado (sem comentários) = apenas `GATE2_SIBLINGS`/`GITHUB_TOKEN` (cross-repo pré-existente deste repo), a ordem de uma chave de `env` e o pin do checkout (`actions/checkout@11d5960a…` v4.4.0 — o mesmo pin dos demais workflows do `schemas`: `ci.yml`, `release.yml`; no `cms` é `3d3c42e5…` v7.0.1). O corpo funcional é o mesmo validado no `site#125`.
- **4 arquivos, todos do card:** `.github/workflows/gate2-review.yml` (+80/−11), `tests/gate2-trigger.test.ts` (novo, 59 linhas; blob `1f18391` idêntico ao `apps/api/tests/gate2-trigger.test.ts` do `cms#244`), `docs/runbooks/gate2-review-check.md` (+86/−5), `CHANGELOG.md` (+1).
- **Teste invariante:** `tests/gate2-trigger.test.ts` — 4 casos; focado **4 passed**; suíte completa **7 arquivos · 78 passed** (exit 0); `tsc -p tsconfig.json --noEmit` exit 0.
- **Harness local do passo novo** (bloco `run:` real extraído do YAML do head, repo sintético com `origin` bare + `refs/pull/999/head` forjado): caminho feliz `exit 0` (head só como objeto git — `forged.txt` **não** aparece na árvore de trabalho; `git status` limpo); `HEAD_SHA` ≠ materializado ⇒ `exit 1`; `GATE2_TARGET_REF=origin/develop` ⇒ `exit 1`; `PR_NUMBER='999; id'` ⇒ `exit 1`; `BASE_REF='main; id'` ⇒ `exit 1`.
- **Checks no head `29b5a95`:** CI `verify` (npm ci + audit + typecheck + lint + test + build) **PASS**; `docs` (TypeDoc + baseline) PASS; Semgrep local (baseline `5d26ffc`) **0 findings**; Gitleaks **1 commit + merge, no leaks**; CI **5/5 pass**, sem GATE 2 (por desenho).
- **Sem escopo novo:** sem dependência (`package.json`/lock idênticos à `main`), sem segredo, sem mudança de permissões/ruleset.

## Escopo do diff (`5d26ffc..29b5a95`: 2 commits, 4 arquivos, +221/−21)

| Arquivo | Δ | O que muda |
| :--- | :--- | :--- |
| `.github/workflows/gate2-review.yml` | +80/−11 | `on: pull_request_target` (`branches: [main]`, 7 `types`); `env.BASE_REF` = `github.event.repository.default_branch`; checkout com `ref:` default branch + `fetch-depth: 0` + `persist-credentials: false`; passo novo "Materializar o head do PR" (valida `PR_NUMBER`/`BASE_REF`, exige `GATE2_TARGET_REF == origin/<BASE_REF>`, `git fetch` de `refs/pull/<N>/head` → `refs/gate2/prhead`, `got == HEAD_SHA`); passo do gate (scripts do ref base) preservado; `env` cross-repo (`GATE2_SIBLINGS`, `GITHUB_TOKEN`) intacto |
| `tests/gate2-trigger.test.ts` | +59 (novo) | 4 asserções de forma do YAML (gatilho; checkout do default branch + `persist-credentials: false` + `fetch-depth: 0`; head como objeto git validado contra `HEAD_SHA`; token de leitura e sem `github.event.pull_request.head.ref`) |
| `docs/runbooks/gate2-review-check.md` | +86/−5 | §Gatilho `pull_request_target` (nova, com blockquote da Actions event policy), §Limites conhecidos reescrita (anti-forja do passo **e** do workflow; plataforma/policy; repo público; "o gate não julga o próprio gate") |
| `CHANGELOG.md` | +1 | `[Unreleased] › Segurança`: bullet do gatilho (espelha `site#125`) com a nota da policy |

**Escopo cirúrgico:** 4 arquivos, todos do card `t_2b76109d`; nenhuma remoção de teste/asserção; `package.json`/`package-lock.json`/demais workflows intocados.

## Contrato × card `t_8663f71b`

| Pede | Verificado no head `29b5a95` | Situação |
| :--- | :--- | :--- |
| Mesma análise do `gate2-prt-review.md` (definição do branch padrão; head como objeto git; fail-closed; nada do PR executado; PRT sem checkout do head com credenciais) | ver tabela abaixo + harness + paridade | OK |
| Pré-requisito operacional registrado (policy por repo + bypass `OrganizationAdmin`) | § Pré-requisito acima; policy `total_count: 0` no veredito; card `t_6b00e2c6` | OK — condicionado à policy |
| Checks no head | vitest 7/78 · typecheck 0 · CI verify/docs/Semgrep/Trivy/Gitleaks 5/5 · Semgrep 0 · Gitleaks 0 | OK |
| Parecer @sec cross-repo | este documento (`cross_repo: "estudemarxismo/schemas#28"`) | OK |

## Mesma análise do `gate2-prt-review.md` (site#125) — item a item

| Controle | Onde (`gate2-review.yml` no head) | Verificação própria | Situação |
| :--- | :--- | :--- | :--- |
| Definição do workflow vem do **branch padrão** | `on: pull_request_target` (`:24-27`) | YAML parseado (`yaml`): `on` = `[pull_request_target]`, `branches: [main]`; paridade com o `cms#244`/`site#125` (só comentários/env cross-repo/pin diferem); prova ao vivo no `site` (`#146`, run `51894655456`) | OK |
| Checkout explícito do default branch, sem credenciais persistidas, histórico completo | `:71-76` | `ref: ${{ github.event.repository.default_branch }}`, `fetch-depth: 0`, `persist-credentials: false`; regex do invariante: nenhum `ref:` com `github.event.pull_request.*`/`head_ref`; `actions/checkout@11d5960a…` (SHA pinado, igual a `ci.yml`/`release.yml`) | OK |
| Head só como **objeto git**, validado (fail-closed) | `:89-114` | `git fetch` de `refs/pull/<N>/head` → `refs/gate2/prhead`; `got != HEAD_SHA` ⇒ `exit 1`; `PR_NUMBER` e `BASE_REF` validados por `case`; `GATE2_TARGET_REF != origin/<BASE_REF>` ⇒ `exit 1`; harness A1/B1–B4 | OK |
| Nenhum código do PR executado | passos `:89-114` e `:127-139` | nenhum `run:` contém `${{` (0 interpolações); o passo do gate extrai `scripts/` do ref base via `git archive` → `mktemp -d` → `test -f` → `node`; harness: head forjado (`forged.txt`) **não** aparece na árvore de trabalho, `git status` limpo | OK |
| `pull_request_target` sem checkout do head com credenciais | `:33-35`, `:71-76`, `env` | `permissions: {contents: read, pull-requests: read}` (sem override no job); `persist-credentials: false` ⇒ fetch anônimo (funciona porque o repo é público: `git -c credential.helper= ls-remote https://github.com/estudemarxismo/schemas refs/pull/28/head` devolve `29b5a95…`); `GITHUB_TOKEN` do job é só para leitura da API (`contents: read`) — não é persistido nem escrito; sem outros segredos | OK |
| Semgrep `pull-request-target-code-checkout` | CI `Semgrep (SAST — fail-on ERROR)` no head + scan local | CI **PASS**; local (baseline `5d26ffc`): exit 0 · **0 findings** | OK |
| Invariante de forma | `tests/gate2-trigger.test.ts` | **4 passed**; suíte 7 arquivos · 78 passed | OK |
| Runbook/CHANGELOG precisos | `docs/runbooks/gate2-review-check.md` §Gatilho/§Limites; `CHANGELOG.md` | política de 02/12/2026, `workflow_path`, `allowed_events`, sintoma `startup_failure`; prova ao vivo `site#146` (existe, CLOSED, run `pull_request_target` failure); ver S2 (bullet obsoleto "Auto-parecer") | OK com S2 |

## Checks determinísticos (rodada 1 — head `29b5a95`)

Ambiente: host do revisor (Windows 11, Git Bash), `node v26.15.1`, `semgrep 1.190.0`, `gitleaks 8.30.1`. Worktree descartável `wt-schemas-28` (detached em `29b5a95`, árvore limpa); `node_modules` = junction do repo canônico (`package.json` blob `ac4c01ed` e `package-lock.json` blob `d46f21b5` idênticos ao head e à `main`). Trivy: CI do PR.

| Check | Comando · versão | Saída (exit · contagem) | SHA |
| :--- | :--- | :--- | :--- |
| Teste do gatilho | `npx --no-install vitest run tests/gate2-trigger.test.ts` · vitest 4.1.12 | exit 0 · **1 arquivo · 4 passed** | `29b5a95` |
| Testes (suíte) | `npm test` | exit 0 · **7 arquivos · 78 passed (78)** | `29b5a95` |
| Typecheck | `npm run typecheck` → `tsc -p tsconfig.json --noEmit` · TypeScript 5.9 | exit 0 | `29b5a95` |
| Lint | CI job `verify` (npm ci + audit + typecheck + **lint** + test + build) | **PASS** (no host: `npm run lint` não executável — `eslint` ausente no `node_modules` compartilhado do repo canônico; ambiente, não o repo) | `29b5a95` |
| Docs | CI job `docs` (TypeDoc + baseline) | **PASS** | `29b5a95` |
| Semgrep | `semgrep scan --metrics=off --config p/default --config p/secrets --config p/owasp-top-ten --config p/javascript --baseline-commit 5d26ffc --json .` · 1.190.0 | exit 0 · **0 findings** (3 arquivos no diff) | `29b5a95` (base `5d26ffc`) |
| Gitleaks | `gitleaks detect --config .gitleaks.toml --redact --no-banner --log-opts=5d26ffc..29b5a95` + `git show 29b5a95` no gitleaks stdin · 8.30.1 | exit 0 · **1 commit · ~16,56 KB · no leaks found** (+ merge: no leaks) | range `5d26ffc..29b5a95` |
| YAML do workflow | parse `yaml` + asserts (`on`, `permissions`, steps, `env`, `${{` em `run:`) | `on` = `[pull_request_target]` · `permissions` = `{contents: read, pull-requests: read}` · 3 steps · `checkout@11d5960a…` · `ref` default branch / `fetch-depth: 0` / `persist-credentials: false` · `run` com `${{` = 0 · `GATE2_MODE=enforce` · `GATE2_TARGET_REF=origin/main` · **0 erros** | `29b5a95` |
| Paridade com `cms#244`/`site#125` | `diff` do workflow normalizado (sem comentários/linhas em branco) | difere só em `GATE2_SIBLINGS`/`GITHUB_TOKEN` (cross-repo pré-existente), ordem de `BASE_REF` e pin do checkout (`11d5960a…` = padrão do `schemas`) | `29b5a95` × `690b80a` × `7deee77` |
| Harness do passo novo | `python harness_prt.py` (bloco `run:` real do YAML; fixture git sintético) | A1 exit 0 (árvore limpa, `forged.txt` ausente) · B1 exit 1 · B2 exit 1 · B3 exit 1 · B4 exit 1 | `29b5a95` |
| CI (`gh pr checks 28`) | todos os checks no head `29b5a95` | **5 = 5 pass** (`verify` · `docs` · `Gitleaks` · `Semgrep` · `Trivy`); **sem** `GATE 2 — parecer @sec` (por desenho) | `29b5a95` |
| Trivy | CI `Trivy (fs — vuln,secret,misconfig · fail CRITICAL/HIGH)` no head | PASS | `29b5a95` |
| Policy (estado no veredito) | `gh api repos/estudemarxismo/schemas/actions/policies` | `{"total_count":0,"policies":[]}` — **pré-requisito do merge** (`t_6b00e2c6`) | veredito |

## Rodadas

### Rodada 1 — 2026-12-26 — `APROVADO` · 0 `[BLOQUEANTE]` · 0 `[ALTO]` · 0 `[MÉDIO]` · 2 `[SUGESTÃO]` novas (S1–S2) · sob pré-requisito operacional

| # | Severidade | Local (`Arquivo:linha`) | Achado | Evidência | Card |
| :--- | :--- | :--- | :--- | :--- | :--- |
| S1 | `[SUGESTÃO]` | PR `schemas#28` (corpo) | Corpo sem `Accuracy Score 0–100` (`grep -ic accuracy` = 0) e sem SHA do head congelado (a evidência cita só "invariante local") — regra do PO 22/12/2026; causa-raiz do campo no template em `cms#239` | `gh pr view 28 -R estudemarxismo/schemas --json body`: `grep -ic accuracy` = 0; `grep -c 29b5a95` = 0 | `t_8808b3dc` |
| S2 | `[SUGESTÃO]` | `docs/runbooks/gate2-review-check.md:238-241` (§Limites conhecidos) | O bullet **"Auto-parecer no diff do PR"** ainda afirma que o script aceita `docs/reviews/*-review.md` do diff do PR (`listReviewDocs().inPr` + `readDoc(preferHead)`), "Dívida registrada no site (card `t_e3f23a2e`); vale igualmente para este repositório". **Falso** desde `schemas#25`: o script lê só de `TARGET_REF` (`ls-tree` + `show`) e o próprio runbook §O que o check verifica (`:34-38`) diz "exclusivamente no ref alvo … a árvore do PR nunca é consultada". O bullet é pré-existente na `main`, mas o PR edita a mesma seção e o deixa passar | `git show 29b5a95:scripts/check-gate2-review.mjs` → `listReviewDocs` usa `ls-tree TARGET_REF`; `grep -c 'Auto-parecer no diff do PR'` no runbook do head = 1 | `t_b402da28` |

## Fechados

| Achado | Commit | Teste / prova |
| :--- | :--- | :--- |
| S2 `[SUGESTÃO]` — runbook §Limites mantinha o bullet obsoleto "Auto-parecer no diff do PR" (falso desde `schemas#25`; contradiz §O que o check verifica) | `d2271c9384b3d59375e08685ced99c0031f5e139` | `docs/runbooks/gate2-review-check.md`: bullet removido (+0/−4); `grep -c 'Auto-parecer no diff do PR'` no runbook do head = **0**; workflow com blob idêntico `75e6e5a1…` em `29b5a95`/`d2271c9`; Gitleaks no delta `29b5a95..d2271c9` = no leaks |

## Pendências

| # | Severidade | Descrição | Card | Dono |
| :--- | :--- | :--- | :--- | :--- |
| S1 | `[SUGESTÃO]` | Corpo do PR `schemas#28` sem `Accuracy Score 0–100` e sem SHA do head | `t_8808b3dc` | `@infra` |

## LGPD

| # | Item | Resultado | Evidência / motivo do N/A |
| :--- | :--- | :--- | :--- |
| 1 | Base legal e finalidade | `N/A` | Mudança é CI/workflow; não coleta nem trata dado pessoal. |
| 2 | Minimização | `N/A` | Nenhum dado novo coletado/armazenado. |
| 3 | PII em logs/URLs/analytics | `OK` | Logs do job imprimem só `base`/`head` SHA e nº do PR (`gate2-review.yml:114`, `:133`); `PR_AUTHOR`/`PR_LABELS` entram por `env:` e não são impressos nem usados em URL; o script não imprime autor nem rótulos. |
| 4 | Dado de menor | `N/A` | Sem coleta de dado de menor no ecossistema; nenhum dado de pessoa física tocado. |
| 5 | Retenção e descarte | `N/A` | Nada persistido além dos artefatos/refs efêmeros do runner (`refs/gate2/prhead` no clone do job; `mktemp -d`; descartados com o runner). |
| 6 | Direitos do titular | `N/A` | Nenhum titular envolvido. |
| 7 | Fixtures e ambientes não-produção | `OK` | Evidências do parecer: harness local com SHAs sintéticos (`t@example.test`); nenhum dado pessoal real em log/arquivo. |

## STRIDE

| Categoria | Ameaça | Mitigação verificada | Evidência (`path:line`) / teste | Situação |
| :--- | :--- | :--- | :--- | :--- |
| **S** — Falsificação (Spoofing) | PR forja o próprio veredito editando o workflow do gate (passo → `echo ok`) | `pull_request_target` executa a definição do branch padrão; paridade com `site#125`/`cms#244`; prova ao vivo no `site` (`#146`: run `pull_request_target` **failure**, `RESULT: FAIL (exit 1)`, zero `GATE 2 FORJADO`) | `gate2-review.yml:24-27`; `tests/gate2-trigger.test.ts` (4 passed) | OK no desenho — **condicionado à policy** (senão o run morre em `startup_failure` e o check não é publicado) |
| **T** — Adulteração (Tampering) | PR adultera `scripts/check-gate2-review.mjs` | o gate roda `scripts/` do ref base via `git archive` → `mktemp -d` → `node` (fail-closed: `test -f`); `GATE2_TARGET_REF == origin/<BASE_REF>` | `gate2-review.yml:127-139`, `:101-103`; harness B2/B5 | OK |
| **R** — Repúdio (Repudiation) | Merge sem parecer / uso do bypass sem rastro | check obrigatório no ruleset `30040968`; bypass `OrganizationAdmin` explícito/auditável; parecer na `main` do `cms` com `cross_repo` + `head:`; log do SHA base/head | ruleset `30040968` (API); `gate2-review.yml:114` | OK |
| **I** — Vazamento de dados (Information disclosure) | Workflow privilegiado (`pull_request_target`) lê segredo do repo e executa código do PR | job sem segredos próprios (só `GITHUB_TOKEN` read-only); `permissions` read-only; `persist-credentials: false`; nenhum `run`/checkout de código do PR; head só como objeto git | `gate2-review.yml:33-35`, `:71-76`, `:89-114`; grep `${{` em `run:` = 0; harness A1 | OK |
| **D** — Negação de serviço (Denial of service) | Gate indisponível ⇒ falso `BLOCKED` em todo PR (e bypass rotineiro) | policy documentada como pré-requisito + criada antes do merge (`t_6b00e2c6`) + verificação ao vivo pós-merge | runbook §Gatilho e §Limites; `gh api …/actions/policies` no veredito = `total_count: 0` | **Pré-requisito aberto** (condição de merge) |
| **E** — Elevação de privilégio (Elevation of privilege) | PR eleva privilégio via `GITHUB_TOKEN` do evento privilegiado ou via `env:`/shell injection | token read-only; valores do evento só por `env:`; `PR_NUMBER`/`BASE_REF` validados por `case`; checkout só do default branch | `gate2-review.yml:33-35`, `:96-97`, harness B1–B4 | OK |

## Merge / sequência (rodada 1)

- **Policy antes do merge** (`t_6b00e2c6`, `@maestro`): `gh api repos/estudemarxismo/schemas/actions/policies` → policy `active` com `workflow_path` = `.github/workflows/gate2-review.yml` e `allowed_events` contendo `pull_request_target`.
- **Merge squash com bypass `OrganizationAdmin`** (o `GATE 2 — parecer @sec` não é reportado neste PR).
- **Depois do merge:** PR de prova que edite `.github/workflows/gate2-review.yml` tem de **executar e ficar vermelho**; `startup_failure` = regressão.
- **Ordem com os outros pareceres:** este parecer (docs-only no `cms`) entra na `main` do `cms` **antes** do merge do `schemas#28` (o GATE 2 do `schemas` lê o parecer da `main` dos irmãos via `GATE2_SIBLINGS`); a policy do `schemas` é criada imediatamente antes do merge do `#28`.
- **Dry-run do GATE 2 cross-repo (schemas)** com mock local da API de contents (`--api-base http://127.0.0.1:<port>`; `GATE2_SIBLINGS=estudemarxismo/cms,estudemarxismo/site`): positivo — doc deste parecer em `estudemarxismo/cms` → `✅ Parecer APROVADO localizado — estudemarxismo/cms:docs/reviews/gate2-prt-schemas-review.md (head 29b5a95e6f52 = head do PR)` · `RESULT: PASS (exit 0)`; negativo — `cms/main` sem o doc → `REPORT (exit 0)` em `--mode report` (em `enforce`: `FAIL`).

## Referências

- Parecer de desenho (site): `estudemarxismo/site` `docs/reviews/gate2-prt-review.md` (PR `site#125`, head `7deee77`) · parecer irmão: `docs/reviews/gate2-prt-cms-review.md` (neste repo, PR `cms#244`)
- PR `estudemarxismo/schemas#28` (head `d2271c9384b3d59375e08685ced99c0031f5e139`; range `5d26ffc8c73e52743ccb7daf91f03775d993a590..d2271c9384b3d59375e08685ced99c0031f5e139`; head da rodada 1: `29b5a95e6f5216fa8c30a6854ace24d3a94b0fea`) · Issue `estudemarxismo/site#113` · card de implementação `t_2b76109d`
- `docs/runbooks/gate2-review-check.md` · `.github/workflows/gate2-review.yml` · `tests/gate2-trigger.test.ts` · `CHANGELOG.md`
- Docs GitHub: *Securely using pull_request_target* (default policy) · REST API *Actions policies* (`restrict_action_events`/`allowed_events`) · prova ao vivo no `site`: PR `#146`, run `51894655456`
- Cards: `t_8663f71b` (este parecer) · `t_8808b3dc` (S1) · `t_b402da28` (S2) · `t_6b00e2c6` (pré-requisito operacional, `@maestro`)
