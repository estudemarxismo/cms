---
feature: push-protection-publish-422
issue: "#181"
pr: "#180"
range: cc6af39dd4e53e325d23e69bfeb4f68502becd75..ce9379b89c54288edc8b2edaab96847b9fa1dddd
head: ce9379b89c54288edc8b2edaab96847b9fa1dddd
reviewed_at: 2026-12-24T16:25:00-03:00
verdict: APROVADO
rounds: 1
findings:
  bloqueante: 0
  alto: 0
  medio: 4
  sugestao: 2
checks:
  tests: PASS
  lint: PASS
  semgrep: PASS
  trivy: PASS
  gitleaks: PASS
fechados: []
---

# Review — push-protection-publish-422 (push protection GH013 → 422 `PUBLISH_SECRET_SCANNING_BLOCKED`)

- **Spec:** N/A — correção/hardening do contrato de erro do publish (card Kanban `t_3a447d62`, filho de `t_29853cda`); sem spec/ADR próprios.
- **Issue:** `#181` (aberta retroativamente pelo Maestro) · **PR:** `#180` (`main` ← `fix/publish-push-protection-422-t_3a447d62`, head `ce9379b`) · **Branch:** `fix/publish-push-protection-422-t_3a447d62`
- **Range congelado:** `cc6af39dd4e53e325d23e69bfeb4f68502becd75..ce9379b89c54288edc8b2edaab96847b9fa1dddd` (**1 commit**, 16 arquivos, +1093/−80)
- **Revisor:** @sec · **Rodada:** 1 · **Data:** 24/12/2026
- **Veredito:** **APROVADO** para o código do range. Abertos: **0 `[BLOQUEANTE]`**, **0 `[ALTO]`**, **4 `[MÉDIO]`** (2 doc/operacional — A1/A2 — e 2 de processo — A3/A4), **2 `[SUGESTÃO]`** (A5/A6). Todos com card (ver §Pendências).
- **Estado do merge (A3):** quando este card nasceu, o PR `#180` **já estava mergeado**: squash `e707be8bbb38b78edf3ea14b1688ab6a9d1dd36b` em `2026-12-24T19:05:58Z` (por `opedropontes`, sem nenhum review no PR), **4 s antes** da criação do card `t_28eb1195` (19:06:02Z). A árvore do squash é idêntica à do head revisado (`ce9379b^{tree}` = `e707be8^{tree}` = `2f22823eb6b1fccb47a5d780c36bbbc3c813c962`), então este parecer retroativo cobre **exatamente** o que está na `main`. O merge **não foi autorizado por este parecer** — o breach do GATE 2 está registrado em A3 e roteado ao `@maestro` (`t_01ce5ce8`).

## Resumo executivo

