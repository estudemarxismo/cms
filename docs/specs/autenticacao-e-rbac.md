---
feature: autenticacao-e-rbac
status: implementado
area: seguranca
risco_provisorio: alto
risco_efetivo: alto
triagem:
  auth: true
  pii_menor: true
  contrato_cross_repo: false
  dinheiro: false
  migracao_destrutiva: false
contrato: 1.3.0
adr: [adr-0013]
issue: "#3"
branch: docs/retro-specs-alto-lote1-t_ed1af117
data: 20/12/2026
---

# Spec — autenticacao-e-rbac (Autenticação Cloudflare Access JWT/JWKS e RBAC de 3 papéis)

> **Retro-spec.** Documenta comportamento **já em produção** (issues `#3`, `#4`, `#34`, `#35`), verificado no código de `estudemarxismo/cms@main`. Não descreve intenção futura: descreve o que a API faz hoje, com evidência `path:line`. Decisão estrutural registrada em `adr-0013`.

## 1. Objetivo e escopo

- **Problema / motivação:** o CMS é a única fronteira de **escrita** do acervo — quem entra pode criar, revisar e publicar conteúdo que chega ao portal público. A autenticação e o RBAC vigentes só existiam como código (`apps/api/src/auth/middleware.ts:85`, `apps/api/src/auth/cloudflare-access.ts:65`, `estudemarxismo/schemas` — `src/roles.ts:9`), sem spec: `@dev`/`@sec` não tinham contrato para implementar nem para auditar, e o GATE 1 da v2 não tinha objeto.
- **Objetivo:** fixar o contrato de identidade e autorização do CMS — (a) o JWT do Cloudflare Access é a única credencial aceita e é verificado localmente contra o JWKS do time com `issuer`/`audience`; (b) a identidade é casada com um colaborador **ativo** de `users`, e o **papel vem do banco**, nunca do token; (c) três papéis canônicos (`escritor` · `revisor` · `webmaster`) com permissões vindas de uma constante versionada do pacote compartilhado; (d) o modo de login local é impossível em produção (guard de boot); (e) a sessão inválida derruba o front para `/login` (`onAuthFailure`).
- **Dentro do escopo:**
  - Verificação do JWT do Access (assinatura via JWKS, `iss`, `aud`, claim de e-mail) — `apps/api/src/auth/cloudflare-access.ts`.
  - Middleware de autenticação + provisionamento e `requireRole` — `apps/api/src/auth/middleware.ts`.
  - Login dev (`POST /api/auth/dev-login`, cookie `cms_dev_email`) e `GET /api/auth/config`, `POST /api/auth/logout` — `apps/api/src/app.ts:158-255`.
  - Guard de boot que recusa subir produção com atalho de dev — `apps/api/src/config/boot-guard.ts:51-103`, aplicado em `apps/api/src/index.ts:55`.
  - Matriz de papéis/permissões — `estudemarxismo/schemas` `src/roles.ts:9,92`; tabela `users` (`apps/api/src/db/schema.ts:36-48`).
  - Gate de autorização por rota (`requireRole`) e proteção do último webmaster (`apps/api/src/routes/users.ts:25,107`).
  - Tratamento de sessão inválida no front (`onAuthFailure` → limpeza + `/login`) — `apps/web/src/lib/api.ts:131-160`, `apps/web/src/App.tsx:302-315`.
- **Fora de escopo:**
  - Configuração do Cloudflare Zero Trust (políticas de acesso, IdP, Bypass de `/api/health` e `/api/webhooks/github`, 2FA da org) — é infraestrutura, não código do CMS.
  - CRUD de usuários como feature (contrato de `POST/PATCH/DELETE /api/users`): aqui só se registra **quem** pode chamá-lo; a spec `estrutura-webmaster-workflow` cobre o fluxo editorial.
  - MFA/senha/recuperação de senha — **não existem** por decisão (ADR-0013): o Access é o IdP.
  - Rate limiting, WAF e LB — camada de borda, fora do processo Node.
  - Sessão de longa duração emitida pela API — não existe (ADR-0013).
