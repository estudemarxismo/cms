---
feature: push-protection-publish-422-followups
issue: "#183"
pr: "#186"
range: e707be8bbb38b78edf3ea14b1688ab6a9d1dd36b..2135137c6a5ede3897def0c56e1a20325665616d
head: 2135137c6a5ede3897def0c56e1a20325665616d
reviewed_at: 2026-12-24T17:05:00-03:00
verdict: APROVADO
rounds: 1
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
fechados:
  - achado: "A1 [MÉDIO] (parecer do PR #180) — bypass no push do GitHub App: runbook/hint/UI mandavam abrir a bypassUrl gerada pelo App"
    commit: 2135137c6a5ede3897def0c56e1a20325665616d
    teste: apps/api/tests/publish-secret-scanning-blocked.test.ts (hint do App) + apps/web/tests/publish-error-push-protection.test.ts (microcopy e rótulo da URL)
  - achado: "A2 [MÉDIO] (parecer do PR #180) — log/auditoria cortam em 500 chars: localização e URL fora do log; runbook prometia o que o código não gravava"
    commit: 2135137c6a5ede3897def0c56e1a20325665616d
    teste: apps/api/tests/publish-secret-scanning-blocked.test.ts (locations no log site.publish.push_failed e na auditoria, sem o token)
  - achado: "A5 [SUGESTÃO] (parecer do PR #180) — stage 'pr' dizia 'Nada foi enviado ao repositório' com a branch já no remoto; sem compensação"
    commit: 2135137c6a5ede3897def0c56e1a20325665616d
    teste: apps/api/tests/publish-secret-scanning-blocked.test.ts (stage 'pr' compensado e falha de compensação) + apps/web/tests/publish-progress-feedback.test.tsx (rodapé)
  - achado: "A6 [SUGESTÃO] (parecer do PR #180) — painéis estruturais descartavam bypassUrl/details no 422"
    commit: 2135137c6a5ede3897def0c56e1a20325665616d
    teste: apps/web/tests/webmaster-{navigation,footer,faq,categories}.test.tsx (422 com bypassUrl nos details do outcome)
---

# Review — push-protection-publish-422-followups (follow-ups P1/P2/S1/S2 do parecer do PR #180)

