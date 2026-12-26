---
feature: gate2-prt-cms
issue: "#113"
pr: "#244"
range: ce9095890f91e230145b959b3e0bd50bc565a602..bb115b2936285195f6de678f1b7da520a5b79e31
head: bb115b2936285195f6de678f1b7da520a5b79e31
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
fechados:
  - achado: "S2 [SUGESTÃO] (rodada 1) — runbook §Limites mantinha o bullet obsoleto 'Auto-parecer no diff do PR', falso desde cms#235; contradiz §O que o check verifica"
    commit: bb115b2936285195f6de678f1b7da520a5b79e31
    teste: "docs/runbooks/gate2-review-check.md: grep 'Auto-parecer' no runbook do head bb115b2 = 0 (bullet removido, +0/−4); workflow .github/workflows/gate2-review.yml com blob idêntico fcd5049e9efee2559bbdc62629cbc8d0675448e3 em 690b80a e bb115b2; markdownlint-cli2@0.24.2 na árvore do head = 106 files · 0 issues"
---

# Review `@sec` — `gate2-prt-cms` (cms) — PR #244 — rodada 1 (`pull_request_target` no GATE 2; espelho do `site#125`)

- **Card:** `t_8663f71b` (pareceres finais da fila) · **Implementação:** `t_2b76109d` (`@infra`) · **Issue:** `estudemarxismo/site#113` · **PR:** `estudemarxismo/cms#244` (`main` ← `ci/gate2-prt-t_2b76109d`) · **Parecer irmão (desenho original):** `estudemarxismo/site` `docs/reviews/gate2-prt-review.md` (PR `site#125`, rodada 2)
- **Head congelado:** `bb115b2936285195f6de678f1b7da520a5b79e31` (`docs(runbook): remove bullet obsoleto 'Auto-parecer no diff do PR' do §Limites`; fix da S2, card `t_b402da28`) — em cima do head da rodada 1 `690b80ac78d70008230963871a9ecb116940cefc` (`Merge remote-tracking branch 'origin/main' into ci/gate2-prt-t_2b76109d`; commit próprio `dfa0a2f`). Delta docs-only → §Adendo
- **Base congelada / merge-base:** `ce9095890f91e230145b959b3e0bd50bc565a602` (`= baseRefOid` = `origin/main` no veredito; `git merge-tree --write-tree origin/main 690b80a` = árvore `b317c3f4`, limpa)
- **Range congelado:** `ce9095890f91e230145b959b3e0bd50bc565a602..bb115b2936285195f6de678f1b7da520a5b79e31` — **3 commits** (próprio + merge da `main` + fix docs da S2), **4 arquivos**, +226/−25. Na rodada 1 o veredito cobria `ce90958..690b80a` (2 commits, +226/−21); o delta `690b80a..bb115b2` é só `docs/runbooks/gate2-review-check.md` (+0/−4) → §Adendo
- **Revisor:** @sec (AppSec + QA) · **Rodada:** 1 · **Data:** 26/12/2026 (adendo pós-veredito em 26/12/2026 02:43 UTC-3)
- **Veredito:** **`APROVADO`** para o range congelado — 0 `[BLOQUEANTE]`, 0 `[ALTO]`, 0 `[MÉDIO]`, **2 `[SUGESTÃO]`** novas (S1–S2), **S2 fechada** em `bb115b2` (`fechados`). Desenho idêntico ao `site#125` (blob do workflow difere dele só em comentários) — **sob pré-requisito operacional** (Actions event policy antes do merge; § abaixo). Sem a policy, o pré-requisito volta a `[ALTO]` e o merge está proibido.
- **Estado do PR no veredito (26/12/2026 02:30 UTC-3):** OPEN, `MERGEABLE`, `mergeStateStatus: BLOCKED`; `headRefOid=690b80a`; `gh pr checks 244`: **6 checks = 6 pass** (`Supply-chain, Lint, Typecheck, Unit & Build` · `Autodoc` · `E2E editorial` · `Semgrep` · `Trivy` · `Gitleaks`) — **sem o contexto `GATE 2 — parecer @sec`**, por desenho: o workflow do merge ref só tem `on: pull_request_target`, que não dispara em evento `pull_request` (`gh run list --commit 690b80a`: sem run de GATE 2). O contexto obrigatório do ruleset `protege-main` (`30055286`) não é reportado ⇒ merge por bypass `OrganizationAdmin` (§ Pré-requisito).

