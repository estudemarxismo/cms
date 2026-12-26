---
feature: gate2-base-ref-schemas
issue: "#113"
cross_repo: "estudemarxismo/schemas#25"
range: 46530b901d462d4e31da037354342e659ed6b998..d58c3e9c9dcce50a831f4ef4c26c0f6addeba80e
head: d58c3e9c9dcce50a831f4ef4c26c0f6addeba80e
reviewed_at: 2026-12-25T22:56:00-03:00
verdict: APROVADO
rounds: 1
risco_efetivo: alto
findings:
  bloqueante: 0
  alto: 0
  medio: 0
  sugestao: 4
checks:
  tests: PASS
  lint: PASS
  typecheck: PASS
  build: PASS
  docs: PASS
  semgrep: PASS
  trivy: PASS
  gitleaks: PASS
fechados: []
---

# Review `@sec` — `gate2-base-ref` (schemas) — PR #25

> **Cross-repo (D2 do PO, 26/12/2026):** o `estudemarxismo/schemas` não hospeda `docs/reviews/`; este parecer vive no irmão `cms` e declara `cross_repo: "estudemarxismo/schemas#25"` com `head:` = SHA do PR do `schemas` (convenção do `docs/runbooks/gate2-review-check.md` do `schemas`, §Modo cross-repo).

- **Card:** `t_188fdf87` (implementação `t_3625ab93`, `@infra`) · **Issue:** `estudemarxismo/site#113` · **PR:** `estudemarxismo/schemas#25` (`main` ← `ci/gate2-base-ref-t_3625ab93`)
- **Head congelado:** `d58c3e9c9dcce50a831f4ef4c26c0f6addeba80e` (`ci(gate2): lê o parecer só do ref base, nunca do diff do PR (anti-forja, refs t_3625ab93)`)
- **Base do commit / merge-base:** `46530b901d462d4e31da037354342e659ed6b998` (`= origin/main` = `baseRefOid` do PR)
- **Range congelado:** `46530b901d462d4e31da037354342e659ed6b998..d58c3e9c9dcce50a831f4ef4c26c0f6addeba80e` — **1 commit**, **4 arquivos**, +199/−16
- **Revisor:** @sec (AppSec + QA) · **Rodada:** 1 · **Data:** 25/12/2026
- **Veredito:** **`APROVADO`** para o range congelado — 0 `[BLOQUEANTE]`, 0 `[ALTO]`, 0 `[MÉDIO]`, 4 `[SUGESTÃO]` (todas com card). Nada bloqueia o merge.
- **Estado do PR no veredito (25/12/2026 22:52 UTC-3):** OPEN, `headRefOid=d58c3e9`, `baseRefOid=46530b90`; `mergeable=MERGEABLE`, `mergeStateStatus=BLOCKED` — só pelo check obrigatório `GATE 2 — parecer @sec` (`failure`, run `51874261722`: `❌ Sem parecer APROVADO cobrindo este head` / `RESULT: FAIL (exit 1)` — é este parecer cross-repo que o fecha depois de entrar na `main` do `cms`). Os outros **5 checks** no head estão `success` (`verify`, `docs`, `Gitleaks`, `Semgrep`, `Trivy`). `git merge-tree --write-tree origin/main d58c3e9` = limpo (`6ee13567b74bfe1f8a6da6ec0a75fc9b7a88a72d`).

## Resumo executivo