- **O que o PR entrega:** o publish empurra a branch editorial por `git push`; com a push protection ligada (`estudemarxismo/site`, `cms` e `schemas`), um conteúdo com cara de segredo é recusado com **GH013** (`GITHUB PUSH PROTECTION` / `Push cannot contain secrets`) + a URL `…/security/secret-scanning/unblock-secret/<token>`. O PR cria `GitPushSubcode.SECRET_SCANNING_BLOCKED`, classifica-o **antes** de `rejected`/`BRANCH_CONFLICT`, extrai a URL do output **completo** (`bypassUrl`), mapeia para **422 `PUBLISH_SECRET_SCANNING_BLOCKED`** `{ error, message, stage, subcode, bypassUrl }`, audita (`draft.publish_secret_scanning_blocked`) e alerta (`publish.secret_scanning_blocked`). A variante de API (`createPullRequest` 409/422 com `secret_scanning` no corpo → `SecretScanningBlockedError`) cai no mesmo contrato com `stage: 'pr'`. UI: `describePublishError` mostra a mensagem acionável e `URL de bypass (GitHub): <url>` nos detalhes.
- **Verificação independente do núcleo (RED → GREEN):** sonda `tsx` contra `cc6af39` (base) e `ce9379b` (head) com o stderr GH013 do fixture: base → `classifyGitPushFailure` devolve **`BRANCH_CONFLICT`** (o bug que o PR corrige); head → **`SECRET_SCANNING_BLOCKED`**. `new GitPushError('SECRET_SCANNING_BLOCKED', output.slice(0, 1000))` no head → `bypassUrl: null` (o `detail` de 1000 chars **não** contém a URL: ela começa no char 943, dentro de um prefixo que termina antes do token), o que prova que o teste de integração só passa porque `pushBranch` extrai do output completo.
- **Testes:** a suíte inteira roda verde no head (**102 arquivos / 850 testes**, cobertura igual à do handoff); os 3 arquivos do diff dão **25/25**; o teste de integração faz `git push` real contra remoto bare com hook `pre-receive` devolvendo o payload GH013 → `POST /api/drafts/:id/publish` → **422** com `bypassUrl`, sem PR, branch inexistente no remoto, rascunho em `in_review`, auditoria e alerta emitidos. O 422 não relacionado (`ASTRO_CHECK_FAILED`) e o 422 sem `secret_scanning` no cliente continuam genéricos.
- **Segurança do próprio erro (item 3 do card):** a resposta tem só `{ error, message (constante), stage, subcode, bypassUrl }`; o `detail` cru (git/API) fica no log/auditoria e **nunca** vai ao cliente; o regex de extração é linear (sem backtracking catastrófico); `bypassUrl` é o link do GitHub — e a URL de bypass é um token de capacidade curto (3 h, exige escrita + identidade do pusher), não um segredo do conteúdo. Nada do segredo aparece em log, mensagem ou URL.
- **Achados que não reprovam o código, mas estão abertos:** (A1) o caminho de **bypass** documentado/entregue **não funciona no push do GitHub App** — a URL `unblock-secret` só abre para o mesmíssimo usuário que fez o push (outro → 404), e o App não tem identidade de usuário (não é isento); a validação real usou credencial pessoal do `opedropontes` (que era o pusher). (A2) o runbook promete que a localização e a URL aparecem no **log do publish**, mas o log e a auditoria cortam em **500 chars** (localização em 654/776; URL em 943..1054). (A3) GATE 2 furado (merge antes do parecer). (A4) Issue `#181` fora do commit/PR e handoff sem roteiro de validação/Accuracy Score. (A5) `stage: 'pr'` diz "Nada foi enviado ao repositório" quando a branch já foi empurrada. (A6) painéis estruturais não exibem o `bypassUrl` que a rota agora devolve.

## Decisão e critério

`APROVADO` exige zero `[BLOQUEANTE]`, zero `[ALTO]` e checks sem `FAIL`. Atendido no código do range: **0/0** e os cinco checks (tests, lint, semgrep, trivy, gitleaks) **PASS** — tests/lint/gitleaks/semgrep rodados **por mim** no head `ce9379b`; trivy (e E2E/Autodoc) no CI do mesmo head, com o job verde citado (Docker daemon desligado no host; sem mudança de dependência/lockfile no range).

Os quatro `[MÉDIO]` são **dois de documentação/operabilidade** (A1/A2: pré-condição = push protection bloquear um falso positivo no caminho do App; sem exposição de dado) e **dois de processo** (A3/A4: governança/rastreabilidade; precedente `webmaster r4 P1`, também `[MÉDIO]` de processo que não reprovava o código). Pela regra de `docs/reviews/README.md`, `[MÉDIO]`/`[SUGESTÃO]` não reprovam e viram pendência **com card** — todos os seis têm card (ver §Pendências). Não existe "aprova com ressalva": o veredito é sobre o **código do range**; A3 (merge antes do parecer) é um breach de GATE 2 que este parecer **não** subscreve e que está escalado ao `@maestro`.

Escopo vs card (itens 1–5):

1. `push-protection.ts` + `github-app.ts` + `site-repo.ts`: `SECRET_SCANNING_BLOCKED` antes de `rejected`/`BRANCH_CONFLICT` ✔ (`site-repo.ts:459`, RED/GREEN acima); extração do `bypassUrl` do output completo ✔ (`site-repo.ts:1431-1438`; `detail` de 1000 chars não tem a URL); `bypassUrl: null` quando ausente ✔ (teste unitário `publish-secret-scanning-blocked.test.ts:947-954`).
2. Contrato 422 `{ error, message, stage, subcode, bypassUrl }`: `stage: 'push'` ✔ (`errors.ts:151-161`), `stage: 'pr'` ✔ (`errors.ts:196-209`); mensagem = `SECRET_SCANNING_BLOCKED_HINT` ✔; auditoria ✔ (`publish.ts:261-281`, `396-427`); alerta ✔ (`publish.ts:284-290`, `416-422`); `createPullRequest` 409/422 com `secret_scanning` → `SecretScanningBlockedError` ✔ (`github-app.ts:271-284`).
3. Segurança do erro ✔ (acima).
4. Testes unit + integração com `git push` real (bare + hook `pre-receive` GH013) → 422, sem PR, rascunho permanece ✔ (`publish-secret-scanning-blocked.test.ts:1222-1271`); 850 testes locais ✔ (reproduzido).
5. Docs no diff: `docs/runbooks/incidentes.md:22` ✔ (com A1/A2), `docs/arquitetura-cms.md:237-247` ✔, `CHANGELOG.md` `[Unreleased]` ✔.