- **Usuários / papéis afetados:** `escritor` (escreve rascunhos), `revisor` (revisa e publica), `webmaster` (administra estrutura do site, usuários e manutenção); público do site (não autenticado, não afetado); operador (envs de boot).

## 2. Contratos (entrada, saída, erros)

### 2.1 Entrada

| Origem | Contrato (tipo/schema) | Validação na fronteira | Autorização |
| :--- | :--- | :--- | :--- |
| Requisição ao painel/API | header `cf-access-jwt-assertion: <JWT>` injetado pelo edge do Cloudflare Access | `jwtVerify` (jose) com assinatura via JWKS remoto do time + `issuer` + `audience`; claim `email` obrigatório e não vazio; e-mail normalizado (`trim` + minúsculas) — `apps/api/src/auth/cloudflare-access.ts:76-94` | identidade **verificada**, depois casada com `users` |
| `GET /api/auth/config` | sem corpo | público **na aplicação** (`apps/api/src/app.ts:158`); expõe `mode` e, em dev, a lista de colaboradores ativos | nenhuma (público por design; protegido pelo Access na borda) |
| `POST /api/auth/logout` | sem corpo | responde `{ loggedOut: true, mode, logoutUrl }`; em dev grava o cookie sentinela `__logged_out__` (HttpOnly) — `apps/api/src/app.ts:187-205` | nenhuma |
| `POST /api/auth/dev-login` | `{ "email": string }` (parse manual; exige `@` após `trim`/minúsculas) — `apps/api/src/app.ts:218-225` | disponível **apenas** com `NODE_ENV=development` **e** `DEV_AUTH_EMAIL` preenchido (`apps/api/src/app.ts:155-156`); fora disso `404 NOT_FOUND`; usuário inexistente → `404`; inativo → `403` | nenhuma (login dev é o prólogo da sessão) |
| Rotas de dados (`/api/*`) | header/cookie acima | `createAuthMiddleware` montado por prefixo — `apps/api/src/app.ts:265-288` | papel conferido por rota (`requireRole`) |

### 2.2 Saída

| Saída | Contrato | Campos-chave | Observações |
| :--- | :--- | :--- | :--- |
| `GET /api/me` — `MeResponse` | `{ user: User, permissions: RolePermissions }` | `user.role`, `user.active`, `permissions.can*` | `permissions` = `ROLE_PERMISSIONS[user.role]` (`apps/api/src/app.ts:251-253`); nunca devolve token nem dado de outro usuário |
| `GET /api/auth/config` — `AuthConfigResponse` | `{ mode: 'cloudflare' \| 'development', logoutUrl: string, devUsers?: [...] }` | `mode`, `logoutUrl` | em produção **não** lista colaboradores (`apps/api/src/app.ts:159-164`) |
| Cookie `cms_dev_email` | `Set-Cookie: cms_dev_email=<email>; Path=/; HttpOnly; SameSite=Lax` | — | **só** no ramo `development` (`apps/api/src/app.ts:247-250`) |
| `GET /api/audit-logs` — `AuditLog[]` | `{ logs: AuditLog[] }` (`AuditLogSchema` do `@estudemarxismo/shared` 1.3.0) | `id`, `actorId`, `actorEmail`, `action`, `entityType`, `entityId`, `metadata`, `createdAt` | **exclusivamente `webmaster`** (R11); `revisor`/`escritor` ⇒ `403 FORBIDDEN_ROLE` (`apps/api/src/routes/audit.ts:44`) |
| `GET /api/drafts/:id/history` e `GET /api/pages/:id/history` — `DraftHistoryEvent[]` | `{ draft, events }` / `{ page, events }` | `actorId`, `actorName`, `actorEmail`, `kind`, `action`, `createdAt` | `actorEmail` só é preenchido para `webmaster`; nos demais papéis vem `""` e a linha do tempo fica intacta (R12 — `apps/api/src/auth/actor-visibility.ts`) |
| Contexto `c.set('user', ...)` | `User` do contrato compartilhado (`mapUserRow`) | `id`, `email`, `role`, `active` | consumido por handlers e `requireRole` (`apps/api/src/auth/middleware.ts:164,176-190`) |

