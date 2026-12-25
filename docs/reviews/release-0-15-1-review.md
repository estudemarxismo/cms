---
feature: release-0-15-1
issue: "#198"
pr: "#228"
range: 96b5e96dbf5db545c756f45f45fe30c691b95dfa..84cf665a4888185f43923880c2c678f3a435e7f1
head: 84cf665a4888185f43923880c2c678f3a435e7f1
reviewed_at: 2026-12-25T13:55:00-03:00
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
  - achado: "Escopo do release 0.15.1 — promoção [Unreleased] → [0.15.1] + bump 0.15.0 → 0.15.1 (follow-ups A8/A9/A10/A12/A13 do parecer redesign-shell-dashboard; já na main pelos PRs #209, #211, #212, #214 e #226)"
    commit: 84cf665a4888185f43923880c2c678f3a435e7f1
    teste: "release_0151_check.py 34/34 PASS (3 manifests, lock = só 4 campos version, bloco do CHANGELOG 5097 bytes byte-idêntico, docs/README L121, version.test 7 literais) + apps/api/tests/version.test.ts 9 passed no head e 3 failed / 6 passed com o teste da base (controle negativo)"
---

# Review — release-0-15-1 (PR #228: promoção `[Unreleased]` → `[0.15.1]` + bump `0.15.0 → 0.15.1`)