## Adendo pós-veredito — 26/12/2026 02:43 UTC-3 — drift docs-only e S2 fechada (`APROVADO` mantido)

- **O que mudou:** depois do veredito (02:30), a mesma branch `ci/gate2-prt-t_2b76109d` recebeu **1 commit**: `bb115b2936285195f6de678f1b7da520a5b79e31` — `docs(runbook): remove bullet obsoleto 'Auto-parecer no diff do PR' do §Limites` (fix da S2, card `t_b402da28`, `@infra`). `gh pr view 244 -R estudemarxismo/cms --json headRefOid` = `bb115b2` (OPEN, `MERGEABLE`, `BLOCKED`).
- **Delta medido:** `git diff --name-status 690b80a..bb115b2` = só `M docs/runbooks/gate2-review-check.md` (`--shortstat`: **4 deletions**, +0/−4); `git merge-base --is-ancestor 690b80a bb115b2` = exit 0 (histórico linear, sem force-push). Caminho dentro da allowlist `docs/**` (`docs/release-paths.txt`) → drift **docs-only**.
- **Workflow revisado idêntico ao da rodada 1:** blob de `.github/workflows/gate2-review.yml` = `fcd5049e9efee2559bbdc62629cbc8d0675448e3` em `690b80a` **e** em `bb115b2`; `apps/api/tests/gate2-trigger.test.ts`, `package.json` e `package-lock.json` intocados. Nenhum código, teste ou workflow mudou → os checks da rodada 1 (vitest 116/969 · eslint 0 · lint:md 106/0 · Semgrep 0 · Gitleaks 0 · CI 6/6) seguem válidos para o head `bb115b2`.
- **S2 fechada:** no runbook do head `bb115b2`, `grep -c 'Auto-parecer no diff do PR'` = **0**; §Limites agora abre em "Anti-forja do passo *e* do workflow" e segue coerente com §O que o check verifica (o script lê só de `TARGET_REF`). Era o único resíduo do achado.
- **Checks no delta:** Gitleaks `--log-opts=690b80a..bb115b2` = **1 commit · no leaks found** (exit 0); `markdownlint-cli2@0.24.2` na árvore do head `bb115b2` = **106 files · 0 issues** (exit 0). Sem diff de código, Semgrep não tem alvo novo (baseline `ce90958`, 0 findings na rodada 1).
- **Veredito:** **`APROVADO` mantido** para o head `bb115b2` (range `ce90958..bb115b2`); frontmatter atualizado (`head`/`range`/`fechados`), `rounds: 1` mantido — o adendo é errata datada do mesmo veredito, não uma nova rodada. **S1 segue aberta** (corpo do PR, card `t_8808b3dc`, `@infra`).
- **Gate parser (dry-run local, `--target` = este commit docs-only):** `node scripts/check-gate2-review.mjs --repo estudemarxismo/cms --pr 244 --base ce90958 --head bb115b2 --mode report` → `✅ Parecer APROVADO localizado — docs/reviews/gate2-prt-cms-review.md (head bb115b293628 = head do PR)` · `RESULT: PASS (exit 0)`.

## Pré-requisito operacional — Actions event policy (como no `site#125`, A1)

Desde **02/12/2026** o GitHub **bloqueia `pull_request_target` por padrão em repositórios públicos** (Free/Team/Enterprise Cloud) salvo uma **Actions event policy** aplicável. Sem ela o run morre em **`startup_failure`** antes de qualquer job, o contexto obrigatório `GATE 2 — parecer @sec` **não é publicado** e **todo PR fica `BLOCKED`** (só resta o bypass `OrganizationAdmin`, que ignora o ruleset inteiro).

