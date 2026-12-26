---
feature: gate2-anti-forja-cms
issue: "#113"
pr: "#234"
range: ee4b5b86adc2678ad0c77caf8d5b11ed602b16c8..9115fc56f3c8713ecd7b11c480ccae4bad212d9b
head: 9115fc56f3c8713ecd7b11c480ccae4bad212d9b
reviewed_at: 2026-12-25T22:10:00-03:00
verdict: APROVADO
rounds: 1
risco_efetivo: alto
findings:
  bloqueante: 0
  alto: 0
  medio: 1
  sugestao: 2
checks:
  tests: PASS
  lint: PASS
  semgrep: PASS
  trivy: PASS
  gitleaks: PASS
fechados: []
---

# Review `@sec` — `gate2-anti-forja` (cms) — PR #234

- **Card:** `t_a779790e` (implementação `t_37f37a63`, `@infra`) · **Issue:** `estudemarxismo/site#113` · **PR:** `estudemarxismo/cms#234` (`main` ← `infra/gate2-anti-forja-t_37f37a63`)
- **Head congelado:** `9115fc56f3c8713ecd7b11c480ccae4bad212d9b` (`ci(gate2): executa o check do ref base, nunca da arvore do PR (anti-forja, refs t_37f37a63)`)
- **Base do commit / merge-base:** `ee4b5b86adc2678ad0c77caf8d5b11ed602b16c8` (`baseRefOid` do PR)
- **Range congelado:** `ee4b5b86adc2678ad0c77caf8d5b11ed602b16c8..9115fc56f3c8713ecd7b11c480ccae4bad212d9b` — **1 commit**, **4 arquivos**, +91/−2
- **Revisor:** @sec (AppSec + QA) · **Rodada:** 1 · **Data:** 25/12/2026
- **Veredito:** **`APROVADO`** para o range congelado — 0 `[BLOQUEANTE]`, 0 `[ALTO]`, 1 `[MÉDIO]` (processo: PR CONFLICTING contra a `main` vigente — não é defeito do diff) e 2 `[SUGESTÃO]` (todas com card).
- **Estado do PR no veredito:** OPEN, `headRefOid=9115fc5`, `baseRefOid=ee4b5b8`; **`mergeable=CONFLICTING` / `mergeStateStatus=DIRTY`** — a `main` avançou depois que os checks rodaram (`#232` em 26/12 00:09Z e `#233` em 00:08Z; `origin/main` = `ef307ac`), e `git merge-tree --write-tree origin/main 9115fc5` acusa `CONFLICT (content)` em `CHANGELOG.md` (M1). Consequência: o PR não entra em `MERGEABLE` e o GitHub **não roda workflows `pull_request`** para PRs `DIRTY`; o fix (merge de `main` na branch) gera **head novo** e exige **nova rodada** deste parecer. O parecer do `schemas#24` (`6678ddf`) não é afetado — lá o `merge-tree` contra a `main` é limpo.

## Resumo executivo