- **Spec:** `N/A` (release de manutenção — escopo = follow-ups A8/A9/A10/A12/A13 do parecer `docs/reviews/redesign-shell-dashboard-review.md`, já na `main`) · **UX:** `N/A` · **ADR:** `N/A`
- **Issue:** `#198` (pai; não usa `Closes`) · **PR:** `#228` (`main` ← `docs/release-0-15-1`, head `84cf665a`)
- **Range congelado:** `96b5e96dbf5db545c756f45f45fe30c691b95dfa..84cf665a4888185f43923880c2c678f3a435e7f1` (**1 commit**, 7 arquivos, +21/−18; `merge-base(origin/main, 84cf665) = 96b5e96 = origin/main`; commit cita `#198`; precedentes `aa54cbf` (#208, promoção 0.15.0) e `96d3588` (#205, 0.14.0))
- **Revisor:** @sec · **Rodada:** 1 · **Data:** 25/12/2026
- **Veredito:** **APROVADO** para o range `96b5e96..84cf665`. Abertos: **0 `[BLOQUEANTE]`**, **0 `[ALTO]`**, **0 `[MÉDIO]`**, **0 `[SUGESTÃO]`**.
- **Estado do PR no veredito:** head `84cf665a4888185f43923880c2c678f3a435e7f1`, base `96b5e96dbf5db545c756f45f45fe30c691b95dfa`, OPEN, `mergeable=MERGEABLE`, `mergeStateStatus=BLOCKED` **apenas** pelo check obrigatório `GATE 2 — parecer @sec` (`failure`: "Sem parecer APROVADO cobrindo este head" — todos os candidatos são de outros PRs ou `verdict=REPROVADO`). O ruleset `protege-main` exige os 7 contextos (Supply-chain/Lint/Typecheck/Unit & Build · E2E editorial · Autodoc · Semgrep · Gitleaks · Trivy · GATE 2); CI com `head_sha=84cf665a`: **6 `success`** + GATE 2 `failure` **por design**. O GATE 2 fica verde quando **este parecer** entrar na `main` por PR docs-only (mesmo SHA, sem commit novo no #228).

## Resumo executivo

- **O que o PR entrega.** Um único commit de release que: sobe `0.15.0 → 0.15.1` nos três `package.json` (raiz, `apps/api`, `apps/web`) e nas **4 linhas de `version`** do `package-lock.json`; ajusta os **7 literais** de `apps/api/tests/version.test.ts` (6 asserções + 1 comentário); promove o bloco `[Unreleased]` do `CHANGELOG.md` a `## [0.15.1] - 2026-12-25` (recriando `[Unreleased]` vazia no topo) e atualiza o parágrafo de cabeçalho; e troca a versão corrente em `docs/README.md:121` ("hoje **`0.15.1`**"). Nada mais: **7 arquivos, +21/−18**, sem código de produção, sem dependência nova, sem workflow/script.
- **Incremento correto.** `0.15.0 → 0.15.1` é **PATCH**, coerente com o mapeamento `docs/README.md` §Política de Changelog e Releases: o bloco promovido é de correções/hardening (A8 contraste a11y, A12 toast, A10 índice/perf, A13 refactor de rótulos, A9 limpeza de assets) — `fix`/`perf`/`refactor` ⇒ PATCH. Não há `feat` nem breaking no bloco (o minor `0.14.0 → 0.15.0` foi o #206, já em `main`).
- **Consistência de versão (4 arquivos).** `package.json:3`, `apps/api/package.json:3`, `apps/web/package.json:3` e `package-lock.json` (`version`, `packages[""].version`, `packages["apps/api"].version`, `packages["apps/web"].version`) = `0.15.1`. Diff **estrutural** do lock (parse JSON + flatten): 471 packages nos dois lados, **0 churn de flags** (`peer`/`dev`/`@emnapi`), conjuntos de chaves por package idênticos, **exatamente 4 campos alterados, todos `version`**.
- **Teste de versão coerente.** `version.test.ts` no head tem 7× `0.15.1` e **zero** `0.15.0`; `resolveVersion` lê `apps/api/package.json` (via `apps/api/src/version.ts:57-75`), que está em `0.15.1`. Rodei: **9 passed (9)** no head; **controle negativo** com o teste da base (`0.15.0`) contra os manifests do head → **3 failed / 6 passed** (`expected '0.15.1' to be '0.15.0'` nas L32-33, L85 e no deep-equal da rota L120), provando que o teste lê o `package.json` real e não é asserção vácuo; restaurado (sha256 idêntico).
- **CHANGELOG íntegro.** `## [Unreleased]` vazia seguida de `## [0.15.1] - 2026-12-25`; o bloco promovido é **byte-idêntico** ao `[Unreleased]` da base (**5097 bytes**, 5 bullets: A9, A10, A13 em `### Alterado`; A8, A12 em `### Corrigido`), sem edição de entradas; de `## [0.15.0]` para baixo o arquivo é byte-idêntico à base; cabeçalho `[0.13.0] → [0.15.1]` coerente (a `0.15.1` é "o bloco dos follow-ups A8–A13 do parecer #198 (bump neste release)").
- **`docs/README.md`.** Única linha alterada no arquivo (L121): "hoje **`0.15.1`**". Nenhuma outra referência de versão corrente a `0.15.0` ficou para trás (o que restou de `0.15.0` no repo é histórico: CHANGELOG, pareceres, `docs/design-system/README.md:6`, exemplo de JSDoc em `AppVersionFooter.tsx:57`, 4 mocks de `/api/version` em testes web e a própria dependência `@humanfs/types@0.15.0` do lock).
- **Gates.** Reproduzidos por mim no head (`rev-228`, detached, `git status` = 0 linhas): suíte **112 arquivos / 941 testes**; `version.test.ts` **9/9**; lint **0 erros / 46 warnings** (baseline `complexity`); `lint:md` **97 arquivos / 0 issues**; `typecheck` + `typecheck:e2e`; `check:exports-doc` **637/94**; `docs:check` **4/4**; build exit 0; bundle **453,30 kB bruto / 133,57 kB gzip** (orçamento 460/140; 6,70 kB de folga); `npm ci --dry-run` exit 0; Semgrep local **213 regras / 1 arquivo / 0 findings**; Gitleaks **1 commit do range / 0 leaks**. No CI do head: 6/7 `success` + GATE 2 `failure` esperado.
- **Escopo cirúrgico:** `git diff --name-only 96b5e96..84cf665` = exatamente os 7 arquivos do card; nenhum arquivo em `scripts/`, `.github/`, `.husky/`, `.npmrc`, `apps/*/src`; nenhuma remoção silenciosa; nenhuma dependência nova (lock só troca a versão; `@estudemarxismo/shared` segue `1.5.0`).
- **LGPD/STRIDE:** sem tratamento novo de dado pessoal (diff só tem versão, bloco de changelog e literais de teste com `'2.3.4'`/`'1.2.3'`/SHA fictício); §LGPD preenchida, `risco_efetivo: baixo`, §STRIDE `N/A — risco baixo`.

## Decisão e critério

`APROVADO` exige zero `[BLOQUEANTE]`, zero `[ALTO]` e **checks sem `FAIL`** (`docs/reviews/README.md`) — atendido no range `96b5e96..84cf665`: `bloqueante: 0`, `alto: 0`, `medio: 0`, `sugestao: 0`; `tests/lint/semgrep/trivy/gitleaks = PASS` (comandos em §Checks determinísticos); LGPD preenchida; STRIDE `N/A — risco baixo`.

**Rubrica de severidade usada neste parecer:** `[ALTO]` = quebra de gate determinístico obrigatório no head ou de critério de aceite, ou condição de segurança (alcance remoto sem auth / por usuário comum, exposição de dado pessoal, quebra de fronteira de confiança); `[MÉDIO]` = exige precondição e não expõe dado pessoal; `[SUGESTÃO]` = sem impacto demonstrado de segurança/gate.

O parecer aprova o **conjunto do release**: (i) o bump é PATCH e os 4 carriers de versão estão alinhados sem churn; (ii) o teste de versão acompanha o pacote e falha se os literais voltarem a `0.15.0`; (iii) a promoção do CHANGELOG é uma cópia byte a byte do bloco `[Unreleased]`; (iv) `docs/README.md` reflete `0.15.1`; (v) todos os gates determinísticos passam no head. Nada foi rebaixado por fadiga — o range não tem achado algum.

**Base de cada verificação (critério do card `t_a4ce868c` → evidência):**

| Critério | Evidência |
| :--- | :--- |
| (a) incremento patch correto (0.15.0 → 0.15.1) | `release_0151_check.py`: 3 manifests `0.15.0 -> 0.15.1` PASS; mapeamento semver de `docs/README.md` (fix/perf/refactor ⇒ PATCH) e precedente `aa54cbf` (#208, promoção 0.15.0) |
| (a) consistência nos 4 arquivos de versão; lock limpo, sem churn | `release_0151_check.py`: lock 4 versões `('0.15.0',)×4 -> ('0.15.1',)×4`; diff estrutural = **só 4 campos `/version`**, `other=[]`; 471 packages nos dois lados; conjuntos de chaves por package idênticos; `lockfileVersion` 3 |
| (b) `version.test.ts` coerente; rodei/simulei `resolveVersion` | `npx vitest run apps/api/tests/version.test.ts` → **1 file, 9 passed (9)**; controle negativo com o teste da base (`git show 96b5e96:apps/api/tests/version.test.ts`) contra os manifests do head → **3 failed / 6 passed**; `resolveVersion` em `apps/api/src/version.ts:57-75` lê `apps/api/package.json` (= `0.15.1`); 7 literais `0.15.1`, zero `0.15.0` no arquivo |
| (c) CHANGELOG: `## [0.15.1] - 2026-12-25` logo após `## [Unreleased]` vazia; bloco intacto; cabeçalho coerente | `release_0151_check.py`: `[Unreleased]` = `''`; bloco promovido **5097 bytes byte-idêntico** ao da base (5 bullets: A9/A10/A13 em Alterado, A8/A12 em Corrigido); de `## [0.15.0]` para baixo byte-idêntico à base; heading único `0.15.0`; ordem `Unreleased, 0.15.1, 0.15.0, 0.14.0, 0.13.0`; cabeçalho `**[0.13.0] → [0.15.1]**` + frase do bump |
| (d) `docs/README.md` versão corrente = `0.15.1` | `release_0151_check.py`: `hoje **\`0.15.1\`**` presente e `hoje **\`0.15.0\`**` ausente; 1 única linha diferente vs a base (`git diff` L121) |
| (e) gates verdes no head (`statusCheckRollup` + saídas) | §Checks determinísticos: 6/7 `success` no `head_sha=84cf665a` + GATE 2 `failure` esperado; reproduzidos localmente (suite, lint, lint:md, typechecks, exports-doc, docs:check, build, bundle, `npm ci --dry-run`, Semgrep, Gitleaks) |
| Checagens usuais do @sec (segredos, PII, determinismo) | Gitleaks range `96b5e96..84cf665` = 1 commit, 0 leaks; Semgrep 213 regras, 0 findings; `release_0151_check.py`: 0 e-mail/token/chave/URL/`console.*`/`dangerouslySetInnerHTML` nas linhas `+`; nenhum artefato gerado/derivado no diff |
| Parecer novo com `pr: #228` e `head` do release + linha no índice | este arquivo + linha `release-0-15-1 (PR #228)` em `docs/reviews/README.md` (PR docs-only); parser de `scripts/check-gate2-review.mjs` exercitado com `--target HEAD` antes do push |

## Checks determinísticos

Ambiente: Windows 11 · Node **v26.15.1** · npm **11.6.2** (binário do host; CI usa Node do `.node-version`) · vitest **4.1.12** · eslint **9.39.5** · tsc **5.9.3** · markdownlint-cli2 **0.24.2** (markdownlint 0.42.2) · semgrep **1.190.0** · gitleaks **8.30.1**. Worktree de review `sec/cache/scratch/rev-228` em `84cf665` (detached; `git status --short` = **0 linhas** após o controle negativo; sha256 de `version.test.ts` `087aca8c…` antes = depois), `node_modules` = junction da worktree do card pai `t_b4ca54ae` (mesmo commit `84cf665` ⇒ mesmo `package.json`/`package-lock.json`). Script de conferência em `sec/cache/scratch`: `release_0151_check.py` (34 checagens). O parecer (docs-only) vive em `sec/cache/scratch/rev-228-docs` (branch `docs/reviews-release-0-15-1`, base `origin/main` = `96b5e96`).

| Check | Comando · versão | Saída (exit · contagem) | SHA |
| :--- | :--- | :--- | :--- |
| Escopo do diff | `git diff --stat 96b5e96..84cf665` | exit 0 · **7 arquivos**, +21/−18 | `84cf665` |
| Range | `git log --format='%H %s' 96b5e96..84cf665`; `git merge-base 96b5e96 84cf665` | **1 commit** (`chore(release): promove [Unreleased] → [0.15.1] e alinha versão (bump 0.15.0 → 0.15.1; follow-ups A8–A13, #198)`); merge-base = `96b5e96` | `84cf665` |
| Conferência do release | `release_0151_check.py` (git show + JSON parse + flatten + regex) | **34/34 PASS** — manifests, lock, CHANGELOG, docs/README, version.test, escopo, segredos/PII | `84cf665` |
| Lock: diff estrutural | `release_0151_check.py` — `json.loads` base vs head + flatten | exit 0 · **só 4 campos `version`** (`/version`, `/packages//version`, `/packages/apps/api/version`, `/packages/apps/web/version`) · 471 → 471 packages · 0 churn de flags | `84cf665` |
| Lock em sincronia | `NODE_AUTH_TOKEN=$(gh auth token) npm ci --dry-run --ignore-scripts` | exit 0 · na worktree dona do `node_modules` (mesmo head, `t_b4ca54ae/repo`): `up to date in 455ms`; em dir limpo só com manifests+lock: `added 377 packages`; na worktree de review (junction): `added 20, changed 357` (artefato de realpath do junction — exit 0 nos três) | `84cf665` |
| CHANGELOG (bloco) | `release_0151_check.py` — extrai `[Unreleased]` da base e `[0.15.1]` do head | exit 0 · **5097 bytes = 5097 bytes** (byte-idêntico) · 5 bullets · `[Unreleased]` vazia · ordem dos headings PASS · `[0.15.0]` para baixo byte-idêntico à base | `84cf665` |
| `version.test.ts` (head) | `npx vitest run apps/api/tests/version.test.ts` · vitest 4.1.12 | exit 0 · **1 file, 9 passed (9)** (1,01 s) | `84cf665` |
| Controle negativo (versão) | `git show 96b5e96:apps/api/tests/version.test.ts > apps/api/tests/version.test.ts` → `npx vitest run apps/api/tests/version.test.ts` | **3 failed / 6 passed (9)** — `expected '0.15.1' to be '0.15.0'` (L32-33, L85, L120); restaurado (`git checkout --`, sha256 `087aca8c…` = original, `git status` = 0) | `84cf665` |
| Testes (suíte) | `VITEST_MAX_WORKERS=4 npm test` · vitest 4.1.12 | exit 0 · **112 arquivos / 941 testes passed** (47,50 s) | `84cf665` |
| Lint | `npm run lint` · eslint 9.39.5 | exit 0 · **0 erros · 46 warnings** `complexity` (baseline) | `84cf665` |
| Markdown | `npm run lint:md` · markdownlint-cli2 0.24.2 (markdownlint 0.42.2) | exit 0 · **97 arquivos · 0 issues** | `84cf665` |
| Typecheck | `npm run typecheck` + `npm run typecheck:e2e` · tsc 5.9.3 | exit 0 (api + web) · exit 0 (e2e) | `84cf665` |
| TSDoc dos exports | `npm run check:exports-doc` | exit 0 · **637 exports · 94 arquivos** | `84cf665` |
| Autodoc (baseline) | `npm run docs:check` | exit 0 · **4 no baseline, 4 no código** | `84cf665` |
| Build / Bundle | `npm run build` + `npm run check:bundle` | exit 0 · built in 369ms · **453,30 kB bruto / 133,57 kB gzip** (orçamento 460/140; 6,70 kB de folga) · 25 lazy · CSS 73,11 kB | `84cf665` |
| Semgrep (local) | `semgrep scan --config p/default --config p/secrets --config p/typescript --metrics=off apps/api/tests/version.test.ts` · 1.190.0 | exit 0 · **213 regras / 1 arquivo / 0 findings** (único arquivo de código/teste do diff) | `84cf665` |
| Gitleaks (range) | `gitleaks detect --source <repo> --config .gitleaks.toml --log-opts=96b5e96..84cf665 --redact --no-banner --exit-code 1` · 8.30.1 | exit 0 · **1 commit scanned** · ~916 bytes · **no leaks found** | `84cf665` |
| CI no head | `gh api repos/estudemarxismo/cms/commits/84cf665a…/check-runs`; `gh run list --commit 84cf665a…` | **6/7 `success`** com `head_sha=84cf665a`: Supply-chain/Lint/Typecheck/Unit & Build (`160189879299`), E2E editorial (`160189878843`), Autodoc (`160189879274`), Semgrep (`160189879367`), Gitleaks (`160189879298`), Trivy fs (`160189878973`); **GATE 2 — parecer @sec** (`160189878449`) `failure` — esperado até este parecer entrar na `main` | `84cf665` |
| Runs do head | `gh run list --commit 84cf665a…` | `51815428103` CI success · `51815428106` Security success · `51815428018` GATE 2 failure **por design** | `84cf665` |
| Estado do PR | `gh pr view 228 --json headRefOid,baseRefOid,mergeable,mergeStateStatus,state`; `git merge-base --is-ancestor 96b5e96 84cf665` | head `84cf665a488818…`, base `96b5e96dbf5d…`, OPEN, `mergeable=MERGEABLE`, `mergeStateStatus=BLOCKED` (só GATE 2); base ancestral | `84cf665` |

**Leitura dos checks:** o range não altera dependência (lock só troca `version`; `npm ci --dry-run` exit 0), não altera código de produção (só `apps/api/tests/version.test.ts`, literais) e mantém o bloco do changelog byte-idêntico. O único check vermelho é o `GATE 2 — parecer @sec`, exatamente o que este PR docs-only fecha. **Trivy local não repetido** (`trivy` não instalado; Docker daemon desligado no host): evidência = job `Trivy (fs — vuln,secret,misconfig · fail CRITICAL/HIGH)` `success` no mesmo head; o range não tem delta de manifesto/lock além das 4 linhas de `version`.

## Rodadas

### Rodada 1 — 2026-12-25 — `APROVADO` · 0 `[BLOQUEANTE]` · 0 `[ALTO]` · 0 `[MÉDIO]` · 0 `[SUGESTÃO]`

**Nenhum achado nesta rodada.** Auditoria do release (reproduzida por mim — `release_0151_check.py` 34/34 PASS + execução no head):

| # | Verificação | Resultado | Evidência |
| :--- | :--- | :--- | :--- |
| 1 | 3 manifests `0.15.0 → 0.15.1` (só a linha `version`) | **PASS** | `package.json:3`, `apps/api/package.json:3`, `apps/web/package.json:3`; diff de 1 linha por arquivo |
| 2 | Lock com as 4 linhas de `version` e zero churn | **PASS** | diff estrutural: só `/version`, `/packages//version`, `/packages/apps/api/version`, `/packages/apps/web/version`; 471 packages iguais; `lockfileVersion: 3`; nenhuma flag `peer`/`dev`/`@emnapi` tocada |
| 3 | Incremento PATCH correto (`0.15.0 → 0.15.1`) | **PASS** | bloco promovido = correções/hardening (A8, A12, A10, A13, A9) ⇒ `fix`/`perf`/`refactor` → PATCH (`docs/README.md` §mapeamento); precedente `aa54cbf` |
| 4 | `version.test.ts` coerente com o pacote | **PASS** | 7 literais `0.15.1`, zero `0.15.0`; `vitest run` **9 passed (9)**; controle negativo com o teste da base → **3 failed / 6 passed** |
| 5 | `resolveVersion` cai no `package.json` da API | **PASS** | `apps/api/src/version.ts:57-75` (`readFileSync(resolve(moduleDir, '..', 'package.json'))`, cache no módulo) → `0.15.1`; `APP_VERSION` tem precedência (`:77-80`) |
| 6 | `## [0.15.1] - 2026-12-25` logo após `## [Unreleased]` vazia | **PASS** | bloco entre `[Unreleased]` e `[0.15.1]` = `''`; heading na ordem certa |
| 7 | Conteúdo do bloco intacto (sem editar entradas) | **PASS** | 5097 bytes = 5097 bytes vs `[Unreleased]` da base; 5 bullets (A9, A10, A13 `### Alterado`; A8, A12 `### Corrigido`); `## [0.15.0]` para baixo byte-idêntico à base |
| 8 | Cabeçalho coerente | **PASS** | `**[0.13.0] → [0.15.1]**` (era `[0.13.0] → [0.15.0]`) + "+ a `0.15.1` é o bloco dos follow-ups A8–A13 do parecer #198 (bump neste release)" |
| 9 | `docs/README.md` versão corrente = `0.15.1` | **PASS** | L121 "hoje **`0.15.1`**"; 1 única linha alterada no arquivo; `grep '0.15.0'` no head não acha mais nada "corrente" em `docs/` (só histórico/pareceres) |
| 10 | Escopo cirúrgico | **PASS** | 7 arquivos exatos; 0 linhas em `scripts/`, `.github/`, `.husky/`, `.npmrc`, `apps/*/src`; +21/−18; 1 commit; merge-base = base |
| 11 | Segredos / PII / determinismo | **PASS** | gitleaks 1 commit 0 leaks; semgrep 213 regras 0 findings; linhas `+` sem e-mail/token/chave/URL/`console.*`/`dangerouslySetInnerHTML`; nenhum artefato gerado/derivado; `npm ci --dry-run` exit 0 |
| 12 | Gates no CI do head | **PASS** (6/7 + GATE 2 esperado) | check-runs e runs na tabela §Checks; `mergeable=MERGEABLE`, `BLOCKED` só pelo GATE 2 |

**Aderência ao critério de aceite do card `t_a4ce868c`:** (1) parecer novo `docs/reviews/release-0-15-1-review.md` com `verdict: APROVADO`, `pr: "#228"` e `head: 84cf665…` + linha no índice `docs/reviews/README.md` → este arquivo e o diff docs-only; (2) PR docs-only aberto contra `main` (o Maestro mergeia); (3) `lint:md` verde no PR docs-only (rodado antes do push). Após o merge do docs-only, **re-disparar o GATE 2 no #228 sem push** → 7/7.

## Fechados

| Achado | Commit | Teste / evidência que prova o fechamento |
| :--- | :--- | :--- |
| Escopo do release 0.15.1 — promoção `[Unreleased]` → `[0.15.1]` + bump `0.15.0 → 0.15.1` (follow-ups A8/A9/A10/A12/A13 do parecer `redesign-shell-dashboard`; já na `main` pelos PRs #209, #211, #212, #214 e #226) | `84cf665a4888185f43923880c2c678f3a435e7f1` | `release_0151_check.py` 34/34 PASS (3 manifests, lock = só 4 campos `version`, bloco do CHANGELOG 5097 bytes byte-idêntico, `docs/README` L121, `version.test` 7 literais) + `apps/api/tests/version.test.ts` **9 passed** no head e **3 failed / 6 passed** com o teste da base (controle negativo) |

Os follow-ups promovidos já estavam fechados na `main` pelos pareceres `docs/reviews/mdxpreview-contrast-a8-review.md`, `a9-fraunces-woff2-review.md`, `a10-revision-events-index-review.md`, `redesign-shell-dashboard-a12-review.md`, `a13-role-labels-review.md` e `followups-consolidado-review.md`; este parecer não reabre nem reavalia o mérito deles — cobre o ato de release (bump + promoção + alinhamento).

## Pendências

**Nenhuma pendência nova** (0 `[MÉDIO]`, 0 `[SUGESTÃO]` abertos neste range).

## LGPD

| # | Item | Resultado | Evidência / motivo do N/A |
| :--- | :--- | :--- | :--- |
| 1 | Base legal e finalidade | `N/A` | Sem tratamento novo de dado pessoal — o diff só altera número de versão, bloco do CHANGELOG (texto já existente na base), `docs/README.md` e literais de teste; nenhum campo, coleta ou finalidade nova. |
| 2 | Minimização | `N/A` | Nenhum campo novo coletado/armazenado/exibido. |
| 3 | PII em logs/URLs | `OK` | `release_0151_check.py`: linhas `+` sem e-mail, token (`ghp_`), chave privada, AWS, Slack, URL, `console.*` ou `dangerouslySetInnerHTML`; gitleaks 1 commit do range sem leaks; semgrep 0 findings. |
| 4 | Dado de menor | `N/A` | `sem dado de menor no ecossistema`. |
| 5 | Retenção e descarte | `N/A` | Nenhum dado novo persistido. |
| 6 | Direitos do titular | `N/A` | Sem cadastro/titular novo no escopo. |
| 7 | Fixtures e ambientes não-produção | `OK` | Literais do teste de versão são sintéticos (`'2.3.4'`, `'1.2.3'`, `'0.15.1'`, SHA fictício `abcdef1…`); os 4 mocks web de `/api/version` com `0.15.0` são fixtures (não assertam contra o `package.json` — suíte 941 verde); nenhum dado real. |

## STRIDE

`N/A — risco baixo` (`risco_efetivo: baixo`, igual ao `risco_provisorio` do PR; triagem 5×Não). O range não toca autenticação, autorização, rotas, sessão, CSP, dependências, schema ou deploy: só a linha `version` de 3 manifests + 4 linhas do lock, literais de `version.test.ts` (o teste que já existia), o bloco do CHANGELOG e 1 linha de `docs/README.md`. Superfície de ataque inalterada; `GET /api/version` continua público por design (sem PII/segredo) e passa a reportar `0.15.1`.

## Observações (não são achados)

- **GATE 2 e sequência do merge:** o check obrigatório `GATE 2 — parecer @sec` falha no head `84cf665` com "Sem parecer APROVADO cobrindo este head" e lista os candidatos — todos os pareceres existentes são recusados por `pr=` de outro PR (`#206`, `#209`, `#211`, `#212`, `#213`, `#214`, `#215`, `#226`, …), `verdict=REPROVADO` (`publicacao-via-pr`) ou `head` antigo sem `pr:`. Este parecer traz `pr: "#228"`, `head: 84cf665…`, `verdict: APROVADO`, então o gate o reconhece assim que este arquivo entrar na `main` por PR docs-only. Depois do merge, **re-disparar o GATE 2 no #228 sem push novo** (ex.: `gh run rerun 51815428018`).
- **Precedente seguido:** mesmo formato do PR #208 (`aa54cbf`, promoção 0.15.0) e #205 (`96d3588`, 0.14.0): bump nos 3 manifests + lock, promoção do bloco com `[Unreleased]` recriada vazia, cabeçalho atualizado, versão corrente em `docs/README.md`; aqui **sem** docs de feature porque o release de manutenção não muda spec/UX/ADR.
- **Fora do diff (deliberado, conferido):** `docs/design-system/README.md:6` cita `v0.15.0` como marco histórico do redesign (#198) — não é versão corrente; `apps/web/src/components/AppVersionFooter.tsx:57` tem `// "Sistema no ar · v0.15.0"` como exemplo ilustrativo de JSDoc; 4 testes web mockam `/api/version` com `version: '0.15.0'` (fixture — `a11y.test.tsx:351`, `a11y-keyboard.test.tsx:233`, `sidebar-maintenance.test.tsx:52`, `sidebar.test.tsx:46`) e não assertam contra o `package.json`; `package-lock.json` contém `@humanfs/types@0.15.0` (dependência, não a versão do produto).
- **A11 (#213) sem entrada no CHANGELOG:** o `chore(deps)` `3849047` (#213) restaurou 2 entradas `@emnapi/{core,runtime}` no lock e não adicionou linha em `[Unreleased]` (chore → sem bump/entrada); por isso o bloco 0.15.1 (promovido intacto, por design) não o cita, embora o título do release fale em "follow-ups A8–A13". Registro para o `@infra`/processo, não para este PR — editar entradas do bloco violaria o escopo do card.
- **Hook pré-commit não rodou no worktree do card pai** (`.husky/_` ausente até `npm prepare`; declarado no PR, não é `--no-verify`). O parecer não se apoia nisso: todos os gates do head foram reproduzidos por mim na tabela §Checks.
- **`npm ci --dry-run` na worktree de review com `node_modules` em junction:** a contagem `added 20, changed 357` é artefato de realpath do junction; na worktree dona do `node_modules` (mesmo head) a saída é `up to date in 455ms`; em dir limpo (só manifests + lock) `added 377 packages`; exit 0 nos três — o `npm ci` falha com `EUSAGE` se lock e manifests divergirem, portanto o exit 0 é a prova de sincronia.
- **Trivy local não repetido:** `trivy` não instalado e Docker daemon desligado no host; evidência = job `Trivy (fs)` `success` no mesmo `head_sha=84cf665a`, e o range não altera dependência nem `.npmrc`/workflow.
- **Índice `docs/reviews/README.md`:** este PR docs-only acrescenta a linha `release-0-15-1 (PR #228)` ao índice e cria `docs/reviews/release-0-15-1-review.md` — nada mais.

## Referências

- PR [`estudemarxismo/cms#228`](https://github.com/estudemarxismo/cms/pull/228) · Issue `#198` · branch `docs/release-0-15-1` · card pai `t_b4ca54ae` (release) · card `t_a4ce868c` (este review).
- Precedentes de promoção: `aa54cbf2cea258ed5270d980c81bd4109f9763ab` (PR #208, 0.15.0) · `96d3588` (PR #205, 0.14.0).
- Pareceres dos follow-ups promovidos: `docs/reviews/redesign-shell-dashboard-review.md` · `docs/reviews/mdxpreview-contrast-a8-review.md` · `docs/reviews/a9-fraunces-woff2-review.md` · `docs/reviews/a10-revision-events-index-review.md` · `docs/reviews/redesign-shell-dashboard-a12-review.md` · `docs/reviews/a13-role-labels-review.md` · `docs/reviews/followups-consolidado-review.md`.
- `docs/README.md` § "Política de Changelog e Releases" (mapeamento tipo → bump e fonte única da versão) · `CHANGELOG.md` · `apps/api/src/version.ts` · `apps/api/tests/version.test.ts`.
- `docs/reviews/README.md` · `docs/reviews/TEMPLATE.md` · `docs/release-paths.txt` · `scripts/check-gate2-review.mjs`.
