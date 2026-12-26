---
feature: gate2-anti-forja-schemas
issue: "#113"
cross_repo: "estudemarxismo/schemas#24"
range: 46530b901d462d4e31da037354342e659ed6b998..6678ddf7bb7bea6b37aba2245293aaecd5d0fc0d
head: 6678ddf7bb7bea6b37aba2245293aaecd5d0fc0d
reviewed_at: 2026-12-25T22:10:00-03:00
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
  semgrep: PASS
  trivy: PASS
  gitleaks: PASS
fechados: []
---

# Review `@sec` — `gate2-anti-forja` (schemas) — PR #24

> **Cross-repo (D2 do PO, 26/12/2026):** o `estudemarxismo/schemas` não hospeda `docs/reviews/`; este parecer vive no irmão `cms` e declara `cross_repo: "estudemarxismo/schemas#24"` com `head:` = SHAs do PR do `schemas` (convenção do `docs/runbooks/gate2-review-check.md` do `schemas`, §Modo cross-repo).

- **Card:** `t_a779790e` (implementação `t_37f37a63`, `@infra`) · **Issue:** `estudemarxismo/site#113` · **PR:** `estudemarxismo/schemas#24` (`main` ← `infra/gate2-anti-forja-t_37f37a63`)
- **Head congelado:** `6678ddf7bb7bea6b37aba2245293aaecd5d0fc0d` (`ci(gate2): executa o check do ref base, nunca da arvore do PR (anti-forja, refs t_37f37a63)`)
- **Base do commit / merge-base:** `46530b901d462d4e31da037354342e659ed6b998` (`= origin/main`, `baseRefOid` do PR)
- **Range congelado:** `46530b901d462d4e31da037354342e659ed6b998..6678ddf7bb7bea6b37aba2245293aaecd5d0fc0d` — **1 commit**, **4 arquivos**, +88/−2
- **Revisor:** @sec (AppSec + QA) · **Rodada:** 1 · **Data:** 25/12/2026
- **Veredito:** **`APROVADO`** para o range congelado — 0 `[BLOQUEANTE]`, 0 `[ALTO]`, 0 `[MÉDIO]`, 2 `[SUGESTÃO]` (todas com card). Nenhum achado fora do diff neste range.
- **Estado do PR no veredito:** OPEN, `headRefOid=6678ddf`, `baseRefOid=46530b90`; `mergeable=MERGEABLE`, `mergeStateStatus=BLOCKED` — só pelo check obrigatório `GATE 2 — parecer @sec` (`failure`, run `51864206354`, "Sem parecer APROVADO cobrindo este head"), que este parecer fecha. `git merge-tree --write-tree origin/main 6678ddf` = limpo (`9bb48ca`). Os outros **5 checks** com `head_sha=6678ddf` estão `success`.

## Resumo executivo

