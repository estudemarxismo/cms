---
feature: gate2-base-ref-schemas
issue: "#113"
cross_repo: "estudemarxismo/schemas#25"
range: d58c3e9c9dcce50a831f4ef4c26c0f6addeba80e..025d3c0781b62cb2b3a991289531d90d0f5a45c9
head: 025d3c0781b62cb2b3a991289531d90d0f5a45c9
reviewed_at: 2026-12-26T00:32:00-03:00
verdict: APROVADO
rounds: 2
risco_efetivo: alto
findings:
  bloqueante: 0
  alto: 0
  medio: 0
  sugestao: 3
checks:
  tests: PASS
  lint: PASS
  typecheck: PASS
  build: PASS
  docs: PASS
  semgrep: PASS
  trivy: PASS
  gitleaks: PASS
fechados:
  - achado: "S1 [SUGESTÃO] (rodada 1) — readDoc/loadAllowlist com fallback para o disco/cwd quando o git show do ref alvo falha"
    commit: 025d3c0781b62cb2b3a991289531d90d0f5a45c9
    teste: "grep existsSync e readFileSync no script = 0 (import só appendFileSync, :56). Provas diferenciais (sondas do revisor): allowlist — ref alvo sem docs/release-paths.txt + PR com allowlist '**' no cwd: d58c3e9 exit 0 isento=true -> 025d3c0 exit 1 isento=false; readDoc — blob do ref alvo apagado (ls-tree lista, git show falha) + parecer APROVADO no cwd: d58c3e9 exit 0 'Parecer APROVADO localizado' -> 025d3c0 exit 1 'sem frontmatter'"
  - achado: "S2 [SUGESTÃO] (rodada 1) — faltava o 4º caso automatizado E-D3 (REPROVADO -> APROVADO reescrito no diff)"
    commit: 025d3c0781b62cb2b3a991289531d90d0f5a45c9
    teste: "tests/gate2-self-review-forge.test.ts:85-99 (helper reprovadoDoc) e :192-216 (caso E-D3) — RED no script da base do PR 46530b9: 3 failed | 1 passed (4); GREEN no head 025d3c0: 4 passed (4); suíte 5 arquivos / 69 passed"
  - achado: "S4 [SUGESTÃO] (rodada 1) — CHANGELOG dizia 'já corrigida' para site#124/cms#235 ainda OPEN"
    commit: 025d3c0781b62cb2b3a991289531d90d0f5a45c9
    teste: "CHANGELOG.md:18 passa a dizer 'Correção irmã em revisão/aprovada nos PRs #124 (site) e #235 (cms)' — gh pr view 124 -R estudemarxismo/site = OPEN; gh pr view 235 -R estudemarxismo/cms = OPEN"
---

# Review `@sec` — `gate2-base-ref` (schemas) — PR #25 — rodada 2

> **Cross-repo (D2 do PO, 26/12/2026):** o `estudemarxismo/schemas` não hospeda `docs/reviews/`; este parecer vive no irmão `cms` e declara `cross_repo: "estudemarxismo/schemas#25"` com `head:` = SHA do PR do `schemas` (convenção do `docs/runbooks/gate2-review-check.md` do `schemas`, §Modo cross-repo). **Rodada 2** do mesmo arquivo: a rodada 1 (`head d58c3e9`, PR `cms#237`) foi **superseded** por este PR docs-only (o `#237` segue OPEN/CONFLICTING e pode ser fechado sem merge).

- **Card:** `t_993def9d` (rodada 2; S1/S2/S4 implementados em `t_ccc89f86`; S5/S6 em `t_8f639fae`; S3 em `t_8fbe4e4c`) · **Issue:** `estudemarxismo/site#113` · **PR:** `estudemarxismo/schemas#25` (`main` ← `ci/gate2-base-ref-t_3625ab93`)
- **Head congelado:** `025d3c0781b62cb2b3a991289531d90d0f5a45c9` (`fix(ci): GATE 2 sem fallback para o disco (readDoc/loadAllowlist) + caso E-D3 no teste (refs #25)`, filho de `d58c3e9`)
- **Base do commit / merge-base desta rodada:** `d58c3e9c9dcce50a831f4ef4c26c0f6addeba80e` (pai do head; base do PR = `46530b901d462d4e31da037354342e659ed6b998`)
- **Range congelado (rodada 2):** `d58c3e9c9dcce50a831f4ef4c26c0f6addeba80e..025d3c0781b62cb2b3a991289531d90d0f5a45c9` — **1 commit**, **4 arquivos**, +58/−10. Range completo do PR (`46530b9..025d3c0`): 2 commits, 4 arquivos, +252/−21.
- **Revisor:** @sec (AppSec + QA) · **Rodada:** 2 · **Data:** 26/12/2026
- **Veredito:** **`APROVADO`** para o range congelado — 0 `[BLOQUEANTE]`, 0 `[ALTO]`, 0 `[MÉDIO]`; 3 `[SUGESTÃO]` abertas no total (S3 carreada da rodada 1 + S5 e S6 novas); **S1, S2 e S4 fechadas** em `025d3c0`. Nada bloqueia o merge deste range.
- **Estado do PR no veredito (26/12/2026 00:30 UTC-3):** OPEN; `headRefOid=025d3c0`, `baseRefOid=46530b90`; `mergeable=CONFLICTING` / `mergeStateStatus=DIRTY` — o squash do `schemas#24` na `main` (`2a7d391`, mergeado às 03:16 UTC de 26/12) criou conflito de conteúdo em `CHANGELOG.md` (`git merge-tree --write-tree origin/main 025d3c0` → exit 1, 1 arquivo em conflito). Check-runs do head (runs de 02:41 UTC, anteriores ao merge do `#24`): **5 SUCCESS** (`verify` 5/69, `docs`, `Gitleaks`, `Semgrep`, `Trivy`) + **1 FAILURE por design** (`GATE 2 — parecer @sec`, run `51885463588`: `❌ Sem parecer APROVADO cobrindo este head`, `RESULT: FAIL (exit 1)` — nenhum candidato de `cms`/`site` tinha `cross_repo`; o parecer da rodada 1 nunca entrou na `main` do `cms`).

