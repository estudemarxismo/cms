---
feature: autenticacao-e-rbac
issue: "#3"
range: 574ed7a63b403dbaf0cf14df207f534e14bfac41..f9308963b1146b8ed40802f2f74cf5cd08471d62
reviewed_at: 2026-12-20T03:30:00-03:00
verdict: APROVADO
rounds: 1
findings:
  bloqueante: 0
  alto: 0
  medio: 4
  sugestao: 3
checks:
  tests: PASS
  lint: PASS
  semgrep: N/A
  trivy: N/A
  gitleaks: N/A
fechados:
  - achado: A6
    commit: 5d37218
    teste: "N/A (docs-only) — prova documental: ADR-0013 §8.2/§8.5 + docs/runbooks/retencao-e-descarte-lgpd.md §5, com dry-run real registrado no §9 do runbook; markdownlint-cli2 0 issues"
---

# Review — autenticacao-e-rbac (Cloudflare Access JWT/JWKS + RBAC de 3 papéis)

- **Spec:** `docs/specs/autenticacao-e-rbac.md` (`risco_efetivo: alto`, ADR-0013) — *a retro-spec entra em `main` pelo PR #90 (`t_ed1af117`); por isso a referência é textual, não link, até o merge*
- **Issue:** `#3` (issues cobertas: `#3`, `#4`, `#34`, `#35`) · **Mecanismo em produção desde:** `574ed7a` (Fase 1)
- **Range congelado:** `574ed7a63b403dbaf0cf14df207f534e14bfac41..f9308963b1146b8ed40802f2f74cf5cd08471d62`
- **Revisor:** @sec · **Rodada:** `1` · **Data:** `20/12/2026`
- **Tipo:** **retro-review** (código já em produção na adoção da v2; o veredito vale para o range acima, que é o `main` no instante do review).

> **Veredito: `APROVADO`** — 0 `[BLOQUEANTE]`, 0 `[ALTO]`, 4 `[MÉDIO]` e 3 `[SUGESTÃO]` com card. Os invariantes que sustentam o modelo de confiança estão **implementados e provados**: identidade só por JWT assinado (`iss`/`aud`/JWKS), papel lido do banco (nunca do token), `403` para não provisionado/inativo, RBAC no servidor por rota, guard de boot, `onAuthFailure` e drafts escopados por autor (IDOR fechado) e `users` só `webmaster`. As ressalvas são de **hardening e cobertura de teste**, não de bypass.

## Checks determinísticos

Executados no worktree `t_a6e611fd`, branch `docs/reviews-onda2-auth-webmaster-t_a6e611fd`, cujo **código é byte-idêntico** ao `main@f930896` (`git diff f930896 HEAD -- apps packages scripts e2e` → vazio). `node_modules` reutilizado do `npm ci` do review anterior (mesmo commit; `package.json`/lock idênticos).

| Check | Comando · versão | Saída (exit · contagem) | SHA |
| :--- | :--- | :--- | :--- |
| Testes | `VITEST_MAX_WORKERS=4 npm test` · vitest `4.1.12` | `run 2: exit 0 · 79 arquivos / 595 testes passed`; `run 1: exit 1 · 594/595` com **1 flake** em `apps/web/tests/app.test.tsx:230` (`waitFor` do chunk lazy, 12/12 isolado) | `f930896` |
| Lint | `npm run lint` · eslint `9.39.5` | `exit 0 · 0 erros / 35 warnings` | `f930896` |
| Typecheck | `npm run typecheck` · tsc `5.9.3` | `exit 0 · api + web` | `f930896` |
| Markdown | `npm run lint:md` · markdownlint-cli2 `0.24.2` | `exit 0 · 51 arquivos · 0 issues` (antes deste review; 53/0 após os 2 novos `.md`) | `f930896` |
| Semgrep | — | `N/A — não instrumentado no repo (card t_f0e171f1)` | `f930896` |
| Trivy | — | `N/A — não instrumentado no repo (card t_f0e171f1)` | `f930896` |
| Gitleaks | `gitleaks git --redact --log-opts=f930896` · `v8.30.1` | `exit 1 · 129 commits · 2 achados = FALSE POSITIVE` de fixture (`apps/web/tests/trilha-editor.test.tsx:178,184`, rule `generic-api-key` casando path de schema) · **0 segredos** | `f930896` |