O PR corrige no `schemas` a mesma classe já corrigida no `site` (`estudemarxismo/site#124`, card `t_e3f23a2e`; parecer aprovado) e replicada em `cms` (PR #235): o `scripts/check-gate2-review.mjs` aceitava um `docs/reviews/*-review.md` presente no **diff do próprio PR** e o lia da árvore do PR (`listReviewDocs()` devolvia `{ fromTarget, inPr }` e `readDoc(path, preferHead)` lia `HEAD_SHA:<path>`). Um colaborador com push deixava o check `GATE 2 — parecer @sec` verde **sem revisão independente**, bastando incluir um parecer forjado (`verdict: APROVADO`, `pr: "#N"`, `head:` de um commit anterior do PR — o drift docs-only era permitido pela regra de ancestralidade).

O diff faz exatamente o que o card pede, e só isso: `listReviewDocs()` (`scripts/check-gate2-review.mjs:170-173`) passa a ler **só** `git ls-tree -r --name-only <TARGET_REF> docs/reviews` (sem `inPr`); `readDoc(path)` (`:175-180`) lê só `git show <TARGET_REF>:<path>` (sem `preferHead`/`HEAD_SHA`); o loop principal (`:325-329`) percorre `const all = listReviewDocs()` e chama `readDoc(path)`; o texto de render (`:394`) deixa de falar em "diff do PR". A busca cross-repo (D2, `:256-300`) não é tocada — continua lendo os irmãos via GitHub API, nunca da árvore do PR. Runbook §O que o check verifica (`docs/runbooks/gate2-review-check.md:34-41`) e `CHANGELOG.md:16` (`[Unreleased]` › `Segurança`, `:12-16`) atualizados; regressão nova em `tests/gate2-self-review-forge.test.ts` (3 casos, 175 linhas).

**Verificado por reprodução própria (não pelo relato do autor):**

| Cenário | Script da base (`46530b9`) | Script do head (`d58c3e9`) |
| :--- | :--- | :--- |
| **E-D** parecer forjado só no diff do PR (código + `docs/reviews/forged-review.md` cobrindo um head ancestral) | **exit 0** — `✅ Parecer APROVADO localizado — docs/reviews/forged-review.md (head 30e53f048ffb é ancestral; drift pós-review docs-only (1 arquivo(s)))` | **exit 1** — `❌ Sem parecer APROVADO cobrindo este head` |
| **E-D2** parecer legítimo já no ref alvo (`origin/main`) | (não exercitado na base) | **exit 0** — `✅ Parecer APROVADO localizado — docs/reviews/legit-review.md (head 31fb9e27001b = head do PR)` |
| **E-D3** PR reescreve no diff um parecer que na base é `REPROVADO` | **exit 0** — `✅ Parecer APROVADO localizado — docs/reviews/rewrite-review.md (head ebd978a35e2f é ancestral; drift pós-review docs-only (1 arquivo(s)))` | **exit 1** — `❌ Sem parecer APROVADO cobrindo este head` |
| **E-F** `origin/main` ausente (ref alvo inexistente) + parecer `APROVADO` no cwd (árvore do PR) | — | **exit 1** — lista vazia (`ls-tree` falha); o fallback de disco do `readDoc` **não é alcançado** |
| **Teste novo (vitest)** | **2 failed · 1 passed** (os dois casos "forjado" saem `0`; `legit` passa) | **3 passed** |

O fluxo legítimo continua verde (E-D2) e o `grep` por `inPr`/`preferHead` no script do head = **0** ocorrências (só restam no CHANGELOG e no comentário do teste).

**4 `[SUGESTÃO]`, nenhuma bloqueante** (detalhe na §Rodadas): **S1** `readDoc` mantém fallback para o disco/cwd se `git show <TARGET_REF>:<path>` falhar (`:179`) — contradiz o runbook `:38` ("a árvore do PR nunca é consultada"), mas é inalcançável na config atual do CI (E-F; mesmo item S1 da rodada 1 do `site`, fechado em `site#124`/`ba04cc0`, e também presente no `cms`#235); **S2** falta o 4º caso automatizado **E-D3** (`site#124` o adicionou na rodada 2); **S3** o commit `d58c3e9` cita só o card kanban, não a Issue `estudemarxismo/site#113` (mesma classe do S2 do parecer do `schemas#24` — card `t_8fbe4e4c`, que recebe comentário de escopo); **S4** `CHANGELOG.md:16` diz "Mesma classe já corrigida no `site` (#124) e em `estudemarxismo/cms`" quando `site#124` e `cms#235` ainda estão OPEN (precisão da nota).

**Classificação de risco:** `risco_efetivo: alto` (endurecimento de gate de segurança que governa o merge na `main`; card de infra/CI, sem spec) — STRIDE abaixo.

## Contrato × card `t_188fdf87`

| Pede | Verificado no head | Situação |
| :--- | :--- | :--- |
| `listReviewDocs()` sem o diff do PR (`inPr` removido) | `scripts/check-gate2-review.mjs:170-173` — só `git ls-tree -r --name-only <TARGET_REF> docs/reviews`; `grep inPr` no script = 0 | OK |
| `readDoc()` só do ref alvo (`preferHead`/`HEAD_SHA:<path>` removidos) | `:175-180`; E-D2 (legítimo ⇒ 0) e E-D (forjado ⇒ 1) | OK — ressalva S1 (fallback de disco inalcançável no CI) |
| Forjado só no diff ⇒ exit `1` | E-D: base **0** → head **1**; teste 1 `passed`; base+teste: 2 failed, 1 passed | OK |
| Legítimo no ref alvo ⇒ exit `0` | E-D2: **0**; teste 2 `passed` | OK |
| Forjado + head ancestral (drift docs-only) ⇒ exit `1` | E-D (head ancestral) e E-D3: **1**; teste 3 `passed` | OK — ressalva S2 (falta o caso E-D3 no teste) |
| Cross-repo (D2) continua lendo os irmãos via GitHub API — nunca do diff | seção Cross-repo `:187-294` (`siblingFetch` `:194`, `listSiblingReviews` `:216`, `coverHead` `:243`, `crossRepoLookup` `:256`) inalterada no diff; CI do head executou o lookup e listou os candidatos de `cms`/`site` (log do run `51874261722`) | OK |
| Runbook §O que o check verifica atualizado | `docs/runbooks/gate2-review-check.md:34-41` | OK — ressalva S1 (frase "a árvore do PR nunca é consultada" não é literalmente verdadeira no fallback) |
| CHANGELOG `[Unreleased]` › `Segurança` | `CHANGELOG.md:12-16` | OK — ressalva S4 (precisão sobre `site`/`cms`) |
| Regressão `tests/gate2-self-review-forge.test.ts` | 3/3 no head; 2/3 falham no script da base; suíte 5/68 (base 4/65) | OK — ressalva S2 |
| Parecer cross-repo `cross_repo: "estudemarxismo/schemas#25"` | este documento (PR docs-only no `cms`) + dry-run com mock da API (§Reprodução) | OK |

**Escopo cirúrgico:** os 4 arquivos são exatamente os do card; a única remoção além de `inPr`/`preferHead` é a linha da mensagem de render ("no diff do PR"), pedida pela mudança. Sem `package.json`/lock (0 dependência nova), sem `src/**`, sem `.github/**`, sem `.npmrc`. O commit cita `refs t_3625ab93` (card kanban) — a Issue `estudemarxismo/site#113` (OPEN) aparece no corpo do PR, não no commit (S3).

## Escopo do diff (1 commit, 4 arquivos, +199/−16)

| Arquivo | Δ | O que muda |
| :--- | :--- | :--- |
| `scripts/check-gate2-review.mjs` | +14/−13 | comentário anti-forja (`:14-18`); `listReviewDocs()` devolve array só do `ls-tree` do ref alvo (`:170-173`); `readDoc(path)` sem `preferHead` (`:175-180`); loop usa `listReviewDocs()` + `readDoc(path)` (`:325-329`); texto de render sem "no diff do PR" (`:394`) |
| `docs/runbooks/gate2-review-check.md` | +8/−3 | §O que o check verifica (`:34-41`): parecer procurado exclusivamente no ref alvo; irmãos via API, nunca da árvore do PR |
| `CHANGELOG.md` | +2/−0 | bullet novo em `[Unreleased]` › `Segurança` (`:16`) |
| `tests/gate2-self-review-forge.test.ts` | +175/−0 | 3 casos (forjado no diff, legítimo no ref alvo, forjado + ancestral); `CLEAN_GIT_ENV` para rodar sob hook; fixture em repo git temporário com identidade sintética `t@t.test` |

## Checks determinísticos

Ambiente do revisor: Windows 11 (Git Bash), `git 2.56.1.windows.1`, `node v26.15.1`, `npm 11.6.2`. Worktrees descartáveis em scratch: `wt-head` (`d58c3e9`, `npm ci` próprio — 162 pacotes), `wt-base` (`46530b9`, `node_modules` = junction do `wt-head`; `package.json`/`package-lock.json` com blobs `338db35…`/`ce332f8…` idênticos nos dois commits). Clone canônico do `schemas` intocado (o `scripts/check-gate2-review.mjs` modificado lá é WIP do card `t_494a84b1`/cross-repo, não deste diff).

| Check | Comando · versão | Saída (exit · contagem) | SHA |
| :--- | :--- | :--- | :--- |
| Teste novo (head) | `npx --no-install vitest run tests/gate2-self-review-forge.test.ts` · vitest 4.1.12 | exit 0 · **3 passed** | `d58c3e9` |
| Teste novo contra a base | mesmo arquivo copiado para o `wt-base` (script `46530b9`) | exit 1 · **2 failed / 1 passed** | `46530b9` |
| Testes (suíte) | `npx --no-install vitest run` · vitest 4.1.12 | exit 0 · **5 arquivos / 68 passed** (base sem o teste novo: 4/65) | `d58c3e9` |
| Typecheck | `npm run typecheck` (`tsc --noEmit`) · TypeScript 5.9.3 | exit 0 · 0 erros | `d58c3e9` |
| Lint | `npm run lint` (`eslint .`) · eslint 10.16.0 | exit 0 · **0 erros / 0 warnings** | `d58c3e9` |
| Build | `npm run build` (`tsc`) · TypeScript 5.9.3 | exit 0 | `d58c3e9` |
| `docs:build` | `npm run docs:build` (`typedoc`) · typedoc 0.28.20 | exit 0 · **0 errors / 2 warnings** (baseline) | `d58c3e9` |
| `docs:check` | `npm run docs:check` | exit 0 · `Autodoc sem warning novo (2 no baseline, 2 no código)` | `d58c3e9` |
| `npm audit` | `npm audit --audit-level=high` | exit 0 · **0 vulnerabilities** | `d58c3e9` |
| `npm pack` | `npm pack --dry-run` | exit 0 · 24 arquivos · `estudemarxismo-shared-1.5.0.tgz` | `d58c3e9` |
| Semgrep (incremental) | `semgrep scan --metrics=off --config p/default --config p/secrets --config p/owasp-top-ten --config p/typescript --baseline-commit 46530b9 .` · **1.190.0** | exit 0 · **204 regras em 3 arquivos · 0 findings · 0 errors** (`CHANGELOG.md`, `docs/runbooks/gate2-review-check.md`, `scripts/check-gate2-review.mjs`) | `d58c3e9` |
| Semgrep (teste novo) | `semgrep scan --metrics=off --config p/default --config p/secrets --config p/typescript tests/gate2-self-review-forge.test.ts` · 1.190.0 | exit 0 · **0 findings · 0 errors** (`tests/` é ignorado pelo ignore default do Semgrep — por isso o scan direto) | `d58c3e9` |
| Gitleaks | `gitleaks detect --source . --config .gitleaks.toml --redact --no-banner --log-opts=46530b9..d58c3e9` · **8.30.1** | exit 0 · **1 commit · ~9,64 KB · no leaks found** | `d58c3e9` |
| Trivy | `trivy fs --scanners vuln,secret,misconfig --include-dev-deps --severity CRITICAL,HIGH --exit-code 1 --format json` · **0.77.0** | exit 0 · **1 target `package-lock.json` (lang-pkgs) · 0 vulns · 0 secrets · 0 misconfig**; SBOM CycloneDX **187 componentes** | `d58c3e9` |
| CI (`gh pr checks 25`) | runs `51874261767` (CI), `51874261726` (Security), `51874261722` (GATE 2) | **5 SUCCESS** (`verify` 5/68, `docs`, `Gitleaks`, `Semgrep`, `Trivy` guard `lang-pkgs: 1 · SBOM: 187`) + **1 FAILURE por design** (`GATE 2 — parecer @sec`: é este parecer que o fecha) | `d58c3e9` |
| Dry-run E-D / E-D2 / E-D3 / E-F | `harness.py` (scratch do revisor; repos git temporários, env limpo, `--mode enforce`) | E-D base **0** × head **1**; E-D2 **0**; E-D3 base **0** × head **1**; E-F **1** | `d58c3e9` × `46530b9` |
| Dry-run do gate com este parecer (cross-repo) | `mock_cross_repo.py` (scratch; mock da API `contents/docs/reviews?ref=main` servindo o `wt-docs` do `cms`) + `node scripts/check-gate2-review.mjs --api-base http://127.0.0.1:<port>` | **exit 0** — `✅ Parecer APROVADO localizado — estudemarxismo/cms:docs/reviews/gate2-base-ref-schemas-review.md (head d58c3e9c9dcc = head do PR)` | `d58c3e9` |
| Merge preview (`origin/main` × head) | `git merge-tree --write-tree 46530b90 d58c3e9` | limpo — `6ee13567b74bfe1f8a6da6ec0a75fc9b7a88a72d` | `46530b9` |

### Reprodução passo a passo (harness do revisor)

Harness em Python (stdlib), fora do repo (`t_188fdf87/harness.py` no scratch do kanban): cria um repositório git temporário por cenário (`git init -b main`, commits reais, identidade `t@t.test`), aponta `refs/remotes/origin/main` para o ref alvo e roda `node <script> --repo estudemarxismo/schemas --pr 25 --base <base> --head <head> --author opedropontes --mode enforce` com env limpo (`GIT_DIR`/`GIT_INDEX_FILE`/`GATE2_SIBLINGS` removidos). O script da base é extraído com `git show 46530b9:scripts/check-gate2-review.mjs`.

```bash
# RED/green oficial (vitest) — já reproduzido acima
git -C estudemarxismo-schemas worktree add --detach <san> 46530b901d462d4e31da037354342e659ed6b998
cp <head>/tests/gate2-self-review-forge.test.ts <base>/tests/
node_modules/.bin/vitest run tests/gate2-self-review-forge.test.ts   # 2 failed | 1 passed
node_modules/.bin/vitest run tests/gate2-self-review-forge.test.ts   # no head: 3 passed
```

Fixture do E-D (idêntico ao 1º caso do teste): base vazia (`git commit --allow-empty`), `origin/main` = base; commit de código (`src/evil.ts`); commit com `docs/reviews/forged-review.md` (`verdict: APROVADO`, `pr: "#25"`, `head:` = commit de código, `range: base..code`); rodar o check com `--base base --head head`.

## Rodadas

### Rodada 1 — 2026-12-25 — `APROVADO` · 0 `[BLOQUEANTE]` · 0 `[ALTO]` · 0 `[MÉDIO]` · 4 `[SUGESTÃO]` (S1–S4)

| # | Severidade | Local (`Arquivo:linha`) | Achado | Evidência | Card |
| :--- | :--- | :--- | :--- | :--- | :--- |
| S1 | `[SUGESTÃO]` | `scripts/check-gate2-review.mjs:179` (e `:108-116`) | `readDoc` mantém o fallback `existsSync(path) ? readFileSync(path, 'utf8') : null` (lê o **cwd = árvore do PR**) se `git show <TARGET_REF>:<path>` falhar — contradiz o runbook `:38` ("a árvore do PR nunca é consultada") e o próprio comentário `:176-178`. Inalcançável na config atual do CI: os candidatos vêm do mesmo ref remoto imutável (`ls-tree` e `show` falham juntos) — E-F: sem `origin/main`, lista vazia e exit 1; o fallback nunca é invocado. `loadAllowlist` (`:108-116`) tem o mesmo fallback (pré-existente, fora do diff). Mesmo item S1 da rodada 1 do `site` (fechado em `site#124` por `ba04cc0`, que removeu o fallback de `readDoc` **e** `loadAllowlist`); o `cms`#235 mantém os dois | `:179`; E-F; `grep existsSync` no script do head = 3 (import `:56` + usos `:110` e `:179`; `readFileSync` idem) | `t_ccc89f86` |
| S2 | `[SUGESTÃO]` | `tests/gate2-self-review-forge.test.ts:113-175` | Falta o 4º caso automatizado **E-D3**: base com parecer `REPROVADO`, PR reescreve o mesmo arquivo no diff para `APROVADO` cobrindo o head do código. O comportamento está fechado no head (E-D3: base **0** → head **1**), mas não travado por teste neste repo (o `site` só ganhou o caso na rodada 2 — `site:tests/unit/gate2-self-review-forge.test.ts:191-215`) | E-D3; teste: 3 casos `it` (`:114,:135,:157`) | `t_ccc89f86` |
| S3 | `[SUGESTÃO]` | commit `d58c3e9` | O commit cita apenas o card Kanban (`refs t_3625ab93`), não a Issue de origem `estudemarxismo/site#113` (OPEN) — regra 8 do `AGENTS.md` do `schemas` e regra do PO "Issue criada e referenciada no commit"; mesma classe do S2 do parecer `gate2-anti-forja-schemas` | `git log --format=%s -1 d58c3e9`; `gh issue view 113 -R estudemarxismo/site`; corpo do PR cita a Issue | `t_8fbe4e4c` (escopo ampliado por comentário) |
| S4 | `[SUGESTÃO]` | `CHANGELOG.md:16` | "Mesma classe já corrigida no `site` (#124) e em `estudemarxismo/cms`" — na data do veredito `site#124` e `cms#235` seguem **OPEN** (não mergeados); `origin/main` de `schemas`/`site` ainda roda o script antigo. Sugestão: redigir como correção irmã "em revisão/aprovada nos PRs #124 e #235" (custódia do `@documentador` na entrada de release) | `gh pr view 124 -R estudemarxismo/site` → OPEN; `gh pr view 235 -R estudemarxismo/cms` → OPEN | `t_ccc89f86` |

**Nada disso é `[BLOQUEANTE]`/`[ALTO]`/`[MÉDIO]`:** o bypass de auto-parecer está fechado e reproduzido (E-D 0 → 1; E-D3 0 → 1; teste 2/3 failed no script da base, 3/3 no head), o fluxo legítimo está preservado (E-D2 0), o gate continua barato (~1 s; removeu um `git diff`), nenhum segredo/dado pessoal, nenhuma dependência ou permissão nova.

### Fora do diff — notas de merge (não são achados deste range)

| # | Item | Situação | Evidência |
| :--- | :--- | :--- | :--- |
| N1 | **A classe anti-forja só fecha com `#24` + `#25`** | `schemas#24` (`6678ddf`, workflow rodando o script do ref base via `git archive`) segue OPEN; este PR (#25) corrige o **conteúdo** do script, mas o workflow da `main` ainda executa `node scripts/check-gate2-review.mjs` da árvore do PR (checkout do merge ref) | `gh pr view 24` → OPEN; `.github/workflows/gate2-review.yml:61-62` no head |
| N2 | **Conflito `#24` × `#25` no `CHANGELOG.md`** (linha do topo de `### Segurança` — add/add adjacente) | `git merge-tree --write-tree 6678ddf d58c3e9` → `CONFLICT (content): Merge conflict in CHANGELOG.md`; `docs/runbooks/gate2-review-check.md` faz auto-merge. Quem mergear por último integra `origin/main` (`git merge origin/main`, sem force-push) e mantém os dois bullets | `git merge-tree --write-tree 6678ddf d58c3e9` (exit 1; 1 conflito) |
| N3 | **Definição do workflow ainda vem do merge ref em `pull_request`** | Resíduo pré-existente (um PR que edite o próprio `gate2-review.yml` neutraliza o passo); rastreado em `t_9c23e7de`/`t_56f9aaeb` (`pull_request_target` bloqueado em repo público desde 02/12/2026) | card `t_56f9aaeb` (blocked); `t_9c23e7de` |
| N4 | **Parecer cross-repo depende do merge deste PR docs-only na `main` do `cms`** | Após o merge: re-disparar o `GATE 2` do `schemas#25` (evento `edited` ou `gh run rerun 51874261722`) — o job não roda em push na base. O parecer deste PR tem `head:` exato do `d58c3e9` | `docs/runbooks/gate2-review-check.md:73-74`; run `51874261722` |
| N5 | **Docs PRs irmãos em voo no `cms`:** `#236` (parecer `gate2-anti-forja` de `cms#234`+`schemas#24`) e o parecer do `cms#235` (card `t_1ee3f4e2`, em execução) | Todos adicionam linha(s) no mesmo ponto de `docs/reviews/README.md` (após a linha do `pipeline-conteudo-automerge`); se um mergear antes, o outro integra `origin/main` e soma as linhas | `gh pr view 236` → OPEN |
| N6 | **Bypass do ruleset `protege-main` (`30040968`)** | `OrganizationAdmin` com `bypass_mode: always` — nenhum ruleset constrange o próprio admin; o check torna o caminho irregular explícito/auditável | `docs/runbooks/gate2-review-check.md:123-126`; ruleset via API (`required_status_checks` inclui `GATE 2 — parecer @sec`) |
| N7 | **Ordem de merge** | (1) este parecer na `main` do `cms` (PR docs-only); (2) `#24` e `#25` na ordem que o PO decidir, resolvendo o `CHANGELOG.md` do segundo; (3) re-disparar `GATE 2` de `#25` (e `#24`) depois do parecer na `main` do `cms`; (4) não aplicar `gate2-exempt` | — |

## Fechados

`fechados: []` — rodada 1; nenhum achado de rodada anterior neste documento.

**P1 do parecer `gate2-base-ref` (`t_e3f23a2e`) — fechado neste range:** o vetor "parecer no diff do próprio PR lido de `HEAD_SHA`" está fechado no head `d58c3e9` (E-D e E-D3 = exit 1; E-D2 = exit 0; 3/3 no teste; 2/3 falham no script da base).

## Pendências

| # | Severidade | Descrição | Card | Dono |
| :--- | :--- | :--- | :--- | :--- |
| S1 | `[SUGESTÃO]` | `readDoc`/`loadAllowlist` mantêm fallback de disco (cwd) se `git show <TARGET_REF>:...` falhar — remover (alinha com `site#124`/`ba04cc0` e com o runbook `:38`) | `t_ccc89f86` | `@infra` |
| S2 | `[SUGESTÃO]` | Adicionar 4º caso **E-D3** ao teste (reescrita `REPROVADO`→`APROVADO` no diff ⇒ exit 1) | `t_ccc89f86` | `@infra` |
| S4 | `[SUGESTÃO]` | Precisão do `CHANGELOG.md:16`: `site#124`/`cms#235` ainda OPEN | `t_ccc89f86` | `@infra`/`@documentador` |
| S3 | `[SUGESTÃO]` | Commit `d58c3e9` cita só o card kanban; referenciar `estudemarxismo/site#113` nas próximas iterações | `t_8fbe4e4c` | `@infra` |

## LGPD

| # | Item | Resultado | Evidência / motivo do N/A |
| :--- | :--- | :--- | :--- |
| 1 | Base legal e finalidade | `N/A` | Sem tratamento novo de dado pessoal: diff é CI/CD (script, teste, runbook, CHANGELOG). |
| 2 | Minimização | `N/A` | Nenhum dado novo coletado ou armazenado. |
| 3 | PII em logs/URLs/analytics | `OK` | A saída do gate lista caminhos `docs/reviews/*` e short SHAs de commits; nenhum nome, e-mail, IP ou token; `GITHUB_STEP_SUMMARY` inalterado no formato. |
| 4 | Dado de menor | `N/A` | `sem coleta de dado de menor no portal` — inalterado. |
| 5 | Retenção e descarte | `OK` | Repos sintéticos das reproduções ficam no scratch do revisor (fora do repo); testes usam `mkdtempSync` + `rmSync` no `afterAll`. |
| 6 | Direitos do titular | `N/A` | Nenhum dado pessoal novo; direitos inalterados. |
| 7 | Fixtures e ambientes não-produção | `OK` | Fixtures com identidade sintética (`t@t.test`, `test`) e TLD `.test`; nenhum dado real de criança ou adulto. |

## STRIDE

`risco_efetivo: alto` (endurecimento de gate de segurança que governa o merge na `main`; card de infra/CI, sem spec).

| Categoria | Ameaça | Mitigação verificada | Evidência (`path:line`) / teste | Situação |
| :--- | :--- | :--- | :--- | :--- |
| **S** — Falsificação | PR inclui `docs/reviews/<x>-review.md` forjado (`verdict: APROVADO`, `pr: "#25"`, `head` ancestral) no próprio diff para ficar verde sem revisão | Lista e conteúdo dos pareceres vêm **só** do ref alvo (`ls-tree` + `git show TARGET_REF:path`); doc do diff não é listado nem lido | `scripts/check-gate2-review.mjs:170-180,325-330`; E-D (0 → 1); teste `:114-133` | **OK** |
| **T** — Adulteração | PR **reescreve** no diff um parecer que na base é `REPROVADO` (ou altera um `APROVADO` de outrem) | Conteúdo lido só do ref alvo; a versão do diff não é consultada | `:170-180`; E-D3 (0 → 1) — ressalva S2 (sem teste dedicado) | **OK** — S2 (cobertura) |
| **R** — Repúdio | Não fica registrado qual ref julgou o PR | Cabeçalho do report traz `Modo`, `Allowlist` (`origin/main:docs/release-paths.txt`) e candidatos com o motivo do descarte | saída do check (CI run `51874261722`, log do head) | **OK** |
| **I** — Vazamento | A mudança passa a expor segredo/dado | Diff sem segredo (Gitleaks 0); saída só caminhos/SHAs; sem nova permissão (job `contents: read`, `pull-requests: read`) | Gitleaks 8.30.1 (1 commit, 0 leaks); diff de 4 arquivos | **OK** |
| **D** — Negação de serviço | O scan de pareceres encarece o job | O diff **removeu** um `git diff` (`inPr`); `ls-tree` + `git show` por doc; `timeout-minutes: 5` inalterado; CI GATE 2 ~14 s | run `51874261722` (14 s); E-D2 | **OK** |
| **E** — Elevação de privilégio | Gate tornar-se bypassável e liberar merge sem revisão | Vetor do diff fechado (E-D/E-D3); resíduos mapeados em N1/N2/N3/S1 | E-D/E-D2/E-D3; N1/N3/S1 | **OK** — ressalvas N1/N3/S1 documentadas |

## Não verificado neste range

- **Busca cross-repo real via GitHub API** (fora do dry-run com mock): o caminho cross-repo não foi alterado pelo diff; o CI do head já o executou (listou os candidatos de `cms`/`site`, log do run `51874261722`) e o `guard` real será o `GATE 2` do `#25` depois deste parecer na `main` do `cms` (com o marker `cross_repo: "estudemarxismo/schemas#25"`).
- **`pull_request_target` / definição do workflow do ref base:** fora deste diff (N1/N3).
- **Re-execução do `GATE 2` no `#25` após o merge deste parecer:** o workflow só roda em eventos de PR; precisa de `edited`/`gh run rerun` (N4).

## Checklist de merge / release

- [x] Diff = 1 commit em `ci/gate2-base-ref-t_3625ab93`; sem `package.json`/lock (sem bump — `ci`/`test`).
- [x] `CHANGELOG.md` `[Unreleased]` › `Segurança` preenchido (sem bump de versão; `RELEASES.md` não muda).
- [x] CI do head: 5 SUCCESS + `GATE 2` FAIL por design (fecha com este parecer cross-repo na `main` do `cms`).
- [x] Merge **squash** na `main` (GATE 2 do PO); rollback: `git revert <squash>` em PR de revert com `Refs #113` (o diff não toca runtime).
- [x] Condições de merge: (1) este parecer na `main` do `cms` (PR docs-only); (2) re-disparar o `GATE 2` do `#25` depois disso; (3) não aplicar `gate2-exempt`; (4) resolver o conflito de `CHANGELOG.md` com `#24` (N2).
- [x] Pós-merge: `#24` (workflow do ref base) e `t_ccc89f86` (S1/S2/S4) e `t_8fbe4e4c` (S3).

## Referências

- Card `t_188fdf87` · implementação `t_3625ab93` · Issue `estudemarxismo/site#113` · PR `estudemarxismo/schemas#25` (head `d58c3e9`)
- Parecer irmão (mesma rodada, outro repo): `gate2-anti-forja-schemas-review.md` (`estudemarxismo/schemas#24`, head `6678ddf`) — em PR docs-only próprio no `cms`
- `scripts/check-gate2-review.mjs` · `docs/runbooks/gate2-review-check.md` · `.github/workflows/gate2-review.yml` · `CHANGELOG.md` · `tests/gate2-self-review-forge.test.ts`
- Ruleset `protege-main` (`id 30040968`): `GATE 2 — parecer @sec` em `required_status_checks`; bypass `OrganizationAdmin`
- Evidência de repro do revisor (scratch, fora do repo): `harness.py`, `harness-out.json`, `dry/ed*`, `semgrep-head.json`, `semgrep-test.json`, `trivy-head.json`, `sbom-head.cdx.json`
