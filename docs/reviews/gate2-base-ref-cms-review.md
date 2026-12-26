---
feature: gate2-base-ref-cms
issue: "#113"
pr: "#235"
range: ef307acf299f8569609d91a27e2c5008a51818ee..ae5b4992d639fb52ecd73deed5578fb1b1c9afb2
head: ae5b4992d639fb52ecd73deed5578fb1b1c9afb2
reviewed_at: 2026-12-25T22:55:00-03:00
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
  semgrep: PASS
  trivy: PASS
  gitleaks: PASS
fechados: []
---

# Review `@sec` — `gate2-base-ref-cms` — PR #235 (GATE 2 lê o parecer só do ref base)

- **Card:** `t_1ee3f4e2` (implementação `t_3625ab93`, `@infra`) · **Issue:** `estudemarxismo/site#113` (OPEN; issue cross-repo — o `cms` não tem issue própria desta feature) · **PR:** `estudemarxismo/cms#235` (`main` ← `ci/gate2-base-ref-t_3625ab93`)
- **Head congelado:** `ae5b4992d639fb52ecd73deed5578fb1b1c9afb2` (`ci(gate2): lê o parecer só do ref base, nunca do diff do PR (anti-forja, refs t_3625ab93)`)
- **Base / merge-base:** `ef307acf299f8569609d91a27e2c5008a51818ee` (`= origin/main`, ancestral do head; `git merge-tree --write-tree ef307ac ae5b499` = `2676ef79…` = **árvore do próprio head** ⇒ merge limpo, sem drift)
- **Range congelado:** `ef307acf299f8569609d91a27e2c5008a51818ee..ae5b4992d639fb52ecd73deed5578fb1b1c9afb2` — **1 commit**, **4 arquivos**, +200/−15
- **Revisor:** @sec (AppSec + QA) · **Rodada:** 1 · **Data:** 25/12/2026
- **Veredito:** **`APROVADO`** para o range congelado — 0 `[BLOQUEANTE]`, 0 `[ALTO]`, 0 `[MÉDIO]`, **4 `[SUGESTÃO]`** (todas com card; uma delas é a metade de `docs` que o site já corrigiu em `ba04cc0` e que este PR não espelhou).
- **Estado do PR no veredito (25/12/2026 22:55 UTC-3):** OPEN, `headRefOid=ae5b4992d639…`, `baseRefOid=ef307acf299f…`, `mergeable=MERGEABLE`, `mergeStateStatus=BLOCKED` **apenas** pelo check obrigatório `GATE 2 — parecer @sec` (run `51874257452`, job `160378422615`: `❌ Sem parecer APROVADO cobrindo este head` · `RESULT: FAIL (exit 1)` — é **este parecer** que o fecha depois de entrar na `main`). Os outros 6 checks no mesmo SHA estão verdes (detalhe em §Checks).

## Resumo executivo