### 2.3 Erros padronizados

Formato do corpo: `{ "error": "<CODE>", "message": "<pt-BR amigável>" }` (o `@sec` só recebe códigos; o texto nunca ecoa o token).

| HTTP | `error` | Quando ocorre | Mensagem (pt-BR) |
| :--- | :--- | :--- | :--- |
| 401 | `MISSING_ACCESS_TOKEN` | sem header JWT e sem login dev habilitado — `middleware.ts:128-136` | `Autenticação obrigatória via Cloudflare Access.` |
| 401 | `INVALID_ACCESS_TOKEN` | JWT inválido, expirado, `iss`/`aud` errados ou sem claim de e-mail — `middleware.ts:104-115` | `Token de autenticação Cloudflare Access inválido ou expirado.` |
| 401 | `LOGGED_OUT` | cookie de dev no estado sentinela `__logged_out__` — `middleware.ts:118-126` | `Você saiu da sessão local. Escolha um usuário para entrar novamente.` |
| 403 | `USER_NOT_PROVISIONED` | e-mail verificado sem linha em `users` (ou linha soft-deleted) — `middleware.ts:138-151` | `Usuário autenticado no Cloudflare Access, mas ainda não cadastrado no CMS.` |
| 403 | `USER_INACTIVE` | `users.is_active = 0` — `middleware.ts:153-162` | `Seu acesso ao CMS está temporariamente desativado.` |
| 403 | `FORBIDDEN_ROLE` | papel fora da lista autorizada da rota — `middleware.ts:176-190` | `Você não tem permissão para executar esta ação.` |
| 503 | `AUTH_MISCONFIGURED` | JWT presente mas servidor sem `CF_ACCESS_TEAM_DOMAIN`/`CF_ACCESS_AUD` (verificador ausente) — `middleware.ts:93-102` | `Validação do Cloudflare Access não configurada no servidor.` |

## 3. Regras de negócio e requisitos de performance

### 3.1 Regras de negócio

