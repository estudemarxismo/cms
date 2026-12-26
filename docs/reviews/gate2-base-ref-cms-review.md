---
feature: gate2-base-ref-cms
issue: "#113"
pr: "#235"
range: ef307acf299f8569609d91a27e2c5008a51818ee..ff80e078e4ef95936b6ea71c158dcc6f3209630c
head: ff80e078e4ef95936b6ea71c158dcc6f3209630c
reviewed_at: 2026-12-25T23:55:00-03:00
verdict: APROVADO
rounds: 2
risco_efetivo: alto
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
  - achado: "S1 [SUGESTÃO] (rodada 1) — `readDoc`/`loadAllowlist` caíam para o disco (cwd) quando o `git show` do ref alvo falhava"
    commit: ff80e078e4ef95936b6ea71c158dcc6f3209630c
    teste: "probe `rev-235-r2-probe-s1.mjs` (2 vetores sintéticos, `--mode enforce`): A — blob do ref alvo ilegível + parecer APROVADO no cwd: base `ae5b499` exit 0 → head `ff80e07` exit 1 (`sem frontmatter`); B — ref alvo sem `docs/release-paths.txt` + allowlist do PR no cwd: base exit 0 (`Isento — docs-only`) → head exit 1 (`default (docs/release-paths.txt ausente no ref alvo)`)"
  - achado: "S2 [SUGESTÃO] (rodada 1) — faltava o 4º caso E-D3 (REPROVADO→APROVADO reescrito no diff)"
    commit: ff80e078e4ef95936b6ea71c158dcc6f3209630c
    teste: "apps/api/tests/gate2-self-review-forge.test.ts:85-99 (helper `reprovadoDoc`) e :192-216 (caso E-D3) — RED com o script de `ef307ac`: 3 failed | 1 passed (4), E-D3 `expected +0 to be 1`; GREEN no head: 4 passed (4)"
  - achado: "S3b [SUGESTÃO] (rodada 1) — comentário do script citava o parecer `gate2-base-ref`, que não existe no cms (é do site)"
    commit: ff80e078e4ef95936b6ea71c158dcc6f3209630c
    teste: "scripts/check-gate2-review.mjs:14-16 cita `gate2-base-ref-cms` + card `t_3625ab93` + `estudemarxismo/site#113`; grep `gate2-base-ref` no script = só a linha 14"
  - achado: "S3a [SUGESTÃO] (rodada 1) — CHANGELOG dizia 'já corrigida' para PRs ainda abertos e rotulava o dry-run de 'E-D'"
    commit: 81cba09b80c8d91b0fe3f9969dd5291190040a6d
    teste: "commit docs-only pós-review (fora do range congelado; drift só `CHANGELOG.md`, allowlisted): CHANGELOG.md:48 passa a dizer 'Mesma classe tratada em `site` (#124) e em `estudemarxismo/schemas` (PR #25)' e 'Dry-run (forjado só no diff: 0 → 1)'"
  - achado: "S4 [SUGESTÃO] (rodada 1) — commit `ae5b499` citava só o card, não a Issue"
    commit: ff80e078e4ef95936b6ea71c158dcc6f3209630c
    teste: "subject do `ff80e07` cita `estudemarxismo/site#113`; o `ae5b499` permanece como registro histórico (não reescrito — sem force-push)"
---

# Review `@sec` — `gate2-base-ref-cms` — PR #235 (GATE 2 lê o parecer só do ref base)

- **Card:** `t_0a608b1c` (rodada 2) · implementação `t_3625ab93`, follow-up `t_747bc099` (`@infra`) e `t_8facd9cf` (`@documentador`) · **Issue:** `estudemarxismo/site#113` (OPEN; issue cross-repo — o `cms` não tem issue própria desta feature) · **PR:** `estudemarxismo/cms#235` (`main` ← `ci/gate2-base-ref-t_3625ab93`)
- **Head congelado:** `ff80e078e4ef95936b6ea71c158dcc6f3209630c` (`fix(ci): GATE 2 sem fallback para o disco (readDoc/loadAllowlist) + caso E-D3 no teste (S1/S2/S3b, refs t_3625ab93, estudemarxismo/site#113)`)
- **Base / merge-base:** `ef307acf299f8569609d91a27e2c5008a51818ee` (`= origin/main`, ancestral do head; `git merge-tree --write-tree ef307ac ff80e07` = `7f8cf0a8…` = **árvore do próprio head** ⇒ merge limpo, sem drift)
- **Range congelado:** `ef307acf299f8569609d91a27e2c5008a51818ee..ff80e078e4ef95936b6ea71c158dcc6f3209630c` — **2 commits**, 4 arquivos, +252/−20 (rodada 1 `ae5b499` + delta da rodada 2 `ae5b499..ff80e07` — 1 commit, 4 arquivos, **+57/−10**)
- **Revisor:** @sec (AppSec + QA) · **Rodada:** 2 · **Data:** 25/12/2026
- **Veredito:** **`APROVADO`** para o range congelado — 0 `[BLOQUEANTE]`, 0 `[ALTO]`, 0 `[MÉDIO]`, **0 `[SUGESTÃO]` abertas**. Os 4 `[SUGESTÃO]` da rodada 1 estão **fechados**: S1/S2/S3b em `ff80e07`, S3a no docs-only `81cba09`, S4 endereçado no subject de `ff80e07`.
- **Estado do PR no veredito (25/12/2026 23:55 UTC-3):** OPEN, `headRefOid=81cba09b80c8d91b0fe3f9969dd5291190040a6d` — **1 commit docs-only além do head congelado** (`81cba09`: só `CHANGELOG.md`, +1/−1; `git diff --name-only ff80e07..81cba09` = `CHANGELOG.md`), `baseRefOid=ef307acf299f…`, `mergeable=MERGEABLE`, `mergeStateStatus=BLOCKED` **apenas** pelo check obrigatório `GATE 2 — parecer @sec` (run `51882032097`, job `160403391480`: `❌ Sem parecer APROVADO cobrindo este head` · `RESULT: FAIL (exit 1)` — é **este parecer** que o fecha depois de entrar na `main`). Os outros 6 checks no head atual estão verdes (`CI — Estude Marxismo CMS` run `51882031904`: success, inclui `Supply-chain, Lint, Typecheck, Unit & Build`, `Autodoc`, `E2E editorial`; `Security — Scans determinísticos` run `51882031922`: success, Gitleaks/Semgrep/Trivy). **Este parecer cobre `ff80e07` e vale para o head atual `81cba09`**: `ff80e07` é ancestral de `81cba09` e o drift pós-review é só `CHANGELOG.md` (allowlist) — regra de ancestralidade `scripts/check-gate2-review.mjs:187-196`, dry-run em §Checks.