## Resumo executivo

A rodada 2 cobre o delta `d58c3e9..025d3c0` (card `t_ccc89f86`, achados S1/S2/S4 da rodada 1), que fecha os três `[SUGESTÃO]` então abertos:

- **S1** — `loadAllowlist()` (`scripts/check-gate2-review.mjs:108-117`) e `readDoc(path)` (`:176-182`) agora leem **exclusivamente** `git show <TARGET_REF>:<path>` (`?? null`); o fallback `existsSync`/`readFileSync` do cwd saiu e o import de `node:fs` passou a só `appendFileSync` (`:56`). A allowlist ausente no ref alvo cai na *default* (`docs/**`, `CHANGELOG.md`), nunca na do PR.
- **S2** — 4º caso automatizado **E-D3** em `tests/gate2-self-review-forge.test.ts:192-216` (reescrita `REPROVADO`→`APROVADO` só no diff do PR ⇒ exit 1), com o helper `reprovadoDoc` (`:85-99`); espelha `site#124`/`cms#235`.
- **S4** — `CHANGELOG.md:18` agora diz "Correção irmã em revisão/aprovada nos PRs #124 (`site`) e #235 (`cms`)" (ambos seguem OPEN); o bullet novo (`:16`) documenta a remoção do fallback e a regressão E-D3.

**Verificado por reprodução própria (não pelo relato do autor):**

| Cenário | Script do pai (`d58c3e9`, com fallback) | Script do head (`025d3c0`, sem fallback) |
| :--- | :--- | :--- |
| **S1 allowlist** — ref alvo sem `docs/release-paths.txt`; PR versiona a própria `docs/release-paths.txt` = `**` e um `src/x.ts` no diff | **exit 0** — `Isento — docs-only (1 arquivo(s) na allowlist origin/main:docs/release-paths.txt)` / `Allowlist: origin/main:docs/release-paths.txt (**)` | **exit 1** — `Allowlist: default (docs/release-paths.txt ausente no ref alvo) (docs/**, CHANGELOG.md)` / `isento=false` |
| **S1 readDoc** — ref alvo lista `docs/reviews/rewrite-review.md` no `ls-tree` mas o objeto loose do blob foi apagado (`git show` falha); cwd (árvore do PR) tem parecer `APROVADO` cobrindo o head | **exit 0** — `✅ Parecer APROVADO localizado — docs/reviews/rewrite-review.md (head … é ancestral; drift pós-review docs-only (1 arquivo(s)))` | **exit 1** — `❌ Sem parecer APROVADO cobrindo este head` / candidato `docs/reviews/rewrite-review.md — sem frontmatter` |
| **E-D3** (teste novo) | **4 passed (4)** — o E-D3 já valia em `d58c3e9` (ver S6) | **4 passed (4)** |
| **E-D3 contra a base do PR** (`46530b9`, script pré-fix) | — | **3 failed / 1 passed (4)** — o caso novo é RED contra a base |
| **Suíte completa** | 5 arquivos / 68 passed | **5 arquivos / 69 passed** |

O comportamento pedido está entregue e reproduzido; o fluxo legítimo continua verde (4 passed; parecer no ref alvo) e o vetor do fallback está fechado nas duas portas (allowlist e readDoc).

**2 `[SUGESTÃO]` novas (S5/S6), nenhuma bloqueante** (detalhe na §Rodadas): **S5** a remoção do fallback (S1) **não tem teste automatizado** — os 4 casos passam contra o script de `d58c3e9` (`4 passed`), então restaurar o fallback não deixa a suíte vermelha; só as sondas manuais provam a diferença (card `t_8f639fae`); **S6** o `CHANGELOG.md:16` atribui o E-D3 ao commit do fallback ("o script anterior saía 0"), mas o exit 1 do E-D3 já valia em `d58c3e9`; o `0` é do script da base `46530b9` (card `t_8f639fae`). A **S3** da rodada 1 segue aberta (o commit `025d3c0` também cita só `refs #25`, não a Issue `estudemarxismo/site#113`; card `t_8fbe4e4c`).

**Classificação de risco:** `risco_efetivo: alto` (endurecimento de gate de segurança que governa o merge na `main`; card de infra/CI, sem spec) — STRIDE abaixo.

## Contrato × card `t_993def9d` (achados da rodada 1)