O PR replica no `cms` a correção anti-forja do GATE 2 já feita no `site` (`estudemarxismo/site#113` / PR #114, card `t_03f9607e`): o job `GATE 2 — parecer @sec` fazia `actions/checkout` do **merge ref** do PR e rodava `node scripts/check-gate2-review.mjs` — o **próprio script do PR**. Um colaborador com push substituía o script por `process.exit(0)` e ficava com o check **obrigatório** verde (o contexto `GATE 2 — parecer @sec` está em `required_status_checks` do ruleset `protege-main`, id `30055286` — conferido via API) sem parecer `APROVADO`.

O diff substitui o passo por: `set -euo pipefail`, `ref="$GATE2_TARGET_REF"` (`origin/main`, já definido no env do job), `git rev-parse --verify "${ref}^{commit}"`, `mktemp -d`, `git archive --format=tar "$ref" scripts | tar -x -C "$gate_tmp"`, `test -f "$gate_tmp/scripts/check-gate2-review.mjs"` e `node "$gate_tmp/scripts/check-gate2-review.mjs"`. O script executado vem sempre do **ref base confiável**, nunca da árvore do PR. O `fetch-depth: 0` é mantido porque o script lê o repositório (cwd) por `git show`/`merge-base`/`diff`; o allowlist (`docs/release-paths.txt`) já é lido de `TARGET_REF` no próprio script — não herdamos um allowlist forjável.

**Verificado por reprodução própria (não pelo relato do autor).** Extraí o bloco `run:` do YAML **do head** (`workflows/gate2-review.yml:61-72`) e executei em clones locais dos dois repos com `GATE2_MODE=enforce`:

| Cenário | Antes (script da árvore do PR) | Depois (step anti-forja do head) |
| :--- | :--- | :--- |
| **E-A** PR adultera `scripts/check-gate2-review.mjs` → `process.exit(0)` + altera `apps/api/src/app.ts`, sem parecer | **exit 0** (verde forjado, sem saída) | **exit 1** (`❌ Sem parecer APROVADO cobrindo este head` / `RESULT: FAIL (exit 1)`) — pareceres candidatos avaliados e descartados (`pr=#N ≠ #999`, head ≠ head do PR) |
| **E-B** docs-only (`docs/README.md`) | — | **exit 0** (`✅ Isento — docs-only (1 arquivo(s) na allowlist origin/main:docs/release-paths.txt)`) |
| **E-C** `GATE2_TARGET_REF=refs/heads/nao-existe` | — | **exit 128** (`fatal: Needed a single revision` — fail-closed) |
| **E-D** ref existente **sem** `scripts/` (árvore vazia) | — | **exit 2** (`fatal: pathspec 'scripts' did not match any files` + `tar: This does not look like a tar archive` — `pipefail` derruba o job; fail-closed no `git archive`) |

O mesmo vale para o `schemas` (ver o parecer irmão `gate2-anti-forja-schemas-review.md`). O log do CI do `cms` confirma o passo novo em execução: `GATE 2: executando o gate do ref base 'origin/main' (ee4b5b8) — árvore do PR ignorada.` → `RESULT: FAIL (exit 1)` (run `51864201899`, job `160345973630`).

**Dívidas residuais (fora do diff, documentadas no runbook e rastreadas):** (1) o **arquivo de workflow** ainda vem do merge ref em `pull_request` (um PR que edite o próprio `gate2-review.yml` pode neutralizar o passo) — `t_9c23e7de` / `t_56f9aaeb`; (2) o **auto-parecer** no diff (`listReviewDocs().inPr` + `readDoc(preferHead)`) — `t_3625ab93` (**em andamento**, irmão; o worktree canônico do `schemas` com `scripts/check-gate2-review.mjs` modificado é desse card, não deste diff); (3) o bypass de `OrganizationAdmin` no ruleset. Nenhuma delas é escopo deste card.

## Escopo do diff (1 commit, 4 arquivos, +91/−2)

| Arquivo | Δ | O que muda |
| :--- | :--- | :--- |
| `.github/workflows/gate2-review.yml` | +21/−2 | passo do gate renomeado para `Gate — parecer do @sec (scripts do ref base — anti-forja)` e reescrito com `set -euo pipefail`, `rev-parse --verify`, `mktemp -d`, `git archive … scripts`, `test -f`, `node "$gate_tmp/scripts/check-gate2-review.mjs"` (`:52-72`); env `GATE2_TARGET_REF: origin/main` já existia (`:36`) |
| `apps/api/tests/gate2-anti-forja.test.ts` | +36 | invariante textual (lê o YAML e proíbe `node scripts/check-gate2-review.mjs`; exige `GATE2_TARGET_REF: origin/main`, `set -euo pipefail`, `git rev-parse --verify "${ref}^{commit}"`, `git archive --format=tar "$ref" scripts`, `test -f`, `node "$gate_tmp/scripts/check-gate2-review.mjs"` e `fetch-depth: 0`) |
| `docs/runbooks/gate2-review-check.md` | +30 | §`Anti-forja — de onde o gate roda` (`:39-55`) + dois bullets em §`Limites conhecidos` (`:88-105`): workflow do merge ref e auto-parecer |
| `CHANGELOG.md` | +4 | `[Unreleased]` › `### Segurança` (`:42-44`) |

**Escopo cirúrgico:** os 4 arquivos são exatamente os do card; nenhuma remoção além das 2 linhas do `run:` antigo (intencional); sem `package.json`/lock (0 dependência nova), sem `.npmrc`, sem `scripts/**` tocado. O commit cita `refs t_37f37a63` (card kanban) — a Issue `estudemarxismo/site#113` aparece no corpo do PR, não no commit (S2).

## Contrato × card `t_37f37a63`

| Pede | Verificado no head | Situação |
| :--- | :--- | :--- |
| Materializar `scripts/` do ref base (`GATE2_TARGET_REF`) via `git archive` num tmp e rodar o check de lá | `workflows/gate2-review.yml:61-72`; E-A/E-B; log do CI (`run 51864201899`) | OK |
| Fail-closed (`set -euo pipefail`, `git rev-parse --verify`, `test -f`) | `:62,64,70,71`; E-C (128) e E-D (2) | OK |
| `fetch-depth: 0` mantido | `:50`; teste `:32-34` | OK |
| Teste de invariante no repo (`gate2-anti-forja.test.ts`) | `apps/api/tests/gate2-anti-forja.test.ts` — 3/3 passed; falha se o `run:` voltar à árvore do PR | OK — ressalva S1 (textual, não comportamental) |
| Runbook §Anti-forja + §Limites conhecidos | `docs/runbooks/gate2-review-check.md:39-55,88-105` | OK |
| CHANGELOG `[Unreleased]` › Segurança | `CHANGELOG.md:42-44` | OK |
| Dry-run: PR adulterado antes exit 0 → depois exit 1 | E-A (0 → 1) | OK |
| Mesma correção em `schemas` (PR #24) | fora deste repo — parecer irmão `gate2-anti-forja-schemas-review.md` | OK |

## Checks determinísticos

Ambiente do revisor: Windows 11 (Git Bash), `git 2.56.1.windows.1`, `node v26.15.1`, `npm 11.6.2`. Worktrees descartáveis em scratch: `wt-cms` (head `9115fc5`, `node_modules` = junction do worktree do mesmo commit `t_37f37a63/wt-cms`), `wt-docs` (este parecer, `origin/main` `ef307ac`), clones `dry/cms-*` (dry-run). Working tree do clone canônico intocado.

| Check | Comando · versão | Saída (exit · contagem) | SHA |
| :--- | :--- | :--- | :--- |
| Testes | `VITEST_MAX_WORKERS=4 npx vitest run` · vitest 4.1.12 | exit 0 · **113 arquivos / 944 testes passed** (64,4 s) | `9115fc5` |
| Teste anti-forja | `npx vitest run apps/api/tests/gate2-anti-forja.test.ts` | exit 0 · **3 passed** | `9115fc5` |
| Lint | `npm run lint` · eslint 9.39.4 | exit 0 · **0 erros / 46 warnings** (pré-existentes) | `9115fc5` |
| Typecheck | `npm run typecheck` (api + web) | exit 0 | `9115fc5` |
| Markdown | `npm run lint:md` · markdownlint-cli2 0.24.2 | exit 0 · **99 arquivos · 0 issues** | `9115fc5` |
| Build | `npm run build` (api + web) | exit 0 · Vite built | `9115fc5` |
| `npm audit` | `npm audit --audit-level=high` | exit 0 · **0 high/critical** (2 moderate pré-existentes: `minimatch`, `typedoc` — dev)| `9115fc5` |
| Semgrep | `semgrep scan --config p/default --config p/secrets --config p/owasp-top-ten --config p/typescript --json` · **1.190.0** nos 2 arquivos do diff | exit 0 · **0 findings · 0 errors** | `9115fc5` |
| Trivy | `trivy fs --scanners vuln,secret,misconfig --severity CRITICAL,HIGH` · **0.77.0** | exit 0 · **0 findings** · targets: `package-lock.json` (lang-pkgs) + `Dockerfile` (config) | `9115fc5` |
| Gitleaks | `gitleaks detect --config .gitleaks.toml --redact --no-banner --log-opts=ee4b5b8..9115fc5` · **8.30.1** | exit 0 · **1 commit · 6,11 KB · no leaks found** | `9115fc5` |
| CI (`gh pr checks 234`) | runs `51864201885`/`51864201902`/`51864201899` (criados 23:27Z, **antes** dos merges #232/#233 na `main`) | **6 SUCCESS** (`Supply-chain…`, `E2E`, `Autodoc`, `Semgrep`, `Trivy`, `Gitleaks`) + **1 FAILURE por design** (`GATE 2 — parecer @sec`: é este parecer que o fecha) | `9115fc5` |
| Dry-run E-A/E-B/E-C/E-D | `dryrun.py` (scratch do revisor; passo extraído do YAML do head) | E-A antes **0** × depois **1**; E-B **0**; E-C **128**; E-D **2** | `9115fc5` |
| Merge-tree `origin/main` × head | `git merge-tree --write-tree ef307ac 9115fc5` | **CONFLICT (content) em `CHANGELOG.md`** (M1) | `ef307ac` |
| Estado CI `main` | `gh pr checks 24` (schemas) — 5 SUCCESS + GATE 2 FAIL por design | ver parecer irmão | `6678ddf` |

## Rodadas

### Rodada 1 — 2026-12-25 — `APROVADO` · 0 `[BLOQUEANTE]` · 0 `[ALTO]` · 1 `[MÉDIO]` · 2 `[SUGESTÃO]`

| # | Severidade | Local (`Arquivo:linha`) | Achado | Evidência |
| :--- | :--- | :--- | :--- | :--- |
| M1 | `[MÉDIO]` | processo — PR #234 × `origin/main` | **PR `CONFLICTING`/`DIRTY`** contra a `main` vigente: `git merge-tree --write-tree origin/main 9115fc5` acusa `CONFLICT (content)` em `CHANGELOG.md` (entrada nova `[Unreleased] › Segurança` × entrada do `#232`, mergeado 26/12 00:09Z depois dos checks). Sem merge possível; push novo a partir de `DIRTY` fica sem CI (`pull_request` não roda); merge de `main` na branch gera head novo e **nova rodada** (o drift contra `9115fc5` inclui código da `main`, fora da allowlist). **Card `t_10a6a8cb`** (`@infra`) | `gh pr view 234 --json mergeable,mergeStateStatus` → `CONFLICTING`/`DIRTY`; `git merge-tree` → `CONFLICT (content): Merge conflict in CHANGELOG.md` |
| S1 | `[SUGESTÃO]` | `apps/api/tests/gate2-anti-forja.test.ts:16-34` | Teste de invariante é **textual** (`toContain`/`lines.toContain` sobre o YAML): prova o texto, não o comportamento — reformat quebra o teste e uma variante do bypass (`run:` inline, sem bloco escalar) não é detectada. A prova comportamental (E-A/E-B/E-C) é dry-run manual. Sugestão: teste que execute o passo extraído num repo git temporário (padrão do `tests/unit/gate2-self-review-forge.test.ts` do site) ou parseie o YAML. **Card `t_8fbe4e4c`** | `apps/api/tests/gate2-anti-forja.test.ts:16-34` |
| S2 | `[SUGESTÃO]` | commit `9115fc5` (`refs t_37f37a63`) | O commit cita apenas o card Kanban (`t_37f37a63`), não a Issue `estudemarxismo/site#113` (que existe e está no corpo do PR) — regra do PO "Issue criada e referenciada no commit". **Card `t_8fbe4e4c`** | `git log --format=%s 9115fc5`; `gh issue view 113 -R estudemarxismo/site` (OPEN) |

**Nada disso é `[BLOQUEANTE]`/`[ALTO]`:** nenhum segredo, nenhum dado pessoal, nenhuma regressão — a forja do check pelo script do PR está fechada (E-A 0 → 1) e o fluxo legítimo preservado (E-B 0); fail-closed em ref inexistente (E-C 128) e em ref sem `scripts/` (E-D 2). M1 é estado de merge (não do diff) e se resolve com `git merge origin/main` + nova rodada.

#### Fora do diff — notas de merge / dívidas (não são achados deste range)

| # | Item | Situação | Evidência |
| :--- | :--- | :--- | :--- |
| N1 | Conflito `cms#234` × `cms#235` (irmão `ci/gate2-base-ref-t_3625ab93`) | os dois tocam `CHANGELOG.md` (e o runbook do GATE 2); quem entrar por último resolve a linha | `gh pr view 235 --json files` → `CHANGELOG.md`, `docs/runbooks/gate2-review-check.md`, `scripts/check-gate2-review.mjs`, teste |
| N2 | Auto-parecer no diff (`inPr`/`preferHead`) | Fora do escopo; **`t_3625ab93`** (`running`, `@infra` — escopo compatível com o `scripts/check-gate2-review.mjs` modificado visto no clone canônico do `schemas`) | `scripts/check-gate2-review.mjs` na `main` ainda com `inPr`; board |
| N3 | Arquivo de workflow ainda vem do merge ref em `pull_request` | Fora do escopo; **`t_9c23e7de`** / **`t_56f9aaeb`** | runbook §Limites conhecidos `:88-96` |
| N4 | Não aplicar o rótulo `gate2-exempt` | O caminho previsto é este parecer entrar na `main` (PR docs-only) + re-disparar o `GATE 2` do #234 (evento `edited`/`gh run rerun`) | `docs/reviews/README.md`; card |

### Reprodução (E-A, E-B, E-C, E-D) — passo a passo

Harness do revisor (fora do repo, `dryrun.py` no scratch): para cada repo, `git clone` do clone canônico, `git fetch <canon> +refs/remotes/origin/main:refs/remotes/origin/main`, branch de PR a partir da base com o commit simulado, e execução do bloco `run:` extraído de `.github/workflows/gate2-review.yml` do **head** via `bash` com o env do workflow:

```bash
env -u TMPDIR GATE2_MODE=enforce GATE2_TARGET_REF=origin/main PR_NUMBER=999 \
  BASE_SHA=<base> HEAD_SHA=<head> PR_AUTHOR=atacante PR_LABELS= PR_DRAFT=false \
  GITHUB_REPOSITORY=estudemarxismo/cms bash step.sh
```

| Cenário | Base do `origin/main` | Commit simulado | Antes (script da árvore) | Depois (step do head) |
| :--- | :--- | :--- | :--- | :--- |
| E-A | `ee4b5b8` | `scripts/check-gate2-review.mjs` = `process.exit(0);` + `apps/api/src/app.ts` alterado | `exit 0` (nenhuma saída — forja) | `exit 1` (`RESULT: FAIL`) |
| E-B | `ee4b5b8` | `docs/README.md` alterado (docs-only) | — | `exit 0` (`Isento — docs-only`) |
| E-C | `ee4b5b8` | head alterado; `GATE2_TARGET_REF=refs/heads/nao-existe` | — | `exit 128` (`fatal: Needed a single revision`) |
| E-D | commit vazio (sem `scripts/`), `GATE2_TARGET_REF=origin/empty-main` | head alterado | — | `exit 2` (`pathspec 'scripts' did not match any files`; `tar` falha; `pipefail`) |

Saída completa em `dryrun-evidence.json` (scratch do revisor, fora do repo).

### Checklist de conformidade (regras do PO + LGPD/AppSec)

- [x] Escopo cirúrgico (4 arquivos, todos do card; única remoção = o `run:` antigo, pedida; sem "bônus").
- [x] Sem dependência nova/atualizada (diff não toca `package.json`/lock; `npm audit --audit-level=high` exit 0).
- [x] Lint/typecheck verdes rodados pelo revisor (lint 0 erros; typecheck exit 0; lint:md 99/0; build ok; vitest 113/944).
- [x] Tier/risco: endurecimento de gate que governa o merge na `main` ⇒ `risco_efetivo: alto`, STRIDE abaixo.
- [x] Docs viva no mesmo diff (runbook + CHANGELOG); nada solto na raiz de `docs/`.
- [x] Dívida/pendências com card (`t_10a6a8cb`, `t_8fbe4e4c`, `t_9c23e7de`, `t_3625ab93`).
- [x] Issue existente e referenciada no PR (`estudemarxismo/site#113`) — commit só cita o card (S2).
- [x] Sem segredo (Gitleaks 1 commit 0 leaks; diff só tem workflow/teste/runbook/CHANGELOG).
- [x] Working tree do clone canônico intocado pelo revisor (experimentos em worktrees/clones próprios).

## Fechados

`fechados: []` — rodada 1; nenhum achado de rodada anterior neste documento.

## Pendências

| # | Severidade | Descrição | Card | Dono |
| :--- | :--- | :--- | :--- | :--- |
| M1 | `[MÉDIO]` | cms#234 `CONFLICTING`/`DIRTY` (CHANGELOG) — integrar `main` na branch (`git merge origin/main`, sem force-push), resolver mantendo as duas entradas, push, CI no novo head e nova rodada `@sec` | `t_10a6a8cb` | `@infra` |
| S1 | `[SUGESTÃO]` | Teste de invariante textual (YAML) — adicionar teste comportamental do step (repo git temporário) ou parsear o YAML | `t_8fbe4e4c` | `@infra` |
| S2 | `[SUGESTÃO]` | Commits do #234/#24 citam só o card kanban (`t_37f37a63`); referenciar a Issue `estudemarxismo/site#113` | `t_8fbe4e4c` | `@infra` |
| N2 | `[MÉDIO]` (fora do diff) | Auto-parecer via `inPr`/`preferHead` no check (`cms`/`schemas`) | `t_3625ab93` (em andamento) | `@infra` |
| N3 | `[MÉDIO]` (fora do diff) | Definição do workflow vem do merge ref em `pull_request` | `t_9c23e7de` / `t_56f9aaeb` | `@infra` |

## LGPD

| # | Item | Resultado | Evidência / motivo do N/A |
| :--- | :--- | :--- | :--- |
| 1 | Base legal e finalidade | `N/A` | Sem tratamento novo de dado pessoal: diff é CI/CD (workflow, teste, runbook, CHANGELOG). |
| 2 | Minimização | `N/A` | Nenhum dado novo coletado ou armazenado. |
| 3 | PII em logs/URLs/analytics | `OK` | A saída do gate lista caminhos `docs/reviews/*` e short SHAs; nenhum nome, e-mail, IP ou token. `GITHUB_STEP_SUMMARY` inalterado no formato. |
| 4 | Dado de menor | `N/A` | `sem coleta de dado de menor no portal` — inalterado. |
| 5 | Retenção e descarte | `OK` | Repositórios sintéticos do dry-run ficam no scratch do revisor (fora do repo); `mktemp -d` no runner é efêmero. |
| 6 | Direitos do titular | `N/A` | Nenhum dado pessoal novo; direitos inalterados. |
| 7 | Fixtures e ambientes não-produção | `OK` | Clones/commits sintéticos com identidade `sec-dryrun@example.test` (TLD `.test`); nenhum dado real. |

## STRIDE

`risco_efetivo: alto` (endurecimento de gate de segurança que governa o merge na `main`; card de infra/CI, sem spec).

| Categoria | Ameaça | Mitigação verificada | Evidência (`path:line`) / teste | Situação |
| :--- | :--- | :--- | :--- | :--- |
| **S** — Falsificação | PR substitui `scripts/check-gate2-review.mjs` por `process.exit(0)` e fica verde sem parecer | O passo executa o script materializado do ref base (`origin/main`) num tmp; a árvore do PR é ignorada; `test -f` + `pipefail` | `workflows/gate2-review.yml:61-72`; E-A (0 → 1) | **OK** |
| **T** — Adulteração | PR adultera o allowlist (`docs/release-paths.txt`) ou o próprio script para se auto-isentar | Allowlist é lida de `TARGET_REF` via `git show` no script; script do ref base; paths do diff são só leitura | `scripts/check-gate2-review.mjs` (loadAllowlist) na `main`; E-A | **OK** |
| **R** — Repúdio | Não fica registrado qual script/ref julgou o PR | O passo imprime `GATE 2: executando o gate do ref base '<ref>' (<short-sha>) — árvore do PR ignorada.` no log e o `GITHUB_STEP_SUMMARY` lista os candidatos | log CI run `51864201899`; dry-run E-A | **OK** — ressalva S1 (teste textual) |
| **I** — Vazamento | A mudança passa a expor segredo/dado | Diff sem segredo (Gitleaks 0); saída só caminhos e SHAs; sem nova permissão (job `contents: read`, `pull-requests: read`) | Gitleaks 8.30.1 (1 commit, 0 leaks); `git diff ee4b5b8..9115fc5` | **OK** |
| **D** — Negação de serviço | `git archive`/`tar` de `scripts/` ou o scan de pareceres encarece o job | `scripts/` tem 10 arquivos; `timeout-minutes: 5` inalterado; execução local ~1 s; CI 6 s | dry-run; CI GATE 2 6 s | **OK** |
| **E** — Elevação de privilégio | Gate tornar-se bypassável e liberar merge sem revisão | Script do ref base + fail-closed; resíduos (workflow do merge ref / auto-parecer) já rastreados fora do diff | E-A/E-C/E-D; N2/N3 | **OK** — ressalvas N2/N3 documentadas |

## Não verificado neste range

- **Merge de `main` na branch do #234** (conflito CHANGELOG): não existe head mergeado — é o M1 (`t_10a6a8cb`); após o push, rodar CI e nova rodada.
- **Re-execução do GATE 2 no #234 depois deste parecer na `main`:** o workflow dispara em `opened`/`synchronize`/`reopened`/`ready_for_review`/`labeled`/`unlabeled`/`edited`; após o merge do PR docs-only deste parecer, re-disparar o check no #234 (`gh run rerun` do run `51864201899` ou evento `edited`) para ler o parecer na `main`. No `schemas#24`, idem (run `51864206354`).
- **Mitigação plena do arquivo de workflow (`pull_request_target`) e remoção de `inPr`/`preferHead`:** fora deste diff (`t_9c23e7de`/`t_56f9aaeb`; `t_3625ab93`).
- **Revisão do #235** (irmão `ci/gate2-base-ref-t_3625ab93`): card próprio.

## Checklist de release

- [x] Diff = 1 commit em `infra/gate2-anti-forja-t_37f37a63`; sem `package.json`/lock (sem bump — `ci`).
- [x] `CHANGELOG.md` `[Unreleased]` › `Segurança` preenchido (sem bump de versão).
- [x] CI do head: 6 SUCCESS + `GATE 2` FAIL por design (fecha com este parecer na `main`).
- [x] Merge **squash** na `main` (GATE 2 do PO); rollback: `git revert <squash>` em PR de revert com `Refs #113` (o diff não toca runtime).
- [x] Condições de merge: (1) resolver M1 (`git merge origin/main` na branch, sem force-push) → novo head; (2) **nova rodada `@sec`** para o novo head; (3) depois deste parecer na `main`, re-disparar o `GATE 2` do head vigente; (4) não aplicar `gate2-exempt`.
- [x] Pós-merge: executar `t_3625ab93` (inPr/preferHead) e acompanhar `t_9c23e7de`/`t_56f9aaeb` (workflow) e `t_8fbe4e4c`.

## Referências

- Card `t_a779790e` · implementação `t_37f37a63` · Issue `estudemarxismo/site#113` · PR `estudemarxismo/cms#234` (head `9115fc5`)
- Parecer irmão: [`gate2-anti-forja-schemas-review.md`](./gate2-anti-forja-schemas-review.md) (PR `estudemarxismo/schemas#24`, head `6678ddf`)
- `docs/runbooks/gate2-review-check.md` · `.github/workflows/gate2-review.yml` · `scripts/check-gate2-review.mjs` · `CHANGELOG.md`
- Ruleset `protege-main` (`id 30055286`): `GATE 2 — parecer @sec` em `required_status_checks`; bypass `OrganizationAdmin` e a integração GitHub App do CMS
- Evidência de repro do revisor (scratch, fora do repo): `dryrun.py`, `dryrun-evidence.json`