| Prova (veredito) | Resultado |
| :--- | :--- |
| `gh api repos/estudemarxismo/cms/actions/policies` | `{"total_count":0,"policies":[]}` — **policy ainda não existe** (é pré-requisito do merge, decisão do PO) |
| `gh api orgs/estudemarxismo --jq .plan.name` / `gh repo view estudemarxismo/cms --json isPrivate` | `free` · `isPrivate=false` (repo público) |
| Modelo que funcionou no `site`: policy `41268` | `enforcement: active`, `conditions.workflow_path.include: [".github/workflows/gate2-review.yml"]`, `rules: [{type: restrict_action_events, parameters: {allowed_events: ["pull_request_target"]}}]` — criada 04:03Z; `site#125` mergeado 04:04Z; PR de prova `site#146` rodou como `pull_request_target` e ficou **vermelho** (run `51894655456`, `RESULT: FAIL (exit 1)`, zero `GATE 2 FORJADO`) |
| `gh api repos/estudemarxismo/cms/rulesets/30055286` | `required_status_checks` inclui **`GATE 2 — parecer @sec`**; bypass `OrganizationAdmin:always` e `Integration:always` |
| `gh api repos/estudemarxismo/cms/actions/policies` **antes do merge** | tem de haver ≥1 policy `active` com `workflow_path` = `.github/workflows/gate2-review.yml` e `allowed_events` contendo `pull_request_target` |

**Condições de merge** (verificáveis antes do bypass; card `t_6b00e2c6`, `@maestro`):

1. **Policy criada e ativa** no `cms` (`POST /repos/estudemarxismo/cms/actions/policies`; exige admin/OrganizationAdmin) — imediatamente antes do merge.
2. **Merge squash com bypass `OrganizationAdmin`** — o `GATE 2 — parecer @sec` não é reportado neste PR por desenho.
3. **Pós-merge (ao vivo):** PR de prova que edite `.github/workflows/gate2-review.yml` (passo do gate → `echo ok`) tem de **executar** sob `pull_request_target` e ficar **VERMELHO**; `startup_failure` = regressão.

Se a policy **não** existir no momento do merge, o pré-requisito volta a `[ALTO]` e o merge está proibido.

## Resumo executivo

O PR migra o gatilho do GATE 2 de `pull_request` para `pull_request_target`, **espelhando o `site#125`** (mergeado 04:04Z; parecer `docs/reviews/gate2-prt-review.md` no `site`, 2 rodadas + A1 por pré-requisito operacional). Em `pull_request` o GitHub executa a definição de workflow **trazida pelo PR**: trocar o `run:` do gate por `echo ok` deixava o check obrigatório verde sem parecer. Em `pull_request_target` a definição vem sempre do **branch padrão** — a edição do PR é ignorada.

- **Paridade com o desenho já aprovado:** `git diff` do workflow `cms#244` × `site#125` (head `7deee77`) = **só comentários** (id do card nas linhas 10 e 116-126) e ordem de uma chave de `env`; o corpo funcional é idêntico (`diff` após remover linhas `#` e em branco: só a linha `BASE_REF` mudou de posição no bloco `env`).
- **4 arquivos, todos do card:** `.github/workflows/gate2-review.yml` (+80/−11), `apps/api/tests/gate2-trigger.test.ts` (novo, 59 linhas), `docs/runbooks/gate2-review-check.md` (+86/−10), `CHANGELOG.md` (+1).
- **Teste invariante:** `apps/api/tests/gate2-trigger.test.ts` — 4 casos; blob idêntico ao `tests/gate2-trigger.test.ts` do `schemas#28` (`1f18391`). Focado: **4 passed**; com os vizinhos anti-forja: **3 arquivos · 11 passed**; suíte completa: **116 arquivos · 969 passed** (exit 0).
- **Harness local do passo novo** (bloco `run:` real extraído do YAML do head, repo sintético com `origin` bare + `refs/pull/999/head` forjado): caminho feliz `exit 0` (head só como objeto git — `forged.txt` **não** aparece na árvore de trabalho; `git status` limpo); `HEAD_SHA` ≠ materializado ⇒ `exit 1`; `GATE2_TARGET_REF=origin/develop` ⇒ `exit 1`; `PR_NUMBER='999; id'` ⇒ `exit 1`; `BASE_REF='main; id'` ⇒ `exit 1`.
- **Checks no head `690b80a`:** eslint **0 erros** (46 warnings pré-existentes); `npm run lint:md` **106 files · 0 issues**; Semgrep local (baseline `ce90958`) **0 findings**; Gitleaks **1 commit + merge, no leaks**; CI **6/6 pass**, sem GATE 2 (por desenho).
- **Sem escopo novo:** sem dependência (`package.json`/lock idênticos à `main`), sem segredo, sem mudança de permissões/ruleset.

