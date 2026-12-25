---
feature: pipeline-conteudo-automerge
issue: "#107"
pr: "#232"
range: ee4b5b86adc2678ad0c77caf8d5b11ed602b16c8..1eb0e2b7fac7d2089416cb0f9b8887bf0ae4397b
head: 1eb0e2b7fac7d2089416cb0f9b8887bf0ae4397b
reviewed_at: 2026-12-25T19:30:00-03:00
verdict: APROVADO
rounds: 1
risco_efetivo: alto
findings:
  bloqueante: 0
  alto: 0
  medio: 1
  sugestao: 0
checks:
  tests: PASS
  lint: PASS
  semgrep: PASS
  trivy: PASS
  gitleaks: PASS
fechados: []
---

# Review — pipeline-conteudo-automerge (PR #232: `enableAutoMerge` + chamada no publish de conteúdo)

- **Spec:** `estudemarxismo/site` · `docs/specs/pipeline-conteudo.md` §7.2 (trabalho no `cms`), §5 STRIDE (linha **E**), §5.1 R11; ADR-0020 §2.6 (`docs/adr/adr-0020-faixa-de-conteudo-no-ci-cd.md`).
- **Issue:** `estudemarxismo/site#107` (o campo `issue` do frontmatter é o nº da Issue do épico) · **PR:** `#232` (`main` ← `feat/issue-107-automerge-conteudo`, head `1eb0e2b7`)
- **Range congelado:** `ee4b5b86adc2678ad0c77caf8d5b11ed602b16c8..1eb0e2b7fac7d2089416cb0f9b8887bf0ae4397b` (**1 commit**, 7 arquivos, +795/−0, 0 remoções; `merge-base(origin/main, 1eb0e2b) = ee4b5b8 = origin/main`; o commit cita `refs estudemarxismo/site#107`)
- **Revisor:** @sec · **Rodada:** 1 · **Data:** 25/12/2026
- **Veredito:** **APROVADO** para o range `ee4b5b8..1eb0e2b`. Abertos: **0 `[BLOQUEANTE]`**, **0 `[ALTO]`**, **1 `[MÉDIO]`** (M1 → card `t_d7c7f591`, `@dev`), **0 `[SUGESTÃO]`**.
- **Estado do PR no veredito:** head `1eb0e2b7fac7d2089416cb0f9b8887bf0ae4397b`, base `ee4b5b86adc2678ad0c77caf8d5b11ed602b16c8`, OPEN, `mergeable=MERGEABLE`, `mergeStateStatus=BLOCKED` **apenas** pelo check obrigatório `GATE 2 — parecer @sec` (`failure`: "Sem parecer APROVADO cobrindo este head" — os pareceres existentes são de outros `pr:`). Os outros 6 checks do `head_sha=1eb0e2b7` estão `success`. O GATE 2 fica verde quando **este parecer** entrar na `main` por PR docs-only (mesmo SHA, sem commit novo no #232).
- **Risco efetivo:** `alto` (não desce do `risco_provisorio: alto` da spec `pipeline-conteudo`; triagem com SIM) → §STRIDE completa abaixo.

## Resumo executivo

- **O que o PR entrega.** Um commit que: (1) adiciona `enableAutoMerge(prNumber, mergeMethod = 'SQUASH')` ao contrato `GitHubPublisherClient` (`apps/api/src/git/github-app.ts:84-111` — TSDoc com `@param`, `@returns` e `@example`) e à implementação de `createGitHubAppClient` (`:479-530`): `GET /repos/{owner}/{repo}/pulls/{n}` para o `node_id`, depois `POST {apiBase}/graphql` com a mutation `enablePullRequestAutoMerge(input: {pullRequestId, mergeMethod})` selecionando `pullRequest { number autoMergeRequest { enabledAt } }`; **nunca lança** (qualquer falha vira `{ enabled: false, reason }` com `reason` truncado em 240 chars); (2) chama o método **1×** no publish de conteúdo (`apps/api/src/routes/publish.ts:1230-1235`, logo após `createPullRequest` em `:1181-1193`), via o helper privado `armAutoMerge` (`:113-161`, `try/catch` próprio), **não-fatal** (`publish.auto_merge_armed` `info` / `publish.auto_merge_failed` `warn`), sem tocar a resposta do publish nem o bookkeeping; (3) atualiza o stub E2E (`apps/api/src/git/e2e-mock-github.ts:99-102`), o runbook (`docs/runbooks/github-app.md` §5.1 `:246-279` + §6 `:291`) e o `CHANGELOG.md` (`[Unreleased] → ### Adicionado`, `:42-44`); (4) traz **15 testes novos** em `apps/api/tests/github-app.test.ts` (9) e `apps/api/tests/publish-automerge.test.ts` (6, arquivo novo).
- **GraphQL correto (conferido contra a doc oficial).** `enablePullRequestAutoMerge(input: EnablePullRequestAutoMergeInput!)` → retorna `pullRequest: PullRequest`; `EnablePullRequestAutoMergeInput` tem `pullRequestId (ID!)` e `mergeMethod (PullRequestMergeMethod)`; `PullRequestMergeMethod ∈ {MERGE, REBASE, SQUASH}`; `PullRequest.autoMergeRequest: AutoMergeRequest` com `enabledAt (DateTime)` (docs.github.com/en/graphql/reference/pulls, consultado em 25/12/2026). A mutation do código usa exatamente esses nomes/tipos (`github-app.ts:261-267`), com `variables` exatas (`:510-513`) — asserção `toEqual` no teste (`github-app.test.ts`, "arma o auto-merge…").
- **`node_id` obtido corretamente.** O GraphQL endereça o PR pelo ID global; o código faz o `GET` do PR pelo número no repositório **da própria configuração** (`owner: 'estudemarxismo'`, `repo: 'site'` em `apps/api/src/index.ts:79-81`), exige `node_id` string não vazia e só então chama o `/graphql` (`github-app.ts:494-504`); sem `node_id` ou `GET` ≠ 2xx ⇒ `{ enabled: false }` **sem** chamar o `/graphql` (dois testes com assert `calls.some(url === GRAPHQL_URL) === false`).
- **Nunca lança / não-fatal — provado.** `try/catch` externo (`github-app.ts:485-529`) + `try/catch` no helper (`publish.ts:141-160`): 9 testes do cliente (sucesso, default `SQUASH`, `errors[]` com HTTP 200, HTTP 502, `data.enablePullRequestAutoMerge` nulo, `GET` 404, sem `node_id`, erro de rede, `createPullRequest` sem `/graphql`) e 4 do publish (chamada 1× após o PR, PR reutilizado nº 77, `enabled:false` → 200/`published` + `warn`, `enableAutoMerge` lançando → 200/`published` + `warn`). O teste do caminho feliz também asserta **as chaves exatas** do corpo do publish (sem campo novo) e `prStatus: 'open'` + rascunho `pr_open` no banco.
- **Controle negativo (os testes não são vácuos).** Rodei os dois arquivos de teste **do head contra o código da base** (`ee4b5b8`, `rev-232-base`): **13 failed / 8 passed (21)** — falham exatamente os 13 que dependem do método novo (9 do cliente + 4 do publish + o guard estático). Os 8 que passam na base são o teste de rota webmaster (passa trivialmente lá, porque nada arma) e o "createPullRequest não chama /graphql". O **guard estático (R11)** tem controle negativo próprio: acrescentei um comentário com a palavra `enableAutoMerge` em `apps/api/src/routes/webmaster-faq.ts`, numa cópia descartável (`rev-232-mut`) → `publish-automerge.test.ts` **1 failed / 5 passed (6)** (`expected [ 'git/e2e-mock-github.ts', …(3) ] to deeply equal …`).
- **Só o caminho de conteúdo arma o merge (R11).** `git grep enableAutoMerge 1eb0e2b -- apps/api/src` devolve apenas `git/github-app.ts` (declaração + implementação + retorno), `git/e2e-mock-github.ts` (stub) e `routes/publish.ts` (`:142` dentro do helper, chamada `:1230`). As 4 rotas webmaster abrem PR por `createPullRequest` **sem** o método (`webmaster-categories.ts:171`, `webmaster-faq.ts:179`, `webmaster-footer.ts:231`, `webmaster-navigation.ts:192`) — coberto pelo teste de rota (4 publishes webmaster ⇒ `createPullRequest` 4×, `enableAutoMerge` 0×) e pelo guard estático.
- **O auto-merge é conteúdo-only por construção.** O publish de conteúdo escreve só `resolveContentRelativePath(tipo, slug, idioma)` = `src/content/<tipo>/<idioma>/<slug>.<mdx|json>` (shared `dist/content-schemas.js:463-466`; slug validado por `/^[a-z0-9]+(?:-[a-z0-9]+)*$/` ⇒ sem traversal) + assets de `public/media/`; tipo vem do enum `ContentTypeSchema`. Não existe caminho de publish que escreva `src/data/**`, `.github/**` ou `scripts/**`. O contrato do método aceita **só** `'SQUASH'` (`github-app.ts:108-111`).
- **Elevação de privilégio — o que muda no mundo real.** Hoje `allow_auto_merge` no `estudemarxismo/site` é **`false`** (medido: `gh api repos/estudemarxismo/site --jq .allow_auto_merge` → `false`, 25/12/2026): a mutation é recusada, `enabled:false`, `warn`, publish segue. Quando `@infra`/Maestro ligar, o merge só ocorre com os **8 contextos obrigatórios** do ruleset `protege-main` (site, id `30040966`, ativo: `Qualidade & Segurança`, `E2E & A11y` ×2, `Lighthouse CI (mobile)`, `Gitleaks`, `Semgrep`, `Trivy`, `GATE 2 — parecer @sec`). A isenção do GATE 2 para content-only é **path-based** (spec §3.3) e o `estudemarxismo-cms[bot]` **não** está em `BOT_AUTHORS` (site `scripts/check-gate2-review.mjs:58` — conferido na `main` do site em `6a22d02`). **Nota de estado:** a implementação content-only do site **ainda não está na `main` do site** (só spec/ADR em `6a22d02`); até lá, um PR de código armado não passa do GATE 2 (fail-closed). O token do app já tinha `pull_requests: write` + `contents: write` (`github-app.ts:255-258`) — o método não amplia permissões, muda **quando** o merge acontece.
- **Achado `[MÉDIO]` M1 (não bloqueia).** `armAutoMerge` roda **antes** de `commitPublishBookkeeping` (ordem prescrita pela spec §7.2). Se a transação de bookkeeping falhar com erro **não-stale** (500), o PR fica aberto **com auto-merge armado** e sem linha em `publish_requests`; o webhook de merge não reconcilia (`webhooks.ts:294-299`, `publish_request_not_found`) e o rascunho fica em `in_review` — o conteúdo pode ir ao ar com o publish respondendo 500. Reproduzido por probe (evidência na rodada 1) e devolvido no card `t_d7c7f591`. Antes deste diff, o mesmo 500 deixaria um PR aberto que só entraria com merge humano.
- **Vocabulário do doc/CHANGELOG confere com o código.** `publish.auto_merge_armed` (`publish.ts:144`) e `publish.auto_merge_failed` (`:147`, `:154`) existem exatamente com esses nomes; o runbook §5.1 descreve `{enabled:false, reason}` truncado/sem token, o pré-requisito `allow_auto_merge = true` em `estudemarxismo/site` e as duas formas de desligar (setting do repo — imediato — e `git revert` do PR). O `CHANGELOG.md:44` diz o mesmo, sem inflar (não chama de "correção" nem promete o que o teste não prova).
- **LGPD:** sem tratamento novo de dado pessoal (diff só adiciona chamada de rede + 3 campos técnicos de log: número do PR, slug do rascunho, método). §LGPD preenchida; PII em logs `OK`; fixtures `.test`/`:memory:`.
- **Escopo cirúrgico:** `git diff --name-only ee4b5b8..1eb0e2b` = exatamente os 7 arquivos esperados do §7.2 da spec (+ `e2e-mock-github.ts`, exigido pelo contrato e citado no handoff); nenhum arquivo em `scripts/`, `.github/`, `.husky/`, `.npmrc`; nenhuma remoção; nenhuma dependência nova (lock idêntico — `package-lock.json` não aparece no diff).

## Decisão e critério

`APROVADO` exige zero `[BLOQUEANTE]`, zero `[ALTO]` e **checks sem `FAIL`** — atendido no range `ee4b5b8..1eb0e2b`: `bloqueante: 0`, `alto: 0`, `medio: 1` (M1, com card `t_d7c7f591`), `sugestao: 0`; `tests/lint/semgrep/trivy/gitleaks = PASS` (comandos em §Checks determinísticos); LGPD preenchida; STRIDE completa (`risco_efetivo: alto`).

**Rubrica de severidade usada neste parecer:** `[ALTO]` = quebra de gate determinístico obrigatório no head ou de critério de aceite, ou condição de segurança (alcance remoto sem auth / por usuário comum, exposição de dado pessoal, quebra de fronteira de confiança); `[MÉDIO]` = exige precondição (aqui: falha de banco numa transação específica, por usuário autenticado com papel editorial) e não expõe dado pessoal; `[SUGESTÃO]` = sem impacto demonstrado de segurança/gate.

**Por que M1 é `[MÉDIO]` e não `[ALTO]`:** a precondição está escrita no achado — é preciso uma falha **não-stale** do banco dentro de `commitPublishBookkeeping` (ex.: `SQLITE_BUSY`, falha de I/O), depois de um publish autenticado (`revisor`/`webmaster`). Não há alcance remoto sem auth, não há dado pessoal envolvido e o gate de conteúdo (GATE 2 + checks do site) continua valendo — o que quebra é a **consistência registro × publicação** do CMS, não a autorização. **Não** é rebaixado para `[SUGESTÃO]` porque o desfecho muda de "PR esperando decisão humana" para "conteúdo no ar sem registro" e a linha **R** do STRIDE da spec deixa de valer nesse caminho.

**Por que não é `REPROVADO`:** o diff implementa exatamente o que a spec §7.2 prescreve (inclusive a posição "logo após `createPullRequest`", que é a causa-raiz de M1); os 7 arquivos do card estão auditados; todos os checks passam no head; o `allow_auto_merge=false` medido hoje mantém a feature inerte; e a correção de M1 envolve uma errata de spec (ordem) ou compensação — escopo de card próprio, não do implementador deste PR.

**Base de cada verificação (critério do card `t_e25fe05b` → evidência):**

| Critério | Evidência | Resultado |
| :--- | :--- | :--- |
| TSDoc do método novo (`@param`, `@returns`, `@example`) | `github-app.ts:84-111` (interface), `:279-293` (`interpretAutoMergeGraphQlResponse`), `:260-277` (const + `truncateAutoMergeReason`), `publish.ts:115-133` (`armAutoMerge`) | PASS |
| GraphQL correto (nomes, tipos, enum, seleção) | `github-app.ts:261-267` + `:507-513` vs docs.github.com/en/graphql/reference/pulls (consultado 25/12/2026) + teste `toEqual` das `variables` | PASS |
| `node_id` obtido corretamente (REST → GraphQL) | `github-app.ts:494-504`; 2 testes que provam ausência de chamada ao `/graphql` sem `node_id`/com `GET` 404 | PASS |
| **Nunca lança** | `github-app.ts:485-529` + `publish.ts:141-160`; 9 testes do cliente + 2 do publish (`enabled:false` e throw) | PASS |
| Sem segredo em log | token só no header (`github-app.ts:487-492`); `reason` = só `message` do 1º erro GraphQL (`:304-309`) ou `error.message`, truncado em 240; teste `not.toContain('ghs_auto_merge')`; gitleaks range 0 leaks | PASS |
| Chamada **só** no publish de conteúdo (não nas rotas webmaster) | `git grep enableAutoMerge` (só `github-app.ts`/`e2e-mock-github.ts`/`publish.ts`); teste de rota (4 publishes webmaster ⇒ 0 chamadas); guard estático com controle negativo (mutação em `webmaster-faq.ts` ⇒ teste falha) | PASS |
| Não-fatal, não altera a resposta do publish | `publish.ts:1227-1235`; teste assere `res.status 200`, `published: true`, chaves exatas do corpo, `prStatus: 'open'`, rascunho `pr_open` | PASS |
| Testes de sucesso, falha GraphQL/HTTP/REST, publish 200 com `enabled:false`, webmaster não chama | 15 casos novos (9 + 6), verdes; controle negativo 13 failed / 8 passed na base | PASS |
| Docs + CHANGELOG | `docs/runbooks/github-app.md` §5.1 `:246-279` + §6 `:291`; `CHANGELOG.md:42-44`; vocabulário conferido contra o código | PASS |
| Escopo cirúrgico | `git diff --stat ee4b5b8..1eb0e2b` = 7 arquivos, +795/−0; nenhuma remoção; nenhuma dependência | PASS |
| STRIDE (auto-merge = elevação de privilégio) + LGPD 7 itens | §STRIDE (6 linhas) e §LGPD abaixo; `allow_auto_merge=false` medido; ruleset site id `30040966` lido via API | PASS com M1 |
| Aderência ao §7.2 da spec (arquivo a arquivo) | tabela do §7.2 × diff: `github-app.ts` (método + impl), `publish.ts` (helper + 1 chamada após `createPullRequest`), `media-publish.ts` e `content-schemas.ts` **sem mudança** (conferido: fora do diff), rotas `webmaster-*.ts` sem chamada | PASS |

## Checks determinísticos

Ambiente: Windows 11 · Node **v26.15.1** · npm **11.6.2** (binário do host; CI usa o Node do `.node-version`) · vitest **4.1.12** · eslint **9.39.5** · tsc **5.9.3** · markdownlint-cli2 **0.24.2** (markdownlint 0.42.2) · semgrep **1.190.0** · gitleaks **8.30.1**. Worktree de review `sec/cache/scratch/rev-232` (detached em `1eb0e2b`; `git status --short` = **0 linhas** antes e depois; nenhum arquivo do repo revisado foi editado por mim), `node_modules` = junction da worktree do card pai `t_1c75e2ae/repo` (mesmo commit `1eb0e2b` ⇒ mesmo `package.json`/`package-lock.json`). Cópias descartáveis: `rev-232-base` (código da base + testes do head — controle negativo), `rev-232-mut` (head + mutação no guard R11), `rev-232-probe` (harness do probe M1), `rev-232-lockcheck` (só manifests + lock do head). O parecer (docs-only) vive em `sec/cache/scratch/rev-232-docs` (branch `docs/reviews-pipeline-conteudo-automerge`, base `origin/main` = `ee4b5b8`).

| Check | Comando · versão | Saída (exit · contagem) | SHA |
| :--- | :--- | :--- | :--- |
| Escopo do diff | `git diff --stat ee4b5b8..1eb0e2b` | exit 0 · **7 arquivos**, +795/−0 | `1eb0e2b` |
| Range | `git log --format='%H %s' ee4b5b8..1eb0e2b`; `git merge-base origin/main 1eb0e2b` | **1 commit** `feat(github-app): arma auto-merge (squash) do PR de conteúdo no publish do CMS (refs estudemarxismo/site#107)`; merge-base = `ee4b5b8` | `1eb0e2b` |
| Testes novos (foco) | `npx vitest run apps/api/tests/github-app.test.ts apps/api/tests/publish-automerge.test.ts` · vitest 4.1.12 | exit 0 · **2 arquivos / 21 testes passed** (15 novos + 6 pré-existentes) | `1eb0e2b` |
| Controle negativo (base × testes do head) | `git archive ee4b5b8 \| tar -x -C rev-232-base` + testes do head → `npx vitest run` nos 2 arquivos | **2 arquivos failed · 13 failed / 8 passed (21)** — os 13 são exatamente os que dependem do método novo + o guard estático | `ee4b5b8` |
| Controle negativo do guard R11 | `rev-232-mut` = head + `// enableAutoMerge` em `apps/api/src/routes/webmaster-faq.ts` → `npx vitest run apps/api/tests/publish-automerge.test.ts` | **1 failed / 5 passed (6)** — `expected [ 'git/e2e-mock-github.ts', …(3) ] to deeply equal [ …(2) ]` | `1eb0e2b`+mut |
| Testes (suíte) | `VITEST_MAX_WORKERS=4 npm test` · vitest 4.1.12 | exit 0 · **113 arquivos / 956 testes passed** (57,81 s) — base: 112/941 ⇒ **+1 arquivo, +15 testes** | `1eb0e2b` |
| Probe M1 (bookkeeping 500) | `rev-232-probe`: `npx vitest run apps/api/tests/probe-bookkeeping-fail.test.ts --reporter=verbose --silent=false` · vitest 4.1.12 | exit 0 · **1 passed**; stdout: `status = 500`, `enableAutoMerge calls = 1`, `closePullRequest calls = 0`, `publishRequests rows = 0`, `draft.status = in_review`, log `["publish.stage","publish.auto_merge_armed",…]` | `1eb0e2b` |
| Lint | `npm run lint` · eslint 9.39.5 | exit 0 · **0 erros · 46 warnings** `complexity` (baseline) | `1eb0e2b` |
| Markdown | `npm run lint:md` · markdownlint-cli2 0.24.2 (markdownlint 0.42.2) | exit 0 · **99 arquivos · 0 issues** | `1eb0e2b` |
| Typecheck | `npm run typecheck` + `npm run typecheck:e2e` · tsc 5.9.3 | exit 0 (api + web) · exit 0 (e2e) | `1eb0e2b` |
| TSDoc dos exports | `npm run check:exports-doc` | exit 0 · **637 exports · 94 arquivos** (igual à base: o gate conta exports de módulo, não membros de interface — a TSDoc do método novo foi conferida à mão) | `1eb0e2b` |
| Autodoc (baseline) | `npm run docs:check` | exit 0 · **4 no baseline, 4 no código** | `1eb0e2b` |
| Build / Bundle | `npm run build` + `npm run check:bundle` | exit 0 · built in 352ms · orçamento 460/140 kB · **6,70 kB de folga** no bruto · 25 lazy · CSS 73,11 kB | `1eb0e2b` |
| Lock em sincronia | `NODE_AUTH_TOKEN=$(gh auth token) npm ci --dry-run --ignore-scripts` em `rev-232-lockcheck` (só manifests + lock do head) | exit 0 · `added 377 packages` (na worktree dona do `node_modules`, que é **symlink** para o repo principal, saiu `added 20, changed 357` — artefato de realpath, exit 0 nos dois) | `1eb0e2b` |
| Semgrep (local) | `semgrep scan --config p/default --config p/secrets --config p/typescript --metrics=off <os 5 .ts do diff>` · 1.190.0 | exit 0 · **213 regras / 5 arquivos / 0 findings** | `1eb0e2b` |
| Gitleaks (range) | `gitleaks detect --source <repo> --config .gitleaks.toml --log-opts=ee4b5b8..1eb0e2b --redact --no-banner --exit-code 1` · 8.30.1 | exit 0 · **1 commit scanned** · ~32,83 KB · **no leaks found** | `1eb0e2b` |
| Trivy | local **não executado**: `trivy` ausente no host e Docker daemon desligado (`failed to connect … dockerDesktopLinuxEngine`). Evidência = job `Trivy (fs — vuln,secret,misconfig · fail CRITICAL/HIGH)` `success` no mesmo head; o range **não** toca manifesto, lock, `.npmrc` ou workflow | job `160316222142` `success` | `1eb0e2b` |
| CI no head | `gh api repos/estudemarxismo/cms/commits/1eb0e2b7…/check-runs` | **6/7 `success`** (`Supply-chain, Lint, Typecheck, Unit & Build` `160316222105`; `E2E editorial` `160316221794`; `Autodoc` `160316222156`; `Semgrep` `160316222170`; `Gitleaks` `160316221866`; `Trivy fs` `160316222142`) + **`GATE 2 — parecer @sec` `160316222165` `failure`** — esperado até este parecer entrar na `main` | `1eb0e2b` |
| Runs do head | `gh run list --commit 1eb0e2b7` | `51854933283` Security success · `51854933329` CI success · `51854933377` GATE 2 failure **por design** | `1eb0e2b` |
| Estado do PR | `gh pr view 232 --json headRefOid,baseRefOid,mergeable,mergeStateStatus,state` | OPEN, head `1eb0e2b7fac7d2089416cb0f9b8887bf0ae4397b`, base `ee4b5b86adc2678ad0c77caf8d5b11ed602b16c8`, `mergeable=MERGEABLE`, `mergeStateStatus=BLOCKED` (só GATE 2) | `1eb0e2b` |
| Kill-switch (site) | `gh api repos/estudemarxismo/site --jq .allow_auto_merge` | **`false`** (25/12/2026) — auto-merge inerte até `@infra`/Maestro ligar | — |
| Ruleset `protege-main` (site) | `gh api repos/estudemarxismo/site/rulesets/30040966` | ativo; `required_status_checks` = **8 contextos** (inclui `GATE 2 — parecer @sec`); `pull_request`: `required_approving_review_count: 0`, `require_extra_approval_for_unattributed_changes: true` (R7 da spec — verificar no 1º PR assistido) | — |
| GraphQL (doc oficial) | `docs.github.com/en/graphql/reference/pulls` (25/12/2026) | `enablePullRequestAutoMerge` → `pullRequest`; input `pullRequestId (ID!)` + `mergeMethod (PullRequestMergeMethod)`; enum MERGE/REBASE/SQUASH; `AutoMergeRequest.enabledAt (DateTime)` — nomes do código conferem | — |

**Leitura dos checks:** o range é aditivo (+795/−0), não mexe em dependência nem em workflow, e tem 15 testes novos que falham na base (13/21 failed no controle negativo). O único check vermelho no head é o `GATE 2 — parecer @sec`, exatamente o que este PR docs-only fecha. **Trivy local não repetido** (ver linha acima) — a evidência é o job verde no mesmo `head_sha`, num range sem delta de dependência.

## Rodadas

### Rodada 1 — 2026-12-25 — `APROVADO` · 0 `[BLOQUEANTE]` · 0 `[ALTO]` · 1 `[MÉDIO]` · 0 `[SUGESTÃO]`

| # | Severidade | Local (`Arquivo:linha`) | Achado | Evidência |
| :--- | :--- | :--- | :--- | :--- |
| M1 | `[MÉDIO]` | `apps/api/src/routes/publish.ts:1230-1235` (ordem vs `commitPublishBookkeeping` em `:1239-1253`; `catch` não-stale em `:949-971`; webhook em `apps/api/src/routes/webhooks.ts:294-299`) | **Auto-merge armado antes do bookkeeping**: se `commitPublishBookkeeping` falhar com erro **não-stale** (o `catch` só compensa `StaleDraftError` e re-lança), o publish responde **500 `INTERNAL_ERROR`** mas o PR fica aberto **com auto-merge armado** e nenhuma compensação o fecha; `publish_requests`/`revision_events`/`audit_log` não são gravados (rollback). Com `allow_auto_merge=true` (e a isenção content-only do GATE 2 no site em `main`), o PR mescla sozinho quando os checks passam: o conteúdo vai ao ar, o webhook não reconcilia (`webhook.publish_request_not_found`, 202) e o rascunho fica em `in_review` — a linha **R** do STRIDE da spec ("quem publicou isto?") deixa de valer nesse caminho. **Precondição:** falha de banco não-stale numa transação específica, por usuário autenticado (`revisor`/`webmaster`). Antes deste diff o mesmo 500 deixava um PR que só entrava com merge humano | Probe `rev-232-probe` (harness de `publish-automerge.test.ts` + `createInjectableDb` de `transactions.test.ts`, falha no 2º `db.insert` da transação = `publish_requests`): `status = 500`, `enableAutoMerge calls = 1`, `closePullRequest calls = 0`, `publishRequests rows = 0`, `draft.status = in_review`. **Card `t_d7c7f591`** (`@dev`): armar depois do bookkeeping (Opção A, com errata de 1 linha na spec §7.2/ADR-0020 §2.6) **ou** compensar o PR no `catch` não-stale (Opção B), + teste TDD RED |

Nenhum achado `[BLOQUEANTE]` ou `[ALTO]` nesta rodada.

## Fechados

Nenhum — primeira rodada (`fechados: []`).

## Pendências

| # | Severidade | Descrição | Card | Dono |
| :--- | :--- | :--- | :--- | :--- |
| M1 | `[MÉDIO]` | Auto-merge armado antes de `commitPublishBookkeeping`: 500 na transação deixa PR aberto com auto-merge armado e sem linha em `publish_requests` (webhook não reconcilia; rascunho fica em `in_review`) | `t_d7c7f591` | `@dev` |

## LGPD

| # | Item | Resultado | Evidência / motivo do N/A |
| :--- | :--- | :--- | :--- |
| 1 | Base legal e finalidade | `N/A` | Sem tratamento novo de dado pessoal — o diff adiciona uma chamada de rede (REST `GET` + GraphQL) e 3 campos técnicos de log (número do PR, slug do rascunho, método de merge); nenhum campo, coleta ou finalidade nova. |
| 2 | Minimização | `N/A` | Nenhum campo novo coletado/armazenado/exibido. O `reason` do erro é o `message` do 1º erro GraphQL (`github-app.ts:304-309`) ou `error.message`, truncado em 240 chars (`:270-277`) — nada de headers/corpo inteiro. |
| 3 | PII em logs/URLs | `OK` | Logs novos: `publish.auto_merge_armed` = `{prNumber, draftSlug, mergeMethod}` (`publish.ts:144`); `publish.auto_merge_failed` = `{prNumber, draftSlug, reason}` (`:147-151`, `:154-158`). Nenhum e-mail, token ou URL com query; o token só viaja no header `Authorization` (`github-app.ts:487-492`) e o teste assere `result.reason` sem `ghs_auto_merge`; o 500 do probe devolveu a mensagem genérica `INTERNAL_ERROR` (sem stack/detalhe no corpo). Gitleaks 1 commit / 0 leaks; Semgrep 0 findings. |
| 4 | Dado de menor | `N/A` | `sem dado de menor no ecossistema`. |
| 5 | Retenção e descarte | `N/A` | Nenhum dado novo persistido. |
| 6 | Direitos do titular | `N/A` | Sem cadastro/titular novo no escopo. |
| 7 | Fixtures e ambientes não-produção | `OK` | E-mail `webmaster@estudemarxismo.test` (TLD `.test`), tokens fake `ghs_auto_merge`/`ghs_pr_only`, `node_id` `PR_kwDOEstudeMarxismo42`, PR `https://github.com/estudemarxismo/site/pull/123`, banco `:memory:`, `repoPath: '/tmp/fake-site-repo'`; nenhum dado real em teste/probe. |

## STRIDE

`risco_efetivo: alto` (igual ao `risco_provisorio: alto` da spec `pipeline-conteudo`; as 5 perguntas da triagem têm SIM) → modelagem completa para o delta.

| Categoria | Ameaça | Mitigação verificada | Evidência (`path:line`) / teste | Situação |
| :--- | :--- | :--- | :--- | :--- |
| **S** — Falsificação (Spoofing) | Quem pode armar o auto-merge? Um PR forjado ou um chamador fora do publish pedindo o merge em nome do app | Só o publish de conteúdo (rota autenticada `requireRole('revisor', 'webmaster')`, `publish.ts:994`) chama o helper; o alvo do GraphQL é o repositório da própria configuração (`owner: 'estudemarxismo'`, `repo: 'site'`, `index.ts:79-81`) e o PR é endereçado por `node_id` lido do próprio repo (`github-app.ts:494-504`); o único dado que chega às `variables` é o número do PR devolvido por `createPullRequest` + `'SQUASH'` literal (teste `toEqual` exato) | `publish.ts:994`, `:1230-1235`; `github-app.ts:494-513`; `github-app.test.ts` "arma o auto-merge…" | `OK` |
| **T** — Adulteração (Tampering) | O auto-merge mesclar um caminho que não é conteúdo (código, workflow, script) ou com método de merge fora do contrato | O publish de conteúdo só escreve `src/content/<tipo>/<idioma>/<slug>.<mdx\|json>` (slug `^[a-z0-9]+(?:-[a-z0-9]+)*$`, sem traversal; tipo do enum `ContentTypeSchema`) + `public/media/**`; o contrato do método aceita só `'SQUASH'` (`mergeMethod?: 'SQUASH'`); o `SQUASH` é o que o ADR-0020 §2.6 prescreve (dedup por árvore na `main`) | shared `dist/content-schemas.js:463-466` + regex do `slugString` (`:58`); `github-app.ts:108-111`; `publish.ts:1141-1143`; diff não toca `serializer.ts`/`content-schemas.ts` | `OK` |
| **R** — Repúdio (Repudiation) | O auto-merge apaga o ato humano — "quem publicou isto?" — e o caminho de falha fica sem registro | Caminho feliz: o PR/commit continuam atribuídos ao app; o webhook grava `mergedBy` + `mergeCommitSha` no `audit_log` e `revision_events` (`webhooks.ts:359-383`) — a mitigação da spec §5 continua valendo. **Caminho de falha:** no 500 do bookkeeping (M1) não existe `publish_requests` ⇒ o webhook responde `publish_request_not_found` (202) e o merge automático **não** deixa evento nem auditoria; o rascunho fica em `in_review` | `webhooks.ts:294-299` (`publish_request_not_found`), `:359-383`; probe M1 | **achado M1** (parcial) |
| **I** — Vazamento de dados (Information disclosure) | O token de instalação ou corpo de erro sensível cair no log do `warn` (o `reason` vai para log estruturado) | O token só vai no header `Authorization` (`github-app.ts:487-492`); o `reason` usa apenas `errors[0].message` (`:304-309`) ou `error.message` (`:523-526`), truncado em 240 (`:270-277`); nenhum header/corpo inteiro; loga só `{prNumber, draftSlug, mergeMethod}` / `{prNumber, draftSlug, reason}` | `github-app.ts:270-277`, `:304-309`, `:487-492`, `:523-526`; `publish.ts:144-158`; testes `not.toContain('ghs_auto_merge')` (2); LGPD item 3 | `OK` |
| **D** — Negação de serviço (Denial of service) | O publish passa a fazer +2 requisições de rede bloqueantes (GET do PR + POST `/graphql`) — GitHub lento/fora derruba ou trava o publish | Falha é não-fatal e sem retry: `enableAutoMerge` nunca lança e o helper tem `try/catch` (`publish.ts:141-160`), o publish segue 200; não há timeout explícito no cliente (nenhum `AbortSignal` em `github-app.ts`, base ou head — padrão pré-existente do cliente), o que limita o pior caso ao default do undici | `github-app.ts:479-530`; `publish.ts:134-161`; testes "HTTP 5xx", "erro de rede", "enableAutoMerge lançando" | `OK` (ver Observações) |
| **E** — Elevação de privilégio (Elevation of privilege) | O app ganha poder de mesclar sozinho; um PR de código poderia passar a mergear sem parecer | 1) **Só o caminho de conteúdo arma**: `enableAutoMerge` só em `github-app.ts` (decl/impl), `e2e-mock-github.ts` (stub) e `routes/publish.ts`; as 4 rotas `webmaster-*.ts` (PR de `src/data/*.ts`) não chamam — teste de rota (4 publishes ⇒ 0 chamadas) + guard estático com controle negativo; 2) **isenção do GATE 2 é path-based** (spec §3.3) e `estudemarxismo-cms[bot]` **não** está em `BOT_AUTHORS` (site `scripts/check-gate2-review.mjs:58`, main `6a22d02`); 3) **kill-switch**: `allow_auto_merge` no site = **`false`** hoje (medido) ⇒ a mutation é recusada e o publish degrada graciosamente; 4) quando ligado, o merge exige os **8 contextos** do ruleset `protege-main` (site, id `30040966`), inclusive `GATE 2 — parecer @sec` — a implementação content-only do site ainda **não** está na `main` do site, então hoje um PR de código armado continua barrado no GATE 2; 5) o token já tinha `pull_requests: write` + `contents: write` (`github-app.ts:255-258`) — não há permissão nova, muda o *momento* do merge; 6) rollback documentado no runbook §5.1 (`allow_auto_merge=false` imediato; `git revert`) | `git grep enableAutoMerge` (3 arquivos); `publish-automerge.test.ts` (rota + guard); site `scripts/check-gate2-review.mjs:58`; `gh api repos/estudemarxismo/site` (`allow_auto_merge=false`); ruleset `30040966`; `docs/runbooks/github-app.md:246-279` | `OK` com **M1** (caminho de 500) |