## Checks determinísticos

Ambiente: Windows 11 · Node v26.15.1 · npm 11.6.2 (binário do host; o CI usa o npm do Node 24) · worktree de review em `ce9379b` (detached) com `npm ci` próprio; worktree `base` em `cc6af39`. Todas as linhas abaixo são no SHA `ce9379b`, salvo indicação.

| Check | Comando · versão | Saída (exit · contagem) | SHA |
| :--- | :--- | :--- | :--- |
| Testes (suíte) | `VITEST_MAX_WORKERS=4 npm run test:coverage` · vitest 4.1.12 | exit 0 · **102 arquivos / 850 testes** · cobertura 79.39% stmts (8295/10448) · 71.09% br (6456/9081) · 74.37% fn (1756/2361) · 81.33% lin (7782/9568) — pisos 72/61/66/75 | `ce9379b` |
| Testes (foco do diff) | `npx vitest run apps/api/tests/publish-secret-scanning-blocked.test.ts apps/api/tests/webmaster-navigation-publish.test.ts apps/web/tests/publish-error-push-protection.test.ts` | exit 0 · **3 arquivos / 25 testes** (2,81 s) | `ce9379b` |
| RED/controle negativo | sonda `tsx` (worktree `base` em `cc6af39` × head `ce9379b`) com o stderr GH013 do fixture | base: `classifyGitPushFailure` → **`BRANCH_CONFLICT`**; head: → **`SECRET_SCANNING_BLOCKED`**. Head, `GitPushError('SECRET_SCANNING_BLOCKED', detail=output.slice(0,1000))` → `bypassUrl: null` (URL começa no char 943; o `detail` corta antes do token) | `cc6af39` → `ce9379b` |
| Lint | `npm run lint` · eslint 9.39.x | exit 0 · **0 erros · 41 warnings** (todos pré-existentes em `apps/web`; 0 nos arquivos do diff) | `ce9379b` |
| Typecheck | `npm run typecheck` + `npm run typecheck:e2e` · tsc 5.9.3 | exit 0 (api, web e e2e) | `ce9379b` |
| Markdown | `npm run lint:md` · markdownlint-cli2 0.24.2 | exit 0 · 74 arquivos · 0 issues | `ce9379b` |
| TSDoc dos exports | `npm run check:exports-doc` | exit 0 · 606 exports · 89 arquivos | `ce9379b` |
| Build / Bundle | `npm run build` + `npm run check:bundle` | exit 0 · **457.40 kB bruto / 132.56 kB gzip** (orçamento 460/140; folga 2,60 kB) · 21 chunks lazy · CSS 70,32 kB | `ce9379b` |
| Gitleaks (range) | `gitleaks detect --config .gitleaks.toml --log-opts=cc6af39..ce9379b --redact --no-banner --exit-code 1` · gitleaks 8.30.1 | exit 0 · **1 commit** · no leaks found | `ce9379b` |
| Semgrep (arquivos do diff) | `semgrep scan --config p/default --config p/secrets --config p/owasp-top-ten --config p/typescript --json <12 arquivos .ts/.tsx do diff>` · semgrep 1.190.0 | exit 0 · 214 regras · 12 arquivos · **0 findings** | `ce9379b` |
| CI no head (6/6) | `gh api repos/estudemarxismo/cms/actions/jobs/<id>` (runs `51649095224`/`51649095242`, evento `pull_request`) | **success** nos 6: Supply-chain, Lint, Typecheck, Unit & Build (`159650290173`) · E2E editorial (`159650289840`) · Autodoc (`159650290377`) · Semgrep (`159650290189`) · Gitleaks (`159650290768`) · Trivy fs (`159650290823`) — todos `head_sha=ce9379b89c54` | `ce9379b` |
| Trivy (local) | — | **não repetido**: Docker daemon desligado no host (`npipe … dockerDesktopLinuxEngine` ausente) e Trivy não instalado; `package.json`/lockfile inalterados no range. Evidência = job `159650290823` **success** no head | `ce9379b` |
| Identidade de árvore | `git rev-parse ce9379b^{tree} e707be8^{tree}` | `2f22823eb6b1fccb47a5d780c36bbbc3c813c962` nos dois — o squash na `main` tem exatamente a árvore revisada | `e707be8` |