| Pede | Verificado no head | Situação |
| :--- | :--- | :--- |
| S1: `readDoc` sem fallback para o disco/cwd | `scripts/check-gate2-review.mjs:176-182` (`tryGit(['show', ...]) ?? null`); `grep` existsSync/readFileSync no script = **0**; sonda readDoc: base **0** → head **1** (`sem frontmatter`) | OK — fechado |
| S1: `loadAllowlist` sem fallback para o disco/cwd | `:108-117` (só `git show ${TARGET_REF}:${ALLOWLIST_PATH}`); sonda allowlist: base **0** (`isento=true`) → head **1** (`isento=false`, allowlist default) | OK — fechado |
| S1: `node:fs` só `appendFileSync` | `:56` `import { appendFileSync } from 'node:fs'`; único uso em `:409` (`GITHUB_STEP_SUMMARY`) | OK |
| S1: runbook verdadeiro ("a árvore do PR nunca é consultada") | `docs/runbooks/gate2-review-check.md:34-43` — "não há fallback para o disco/cwd — se o `git show` do ref alvo falhar, o candidato é descartado" | OK |
| S2: 4º caso automatizado E-D3 (REPROVADO→APROVADO só no diff ⇒ exit 1) | `tests/gate2-self-review-forge.test.ts:192-216`; head **4 passed**; base `46530b9` **3 failed / 1 passed** | OK — fechado (ressalva S5: sem teste para o S1) |
| S4: `CHANGELOG` sem afirmar "já corrigida" para PRs abertos | `CHANGELOG.md:18` — "Correção irmã em revisão/aprovada nos PRs #124 (`site`) e #235 (`cms`)"; `gh pr view 124 -R estudemarxismo/site` → OPEN; `gh pr view 235 -R estudemarxismo/cms` → OPEN | OK — fechado |
| Escopo cirúrgico: só os 4 arquivos do card | `git diff --numstat d58c3e9..025d3c0` → `CHANGELOG.md` +3/−1, `docs/runbooks/gate2-review-check.md` +3/−1, `scripts/check-gate2-review.mjs` +10/−8, `tests/gate2-self-review-forge.test.ts` +42/−0; sem `package.json`/lock, sem `.github/**`, sem `src/**` | OK |
| Suíte/typecheck/lint/docs/audit/pack verdes | ver §Checks determinísticos | OK |

**Escopo cirúrgico:** o delta são exatamente os 4 arquivos do card `t_ccc89f86`; nenhuma remoção além do fallback pedido e da linha de import; nenhum teste/asserção removido (o delta só **adiciona** o caso E-D3 ao teste). Sem dependência nova, sem segredo, sem dado pessoal. O commit `025d3c0` cita `refs #25` (PR) — não a Issue `estudemarxismo/site#113` (S3, carreada).

## Escopo do diff (`d58c3e9..025d3c0`: 1 commit, 4 arquivos, +58/−10)

| Arquivo | Δ | O que muda |
| :--- | :--- | :--- |
| `scripts/check-gate2-review.mjs` | +10/−8 | import `node:fs` só `appendFileSync` (`:56`); `loadAllowlist()` sem o `existsSync`/`readFileSync` do cwd (`:108-117`, fonte vira `default (… ausente no ref alvo)`); `readDoc(path)` sem fallback (`:176-182`, `?? null`) |
| `tests/gate2-self-review-forge.test.ts` | +42/−0 | helper `reprovadoDoc` (`:85-99`) + 4º caso E-D3 (`:192-216`) — base com parecer `REPROVADO`, PR reescreve para `APROVADO` no diff ⇒ exit 1 e `verdict=REPROVADO` na saída |
| `docs/runbooks/gate2-review-check.md` | +3/−1 | §O que o check verifica (`:38-40`): "não há fallback para o disco/cwd — se o `git show` do ref alvo falhar, o candidato é descartado" |
| `CHANGELOG.md` | +3/−1 | bullet novo em `[Unreleased]` › `Segurança` (`:16`, remoção do fallback + regressão E-D3); bullet da rodada 1 (`:18`) com a redação do S4 ("Correção irmã em revisão/aprovada nos PRs #124 (`site`) e #235 (`cms`)") |

## Checks determinísticos

Ambiente do revisor: Windows 11 (Git Bash), `git 2.56.1.windows.1`, `node v26.15.1`, `npm 11.6.2`. Worktrees descartáveis em scratch: `wt-head` (`025d3c0`), `wt-prev` (`d58c3e9`), `wt-merge` (merge preview); `node_modules` = junction do worktree da rodada 1 (`t_188fdf87/wt-head`; `package.json`/`package-lock.json` com blobs `338db35…`/`ce332f8…` idênticos em `d58c3e9` e `025d3c0`). Clone canônico do `schemas` intocado (o `scripts/check-gate2-review.mjs` modificado lá é WIP do card `t_494a84b1`/cross-repo, não deste diff).