## Resumo executivo

### Rodada 2 — delta `ae5b499..ff80e07` (fechamento de S1/S2/S3b)

O commit `ff80e07` espelha no `cms` o `ba04cc0` do `site` (parecer rodada 2 do `site#124`) e fecha os três `[SUGESTÃO]` de código/docs da rodada 1:

- **S1 fechado — sem fallback para o disco/cwd.** `readDoc` (`scripts/check-gate2-review.mjs:136`) e `loadAllowlist` (`:86`) agora terminam em `?? null`; o import de `node:fs` é só `appendFileSync` (`:39`) — `grep -n "existsSync\|readFileSync" scripts/check-gate2-review.mjs` = **0**; a mensagem da allowlist default passa a dizer `ausente no ref alvo` (`:87`). O runbook ganha a ressalva (`docs/runbooks/gate2-review-check.md:42-43`: "não há fallback para o disco/cwd — se o `git show` do ref alvo falhar, o candidato é descartado") — "a árvore do PR nunca é consultada" passou a ser literalmente verdadeiro.
  - **Prova comportamental (probe `rev-235-r2-probe-s1.mjs`; repositórios git sintéticos, `--mode enforce`, `pr #198`; script da base `ae5b499` × head `ff80e07`):**
    - **A — `readDoc`.** Repo com o blob do parecer no `origin/main` removido do object store (`ls-tree` lista `docs/reviews/x-review.md`; `git show origin/main:docs/reviews/x-review.md` → `bad object`) e o cwd com um parecer `APROVADO` reescrito cobrindo o head do código. Base: **exit 0** (`✅ Parecer APROVADO localizado — docs/reviews/x-review.md (head … é ancestral; drift pós-review docs-only (1 arquivo(s)))`). Head: **exit 1** (`❌ Sem parecer APROVADO cobrindo este head`; candidato `x-review.md — sem frontmatter`).
    - **B — `loadAllowlist`.** Repo em que `origin/main` não tem `docs/release-paths.txt`, e o cwd (árvore do PR) tem um `docs/release-paths.txt` com `scripts/**` e `docs/**` no próprio diff. Base: **exit 0** (`✅ Isento — docs-only (2 arquivo(s) na allowlist origin/main:docs/release-paths.txt)`) — o PR fabricava a própria allowlist. Head: **exit 1** (`❌ Sem parecer APROVADO cobrindo este head`), allowlist `default (docs/release-paths.txt ausente no ref alvo) (docs/**, CHANGELOG.md)`.
- **S2 fechado — 4º caso E-D3 nos testes.** `apps/api/tests/gate2-self-review-forge.test.ts:192-216`: `it('não aceita a reescrita de um parecer REPROVADO→APROVADO feita só no diff do PR (E-D3)')`, com o helper `reprovadoDoc` (`:85-99`); assere `exit 1`, `Sem parecer` e `verdict=REPROVADO` no candidato vindo do ref alvo.
  - **RED (script de `ef307ac` + teste do head, `rev-235-r2-pre`):** `3 failed | 1 passed (4)` — E-D3 sai `expected +0 to be 1` (`:212`). **GREEN (head `ff80e07`):** `4 passed (4)`.
- **S3b fechado — comentário do script.** `scripts/check-gate2-review.mjs:14-16` passa a citar o parecer `gate2-base-ref-cms`, o card `t_3625ab93` e `estudemarxismo/site#113`; `grep -n "gate2-base-ref" scripts/check-gate2-review.mjs` = só a linha 14 (o parecer do `site` não é mais citado).
- **Espelho do `site` `ba04cc0` conferido por bytes.** `diff` do `scripts/check-gate2-review.mjs` de `ff80e07` contra o do `site` `ba04cc0` = **1 hunk** (as 2 linhas do comentário S3b, intencional); removidas essas linhas, `sha256` = `c34b75a3…` nos dois (244 × 245 linhas).
- **S3a fechado no docs-only `81cba09`** (fora do range congelado; drift allowlisted): `CHANGELOG.md:48` troca "Mesma classe já corrigida no `site` (#124) e em `estudemarxismo/schemas`" por "Mesma classe tratada em `site` (#124) e em `estudemarxismo/schemas` (PR #25)" e "Dry-run (E-D)" por "Dry-run (forjado só no diff: 0 → 1)". `site#124` e `schemas#25` seguem OPEN — e o texto novo não afirma merge.
- **S4 endereçado.** O subject de `ff80e07` cita `estudemarxismo/site#113`; o `ae5b499` permanece como está (não reescrito — sem force-push).
- **Escopo cirúrgico do delta:** `git diff --stat ae5b499..ff80e07` = exatamente os 4 arquivos do card (`CHANGELOG.md` +1, `apps/api/tests/gate2-self-review-forge.test.ts` +42, `docs/runbooks/gate2-review-check.md` +2/−1, `scripts/check-gate2-review.mjs` +12/−9). Nada de `package.json`/lock/`.npmrc`/workflow; nenhuma asserção removida (o delta de teste só acrescenta — helper + caso novo).
- **Sem regressão:** suíte 114 arquivos / 962 passed (era 961; +1 = caso E-D3), lint 0 erros / 46 warnings (pré-existentes), typecheck 0, markdownlint 100/0, exports-doc 637/94; scanners iguais à rodada 1 (Semgrep: 1 WARNING pré-existente em `globToRe`, agora `:80`; Gitleaks: `no leaks`; Trivy: 0 CRITICAL/HIGH).