## Escopo do diff (`ce90958..690b80a`: 2 commits, 4 arquivos, +226/−21)

| Arquivo | Δ | O que muda |
| :--- | :--- | :--- |
| `.github/workflows/gate2-review.yml` | +80/−11 | `on: pull_request_target` (`branches: [main]`, 7 `types`); `env.BASE_REF` = `github.event.repository.default_branch`; checkout com `ref:` default branch + `fetch-depth: 0` + `persist-credentials: false`; passo novo "Materializar o head do PR" (valida `PR_NUMBER`/`BASE_REF`, exige `GATE2_TARGET_REF == origin/<BASE_REF>`, `git fetch` de `refs/pull/<N>/head` → `refs/gate2/prhead`, `got == HEAD_SHA`); passo do gate (scripts do ref base) preservado |
| `apps/api/tests/gate2-trigger.test.ts` | +59 (novo) | 4 asserções de forma do YAML: gatilho `pull_request_target` (e nenhuma linha `pull_request:`); checkout do default branch + `persist-credentials: false` + `fetch-depth: 0` (ref nunca com `github.event.pull_request.*`/`head_ref`); head como objeto git validado contra `HEAD_SHA`; token de leitura e sem `github.event.pull_request.head.ref` |
| `docs/runbooks/gate2-review-check.md` | +86/−10 | §Gatilho `pull_request_target` (nova, com blockquote da Actions event policy), §Limites conhecidos reescrita (anti-forja do passo **e** do workflow; plataforma/policy; repo público; "o gate não julga o próprio gate") |
| `CHANGELOG.md` | +1 | `[Unreleased] › Segurança`: bullet do gatilho (espelha `site#125`) com a nota da policy |

**Escopo cirúrgico:** 4 arquivos, todos do card `t_2b76109d`; nenhuma remoção de teste/asserção; `package.json`/`package-lock.json`/demais workflows intocados.

## Contrato × card `t_8663f71b`

| Pede | Verificado no head `690b80a` | Situação |
| :--- | :--- | :--- |
| Mesma análise do `gate2-prt-review.md` (definição do branch padrão; head como objeto git; fail-closed; nada do PR executado; PRT sem checkout do head com credenciais) | ver tabela abaixo + harness + paridade | OK |
| Pré-requisito operacional registrado (policy por repo + bypass `OrganizationAdmin`) | § Pré-requisito acima; policy `total_count: 0` no veredito; card `t_6b00e2c6` | OK — condicionado à policy |
| Checks no head | vitest 116/969 · eslint 0 · lint:md 106/0 · Semgrep 0 · Gitleaks 0 · CI 6/6 | OK |
| Parecer @sec | este documento | OK |

## Mesma análise do `gate2-prt-review.md` (site#125) — item a item

| Controle | Onde (`gate2-review.yml` no head) | Verificação própria | Situação |
| :--- | :--- | :--- | :--- |
| Definição do workflow vem do **branch padrão** | `on: pull_request_target` (`:24-27`) | YAML parseado (`yaml`): `on` = `[pull_request_target]`, `branches: [main]`; paridade com o blob do `site#125` (só comentários diferem); prova ao vivo no `site` (`#146`, run `51894655456`) | OK |
| Checkout explícito do default branch, sem credenciais persistidas, histórico completo | `:71-76` | `ref: ${{ github.event.repository.default_branch }}`, `fetch-depth: 0`, `persist-credentials: false`; regex do invariante: nenhum `ref:` com `github.event.pull_request.*`/`head_ref`; `actions/checkout@3d3c42e5…` (SHA pinado, igual aos demais workflows do repo) | OK |
| Head só como **objeto git**, validado (fail-closed) | `:89-114` | `git fetch` de `refs/pull/<N>/head` → `refs/gate2/prhead`; `got != HEAD_SHA` ⇒ `exit 1`; `PR_NUMBER` e `BASE_REF` validados por `case`; `GATE2_TARGET_REF != origin/<BASE_REF>` ⇒ `exit 1`; harness A1/B1–B4 | OK |
| Nenhum código do PR executado | passos `:89-114` e `:127-139` | nenhum `run:` contém `${{` (0 interpolações); o passo do gate extrai `scripts/` do ref base via `git archive` → `mktemp -d` → `test -f` → `node`; harness: head forjado (`forged.txt`) **não** aparece na árvore de trabalho, `git status` limpo | OK |
| `pull_request_target` sem checkout do head com credenciais | `:33-35`, `:71-76` | `permissions: {contents: read, pull-requests: read}` (sem override no job); `persist-credentials: false` ⇒ fetch anônimo (funciona porque o repo é público: `git -c credential.helper= ls-remote https://github.com/estudemarxismo/cms refs/pull/244/head` devolve `690b80a…`); nenhum segredo no job | OK |
| Semgrep `pull-request-target-code-checkout` | CI `Semgrep (SAST — fail-on ERROR)` no head + scan local | CI **PASS**; local (baseline `ce90958`): exit 0 · **0 findings** | OK |
| Invariante de forma | `apps/api/tests/gate2-trigger.test.ts` | **4 passed**; vizinhos `gate2-anti-forja.test.ts` + `gate2-self-review-forge.test.ts` 7 passed | OK |
| Runbook/CHANGELOG precisos | `docs/runbooks/gate2-review-check.md` §Gatilho/§Limites; `CHANGELOG.md` | política de 02/12/2026, `workflow_path`, `allowed_events`, sintoma `startup_failure`; prova ao vivo `site#146` (existe, CLOSED, run `pull_request_target` failure); ver S2 (bullet obsoleto "Auto-parecer") | OK com S2 |