| Check | Comando · versão | Saída (exit · contagem) | SHA |
| :--- | :--- | :--- | :--- |
| Testes (suíte) | `npx --no-install vitest run` · vitest 4.1.12 | exit 0 · **5 arquivos / 69 passed** (pai `d58c3e9`: 5/68) | `025d3c0` |
| Teste anti-forja (head) | `npx --no-install vitest run tests/gate2-self-review-forge.test.ts` | exit 0 · **1 arquivo / 4 passed** | `025d3c0` |
| Teste anti-forja contra o pai | mesmo arquivo em `wt-prev` (script de `d58c3e9`) | exit 0 · **4 passed** — o caso novo não distingue `025d3c0` do pai | `d58c3e9` |
| Teste anti-forja contra a base do PR | mesmo arquivo em `wt-base` (script de `46530b9`) | exit 1 · **3 failed / 1 passed (4)** — E-D3 incluído (RED do caso novo) | `46530b9` |
| Typecheck | `npm run typecheck` (`tsc --noEmit`) · TypeScript 5.9.3 | exit 0 · 0 erros | `025d3c0` |
| Lint | `npm run lint` (`eslint .`) · eslint 10.16.0 | exit 0 · 0 erros | `025d3c0` |
| Build | `npm run build` (`tsc`) · TypeScript 5.9.3 | exit 0 | `025d3c0` |
| `docs:build` | `npm run docs:build` (`typedoc`) · typedoc 0.28.20 | exit 0 · 0 errors / 2 warnings (baseline) | `025d3c0` |
| `docs:check` | `npm run docs:check` | exit 0 · `Autodoc sem warning novo (2 no baseline, 2 no código)` | `025d3c0` |
| `npm audit` | `npm audit --audit-level=high` | exit 0 · **0 vulnerabilities** | `025d3c0` |
| `npm pack` | `npm pack --dry-run` | exit 0 · 24 arquivos · `estudemarxismo-shared-1.5.0.tgz` | `025d3c0` |
| `grep` do fallback | `grep -c existsSync scripts/check-gate2-review.mjs` (e `readFileSync`) | **0** (em `d58c3e9`: 3; `node:fs` importa só `appendFileSync`, `:56`) | `025d3c0` |
| Sonda S1 allowlist | `node s1-probe.mjs <script d58c3e9> <script 025d3c0>` | `d58c3e9` **exit 0** `isento=true` (`Allowlist origin/main:docs/release-paths.txt (**)`) × `025d3c0` **exit 1** `isento=false` (`Allowlist default (docs/release-paths.txt ausente no ref alvo)`) | `d58c3e9` × `025d3c0` |
| Sonda S1 readDoc | `node s1b-readdoc-probe.mjs <script d58c3e9> <script 025d3c0>` (blob loose do ref alvo apagado + parecer `APROVADO` no cwd) | `d58c3e9` **exit 0** (`Parecer APROVADO localizado — docs/reviews/rewrite-review.md`) × `025d3c0` **exit 1** (`sem frontmatter`) | `d58c3e9` × `025d3c0` |
| Semgrep (incremental) | `semgrep scan --metrics=off --config p/default --config p/secrets --config p/owasp-top-ten --config p/typescript --baseline-commit d58c3e9 .` · **1.190.0** | exit 0 · **3 arquivos · 0 findings · 0 errors** | `025d3c0` |
| Semgrep (teste novo) | `semgrep scan --metrics=off --config p/default --config p/secrets --config p/typescript tests/gate2-self-review-forge.test.ts` · 1.190.0 | exit 0 · **0 findings · 0 errors** (`tests/` é ignorado pelo ignore default do Semgrep) | `025d3c0` |
| Gitleaks | `gitleaks detect --source . --config .gitleaks.toml --redact --no-banner --log-opts=d58c3e9..025d3c0` · **8.30.1** | exit 0 · **1 commit · ~4,86 KB · no leaks found** | `025d3c0` |
| Trivy | `trivy fs --scanners vuln,secret,misconfig --include-dev-deps --severity CRITICAL,HIGH --exit-code 1 --format json` · **0.77.0** (DB baixada no run, 26/12 00:18 UTC-3) | exit 0 · **1 target `package-lock.json` (lang-pkgs) · 0 vulns / 0 secrets / 0 misconfig**; SBOM CycloneDX **187 componentes** | `025d3c0` |
| CI do head | `gh pr checks 25` — runs de 02:41 UTC: `51885463600` (CI), `51885463590` (Security), `51885463588` (GATE 2) | **5 SUCCESS** (`verify` 5/69, `docs`, `Semgrep` 204 regras/3 arquivos 0 findings, `Trivy`, `Gitleaks`) + **1 FAILURE por design** (`GATE 2 — parecer @sec`: `❌ Sem parecer APROVADO cobrindo este head`; candidatos de `cms`/`site` todos `sem cross_repo`; `RESULT: FAIL (exit 1)`) | `025d3c0` |
| Merge preview | `git merge-tree --write-tree origin/main 025d3c0` | exit 1 · **CONFLICT (content) em `CHANGELOG.md`** (1 arquivo; árvore `a04fc733…`) | `origin/main` = `2a7d391` |
| Merge preview manual (scratch) | `git merge --no-ff origin/main` em `wt-merge` + resolução do `CHANGELOG` (os dois bullets) → commit descartável `1473a12` | drift `025d3c0..1473a12` = **6 arquivos**; 4 fora da allowlist (`.github/workflows/gate2-review.yml`, `package-lock.json`, `package.json`, `tests/infra-config.test.ts`) ⇒ este parecer **não cobre** o head pós-merge | scratch |
| Dry-run do gate com este parecer (cross-repo) | mock local da API `contents/docs/reviews?ref=main` (serve o `wt-docs`) + `node scripts/check-gate2-review.mjs` (head) | PR #25 → **exit 0** `✅ Parecer APROVADO localizado — estudemarxismo/cms:docs/reviews/gate2-base-ref-schemas-review.md (head 025d3c0… = head do PR)`; PR #24 → **exit 1** (`cross_repo` ≠ alvo) | mock local |
| Dry-run do gate para o head pós-merge | mock + `--head 1473a12…` com o script do head e com o script de `origin/main` (`2a7d391`, o que o workflow pós-`#24` executa) | exit 1 · `❌ Sem parecer APROVADO cobrindo este head` — candidato `estudemarxismo/cms:docs/reviews/gate2-base-ref-schemas-review.md — drift pós-review toca código: .github/workflows/gate2-review.yml, package-lock.json, package.json` | scratch |

### Reprodução passo a passo (sondas do revisor, fora do repo)