Leitura da API (premissa do card, reconferida agora): `repos/estudemarxismo/site` → `secret_scanning_push_protection.status = enabled`; `repos/estudemarxismo/cms` → `enabled`; `secret-scanning/alerts?state=open` no `site` = **0**; branches `editorial/*` no `site` = **0** (a validação real do dev não deixou resíduo).

## Rodadas

### Rodada 1 — 2026-12-24 — `APROVADO` (código) · 4 `[MÉDIO]` + 2 `[SUGESTÃO]` abertos

| # | Severidade | Local (`Arquivo:linha`) | Achado | Evidência |
| :--- | :--- | :--- | :--- | :--- |
| A1 | `[MÉDIO]` | `docs/runbooks/incidentes.md:22` · `apps/api/src/git/push-protection.ts:19-25` · `apps/web/src/lib/api.ts:283-284` | O caminho de **bypass** documentado e a mensagem acionável não funcionam no push do **GitHub App**: a URL `…/security/secret-scanning/unblock-secret/<token>` só abre para **o mesmo usuário que fez o push** — outro usuário recebe **404** (docs GitHub, *Working with push protection from the command line* §Bypassing push protection). Em produção o push é do *installation token* do App (`site-repo.ts:1352-1358`), que **não é isento** (medido no `t_29853cda`: "App/bot não é isento") e não tem identidade de usuário → `opedropontes` abrindo a URL gerada pelo App tende a receber 404. A validação real do dev usou credencial **pessoal** de `opedropontes` (era o pusher) — não reproduz a produção. O runbook ainda afirma "só quem tem escrita no repositório pode liberar: hoje `opedropontes` abre a `bypassUrl`"; o hint diz "peça o bypass a quem administra o repositório usando a URL de bypass devolvida pelo GitHub (só quem tem escrita no repositório pode liberar)". **Risco:** num falso positivo em produção o operador segue o runbook e cai em 404; não há ação documentada que funcione (quem tem privilégio precisa refazer o push sob a própria identidade e usar a URL gerada para o push dele, ou configurar isenção do App em delegated bypass com motivo/data registrados). **Correção:** alinhar runbook + hint + microcopy ao caminho real do App. Card **`t_a84773f5`**. | docs GitHub (citação acima); `t_29853cda` §3 ("App/bot não é isento"); handoff do dev (push com credencial pessoal); `push-protection.ts:19-25`; `runbooks/incidentes.md:22` |
| A2 | `[MÉDIO]` | `docs/runbooks/incidentes.md:22` · `apps/api/src/git/site-repo.ts:1429` · `apps/api/src/routes/publish.ts:279` | O runbook promete log que o código **não grava**: "a localização exata — commit/arquivo/linha — aparece … no log do publish" e "Sem `bypassUrl` no corpo, use o log (`site.publish.push_failed`) para achar a URL". Medido no payload GH013 do fixture (1.293 chars): `locations:` no char **654**, `path:` no **776**, URL em **943..1054**; o log `site.publish.push_failed` grava `reason: output.slice(0, 500)` (`site-repo.ts:1429`) e a auditoria grava `detail: error.detail?.slice(0, 500)` (`publish.ts:279`) → **nenhum** dos dois contém localização nem URL. **Risco:** o runbook manda o operador buscar no log algo que não existe; com `bypassUrl: null`, a URL não é recuperável. **Correção:** corrigir o runbook (a URL só existe na resposta HTTP de quem publicou) e/ou logar um extrato sanitizado da localização (sem o token da URL), com teste. Card **`t_a84773f5`**. | `measure.py` sobre o fixture `publish-secret-scanning-blocked.test.ts:66-89`; `site-repo.ts:1429`; `publish.ts:279`; `runbooks/incidentes.md:22` |
| A3 | `[MÉDIO]` processo | PR `#180` / `main` `e707be8` | **GATE 2 furado — merge antes do parecer do @sec.** O PR foi mergeado em squash (`e707be8`, 24/12 **19:05:58Z**, por `opedropontes`) com **`reviews: []`**, **4 s antes** da criação deste card (19:06:02Z) e sem `docs/reviews/<feature>-review.md` `verdict: APROVADO` — contrariando `docs/reviews/README.md` (regra v2) e `AGENTS.md` §3 GATE 2 ("revisão do @sec no range revisado"; o ruleset não exige revisor aprovador, é regra procedural). O handoff do dev (19:04:41Z) dizia "NÃO mergeado — aguarda @sec/GATE 2". A árvore do squash é idêntica à do head revisado (`2f22823`), então nada illegítimo de conteúdo entrou por baixo do parecer; o defeito é o **controle** (o gate pode ser furado sem sinal). **Correção:** PO/Maestro registram o breach e o parecer retroativo; travar merge ao verdict no procedimento e, se o PO quiser garantia técnica, avaliar check/ruleset (`@infra`). Card **`t_01ce5ce8`**. | timeline da API: `merged` 19:05:58Z; card criado `1798139162` = 19:06:02Z; `gh pr view 180 --json reviews` = `[]`; `git rev-parse ce9379b^{tree} e707be8^{tree}` |
| A4 | `[MÉDIO]` processo | `ce9379b` (commit) · corpo do PR `#180` · handoff `t_3a447d62` | **Rastreabilidade/entrega:** o commit `ce9379b` referencia só o card (`t_3a447d62`), sem `(#N)`/`Closes #N` de Issue; o corpo do PR diz "Card sem issue GitHub própria"; a Issue `#181` nasceu em 19:05:53Z (depois do handoff do dev, 19:04:41Z) e o pedido do `@maestro` para acrescentar `Closes #181` (comentário no PR, 19:05:58Z) não chegou a ser aplicado — o PR foi mergeado no mesmo segundo (`#181` fechada às 19:06:27Z). O handoff também não traz **roteiro de validação manual** (comandos/URLs → resultado esperado) nem **Accuracy Score 0–100** (regra do PO, 22/12). **Correção:** roteiro reproduzível na doc/runbook (incluindo o caminho do App); issue no commit/PR + roteiro + Accuracy Score em toda entrega. Card **`t_2b9b1c53`**. | `git log -1 ce9379b`; `gh pr view 180 --json body`; timeline de `#181` (created 19:05:53Z, closed 19:06:27Z); comentário do dev em `t_3a447d62` (sem "Accuracy") |
| A5 | `[SUGESTÃO]` | `apps/api/src/git/push-protection.ts:19-25` · `apps/api/src/routes/publish.ts:1042-1098` · `apps/web/src/components/SiteCatalogFeedback.tsx:330` | Na variante **`stage: 'pr'`** (`SecretScanningBlockedError` em `createPullRequest`), `commitAndPushBranch` **já** empurrou a branch (`publish.ts:1043-1060`) e ela **não** é compensada; mesmo assim o `hint` diz "Nada foi enviado ao repositório" (e o rodapé do `PublishErrorBanner` diz "Nada foi alterado no repositório", pré-existente). O contrato documentado do GitHub só aplica push protection em `POST /git/blobs` e `PUT /contents` (409); `POST /pulls` não grava conteúdo → a variante é defensiva. Ainda assim: mensagem por `stage` ou compensar a branch (`deleteRemoteBranch`) quando o passo do PR falhar. Card **`t_a84773f5`**. | `publish.ts:1042-1098`; `push-protection.ts:19-25`; `SiteCatalogFeedback.tsx:330`; docs GitHub *Push protection from the REST API* |
| A6 | `[SUGESTÃO]` | `apps/api/src/routes/webmaster-navigation.ts:80-86` (e irmãs) · `apps/web/src/components/WebmasterNavigationPanel.tsx:194` | As rotas estruturais passaram a propagar o 422 com `bypassUrl` (`status: descriptor.status`), mas os painéis estruturais exibem só `ApiError.message` e descartam `details`/`bypassUrl` — a URL de bypass não aparece na UI para navegação/rodapé/FAQ/categorias (só no publish de conteúdo, via `PublishErrorBanner`/`describePublishError`). Card **`t_a84773f5`**. | `WebmasterNavigationPanel.tsx:189-191`; `apps/web/src/lib/api.ts:302-303`; teste `webmaster-navigation-publish.test.ts:1366-1402` |