## Checks determinísticos (rodada 1 — head `690b80a`)

Ambiente: host do revisor (Windows 11, Git Bash), `node v26.15.1`, `npm 11.6.2`, `semgrep 1.190.0`, `gitleaks 8.30.1`. Worktree descartável `wt-cms-244` (detached em `690b80a`, árvore limpa); `node_modules` = junction do repo canônico (`package.json` blob `ad23688f` e `package-lock.json` blob `85bff67f` idênticos ao head e à `main`). Trivy: CI do PR.

| Check | Comando · versão | Saída (exit · contagem) | SHA |
| :--- | :--- | :--- | :--- |
| Testes (focados) | `npx --no-install vitest run apps/api/tests/gate2-trigger.test.ts apps/api/tests/gate2-anti-forja.test.ts apps/api/tests/gate2-self-review-forge.test.ts` · vitest 4.x | exit 0 · **3 arquivos · 11 passed** (trigger 4 + anti-forja/self-review 7) | `690b80a` |
| Testes (suíte) | `VITEST_MAX_WORKERS=4 npm test` | exit 0 · **116 arquivos · 969 passed (969)** | `690b80a` |
| Lint | `npm run lint` · eslint | exit 0 · **0 erros / 46 warnings** (pré-existentes) | `690b80a` |
| Lint de Markdown | `npm run lint:md` → `markdownlint-cli2@0.24.2` | exit 0 · **106 files · 0 issues** | `690b80a` |
| Semgrep | `semgrep scan --metrics=off --config p/default --config p/secrets --config p/owasp-top-ten --config p/javascript --baseline-commit ce90958 --json .` · 1.190.0 | exit 0 · **0 findings** (3 arquivos no diff) | `690b80a` (base `ce90958`) |
| Gitleaks | `gitleaks detect --config .gitleaks.toml --redact --no-banner --log-opts=ce90958..690b80a` + `git show 690b80a` no gitleaks stdin · 8.30.1 | exit 0 · **1 commit · ~16,94 KB · no leaks found** (+ merge: no leaks) | range `ce90958..690b80a` |
| YAML do workflow | parse `yaml` + asserts (`on`, `permissions`, steps, `env`, `${{` em `run:`) | `on` = `[pull_request_target]` · `permissions` = `{contents: read, pull-requests: read}` · 3 steps · `checkout@3d3c42e5…` · `ref` default branch / `fetch-depth: 0` / `persist-credentials: false` · `run` com `${{` = 0 · `GATE2_MODE=enforce` · `GATE2_TARGET_REF=origin/main` · **0 erros** | `690b80a` |
| Paridade com `site#125` | `diff` do workflow normalizado (sem comentários/linhas em branco) | idêntico exceto posição da chave `BASE_REF` no bloco `env` | `690b80a` × `7deee77` |
| Harness do passo novo | `python harness_prt.py` (bloco `run:` real do YAML; fixture git sintético) | A1 exit 0 (árvore limpa, `forged.txt` ausente) · B1 exit 1 · B2 exit 1 · B3 exit 1 · B4 exit 1 | `690b80a` |
| CI (`gh pr checks 244`) | todos os checks no head `690b80a` | **6 = 6 pass** (`Supply-chain, Lint, Typecheck, Unit & Build` · `Autodoc` · `E2E editorial` · `Semgrep` · `Trivy` · `Gitleaks`); **sem** `GATE 2 — parecer @sec` (por desenho) | `690b80a` |
| Trivy | CI `Trivy (fs — vuln,secret,misconfig · fail CRITICAL/HIGH)` no head | PASS | `690b80a` |
| Policy (estado no veredito) | `gh api repos/estudemarxismo/cms/actions/policies` | `{"total_count":0,"policies":[]}` — **pré-requisito do merge** (`t_6b00e2c6`) | veredito |