```bash
# worktrees descartáveis (o clone canônico não é tocado)
git -C estudemarxismo-schemas worktree add --detach <ws>/wt-head 025d3c0781b62cb2b3a991289531d90d0f5a45c9
git -C estudemarxismo-schemas worktree add --detach <ws>/wt-prev d58c3e9c9dcce50a831f4ef4c26c0f6addeba80e
# node_modules = junction do worktree da rodada 1 (mesmo lock: 338db35… / ce332f8…)

# sonda 1 (allowlist): ref alvo sem docs/release-paths.txt; PR traz docs/release-paths.txt = "**" + src/x.ts
node s1-probe.mjs <ws>/wt-prev/scripts/check-gate2-review.mjs <ws>/wt-head/scripts/check-gate2-review.mjs
#   [BASE (fallback)] exit=0 ... Allowlist: origin/main:docs/release-paths.txt (**) ... isento=true
#   [HEAD (sem fallback)] exit=1 ... Allowlist: default (docs/release-paths.txt ausente no ref alvo) ... isento=false

# sonda 2 (readDoc): apaga o objeto loose do blob de docs/reviews/rewrite-review.md no ref alvo
#   (ls-tree ainda lista o caminho; git show falha) e deixa um APROVADO no cwd
node s1b-readdoc-probe.mjs <ws>/wt-prev/scripts/check-gate2-review.mjs <ws>/wt-head/scripts/check-gate2-review.mjs
#   [BASE (fallback cwd)] exit=0 -> Parecer APROVADO localizado — docs/reviews/rewrite-review.md
#   [HEAD (sem fallback)] exit=1 -> Sem parecer APROVADO — docs/reviews/rewrite-review.md — sem frontmatter

# RED do caso novo contra a base do PR (46530b9)
cp <ws>/wt-head/tests/gate2-self-review-forge.test.ts <base-46530b9>/tests/ && (cd <base> && npx --no-install vitest run tests/gate2-self-review-forge.test.ts)
#   3 failed | 1 passed (4) — E-D3 entre os que falham
```

As fixtures usam repositórios git temporários (`mkdtempSync`/`tmpdir`), identidade sintética `t@t.test`, env git limpo (`GIT_DIR`/`GIT_INDEX_FILE` removidos) e `--mode enforce`.

## Rodadas

### Rodada 1 — 2026-12-25 — head `d58c3e9` — `APROVADO` · 0 `[BLOQUEANTE]` · 0 `[ALTO]` · 0 `[MÉDIO]` · 4 `[SUGESTÃO]` (histórico, PR `cms#237` superseded)

| # | Severidade | Local (`Arquivo:linha`, em `d58c3e9`) | Achado | Situação |
| :--- | :--- | :--- | :--- | :--- |
| S1 | `[SUGESTÃO]` | `scripts/check-gate2-review.mjs:179` e `:108-116` | `readDoc` mantinha fallback `existsSync(path) ? readFileSync(path, 'utf8') : null` (lê o cwd = árvore do PR) se `git show <TARGET_REF>:<path>` falhasse; `loadAllowlist` idem — contradizia o runbook ("a árvore do PR nunca é consultada") | **FECHADO em `025d3c0`** |
| S2 | `[SUGESTÃO]` | `tests/gate2-self-review-forge.test.ts:113-175` | Faltava o 4º caso automatizado E-D3 (base com parecer `REPROVADO`, PR reescreve para `APROVADO` no diff) | **FECHADO em `025d3c0`** |
| S3 | `[SUGESTÃO]` | commit `d58c3e9` | O commit cita apenas o card Kanban (`refs t_3625ab93`), não a Issue de origem `estudemarxismo/site#113` | **ABERTO — carreado** (`025d3c0` cita só `refs #25`; card `t_8fbe4e4c`) |
| S4 | `[SUGESTÃO]` | `CHANGELOG.md:16` | "Mesma classe já corrigida no `site` (#124) e em `estudemarxismo/cms`" com `site#124`/`cms#235` ainda OPEN | **FECHADO em `025d3c0`** |

**Rodada 1 — checks (histórico, head `d58c3e9`):** vitest 5/68 · typecheck 0 · lint 0 (eslint 10.16.0) · build 0 · docs:build 0 (2 warnings baseline) · docs:check ok · audit 0 · pack 24 arquivos · `existsSync` no script = 3 · Semgrep 1.190.0 0 findings (204 regras, 3 arquivos) · Gitleaks 8.30.1 1 commit 0 leaks · Trivy 0.77.0 1 target lang-pkgs, 0 vulns, SBOM 187 · CI 5 SUCCESS + GATE 2 FAIL por design (run `51874261722`) · E-D base 0 → head 1; E-D2 0; E-D3 base 0 → head 1; teste 3 passed (base 2 failed | 1 passed).

### Rodada 2 — 2026-12-26 — head `025d3c0` — `APROVADO` · 0 `[BLOQUEANTE]` · 0 `[ALTO]` · 0 `[MÉDIO]` · 2 `[SUGESTÃO]` novas (S5/S6) · S1/S2/S4 fechadas

| # | Severidade | Local (`Arquivo:linha`) | Achado | Evidência |
| :--- | :--- | :--- | :--- | :--- |
| — | — | — | **Nenhum achado novo `[BLOQUEANTE]`/`[ALTO]`/`[MÉDIO]`**: o delta fecha S1/S2/S4; `readDoc`/`loadAllowlist` só leem do ref alvo; nenhum segredo, dado pessoal, dependência ou permissão nova | `d58c3e9..025d3c0`; sondas S1 (allowlist e readDoc); suíte 5/69; Semgrep/Gitleaks/Trivy |
| S5 | `[SUGESTÃO]` (nova) | `tests/gate2-self-review-forge.test.ts:192-216` (só o caso E-D3 novo) | A remoção do fallback de disco (S1) **não tem teste automatizado**: os 4 casos de `tests/gate2-self-review-forge.test.ts` passam contra o script de `d58c3e9` (rodada de verificação: `wt-prev` + teste do head = **4 passed**), então restaurar o fallback não deixa a suíte vermelha — só as sondas manuais provam a diferença (allowlist: `d58c3e9` exit 0 `isento=true` → `025d3c0` exit 1 `isento=false`; readDoc com blob apagado: `d58c3e9` exit 0 → `025d3c0` exit 1 `sem frontmatter`) | `4 passed` em `d58c3e9`; `s1-probe.mjs` e `s1b-readdoc-probe.mjs`; sugestão: 5º/6º caso com `docs/release-paths.txt = **` no diff e blob do ref alvo ausente + `APROVADO` no cwd, RED ao restaurar o fallback; card `t_8f639fae` |
| S6 | `[SUGESTÃO]` (nova) | `CHANGELOG.md:16` (e comentário `tests/gate2-self-review-forge.test.ts:202-205`) | O bullet novo atribui o E-D3 ao commit do fallback: "Regressão E-D3 … passa a sair `1` (o script anterior saía `0`)". O exit `1` do E-D3 já valia em `d58c3e9` (pai do `025d3c0` — teste `4 passed` contra o script do pai); o `0` é do script da **base do PR** (`46530b9`: `3 failed / 1 passed`, E-D3 incluído). Sugestão de redação: "… (RED no script da base `46530b9`, exit 0; trava o comportamento corrigido em `d58c3e9`)" | teste 4 passed em `d58c3e9`; 3 failed / 1 passed em `46530b9`; card `t_8f639fae` |