| # | Regra (testável) | Justificativa | Evidência / teste |
| :--- | :--- | :--- | :--- |
| R1 | Só o JWT `cf-access-jwt-assertion` autentica; **nenhum** header de identidade do edge (`Cf-Access-Authenticated-User-Email`) é aceito. | header é falsificável se a rota for alcançável fora do Access; só assinatura prova origem. | `apps/api/src/auth/middleware.ts:90` (única fonte de identidade lida) |
| R2 | O JWT é verificado com assinatura (JWKS do time), `issuer` e `audience`; falha ⇒ `401`, nunca fallback. | impede token de outro time/produto e token autoassinado. | `apps/api/src/auth/cloudflare-access.ts:76-82` |
| R3 | O papel vem de `users.role_code` (FK para `roles.code`), **nunca** do token. | mudar papel não exige novo token nem novo IdP; token não pode escalar privilégio. | `apps/api/src/db/schema.ts:40-42`; `middleware.ts:138-142,153` |
| R4 | Usuário ausente ou soft-deleted ⇒ `403 USER_NOT_PROVISIONED`; inativo ⇒ `403 USER_INACTIVE`. | provisionamento é ato administrativo, não automático. | `apps/api/src/auth/middleware.ts:138-162` |
| R5 | Os únicos papéis válidos são `escritor`, `revisor`, `webmaster`; permissões são a constante `ROLE_PERMISSIONS` do `@estudemarxismo/shared` (não há tabela de permissões). | fonte única, versionada; impede divergência silenciosa. | `estudemarxismo/schemas` — `src/roles.ts:9,92`; `apps/api/src/app.ts:251-253`; migration `0005` removeu `role_permissions` |
| R6 | Toda rota de dados exige autenticação; escrita exige o papel competente (`revisor`/`webmaster` para publicar; `webmaster` para estrutura, usuários e manutenção). | menor privilégio por rota. | `apps/api/src/app.ts:272-288`; `apps/api/src/routes/publish.ts:833,1104`; `apps/api/src/routes/users.ts:25`; `apps/api/src/routes/webmaster.ts:141` |
| R7 | Um webmaster não pode rebaixar/desativar a si mesmo. | evita travar o CMS sem administrador. | `apps/api/src/routes/users.ts:107-110` |
| R8 | O login dev só existe com `NODE_ENV=development` **e** `DEV_AUTH_EMAIL`; produção com `DEV_AUTH_EMAIL` ou `E2E_MOCK_GITHUB=1` **não sobe** (`exit(1)`). | impede backdoor de autenticação e stub de GitHub em produção. | `apps/api/src/app.ts:155-156`; `apps/api/src/config/boot-guard.ts:51-71,91-103`; `apps/api/src/index.ts:55` |
| R9 | No front, `401` ou `403` com `USER_INACTIVE`/`USER_NOT_PROVISIONED` limpam a sessão e redirecionam para `/login`; `403 FORBIDDEN_ROLE` **não** derruba a sessão. | sessão inválida ≠ falta de permissão pontual. | `apps/web/src/lib/api.ts:131-160,180`; `apps/web/src/App.tsx:302-315` |
| R10 | Sem sessão válida o painel não renderiza conteúdo interno (só a tela de login). | requisito do `#35` (nenhum conteúdo sem sessão). | `apps/web/src/App.tsx:778-782` |
| R11 | Toda ação administrativa grava `audit_logs`, que é append-only por trigger no banco. **A leitura da trilha (`GET /api/audit-logs`) é exclusiva do `webmaster`** — `revisor` e `escritor` recebem `403 FORBIDDEN_ROLE`. | responsabilização (R do STRIDE) **sem** expor PII de colegas a papel de conteúdo: a trilha não é insumo de revisão de texto (menor privilégio). | `apps/api/src/db/migrations/0006_immutable_audit_tables.ts:28-49`; `apps/api/src/routes/audit.ts:44`; teste `apps/api/tests/audit-pii-scope.test.ts` |
| R12 | As respostas de histórico (`/api/drafts/:id/history`, `/api/pages/:id/history`) devolvem o **e-mail do ator apenas ao `webmaster`**; para `revisor`/`escritor` o campo vem vazio (`""`) e `actorName`/`kind`/`action`/`createdAt` permanecem idênticos. | minimização (LGPD art. 6º, III): o e-mail é excedente para quem revisa o texto; o nome basta para atribuir a ação. | `apps/api/src/auth/actor-visibility.ts` (`resolveHistoryActor`); `apps/api/src/routes/drafts.ts` e `pages.ts` (rota `:id/history`); teste `apps/api/tests/audit-pii-scope.test.ts` |

### 3.2 Performance

| Métrica | Alvo | Como medir |
| :--- | :--- | :--- |
| Custo por requisição autenticada | N/A — sem alvo formal; baseline: **1 verificação JWT local** (chave do JWKS em cache do `jose`) + **1 `SELECT` por `users.email`** (índice único) — `apps/api/src/auth/middleware.ts:104-142`, `apps/api/src/db/schema.ts:38` | `apps/api/src/observability/timing.ts` (estágios já instrumentados) e `request.durationMs` no log JSON |
| Latência de JWKS | N/A — primeira requisição após cold start busca o JWKS remoto; depois é cache em memória. | observar log de erro 401 em massa após deploy/falha de rede |

> Sem requisito numérico na issue original; o baseline acima é o que o código garante. Medição formal fica como critério de aceite do PR de instrumentação (fora desta retro-spec).