## Fechados

— (rodada 1; nenhum achado de rodada anterior).

## Pendências

| # | Severidade | Descrição | Card | Dono |
| :--- | :--- | :--- | :--- | :--- |
| A1 | `[MÉDIO]` | Bypass documentado/entregue não funciona para push do GitHub App (URL só abre para quem empurrou; App não tem identidade de usuário) — corrigir runbook + hint + microcopy | `t_a84773f5` | `@dev` |
| A2 | `[MÉDIO]` | Runbook promete log que o código não grava (log/auditoria cortam em 500 chars; localização em 654/776 e URL em 943..1054) — corrigir runbook e/ou sanitizar extrato | `t_a84773f5` | `@dev` |
| A3 | `[MÉDIO]` | Processo: PR `#180` mergeado antes do parecer `@sec` (GATE 2) — registrar breach + parecer retroativo e travar merge ao verdict; avaliar enforcement | `t_01ce5ce8` | `@maestro` |
| A4 | `[MÉDIO]` | Processo: Issue `#181` fora do commit/PR; handoff sem roteiro de validação nem Accuracy Score 0–100 | `t_2b9b1c53` | `@dev` |
| A5 | `[SUGESTÃO]` | `stage: 'pr'`: mensagem "Nada foi enviado ao repositório" é falsa (branch já empurrada, sem compensação) | `t_a84773f5` | `@dev` |
| A6 | `[SUGESTÃO]` | Painéis estruturais descartam `bypassUrl`/`details` no 422 `PUBLISH_SECRET_SCANNING_BLOCKED` | `t_a84773f5` | `@dev` |