**S1 — antes → depois:** antes (`d58c3e9`): `loadAllowlist():111` e `readDoc():181` caíam em `existsSync`/`readFileSync(cwd)` quando `git show <TARGET_REF>:…` falhava. Depois (`025d3c0`): `loadAllowlist():111` `tryGit(['show', …]) ?? null` (ausente ⇒ allowlist *default*) e `readDoc():181` `tryGit(['show', …]) ?? null` (falha ⇒ candidato descartado como `sem frontmatter`); import de `node:fs` só `appendFileSync` (`:56`); runbook `:38-40` atualizado.

**S2 — antes → depois:** antes (`d58c3e9`): 3 casos (`forjado no diff`, `legítimo no ref alvo`, `forjado + ancestral`). Depois (`025d3c0`): 4 casos, com o E-D3 (`tests/gate2-self-review-forge.test.ts:192-216`) e o helper `reprovadoDoc` (`:85-99`); RED contra `46530b9` (`3 failed / 1 passed`).

**S4 — antes → depois:** antes (`d58c3e9`): "Mesma classe já corrigida no `site` (#124) e em `estudemarxismo/cms`". Depois (`025d3c0`): "Correção irmã em revisão/aprovada nos PRs #124 (`site`) e #235 (`cms`)" (`CHANGELOG.md:18`); ambos seguem OPEN no veredito.

### Fora do diff — notas de merge (não são achados deste range)

| # | Item | Situação | Evidência |
| :--- | :--- | :--- | :--- |
| N1 | **`schemas#24` foi mergeado durante a revisão** (`2a7d391`, squash, 2026-12-26T03:16:06Z) | A `main` do `schemas` agora tem o workflow anti-forja (executa `scripts/` do ref base via `git archive`) + `tests/infra-config.test.ts` + `yaml@2.9.1` em devDependencies. O conjunto anti-forja (`#24` + `#25`) só fica completo quando o `#25` entrar | `gh pr view 24 -R estudemarxismo/schemas` → MERGED; `git log --oneline origin/main -1` → `2a7d391` |
| N2 | **O `#25` ficou `CONFLICTING`/`DIRTY` com o merge do `#24`** | Conflito de conteúdo em `CHANGELOG.md` (os dois PRs adicionam bullets adjacentes em `[Unreleased]` › `Segurança`); `docs/runbooks/gate2-review-check.md` e `.github/workflows/gate2-review.yml` auto-mergeiam. O `@infra` precisa de `git merge origin/main` no branch (sem force-push), resolvendo o `CHANGELOG` com os **dois** bullets | `git merge-tree --write-tree origin/main 025d3c0` → exit 1, `CONFLICT (content): Merge conflict in CHANGELOG.md` (1 conflito) |
| N3 | **O head pós-merge não é coberto por este parecer** | Merge preview no scratch (`wt-merge`, `git merge --no-ff origin/main` + CHANGELOG com os dois bullets → commit descartável `1473a12`, não empurrado): drift `025d3c0..1473a12` = 6 arquivos, **4 fora da allowlist** (`.github/workflows/gate2-review.yml`, `package-lock.json`, `package.json`, `tests/infra-config.test.ts`) ⇒ o check dirá `drift pós-review toca código`. Caminhos: (a) nova rodada `@sec` para o head pós-merge (recomendado — o diff é a integração do `#24`, já aprovado nas rodadas 2/3, + a resolução do CHANGELOG); ou (b) decisão explícita do PO (bypass `OrganizationAdmin` do ruleset `protege-main`) | `git diff --name-only 025d3c0 1473a12`; dry-run do gate com `--head 1473a12` → `drift pós-review toca código: .github/workflows/gate2-review.yml, package-lock.json, package.json` |
| N4 | **CI não roda com o PR `CONFLICTING`** | Com `mergeable=CONFLICTING` o GitHub não dispara workflows de `pull_request`; o re-trigger do `GATE 2` só ocorre depois do merge de `origin/main` no branch (novo head) e do push. O run `51885463588` (02:41 UTC) é anterior ao merge do `#24` (03:16 UTC) | `gh pr view 25 -R estudemarxismo/schemas --json mergeable,mergeStateStatus` → `CONFLICTING`/`DIRTY`; `gh run list --commit 025d3c0` → só runs de 02:41 UTC |
| N5 | **Workflow do head `025d3c0` é o antigo; o da `main` (pós-`#24`) executa o script do ref base** | No merge preview, o workflow resultante é o da `main` (anti-forja). O script do ref base (`origin/main` = `2a7d391`) ainda é a versão pré-fix (com fallback/`inPr`) até o `#25` entrar na `main` — o conteúdo do script só vira o corrigido depois do merge do `#25` | `.github/workflows/gate2-review.yml` em `2a7d391`; `git show 2a7d391:scripts/check-gate2-review.mjs` (com fallback) |
| N6 | **Ordem de merge** | (1) este parecer na `main` do `cms` (PR docs-only); (2) `@infra` integra `origin/main` no `#25` e resolve o `CHANGELOG.md` (novo head); (3) nova rodada `@sec` para o head pós-merge (ou bypass do PO); (4) re-disparar o `GATE 2` do `#25` depois. Não aplicar `gate2-exempt` | — |
| N7 | **Docs PRs em voo no `cms`** | `#237` (rodada 1 deste parecer, `CONFLICTING` — **superseded** por este PR, fechar sem merge); `#238` (parecer do `cms#235`, `CONFLICTING`); card `t_d7e513f0` (`@documentador`) pretende consolidar `#238 + #237` num PR docs-only — o `@sec` comentou no card que o parecer de `schemas` a consolidar é a **rodada 2** deste PR (head `025d3c0`) | `gh pr view 237/238 -R estudemarxismo/cms`; comentário no card `t_d7e513f0` |
| N8 | **Bypass do ruleset `protege-main` (`30040968`)** | `OrganizationAdmin` com `bypass_mode: always` — nenhum ruleset constrange o próprio admin; o check torna o caminho irregular explícito/auditável | ruleset via API (`required_status_checks` inclui `GATE 2 — parecer @sec`) |