## Rodadas

### Rodada 1 — 2026-12-26 — `APROVADO` · 0 `[BLOQUEANTE]` · 0 `[ALTO]` · 0 `[MÉDIO]` · 2 `[SUGESTÃO]` novas (S1–S2) · sob pré-requisito operacional

| # | Severidade | Local (`Arquivo:linha`) | Achado | Evidência | Card |
| :--- | :--- | :--- | :--- | :--- | :--- |
| S1 | `[SUGESTÃO]` | PR `#244` (corpo) | Corpo sem `Accuracy Score 0–100` (`grep -ic accuracy` = 0) e sem SHA do head congelado (a evidência cita só "invariante local") — regra do PO 22/12/2026; causa-raiz do campo no template em `cms#239` | `gh pr view 244 -R estudemarxismo/cms --json body`: `grep -ic accuracy` = 0; `grep -c 690b80a` = 0 | `t_8808b3dc` |
| S2 | `[SUGESTÃO]` | `docs/runbooks/gate2-review-check.md:196-199` (§Limites conhecidos) | O bullet **"Auto-parecer no diff do PR"** ainda afirma que o script aceita `docs/reviews/*-review.md` do diff do PR (`listReviewDocs().inPr` + `readDoc(preferHead)`), "Dívida registrada no site (card `t_e3f23a2e`); vale igualmente para este repositório". **Falso** desde `cms#235`: o script lê só de `TARGET_REF` (`ls-tree` + `show`) e o próprio runbook §O que o check verifica (`:38-41`) diz "exclusivamente no ref alvo … a árvore do PR nunca é consultada". O bullet é pré-existente na `main`, mas o PR edita a mesma seção e o deixa passar | `git show 690b80a:scripts/check-gate2-review.mjs` → `listReviewDocs` usa `ls-tree TARGET_REF` e `readDoc` só `git show TARGET_REF:path`; `grep -c 'Auto-parecer no diff do PR'` no runbook do head = 1 | `t_b402da28` |

## Fechados

| Achado | Commit | Teste / prova |
| :--- | :--- | :--- |
| S2 `[SUGESTÃO]` — runbook §Limites mantinha o bullet obsoleto "Auto-parecer no diff do PR" (falso desde `cms#235`; contradiz §O que o check verifica) | `bb115b2936285195f6de678f1b7da520a5b79e31` | `docs/runbooks/gate2-review-check.md`: bullet removido (+0/−4); `grep -c 'Auto-parecer no diff do PR'` no runbook do head = **0**; workflow com blob idêntico `fcd5049e…` em `690b80a`/`bb115b2`; `markdownlint-cli2@0.24.2` = 106 files · 0 issues; Gitleaks no delta `690b80a..bb115b2` = no leaks |

## Pendências