## 4. Casos de borda

| # | Cenário | Comportamento esperado | Coberto por |
| :--- | :--- | :--- | :--- |
| B1 | Token expirado ou assinatura inválida | `401 INVALID_ACCESS_TOKEN`; nenhuma identidade é inferida | `apps/api/src/auth/middleware.ts:104-115` |
| B2 | Token válido **sem** claim `email` | verificação lança e vira `401` (fail closed) | `apps/api/src/auth/cloudflare-access.ts:87-89` |
| B3 | JWT presente e servidor sem `CF_ACCESS_AUD`/`CF_ACCESS_TEAM_DOMAIN` | `503 AUTH_MISCONFIGURED` (não cai para login dev, não trata como anônimo) | `apps/api/src/auth/middleware.ts:93-102` |
| B4 | JWT válido **e** cookie de dev presentes | JWT vence (o ramo dev só roda quando não há token) | `apps/api/src/auth/middleware.ts:93-127` |
| B5 | Colaborador removido (soft delete) continua com JWT válido | `403 USER_NOT_PROVISIONED` — o filtro é `deleted_at IS NULL` | `apps/api/src/auth/middleware.ts:141` |
| B6 | Colaborador desativado com JWT válido | `403 USER_INACTIVE`; o front limpa a sessão e vai a `/login` | `apps/api/src/auth/middleware.ts:153-162`; `apps/web/src/lib/api.ts:131-136` |
| B7 | E-mail do token com maiúsculas/espaços | normalizado antes do lookup (não cria usuário-fantasma) | `apps/api/src/auth/cloudflare-access.ts:92`; `middleware.ts:127` |
| B8 | `POST /api/auth/dev-login` em produção | `404 NOT_FOUND` (rota existe mas se declara ausente) | `apps/api/src/app.ts:207-216` |
| B9 | `dev-login` com e-mail sintaticamente inválido / inexistente / inativo | `400 INVALID_EMAIL` / `404 USER_NOT_FOUND` / `403 USER_INACTIVE` | `apps/api/src/app.ts:218-245` |
| B10 | Boot de produção com `DEV_AUTH_EMAIL` preenchido | processo **não sobe**: log `[FATAL]` + `exit(1)` | `apps/api/src/config/boot-guard.ts:54-61,101-102` |
| B11 | JWKS indisponível (rede/Cloudflare fora) | toda requisição autenticada vira `401` — indisponibilidade fechada, não aberta | `apps/api/src/auth/cloudflare-access.ts:76-82` (jose lança) |
| B12 | Usuário tenta desativar a si mesmo sendo o único webmaster | `400 CANNOT_DEMOTE_SELF` | `apps/api/src/routes/users.ts:107-110` |
| B13 | Requisição a rota pública (`/api/health`, `/api/webhooks/github`) | não passa pelo middleware de auth (prefixos protegidos listados em `app.ts:272-288` não cobrem essas rotas); exige **Bypass** no Access, senão o edge responde `302` ao GitHub | `apps/api/src/app.ts:112-121,272-288,368-375`; `docs/runbooks/github-app.md` §1.2 |

## 5. Modelagem de ameaças (STRIDE)

`risco_provisorio: alto` (triagem `auth: true`, `pii_menor: true`). Todas as mitigações abaixo estão **implementadas**; a evidência aponta o ponto exato do código.