## Fechados

| Achado | Commit | Teste |
| :--- | :--- | :--- |
| `S1 [SUGESTÃO]` — `readDoc`/`loadAllowlist` com fallback para o disco/cwd quando o `git show` do ref alvo falha | `025d3c0781b62cb2b3a991289531d90d0f5a45c9` | `existsSync`/`readFileSync` no script = 0 (`:56` só `appendFileSync`); sonda allowlist (`d58c3e9` **0** `isento=true` → `025d3c0` **1** `isento=false`); sonda readDoc com blob loose apagado (`d58c3e9` **0** `Parecer APROVADO localizado` → `025d3c0` **1** `sem frontmatter`) |
| `S2 [SUGESTÃO]` — faltava o 4º caso automatizado E-D3 (reescrita `REPROVADO`→`APROVADO` no diff) | `025d3c0781b62cb2b3a991289531d90d0f5a45c9` | `tests/gate2-self-review-forge.test.ts:85-99` (`reprovadoDoc`) e `:192-216` (E-D3); head **4 passed**; RED contra `46530b9` (**3 failed / 1 passed**); suíte **5 arquivos / 69 passed** |
| `S4 [SUGESTÃO]` — `CHANGELOG` afirmava "já corrigida" para `site#124`/`cms#235` OPEN | `025d3c0781b62cb2b3a991289531d90d0f5a45c9` | `CHANGELOG.md:18`: "Correção irmã em revisão/aprovada nos PRs #124 (`site`) e #235 (`cms`)"; `gh pr view 124 -R estudemarxismo/site` → OPEN; `gh pr view 235 -R estudemarxismo/cms` → OPEN |

## Pendências

| # | Severidade | Descrição | Card | Dono |
| :--- | :--- | :--- | :--- | :--- |
| S3 | `[SUGESTÃO]` | Commits `d58c3e9` e `025d3c0` citam só o card/PR (`refs t_3625ab93` / `refs #25`), não a Issue `estudemarxismo/site#113` (registrado em comentário no PR; sem force-push para reescrever) | `t_8fbe4e4c` | `@infra` |
| S5 | `[SUGESTÃO]` | A remoção do fallback de disco (S1) não tem teste automatizado: os 4 casos passam contra o script de `d58c3e9`; só as sondas manuais provam a diferença. Sugestão: 5º/6º caso (allowlist `**` no diff; blob do ref alvo ausente + `APROVADO` no cwd) RED ao restaurar o fallback | `t_8f639fae` | `@infra` |
| S6 | `[SUGESTÃO]` | Precisão do `CHANGELOG.md:16`: o E-D3 (passa a sair `1`) foi corrigido em `d58c3e9`, não no commit do fallback; o `0` é do script da base `46530b9` | `t_8f639fae` | `@infra` |

## LGPD

| # | Item | Resultado | Evidência / motivo do N/A |
| :--- | :--- | :--- | :--- |
| 1 | Base legal e finalidade | `N/A` | Sem tratamento novo de dado pessoal: diff é CI/CD (script, teste, runbook, CHANGELOG). |
| 2 | Minimização | `N/A` | Nenhum dado novo coletado ou armazenado. |
| 3 | PII em logs/URLs/analytics | `OK` | A saída do gate lista caminhos `docs/reviews/*` e short SHAs de commits; nenhum nome, e-mail, IP ou token; `GITHUB_STEP_SUMMARY` inalterado. |
| 4 | Dado de menor | `N/A` | `sem coleta de dado de menor no portal` — inalterado. |
| 5 | Retenção e descarte | `OK` | Repos sintéticos das sondas ficam no scratch do revisor (fora do repo); testes usam `mkdtempSync` + `rmSync` no `afterAll`. |
| 6 | Direitos do titular | `N/A` | Nenhum dado pessoal novo; direitos inalterados. |
| 7 | Fixtures e ambientes não-produção | `OK` | Fixtures com identidade sintética (`t@t.test`, `test`) e TLD `.test`; nenhum dado real de criança ou adulto. |

## STRIDE

`risco_efetivo: alto` (endurecimento de gate de segurança que governa o merge na `main`; card de infra/CI, sem spec).