**Honestidade do check de testes:** a suíte completa rodou duas vezes com `VITEST_MAX_WORKERS=4`. A primeira teve **um** flake de tempo (`app.test.tsx:230`, `waitFor` de 1 s esperando o chunk lazy do editor sob carga de import) e a segunda passou 595/595. O caso isolado passa 12/12; **nenhum teste foi pulado ou afrouxado**. É a mesma classe do flake já registrado em `t_ee817419` (comentário adicionado com esta ocorrência).

## Rodadas

### Rodada 1 — 2026-12-20 — `APROVADO`

| # | Severidade | Local (`Arquivo:linha`) | Achado | Evidência |
| :--- | :--- | :--- | :--- | :--- |
| A1 | `[MÉDIO]` | `apps/api/src/index.ts:30`; `apps/api/src/app.ts:100,155-156,207-216`; `apps/api/src/auth/middleware.ts:86,116`; `apps/api/src/config/boot-guard.ts:51-71` | **Fail-open de `NODE_ENV`:** o guard e o middleware tratam `NODE_ENV` **ausente** como `development` (`?? 'development'`). Se o container subir sem `NODE_ENV` e com `DEV_AUTH_EMAIL` definido, o guard **aceita** e `POST /api/auth/dev-login` + o ramo dev do middleware autenticam **sem token**. O `Dockerfile:29` (`ENV NODE_ENV=production`) mitiga o caminho oficial; qualquer execução fora da imagem (ou `.env` sobrescrevendo `NODE_ENV`) reabre o atalho. O teste `boot-guard.test.ts:22-25` **documenta** a aceitação (`{devAuthEmail}` sem `nodeEnv` ⇒ `ok: true`). | Probe sobre `evaluateProductionBoot` e `createApp` reais: `{"guardSemNodeEnv":{"ok":true}}` e `{"devLoginSemNodeEnv":{"status":200,"email":"wm.a@estudemarxismo.test","role":"webmaster"}}` — `GET /api/me` sem header autenticou webmaster. |
| A2 | `[MÉDIO]` | `apps/api/src/routes/users.ts:84-137` (`:101-112` só bloqueia a **auto**demissão) | **Corrida de autodemissão mútua:** dois webmasters ativos podem desativar um ao outro em requisições concorrentes. Cada PATCH lê o ator antes e grava `is_active=0` sem transação nem contagem de webmasters restantes; o resultado é **zero webmasters ativos** e o CMS sem administrador (o guard `CANNOT_DEMOTE_SELF` não cobre o caso). A intenção da spec R7 ("evita travar o CMS sem administrador") não é garantida sob concorrência. | Probe real: `{"beforeRace":2,"raceResponses":[{"status":200},{"status":200}],"afterRace":[{"active":false},{"active":false}],"meAfterRace":{"status":403,"error":"USER_INACTIVE"}}`. |
| A3 | `[MÉDIO]` | `apps/api/src/routes/audit.ts:44` (+ mapeamento `:10-27`) | **`/api/audit-logs` é legível por `revisor`** (`requireRole('revisor','webmaster')`), não só por `webmaster` como o inventário da auditoria pressupunha. A resposta carrega `actor_email_snapshot` de **todas** as ações e `metadata` de mutações (inclusive o e-mail de um usuário criado). É PII de colegas exposta a um papel de conteúdo; a trilha não é necessária para revisar texto. O `users` está corretamente em `webmaster` (`users.ts:25`). | Probe: revisor autenticado → `GET /api/audit-logs` **200 com 14 logs** (`user.created · wm@…`, `webmaster.navigation.pr_opened · wm@…`), enquanto `GET /api/users` → **403**. |
| A4 | `[MÉDIO]` | `apps/api/tests/auth-and-rbac.test.ts:79-97`; `apps/api/src/auth/middleware.ts:93-102`; `apps/web/src/lib/api.ts:130-145` | **Cobertura não prova os critérios de aceite da spec §8:** (a) o caso B3 (`503 AUTH_MISCONFIGURED`, fail-closed) **não tem teste** em nenhum arquivo (`rg AUTH_MISCONFIGURED apps/api/tests apps/web/tests` → 0); (b) os testes de auth só afirmam **status** (`401/403`), nunca o `error` code — é o código que o front usa para decidir logout (`api.ts:130-145`); (c) `onAuthFailure`/`isSessionInvalidError` (R9) não têm teste no web (`rg onAuthFailure apps/web/tests` → 0). O probe prova que o 503 funciona **hoje**; a suíte não o protege. | Probe AUTH_MISCONFIGURED: `{"status":503,"error":"AUTH_MISCONFIGURED"}` (comportamento correto, sem teste que o garanta). `rg` nos dois diretórios de teste: 0 ocorrências de `AUTH_MISCONFIGURED`, `USER_INACTIVE`, `USER_NOT_PROVISIONED`, `onAuthFailure`. |
| A5 | `[SUGESTÃO]` | `apps/api/src/health.ts:198-213`; `apps/api/src/app.ts:113-122` | **`GET /api/health` é público** (Bypass no Access, por design) e devolve `checks.repo.path` com o caminho interno do clone (`/workspace/site`, neste probe `/srv/secret-site-clone`). É informação de infraestrutura sem credencial; útil para diagnóstico, mas não precisa ser anônima. | Probe: `{"status":200,"repo":{"configured":true,"path":"/srv/secret-site-clone","cloneExists":false}}`. |
| A6 | `[SUGESTÃO]` | `docs/arquitetura-cms.md:907`; `apps/api/src/db/migrations/0006_immutable_audit_tables.ts:28-49` | **LGPD — retenção não documentada para `users`/`audit_logs`:** a retenção dos **backups** está definida (14 diários + 4 semanais), mas não há prazo/descarte para contas de colaborador nem para a trilha (append-only por design de responsabilização). Não é exposição — é ausência de política registrada para o item 5 do checklist LGPD. | Evidência: busca por `retenção`, `retencao` e `descarte` em `docs/` só encontra backup/compose; nenhuma seção de retenção de `users`/`audit_logs`. Card `t_259fafaa` na §Pendências. |
| A7 | `[SUGESTÃO]` | `apps/api/data/cms-dev.db` (gitignored); `docs/arquitetura-cms.md:522` | **LGPD — fixture do ambiente dev com e-mail real:** o banco dev local contém `opedropontes@proton.me` (escritor) e `webmaster@estudemarxismo.com.br`. A política do repo exige TLD `.test` em fixtures; a decisão D11 manda resetar para fixture. Os testes automatizados **estão** corretos (`.test`); o desvio é só o banco de desenvolvimento. | Consulta read-only ao SQLite dev: `[{"email":"webmaster@estudemarxismo.com.br","role_code":"webmaster"},{"email":"opedropontes@proton.me","role_code":"escritor"}]`. Card `t_c75451c5` na §Pendências. |