| Categoria | Ameaça (como o ataque ou erro explora) | Mitigação obrigatória | Evidência (`path:line`) ou teste |
| :--- | :--- | :--- | :--- |
| **S** — Falsificação (Spoofing) | Chamar a API direto no container (bypass do edge) ou forjar identidade por header não assinado (`Cf-Access-Authenticated-User-Email`, cookie, `X-Forwarded-User`) para se passar por webmaster. | Autenticação **só** por JWT assinado, verificado localmente contra o JWKS do time com `iss`/`aud`; nenhum header de identidade é lido; sem verificador configurado a resposta é `503` (fail closed), não anônima. | `apps/api/src/auth/cloudflare-access.ts:76-82`; `apps/api/src/auth/middleware.ts:90,93-102` |
| **T** — Adulteração (Tampering) | Trocar o claim `email`/`role` no token, ou apresentar token de **outro** time Cloudflare Access / de outro produto, para ganhar papel mais alto. | Assinatura RS256 conferida com chave pública do JWKS do **nosso** time + `issuer` + `audience` (token de outro tenant não valida); o papel **não** vem do token: é lido de `users.role_code` a cada requisição. | `apps/api/src/auth/cloudflare-access.ts:81`; `apps/api/src/auth/middleware.ts:138-142`; `apps/api/src/db/schema.ts:40-42` |
| **R** — Repúdio (Repudiation) | Usuário nega que desativou um colaborador, mudou papel ou executou ação administrativa; ou tenta apagar o rastro da própria ação. | Toda ação administrativa grava `audit_logs` com ator (`actor_id`, `actor_email_snapshot`) e timestamp; a tabela é **append-only** por triggers `BEFORE UPDATE`/`BEFORE DELETE` com `RAISE(ABORT)`. | `apps/api/src/db/migrations/0006_immutable_audit_tables.ts:28-49`; `apps/api/src/db/client.ts:227` (`recordAuditLog`) |
| **I** — Vazamento de dados (Information disclosure) | PII de colaborador (e-mail, nome) vazar por log, mensagem de erro, `/api/auth/config` em produção ou corpo de `401`. | Log JSON com regra de PII: nunca corpo de requisição/resposta, e-mail só mascarado (`maskEmail`), `path` sem query string; `auth/config` em produção devolve apenas `mode`/`logoutUrl` (não lista usuários); mensagens de `401/403` não ecoam token nem e-mail. | `apps/api/src/observability/logger.ts:15-20,57-61`; `apps/api/src/app.ts:159-164`; `apps/api/src/auth/middleware.ts:95-135` |
| **D** — Negação de serviço (Denial of service) | JWT gigante/malformado, laço de verificação, tempestade de requisições não autenticadas forçando busca de JWKS a cada chamada (custo de CPU/rede) e caindo em `users`. | Verificação é local e o JWKS é cacheado pelo `jose`; falha de verificação retorna imediatamente `401` sem tocar o banco; o processo não expõe endpoint de identidade aberto (login dev é `404` fora de `development`). **Sem rate limiting na aplicação** — a contenção é o edge (Cloudflare). | `apps/api/src/auth/cloudflare-access.ts:76`; `apps/api/src/auth/middleware.ts:104-115`; `apps/api/src/app.ts:208-216` |
| **E** — Elevação de privilégio (Elevation of privilege) | `escritor` chamando rota de publicação/administração; usuário inativo continuando a operar; alguém tentando se autopromover via `PATCH /api/users`; papel manipulado no banco por um ator não autorizado. | `requireRole` no **servidor** por rota (não só na UI): publicar ⇒ `revisor`/`webmaster`; estrutura/manutenção/usuários ⇒ `webmaster`; `users` só é editável por `webmaster` e com bloqueio de autodemissão; usuário inativo/inativo-removido não passa do middleware. | `apps/api/src/auth/middleware.ts:176-190`; `apps/api/src/routes/publish.ts:833`; `apps/api/src/routes/users.ts:25,107`; `apps/api/src/routes/webmaster.ts:141` |

## 6. Fluxos e máquina de estados