## Relatório de análise

### Núcleo — classificação antes de `rejected`/`BRANCH_CONFLICT`

- `apps/api/src/git/site-repo.ts:459` (`classifyGitPushFailure`) chama `isPushProtectionOutput(text)` **antes** dos sinais de permissão e de conflito. Justificativa correta: o GH013 termina com `! [remote rejected] … (push declined due to repository rule violations)`, que o regex de conflito (`/rejected/i`) casaria — sem a ordem nova, o bloqueio por segredo viraria `409 PUBLISH_BRANCH_CONFLICT`.
- Sinais em `apps/api/src/git/push-protection.ts:42-49`: `/github push protection/i`, `/push cannot contain secrets/i`, `/security\/secret-scanning\/unblock-secret\//i`. `GH013` sozinho **não** dispara (o GitHub usa o mesmo código para outras regras de repositório) — correto.
- **RED/GREEN medido por mim:** no `cc6af39`, `classifyGitPushFailure(PUSH_PROTECTION_STDERR)` = `BRANCH_CONFLICT`; no `ce9379b` = `SECRET_SCANNING_BLOCKED`. O 422 sem `secret_scanning` continua `ASTRO_CHECK_FAILED` e a rejeição comum (`stale info`/`pre-receive hook declined`) continua `BRANCH_CONFLICT` (testes `:905-919`).

### `bypassUrl` — extração do output completo e `null` quando ausente

- `apps/api/src/git/site-repo.ts:1431-1438`: extrai do `output` completo (`rawCommandText`) e passa como 3º argumento ao `GitPushError`; `GitPushError` (`:420-431`) só aceita `bypassUrl` em `SECRET_SCANNING_BLOCKED` e, nos demais subcódigos, força `null`.
- Medi o fixture GH013: a URL começa no char **943** e termina no **1054**; `output.slice(0, 1000)` cobre só o prefixo `https://github.com/<org>/<repo>/security/secret-scanning/unblock-secret/…` (sem o token) → `extractPushProtectionBypassUrl(detail)` devolve `null` (conferido no probe). É por isso que o teste de integração (que asserta `body.bypassUrl === BYPASS_URL`, `:1243`) prova de fato a extração do output completo.
- Regex (`push-protection.ts:64-70`): aceita HTTPS, host com porta, org/repo com `.`/`_`/`-` e token `[A-Za-z0-9_-]+`; linear, sem quantificadores aninhados (sem ReDoS). Cobre GHES (`ghes.exemplo.org/org/repo/...`, teste `:900-902`).
- Sem URL no texto → `null` (`:947-954`).