**Antes → correção proposta** (retro-review sem fix nesta rodada):

| # | Antes | Correção proposta (card) |
| :--- | :--- | :--- |
| A1 | `nodeEnv ?? 'development'` no guard, no app e no middleware | Default **fail-closed**: tratar como produção qualquer valor ≠ `development`, e o guard recusar `DEV_AUTH_EMAIL` sempre que `nodeEnv !== 'development'` (card `t_32898625`) |
| A2 | PATCH sem transação/contagem | `withTransaction` + serializar a checagem "restam ≥1 webmaster ativo" (ou proibir desativar webmaster quando o total ativo = 1) (card `t_32898625`) |
| A3 | `requireRole('revisor','webmaster')` na trilha completa | Restringir a `webmaster` **ou** filtrar para `revisor` (sem `actor_email_snapshot`/`metadata` de `user.*`), com decisão registrada (card `t_d4e07626`) |
| A4 | Testes só de status; B3 e front R9 ausentes | Casos: `503 AUTH_MISCONFIGURED`, assert dos codes `USER_INACTIVE`/`USER_NOT_PROVISIONED`/`FORBIDDEN_ROLE`, e teste do `isSessionInvalidError` (401/403 inativo desloga; `FORBIDDEN_ROLE` não) (card `t_d3da9789`) |
| A5 | `path` do clone no health público | `path` só com autenticação/`LOG_LEVEL=debug`, ou remover do payload público (card `t_6f88eba1`) |
| A6 | Retenção de `users`/`audit_logs` não escrita | Registrar finalidade/prazo/descarte no ADR-0013 + runbook (card `t_259fafaa`) |
| A7 | Dev DB com e-mail real | Resetar `apps/api/data/cms-dev.db` para fixtures `.test` e documentar o reset no runbook (card `t_c75451c5`) |