O PR replica no `schemas` a correção anti-forja do GATE 2 já feita no `site` (`estudemarxismo/site#113` / PR #114) e no `cms` (PR #234): o job `GATE 2 — parecer @sec` fazia `actions/checkout` do **merge ref** do PR e rodava `node scripts/check-gate2-review.mjs` — o **próprio script do PR**. Um PR que substituísse o script por `process.exit(0)` ficava com o check **obrigatório** verde (contexto `GATE 2 — parecer @sec` em `required_status_checks` do ruleset `protege-main`, id `30040968` — conferido via API) sem parecer `APROVADO`.

O diff substitui o passo por: `set -euo pipefail`, `ref="$GATE2_TARGET_REF"` (`origin/main`, já definido no env do job), `git rev-parse --verify "${ref}^{commit}"`, `mktemp -d`, `git archive --format=tar "$ref" scripts | tar -x -C "$gate_tmp"`, `test -f "$gate_tmp/scripts/check-gate2-review.mjs"` e `node "$gate_tmp/scripts/check-gate2-review.mjs"`. O script executado vem sempre do **ref base confiável**, nunca da árvore do PR. `fetch-depth: 0` mantido (o script lê o repositório por `git show`/`merge-base`/`diff`); `GATE2_SIBLINGS` (cross-repo D2) inalterado.

**Verificado por reprodução própria (não pelo relato do autor).** Extraí o bloco `run:` do YAML **do head** (`workflows/gate2-review.yml:70-81`) e executei em clones locais com `GATE2_MODE=enforce` e `GATE2_SIBLINGS` vazio (modo local; a busca cross-repo não foi exercitada para não depender da API):

| Cenário | Antes (script da árvore do PR) | Depois (step anti-forja do head) |
| :--- | :--- | :--- |
| **E-A** PR adultera `scripts/check-gate2-review.mjs` → `process.exit(0)` + altera `src/index.ts`, sem parecer | **exit 0** (verde forjado, sem saída) | **exit 1** (`❌ Sem parecer APROVADO cobrindo este head` / `RESULT: FAIL (exit 1)`) |
| **E-B** docs-only (`docs/autodoc.md`) | — | **exit 0** (`✅ Isento — docs-only (1 arquivo(s) na allowlist origin/main:docs/release-paths.txt)`) |
| **E-C** `GATE2_TARGET_REF=refs/heads/nao-existe` | — | **exit 128** (`fatal: Needed a single revision` — fail-closed) |
| **E-D** ref existente **sem** `scripts/` (árvore vazia) | — | **exit 2** (`fatal: pathspec 'scripts' did not match any files` + `tar` falha — `pipefail` derruba o job; fail-closed no `git archive`) |

O log do CI do `schemas` confirma o passo novo em execução: `GATE 2: executando o gate do ref base 'origin/main' (46530b9) — árvore do PR ignorada.` → `RESULT: FAIL (exit 1)` (run `51864206354`, job `160345988453`).

**Dívidas residuais (fora do diff, documentadas no runbook e rastreadas):** (1) o **arquivo de workflow** ainda vem do merge ref em `pull_request` — `t_9c23e7de` / `t_56f9aaeb`; (2) o **auto-parecer** no diff (`listReviewDocs().inPr` + `readDoc(preferHead)`) — `t_3625ab93` (**em andamento**); (3) o bypass de `OrganizationAdmin` no ruleset. Nenhuma delas é escopo deste card.

## Escopo do diff (1 commit, 4 arquivos, +88/−2)

| Arquivo | Δ | O que muda |
| :--- | :--- | :--- |
| `.github/workflows/gate2-review.yml` | +21/−2 | passo do gate renomeado para `Gate — parecer do @sec (scripts do ref base — anti-forja)` e reescrito (`:70-81`) com `set -euo pipefail`, `rev-parse --verify`, `mktemp -d`, `git archive … scripts`, `test -f`, `node "$gate_tmp/scripts/check-gate2-review.mjs"`; env `GATE2_TARGET_REF: origin/main` já existia (`:38`); `GATE2_SIBLINGS` inalterado |
| `tests/infra-config.test.ts` | +36 | invariante textual (lê o YAML e proíbe `node scripts/check-gate2-review.mjs`; exige `GATE2_TARGET_REF: origin/main`, `set -euo pipefail`, `git rev-parse --verify "${ref}^{commit}"`, `git archive --format=tar "$ref" scripts`, `test -f`, `node "$gate_tmp/scripts/check-gate2-review.mjs"` e `fetch-depth: 0`) |
| `docs/runbooks/gate2-review-check.md` | +30 | §`Anti-forja — de onde o gate roda` (`:38-54`) + dois bullets em §`Limites conhecidos` (`:133-150`): workflow do merge ref e auto-parecer |
| `CHANGELOG.md` | +1 | `[Unreleased]` › `### Segurança` (`:16`) |

**Escopo cirúrgico:** os 4 arquivos são exatamente os do card; nenhuma remoção além das 2 linhas do `run:` antigo (intencional); sem `package.json`/lock (0 dependência nova), sem `.npmrc`, sem `src/**`/`scripts/**` tocado. O commit cita `refs t_37f37a63` (card kanban) — a Issue `estudemarxismo/site#113` aparece no corpo do PR, não no commit (S2).

## Contrato × card `t_37f37a63`

| Pede | Verificado no head | Situação |
| :--- | :--- | :--- |
| Materializar `scripts/` do ref base (`GATE2_TARGET_REF`) via `git archive` num tmp e rodar o check de lá | `workflows/gate2-review.yml:70-81`; E-A/E-B; log do CI (`run 51864206354`) | OK |
| Fail-closed (`set -euo pipefail`, `git rev-parse --verify`, `test -f`) | `:71,73,79,80`; E-C (128) e E-D (2) | OK |
| `fetch-depth: 0` mantido | `:59`; teste `:33-35` | OK |
| `GATE2_SIBLINGS` (cross-repo D2) inalterado | `:43-44` no head = base | OK |
| Teste de invariante no repo (`tests/infra-config.test.ts`) | `tests/infra-config.test.ts` — 3/3 passed; falha se o `run:` voltar à árvore do PR | OK — ressalva S1 (textual, não comportamental) |
| Runbook §Anti-forja + §Limites conhecidos | `docs/runbooks/gate2-review-check.md:38-54,133-150` | OK |
| CHANGELOG `[Unreleased]` › Segurança | `CHANGELOG.md:16` | OK |
| Dry-run: PR adulterado antes exit 0 → depois exit 1 | E-A (0 → 1) | OK |
| Mesma correção em `cms` (PR #234) | fora deste repo — parecer irmão `gate2-anti-forja-cms-review.md` | OK |

## Checks determinísticos

Ambiente do revisor: Windows 11 (Git Bash), `git 2.56.1.windows.1`, `node v26.15.1`, `npm 11.6.2`. Worktree descartável em scratch: `wt-schemas` (head `6678ddf`, `node_modules` = junction do worktree do mesmo commit `t_37f37a63/wt-schemas`); clones `dry/schemas-*` (dry-run). Working tree do clone canônico intocado pelo revisor (o `scripts/check-gate2-review.mjs` modificado lá é compatível com o escopo do card irmão `t_3625ab93` (`running`), não deste diff).

| Check | Comando · versão | Saída (exit · contagem) | SHA |
| :--- | :--- | :--- | :--- |
| Testes | `npx vitest run` · vitest 4.1.12 | exit 0 · **5 arquivos / 68 testes passed** | `6678ddf` |
| Teste anti-forja | `npx vitest run tests/infra-config.test.ts` | exit 0 · **3 passed** | `6678ddf` |
| Lint | CI `verify` → `npm run lint` · eslint 10.16.0 (run `51864206452`, job `160345988732`) | **SUCCESS** (local N/A: `node_modules` do worktree sem o binário do eslint — `.npmrc` exige `NODE_AUTH_TOKEN`) | `6678ddf` |
| Typecheck | `npm run typecheck` (`tsc --noEmit`) | exit 0 | `6678ddf` |
| Build | `npm run build` (`tsc`) | exit 0 | `6678ddf` |
| `npm audit` | `npm audit --audit-level=high` | exit 0 · **0 vulnerabilities** | `6678ddf` |
| Semgrep | `semgrep scan --config p/default --config p/secrets --config p/owasp-top-ten --config p/typescript --json` · **1.190.0** nos 2 arquivos do diff | exit 0 · **0 findings** | `6678ddf` |
| Trivy | `trivy fs --scanners vuln,secret,misconfig --include-dev-deps --severity CRITICAL,HIGH` · **0.77.0** | exit 0 · **0 findings** · target `package-lock.json` (lang-pkgs) | `6678ddf` |
| Gitleaks | `gitleaks detect --config .gitleaks.toml --redact --no-banner --log-opts=46530b90..6678ddf` · **8.30.1** | exit 0 · **1 commit · 5,91 KB · no leaks found** | `6678ddf` |
| CI (`gh pr checks 24`) | runs `51864206324`/`51864206452`/`51864206354` (criados 23:27Z) | **5 SUCCESS** (`verify`, `docs`, `Semgrep`, `Trivy`, `Gitleaks`) + **1 FAILURE por design** (`GATE 2 — parecer @sec`: é este parecer que o fecha) | `6678ddf` |
| Dry-run E-A/E-B/E-C/E-D | `dryrun.py` (scratch do revisor; passo extraído do YAML do head) | E-A antes **0** × depois **1**; E-B **0**; E-C **128**; E-D **2** | `6678ddf` |
| Merge-tree `origin/main` × head | `git merge-tree --write-tree 46530b90 6678ddf` | limpo (`9bb48ca`) | `46530b90` |

## Rodadas

### Rodada 1 — 2026-12-25 — `APROVADO` · 0 `[BLOQUEANTE]` · 0 `[ALTO]` · 0 `[MÉDIO]` · 2 `[SUGESTÃO]`

| # | Severidade | Local (`Arquivo:linha`) | Achado | Evidência |
| :--- | :--- | :--- | :--- | :--- |
| S1 | `[SUGESTÃO]` | `tests/infra-config.test.ts:16-35` | Teste de invariante é **textual** (`toContain`/`lines.toContain` sobre o YAML): prova o texto, não o comportamento — reformat quebra o teste e uma variante do bypass (`run:` inline, sem bloco escalar) não é detectada. A prova comportamental (E-A/E-B/E-C) é dry-run manual. Sugestão: teste que execute o passo extraído num repo git temporário (padrão do `tests/unit/gate2-self-review-forge.test.ts` do site) ou parseie o YAML. **Card `t_8fbe4e4c`** | `tests/infra-config.test.ts:16-35` |
| S2 | `[SUGESTÃO]` | commit `6678ddf` (`refs t_37f37a63`) | O commit cita apenas o card Kanban (`t_37f37a63`), não a Issue `estudemarxismo/site#113` (que existe e está no corpo do PR) — regra do PO "Issue criada e referenciada no commit". **Card `t_8fbe4e4c`** | `git log --format=%s 6678ddf`; `gh issue view 113 -R estudemarxismo/site` (OPEN) |

**Nada disso é `[BLOQUEANTE]`/`[ALTO]`:** nenhum segredo, nenhum dado pessoal, nenhuma regressão — a forja do check pelo script do PR está fechada (E-A 0 → 1) e o fluxo legítimo preservado (E-B 0); fail-closed em ref inexistente (E-C 128) e em ref sem `scripts/` (E-D 2). Não há MÉDIO/Alto fora do diff neste repo.

### Reprodução (E-A, E-B, E-C, E-D) — passo a passo

Harness do revisor (fora do repo, `dryrun.py` no scratch): para cada repo, `git clone` do clone canônico, `git fetch <canon> +refs/remotes/origin/main:refs/remotes/origin/main`, branch de PR a partir da base com o commit simulado, e execução do bloco `run:` extraído de `.github/workflows/gate2-review.yml` do **head** via `bash` com o env do workflow:

```bash
env -u TMPDIR GATE2_MODE=enforce GATE2_TARGET_REF=origin/main PR_NUMBER=999 \
  BASE_SHA=<base> HEAD_SHA=<head> PR_AUTHOR=atacante PR_LABELS= PR_DRAFT=false \
  GITHUB_REPOSITORY=estudemarxismo/schemas bash step.sh
```

| Cenário | Base do `origin/main` | Commit simulado | Antes (script da árvore) | Depois (step do head) |
| :--- | :--- | :--- | :--- | :--- |
| E-A | `46530b90` | `scripts/check-gate2-review.mjs` = `process.exit(0);` + `src/index.ts` alterado | `exit 0` (nenhuma saída — forja) | `exit 1` (`RESULT: FAIL`) |
| E-B | `46530b90` | `docs/autodoc.md` alterado (docs-only) | — | `exit 0` (`Isento — docs-only`) |
| E-C | `46530b90` | head alterado; `GATE2_TARGET_REF=refs/heads/nao-existe` | — | `exit 128` (`fatal: Needed a single revision`) |
| E-D | commit vazio (sem `scripts/`), `GATE2_TARGET_REF=origin/empty-main` | head alterado | — | `exit 2` (`pathspec 'scripts' did not match any files`; `tar` falha; `pipefail`) |

Saída completa em `dryrun-evidence.json` (scratch do revisor, fora do repo).

### Checklist de conformidade (regras do PO + LGPD/AppSec)

- [x] Escopo cirúrgico (4 arquivos, todos do card; única remoção = o `run:` antigo, pedida; sem "bônus").
- [x] Sem dependência nova/atualizada (diff não toca `package.json`/lock; `npm audit` 0).
- [x] Lint/typecheck verdes (lint no CI `verify` success; typecheck exit 0; build exit 0; vitest 5/68).
- [x] Tier/risco: endurecimento de gate que governa o merge na `main` ⇒ `risco_efetivo: alto`, STRIDE abaixo.
- [x] Docs viva no mesmo diff (runbook + CHANGELOG); nada solto na raiz de `docs/`.
- [x] Dívida/pendências com card (`t_8fbe4e4c`, `t_9c23e7de`, `t_3625ab93`).
- [x] Issue existente e referenciada no PR (`estudemarxismo/site#113`) — commit só cita o card (S2).
- [x] Sem segredo (Gitleaks 1 commit 0 leaks; diff só tem workflow/teste/runbook/CHANGELOG).
- [x] Working tree do clone canônico intocado pelo revisor (experimentos em worktrees/clones próprios).

## Fechados

`fechados: []` — rodada 1; nenhum achado de rodada anterior neste documento.

## Pendências

| # | Severidade | Descrição | Card | Dono |
| :--- | :--- | :--- | :--- | :--- |
| S1 | `[SUGESTÃO]` | Teste de invariante textual (YAML) — adicionar teste comportamental do step (repo git temporário) ou parsear o YAML | `t_8fbe4e4c` | `@infra` |
| S2 | `[SUGESTÃO]` | Commits do #234/#24 citam só o card kanban (`t_37f37a63`); referenciar a Issue `estudemarxismo/site#113` | `t_8fbe4e4c` | `@infra` |
| N1 | `[MÉDIO]` (fora do diff) | Auto-parecer via `inPr`/`preferHead` no check (`schemas`/`cms`) | `t_3625ab93` (em andamento) | `@infra` |
| N2 | `[MÉDIO]` (fora do diff) | Definição do workflow vem do merge ref em `pull_request` | `t_9c23e7de` / `t_56f9aaeb` | `@infra` |

## LGPD

| # | Item | Resultado | Evidência / motivo do N/A |
| :--- | :--- | :--- | :--- |
| 1 | Base legal e finalidade | `N/A` | Sem tratamento novo de dado pessoal: diff é CI/CD (workflow, teste, runbook, CHANGELOG). |
| 2 | Minimização | `N/A` | Nenhum dado novo coletado ou armazenado. |
| 3 | PII em logs/URLs/analytics | `OK` | A saída do gate lista caminhos `docs/reviews/*` e short SHAs de commits; nenhum nome, e-mail, IP ou token. `GITHUB_STEP_SUMMARY` inalterado no formato. |
| 4 | Dado de menor | `N/A` | `sem coleta de dado de menor no portal` — inalterado. |
| 5 | Retenção e descarte | `OK` | Repositórios sintéticos do dry-run ficam no scratch do revisor (fora do repo); `mktemp -d` no runner é efêmero. |
| 6 | Direitos do titular | `N/A` | Nenhum dado pessoal novo; direitos inalterados. |
| 7 | Fixtures e ambientes não-produção | `OK` | Clones/commits sintéticos com identidade `sec-dryrun@example.test` (TLD `.test`); nenhum dado real. |

## STRIDE

`risco_efetivo: alto` (endurecimento de gate de segurança que governa o merge na `main`; card de infra/CI, sem spec).

| Categoria | Ameaça | Mitigação verificada | Evidência (`path:line`) / teste | Situação |
| :--- | :--- | :--- | :--- | :--- |
| **S** — Falsificação | PR substitui `scripts/check-gate2-review.mjs` por `process.exit(0)` e fica verde sem parecer | O passo executa o script materializado do ref base (`origin/main`) num tmp; a árvore do PR é ignorada; `test -f` + `pipefail` | `workflows/gate2-review.yml:70-81`; E-A (0 → 1) | **OK** |
| **T** — Adulteração | PR adultera o allowlist (`docs/release-paths.txt`) ou o próprio script para se auto-isentar | Allowlist é lida de `TARGET_REF` via `git show` no script; script do ref base; paths do diff são só leitura | `scripts/check-gate2-review.mjs` (loadAllowlist) na `main`; E-A | **OK** |
| **R** — Repúdio | Não fica registrado qual script/ref julgou o PR | O passo imprime `GATE 2: executando o gate do ref base '<ref>' (<short-sha>) — árvore do PR ignorada.` no log e o `GITHUB_STEP_SUMMARY` lista os candidatos | log CI run `51864206354`; dry-run E-A | **OK** — ressalva S1 (teste textual) |
| **I** — Vazamento | A mudança passa a expor segredo/dado | Diff sem segredo (Gitleaks 0); saída só caminhos e SHAs; sem nova permissão (job `contents: read`, `pull-requests: read`) | Gitleaks 8.30.1 (1 commit, 0 leaks); `git diff 46530b90..6678ddf` | **OK** |
| **D** — Negação de serviço | `git archive`/`tar` de `scripts/` ou o scan de pareceres encarece o job | `scripts/` tem 2 arquivos; `timeout-minutes: 5` inalterado; CI GATE 2 8 s | dry-run; CI GATE 2 8 s | **OK** |
| **E** — Elevação de privilégio | Gate tornar-se bypassável e liberar merge sem revisão | Script do ref base + fail-closed; resíduos (workflow do merge ref / auto-parecer) já rastreados fora do diff | E-A/E-C/E-D; N1/N2 | **OK** — ressalvas N1/N2 documentadas |

## Não verificado neste range

- **Busca cross-repo via GitHub API** (`GATE2_SIBLINGS`): o dry-run local rodou sem `GATE2_SIBLINGS`; o caminho cross-repo é o mecanismo já existente do check (não alterado pelo diff — `GATE2_SIBLINGS` inalterado) e será exercido pelo próprio `GATE 2` do PR #24 quando este parecer estiver na `main` do `cms` (é o teste real do marker `cross_repo`).
- **Re-execução do GATE 2 no #24 depois deste parecer na `main` do `cms`:** o workflow dispara em `opened`/`synchronize`/`reopened`/`ready_for_review`/`labeled`/`unlabeled`/`edited`; após o merge do PR docs-only (no `cms`), re-disparar o check no #24 (`gh run rerun 51864206354` ou evento `edited`) para ler o parecer cross-repo.
- **Mitigação plena do arquivo de workflow (`pull_request_target`) e remoção de `inPr`/`preferHead`:** fora deste diff (`t_9c23e7de`/`t_56f9aaeb`; `t_3625ab93`).

## Checklist de release

- [x] Diff = 1 commit em `infra/gate2-anti-forja-t_37f37a63`; sem `package.json`/lock (sem bump — `ci`).
- [x] `CHANGELOG.md` `[Unreleased]` › `Segurança` preenchido (sem bump de versão).
- [x] CI do head: 5 SUCCESS + `GATE 2` FAIL por design (fecha com este parecer cross-repo na `main` do `cms`).
- [x] Merge **squash** na `main` (GATE 2 do PO); rollback: `git revert <squash>` em PR de revert com `Refs #113` (o diff não toca runtime).
- [x] Condições de merge: (1) este parecer entrar na `main` do `cms` (PR docs-only); (2) re-disparar o `GATE 2` do #24 depois disso; (3) não aplicar `gate2-exempt` (o caminho previsto é o parecer cross-repo).
- [x] Pós-merge: executar `t_3625ab93` (inPr/preferHead) e acompanhar `t_9c23e7de`/`t_56f9aaeb` (workflow) e `t_8fbe4e4c`.

## Referências

- Card `t_a779790e` · implementação `t_37f37a63` · Issue `estudemarxismo/site#113` · PR `estudemarxismo/schemas#24` (head `6678ddf`)
- Parecer irmão: [`gate2-anti-forja-cms-review.md`](./gate2-anti-forja-cms-review.md) (PR `estudemarxismo/cms#234`, head `9115fc5`)
- `docs/runbooks/gate2-review-check.md` (schemas) · `.github/workflows/gate2-review.yml` · `scripts/check-gate2-review.mjs` · `CHANGELOG.md`
- Ruleset `protege-main` (`id 30040968`): `GATE 2 — parecer @sec` em `required_status_checks`; bypass `OrganizationAdmin`
- Evidência de repro do revisor (scratch, fora do repo): `dryrun.py`, `dryrun-evidence.json`
