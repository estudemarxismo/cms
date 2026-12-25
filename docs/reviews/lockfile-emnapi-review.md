---
feature: lockfile-emnapi
issue: "#198"
pr: "#213"
range: aa54cbf2cea258ed5270d980c81bd4109f9763ab..5fc61a690eed8d4b8f42a3c55a7f22778121e8c6
head: 5fc61a690eed8d4b8f42a3c55a7f22778121e8c6
reviewed_at: 2026-12-25T08:55:00-03:00
verdict: APROVADO
rounds: 1
findings:
  bloqueante: 0
  alto: 0
  medio: 0
  sugestao: 0
checks:
  tests: PASS
  lint: PASS
  semgrep: PASS
  trivy: PASS
  gitleaks: PASS
fechados:
  - achado: "A11 [SUGESTÃO] (parecer redesign-shell-dashboard-review.md, PR #206) — churn de lockfile: @emnapi/core e @emnapi/runtime removidos do lock do @tailwindcss/oxide-wasm32-wasi"
    commit: 5fc61a690eed8d4b8f42a3c55a7f22778121e8c6
    teste: "package-lock.json igual ao de 0e3f8cc exceto as 4 linhas de version (git diff 0e3f8cc 5fc61a6) + 2 entradas deep-equal a 0e3f8cc + npm ci exit 0 (local Windows/Node 26 e CI ubuntu/Node 24) + 109 arquivos / 923 testes"
---

# Review — lockfile-emnapi (A11: restaura `@emnapi/{core,runtime}` no lock do `@tailwindcss/oxide-wasm32-wasi`)