- **Spec:** N/A — follow-ups pontuais do parecer `docs/reviews/push-protection-publish-422-review.md` (PR #180 / PR #182); sem spec/ADR próprios.
- **Issue:** `#183` (`Closes #183` no PR) · **PR:** `#186` (`main` ← `fix/push-protection-422-followups-t_a84773f5`, head `2135137`) · **Branch:** `fix/push-protection-422-followups-t_a84773f5`
- **Range congelado:** `e707be8bbb38b78edf3ea14b1688ab6a9d1dd36b..2135137c6a5ede3897def0c56e1a20325665616d` (**1 commit**, 20 arquivos, +683/−46; `merge-base(origin/main, 2135137) = e707be8`)
- **Revisor:** @sec · **Rodada:** 1 · **Data:** 24/12/2026
- **Veredito:** **APROVADO** para o código do range. Abertos: **0 `[BLOQUEANTE]`**, **0 `[ALTO]`**, **0 `[MÉDIO]`**, **1 `[SUGESTÃO]`** (microcopy do banner de erro na UI; card `t_2362c07f`).
- **Estado do PR no veredito:** head `2135137c6a5ede3897def0c56e1a20325665616d`, `MERGEABLE`/`CLEAN`, **0 reviews**; CI 6/6 `success` no mesmo `head_sha` (check-runs abaixo). O PR **não** foi mergeado por este parecer.

## Resumo executivo

- **O que o PR entrega:** fecha os quatro achados do parecer `@sec` do PR #180 (A1/A2 `[MÉDIO]`, A5/A6 `[SUGESTÃO]`) sem tocar em dependência, contrato cross-repo ou migração:
  - **P1 (A1):** `SECRET_SCANNING_BLOCKED_HINT` (`apps/api/src/git/push-protection.ts:24-47`), a microcopy `PUBLISH_FRIENDLY_MESSAGES.PUBLISH_SECRET_SCANNING_BLOCKED` (`apps/web/src/lib/api.ts:286-288`) e o runbook (`docs/runbooks/incidentes.md:22`) deixam de mandar abrir a `bypassUrl` gerada pelo push do GitHub App (a URL `…/unblock-secret/<token>` só abre para quem fez o push; o App não tem identidade de usuário) e descrevem o caminho real: revisar/remover o segredo; em falso positivo, quem tem privilégio de bypass **refaz o push com a própria identidade** e abre a URL gerada para o push dele. A URL nos detalhes da UI vem rotulada (`api.ts:307`).
  - **P2 (A2):** novo `extractPushProtectionLocations` (`push-protection.ts:146-155`) + `GitPushError.locations` (`apps/api/src/git/site-repo.ts:424`); o log `site.publish.push_failed` (`site-repo.ts:1444-1452`) e a auditoria `draft.publish_secret_scanning_blocked` (`apps/api/src/routes/publish.ts:284`) ganham `locations` (`arquivo:linha`, **sem** o token da URL); runbook corrigido (a URL só existe na resposta HTTP).
  - **S1 (A5):** `stage: 'pr'` com mensagem própria — `SECRET_SCANNING_BLOCKED_PR_HINT` / `SECRET_SCANNING_BLOCKED_PR_COMPENSATED_HINT` (`push-protection.ts:60-83`), escolhida em `describeSecretScanningBlockedApiError(error, { branchCompensated })` (`apps/api/src/observability/errors.ts:206-215`) — e compensação da branch já empurrada (`compensateBranchAfterPrFailure` → `deleteRemoteBranch`, `publish.ts:323-361`, `1107`/`1127`, `1151-1168`; falha vira `warn` + alerta `publish.secret_scanning_compensation_failed` e a mensagem diz que a branch **não** foi removida). Rodapé do `PublishErrorBanner` deixa de afirmar "Nada foi alterado no repositório" (`SiteCatalogFeedback.tsx:358`).
  - **S2 (A6):** `toPublishErrorInfo` (`api.ts:369-371`) + `PublishOutcomeDetails` (`SiteCatalogFeedback.tsx:291-309`) levam `details`/`bypassUrl` ao banner de outcome dos quatro painéis estruturais (`Webmaster{Navigation,Footer,Faq,Categories}Panel`).
- **Verificação independente (reproduzida por mim no head `2135137`):** suíte **102 arquivos / 860 testes** exit 0 (eram 850 no parecer anterior; +10 testes novos); foco do diff **7 arquivos / 55 testes**; lint 0 erros/41 warnings (baseline 41); typecheck + e2e, `lint:md` (74 arquivos), `check:exports-doc` (610 exports), build + bundle (457,94 kB / 132,76 kB, orçamento 460/140) e `npm audit --audit-level=high` todos exit 0; **gitleaks 8.30.1 no range** (1 commit) sem leaks; **semgrep 1.190.0** em 17 arquivos `.ts/.tsx` do diff, 0 findings; CI 6/6 `success` no `head_sha=2135137c6a5e`.
- **Fechamento ponto a ponto (evidência):** ver §Fechados e §Rodadas (tabela "antes → depois") — cada um dos quatro achados tem teste que asserta o comportamento novo (não snapshot de texto): hint/microcopy/rótulo, `locations` no log e na auditoria sem token, `stage: 'pr'` compensado e falha de compensação, e 422 com `bypassUrl` nos `details` dos quatro painéis.
- **Nada vaza:** `locations` é só `path:` do GH013 (regex linear `^[ \t]*(?:remote:[ \t]*)?path:[ \t]*(\S+)[ \t]*$`, cap 20, dedupe); o token da URL nunca entra em log/auditoria/mensagem (`site-repo.ts:1444-1452`; `publish.ts:284`; teste de integração asserta `JSON.stringify(log)` sem `unblock-secret`/`AbCdEfGhIjKl`); `reason`/`detail` seguem cortando em 500 chars (URL no char 943..1054 do fixture GH013 de 1.293 chars — `detail` de 1.000 e `reason`/`detail` de 500 não a alcançam). A compensação `deleteRemoteBranch` usa `runGitRemote` com auth por env (`GIT_CONFIG_*`), então o `failure.message` logado não carrega token.
- **Escopo cirúrgico:** 20 arquivos, todos no tema dos quatro achados + docs vivos (`CHANGELOG.md` em `[Unreleased]`, `docs/arquitetura-cms.md`, `docs/runbooks/incidentes.md`). Nenhuma dependência nova/alterada (`package.json`/`package-lock.json` idênticos byte a byte a `ce9379b`), nenhuma remoção de funcionalidade, nenhum arquivo fora do pedido.
- **Rastreabilidade (regras do PO):** Issue `#183` no commit (`#183` no assunto) e no PR (`Closes #183`); roteiro de validação manual e **Accuracy Score 100** no comentário de handoff da Issue `#183`; worktree sem `.husky/_` declarado (gates rodados à mão).

## Decisão e critério

`APROVADO` exige zero `[BLOQUEANTE]`, zero `[ALTO]` e checks sem `FAIL` — atendido: **0/0/0** e os cinco checks (tests, lint, semgrep, trivy, gitleaks) **PASS** (tests/lint/gitleaks/semgrep rodados por mim no head; Trivy e E2E/Autodoc no CI do mesmo `head_sha`, com Docker daemon desligado no host e lockfile intocado). A única pendência aberta é uma `[SUGESTÃO]` de microcopy da UI, **com card** (`t_2362c07f`) — não reprova.

Escopo vs card (itens 1–5):

1. **P1 ✔** — `PUSH_PROTECTION_REMEDY` (`push-protection.ts:24-38`) é a fonte única das três mensagens; hint (`:44-47`), microcopy (`api.ts:286-288`) e runbook (`incidentes.md:22`) descrevem o mesmo caminho (revisar/remover; falso positivo → quem tem privilégio de bypass refaz o push com a própria identidade e abre a URL gerada para o push dele) e **nenhum** afirma que abrir a `bypassUrl` do App funciona; grep por `peça o bypass`/`URL abaixo` nos três arquivos não acha nada (só testes/comentários que negam o texto). Rótulo dos detalhes: `URL de bypass (GitHub — só abre para quem fez o push): <url>` (`api.ts:307`). Testes: `publish-secret-scanning-blocked.test.ts:174-182` (hint), `publish-error-push-protection.test.ts:31-50` (microcopy e rótulo).
2. **P2 ✔** — localização (`arquivo:linha`) em `locations` no log `site.publish.push_failed` (`site-repo.ts:1444-1452`) e no metadata da auditoria (`publish.ts:284`), **sem** o token (o regex só captura linhas `path:`; teste de integração asserta `locations` exato e ausência de `unblock-secret`/`AbCdEfGhIjKl` no log; `publish-secret-scanning-blocked.test.ts:536-572`); `GitPushError.locations` vazio nos demais subcódigos (`:476-478`); runbook corrigido (sem a promessa de URL no log; "a URL de bypass só existe na resposta HTTP").
3. **S1 ✔** — `describeSecretScanningBlockedApiError` devolve mensagem por `stage` (`errors.ts:206-215`): `SECRET_SCANNING_BLOCKED_PR_HINT` diz "a branch editorial já tinha sido enviada ao repositório — e ela NÃO foi removida: remova a branch editorial manualmente antes de republicar"; a compensada diz "o CMS removeu a branch e nenhum Pull Request foi aberto" — nenhuma diz "nada foi enviado ao repositório" (só o hint do `stage: 'push'`, onde é verdade). Compensação `deleteRemoteBranch` best-effort com `pushedBranch` (`publish.ts:1107`, `1127`, `1151-1168`), `publish.secret_scanning_branch_deleted` no sucesso, `publish.secret_scanning_compensation_failed` + alerta na falha, `branchCompensated` na auditoria (`publish.ts:476`). Testes: compensado (`:571-607`), falha da compensação (`:609-653`), descritor (`:340-365`).
4. **S2 ✔** — os quatro painéis usam `toPublishErrorInfo` no `catch` e renderizam `<PublishOutcomeDetails>` no outcome azul/vermelho (ex.: `WebmasterNavigationPanel.tsx:196-204`, `391-394`); 4 testes novos cobrem 422 com `bypassUrl` nos details (cada `webmaster-*.test.tsx`, `S2: 422 de push protection...`).
5. **Regressão ✔** — 850 → **860** testes sem remoção de asserção (o diff de testes só acrescenta/ajusta o esperado do stage `'pr'` de `SECRET_SCANNING_BLOCKED_HINT` para `SECRET_SCANNING_BLOCKED_PR_HINT`, correto); o 422 push/pr continua `{ error, message, stage, subcode, bypassUrl }` (`describeGitPushError` usa `error.hint` = `SECRET_SCANNING_BLOCKED_HINT`, `errors.ts:154-164`; teste `:184-210`); 422 não relacionado continua `ASTRO_CHECK_FAILED`; cliente 422 sem `secret_scanning` intacto; sem vazamento de segredo/token (gitleaks/semgrep + testes).

## Checks determinísticos

Ambiente: Windows 11 · Node v26.15.1 · npm 11.6.2 (binário do host; CI usa Node 24/26) · worktrees de review em `2135137` (head, detached) e `e707be8` (base = `origin/main`). `node_modules` do worktree do head é **junction** do worktree do parecer anterior (`t_28eb1195/repo`), com `package.json` e `package-lock.json` verificados idênticos byte a byte ao `ce9379b` (`git show 2135137:package.json` = `ce9379b`, lock sha256 igual). `git status --short` do worktree do head = **0 linhas**; `git rev-parse HEAD` = `2135137c6a5e` (árvore `eb74d615fa3d334d2e729653b306c3dd10b9f5ac`).

| Check | Comando · versão | Saída (exit · contagem) | SHA |
| :--- | :--- | :--- | :--- |
| Testes (suíte) | `VITEST_MAX_WORKERS=4 npm run test:coverage` · vitest 4.1.12 | exit 0 · **102 arquivos / 860 testes** · cobertura 80,2% stmts (8408/10483) · 72,11% br (6568/9108) · 75,34% fn (1782/2365) · 81,99% lin (7870/9598) — pisos 72/61/66/75 | `2135137` |
| Testes (foco do diff) | `npx vitest run apps/api/tests/publish-secret-scanning-blocked.test.ts apps/web/tests/publish-error-push-protection.test.ts apps/web/tests/publish-progress-feedback.test.tsx apps/web/tests/webmaster-{navigation,footer,faq,categories}.test.tsx` | exit 0 · **7 arquivos / 55 testes** (3,15 s) | `2135137` |
| Lint | `npm run lint` · eslint 9.39.x | exit 0 · **0 erros · 41 warnings** (complexity pré-existentes; baseline do tree = 41) | `2135137` |
| Typecheck | `npm run typecheck` + `npm run typecheck:e2e` · tsc 5.9.3 | exit 0 (api, web, e2e) | `2135137` |
| Markdown | `npm run lint:md` · markdownlint-cli2 0.24.2 | exit 0 · 74 arquivos · 0 issues | `2135137` |
| TSDoc dos exports | `npm run check:exports-doc` | exit 0 · **610 exports** · 89 arquivos | `2135137` |
| Build / Bundle | `npm run build` + `npm run check:bundle` | exit 0 · **457,94 kB bruto / 132,76 kB gzip** (orçamento 460/140; folga 2,06 kB) · 21 chunks lazy · CSS 70,32 kB | `2135137` |
| `npm audit` | `npm audit --audit-level=high` | exit 0 · 2 moderate (abaixo do corte `high`; sem dependência nova no range) | `2135137` |
| Gitleaks (range) | `gitleaks detect --config .gitleaks.toml --log-opts=e707be8..2135137 --redact --no-banner --exit-code 1` · gitleaks 8.30.1 | exit 0 · **1 commit** · no leaks found | `2135137` |
| Semgrep (arquivos do diff) | `semgrep scan --config p/default --config p/secrets --config p/owasp-top-ten --config p/typescript --json <17 arquivos .ts/.tsx do diff>` · semgrep 1.190.0 | exit 0 · 0 erros · **0 findings** · 17 paths | `2135137` |
| CI no head (6/6) | `gh api repos/estudemarxismo/cms/commits/2135137c6a5e…/check-runs` | **success** nos 6 com `head_sha=2135137`: Supply-chain, Lint, Typecheck, Unit & Build (`159673657859`) · E2E editorial (`159673657873`) · Autodoc (`159673657331`) · Semgrep (`159673657800`) · Gitleaks (`159673657282`) · Trivy fs (`159673657696`) | `2135137` |
| Trivy (local) | — | **não repetido**: Docker daemon desligado no host e Trivy não instalado; `package.json`/lockfile inalterados no range. Evidência = job `159673657696` **success** no head | `2135137` |

## Rodadas

### Rodada 1 — 2026-12-24 — `APROVADO` · 0 `[BLOQUEANTE]` · 0 `[ALTO]` · 0 `[MÉDIO]` · 1 `[SUGESTÃO]` (com card)

| # | Severidade | Local (`Arquivo:linha`) | Achado | Evidência |
| :--- | :--- | :--- | :--- | :--- |
| S1 | `[SUGESTÃO]` | `apps/web/src/lib/api.ts:349` · `apps/web/src/components/SiteCatalogFeedback.tsx:358` | **A UI sobrescreve a mensagem por `stage` do servidor.** `describePublishError` devolve `PUBLISH_FRIENDLY_MESSAGES[error.code] ?? error.message`; como a chave `PUBLISH_SECRET_SCANNING_BLOCKED` existe (`api.ts:286-288`), o texto amigável (stage-agnóstico) sempre vence — no `stage: 'pr'` as mensagens que o servidor passou a escolher (`errors.ts:206-215`: "o CMS removeu a branch…" / "…ela NÃO foi removida: remova a branch editorial manualmente…") **nunca aparecem na UI**. O texto exibido é verdadeiro (não diz "nada foi enviado"), mas omite o estado da branch que a compensação (S1) passou a produzir. Somado a isso, o rodapé do `PublishErrorBanner` (`SiteCatalogFeedback.tsx:358`: "Nenhum Pull Request foi aberto — você pode tentar de novo com segurança.") segue **absoluto**: num 500 de `commitPublishBookkeeping` **depois** de `createPullRequest` OK (`publish.ts:1182-1208`) o PR já existe (classe pré-existente — antes dizia "Nada foi alterado no repositório"; a linha foi editada neste range). **Correção:** para `PUBLISH_SECRET_SCANNING_BLOCKED` preferir `error.message` do servidor (as três mensagens já são estáveis e testadas) ou anexar o estado da branch lido de `stage`/`branchCompensated`; suavizar/condicionar o rodapé; teste de UI com `stage: 'pr'` (compensado e não compensado). Card **`t_2362c07f`**. | `api.ts:340-350`; `errors.ts:206-215`; `SiteCatalogFeedback.tsx:356-359`; `publish.ts:1182-1208`; teste de UI só cobre `stage: 'push'` (`publish-error-push-protection.test.ts:31-50`) |

#### Antes → depois (fechamento dos achados do parecer do PR #180)

| # (parecer #180) | Severidade | Antes | Depois (verificado no head `2135137`) | Evidência |
| :--- | :--- | :--- | :--- | :--- |
| A1 | `[MÉDIO]` | `SECRET_SCANNING_BLOCKED_HINT`, microcopy e runbook mandavam peça o bypass/"use a URL abaixo" (URL gerada pelo push do App → 404 para quem abre) | Texto único `PUSH_PROTECTION_REMEDY` (`push-protection.ts:24-38`): revisar/remover; falso positivo → refazer o push com a própria identidade e abrir a URL gerada para o push dele; URL da UI rotulada "só abre para quem fez o push"; runbook com o mesmo caminho + nota de que isenção do App em *delegated bypass* não é oferecida hoje | `push-protection.ts:24-47`, `api.ts:286-288`/`307`, `incidentes.md:22`, `arquitetura-cms.md:241-249`; testes `publish-secret-scanning-blocked.test.ts:174-182`, `publish-error-push-protection.test.ts:31-50` |
| A2 | `[MÉDIO]` | Log `site.publish.push_failed` (`reason` 500 chars) e auditoria (`detail` 500 chars) não continham a localização (path no char 776 do GH013); runbook prometia localização/URL no log | `extractPushProtectionLocations` (`push-protection.ts:146-155`) + `GitPushError.locations` (`site-repo.ts:424`); `locations` no log (`site-repo.ts:1444-1452`) e na auditoria (`publish.ts:284`), só em `SECRET_SCANNING_BLOCKED`, sem token; runbook corrigido ("a URL de bypass só existe na resposta HTTP") | Teste de integração com remoto bare + hook `pre-receive` GH013: `site.publish.push_failed.locations = ['src/content/textos/pt-br/exemplo.mdx:12']`, log e auditoria sem `unblock-secret`/`AbCdEfGhIjKl` (`publish-secret-scanning-blocked.test.ts:536-572`) |
| A5 | `[SUGESTÃO]` | `stage: 'pr'` dizia "Nada foi enviado ao repositório" com a branch já empurrada e não compensada; rodapé do banner dizia "Nada foi alterado no repositório" | `SECRET_SCANNING_BLOCKED_PR_HINT` / `_PR_COMPENSATED_HINT` (`push-protection.ts:60-83`) via `describeSecretScanningBlockedApiError(error, { branchCompensated })` (`errors.ts:206-215`); compensação `deleteRemoteBranch` best-effort (`publish.ts:323-361`, `1107`, `1127`, `1151-1168`) + log `publish.secret_scanning_branch_deleted` / `warn` + alerta `publish.secret_scanning_compensation_failed`; `branchCompensated` na auditoria (`publish.ts:476`); rodapé "Nenhum Pull Request foi aberto" | Testes: compensado (`publish-secret-scanning-blocked.test.ts:571-607`: `deleteRemoteBranch('editorial/glossario-push-protection-api')` + `message === _PR_COMPENSATED_HINT`), falha da compensação (`:609-653`: mensagem `_PR_HINT` "NÃO foi removida" + alerta), descritor (`:340-365`), rodapé (`publish-progress-feedback.test.tsx:117-135`) |
| A6 | `[SUGESTÃO]` | Painéis estruturais exibiam só `ApiError.message` e descartavam `details`/`bypassUrl` | `toPublishErrorInfo` (`api.ts:369-371`) + `PublishOutcomeDetails` (`SiteCatalogFeedback.tsx:291-309`) nos 4 painéis (`WebmasterNavigationPanel.tsx:196-204`/`391-394` e irmãs) | 4 testes novos (`webmaster-{navigation,footer,faq,categories}.test.tsx`, caso "S2: 422 de push protection…": outcome com mensagem "GitHub App" e `…-publish-outcome-details` com `bypassUrl` + rótulo) |

## Fechados

| Achado | Commit | Teste |
| :--- | :--- | :--- |
| A1 `[MÉDIO]` (parecer #180) — bypass do App em hint/microcopy/runbook | `2135137c6a5ede3897def0c56e1a20325665616d` | `apps/api/tests/publish-secret-scanning-blocked.test.ts:174-182` · `apps/web/tests/publish-error-push-protection.test.ts:31-50` |
| A2 `[MÉDIO]` (parecer #180) — `locations` sem token no log e na auditoria; runbook corrigido | `2135137c6a5ede3897def0c56e1a20325665616d` | `apps/api/tests/publish-secret-scanning-blocked.test.ts:133-142`, `:476-478`, `:536-572` |
| A5 `[SUGESTÃO]` (parecer #180) — `stage: 'pr'` honesto + compensação da branch | `2135137c6a5ede3897def0c56e1a20325665616d` | `apps/api/tests/publish-secret-scanning-blocked.test.ts:340-365`, `:571-653` · `apps/web/tests/publish-progress-feedback.test.tsx:117-135` |
| A6 `[SUGESTÃO]` (parecer #180) — `bypassUrl`/`details` nos painéis estruturais | `2135137c6a5ede3897def0c56e1a20325665616d` | `apps/web/tests/webmaster-{navigation,footer,faq,categories}.test.tsx` (casos S2) |

## Pendências

| # | Severidade | Descrição | Card | Dono |
| :--- | :--- | :--- | :--- | :--- |
| S1 | `[SUGESTÃO]` | UI: `describePublishError` sobrescreve a mensagem por `stage` do servidor (não mostra "branch NÃO removida"/"o CMS removeu a branch" no `stage: 'pr'`); rodapé absoluto do `PublishErrorBanner` não cobre 500 pós-`createPullRequest` | `t_2362c07f` | `@dev` |

## LGPD

| # | Item | Resultado | Evidência / motivo do N/A |
| :--- | :--- | :--- | :--- |
| 1 | Base legal e finalidade | `N/A` | Sem tratamento novo de dado pessoal — o PR só ajusta mensagens/telemetria do erro de publish e a compensação de branch. |
| 2 | Minimização | `N/A` | Nenhum campo novo de dado pessoal coletado/armazenado. |
| 3 | PII em logs/URLs | `OK` | `locations` é só `path:` do GH013 (sem valor de segredo, sem token); `reason`/`detail` seguem cortados em 500 chars (URL fora do corte); `compensation_failed` loga `reason: failure.message` de `runGitRemote`, cuja auth vai por env (`GIT_CONFIG_*`) — sem token na URL/argv; `message` do 422 é constante; teste de integração asserta log/auditoria sem `unblock-secret`/`AbCdEfGhIjKl` (`publish-secret-scanning-blocked.test.ts:553-571`). |
| 4 | Dado de menor | `N/A` | `sem dado de menor no ecossistema`. |
| 5 | Retenção e descarte | `N/A` | Nenhum dado novo persistido; `audit_logs.metadata_json` ganha chaves opcionais (`locations`, `branchCompensated`) sob a política existente. |
| 6 | Direitos do titular | `N/A` | Sem novo titular/dado pessoal no escopo. |
| 7 | Fixtures e ambientes não-produção | `OK` | Token de bypass sintético (`AbCd…012345`), e-mail `.test` (`webmaster@estudemarxismo.test`), remoto bare em `mkdtempSync`; nenhum segredo real no diff. |

## STRIDE

`N/A — risco baixo` (mesma triagem do parecer do #180: não muda autenticação/autorização/papéis/sessão; não trata PII nem dado de menor; não muda contrato cross-repo; não mexe em dinheiro; sem migração). A única fronteira nova é o `locations` do GH013 e a compensação de branch — avaliados em §Resumo executivo/§Rodadas (sem vazamento; `deleteRemoteBranch` só aceita prefixo `editorial/` e usa o mesmo lock do motor).

## Observações (não são achados)

- **Rotas estruturais (`webmaster-{navigation,footer,faq,categories}`):** `createPullRequest` fica **fora** do `try` (só `commitAndPushBranch` é capturado); um `SecretScanningBlockedError` ali escapa ao boundary (`describeError` → `describeSecretScanningBlockedApiError` sem `branchCompensated` → `SECRET_SCANNING_BLOCKED_PR_HINT` com "NÃO foi removida"), o que é **verdade** (essas rotas não compensam) e agora os painéis exibem `bypassUrl`. Estrutura pré-existente, não alterada neste range; `stage: 'pr'` é caminho defensivo (o docs do GitHub só aplica push protection em `POST /git/blobs`/`PUT /contents`).
- **Runbook, parêntese sobre bypass list:** "a lista de bypass do GitHub é de papéis/equipes de usuários" vale para a configuração repo/org; os docs atuais também permitem GitHub Apps com permissão fine-grained **revisar/aprovar** pedidos de bypass e, no nível *enterprise* (mudança de 16/12/2025), apps como *actors*. Para o plano/configuração do ecossistema e para o caminho verificado (refazer o push com identidade própria) o texto do runbook está correto; se o dono quiser avaliar o mecanismo, é decisão de segurança (como o próprio runbook diz).
- **`reason` do log de compensação falha sem corte:** `compensation_failed.reason = failure.message` (não truncado) — na prática é a mensagem do `git push --delete` (curta, sem credencial); sem impacto.

## Referências

- PR `estudemarxismo/cms#186` · Issue `#183` · branch `fix/push-protection-422-followups-t_a84773f5` · card `t_a84773f5` (dev) · card `t_29231220` (este review) · card `t_2362c07f` (pendência S1).
- Parecer origem: `docs/reviews/push-protection-publish-422-review.md` (PR #182, card `t_28eb1195`, range `cc6af39..ce9379b`).
- `docs/reviews/README.md` · `docs/reviews/TEMPLATE.md` · `AGENTS.md` §3 GATE 2.
- Docs GitHub: *Working with push protection from the command line* (§Bypassing push protection: URL só abre para o mesmo usuário que fez o push; 3 h) · *Push protection from the REST API* · *Bypass requests for push protection* / *Enabling delegated bypass* (bypass list = papéis/equipes; apps revisam pedidos via fine-grained permission).