```mermaid
sequenceDiagram
    autonumber
    actor U as Colaborador (browser)
    participant CF as Cloudflare Access (edge)
    participant API as API (Hono)
    participant DB as SQLite (users/roles)
    U->>CF: GET /painel (sem sessão Access)
    CF-->>U: tela de login do IdP
    U->>CF: autentica no IdP
    CF->>API: requisição + header cf-access-jwt-assertion
    API->>API: jwtVerify(JWKS, iss, aud) — falha ⇒ 401 INVALID_ACCESS_TOKEN
    API->>DB: SELECT users WHERE email = claim.email AND deleted_at IS NULL
    alt sem linha
        API-->>U: 403 USER_NOT_PROVISIONED
    else is_active = 0
        API-->>U: 403 USER_INACTIVE
    else ativo
        API->>API: c.set('user') + requireRole(papéis da rota)
        alt papel não autorizado
            API-->>U: 403 FORBIDDEN_ROLE (mantém sessão)
        else autorizado
            API-->>U: 200 (ex.: /api/me com user + permissions)
        end
    end
    Note over U,API: 401 ou 403 com USER_INACTIVE/USER_NOT_PROVISIONED disparam onAuthFailure,<br/>limpam a sessão local e redirecionam para /login
```

## 7. Especificação de integração

| Integração | Direção | Contrato / protocolo | Versão / pin | Permissões / segredo | Tratamento de falha |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Cloudflare Access (Zero Trust) | consumidor (o CMS consome o JWT) | JWT no header `cf-access-jwt-assertion`; JWKS em `<team>/cdn-cgi/access/certs`; claims `email`, `sub` | — | `CF_ACCESS_TEAM_DOMAIN`, `CF_ACCESS_AUD` (runtime, Coolify) | token inválido ⇒ `401`; servidor sem config ⇒ `503`; Access fora ⇒ `401` (fail closed) |
| `@estudemarxismo/shared` | consumidor | `USER_ROLES`, `UserRole`, `ROLE_PERMISSIONS`, tipo `User` | **1.3.0** (pin exato em `apps/api/package.json` e `apps/web/package.json`) | registry `npm.pkg.github.com` (`NODE_AUTH_TOKEN` no build) | guard `scripts/check-shared-pin.mjs` no CI |
| SQLite `users` / `roles` | produtor/consumidor | leitura por `email` único + `role_code` FK | schema em `apps/api/src/db/schema.ts:36-48` | arquivo do banco no volume `/data` | ausência/inatividade ⇒ `403` |

- **Envs novas:** nenhuma (as do contrato atual: `CF_ACCESS_TEAM_DOMAIN`, `CF_ACCESS_AUD`; `DEV_AUTH_EMAIL` só em desenvolvimento; `NODE_ENV`). Ver `.env.example:20-29`.
- **Migrações:** nenhuma nesta spec (a remoção de `role_permissions` foi a `0005`, já em produção).
- **Contrato cross-repo:** `@estudemarxismo/shared@1.3.0` — **consumido**, não alterado por esta feature. Publicação de nova versão exige ADR-0018 (tag anotada no SHA aprovado da `main`).

## 8. Critérios de aceite (testes obrigatórios)

- [ ] JWT sem assinatura válida, expirado ou com `aud` de outro produto ⇒ `401 INVALID_ACCESS_TOKEN` (suíte `apps/api/tests` de auth, com `keySource` injetado).
- [ ] JWT válido de e-mail não provisionado ⇒ `403 USER_NOT_PROVISIONED`; `is_active=0` ⇒ `403 USER_INACTIVE` (casos B5, B6).
- [ ] JWT presente e servidor sem verificador ⇒ `503 AUTH_MISCONFIGURED` (caso B3) — nunca anônimo.
- [ ] `requireRole`: `escritor` recebe `403 FORBIDDEN_ROLE` em `POST /api/drafts/:id/publish` e em `POST /api/users`; `revisor` passa no publish e falha em `/api/users` (caso E).
- [ ] `evaluateProductionBoot` recusa `NODE_ENV=production` com `DEV_AUTH_EMAIL` e com `E2E_MOCK_GITHUB=1` (caso B10).
- [ ] `dev-login` responde `404` quando `NODE_ENV=production` (caso B8).
- [ ] Front: `401` e `403 USER_INACTIVE`/`USER_NOT_PROVISIONED` disparam `onAuthFailure`; `403 FORBIDDEN_ROLE` **não** dispara (R9).
- [ ] Sem sessão válida, o painel renderiza apenas a tela de login — nenhum conteúdo interno (R10).
- [ ] Log de erro autenticado não contém e-mail em claro (usar `maskEmail`) e o `path` não carrega query string (I).
- [ ] `audit_logs` rejeita `UPDATE`/`DELETE` por trigger (R).
- [ ] `GET /api/audit-logs`: `200` para `webmaster` e `403 FORBIDDEN_ROLE` para `revisor`/`escritor`; histórico de rascunho/página mantém a linha do tempo e só devolve `actorEmail` ao `webmaster` (R11/R12).