### Contrato HTTP e telemetria

- `apps/api/src/observability/errors.ts:151-161` (`describeGitPushError`): `SECRET_SCANNING_BLOCKED` → `{ status: 422, code: 'PUBLISH_SECRET_SCANNING_BLOCKED', message: hint, extra: { stage: 'push', subcode, bypassUrl } }`. Demais subcódigos preservam `409`/`502` e o tipo de retorno foi estreitado para `status: 409 | 422 | 502`.
- `:196-209` (`describeSecretScanningBlockedApiError`): mesmo contrato com `stage: 'pr'`; registrado no `describeError` (`:115-119`) para o caso de escapar de rota.
- `apps/api/src/routes/publish.ts:253-301` (`resolveGitPushFailure`): auditoria `draft.publish_secret_scanning_blocked`; alerta `publish.secret_scanning_blocked` (nível `error`); `status: descriptor.status` (antes forçava `409 ? 409 : 502` → o 422 caía como 502). `:396-427` faz o mesmo para `SecretScanningBlockedError`.
- Rotas estruturais (`webmaster-{categories,faq,footer,navigation}`): `status: descriptor.status` propaga o 422 em vez de 502. `createPullRequest` foi para o mesmo `try` do push (`publish.ts:1042-1098`); `resolvePublishFailure` continua devolvendo `null` para erro genérico → boundary (500) como antes.
- **Segurança do erro:** a resposta é só `{ error, message, stage, subcode, bypassUrl }`; `hint` é constante; `detail` (saída crua do git / corpo da API) fica no log/auditoria e **nunca** vai ao cliente (`errors.ts:154-160/196-209`; `publish.ts:279/413`). O GH013 do GitHub não ecoa o valor do segredo (mostra tipo, commit e caminho). O `detail` de 1000 chars não contém o token da URL (corte antes do token) e o log/auditoria cortam em 500 (sem URL). `bypassUrl` é o link do GitHub — token de capacidade de 3 h que exige escrita + identidade do pusher; o único vetor de renderização é texto (`SiteCatalogFeedback.tsx:322-326` — `<li>{detail}</li>`, não é âncora). Não há vazamento do segredo nem de token em log, mensagem ou URL.

### Testes e integração

- `apps/api/tests/publish-secret-scanning-blocked.test.ts` (552 linhas): unit de classificação/extração/erro/descritor (`:891-955`), cliente da API com `fetch` stubado (`:957-1093`, inclui `metadata.secret_scanning`, `secret_scanning` no topo com `bypass_url`, 422 genérico e caminho felizes), integração ponta a ponta (`:1095-1347`).
- A integração monta remoto **bare** + hook `pre-receive` que devolve o payload GH013 no stderr e sai 1; usa `SiteRepoService` real (git push de verdade), `createApp` com banco em memória, cria rascunho `glossario` em `in_review`, chama `POST /api/drafts/:id/publish` e asserta: `422`, `error`, `stage: 'push'`, `subcode`, `bypassUrl`, `message`; `createPullRequest` **não** chamado; `git ls-remote --heads` sem `editorial/`; rascunho segue `in_review`; auditoria `draft.publish_secret_scanning_blocked`; alerta `publish.secret_scanning_blocked` (`:1222-1271`).
- Variante de API (`:1273-1326`): `createPullRequest` lançando `SecretScanningBlockedError` → 422 `stage: 'pr'`, rascunho em `in_review`, auditoria + alerta.
- Regressão: 422 não relacionado continua `ASTRO_CHECK_FAILED` sem `bypassUrl` (`:1328-1346`); no cliente, 422 sem `secret_scanning` continua `Error … 422` (`:1041-1061`); caminho felizes do PR (`:1063-1078`).
- Rotas estruturais: `webmaster-navigation-publish.test.ts:1366-1402` — `GitPushError('SECRET_SCANNING_BLOCKED')` → 422 com `bypassUrl` e sem chamar `createPullRequest`.
- UI: `apps/web/tests/publish-error-push-protection.test.ts` — mensagem acionável + `URL de bypass (GitHub): …` nos detalhes; sem URL não inventa detalhe; `ASTRO_CHECK_FAILED` inalterado.
- **Qualidade:** os testes assertam comportamento (status, corpo, efeitos: sem branch, sem PR, status do rascunho, auditoria, alerta), não snapshot de fonte. O negativo (base → `BRANCH_CONFLICT`) prova que o teste novo tem dentes.