O PR fecha a **metade "conteúdo"** da anti-forja do GATE 2 no `cms` (a outra metade — o workflow executar o check a partir do ref base — é o PR irmão #234, `t_37f37a63`): `scripts/check-gate2-review.mjs` deixa de incluir no conjunto de candidatos os `docs/reviews/*-review.md` que existem só no diff do PR (`listReviewDocs().inPr`) e deixa de ler `HEAD_SHA:<path>` (`readDoc(path, preferHead)`). A lista passa a vir **só** de `git ls-tree <TARGET_REF> docs/reviews` (`:124-127`) e o conteúdo **só** de `git show <TARGET_REF>:<path>` (`:129-137`); o loop (`:168`) e a mensagem de render (`:217`) foram ajustados. Antes, um colaborador com push forjava o check obrigatório incluindo um parecer `APROVADO` no próprio diff, com `head:` de um commit anterior do PR (o drift docs-only era aceito pela regra de ancestralidade).

**Reproduzido por mim (não pelo relato do autor):**

| Cenário | Script da base (`ef307ac`) | Script do head (`ae5b499`) |
| :--- | :--- | :--- |
| Teste novo `apps/api/tests/gate2-self-review-forge.test.ts` (3 casos) | **2 failed · 1 passed** (`expected +0 to be 1` nos dois casos "forjado"; controle positivo `legit` passa) | **3 passed** |
| Caso 1 — parecer forjado só no diff | exit `0` (`✅ Parecer APROVADO localizado — docs/reviews/forged-review.md`) | exit `1` (`❌ Sem parecer APROVADO`) |
| Caso 2 — parecer legítimo já no ref alvo | exit `0` | exit `0` (`✅ … legit-review.md`) |
| Caso 3 — forjado + head ancestral (drift docs-only) | exit `0` | exit `1` |
| **E-D3 (analogia do site) — base tem parecer `REPROVADO`, PR reescreve para `APROVADO` no diff cobrindo o head** | **exit `0`** (`Parecer APROVADO localizado — rewrite-review.md (head … é ancestral; drift pós-review docs-only (1 arquivo(s)))`) | **exit `1`** (`verdict=REPROVADO` no candidato vindo do ref alvo) |

O caso legítimo continua passando (candidato em `origin/main` com `pr:#198` e `head` = head do PR → `exit 0`), e o fluxo real do PR confirma o novo comportamento: o job `GATE 2` de `#235` (run `51874257452`) listou os pareceres de `origin/main` (`docs/reviews/a10-…`, `paleta-d8-…`, …) e recusou todos por `pr=#N ≠ #235` — nenhum candidato veio do diff.

**Achados:** nenhum `[BLOQUEANTE]`/`[ALTO]`/`[MÉDIO]`. Quatro `[SUGESTÃO]`:

- **S1** — `readDoc` (`:133`) e `loadAllowlist` (`:84`) ainda caem para o disco (cwd) se `git show <TARGET_REF>:<path>` falhar, e o runbook (`:41-42`) afirma "a árvore do PR nunca é consultada" — literalmente falso nesse caminho. **Mesma classe já fechada no site** (`ba04cc0`, card `t_1f386a0d`) e não espelhada aqui. Não explorável na configuração do CI (`fetch-depth: 0`; `origin/main` tem `docs/release-paths.txt`; ref ausente derruba `ls-tree` e `show` juntos ⇒ fail-closed) — é defesa em profundidade + coerência com o runbook.
- **S2** — falta o 4º caso automatizado do gatilho E-D3 (reescrita `REPROVADO`→`APROVADO` no diff). O fix cobre (probe acima: base `0` → head `1`); só não há teste de regressão (o site tem em `tests/unit/gate2-self-review-forge.test.ts:191-215`).
- **S3** — precisão documental: `CHANGELOG.md:48` diz "Mesma classe já corrigida no `site` (#124) e em `estudemarxismo/schemas`" com **os dois PRs ainda abertos** (`site#124` head `beb7db9` OPEN, `schemas#25` head `d58c3e9` OPEN, `main` do `schemas` ainda com `inPr` = 4 ocorrências) e usa o rótulo "E-D" que no `cms` nomeia outro cenário; `scripts/check-gate2-review.mjs:14` cita "P1 do parecer `gate2-base-ref`" — parecer que não existe em `docs/reviews/` do `cms` (é do `site`).
- **S4** — o commit `ae5b499` cita só o card (`refs t_3625ab93`), não a Issue `estudemarxismo/site#113` (mesma classe do S2 do parecer do #234; entra no card `t_8fbe4e4c`).

**Escopo cirúrgico:** `git diff --name-only ef307ac..ae5b499` = exatamente os 4 arquivos do card (`scripts/check-gate2-review.mjs`, `docs/runbooks/gate2-review-check.md`, `CHANGELOG.md`, `apps/api/tests/gate2-self-review-forge.test.ts`). Nada de `package.json`/lock/`.npmrc`/workflow; nenhuma dependência nova; a única remoção é o próprio mecanismo `inPr`/`preferHead` (pedido).

**Condições de merge (fora do diff, não são achados deste range):** (C1) o PR irmão **#234** (workflow anti-forge) segue **aberto** — enquanto não entra, o job ainda executa o `scripts/check-gate2-review.mjs` da árvore do PR (um PR que edite o próprio script ainda forja o check; é a classe que o #234 fecha, `t_37f37a63`/`t_10a6a8cb`, head do #234 já andou `9115fc5 → 86a443d`); (C2) **#234 × #235 conflitam em `CHANGELOG.md`** (`git merge-tree --write-tree 9115fc5 ae5b499` → `CONFLICT (content): Merge conflict in CHANGELOG.md`, `cb8783b`; o runbook faz auto-merge) — quem entrar por último resolve a linha; (C3) depois de este parecer entrar na `main` (PR docs-only), **re-disparar o `GATE 2` do #235** (`edited`/rerun), porque o check só roda em evento de PR.

## Escopo do diff (1 commit, 4 arquivos, +200/−15)

| Arquivo | Δ | O que muda |
| :--- | :--- | :--- |
| `scripts/check-gate2-review.mjs` | +14/−13 | `listReviewDocs()` retorna só o array de `git ls-tree TARGET_REF docs/reviews` (sem `inPr`, `:124-127`); `readDoc(path)` só `git show TARGET_REF:path` (sem `preferHead`/`HEAD_SHA`, `:129-137`, mantendo o fallback de disco — S1); `const all = listReviewDocs()` (`:168`); `readDoc(path)` (`:171` antes); mensagem de render sem "ou no diff do PR" (`:217`); comentário anti-forja no cabeçalho (`:14-19`) |
| `apps/api/tests/gate2-self-review-forge.test.ts` | +175 | 3 casos com repositórios git temporários reais e `--mode enforce`: forjado só no diff (`exit 1`, sem listar o forjado), legítimo no ref alvo (`exit 0`, `PASS`), forjado + head ancestral (`exit 1`); `CLEAN_GIT_ENV` sanitiza `GIT_DIR`/`GIT_INDEX_FILE` (o hook `pre-commit` exporta esses vars) |
| `docs/runbooks/gate2-review-check.md` | +7/−2 | §O que o check verifica: "exclusivamente na `main`", parecer só no diff é ignorado, fonte `ls-tree`+`git show` (`:36-42`) — ressalva S1 na frase "a árvore do PR nunca é consultada" |
| `CHANGELOG.md` | +4 | `[Unreleased]` › `### Segurança` (`:46-48`) — ressalvas S3 |

**Escopo cirúrgico:** 4 arquivos = os do card; nenhuma remoção silenciosa; nenhum `|` de tabela fora do lugar; sem dependência nova.

## Contrato × card `t_1ee3f4e2`

| Pede | Verificado no head | Situação |
| :--- | :--- | :--- |
| `listReviewDocs()` sem o diff do PR | `scripts/check-gate2-review.mjs:124-127` (`git ls-tree -r --name-only TARGET_REF -- docs/reviews`); grep `inPr` no script = 0 | OK |
| `readDoc()` sem `preferHead`/`HEAD_SHA` | `:129-137`; grep `preferHead`/`HEAD_SHA` no script = 0 | OK — ressalva S1 (fallback de disco mantido) |
| Loop e render ajustados | `:168` `const all = listReviewDocs()`; `:217` "visível em `TARGET_REF`"; `readDoc(path)` sem 2º argumento | OK |
| **RED** na base `ef307ac`: 2 failed · 1 passed | worktree `rev-235-pre` (`git archive ef307ac` + teste do head): **2 failed · 1 passed** (`expected +0 to be 1`) | OK — reproduzido |
| **GREEN** no head: 3 passed (forjado 1 · legítimo 0 · forjado+ancestral 1) | `npx vitest run apps/api/tests/gate2-self-review-forge.test.ts` → **3 passed**; probe E-D3: base `0` → head `1` | OK — reproduzido |
| Suíte completa 114 arquivos / 961 passed | `VITEST_MAX_WORKERS=4 npm test` → **114/961** (2 execuções) | OK — reproduzido |
| Runbook e CHANGELOG no mesmo diff | `docs/runbooks/gate2-review-check.md:36-42`; `CHANGELOG.md:46-48`; nada solto em `docs/` | OK — ressalvas S1/S3 |
| Teste de regressão espelha o do site | 3 casos (site tem 4 — falta E-D3, S2); `CLEAN_GIT_ENV` correto (roda sob o hook `pre-commit`) | OK — ressalva S2 |
| Checks determinísticos (testes, lint, typecheck, markdownlint, gitleaks, semgrep, trivy) | §Checks (comandos, versões, exit, contagem, SHA) | OK |
| Parecer por PR docs-only validado no GATE 2 do #235 | este arquivo (`pr: "#235"`, `head: ae5b499…`) + linha em `docs/reviews/README.md`; dry-run do parser em `--target HEAD` antes do push | OK |

## Checks determinísticos

Ambiente do revisor: Windows 11 (Git Bash), `git 2.56.1.windows.1`, `node v26.15.1`, `npm 11.6.2`. Worktrees descartáveis em `sec/cache/scratch`: `rev-235` (head `ae5b499`, detached, `git status --short` = 0 linhas), `rev-235-pre` (`git archive ef307ac` + teste do head), `rev-235-docs` (este parecer, branch `docs/reviews-gate2-base-ref-cms-t_1ee3f4e2` sobre `origin/main` `ef307ac`). `node_modules` de `rev-235` e `rev-235-pre` = junction do worktree `t_37f37a63/wt-cms` (commit `9115fc5`, `package.json`/`package-lock.json`/`.npmrc` idênticos ao head — `git diff 9115fc5..ae5b499 -- package.json package-lock.json .npmrc apps/*/package.json` = vazio; junction verificada com `fs.lstatSync().isSymbolicLink() = true`). Probe E-D3 em `sec/cache/scratch/rev-235-ed3-probe.cjs`; relatórios em `sec/cache/scratch/rev-235-{semgrep,semgrep-base,trivy,sbom}.json`.

| Check | Comando · versão | Saída (exit · contagem) | SHA |
| :--- | :--- | :--- | :--- |
| Escopo do diff | `git diff --stat ef307ac..ae5b499`; `git log --oneline ef307ac..ae5b499` | exit 0 · **1 commit · 4 arquivos · +200/−15** | `ae5b499` |
| Base ancestral / merge-tree | `git merge-base --is-ancestor ef307ac ae5b499`; `git merge-tree --write-tree ef307ac ae5b499` | exit 0 · tree `2676ef79…` = `ae5b499^{tree}` (merge limpo) | `ef307ac` |
| Testes (suíte) | `VITEST_MAX_WORKERS=4 npm test` · vitest 4.1.12 | exit 0 · **114 arquivos / 961 passed** (52,73 s; repetido = 114/961) | `ae5b499` |
| Teste novo (head) | `npx vitest run apps/api/tests/gate2-self-review-forge.test.ts` · vitest 4.1.12 | exit 0 · **3 passed** | `ae5b499` |
| Teste novo contra a base | mesmo arquivo copiado para `rev-235-pre` (`ef307ac`) | exit 1 · **2 failed / 1 passed** (`expected +0 to be 1`) | `ef307ac` |
| Probe E-D3 (antigo × novo) | `node rev-235-ed3-probe.cjs` (fixture própria, `--mode enforce`, `pr #198`) | **antigo exit 0 × novo exit 1** (`verdict=REPROVADO`) | `ef307ac` × `ae5b499` |
| Lint | `npm run lint` · eslint 9.39.5 | exit 0 · **0 erros / 46 warnings** `complexity` (pré-existentes; `main`/`render` do script são 2 deles) | `ae5b499` |
| Typecheck | `npm run typecheck` (api + web) · tsc 5.9.3 | exit 0 | `ae5b499` |
| Markdown | `npm run lint:md` · markdownlint-cli2 0.24.2 | exit 0 · **100 arquivos · 0 issues** | `ae5b499` |
| TSDoc dos exports | `npm run check:exports-doc` | exit 0 · **637 exports / 94 arquivos** | `ae5b499` |
| Semgrep (local) | `semgrep scan --config p/default --config p/secrets --config p/owasp-top-ten --config p/typescript --metrics=off --json` nos 2 arquivos de código do diff · 1.190.0 | exit 0 · **214 regras / 2 arquivos / 1 finding WARNING / 0 errors** — `javascript.lang.security.audit.detect-non-literal-regexp` em `scripts/check-gate2-review.mjs:79` (`globToRe`), **pré-existente** (idêntico no script da base, linha 73: mesmo 1 finding) | `ae5b499` |
| Gitleaks | `gitleaks detect --source . --config .gitleaks.toml --redact --no-banner --log-opts=ef307ac..ae5b499 --exit-code 1` · 8.30.1 | exit 0 · **1 commit · ~9,56 KB · no leaks found** | `ae5b499` |
| Trivy | `trivy fs --scanners vuln,secret,misconfig --severity CRITICAL,HIGH --exit-code 1 --format json` · 0.77.0 | exit 0 · **0 CRITICAL/HIGH** · `Results`: `lang-pkgs` `package-lock.json` (0 vulns) + `config` `Dockerfile` (0 misconfig); **SBOM 96 componentes** (não é verde vazio) | `ae5b499` |
| CI no head | `gh pr checks 235` · `gh run view 51874257464` | **6 pass** (`Supply-chain, Lint, Typecheck, Unit & Build` attempt 2; `Autodoc`; `E2E editorial`; `Gitleaks`; `Semgrep`; `Trivy`) + **1 fail por design** (`GATE 2 — parecer @sec`, run `51874257452`, job `160378422615`) | `ae5b499` |
| Flake do CI (attempt 1) | `gh run view 51874257464 --log-failed`; rerun `gh run rerun 51874257464 --failed` | attempt 1: `apps/web/tests/sidebar.test.tsx:90` (`D1 — Ctrl+B…`, `data-collapsed="false"`) — **1 failed / 960 passed**; **rerun attempt 2 = success no mesmo SHA**; local `sidebar.test.tsx` **3/3 passed** (3 execuções) e suíte **2× 114/961** ⇒ **flake**, não atribuível ao diff (o diff não toca `apps/web`) | `ae5b499` |
| GATE 2 do PR (antes deste parecer) | job `160378422615` (run `51874257452`) | `❌ Sem parecer APROVADO cobrindo este head` · `Modo: enforce` · allowlist `origin/main:docs/release-paths.txt (docs/**, CHANGELOG.md)` · candidatos de `origin/main` recusados por `pr ≠ #235` | `ae5b499` |
| Merge-tree #234 × #235 | `git merge-tree --write-tree 9115fc5 ae5b499` | **CONFLICT (content) em `CHANGELOG.md`** (`cb8783b`); `docs/runbooks/gate2-review-check.md` auto-merge limpo — condição C2 | `9115fc5` |
| PR `estudemarxismo/site#124` | `gh pr view 124 --json state,headRefOid` | **OPEN**, head `beb7db9` (evidência do S3) | — |
| PR `estudemarxismo/schemas#25` | `gh pr view 25 --json state,headRefOid`; `gh api …/contents/scripts/check-gate2-review.mjs?ref=main` | **OPEN**, head `d58c3e9`; `main` do schemas ainda com `inPr` = **4** ocorrências (evidência do S3) | — |

**Leitura dos checks:** o diff não altera dependência, lockfile, workflow ou permissão; o único achado de scanner é um WARNING pré-existente do Semgrep (regex construída da allowlist confiável de `origin/main`), fora do diff; o `Supply-chain` do CI caiu uma vez num teste de web **não tocado** pelo PR e passou no rerun do mesmo SHA — flake documentado, sem relação com o range.

## Rodadas

### Rodada 1 — 2026-12-25 — `APROVADO` · 0 `[BLOQUEANTE]` · 0 `[ALTO]` · 0 `[MÉDIO]` · 4 `[SUGESTÃO]`

| # | Severidade | Local (`Arquivo:linha`) | Achado | Evidência |
| :--- | :--- | :--- | :--- | :--- |
| S1 | `[SUGESTÃO]` | `scripts/check-gate2-review.mjs:133` e `:84`; `docs/runbooks/gate2-review-check.md:41-42` | `readDoc` e `loadAllowlist` **mantêm o fallback para o disco (cwd)** (`?? (existsSync(…) ? readFileSync(…) : null)`) enquanto o runbook diz que "a árvore do PR nunca é consultada". Classe já fechada no `site` (`ba04cc0`, card `t_1f386a0d`) e não espelhada aqui. Não explorável no CI atual (clone completo; `origin/main` tem `docs/release-paths.txt`; ref ausente derruba `ls-tree`+`show` juntos). | `grep -n existsSync scripts/check-gate2-review.mjs` → `:84`, `:133`; `import { existsSync, readFileSync, appendFileSync }` (`:38`); probe: `git show` que falha devolve `null` só no código do site, aqui cai no cwd |
| S2 | `[SUGESTÃO]` | `apps/api/tests/gate2-self-review-forge.test.ts` (3 casos; falta o 4º) | Falta teste automatizado do gatilho **E-D3** (base com parecer `REPROVADO`, PR reescreve para `APROVADO` no diff cobrindo o head). O fix cobre (probe: base `0` → head `1`), mas não há regressão automatizada; o site tem o 4º caso (`tests/unit/gate2-self-review-forge.test.ts:191-215`, `ba04cc0`). | `node rev-235-ed3-probe.cjs` → `RESULT: antigo=0 novo=1`; `grep -c "it(" ` = 3 casos úteis (`:114`, `:135`, `:157`) |
| S3 | `[SUGESTÃO]` | `CHANGELOG.md:48`; `scripts/check-gate2-review.mjs:14` | Precisão documental: (a) CHANGELOG diz "Mesma classe já corrigida no `site` (#124) e em `estudemarxismo/schemas`" com **os dois PRs abertos** (`site#124` OPEN `beb7db9`; `schemas#25` OPEN `d58c3e9`; `main` do schemas ainda com `inPr`); (b) o mesmo bullet rotula o dry-run de "(E-D)", que no `cms` nomeia outro cenário (ref sem `scripts/`, parecer do #234); (c) o comentário do script cita "P1 do parecer `gate2-base-ref`", parecer que não existe em `docs/reviews/` do `cms` (é do `site`). | `gh pr view 124/25 --json state`; `gh api repos/estudemarxismo/schemas/contents/scripts/check-gate2-review.mjs?ref=main` (4× `inPr`); `grep -rn "gate2-base-ref" docs/reviews/` = 0 |
| S4 | `[SUGESTÃO]` | commit `ae5b499` | O commit cita só o card (`refs t_3625ab93`), não a Issue `estudemarxismo/site#113` (regra do PO "Issue referenciada no commit"); mesma classe do S2 do parecer do #234. | `git log --format=%s ae5b499`; `gh issue view 113 -R estudemarxismo/site` = OPEN |

**Nada disso bloqueia:** o defeito de auto-parecer está fechado (forjado no diff: `0` → `1`; legítimo: `0`; forjado + ancestral: `0` → `1`; E-D3: `0` → `1`), com o fluxo legítimo preservado; sem segredo, sem dado pessoal, sem regressão; `readDoc`/`loadAllowlist` são defesa em profundidade e precisão documental.

**Detalhe do S1 (por que não é `[MÉDIO]`):** a chave é `tryGit(['show', `${TARGET_REF}:${path}`]) ?? (existsSync(path) ? readFileSync(path, 'utf8') : null)`. Os `path` vêm de `git ls-tree TARGET_REF docs/reviews`, ou seja, existem na árvore do ref alvo. No job do GATE 2 o checkout tem `fetch-depth: 0` (objetos completos) e `GATE2_TARGET_REF=origin/main`; se `origin/main` não existir, `ls-tree` falha e a lista é vazia (fail-closed, sem fallback). Para acionar o fallback seria preciso `ls-tree` listar um caminho cujo objeto `git show` não consiga ler — não ocorre em clone completo com o allowlist presente (`origin/main:docs/release-paths.txt` existe, conferido pelo próprio job do #235: `Allowlist: origin/main:docs/release-paths.txt (docs/**, CHANGELOG.md)`). Fica como `[SUGESTÃO]` (defesa em profundidade) e vira card; a frase do runbook deve passar a ser literalmente verdadeira quando o fallback cair (como no `site`).

**Detalhe do S2:** o cenário E-D3 é o único que a remoção de `preferHead` protege sem estar coberto por teste: no script da base `readDoc(path, docs.inPr.includes(path))` lia `HEAD_SHA:<path>` e aceitava a reescrita `REPROVADO`→`APROVADO`; no head lê `origin/main:<path>` e recusa (`verdict=REPROVADO`). Probe com repo temporário e o env do job (`--mode enforce`): antigo exit `0` (`✅ Parecer APROVADO localizado — docs/reviews/rewrite-review.md (head … é ancestral; drift pós-review docs-only (1 arquivo(s)))`) × novo exit `1` (`❌ Sem parecer APROVADO cobrindo este head`, `- docs/reviews/rewrite-review.md — verdict=REPROVADO`). O caso é exatamente o que faltou no site e entrou lá em `ba04cc0` (S4 do parecer do site).

**Detalhe do S3:** o bullet do CHANGELOG é o registro público da correção; descrever PR aberto como "já corrigida" e reusar um rótulo de cenário de outro parecer são nits de documentação. O item (c) está no script (`:14`), então corrigi-lo depois do parecer exigiria nova rodada; os itens (a) e (b) são `CHANGELOG.md` (allowlist) e podem entrar por commit docs-only no #235 sem invalidar este parecer (drift docs-only aceito pela regra de ancestralidade). Cards: `t_747bc099` (infra: S1/S2/S3b) e `t_8facd9cf` (documentador: S3a).

## Fechados

`fechados: []` — rodada 1; nenhum achado de rodada anterior neste documento.

## Pendências

| # | Severidade | Descrição | Card | Dono |
| :--- | :--- | :--- | :--- | :--- |
| S1 | `[SUGESTÃO]` | `readDoc`/`loadAllowlist` ainda caem para o disco (cwd) se `git show` falhar + runbook "a árvore do PR nunca é consultada" | `t_747bc099` | `@infra` |
| S2 | `[SUGESTÃO]` | Falta o 4º caso (E-D3: reescrita `REPROVADO`→`APROVADO` no diff) em `apps/api/tests/gate2-self-review-forge.test.ts` | `t_747bc099` | `@infra` |
| S3a | `[SUGESTÃO]` | `CHANGELOG.md:48` — "já corrigida" para `site#124`/`schemas#25` ainda ABERTOS e rótulo "(E-D)" que no `cms` é outro cenário | `t_8facd9cf` | `@documentador` |
| S3b | `[SUGESTÃO]` | `scripts/check-gate2-review.mjs:14` cita "parecer `gate2-base-ref`", inexistente em `docs/reviews/` do `cms` (é do `site`) | `t_747bc099` | `@infra` |
| S4 | `[SUGESTÃO]` | Commit `ae5b499` cita só o card (`refs t_3625ab93`), não a Issue `estudemarxismo/site#113` | `t_8fbe4e4c` (comentário `683`) | `@infra` |

## Condições de merge / fora do diff

| # | Item | Situação | Evidência |
| :--- | :--- | :--- | :--- |
| C1 | PR irmão **#234** (workflow executa o check do ref base) ainda **aberto** — enquanto não entra, o job ainda roda o script da árvore do PR | Fora do range (classe do `t_37f37a63`; M1 do parecer do #234 = `t_10a6a8cb`, `running`) | `gh pr view 234 --json state,headRefOid` (head `9115fc5 → 86a443d`); `gate2-review.yml` da `main` ainda com `run: node scripts/check-gate2-review.mjs` |
| C2 | **#234 × #235 conflitam em `CHANGELOG.md`** | Resolver no PR que entrar por último (manter as duas entradas de `[Unreleased] › Segurança`); o runbook auto-mergeia | `git merge-tree --write-tree 9115fc5 ae5b499` → `CONFLICT (content) em CHANGELOG.md` (`cb8783b`) |
| C3 | Depois deste parecer na `main` (PR docs-only), **re-disparar o `GATE 2` do #235** (`edited`/rerun) | O check só roda em evento de PR; sem novo push no #235 o parecer vale pelo mesmo `head ae5b499` | `gate2-review.yml` `on: pull_request: types: [opened, synchronize, reopened, ready_for_review, labeled, unlabeled, edited]` |
| C4 | Follow-up docs-only no #235 (ex.: S3a) não invalida este parecer | `CHANGELOG.md`/`docs/**` estão na allowlist ⇒ drift docs-only aceito; qualquer commit em `scripts/**`/testes exige **nova rodada** | `docs/release-paths.txt`; regra de ancestralidade em `scripts/check-gate2-review.mjs:139-150` |

## LGPD

| # | Item | Resultado | Evidência / motivo do N/A |
| :--- | :--- | :--- | :--- |
| 1 | Base legal e finalidade | `N/A` | Sem tratamento novo de dado pessoal: diff é CI/CD (script de gate, teste, runbook, CHANGELOG). |
| 2 | Minimização | `N/A` | Nenhum dado coletado/armazenado; o script lê apenas metadados git (`ls-tree`/`show`/`merge-base`/`diff`). |
| 3 | PII em logs/URLs | `OK` | A saída do gate lista caminhos `docs/reviews/*-review.md` e short SHAs; `GITHUB_STEP_SUMMARY` sem nome/e-mail/token. O diff não adiciona `console.*` nem log. |
| 4 | Dado de menor | `N/A` | `sem coleta de dado de menor no portal` — inalterado. |
| 5 | Retenção e descarte | `OK` | Fixtures do teste novo são `mkdtempSync(tmpdir(), 'gate2-forge-')` + `rmSync` no `afterAll` (fora do repo); probe do revisor em scratch, apagado no fim do script. |
| 6 | Direitos do titular | `N/A` | Nenhum dado pessoal novo; direitos inalterados. |
| 7 | Fixtures e ambientes não-produção | `OK` | Repos sintéticos do teste com identidade `user.email=t@t.test` (TLD `.test`), `pr #198` fictício; nenhum dado real. |

## STRIDE

`risco_efetivo: alto` (endurecimento de gate obrigatório que governa o merge na `main`; mudança de segurança/CI, sem spec).

| Categoria | Ameaça | Mitigação verificada | Evidência (`path:line`) / teste | Situação |
| :--- | :--- | :--- | :--- | :--- |
| **S** — Falsificação (Spoofing) | Colaborador com push forja um parecer `APROVADO` no diff do próprio PR para o check obrigatório ficar verde sem review | Parecer procurado só no ref alvo (`ls-tree` + `show` de `TARGET_REF`); `inPr`/`preferHead` removidos | `scripts/check-gate2-review.mjs:124-137,168`; teste `gate2-self-review-forge.test.ts:114-133` (`exit 1`); RED base 2 failed; probe E-D3 base 0 → head 1 | **OK** (fechado) |
| **T** — Adulteração (Tampering) | Reescrever no diff um parecer `REPROVADO` já existente para `APROVADO`; ou adulterar o allowlist | Leitura sempre de `TARGET_REF:path`; allowlist lida de `show TARGET_REF:docs/release-paths.txt` | probe E-D3 (`antigo 0 → novo 1`, `verdict=REPROVADO`); `loadAllowlist` em `:82-91` | **OK** — ressalva S1 (fallback de disco latente) |
| **R** — Repúdio (Repudiation) | Forja sem rastro de quem aprovou | O parecer exige `pr:` e `head`/`range` de SHAs reais; a saída do job lista os candidatos recusados | job `160378422615` (candidatos com `pr=#N ≠ #235`); `scripts/check-gate2-review.mjs:174-205` | **OK** |
| **I** — Vazamento de dados (Information disclosure) | Saída do gate vazar dado pessoal | Só caminhos de docs e SHAs; sem PII no diff/teste | §LGPD #3; grep do diff por e-mail/token = nenhum | **OK** |
| **D** — Negação de serviço | Ref alvo ausente derrubar o gate em aberto (fail-open) ou travar o merge | Ref ausente ⇒ `ls-tree` vazio ⇒ `❌ Sem parecer` (`exit 1` em `enforce`); sem fallback para o diff | job `160378422615`; `listReviewDocs()` `:124-127`; `render` `:224` | **OK** (fail-closed) |
| **E** — Elevação de privilégio | PR de código sem parecer passar pelo gate | Regra de ancestralidade só aceita `head` ancestral com drift allowlisted e `pr:` igual; o PR irmão #234 fecha a execução do script do PR (C1) | teste caso 3 (`:157-173`); `:139-150`; #234 aberto (`t_10a6a8cb`) | **OK** — C1 é condição de completude (fora do range) |
