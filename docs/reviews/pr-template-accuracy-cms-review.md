---
feature: pr-template-accuracy-cms
issue: "N/A — card-only t_0b473187 (sem issue dedicada)"
pr: "#239"
range: ce9095890f91e230145b959b3e0bd50bc565a602..82999328128dfd9c7563fbfa2a035d7d1482e351
head: 82999328128dfd9c7563fbfa2a035d7d1482e351
reviewed_at: 2026-12-26T02:30:00-03:00
verdict: APROVADO
rounds: 1
risco_efetivo: baixo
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
fechados: []
---

# Review `@sec` — `pr-template-accuracy-cms` (cms) — PR #239 — rodada 1 (campo `Accuracy Score 0–100` no template de PR)

- **Card:** `t_8663f71b` (pareceres finais da fila) · **Implementação:** `t_0b473187` (`@infra`, done) · **Origem:** mesma causa-raiz do `site#139` (S2/S9 do parecer `markdownlint-site` no `site`; template do `cms` sem o campo) · **Issue:** sem issue própria (governança `@infra`) · **PR:** `estudemarxismo/cms#239` (`main` ← `ci/pr-template-accuracy-t_0b473187`)
- **Head congelado:** `82999328128dfd9c7563fbfa2a035d7d1482e351` (`Merge remote-tracking branch 'origin/main' into ci/pr-template-accuracy-t_0b473187`; commit próprio `ac33a69`)
- **Base congelada / merge-base:** `ce9095890f91e230145b959b3e0bd50bc565a602` (`= baseRefOid` = `origin/main` no veredito; `git merge-tree --write-tree origin/main 8299932` = árvore `ab52bcbd`, limpa)
- **Range congelado:** `ce9095890f91e230145b959b3e0bd50bc565a602..82999328128dfd9c7563fbfa2a035d7d1482e351` — **2 commits** (próprio + merge da `main`), **2 arquivos**, +12/−1 (`.github/pull_request_template.md` +8/−1 · `CHANGELOG.md` +4)
- **Revisor:** @sec (AppSec + QA) · **Rodada:** 1 · **Data:** 26/12/2026
- **Veredito:** **`APROVADO`** para o range congelado — 0 `[BLOQUEANTE]`, 0 `[ALTO]`, 0 `[MÉDIO]`, **1 `[SUGESTÃO]`** nova (S1: corpo do PR ficou no head `ac33a69`/markdownlint 100 files). Template-only; nada bloqueia.
- **Estado do PR no veredito (26/12/2026 02:30 UTC-3):** OPEN, `MERGEABLE`, `mergeStateStatus: BLOCKED`; `headRefOid=8299932`; `gh pr checks 239`: **7 checks = 6 pass · 1 fail** (`Supply-chain, Lint, Typecheck, Unit & Build` · `E2E editorial` · `Autodoc` · `Semgrep` · `Trivy` · `Gitleaks` pass; `GATE 2 — parecer @sec` fail pré-parecer — esperado). O GATE 2 fica verde quando este parecer entrar na `main` por PR docs-only (mesmo SHA, sem commit novo no `#239`).

## Resumo executivo

O PR adiciona a subseção `### Accuracy Score` ao `.github/pull_request_template.md` (`:50-57`; `### Accuracy Score` em `:52`, `**Accuracy Score: <0–100>**` em `:57`), dentro de `## Evidência de checks`, com a fórmula do contrato de handoff `@infra` (regra do PO 22/12/2026). Torna a coleta do score **mecânica** no `cms`, como o `site#139` fez no `site`. **Template-only:** nenhum workflow/script/runtime muda.

- **Escopo cirúrgico:** 2 arquivos (`.github/pull_request_template.md` +8/−1; `CHANGELOG.md` +4 em `[Unreleased] › Alterado`). Sem segredo, sem dependência (`package.json`/lock idênticos à `main`), sem efeito de runtime/CI (`.github/**` segue fora da allowlist docs-only do GATE 2).
- **Template verificado no head `8299932`:** `npx -y markdownlint-cli2@0.24.2 --no-globs .github/pull_request_template.md` ⇒ **1 file · 0 issues** · exit 0; `npm run lint:md` ⇒ **106 files · 0 issues** · exit 0.
- **Herança pela UI não é observável por API** (o GitHub só pré-preenche o corpo pela UI web; PRs criados via API nascem com body vazio — o `site#139` documenta o probe). O que se verifica é o arquivo no head.
- **Checks no head `8299932`:** CI `gh pr checks 239` = **7 = 6 pass · 1 fail** (`GATE 2 — parecer @sec` pré-parecer); Semgrep 1.190.0 baseline `ce90958` = 0 findings; Gitleaks 8.30.1 = 1 commit + merge, no leaks; `npm run lint:md` local = 106 files, 0 issues.

## Contrato × card `t_8663f71b`

| Pede | Verificado no head `8299932` | Situação |
| :--- | :--- | :--- |
| Só o campo Accuracy Score no template; sem segredo, sem efeito de runtime | diff = template + CHANGELOG; nenhum workflow/script/dep | OK |
| `pr:`/`head:`/`range:` corretos | pr `#239`; head `8299932`; range `ce90958..8299932` | OK |
| Checks no head | CI 7 = 6 pass · 1 fail (GATE 2 pré-parecer) | OK |
| Parecer @sec | este documento | OK |

## Escopo do diff (`ce90958..8299932`: 2 commits, 2 arquivos, +12/−1)