### Docs no diff

- `docs/arquitetura-cms.md:233-250`: § Motor de publicação descreve o subcódigo, a ordem da classificação, a extração do `bypassUrl`, a variante de API com `stage: 'pr'` e a cobertura — confere com o código.
- `docs/runbooks/incidentes.md:22`: linha nova sintoma → diagnóstico → ação; diagnóstico confere; **ação tem A1 e A2**.
- `CHANGELOG.md` `[Unreleased]` → `### Corrigido`: entrada longa, mas factualmente alinhada ao diff (subcódigo, ordem, extração do output completo, contrato 422, variante de API, rotas estruturais, UI, testes, docs).
- `check:exports-doc` e Autodoc (CI) verdes — nenhum export público novo sem TSDoc e sem `@example` fiel.

### Escopo, concisão e performance

- **Escopo cirúrgico:** 16 arquivos, todos no tema do card (motor Git, cliente GitHub, contrato de erro, rotas de publish, UI, testes, docs). Nenhuma remoção de funcionalidade; nenhuma dependência nova/alterada (`package.json`/lockfile intocados); nenhum arquivo fora do pedido.
- **Concisão:** o diff é comentado no estilo do repo; há pequena duplicação do bloco 422 entre `describeGitPushError` e `describeSecretScanningBlockedApiError` (aceitável — a fonte única é o `hint`/constantes em `push-protection.ts`).
- **Performance:** regexes lineares; `parsePushProtectionApiBody` faz um `JSON.parse` do corpo de erro do GitHub; sem N+1, sem I/O novo, sem laço sobre entrada grande. Nada síncrono bloqueante adicionado.

## LGPD

| # | Item | Resultado | Evidência / motivo do N/A |
| :--- | :--- | :--- | :--- |
| 1 | Base legal e finalidade | `N/A` | Sem tratamento novo de dado pessoal — o PR só muda o contrato de erro do publish. |
| 2 | Minimização | `N/A` | Nenhum campo novo de dado pessoal coletado/armazenado. |
| 3 | PII em logs/URLs | `OK` | `message` do 422 é constante (`push-protection.ts:19-25`); `detail` cru nunca vai ao cliente (`errors.ts:154-160`, `196-209`); log/auditoria cortam em 500 chars e o token da URL fica fora (`site-repo.ts:1429`; `publish.ts:279`, `413`); `bypassUrl` é link do GitHub (token de bypass, não dado pessoal). |
| 4 | Dado de menor | `N/A` | `sem dado de menor no ecossistema`. |
| 5 | Retenção e descarte | `N/A` | Nenhum dado novo persistido; auditoria segue a política existente. |
| 6 | Direitos do titular | `N/A` | Sem novo titular/dado pessoal no escopo. |
| 7 | Fixtures e ambientes não-produção | `OK` | E-mail de teste com TLD `.test` (`webmaster@estudemarxismo.test`); remote bare em `mkdtempSync`; token de bypass sintético (`AbCd…012345`); nenhum segredo real nos testes. |

## STRIDE

`N/A — risco baixo` (triagem da card: não muda autenticação/autorização/papéis/sessão; não trata PII nem dado de menor; não muda contrato cross-repo; não mexe em dinheiro; sem migração). O único ponto de fronteira novo é o tratamento do erro de push protection — avaliado em §Relatório de análise (sem vazamento; `bypassUrl` exige escrita + identidade do pusher).

## Referências

- PR `estudemarxismo/cms#180` · Issue `#181` · cards `t_3a447d62` (dev), `t_29853cda` (pai), `t_28eb1195` (este review).
- `docs/reviews/README.md` · `docs/reviews/TEMPLATE.md` · `AGENTS.md` §3 GATE 2.
- Docs GitHub: *Working with push protection from the command line* (§Bypassing push protection: URL só abre para o mesmo usuário que fez o push; 3 h) · *Push protection from the REST API* (push protection em `POST /git/blobs` e `PUT /contents`, 409).