| # | Severidade | Descrição | Card | Dono |
| :--- | :--- | :--- | :--- | :--- |
| S1 | `[SUGESTÃO]` | Corpo do PR `#244` sem `Accuracy Score 0–100` e sem SHA do head | `t_8808b3dc` | `@infra` |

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
| **S** — Falsificação (Spoofing) | PR forja o próprio veredito editando o workflow do gate (passo → `echo ok`) | `pull_request_target` executa a definição do branch padrão; paridade com `site#125`; prova ao vivo no `site` (`#146`: run `pull_request_target` **failure**, `RESULT: FAIL (exit 1)`, zero `GATE 2 FORJADO`) | `gate2-review.yml:24-27`; `apps/api/tests/gate2-trigger.test.ts` (4 passed) | OK no desenho — **condicionado à policy** (senão o run morre em `startup_failure` e o check não é publicado) |
| **T** — Adulteração (Tampering) | PR adultera `scripts/check-gate2-review.mjs` | o gate roda `scripts/` do ref base via `git archive` → `mktemp -d` → `node` (fail-closed: `test -f`); `GATE2_TARGET_REF == origin/<BASE_REF>` | `gate2-review.yml:127-139`, `:101-103`; harness B2/B5 | OK |
| **R** — Repúdio (Repudiation) | Merge sem parecer / uso do bypass sem rastro | check obrigatório no ruleset `30055286`; bypass `OrganizationAdmin` explícito/auditável; parecer na `main` com `pr:`/`head:`; log do SHA base/head | ruleset `30055286` (API); `gate2-review.yml:114` | OK |
| **I** — Vazamento de dados (Information disclosure) | Workflow privilegiado (`pull_request_target`) lê segredo do repo e executa código do PR | job sem segredos; `permissions` read-only; `persist-credentials: false`; nenhum `run`/checkout de código do PR; head só como objeto git | `gate2-review.yml:33-35`, `:71-76`, `:89-114`; grep `${{` em `run:` = 0; harness A1 | OK |
| **D** — Negação de serviço (Denial of service) | Gate indisponível ⇒ falso `BLOCKED` em todo PR (e bypass rotineiro) | policy documentada como pré-requisito + criada antes do merge (`t_6b00e2c6`) + verificação ao vivo pós-merge | runbook §Gatilho e §Limites; `gh api …/actions/policies` no veredito = `total_count: 0` | **Pré-requisito aberto** (condição de merge) |
| **E** — Elevação de privilégio (Elevation of privilege) | PR eleva privilégio via `GITHUB_TOKEN` do evento privilegiado ou via `env:`/shell injection | token read-only; valores do evento só por `env:`; `PR_NUMBER`/`BASE_REF` validados por `case`; checkout só do default branch | `gate2-review.yml:33-35`, `:96-97`, harness B1–B4 | OK |

## Merge / sequência (rodada 1)

- **Policy antes do merge** (`t_6b00e2c6`, `@maestro`): `gh api repos/estudemarxismo/cms/actions/policies` → policy `active` com `workflow_path` = `.github/workflows/gate2-review.yml` e `allowed_events` contendo `pull_request_target`.
- **Merge squash com bypass `OrganizationAdmin`** (o `GATE 2 — parecer @sec` não é reportado neste PR).
- **Depois do merge:** PR de prova que edite `.github/workflows/gate2-review.yml` tem de **executar e ficar vermelho**; `startup_failure` = regressão.
- **Ordem com os outros pareceres:** este parecer (docs-only) entra na `main` **antes** do merge do `#244`; a policy é criada imediatamente antes do merge do `#244`.

## Referências

- Parecer de desenho (site): `estudemarxismo/site` `docs/reviews/gate2-prt-review.md` (PR `site#125`, head `7deee77`) · parecer cross-repo do irmão: `docs/reviews/gate2-prt-schemas-review.md` (neste repo)
- PR `estudemarxismo/cms#244` (head `bb115b2936285195f6de678f1b7da520a5b79e31`; range `ce9095890f91e230145b959b3e0bd50bc565a602..bb115b2936285195f6de678f1b7da520a5b79e31`; head da rodada 1: `690b80ac78d70008230963871a9ecb116940cefc`) · Issue `estudemarxismo/site#113` · card de implementação `t_2b76109d`
- `docs/runbooks/gate2-review-check.md` · `.github/workflows/gate2-review.yml` · `apps/api/tests/gate2-trigger.test.ts` · `CHANGELOG.md`
- Docs GitHub: *Securely using pull_request_target* (default policy) · REST API *Actions policies* (`restrict_action_events`/`allowed_events`) · prova ao vivo no `site`: PR `#146`, run `51894655456`
- Cards: `t_8663f71b` (este parecer) · `t_8808b3dc` (S1) · `t_b402da28` (S2) · `t_6b00e2c6` (pré-requisito operacional, `@maestro`)