| Arquivo | Δ | O que muda |
| :--- | :--- | :--- |
| `.github/pull_request_template.md` | +8/−1 | header: "o GATE 2 lê a linha Closes #N e a tabela de evidência de checks e o Accuracy Score"; nova subseção `### Accuracy Score` (`:50-57`) dentro de `## Evidência de checks` |
| `CHANGELOG.md` | +4 | `[Unreleased] › Alterado`: entrada do campo (cita `t_0b473187`, o `site#139` e a conferência dos PRs `#233`–`#238` com `grep -ic 'accuracy score'` = 0) |

## Checks determinísticos (rodada 1 — head `8299932`)

Ambiente: host do revisor (Windows 11, Git Bash), `node v26.15.1`, `semgrep 1.190.0`, `gitleaks 8.30.1`. Worktree descartável `wt-cms-239` (detached em `8299932`, árvore limpa); `node_modules` = junction do repo canônico (`package.json` blob `ad23688f` e `package-lock.json` blob `85bff67f` idênticos ao head e à `main`). Trivy: CI do PR.

| Check | Comando · versão | Saída (exit · contagem) | SHA |
| :--- | :--- | :--- | :--- |
| Template (lint) | `npx -y markdownlint-cli2@0.24.2 --no-globs .github/pull_request_template.md` | exit 0 · **1 file · 0 issues** | `8299932` |
| Lint de Markdown (árvore) | `npm run lint:md` → `markdownlint-cli2@0.24.2` | exit 0 · **106 files · 0 issues** | `8299932` |
| Testes | CI `Supply-chain, Lint, Typecheck, Unit & Build` no head (template-only: nenhum teste é afetado) | PASS (CI) | `8299932` |
| Semgrep | `semgrep scan --metrics=off --config p/default --config p/secrets --config p/owasp-top-ten --config p/javascript --baseline-commit ce90958 --json .` · 1.190.0 | exit 0 · **0 findings** (2 arquivos no diff) | `8299932` (base `ce90958`) |
| Gitleaks | `gitleaks detect --config .gitleaks.toml --redact --no-banner --log-opts=ce90958..8299932` + `git show 8299932` no gitleaks stdin · 8.30.1 | exit 0 · **1 commit · ~1,33 KB · no leaks found** (+ merge: no leaks) | range `ce90958..8299932` |
| CI (`gh pr checks 239`) | todos os checks no head `8299932` | **7 = 6 pass · 1 fail** `GATE 2 — parecer @sec` (pré-parecer) — esperado | `8299932` |
| Trivy | CI `Trivy (fs — vuln,secret,misconfig · fail CRITICAL/HIGH)` no head | PASS | `8299932` |

## Rodadas

### Rodada 1 — 2026-12-26 — `APROVADO` · 0 `[BLOQUEANTE]` · 0 `[ALTO]` · 0 `[MÉDIO]` · 1 `[SUGESTÃO]` nova (S1)

| # | Severidade | Local (`Arquivo:linha`) | Achado | Evidência | Card |
| :--- | :--- | :--- | :--- | :--- | :--- |
| S1 | `[SUGESTÃO]` | PR `#239` (corpo) | Corpo do PR ficou no head `ac33a69`: "`gh pr checks 239` (head `ac33a69`)" e markdownlint "**100 arquivos**". No head atual `8299932`: `npm run lint:md` = **106 files · 0 issues**; `gh pr checks 239` = **7 = 6 pass · 1 fail** (GATE 2 pré-parecer). Reincidência de S4 (`#125`), S12 (`#137`), S15 (`#130`) no `site` | `gh pr view 239 --json body` (`grep -c ac33a69` ≥ 1; `grep -c 8299932` = 0); `npm run lint:md` → 106 files; `gh pr checks 239` | `t_a3a42c5e` |

## Fechados

| Achado | Commit | Teste / prova |
| :--- | :--- | :--- |
| — | — | `fechados: []` — review de rodada 1 da feature; a causa-raiz (template sem o campo) é o próprio PR |

## Pendências

| # | Severidade | Descrição | Card | Dono |
| :--- | :--- | :--- | :--- | :--- |
| S1 | `[SUGESTÃO]` | Corpo do PR `#239` no head `ac33a69` (markdownlint 100 files) — atualizar para `8299932` (106 files) | `t_a3a42c5e` | `@infra` |

## LGPD

| # | Item | Resultado | Evidência / motivo do N/A |
| :--- | :--- | :--- | :--- |
| 1 | Base legal e finalidade | `N/A` | Mudança é template de PR/CHANGELOG; não coleta nem trata dado pessoal. |
| 2 | Minimização | `N/A` | Nenhum dado novo coletado/armazenado. |
| 3 | PII em logs/URLs/analytics | `OK` | Nenhum log, URL ou analytics novo; o template é texto estático do repo. |
| 4 | Dado de menor | `N/A` | Sem coleta de dado de menor no ecossistema. |
| 5 | Retenção e descarte | `N/A` | Nada persistido. |
| 6 | Direitos do titular | `N/A` | Nenhum titular envolvido. |
| 7 | Fixtures e ambientes não-produção | `OK` | Nenhum dado real no diff; worktree descartável do revisor; sem fixture com dado pessoal. |

## STRIDE

`N/A — risco baixo (triagem sem SIM)`: template de PR + CHANGELOG; nenhum runtime, permissão, segredo, dependência ou contrato cross-repo alterado.

## Referências

- PR `estudemarxismo/cms#239` (head `82999328128dfd9c7563fbfa2a035d7d1482e351`; range `ce90958..8299932`) · cards `t_0b473187` (implementação), `t_8663f71b` (este parecer), `t_a3a42c5e` (S1)
- Espelho no `site`: `estudemarxismo/site` `docs/reviews/pr-template-accuracy-review.md` (PR `estudemarxismo/site#139`)