## Fechados

**Um achado fechado** (`A6`), por **política escrita** — não havia código a corrigir, então não há teste a exibir: a prova é documental. O contador `findings.sugestao: 3` do frontmatter permanece como **histórico da rodada 1** (retro-review); a situação atual do achado é a desta seção.

| Achado | Commit | Teste |
| :--- | :--- | :--- |
| `A6` (`[SUGESTÃO]`) — retenção/descarte de `users`/`audit_logs` não documentados | `5d37218` (PR #187 — re-aterrissa na `main` o ADR-0013 §8 + runbook de retenção, com a tabela de finalidade/base legal da §8.2; o squash original do PR #125 era `edb5309`, nunca mergeado) | **N/A como teste** (docs-only). Prova: `docs/adr/adr-0013-autenticacao-jwks-rbac.md` §8.2 fixa finalidade/base legal/prazo (3 anos) e §8.5 o procedimento; `docs/runbooks/retencao-e-descarte-lgpd.md` §5 traz o SQL literal, e o **§9 registra um dry-run real** em cópia do banco (1 conta anonimizada, conta recente intacta, 0 e-mail real antes do cutoff, 2 triggers repostas, `UPDATE`/`DELETE` ainda abortando, nenhuma linha de `audit_logs` apagada). Verificação: `markdownlint-cli2@0.24.2` → 0 issues |

## Pendências

| # | Severidade | Descrição | Card | Dono |
| :--- | :--- | :--- | :--- | :--- |
| P1 | `[MÉDIO]` | Fail-open de `NODE_ENV`: ausente ⇒ `development` ⇒ dev-login aberto com `DEV_AUTH_EMAIL` | `t_32898625` (auth hardening) | @dev |
| P2 | `[MÉDIO]` | Corrida de autodemissão mútua de webmasters deixa 0 administradores ativos | `t_32898625` (auth hardening) | @dev |
| P3 | `[MÉDIO]` | `audit-logs` com PII (e-mail de ator) legível por `revisor` | `t_d4e07626` (auth hardening) | @dev |
| P4 | `[MÉDIO]` | Cobertura não prova `503 AUTH_MISCONFIGURED`, codes de erro nem `onAuthFailure` (R9) | `t_d3da9789` (QA auth) | @dev |
| P5 | `[SUGESTÃO]` | `/api/health` público expõe `checks.repo.path` | `t_6f88eba1` (auth hardening) | @dev |
| P7 | `[SUGESTÃO]` | LGPD: `apps/api/data/cms-dev.db` com e-mail real (fixture `.test` exigida) | `t_c75451c5` (fixtures dev) | @dev |

**P6 fechada** (A6 → política de retenção): decisão no ADR-0013 §8, procedimento no runbook `retencao-e-descarte-lgpd.md`, commit `5d37218` — ver §Fechados.

## LGPD

| # | Item | Resultado | Evidência / motivo do N/A |
| :--- | :--- | :--- | :--- |
| 1 | Base legal e finalidade | `OK` | Finalidade fixada na spec §1/ADR-0013: identidade do colaborador para autoria e RBAC do CMS; provisionamento é ato administrativo (spec P2). Dado tratado: e-mail, nome, papel, `active`. **Base legal formal agora escrita** (ADR-0013 §8.2: art. 7º, V/VI/IX, com a ressalva de que é premissa de engenharia a ratificar pelo PO). |
| 2 | Minimização | `OK` | `users` guarda só `email`, `name`, `role_code`, `is_active` (`db/schema.ts:36-48`); não há senha/MFA/telefone (ADR-0013: o Access é o IdP). `User` exposto não inclui token. O e-mail da trilha ganhou prazo e minimização (ADR-0013 §8.2 D5-b). |
| 3 | PII em logs/URLs | `OK` | Logger mascara e-mail (`observability/logger.ts:15-20`), loga `pathname` sem query (`:57-61`) e o boundary só adiciona `actorEmail: maskEmail(...)` (`errors.ts:220`); mensagens de `401/403` não ecoam token/e-mail (`middleware.ts:95-135`). `auth/config` em produção não lista usuários (`app.ts:159-164`). Ressalva A3 (trilha interna) e A5 (path de infra, não PII). |
| 4 | Dado de menor | `N/A` | Sem dado de menor no ecossistema: colaboradores adultos; nenhuma coleção editorial coleta dado de criança/adolescente. |
| 5 | Retenção e descarte | `OK` | Backups: 14 diários + 4 semanais (`scripts/backup-sqlite.mjs:38-39`). `users`/`audit_logs`: **3 anos** com anonimização/pseudonimização documentada (ADR-0013 §8.2; `docs/runbooks/retencao-e-descarte-lgpd.md` §2 e §5), auditoria da própria eliminação (`retention.*`) e janela de propagação em backup explicitada (§8 do runbook). A6/P6 fechados. |
| 6 | Direitos do titular | `OK` | Eliminação de acesso = `PATCH active:false`; a **eliminação de dado** passou a ter processo: anonimização in loco, antecipável a pedido do titular (runbook §3, gatilho 2), com `deleted_at`/`deleted_by` preenchidos e registro em `audit_logs`. Continua **não havendo** hard delete — por escolha (preserva a atribuição de conteúdo publicado), e agora está escrito. |
| 7 | Fixtures e ambientes não-produção | `PARCIAL` | Testes usam TLD `.test` e DB próprio (`docs/arquitetura-cms.md:522`; `e2e/paths.ts:13`) — OK. Desvio: banco **dev** local com e-mail real (A7/P7). |

## STRIDE

`risco_efetivo: alto` (triagem `auth: true`, `pii_menor: true`) → STRIDE completo obrigatório.

| Categoria | Ameaça | Mitigação verificada | Evidência (`path:line`) / teste | Situação |
| :--- | :--- | :--- | :--- | :--- |
| **S** — Falsificação (Spoofing) | Chamar a API direto no container (bypass do edge) ou forjar identidade por header não assinado (`Cf-Access-Authenticated-User-Email`, cookie, `X-Forwarded-User`). | Só o JWT `cf-access-jwt-assertion` é lido; verificação local contra JWKS do time + `issuer` + `audience`; sem verificador configurado ⇒ `503` (fail closed); nenhum header de identidade do edge é consultado. | `auth/cloudflare-access.ts:76-82`; `auth/middleware.ts:90,93-102`; `rg "Cf-Access-Authenticated-User-Email\|x-forwarded-user"` → 0 no código; testes `auth-and-rbac.test.ts:79-97` (exp/aud/iss errados ⇒ 401) | `OK`. |
| **T** — Adulteração (Tampering) | Trocar `email`/`role` no token ou apresentar token de outro time/produto para ganhar papel mais alto. | Assinatura RS256 conferida com o JWKS do **nosso** time + `iss` + `aud`; o papel **não** vem do token — é lido de `users.role_code` a cada request (FK para `roles`). | `auth/cloudflare-access.ts:81`; `auth/middleware.ts:138-142`; `db/schema.ts:40-42`; teste `auth-and-rbac.test.ts:61-77` (webmaster autentica e `/api/me` devolve `role` do banco) | `OK`. |
| **R** — Repúdio (Repudiation) | Negar que desativou/mudou papel/executou ação administrativa, ou apagar o rastro. | Toda ação administrativa grava `audit_logs` com ator (`actor_id`, `actor_email_snapshot`) na mesma transação; `UPDATE`/`DELETE` na trilha abortam por trigger. | `db/migrations/0006_immutable_audit_tables.ts:28-49`; `db/client.ts` (`recordAuditLog`); `users.ts:71-78,126-133`; teste `immutability-triggers.test.ts` | `OK`. |
| **I** — Vazamento (Information disclosure) | PII de colaborador vazar por log, erro, `/api/auth/config` em produção, trilha ou path de infra. | Log/erro mascaram e-mail; `auth/config` em produção só devolve `mode`/`logoutUrl`; mensagens não ecoam token. Ressalvas: trilha completa para `revisor` (A3) e `checks.repo.path` no health público (A5). | `observability/logger.ts:15-20,57-61`; `app.ts:159-164`; `middleware.ts:95-135` | **Achado A3 / A5**. |
| **D** — Negação de serviço (Denial of service) | JWT gigante/malformado em massa; tempestade de requisições forçando JWKS; laço de verificação. | Verificação é local e o JWKS é cacheado pelo `jose`; falha ⇒ `401` imediato sem tocar o banco; sem endpoint de identidade aberto fora de dev (dev-login `404`). Sem rate limiting na aplicação — contenção no edge (spec D1, aceito). | `auth/cloudflare-access.ts:76`; `auth/middleware.ts:104-115`; `app.ts:207-216` | `OK` (risco residual aceito na spec D1). |
| **E** — Elevação de privilégio (Elevation of privilege) | `escritor` chamando rota de publicação/administração; inativo continuando a operar; autopromoção via `PATCH /api/users`; IDOR em rascunhos de outro autor. | `requireRole` no **servidor** por rota (`publish` ⇒ revisor/webmaster; estrutura/usuários/manutenção ⇒ webmaster); `users` só `webmaster` e sem autodemissão; middleware recusa inativo/não provisionado; **escritor só vê/edita os próprios rascunhos** (`authorId !== user.id` ⇒ 403 em `GET/PATCH/history/comments/diff`) e não cria/edita target estrutural. Ressalva operacional: A2 (corrida de demissão mútua). | `auth/middleware.ts:138-162,176-190`; `routes/users.ts:25,101-112`; `routes/drafts.ts:229,631,653,698,753,1478,1672`; `routes/publish.ts:833,1104`; testes `webmaster-structure.test.ts:136` | `OK` (IDOR fechado), ressalva A2. |

## Observações de contrato (spec × código)

1. **Spec R7 × A2:** a spec promete "um webmaster não pode rebaixar/desativar a si mesmo" e justifica "evita travar o CMS sem administrador". O código cumpre a letra (autodemissão), mas a **corrida** entre dois webmasters produz o estado que a regra quer impedir — a mitigação precisa ser sobre o **estado final** (≥1 ativo), não só sobre o ator.
2. **Spec R11 × A3:** a trilha é append-only e completa por design de responsabilização; a spec não define **quem lê**. O código escolheu `revisor`, o inventário da auditoria dizia `webmaster`. A decisão precisa de ADR/linha na spec (não é bug de implementação, é contrato omisso).
3. **Spec B3 sem teste:** o critério de aceite "JWT presente e servidor sem verificador ⇒ `503 AUTH_MISCONFIGURED` — nunca anônimo" é o **único** critério de aceite de auth sem teste; o probe confirma o comportamento, mas ele não está travado.
4. **`cloudflare-access.ts:79-82`** tem os dois ramos do ternário idênticos (spec O1 já registra; cosmético — não repetir como achado).
5. **Dockerfile:29 (`ENV NODE_ENV=production`) é a única coisa que fecha A1 no caminho oficial** — a dependência de uma linha de imagem para uma decisão de segurança de autenticação está documentada aqui e no card de A1.

## Escopo verificado (o que foi lido linha a linha)

`apps/api/src/auth/cloudflare-access.ts` (96 l., integral) · `apps/api/src/auth/middleware.ts` (191 l., integral) · `apps/api/src/config/boot-guard.ts` (103 l., integral) · `apps/api/src/index.ts:1-120` · `apps/api/src/app.ts` (384 l., integral — montagem de middlewares, rotas públicas e dev-login) · `apps/api/src/routes/users.ts` (140 l., integral) · `apps/api/src/routes/audit.ts` (70 l., integral) · `apps/api/src/routes/media.ts` (468 l., integral — autorização de upload/delete/restore) · `apps/api/src/routes/drafts.ts` (1685 l. — lista, `GET/PATCH/status/delete/comments/diff`, escopo por autor e `canEditRevision`) · `apps/api/src/services/editorial-workflow.ts:1-140` · `apps/api/src/health.ts:180-240` · `apps/api/src/observability/logger.ts:1-80`, `errors.ts` (297 l.) · `apps/web/src/lib/api.ts:100-200` · `apps/web/src/App.tsx:270-330,778-782` · `apps/api/tests/auth-and-rbac.test.ts` (256 l., integral), `boot-guard.test.ts` (integral), `drafts-and-audit.test.ts:1-80`, `webmaster-structure.test.ts:123-158` · `estudemarxismo/schemas@main` `src/roles.ts` (permissões + `getAvailableDraftActions`) e `src/api-contracts.ts:33-61` · `Dockerfile:29`, `docker-compose.yml`, `.env.example:1-29` · docs `adr-0012/0013`, `arquitetura-cms.md` (§auth, §fixtures), `RECONSTRUCAO.md:109-133,180,391`.