- **Spec:** `N/A` — correção de churn de lockfile introduzido pelo PR #206; é o achado **A11** do parecer `docs/reviews/redesign-shell-dashboard-review.md` (AGENTS.md §3: alteração trivial dispensa spec).
- **Issue:** `#198` (issue do redesign-shell-dashboard, fechada em 25/12/2026 07:18Z pelo merge do #206) · **PR:** `#213` (`main` ← `fix/issue-198-lockfile-emnapi`, head `5fc61a6`) · **Card:** `t_6cdb71fd`
- **Range congelado:** `aa54cbf2cea258ed5270d980c81bd4109f9763ab..5fc61a690eed8d4b8f42a3c55a7f22778121e8c6` (**1 commit**, **1 arquivo**: `package-lock.json`, +23/−0; `merge-base(origin/main, 5fc61a6) = aa54cbf = origin/main`; `parent(5fc61a6) = aa54cbf`).
- **Revisor:** @sec · **Rodada:** 1 · **Data:** 25/12/2026
- **Veredito:** **APROVADO** para o range `aa54cbf..5fc61a6`. Abertos: **0 `[BLOQUEANTE]`**, **0 `[ALTO]`**, **0 `[MÉDIO]`**, **0 `[SUGESTÃO]`**. Fecha o achado **A11** (`[SUGESTÃO]`, P7) do parecer `docs/reviews/redesign-shell-dashboard-review.md`.
- **Estado do PR no veredito:** head `5fc61a690eed8d4b8f42a3c55a7f22778121e8c6`, OPEN, `MERGEABLE`/`BLOCKED` (só pelo check obrigatório `GATE 2 — parecer @sec`), labels `[]`; CI: **6 checks técnicos `success`** no mesmo `head_sha` + `GATE 2 — parecer @sec` `failure` **por design** (o parecer ainda não está na `main`; este arquivo o entrega por PR docs-only). O PR **não** foi mergeado por este parecer.

## Resumo executivo

- **O que o PR entrega:** restaura no `package-lock.json` as duas entradas aninhadas que o #206 removeu — `node_modules/@tailwindcss/oxide-wasm32-wasi/node_modules/@emnapi/core` (1.11.3) e `…/@emnapi/runtime` (1.11.3) —, que o pacote pai `@tailwindcss/oxide-wasm32-wasi@4.3.5` continua declarando em `dependencies` (`@emnapi/core ^1.11.3`, `@emnapi/runtime ^1.11.3`). Efeito líquido: o lock do head volta a ser **idêntico ao de `0e3f8cc`** (base do D8) **exceto as 4 linhas de `version`** (0.14.0 → 0.15.0; raiz, `""`, `apps/api`, `apps/web`). Contra a `origin/main` (`aa54cbf`, lock pós-#206) o diff é **+23/−0 linhas**: as duas entradas, mais nada.
- **Verificação independente (reproduzida por mim):** worktree do implementador (`t_6cdb71fd/repo`, `5fc61a6`, `git status --short` = 0 linhas) com `npm ci` meu → **exit 0**; suíte **109 arquivos / 923 testes** exit 0; lint **0 erros / 46 warnings** (baseline); typecheck api+web exit 0; `lint:md` **90 arquivos / 0 issues**; `npm audit --audit-level=high` exit 0 (**2 moderate**, `typedoc`→`minimatch`, pré-existentes, nenhuma dependência nova); **gitleaks 8.30.1 no range** (1 commit, ~608 bytes) sem leaks; **trivy 0.77.0** (DB `2026-12-24T13:16:52Z`) `fs` no head → **0 CRITICAL/HIGH** · Results 2 (`package-lock.json` lang-pkgs npm: vuln 0 · secret 0 · misconfig 0; `Dockerfile` misconfig 0); **semgrep 1.190.0** incremental (baseline `aa54cbf`) → 1 path (`package-lock.json`) · **0 resultados** (o diff só tem lockfile, nenhuma linguagem suportada); **CI 6/6 técnicos `success`** com `head_sha=5fc61a6` + `GATE 2 — parecer @sec` `failure` por design.
- **Estrutura do lock (JSON, comparado com `0e3f8cc`):** `lockfileVersion: 3` · `version: 0.15.0` · **471** packages (469 na `main`, +2) · as duas entradas restauradas são **deep-equal** (e na mesma ordem de chaves) às de `0e3f8cc` · os únicos packages que diferem de `0e3f8cc` são `""`, `apps/api` e `apps/web` (só o campo `version`). **Closure conferido:** o pai declara também `@emnapi/wasi-threads ^1.2.3`, `@napi-rs/wasm-runtime ^1.2.2`, `@tybys/wasm-util ^0.10.3` e `tslib ^2.8.1`; os aninhados de `oxide-wasm32-wasi` (`@emnapi/core` → `@emnapi/wasi-threads 1.2.3` + `tslib ^2.4.0`; `@emnapi/runtime` → `tslib ^2.4.0`; `@emnapi/wasi-threads`; `tslib`) estão todos presentes nos mesmos paths de `0e3f8cc`.
- **Decisão do card (guard de CI) verificada por probe própria:** com `npx --yes npm@11.21.3 install --package-lock-only --ignore-scripts` (mesma versão de npm do CI: Node 24 → npm 11.21.3) — (a) sobre o lock do **head**, 0 chaves adicionadas/removidas e **34 entradas** com a flag `peer` alterada (27 `true→false`, 7 `false→true`; `git diff` 10+/30−); (b) sobre o lock da **`main`** (sem as duas entradas), **0 chaves adicionadas** — a regeneração **não reintroduz** `@emnapi/core`/`@emnapi/runtime` e ainda churned 10+/28− linhas. Ou seja: a recomendação do handoff (**não** adicionar o guard `npm install --package-lock-only` + `git diff --exit-code`) se sustenta; o lock deste repo é mantido à mão (prática do D8).
- **Escopo cirúrgico:** 1 arquivo, 1 commit, 23 linhas adicionadas — todas dentro de `package-lock.json`, exatamente as duas entradas que o #206 removeu; nenhum `package.json`/`.npmrc`/código/teste tocado; nenhuma dependência nova ou versão alterada (as entradas são `optional`, `dev`, `inBundle`, sem `resolved`/`integrity` — iguais a `0e3f8cc`); nada removido silenciosamente.
- **Rastreabilidade:** commit `5fc61a6` com `(refs #198, #206)`; branch `fix/issue-198-lockfile-emnapi` (padrão AGENTS.md §3); PR #213 com template preenchido (risco 5×false, tabela de checks, verificação do artefato, plano de rollback); card `t_6cdb71fd`. Observações de processo em §Pendências (sem achado).

## Decisão e critério

`APROVADO` exige zero `[BLOQUEANTE]`, zero `[ALTO]` e **checks sem `FAIL`** (`docs/reviews/README.md`) — atendido no head `5fc61a6`: `bloqueante: 0`, `alto: 0`, `tests/lint/semgrep/trivy/gitleaks = PASS` (comandos colados em §Checks determinísticos), LGPD preenchida (com `N/A` explícito) e STRIDE `N/A — risco baixo`.

**Rubrica de severidade usada neste parecer:** `[ALTO]` = quebra de gate determinístico obrigatório no head, quebra de critério de aceite do card ou condição de segurança (alcance remoto, exposição de dado pessoal, quebra de fronteira de confiança); `[MÉDIO]` = exige precondição e não expõe dado pessoal; `[SUGESTÃO]` = sem impacto demonstrado de segurança/gate. Nenhum achado nesta rodada.

## Checks determinísticos

Ambiente: Windows 11 · Node **v26.15.1** · npm **11.6.2** (binário do host; o CI usa Node 24 do `.node-version` → npm 11.21.3) · vitest **4.1.12** · eslint **9.39.5** · tsc **5.9.3** · Playwright **1.66.0** · semgrep **1.190.0** · gitleaks **8.30.1** · trivy **0.77.0** (DB `2026-12-24T13:16:52Z`; Docker daemon desligado no host — binário local). Scans e suíte rodados por mim no worktree do implementador `t_6cdb71fd/repo` (checado em `5fc61a6`, `git status --short` = 0 linhas, `HEAD` = `5fc61a690eed…`), após `NODE_AUTH_TOKEN=*** npm ci` (exit 0). Worktree do parecer (`rev-213`), criado de `origin/main` (`aa54cbf`), só para os arquivos de `docs/reviews/`. Probes de regeneração em cópias scratch (`lockprobe-213`, `lockprobe-213-main`) fora do repo.

| Check | Comando · versão | Saída (exit · contagem) | SHA |
| :--- | :--- | :--- | :--- |
| Escopo do diff | `git diff --name-status origin/main 5fc61a6` · `git diff --stat origin/main 5fc61a6` | exit 0 · **1 arquivo**: `M package-lock.json` · +23/−0 | `5fc61a6` |
| Diff vs base do D8 | `git diff 0e3f8cc 5fc61a6 -- package-lock.json` | exit 0 · **só as 4 linhas de `version`** (0.14.0→0.15.0: raiz, `""`, `apps/api`, `apps/web`); 0 outra alteração | `5fc61a6` |
| Estrutura do lock | `node -e` (JSON.parse + comparação profunda com `0e3f8cc:package-lock.json`) | exit 0 · `lockfileVersion` 3 · `version` 0.15.0 · **471 packages** (469 na main, 471 em `0e3f8cc`) · 2 entradas **deep-equal** a `0e3f8cc` · packages diferindo de `0e3f8cc`: só `""`, `apps/api`, `apps/web` | `5fc61a6` |
| `npm ci` (local) | `NODE_AUTH_TOKEN=*** npm ci` · Node v26.15.1 / npm 11.6.2 (Windows 11) | exit 0 — instalação completa a partir do lock | `5fc61a6` |
| `npm ci --dry-run` | `NODE_AUTH_TOKEN=*** npm ci --dry-run --ignore-scripts` | exit 0 · "added 377 packages" (lock coerente com `package.json`). Sem `--ignore-scripts` o dry-run falha no `prepare`/husky (`node_modules/.bin/husky` não existe antes do install) — artefato do dry-run, não do lock | `5fc61a6` |
| Testes (unit) | `VITEST_MAX_WORKERS=4 npm test` · vitest 4.1.12 | exit 0 · **109 arquivos / 923 testes** (47,92 s) | `5fc61a6` |
| Lint | `npm run lint` · eslint 9.39.5 | exit 0 · **0 erros · 46 warnings** (baseline) | `5fc61a6` |
| Typecheck | `npm run typecheck` · tsc 5.9.3 | exit 0 (api + web) | `5fc61a6` |
| Markdown | `npm run lint:md` · markdownlint-cli2 0.24.2 | exit 0 · **90 arquivos · 0 issues** | `5fc61a6` |
| `npm audit` | `npm audit --audit-level=high` | exit 0 · **2 moderate** (`typedoc`→`minimatch`, pré-existentes; nenhuma dependência nova) | `5fc61a6` |
| Semgrep | `semgrep scan --json --metrics=off --config p/default --config p/secrets --config p/owasp-top-ten --config p/typescript --baseline-commit aa54cbf .` · 1.190.0 | exit 0 · paths escaneados: **1** (`package-lock.json`) · **0 resultados** (diff só de lockfile; nenhuma linguagem suportada) | `5fc61a6` |
| Trivy | `trivy fs --scanners vuln,secret,misconfig --severity CRITICAL,HIGH --exit-code 1` · 0.77.0 (DB 2026-12-24 13:16:52 UTC) | exit 0 · **0 CRITICAL/HIGH** · Results 2: `package-lock.json` (lang-pkgs npm: vuln 0 · secret 0 · misconfig 0) + `Dockerfile` (misconfig 0) | `5fc61a6` |
| Gitleaks (range) | `gitleaks detect --config .gitleaks.toml --log-opts=aa54cbf..5fc61a6 --redact --no-banner --exit-code 1` · 8.30.1 | exit 0 · **1 commit** · ~608 bytes · **no leaks found** | `5fc61a6` |
| Probe — regeneração a partir do head | `npx --yes npm@11.21.3 install --package-lock-only --ignore-scripts --no-audit --no-fund` em cópia scratch do lock do head | exit 0 · 0 chaves adicionadas/removidas · **34 entradas** com flag `peer` alterada (27 `true→false`, 7 `false→true`) · `git diff` 10+/30− | `5fc61a6` |
| Probe — regeneração a partir da main | mesma versão npm, cópia scratch do lock de `origin/main` (sem as 2 entradas) | exit 0 · **0 chaves adicionadas** (não reintroduz `@emnapi/core`/`@emnapi/runtime`) · 10+/28− de churn de `peer` | `aa54cbf` |
| CI no head | `gh api repos/estudemarxismo/cms/commits/5fc61a6…/check-runs`; `gh pr checks 213` | **6 success** com `head_sha=5fc61a6`: `Supply-chain, Lint, Typecheck, Unit & Build` · `E2E editorial (Playwright + axe-core)` · `Autodoc (TypeDoc + baseline)` · `Semgrep (SAST — fail-on ERROR)` · `Gitleaks (secret scan)` · `Trivy (fs — vuln,secret,misconfig · fail CRITICAL/HIGH)`; **`GATE 2 — parecer @sec` failure** ("Sem parecer APROVADO cobrindo este head" — esperado até este parecer entrar na `main`) | `5fc61a6` |
| Estado do PR | `gh pr view 213 --json headRefOid,mergeable,mergeStateStatus,labels` | head `5fc61a690eed…`, OPEN, `MERGEABLE`/`BLOCKED` (só GATE 2), labels `[]` | `5fc61a6` |

## Rodadas

### Rodada 1 — 2026-12-25 — `APROVADO` · 0 `[BLOQUEANTE]` · 0 `[ALTO]` · 0 `[MÉDIO]` · 0 `[SUGESTÃO]`

**Nenhum achado nesta rodada.** Conformidade com o aceite do card `t_6cdb71fd`:

| Critério de aceite (card) | Resultado | Evidência |
| :--- | :-: | :--- |
| Diff de lockfile da #198 (ou de card próprio) só com as linhas de version | ✅ | contra a base do D8: `git diff 0e3f8cc 5fc61a6 -- package-lock.json` = 4 linhas de `version`; contra `origin/main` (que tem o churn do #206): +23/−0 = as 2 entradas restauradas |
| `npm ci` verde no CI nas duas plataformas | ✅ | CI no head `5fc61a6`: jobs `Supply-chain, Lint, Typecheck, Unit & Build`, `E2E editorial` e `Autodoc` (os 3 rodam `npm ci`) = success; local (Windows 11, Node v26.15.1) `npm ci` exit 0 |
| Avaliar o guard de CI proposto (`npm install --package-lock-only` + `git diff --exit-code`) | ✅ rejeitado com evidência | probe npm@11.21.3: a partir da main **não reintroduz** as entradas e altera 34 flags `peer` (10+/30−); o guard ficaria vermelho imediatamente — recomendação do handoff confirmada |

**Antes → depois (A11, lockfile):**

| Item | `origin/main` (`aa54cbf`) | head `5fc61a6` |
| :--- | :--- | :--- |
| `node_modules/@tailwindcss/oxide-wasm32-wasi/node_modules/@emnapi/core` | ausente | 1.11.3 (deep-equal a `0e3f8cc`) |
| `node_modules/@tailwindcss/oxide-wasm32-wasi/node_modules/@emnapi/runtime` | ausente | 1.11.3 (deep-equal a `0e3f8cc`) |
| `git diff 0e3f8cc -- package-lock.json` | 4 inserções (+ version) / 27 remoções | **só as 4 linhas de `version`** |
| packages no lock | 469 | 471 |

## Fechados

| Achado | Commit | Teste / evidência |
| :--- | :--- | :--- |
| A11 `[SUGESTÃO]` — churn de lockfile: `@emnapi/{core,runtime}` removidos do lock do `@tailwindcss/oxide-wasm32-wasi` (parecer `redesign-shell-dashboard-review.md`, PR #206) | `5fc61a690eed8d4b8f42a3c55a7f22778121e8c6` | `package-lock.json` igual ao de `0e3f8cc` exceto as 4 linhas de `version`; 2 entradas deep-equal a `0e3f8cc`; `npm ci` exit 0 (local + CI); 109 arquivos / 923 testes |

## Pendências

**Nenhuma pendência de achado aberta** (0 `[MÉDIO]`, 0 `[SUGESTÃO]`).

Notas de processo (não são achados; sem efeito no veredito):

1. **Rótulo `gate2-exempt` — re-medido.** O handoff do `@infra` afirma que o rótulo não existe em `estudemarxismo/cms`. Medido nesta rodada (`gh api repos/estudemarxismo/cms/labels/gate2-exempt`, 25/12 ~11:41Z): o rótulo **existe** (`GATE 2 — parecer do @sec dispensado (excecao procedural registrada no card)`, cor `FBCA04`, igual a `site`/`schemas`) — mas **não está aplicado** em #213 (labels `[]`) nem em #209 (labels `[]`). O que falta é a **aplicação** (decisão do PO/Maestro), não a criação. O desbloqueio segue pelo **parecer** (não pela isenção): este arquivo, ao entrar na `main` por PR docs-only, faz o check `GATE 2 — parecer @sec` do #213 passar no mesmo head `5fc61a6` (frontmatter com `pr: "#213"` e `head: 5fc61a6…`).
2. **Re-disparo do GATE 2 no #213:** depois do merge do PR docs-only deste parecer, reexecutar o check no mesmo SHA (ex.: `gh run rerun 51778259435`, ou evento `edited`/`labeled` no PR) — o script lê o parecer da `origin/main`.
3. **`Accuracy Score: 0–100` ausente no handoff.** O comentário do card e o corpo do PR #213 trazem roteiro de verificação (comandos → resultado esperado), tabela de checks e plano de rollback, mas não a linha `Accuracy Score` prevista no runbook `docs/runbooks/gate-merge.md` (§1 e §4.2, regra do PO). Como a substância está presente e foi reproduzida por mim, fica como observação ao `@infra` (padronizar o bloco nos próximos handoffs), não como achado.
4. **Sem issue própria / sem `Closes #N`:** a issue do feature (`#198`) foi fechada em 25/12 07:18Z pelo merge do #206; o commit referencia `(refs #198, #206)` e o card é `t_6cdb71fd`. O PR é `chore`/`fix` de follow-up de review — AGENTS.md §3 dispensa spec; a rastreabilidade fica pela issue histórica + card + PR.
5. **Regeneração do lock não é a prática do repo (D8):** confirmado por probe que o npm do CI não reproduz este lock por regeneração (não reintroduz as entradas e churned flags `peer`); a correção correta é a restauração manual feita no #213.

## LGPD

| # | Item | Resultado | Evidência / motivo do N/A |
| :--- | :--- | :--- | :--- |
| 1 | Base legal e finalidade | `N/A — sem tratamento novo` | diff = só `package-lock.json` (metadados de dependências do npm); nenhum dado pessoal, nenhum código de runtime |
| 2 | Minimização | `N/A` | idem — nenhum campo/dado novo |
| 3 | PII em logs/URLs | `N/A` | nenhum log/URL novo no range; gitleaks no range = no leaks found |
| 4 | Dado de menor | `N/A` | sem dado de menor no ecossistema |
| 5 | Retenção e descarte | `N/A` | nada persistido |
| 6 | Direitos do titular | `N/A` | nenhum cadastro/tratamento novo |
| 7 | Fixtures e ambientes não-produção | `OK` | nenhuma fixture/dado novo no range; o range só altera `package-lock.json` (gitleaks = no leaks found) |

## STRIDE

`N/A — risco baixo` (triagem 5×false declarada no PR: não muda auth/sessão, não trata PII/menor, não muda contrato cross-repo, não mexe em dinheiro, não tem migração; `risco_efetivo: baixo`).

Nota de supply-chain (fora do STRIDE): as entradas restauradas são `optional`/`dev`/`inBundle` e vieram **byte a byte** de `0e3f8cc` (sem `resolved`/`integrity` novos, sem versão nova); Trivy no lock = 0 CRITICAL/HIGH; `npm audit --audit-level=high` exit 0 (2 moderate pré-existentes); o repair reduz a divergência do lock (antes: pai declarando dependência sem entrada correspondente).