### Rodada 1 — o que o PR entrega (histórico; head `ae5b499`)

O PR fecha a **metade "conteúdo"** da anti-forja do GATE 2 no `cms` (a outra metade — o workflow executar o check a partir do ref base — é o PR irmão #234, `t_37f37a63`): `scripts/check-gate2-review.mjs` deixa de incluir no conjunto de candidatos os `docs/reviews/*-review.md` que existem só no diff do PR (`listReviewDocs().inPr`) e deixa de ler `HEAD_SHA:<path>` (`readDoc(path, preferHead)`). A lista passa a vir **só** de `git ls-tree <TARGET_REF> docs/reviews` (`:126-129`) e o conteúdo **só** de `git show <TARGET_REF>:<path>` (`:131-137`); o loop (`:171`) e a mensagem de render (`:217`) foram ajustados. Antes, um colaborador com push forjava o check obrigatório incluindo um parecer `APROVADO` no próprio diff, com `head:` de um commit anterior do PR (o drift docs-only era aceito pela regra de ancestralidade).

**Reproduzido na rodada 1 (script da base `ef307ac` × script do head `ae5b499`):**

| Cenário | Script da base (`ef307ac`) | Script do head (`ae5b499`) |
| :--- | :--- | :--- |
| Teste novo `apps/api/tests/gate2-self-review-forge.test.ts` (3 casos) | **2 failed · 1 passed** (`expected +0 to be 1` nos dois casos "forjado"; controle positivo `legit` passa) | **3 passed** |
| Caso 1 — parecer forjado só no diff | exit `0` (`✅ Parecer APROVADO localizado — docs/reviews/forged-review.md`) | exit `1` (`❌ Sem parecer APROVADO`) |
| Caso 2 — parecer legítimo já no ref alvo | exit `0` | exit `0` (`✅ … legit-review.md`) |
| Caso 3 — forjado + head ancestral (drift docs-only) | exit `0` | exit `1` |
| **E-D3 (analogia do site) — base tem parecer `REPROVADO`, PR reescreve para `APROVADO` no diff cobrindo o head** | **exit `0`** (`Parecer APROVADO localizado — rewrite-review.md (head … é ancestral; drift pós-review docs-only (1 arquivo(s)))`) | **exit `1`** (`verdict=REPROVADO` no candidato vindo do ref alvo) |

O caso legítimo continua passando, e o fluxo real do PR confirma o novo comportamento: o job `GATE 2` de `#235` (`run 51874257452`) listou os pareceres de `origin/main` e recusou todos por `pr=#N ≠ #235` — nenhum candidato veio do diff. Achados da rodada 1: 4 `[SUGESTÃO]` (S1, S2, S3a/S3b, S4), tabela em §Rodadas.

## Escopo do diff (delta da rodada 2: 1 commit, 4 arquivos, +57/−10)

| Arquivo | Δ (delta) | O que muda |
| :--- | :--- | :--- |
| `scripts/check-gate2-review.mjs` | +12/−9 | comentário anti-forja cita `gate2-base-ref-cms` + card + `site#113` (`:14-16`); import `node:fs` só `appendFileSync` (`:39`); `loadAllowlist` sem fallback (`?? null`, `:86`; default "ausente no ref alvo", `:87`); `readDoc` sem fallback (`?? null`, `:136`); comentários das duas funções reescritos (`:84-85`, `:132-135`) |
| `apps/api/tests/gate2-self-review-forge.test.ts` | +42 | helper `reprovadoDoc` (`:85-99`) + 4º caso E-D3 (`:192-216`) |
| `docs/runbooks/gate2-review-check.md` | +2/−1 | ressalva do fallback (`:42-43`: "não há fallback para o disco/cwd — se o `git show` do ref alvo falhar, o candidato é descartado") |
| `CHANGELOG.md` | +1 | `[Unreleased]` › `### Segurança` (`:49`): bullet da S1/S2/S3b |

**Escopo cirúrgico:** `git diff --name-only ae5b499..ff80e07` = exatamente os 4 arquivos do card `t_747bc099`; cumulativo `ef307ac..ff80e07` = os mesmos 4 arquivos (+252/−20, 2 commits); nenhuma remoção silenciosa; nenhum `|` de tabela fora do lugar; sem dependência nova.

## Contrato × card `t_0a608b1c` (rodada 2)

| Pede | Verificado no head `ff80e07` | Situação |
| :--- | :--- | :--- |
| S1 — `readDoc`/`loadAllowlist` sem fallback para o cwd (`?? null` nos dois pontos); `node:fs` só `appendFileSync` | `scripts/check-gate2-review.mjs:86`, `:136`, `:39`; grep `existsSync`/`readFileSync` = 0; probe A e B: base `ae5b499` exit 0 → head exit 1 | OK — reproduzido |
| S1 — runbook com a ressalva do fallback | `docs/runbooks/gate2-review-check.md:42-43` | OK |
| S2 — 4º caso E-D3 + helper `reprovadoDoc` | `apps/api/tests/gate2-self-review-forge.test.ts:85-99`, `:192-216`; RED `ef307ac` 3 failed/1 passed; GREEN head 4 passed | OK — reproduzido |
| S3b — comentário do script com `gate2-base-ref-cms` + card `t_3625ab93` + `estudemarxismo/site#113` | `scripts/check-gate2-review.mjs:14-16`; grep `gate2-base-ref` = 1 ocorrência (linha 14) | OK |
| CHANGELOG — nova linha na seção `### Segurança` (`[Unreleased]`) | `CHANGELOG.md:49` (head `ff80e07`), +1 linha | OK |
| Sem regressão (suíte, lint, typecheck, markdownlint, scanners) | §Checks | OK |
| Parecer por PR docs-only validado no GATE 2 do #235 (head congelado e head atual) | este arquivo (`pr: "#235"`, `head: ff80e07…`) + linha em `docs/reviews/README.md`; dry-run do parser em `--target HEAD` antes do push | OK |

## Checks determinísticos

Ambiente do revisor: Windows 11 (Git Bash), `git 2.56.1.windows.1`, `node v26.15.1`, `npm 11.6.2`. Worktrees descartáveis em `sec/cache/scratch`: `rev-235-r2` (head `ff80e07`, detached, `git status --short` = 0 linhas), `rev-235-r2-pre` (`git archive ef307ac` + o teste do head), `rev-235-docs` (este parecer, branch `docs/reviews-gate2-base-ref-cms-t_1ee3f4e2` sobre `origin/main` `ef307ac`, PR #238 atualizado no lugar). `node_modules` de `rev-235-r2` e `rev-235-r2-pre` = junction do worktree `t_37f37a63/wt-cms` (agora em `6e15f60`; `git diff 9115fc5..ff80e07 -- package.json package-lock.json .npmrc apps/*/package.json` = vazio; junction verificada com `fs.lstatSync().isSymbolicLink() = true`). Probe S1 em `sec/cache/scratch/rev-235-r2-probe-s1.mjs`; diff do script vs site em `rev-235-r2-script-diff.txt`; relatórios em `sec/cache/scratch/rev-235-r2-{semgrep,trivy}.json`.

### Rodada 2 — head `ff80e07` (range `ef307ac..ff80e07`, delta `ae5b499..ff80e07`)

| Check | Comando · versão | Saída (exit · contagem) | SHA |
| :--- | :--- | :--- | :--- |
| Escopo do delta | `git diff --stat ae5b499..ff80e07`; `git log --oneline ae5b499..ff80e07` | exit 0 · **1 commit · 4 arquivos · +57/−10** | `ff80e07` |
| Escopo cumulativo | `git diff --stat ef307ac..ff80e07` | exit 0 · **2 commits · 4 arquivos · +252/−20** | `ff80e07` |
| Base ancestral / merge-tree | `git merge-tree --write-tree ef307ac ff80e07` = `7f8cf0a8…` = `ff80e07^{tree}`; `git merge-tree --write-tree ef307ac 81cba09` = `0e576282…` = `81cba09^{tree}` | exit 0 · merge limpo nos dois | `ef307ac` |
| Teste E-D3 (head) | `npx vitest run apps/api/tests/gate2-self-review-forge.test.ts` · vitest 4.1.12 | exit 0 · **4 passed (4)** | `ff80e07` |
| Teste E-D3 contra a base | teste do head em `rev-235-r2-pre` (`git archive ef307ac`) | exit 1 · **3 failed / 1 passed (4)** — E-D3 `expected +0 to be 1` (`:212`) | `ef307ac` |
| Probe S1-A (`readDoc`: blob do ref alvo ilegível + parecer `APROVADO` no cwd) | `node rev-235-r2-probe-s1.mjs` (repo sintético, `--mode enforce`, `pr #198`) | **base `ae5b499` exit 0** (`✅ Parecer APROVADO localizado … drift pós-review docs-only (1 arquivo(s))`) × **head `ff80e07` exit 1** (`❌ Sem parecer…`; `sem frontmatter`) | `ae5b499` × `ff80e07` |
| Probe S1-B (`loadAllowlist`: ref alvo sem `release-paths.txt` + allowlist do PR no cwd) | idem | **base exit 0** (`✅ Isento — docs-only (2 arquivo(s) na allowlist origin/main:docs/release-paths.txt)`, `scripts/**, docs/**`) × **head exit 1** (`default (docs/release-paths.txt ausente no ref alvo) (docs/**, CHANGELOG.md)`) | `ae5b499` × `ff80e07` |
| Testes (suíte) | `VITEST_MAX_WORKERS=4 npm test` · vitest 4.1.12 | exit 0 · **114 arquivos / 962 passed** (51,89 s) | `ff80e07` |
| Lint | `npm run lint` · eslint 9.39.5 | exit 0 · **0 erros / 46 warnings** `complexity` (pré-existentes) | `ff80e07` |
| Typecheck | `npm run typecheck` (api + web) · tsc 5.9.3 | exit 0 | `ff80e07` |
| Markdown | `npm run lint:md` · markdownlint-cli2 0.24.2 | exit 0 · **100 arquivos · 0 issues** | `ff80e07` |
| TSDoc dos exports | `npm run check:exports-doc` | exit 0 · **637 exports / 94 arquivos** | `ff80e07` |
| Semgrep (local) | `semgrep scan --config p/default --config p/secrets --config p/owasp-top-ten --config p/typescript --metrics=off --json` nos 2 arquivos de código do delta · 1.190.0 | exit 0 · **214 regras / 2 arquivos / 1 finding WARNING / 0 errors** — `javascript.lang.security.audit.detect-non-literal-regexp` em `scripts/check-gate2-review.mjs:80` (`globToRe`), **pré-existente** (mesmo 1 finding na rodada 1, `:79`) | `ff80e07` |
| Gitleaks | `gitleaks detect --source . --config .gitleaks.toml --redact --no-banner --log-opts=ae5b499..ff80e07 --exit-code 1` · 8.30.1 | exit 0 · **1 commit · ~3,88 KB · no leaks found**; também `--log-opts=ae5b499..81cba09` → **2 commits · ~5,12 KB · no leaks found** | `ff80e07` / `81cba09` |
| Trivy | `trivy fs --scanners vuln,secret,misconfig --severity CRITICAL,HIGH --exit-code 1 --format json` · 0.77.0 | exit 0 · **0 CRITICAL/HIGH** · `Results`: `package-lock.json` npm (0 vulns) + `Dockerfile` (0 misconfig) | `ff80e07` |
| Script × `site` `ba04cc0` | `diff -u` dos dois scripts; `sha256` após remover as linhas do comentário S3b | **1 hunk** (comentário S3b, 1→2 linhas); sha256 normalizado `c34b75a3…` idêntico (244 × 245 linhas) | `ff80e07` |
| CI no head atual (`81cba09`) | `gh pr checks 235` | **6 pass** (`Supply-chain, Lint, Typecheck, Unit & Build`; `Autodoc`; `E2E editorial`; `Gitleaks`; `Semgrep`; `Trivy`) + **1 fail por design** (`GATE 2 — parecer @sec`, run `51882032097`, job `160403391480`) | `81cba09` |
| GATE 2 do PR (antes deste parecer) | `gh run view 51882032097 --log-failed` | `❌ Sem parecer APROVADO cobrindo este head` · head `81cba09` · `Modo: enforce` · allowlist `origin/main:docs/release-paths.txt (docs/**, CHANGELOG.md)` · candidatos de `origin/main` recusados por `pr ≠ #235` | `81cba09` |
| Dry-run do parser (este parecer) | `node scripts/check-gate2-review.mjs --repo estudemarxismo/cms --pr 235 --base ef307ac --head 81cba09 --author opedropontes --mode enforce --target <HEAD deste branch>` e idem com `--head ff80e07` | exit 0 · `✅ Parecer APROVADO localizado — docs/reviews/gate2-base-ref-cms-review.md (head ff80e07e4ef9 é ancestral; drift pós-review docs-only (1 arquivo(s)))`; com `--head ff80e07` → `head ff80e078e4ef = head do PR` | commit deste parecer |
| Merge-tree #234 × #235 | `git merge-tree --write-tree 6e15f60 81cba09` (head atual do #234) | **CONFLICT (content) em `CHANGELOG.md`** (`1562b65c…`); `docs/runbooks/gate2-review-check.md` auto-mergeia limpo — condição C2 | `6e15f60` × `81cba09` |

**Leitura dos checks:** o delta não altera dependência, lockfile, workflow ou permissão; o único achado de scanner é o WARNING pré-existente do Semgrep (regex construída da allowlist de `origin/main`), fora do diff; o CI do head atual (`81cba09`) está 6/7 verde, com o `GATE 2` vermelho por design até este parecer entrar na `main`.

### Rodada 1 — head `ae5b499` (histórico)

| Check | Comando · versão | Saída (exit · contagem) | SHA |
| :--- | :--- | :--- | :--- |
| Escopo do diff | `git diff --stat ef307ac..ae5b499`; `git log --oneline ef307ac..ae5b499` | exit 0 · **1 commit · 4 arquivos · +200/−15** | `ae5b499` |
| Base ancestral / merge-tree | `git merge-tree --write-tree ef307ac ae5b499` | exit 0 · tree `2676ef79…` = `ae5b499^{tree}` (merge limpo) | `ef307ac` |
| Testes (suíte) | `VITEST_MAX_WORKERS=4 npm test` · vitest 4.1.12 | exit 0 · **114 arquivos / 961 passed** (52,73 s; repetido) | `ae5b499` |
| Teste novo (head) | `npx vitest run apps/api/tests/gate2-self-review-forge.test.ts` | exit 0 · **3 passed** | `ae5b499` |
| Teste novo contra a base | mesmo arquivo copiado para `rev-235-pre` (`ef307ac`) | exit 1 · **2 failed / 1 passed** (`expected +0 to be 1`) | `ef307ac` |
| Probe E-D3 (antigo × novo) | `node rev-235-ed3-probe.cjs` (fixture própria, `--mode enforce`, `pr #198`) | **antigo exit 0 × novo exit 1** (`verdict=REPROVADO`) | `ef307ac` × `ae5b499` |
| Lint | `npm run lint` · eslint 9.39.5 | exit 0 · **0 erros / 46 warnings** (pré-existentes) | `ae5b499` |
| Typecheck | `npm run typecheck` (api + web) · tsc 5.9.3 | exit 0 | `ae5b499` |
| Markdown | `npm run lint:md` · markdownlint-cli2 0.24.2 | exit 0 · **100 arquivos · 0 issues** | `ae5b499` |
| TSDoc dos exports | `npm run check:exports-doc` | exit 0 · **637 exports / 94 arquivos** | `ae5b499` |
| Semgrep (local) | `semgrep scan` (4 configs) nos 2 arquivos de código · 1.190.0 | exit 0 · **214 regras / 2 arquivos / 1 finding WARNING / 0 errors** — `detect-non-literal-regexp` em `scripts/check-gate2-review.mjs:79` (`globToRe`), pré-existente | `ae5b499` |
| Gitleaks | `gitleaks detect --log-opts=ef307ac..ae5b499 --exit-code 1` · 8.30.1 | exit 0 · **1 commit · ~9,56 KB · no leaks found** | `ae5b499` |
| Trivy | `trivy fs --scanners vuln,secret,misconfig --severity CRITICAL,HIGH --exit-code 1 --format json` · 0.77.0 | exit 0 · **0 CRITICAL/HIGH** · `package-lock.json` npm + `Dockerfile` config; SBOM 96 componentes | `ae5b499` |
| CI no head | `gh pr checks 235` · `gh run view 51874257464` | **6 pass** (`Supply-chain…` attempt 2; `Autodoc`; `E2E editorial`; `Gitleaks`; `Semgrep`; `Trivy`) + **1 fail por design** (`GATE 2`, run `51874257452`) | `ae5b499` |
| Flake do CI (attempt 1) | `gh run view 51874257464 --log-failed`; `gh run rerun 51874257464 --failed` | attempt 1: `apps/web/tests/sidebar.test.tsx:90` — 1 failed / 960 passed; rerun attempt 2 = success no mesmo SHA; local 3/3 + suíte 2× 114/961 ⇒ **flake**, fora do diff | `ae5b499` |
| GATE 2 do PR (antes deste parecer) | job `160378422615` (run `51874257452`) | `❌ Sem parecer APROVADO cobrindo este head` · `Modo: enforce` · candidatos de `origin/main` recusados por `pr ≠ #235` | `ae5b499` |
| Merge-tree #234 × #235 | `git merge-tree --write-tree 9115fc5 ae5b499` | **CONFLICT (content) em `CHANGELOG.md`** (`cb8783b`) — condição C2 | `9115fc5` |

## Rodadas

### Rodada 1 — 2026-12-25 — `APROVADO` · 0 `[BLOQUEANTE]` · 0 `[ALTO]` · 0 `[MÉDIO]` · 4 `[SUGESTÃO]`

| # | Severidade | Local (`Arquivo:linha`, head `ae5b499`) | Achado | Evidência |
| :--- | :--- | :--- | :--- | :--- |
| S1 | `[SUGESTÃO]` | `scripts/check-gate2-review.mjs:133` e `:84`; `docs/runbooks/gate2-review-check.md:41-42` | `readDoc` e `loadAllowlist` **mantêm o fallback para o disco (cwd)** (`?? (existsSync(…) ? readFileSync(…) : null)`) enquanto o runbook diz que "a árvore do PR nunca é consultada". Classe já fechada no `site` (`ba04cc0`, card `t_1f386a0d`) e não espelhada aqui. Não explorável no CI daquele momento (clone completo; `origin/main` tem `docs/release-paths.txt`; ref ausente derruba `ls-tree`+`show` juntos). | `grep -n existsSync scripts/check-gate2-review.mjs` → `:84`, `:133`; `import { existsSync, readFileSync, appendFileSync }` (`:38`) |
| S2 | `[SUGESTÃO]` | `apps/api/tests/gate2-self-review-forge.test.ts` (3 casos; falta o 4º) | Falta teste automatizado do gatilho **E-D3** (base com parecer `REPROVADO`, PR reescreve para `APROVADO` no diff cobrindo o head). O fix cobre (probe: base `0` → head `1`), mas não há regressão automatizada; o site tem o 4º caso (`tests/unit/gate2-self-review-forge.test.ts:191-215`, `ba04cc0`). | `node rev-235-ed3-probe.cjs` → `RESULT: antigo=0 novo=1`; grep de `it(` = 3 casos |
| S3 | `[SUGESTÃO]` | `CHANGELOG.md:48`; `scripts/check-gate2-review.mjs:14` | Precisão documental: (a) CHANGELOG diz "Mesma classe já corrigida no `site` (#124) e em `estudemarxismo/schemas`" com **os dois PRs abertos** (`site#124` OPEN `beb7db9`; `schemas#25` OPEN `d58c3e9`; `main` do schemas ainda com `inPr`); (b) o mesmo bullet rotula o dry-run de "(E-D)", que no `cms` nomeia outro cenário; (c) o comentário do script cita "P1 do parecer `gate2-base-ref`", parecer que não existe em `docs/reviews/` do `cms` (é do `site`). | `gh pr view 124/25 --json state`; `gh api repos/estudemarxismo/schemas/contents/scripts/check-gate2-review.mjs?ref=main` (4× `inPr`); `grep -rn "gate2-base-ref" docs/reviews/` = 0 |
| S4 | `[SUGESTÃO]` | commit `ae5b499` | O commit cita só o card (`refs t_3625ab93`), não a Issue `estudemarxismo/site#113` (regra do PO "Issue referenciada no commit"); mesma classe do S2 do parecer do #234. | `git log --format=%s ae5b499`; `gh issue view 113 -R estudemarxismo/site` = OPEN |

**Situação após a rodada 2:** S1, S2 e S3b fechados em `ff80e07`; S3a fechado em `81cba09` (docs-only, drift allowlisted); S4 endereçado no subject de `ff80e07` (o `ae5b499` fica como registro histórico).

**Nada disso bloqueava (rodada 1):** o defeito de auto-parecer estava fechado (forjado no diff: `0` → `1`; legítimo: `0`; forjado + ancestral: `0` → `1`; E-D3: `0` → `1`), com o fluxo legítimo preservado; sem segredo, sem dado pessoal, sem regressão; `readDoc`/`loadAllowlist` eram defesa em profundidade e precisão documental.

**Detalhe do S1 (rodada 1):** a chave era `tryGit(['show', `${TARGET_REF}:${path}`]) ?? (existsSync(path) ? readFileSync(path, 'utf8') : null)`. Os `path` vêm de `git ls-tree TARGET_REF docs/reviews`, ou seja, existem na árvore do ref alvo; no job do GATE 2 o checkout tem `fetch-depth: 0` e `GATE2_TARGET_REF=origin/main`, então o fallback exigia um objeto ilegível no ref alvo. Ficou como `[SUGESTÃO]` (defesa em profundidade) e virou o card `t_747bc099`.

**Detalhe do S2 (rodada 1):** o cenário E-D3 era o único que a remoção de `preferHead` protegia sem estar coberto por teste: no script da base `readDoc(path, docs.inPr.includes(path))` lia `HEAD_SHA:<path>` e aceitava a reescrita `REPROVADO`→`APROVADO`; no head lê `origin/main:<path>` e recusa (`verdict=REPROVADO`). O caso entrou no `site` em `ba04cc0` e agora no `cms` em `ff80e07`.

**Detalhe do S3 (rodada 1):** o bullet do CHANGELOG é o registro público da correção; descrever PR aberto como "já corrigida" e reusar um rótulo de cenário de outro parecer são nits de documentação. O item (c) estava no script (`:14`) e exigiu o commit `ff80e07`; os itens (a) e (b) entraram pelo docs-only `81cba09`. Cards: `t_747bc099` (infra: S1/S2/S3b) e `t_8facd9cf` (documentador: S3a).

### Rodada 2 — 2026-12-25 — `APROVADO` · 0 `[BLOQUEANTE]` · 0 `[ALTO]` · 0 `[MÉDIO]` · 0 `[SUGESTÃO]`

Re-review do delta `ae5b499..ff80e07` (head `ff80e07`, range `ef307ac..ff80e07`) — lente de execução: além da leitura do diff, o teste E-D3 foi rodado no head e contra o script pré-fix (`ef307ac`), os dois vetores da S1 foram provados por probe com o script antigo e o novo, e os scanners foram re-executados por mim.

| # | Severidade | Local (`Arquivo:linha`, head `ff80e07`) | Antes (rodada 1, head `ae5b499`) | Depois (verificado no head `ff80e07`) |
| :--- | :--- | :--- | :--- | :--- |
| S1 | `[SUGESTÃO]` | `scripts/check-gate2-review.mjs:86`, `:136`, `:39`; `docs/runbooks/gate2-review-check.md:42-43` | `readDoc` (`:133`) e `loadAllowlist` (`:84`) caíam para o cwd (`existsSync`/`readFileSync`) quando `git show` do ref alvo falhava; `import { existsSync, readFileSync, appendFileSync }` (`:38`); runbook afirmava "a árvore do PR nunca é consultada" sem ressalva | `?? null` nos dois pontos (`:86`, `:136`); import só `appendFileSync` (`:39`); runbook com a ressalva (`:42-43`). **Probe:** A (`readDoc`, blob do ref alvo ilegível + APROVADO no cwd) base exit 0 → head exit 1; B (`loadAllowlist`, ref alvo sem allowlist + allowlist do PR no cwd) base exit 0 (`Isento — docs-only`) → head exit 1 (`default … ausente no ref alvo`); grep `existsSync`/`readFileSync` = 0 |
| S2 | `[SUGESTÃO]` | `apps/api/tests/gate2-self-review-forge.test.ts:85-99`, `:192-216` | 3 casos; sem o gatilho E-D3 (reescrita `REPROVADO`→`APROVADO` no diff) | 4º caso E-D3 + helper `reprovadoDoc`; assere `exit 1`, `Sem parecer`, `verdict=REPROVADO`. **RED** com o script de `ef307ac` + teste do head: 3 failed / 1 passed (4) — E-D3 `expected +0 to be 1`; **GREEN** no head: 4 passed (4); suíte 114/962 (era 961) |
| S3b | `[SUGESTÃO]` | `scripts/check-gate2-review.mjs:14-16` | comentário citava "P1 do parecer `gate2-base-ref`" (parecer do `site`, inexistente no `cms`) | comentário cita `gate2-base-ref-cms`, card `t_3625ab93` e `estudemarxismo/site#113`; grep `gate2-base-ref` = só `:14`; script byte-idêntico ao do `site` `ba04cc0` fora esse comentário (sha normalizado `c34b75a3…`) |
| S3a | `[SUGESTÃO]` | `CHANGELOG.md:48` (head `81cba09`) | "Mesma classe já corrigida no `site` (#124) e em `estudemarxismo/schemas`" (ambos OPEN) e "Dry-run (E-D)" | commit docs-only `81cba09` (fora do range congelado; drift só `CHANGELOG.md`, allowlisted): "Mesma classe tratada em `site` (#124) e em `estudemarxismo/schemas` (PR #25)" e "Dry-run (forjado só no diff: 0 → 1)"; `site#124` e `schemas#25` seguem OPEN e o texto não afirma merge |
| S4 | `[SUGESTÃO]` | subject de `ff80e07` | commit `ae5b499` citava só o card | subject de `ff80e07` cita `estudemarxismo/site#113`; `ae5b499` permanece (histórico, sem force-push) |

**Nenhum achado novo** (`[BLOQUEANTE]`, `[ALTO]`, `[MÉDIO]` ou `[SUGESTÃO]`) no delta.

## Fechados

| # | Severidade | Descrição | Commit | Verificação |
| :--- | :--- | :--- | :--- | :--- |
| S1 | `[SUGESTÃO]` | `readDoc`/`loadAllowlist` caíam para o disco/cwd quando o `git show` do ref alvo falhava | `ff80e07` | probe A e B (base `ae5b499` exit 0 → head exit 1); grep `existsSync`/`readFileSync` = 0; runbook `:42-43` |
| S2 | `[SUGESTÃO]` | faltava o 4º caso E-D3 | `ff80e07` | `gate2-self-review-forge.test.ts:192-216`; RED 3 failed/1 passed em `ef307ac` → GREEN 4 passed no head |
| S3b | `[SUGESTÃO]` | comentário do script citava o parecer `gate2-base-ref` do `site` | `ff80e07` | `scripts/check-gate2-review.mjs:14-16`; grep = 1 ocorrência (`gate2-base-ref-cms`) |
| S3a | `[SUGESTÃO]` | CHANGELOG: "já corrigida" para PRs abertos + rótulo "E-D" | `81cba09` | docs-only pós-review (drift allowlisted); `CHANGELOG.md:48` |
| S4 | `[SUGESTÃO]` | commit `ae5b499` não citava a Issue | `ff80e07` | subject de `ff80e07` cita `estudemarxismo/site#113` |

## Pendências

`Nenhuma pendência aberta` — os 4 achados da rodada 1 estão fechados (S1/S2/S3b em `ff80e07`; S3a em `81cba09`; S4 no subject de `ff80e07`).

## Condições de merge / fora do diff

| # | Item | Situação | Evidência |
| :--- | :--- | :--- | :--- |
| C1 | PR irmão **#234** (workflow executa o check do ref base) segue **aberto** (head `6e15f60`; rodada 2 do parecer do #234 no card `t_8d6ec4eb`) — enquanto não entra, o job ainda roda o `scripts/check-gate2-review.mjs` da árvore do PR | Fora do range (classe do `t_37f37a63`) | `gh pr view 234 --json state,headRefOid`; `gate2-review.yml` da `main` ainda com `run: node scripts/check-gate2-review.mjs` |
| C2 | **#234 × #235 conflitam em `CHANGELOG.md`** | Resolver no PR que entrar por último (manter as duas entradas de `[Unreleased] › Segurança`); o runbook auto-mergeia | `git merge-tree --write-tree 6e15f60 81cba09` → `CONFLICT (content) em CHANGELOG.md` (`1562b65c…`); runbook auto-mergeia limpo |
| C3 | Depois deste parecer na `main` (PR docs-only #238), **re-disparar o `GATE 2` do #235** (`edited`/rerun) | O check só roda em evento de PR; sem novo push no #235 o parecer vale pelo mesmo `head ff80e07` (e pelo head atual `81cba09` via ancestralidade + drift docs-only) | `gate2-review.yml` `on: pull_request: types: [opened, synchronize, reopened, ready_for_review, labeled, unlabeled, edited]` |
| C4 | Follow-up docs-only no #235 (S3a `81cba09`) não invalida este parecer | `CHANGELOG.md`/`docs/**` estão na allowlist ⇒ drift docs-only aceito; qualquer commit em `scripts/**`/testes exigiria **nova rodada** | `docs/release-paths.txt`; regra de ancestralidade em `scripts/check-gate2-review.mjs:187-196` |

## LGPD

| # | Item | Resultado | Evidência / motivo do N/A |
| :--- | :--- | :--- | :--- |
| 1 | Base legal e finalidade | `N/A` | Sem tratamento novo de dado pessoal: diff é CI/CD (script de gate, teste, runbook, CHANGELOG). |
| 2 | Minimização | `N/A` | Nenhum dado coletado/armazenado; o script lê apenas metadados git (`ls-tree`/`show`/`merge-base`/`diff`). |
| 3 | PII em logs/URLs | `OK` | A saída do gate lista caminhos `docs/reviews/*-review.md` e short SHAs; `GITHUB_STEP_SUMMARY` sem nome/e-mail/token. O delta não adiciona `console.*` nem log. |
| 4 | Dado de menor | `N/A` | `sem coleta de dado de menor no portal` — inalterado. |
| 5 | Retenção e descarte | `OK` | Fixtures do teste são `mkdtempSync(tmpdir(), 'gate2-forge-')` + `rmSync` no `afterAll` (fora do repo); probes do revisor (rodada 1 `rev-235-ed3-probe.cjs`; rodada 2 `rev-235-r2-probe-s1.mjs`) em repos sintéticos de `tmpdir()` removidos no fim do script. |
| 6 | Direitos do titular | `N/A` | Nenhum dado pessoal novo; direitos inalterados. |
| 7 | Fixtures e ambientes não-produção | `OK` | Repos sintéticos com identidade `user.email=t@t.test` (TLD `.test`), `pr #198` fictício; nenhum dado real. |

## STRIDE

`risco_efetivo: alto` (endurecimento de gate obrigatório que governa o merge na `main`; mudança de segurança/CI, sem spec).

| Categoria | Ameaça | Mitigação verificada | Evidência (`path:line`) / teste | Situação |
| :--- | :--- | :--- | :--- | :--- |
| **S** — Falsificação (Spoofing) | Colaborador com push forja um parecer `APROVADO` no diff do próprio PR para o check obrigatório ficar verde sem review | Parecer procurado só no ref alvo (`ls-tree` + `show` de `TARGET_REF`); `inPr`/`preferHead` removidos | `scripts/check-gate2-review.mjs:126-137,171`; teste `gate2-self-review-forge.test.ts:130-149`, `:173-190`, `:192-216` (`exit 1` nos 3 casos negativos); RED base 3 failed; probe S1-A | **OK** (fechado) |
| **T** — Adulteração (Tampering) | Reescrever no diff um parecer `REPROVADO` já existente para `APROVADO`; ou adulterar o allowlist | Leitura sempre de `TARGET_REF:path`, sem fallback para o disco/cwd; allowlist só de `show TARGET_REF:docs/release-paths.txt` (default se ausente) | teste E-D3 (`:192-216`, `verdict=REPROVADO`); probe S1-A e S1-B (base 0 → head 1); `loadAllowlist` `:83-92`; `readDoc` `:131-137` | **OK** (fechado na rodada 2) |
| **R** — Repúdio (Repudiation) | Forja sem rastro de quem aprovou | O parecer exige `pr:` e `head`/`range` de SHAs reais; a saída do job lista os candidatos recusados | job `160403391480` (candidatos com `pr=#N ≠ #235`); `scripts/check-gate2-review.mjs:174-198` | **OK** |
| **I** — Vazamento de dados (Information disclosure) | Saída do gate vazar dado pessoal | Só caminhos de docs e SHAs; sem PII no diff/teste | §LGPD #3; grep do delta por e-mail/token = nenhum (gitleaks 0) | **OK** |
| **D** — Negação de serviço | Ref alvo ausente derrubar o gate em aberto (fail-open) ou travar o merge | Ref ausente ⇒ `ls-tree` vazio ⇒ `❌ Sem parecer` (`exit 1` em `enforce`); `git show` que falha ⇒ candidato descartado (sem fallback) | job `160403391480`; `listReviewDocs()` `:126-129`; probe S1-A (head exit 1, `sem frontmatter`); `render` `:224` | **OK** (fail-closed) |
| **E** — Elevação de privilégio | PR de código sem parecer passar pelo gate | Regra de ancestralidade só aceita `head` ancestral com drift allowlisted e `pr:` igual; o PR irmão #234 fecha a execução do script do PR (C1) | teste caso 3 (`:173-190`); `:187-196`; probe S1-B (allowlist do PR não vale); #234 aberto | **OK** — C1 é condição de completude (fora do range) |

## Roteiro de validação (manual — após o merge de #238 na `main`)

1. `gh pr view 238 --json state,mergedAt` → `state: MERGED` (parecer na `main`; branch do #235 continua em `81cba09`).
2. `gh pr edit 235 --title "$(gh pr view 235 --json title --jq .title) "` (ou reabrir/editar o corpo) para disparar `edited`, ou `gh run rerun 51882032097` → o job `GATE 2 — parecer @sec` re-executa na `main` atualizada.
3. `gh pr checks 235` → `GATE 2 — parecer @sec  pass`; a saída do job mostra `✅ Parecer APROVADO localizado — docs/reviews/gate2-base-ref-cms-review.md (head ff80e07e4ef9 é ancestral; drift pós-review docs-only (1 arquivo(s)))` (ou `head ff80e078e4ef = head do PR` se o check rodar sobre `ff80e07`).
4. Antes do merge do #235: confirmar que o #234 (C1) entrou e que a resolução do conflito de `CHANGELOG.md` (C2) preservou as entradas dos dois PRs.

## Referências

- [`docs/reviews/README.md`](./README.md) — índice e convenção.
- `docs/runbooks/gate2-review-check.md` — comportamento do gate (§O que o check verifica, `:36-43`).
- `scripts/check-gate2-review.mjs` — implementação no head `ff80e07` (245 linhas).
- Parecer rodada 1 (histórico neste arquivo, §Rodada 1) — head `ae5b499`; parecer anterior do `site#124` rodada 2 (`ba04cc0`, card `t_1f386a0d`).