| Categoria | Ameaça | Mitigação verificada | Evidência (`path:line`) / teste | Situação |
| :--- | :--- | :--- | :--- | :--- |
| **S** — Falsificação | PR inclui `docs/reviews/<x>-review.md` forjado no próprio diff para ficar verde sem revisão | Lista e conteúdo vêm **só** do ref alvo (`ls-tree` + `git show TARGET_REF:path`), sem fallback de disco | `scripts/check-gate2-review.mjs:171-182,331`; E-D (0 → 1); teste `:192-216` | **OK** |
| **T** — Adulteração | PR **reescreve** no diff um parecer `REPROVADO` (ou altera um `APROVADO` de outrem); ou força o fallback de disco com `git show` falhando | Conteúdo só do ref alvo; `git show` que falha devolve `null` (candidato descartado); allowlist do PR não isenta o PR | `:108-117,176-182`; E-D3 (0 → 1); sondas S1 (allowlist: 0 → 1; readDoc: 0 → 1) | **OK** — ressalva S5 (cobertura) |
| **R** — Repúdio | Não fica registrado qual ref julgou o PR | Cabeçalho do report traz `Modo`, `Allowlist` (`origin/main:docs/release-paths.txt`) e candidatos com o motivo do descarte | log do run `51885463588` | **OK** |
| **I** — Vazamento | A mudança passa a expor segredo/dado | Diff sem segredo (Gitleaks 0); saída só caminhos/SHAs; sem nova permissão (job `contents: read`, `pull-requests: read`) | Gitleaks 8.30.1 (1 commit, 0 leaks); diff de 4 arquivos | **OK** |
| **D** — Negação de serviço | O scan de pareceres encarece o job | Sem `git diff` no loop local; `ls-tree` + `git show` por doc; `timeout-minutes: 5` inalterado; CI GATE 2 ~7 s de passo (10 s de job) | run `51885463588`; 4/4 testes em 4,5 s | **OK** |
| **E** — Elevação de privilégio | Gate tornar-se bypassável e liberar merge sem revisão | Vetor do fallback fechado nas duas portas (allowlist e readDoc); resíduos mapeados em N3/N4/N5 | sondas S1; E-D/E-D2/E-D3; N3/N5 | **OK** — ressalvas N3/N4/N5 documentadas |

## Não verificado neste range

- **Busca cross-repo real via GitHub API**: o caminho cross-repo não foi alterado pelo delta; o dry-run com mock local passa (PR #25 exit 0; PR #24 exit 1) e o CI do head já executou o lookup real (log do run `51885463588` lista os candidatos de `cms`/`site`; nenhum casou porque o parecer da rodada 1 nunca entrou na `main` do `cms`). O guard real será o `GATE 2` do `#25` depois deste parecer na `main` do `cms`.
- **Head pós-merge** (`origin/main` integrada no `#25`, N2/N3): este parecer cobre só o range congelado `d58c3e9..025d3c0`; o head pós-merge exigirá nova rodada (ou decisão do PO).
- **Re-execução do `GATE 2` no `#25`**: o workflow só roda em eventos de PR e o PR está `CONFLICTING` (N4) — só volta a rodar depois da integração de `origin/main` no branch.
- **`pull_request_target` / definição do workflow do ref base**: fora deste diff (N5/N8; cards `t_9c23e7de`/`t_56f9aaeb`).

## Checklist de merge / release

- [x] Diff do range = 1 commit em `ci/gate2-base-ref-t_3625ab93`; sem `package.json`/lock no delta (o `yaml@2.9.1` devDep vem do `#24` já mergeado, fora deste range).
- [x] `CHANGELOG.md` `[Unreleased]` › `Segurança`: bullet novo (`:16`) + redação do S4 (`:18`); sem bump de versão.
- [x] CI do head `025d3c0` (runs de 02:41 UTC): 5 SUCCESS + `GATE 2` FAIL por design; `GATE 2` fecha com este parecer na `main` do `cms` (para o head `025d3c0`).
- [ ] Merge **squash** na `main` do `schemas` (GATE 2 do PO) — **bloqueado até**: (a) este parecer na `main` do `cms`; (b) `@infra` integrar `origin/main` no `#25` e resolver `CHANGELOG.md` (novo head); (c) nova rodada `@sec` para o head pós-merge (N3) **ou** decisão explícita do PO.
- [x] Rollback: `git revert <squash>` em PR de revert com `Refs #113` (o diff não toca runtime).
- [x] Condições: não aplicar `gate2-exempt`; `#237` fechado como superseded; card `t_d7e513f0` avisado para consolidar a rodada 2.
- [x] Pós-merge: S3 (`t_8fbe4e4c`); S5/S6 (`t_8f639fae`); nova rodada `@sec` do head pós-merge do `#25`.

## Referências

- Card `t_993def9d` (rodada 2) · implementação `t_ccc89f86` (`@infra`) · S5/S6 `t_8f639fae` · S3 `t_8fbe4e4c` · Issue `estudemarxismo/site#113` · PR `estudemarxismo/schemas#25` (head `025d3c0`)
- Rodada 1 (histórico): `docs/reviews/gate2-base-ref-schemas-review.md` no PR `cms#237` (head `d58c3e9`), superseded por este PR
- `scripts/check-gate2-review.mjs` · `docs/runbooks/gate2-review-check.md` · `.github/workflows/gate2-review.yml` · `CHANGELOG.md` · `tests/gate2-self-review-forge.test.ts`
- Ruleset `protege-main` (`id 30040968`): `GATE 2 — parecer @sec` em `required_status_checks`; bypass `OrganizationAdmin`
- Evidência de repro do revisor (scratch, fora do repo): `s1-probe.mjs`, `s1b-readdoc-probe.mjs`, `wt-head`/`wt-prev`/`wt-merge`, `semgrep-head.json`, `semgrep-test.json`, `trivy-head.json`, `sbom-head.cdx.json`