## Roteiro de validação (manual — para o operador após ligar `allow_auto_merge`)

| # | Cenário | Ação | Esperado |
| :--- | :--- | :--- | :--- |
| V1 | Sucesso (PR novo) | publicar um rascunho `glossario`/`textos` em `in_review` pelo CMS (`POST /api/drafts/:id/publish`) | resposta 200 `{published: true, pr: {number, url}}` (chaves inalteradas); log `publish.auto_merge_armed` `info` com `{prNumber, draftSlug, mergeMethod:'SQUASH'}`; no PR do site, `autoMergeRequest.enabledAt` preenchido (`gh pr view <n> --json autoMergeRequest`) |
| V2 | Kill-switch | com `allow_auto_merge=false` (estado atual do site), publicar um rascunho | publish **200** `published: true`; log `publish.auto_merge_failed` `warn` com `reason` (erro GraphQL, sem token); PR aberto para merge manual; `publish_requests.pr_status = open` |
| V3 | PR de código não arma | publicar rodapé, FAQ, categorias e navegação (`POST /api/webmaster/{footer,faq,categories,navigation}/publish`) | cada um 200; **nenhum** log `publish.auto_merge_armed`; PR do site sem `autoMergeRequest` |
| V4 | Falha de banco no bookkeeping (M1) | injetar falha não-stale (probe `rev-232-probe`) | **hoje:** 500 + PR armado (M1). **Depois do card `t_d7c7f591`:** 500 **sem** auto-merge armado (ou PR fechado) |
| V5 | Merge automático de conteúdo | com `allow_auto_merge=true` e a isenção content-only do site em `main`, publicar conteúdo e aguardar | checks content-only + `Gitleaks` verdes ⇒ PR mescla em squash sozinho; webhook marca `published` e grava `mergedBy`/`mergeCommitSha`; branch `editorial/*` podada. Verificar R7 (`require_extra_approval_for_unattributed_changes: true`) — se o ruleset exigir aprovação extra, o PR não mescla (decisão do PO: desligar o parâmetro) |
| V6 | Rollback | desmarcar *Allow auto-merge* no `estudemarxismo/site` (ou `git revert` do #232) | PRs novos voltam a não armar auto-merge (`warn` no log); publish segue 200 |

## Observações (não são achados)

- **GATE 2 e sequência do merge:** o check obrigatório `GATE 2 — parecer @sec` falha no head `1eb0e2b` com "Sem parecer APROVADO cobrindo este head". Este parecer traz `pr: "#232"`, `head: 1eb0e2b7…`, `verdict: APROVADO`, então o gate o reconhece assim que este arquivo entrar na `main` por PR docs-only (este PR). Depois do merge, **re-disparar o GATE 2 no #232 sem push novo** (`gh run rerun 51854933377`) → 7/7.
- **Republish no mesmo rascunho:** um segundo publish reutiliza o PR (fallback 422 de `createPullRequest`) e chama `enableAutoMerge` de novo; um auto-merge já armado pode devolver erro GraphQL — vira `warn` e não quebra nada. Sem impacto; registrado só para o operador não estranhar o `warn`.
- **Sem timeout explícito no cliente GitHub:** `github-app.ts` não usa `AbortSignal`/`AbortController` em nenhuma chamada, na base nem no head (padrão pré-existente). O diff acrescenta 2 requisições ao publish; o pior caso fica limitado pelos defaults do `fetch` do Node (undici). Não é regressão deste range.
- **Estado do site:** a `main` do `estudemarxismo/site` (`6a22d02`) tem **só a spec e o ADR** da faixa de conteúdo; `ci.yml`/`security.yml`/`check-gate2-review.mjs` do site ainda são os anteriores (sem a isenção content-only). Por isso o `allow_auto_merge=false` atual é o único freio efetivo — e por isso a ordem de implantação importa: `allow_auto_merge=true` **só depois** de a isenção path-based do site estar em `main` (spec §7.2, passo 3/4 do ADR-0020 §"Implantação").
- **`risco_efetivo` e `check:exports-doc`:** o contador de exports ficou em 637/94 (base = head) porque o gate conta exports de nível de módulo, não membros de interface; a documentação TSDoc do método novo (`github-app.ts:84-107`) e dos helpers (`:260`, `:279-293`, `publish.ts:115-133`) foi conferida à mão e cumpre o padrão (TSDoc + `@param`/`@returns`/`@example`).
- **Hook pré-commit no worktree do card pai:** não rodou lá (`.husky/_` ausente sem `npm prepare`); não é `--no-verify` e o parecer não se apoia nisso — todos os gates do head foram reproduzidos por mim na tabela §Checks.

## Referências

- PR [`estudemarxismo/cms#232`](https://github.com/estudemarxismo/cms/pull/232) · branch `feat/issue-107-automerge-conteudo` · Issue `estudemarxismo/site#107` · card pai `t_1c75e2ae` (implementação) · card `t_e25fe05b` (este review) · card `t_d7c7f591` (M1, `@dev`).
- Spec: `estudemarxismo/site` `docs/specs/pipeline-conteudo.md` §5 (STRIDE, linha **E**), §5.1 R11, §7.2, §8.1 V6/V7 · ADR-0020 `docs/adr/adr-0020-faixa-de-conteudo-no-ci-cd.md` §2.6, R8, "Implantação", "Rollback".
- Código: `apps/api/src/git/github-app.ts` (`enableAutoMerge` decl `:84-111`, mutation `:261-267`, `interpretAutoMergeGraphQlResponse` `:294-315`, impl `:479-530`) · `apps/api/src/routes/publish.ts` (`armAutoMerge` `:134-161`, chamada `:1230-1235`) · `apps/api/src/routes/webhooks.ts` (`:294-299`, `:359-383`) · `apps/api/src/index.ts:79-81` · `apps/api/src/git/e2e-mock-github.ts:99-102`.
- Testes: `apps/api/tests/github-app.test.ts` (9 novos) · `apps/api/tests/publish-automerge.test.ts` (novo, 6).
- Docs do repo: `docs/runbooks/github-app.md` §5.1 (`:246-279`) e §6 (`:291`) · `CHANGELOG.md:42-44` · `docs/reviews/README.md` · `docs/reviews/TEMPLATE.md` · `docs/release-paths.txt` · `scripts/check-gate2-review.mjs`.
- Externos: GitHub GraphQL — Pull requests (`docs.github.com/en/graphql/reference/pulls`) · ruleset `protege-main` do `estudemarxismo/site` (id `30040966`) · `gh api repos/estudemarxismo/site --jq .allow_auto_merge` (`false`, 25/12/2026).