## 9. Premissas, ambiguidades e decisões abertas

| # | Tipo | Descrição | Decisão adotada / quem decide |
| :--- | :--- | :--- | :--- |
| P1 | Premissa | A borda (Cloudflare) é a única entrada alcançável do processo: não há porta pública exposta sem Access. | `@infra` — premissa de deploy verificada no runbook; se o container ficar exposto, R1/S dependem só da verificação local (que existe). |
| P2 | Premissa | Provisionamento de colaborador é ato manual do `webmaster` (não há auto-criação no primeiro login). | comportamento atual (`middleware.ts:143-151`); mantido por decisão. |
| P3 | Premissa | `@estudemarxismo/shared` pinado em `1.3.0` é o contrato vigente; o repo `schemas` tem `main` à frente da tag publicada (ADR-0018). | `@arq` — a spec descreve o que está **pinado**; o bump para 1.4.0 é de outra frente. |
| D1 | Aberta | **Sem rate limiting na aplicação**: a contenção de força bruta/DoS depende do edge. Vale um limite por IP/rota no CMS? | PO — GATE 1 da próxima feature de hardening |
| D2 | Aberta | **2FA da org GitHub desligada** e org sem branch protection (plano `free`): a conta do dono é a fronteira real do repo. | `@infra` (plano v2, Onda 3/4 — achado C9) |
| D3 | Aberta | O cookie de dev não é `Secure` (correto em `http://localhost`, inválido se algum dia rodar em HTTPS com `NODE_ENV=development`). | `@arq` — aceito; o guard de boot cobre produção. |
| D4 | Decidida | **Quem lê a trilha de auditoria?** O código liberava `revisor` na trilha completa (com `actor_email_snapshot` e `metadata` de `user.*`) — PII de colegas para um papel de conteúdo; a alternativa era manter o acesso e filtrar o payload por papel. | **`webmaster`-only** (R11), por menor privilégio: nenhum consumidor na UI (`apps/web` não chama `/api/audit-logs`), o `revisor` revisa pelo rascunho/diff e um payload condicional por papel seria superfície nova sem demanda. Registro nesta spec (o ADR-0013 trata de autenticação/RBAC, não de auditoria) — `t_d4e07626`. |
| O1 | Observação | Em `cloudflare-access.ts:79-82` os dois ramos do ternário chamam `jwtVerify` de forma idêntica (a distinção `keySource` função × chave é resolvida pelo próprio `jose`). Não muda comportamento; simplificável na próxima passagem pelo arquivo. | `@dev` — cosmético |

## 10. Histórico

| Data | Status | Evento | Ref |
| :--- | :--- | :--- | :--- |
| 20/12/2026 | implementado | Retro-spec criada pelo `@arq` (Onda 2, lote 1) a partir do código em produção; `risco_efetivo: alto` inferido da triagem (`auth: true`, `pii_menor: true`) e do ADR-0013 | `t_ed1af117` |
| 20/12/2026 | implementado | **A3/L1 (reviews de auth e LGPD):** `GET /api/audit-logs` restrito a `webmaster`; histórico de rascunho/página deixa de devolver `actorEmail` a papéis de conteúdo (R11/R12, D4) | `t_d4e07626` |
