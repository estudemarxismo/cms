# Guia de Reconstrução do CMS — do zero ao deploy

> **Objetivo deste documento:** permitir que um(a) desenvolvedor(a) que **nunca viu o projeto** replique o CMS `estudemarxismo/cms` do zero: instalar, rodar localmente, entender o fluxo editorial (Git/PR), configurar autenticação e colocar em produção.
>
> **Fonte de verdade:** o código real deste repositório. Todas as referências usam `arquivo:linha` e foram conferidas contra o working tree. Nada aqui é aspiracional — o que ainda não existe está marcado como *não implementado*.

---

## 1. Visão do sistema

O **Estude Marxismo CMS** é o painel editorial e administrativo do portal [`estudemarxismo/site`](https://github.com/estudemarxismo/site). Ele **não serve o site público**: serve o painel interno (autores/revisores/webmaster) e publica conteúdo no repositório do site **via Pull Request**. O site continua 100% estático na Cloudflare; o CMS é a única peça que escreve no Git.

Duas partes, um único container em produção:

- **`apps/web`** — front-end React 19 + Vite + Tailwind 4 (identidade *Atlas Dialético*). Em dev roda em `:5173`; em produção é servido como estático **pela própria API** (`apps/api/src/app.ts:274`).
- **`apps/api`** — back-end Node 24 + Hono + SQLite (`node:sqlite` + `drizzle-orm/sqlite-proxy`) + motor Git/Zod (`apps/api/src/index.ts:88`).

### Diagrama as-built

```mermaid
flowchart LR
    U["Escritor / Revisor / Webmaster"] -->|HTTPS| CFA["Cloudflare Access (Zero Trust)"]
    CFA -->|"Cf-Access-Jwt-Assertion"| TUN["cloudflared (Cloudflare Tunnel)"]
    TUN --> API["Container CMS: Hono API :3000 + React estático"]

    API -->|rascunhos, usuários, auditoria| DB[("SQLite (node:sqlite + Drizzle)<br/>volume cms_data")]
    API -->|"clone local + worktree + commit"| CLONE["Clone de estudemarxismo/site<br/>volume site_repo"]
    API -->|"GitHub App: branch + PR"| GH["GitHub: estudemarxismo/site"]
    GH -->|"webhook pull_request merged"| API
    GH -->|"CI verde -> wrangler deploy"| WRK["Cloudflare Workers<br/>estudemarxismo.com.br"]
```

Referências: `apps/api/src/app.ts:68` (middleware), `apps/api/src/index.ts:88` (`SiteRepoService`), `apps/api/src/git/github-app.ts:92` (PR), `apps/api/src/routes/webhooks.ts:75` (webhook), `docker-compose.yml:9` (serviços) e `:74` (volumes).

### Como CMS e site se conectam

1. O CMS guarda **rascunhos** no SQLite — nada toca o Git enquanto o conteúdo não é publicado (`apps/api/src/routes/drafts.ts:138`).
2. Ao publicar, o CMS serializa o conteúdo (`.mdx`/`.json`), valida contra os schemas Zod do pacote compartilhado e cria um **`git worktree` isolado** a partir do clone local do site (`apps/api/src/git/site-repo.ts:303`).
3. Roda `npx astro check` no worktree (ligado por padrão) e faz commit + push de uma branch `editorial/<tipo>-<slug>` (`apps/api/src/git/site-repo.ts:303`, `apps/api/src/routes/publish.ts:124`).
4. Abre/atualiza um **Pull Request** no `estudemarxismo/site` via **GitHub App** (`apps/api/src/routes/publish.ts:199`).
5. O **merge** do PR dispara o webhook `pull_request.closed` → o CMS transita `pr_open → published` e poda a branch (`apps/api/src/routes/webhooks.ts:113`).
6. O merge no `site` dispara o deploy estático (GitHub Actions → `wrangler` → Cloudflare Workers) — esse pipeline vive no repositório do site, não aqui.

---

## 2. Pré-requisitos

| Requisito | Versão / observação | Onde é exigido |
| :--- | :--- | :--- |
| **Node.js** | `^24.11.0` ou `^26.0.0` (LTS; nada de alpha/beta/RC) | `package.json` (`engines`), `.node-version` = `24` |
| **npm** | Vem com o Node; o projeto usa **workspaces** | `package.json` (`workspaces: ["apps/*"]`) |
| **Docker + Docker Compose** | Só para o deploy e para reproduzir a imagem | `Dockerfile`, `docker-compose.yml` |
| **git** | Necessário no host (dev) e **dentro** da imagem em produção | `Dockerfile` (`apk add --no-cache git`) |
| **`gh` (GitHub CLI)** | Opcional, para obter o token do registry privado e operar o Project | ver §3 |
| **Conta GitHub** | Acesso à organização `estudemarxismo` (repo `cms` + pacote `shared`) | §3, §5 |
| **Conta Cloudflare** | Zero Trust (Access) + Tunnel | §6, §7 |
| **GitHub App** | Criado na org `estudemarxismo`, com acesso a `estudemarxismo/site` | §5 |

> **Política de versões:** o projeto só aceita **estáveis/LTS**, com **pin exato** (`save-exact=true` em `.npmrc`) e actions de CI **pinadas por SHA** (`AGENTS.md` §3, `.github/workflows/ci.yml:28`).

---

## 3. Setup local

### 3.1 Clonar

```bash
git clone https://github.com/estudemarxismo/cms.git
cd cms
```

> O repositório é **privado**. Use `gh auth login` antes, se necessário.

### 3.2 O registry privado e o `NODE_AUTH_TOKEN`

O pacote `@estudemarxismo/shared` **não vive mais neste repositório** — ele é publicado no **GitHub Packages** (npm privado da org), a partir do repositório [`estudemarxismo/schemas`](https://github.com/estudemarxismo/schemas). Os dois workspaces o consomem com **pin exato** `1.0.1` (`apps/api/package.json:12`, `apps/web/package.json:12`).

Para instalar, é preciso um token com escopo `read:packages`. O `.npmrc` já aponta para o registry e lê o token da variável de ambiente (`.npmrc`):

```ini
@estudemarxismo:registry=https://npm.pkg.github.com
//npm.pkg.github.com/:_authToken=${NODE_AUTH_TOKEN}
```

Obtenha o token e exporte **antes** do `npm install`:

```bash
# bash / git-bash
export NODE_AUTH_TOKEN=$(gh auth token)
```

```powershell
# PowerShell (terminal do dono)
$env:NODE_AUTH_TOKEN = (gh auth token)
```

> Se `gh auth token` não tiver o escopo `read:packages`, crie um **PAT clássico** com esse escopo e use-o no lugar.

### 3.3 Variáveis de ambiente — tabela completa

Todas as variáveis lidas pelo runtime da API estão em `apps/api/src`; as de build/CI e de deploy estão marcadas. Comece copiando o exemplo:

```bash
cp .env.example .env
```

| Variável | Para que serve | Obrigatória? | Exemplo |
| :--- | :--- | :--- | :--- |
| `NODE_ENV` | Ambiente (`production` liga guardas de boot e serve o estático). Default `development`. | prod: sim | `production` |
| `PORT` | Porta HTTP da API. Default `3000`. | não | `3000` |
| `DATABASE_PATH` | Caminho do SQLite. Em dev, default `apps/api/data/cms-dev.db`; em prod, `/data/cms.db`. | não | `/data/cms.db` |
| `MEDIA_STORAGE_DIR` | Diretório de uploads de mídia. Default: `<dir do DB>/uploads`. | não | `/data/uploads` |
| `SITE_REPO_PATH` | Clone local de `estudemarxismo/site` usado pelo motor Git. Default `/workspace/site`. | publish: sim | `/workspace/site` |
| `SITE_REPO_REMOTE` | URL do remoto do site. Default `https://github.com/estudemarxismo/site.git`. | não | `https://github.com/estudemarxismo/site.git` |
| `CF_ACCESS_TEAM_DOMAIN` | Domínio do time no Cloudflare Zero Trust; usado como `issuer` do JWT. | auth: sim | `estudemarxismo.cloudflareaccess.com` |
| `CF_ACCESS_AUD` | Audience (AUD tag) da aplicação Access; validado no JWT. | auth: sim | `a1b2c3…` (hash hex) |
| `INITIAL_WEBMASTER_EMAIL` | Semeia **um** webmaster no 1º boot (se não existir). Em dev use sempre uma fixture `.test`. | 1º boot: sim | `webmaster@estudemarxismo.test` |
| `DEV_AUTH_EMAIL` | **Só em dev.** Habilita login local sem Cloudflare. **Recusado em produção** pelo boot-guard. Precisa existir em `users`. | dev: opcional | `webmaster@estudemarxismo.test` |
| `GITHUB_APP_ID` | ID do GitHub App (JWT de app). | publish: sim | `123456` |
| `GITHUB_APP_INSTALLATION_ID` | ID da instalação do App na org. | publish: sim | `98765432` |
| `GITHUB_APP_PRIVATE_KEY_BASE64` | Chave privada do App em **base64** (PEM). | publish: sim | `LS0tLS1CRUdJTi…` |
| `GITHUB_WEBHOOK_SECRET` | Segredo HMAC-SHA256 do webhook. Sem ele, `POST /api/webhooks/github` responde **503**. | webhook: sim | `(string aleatória longa)` |
| `RUN_ASTRO_CHECK` | `false` desliga o `astro check` antes do PR. Default: ligado. | não | `false` (só sem toolchain do site) |
| `ASTRO_CHECK_TIMEOUT_MS` | Timeout do `astro check`. Default `120000`. | não | `120000` |
| `GIT_TIMEOUT_MS` | Timeout de **um comando Git** do publish (`clone`/`fetch`/`ls-remote`/`push`). Estouro → `502 PUBLISH_GIT_PUSH_FAILED` (`subcode: TIMEOUT`). Default `120000`. | não | `120000` |
| `SITE_DEPS_INSTALL_TIMEOUT_MS` | Timeout do `npm ci` no clone. Default `600000`. | não | `600000` |
| `LOG_LEVEL` | Nível do log estruturado (`debug`\|`info`\|`warn`\|`error`). Default `info`. | não | `info` |
| `E2E_MOCK_GITHUB` | `1` troca o GitHub App por um **stub** (só E2E/dev). **Recusado em produção.** | só E2E | `1` |
| `NODE_AUTH_TOKEN` | Token do registry npm privado (lido pelo `.npmrc`). **Não vai para a imagem.** | build: sim | `(gh auth token)` |
| `CLOUDFLARE_TUNNEL_TOKEN` | Token do túnel; consumido pelo serviço `cloudflared`. | deploy: sim | `(token do Zero Trust)` |
| `SHARED_PIN_GUARD_TOKEN` | Token para o guard de pin do `shared` no CI (`scripts/check-shared-pin.mjs`). | CI: sim | `${{ secrets.SHARED_PIN_GUARD_TOKEN }}` |

Leituras no código: `apps/api/src/index.ts:27`–`60`, `:104`–`105`; `apps/api/src/app.ts:61`; `apps/api/src/auth/middleware.ts:49`; `apps/api/src/git/site-repo.ts:32`; `apps/api/src/routes/webhooks.ts:73`.

> **Guardas de boot (`apps/api/src/config/boot-guard.ts:29`):** com `NODE_ENV=production`, a API **encerra com `exit(1)`** se `DEV_AUTH_EMAIL` estiver preenchido (`:32`) **ou** se `E2E_MOCK_GITHUB=1` (`:40`). Nunca suba produção com o atalho de login dev nem com o stub do GitHub.

### 3.4 Instalar dependências

```bash
npm install
```

### 3.5 Migrações do banco

**Não há comando de migração manual.** O banco é criado e migrado **automaticamente no boot da API**: `createDatabase` aplica `PRAGMA journal_mode = WAL` e roda o runner de migrações (`apps/api/src/db/client.ts:30`–`36`). O runner é versionado e **idempotente** (checksum por conteúdo; migração aplicada não é reexecutada) — `apps/api/src/db/migrations/runner.ts:73`.

Estado atual: **6 migrações** (`0001`–`0006`), listadas em `apps/api/src/db/migrations/runner.ts:14`. Bancos legados (schema antigo `drafts`/`users` sem `role_code`) são detectados e migrados para um staging automaticamente (`apps/api/src/db/migrations/runner.ts:36`).

> Para **começar do zero**, apague o arquivo SQLite e suba a API de novo:
>
> ```bash
> rm -f apps/api/data/cms-dev.db*
> ```

#### 3.5.1 Reset do banco de dev para fixture `.test` (LGPD — achado A7)

O banco de desenvolvimento é **dado de teste**: a política de higiene de fixtures
(`docs/arquitetura-cms.md` § Política de cobertura e fixtures) proíbe e-mail de domínio
real ali, igual aos testes. O reset não apaga o banco (perderia rascunhos e mídia
locais): reescreve só a identidade.

```bash
node scripts/sanitize-dev-db.mjs --dry-run   # mostra o mapa real -> fixture, não escreve
node scripts/sanitize-dev-db.mjs             # aplica no apps/api/data/cms-dev.db
```

O que ele faz, em uma transação:

1. Descobre todo e-mail fora da política em **qualquer** coluna TEXT (`users.email`,
   `audit_logs.actor_email_snapshot`, JSON de auditoria etc.).
2. Mapeia cada usuário para a fixture **derivada do papel** — `<role_code>@estudemarxismo.test`
   (`webmaster@…`, `escritor@…`, `revisor@…`; sufixo numérico em colisão) — e o nome de
   exibição para `<Papel> de Teste`. O e-mail real nunca é reproduzido no código.
3. **Fail-closed:** e-mail real que não pertence a nenhum usuário não tem papel para gerar
   fixture → aborta sem escrever nada e pede mapeamento manual.
4. Derruba e recria os triggers de imutabilidade (`audit_logs`, `revision_events`) em volta
   do `UPDATE`, então a auditoria volta imutável ao fim.
5. Cria **uma vez** o backup `apps/api/data/cms-dev.db.bak-sanitize` (nunca sobrescreve —
   esse é o ponto de rollback e continua com o PII antigo, então **não sai da máquina**),
   roda `wal_checkpoint(TRUNCATE)` + `VACUUM` e confere os **bytes** do arquivo para provar
   que nenhuma página livre guardou o e-mail antigo.

Validação manual (deve listar só `.test`):

```bash
sqlite3 apps/api/data/cms-dev.db "SELECT email FROM users ORDER BY email;"
# escritor@estudemarxismo.test
# webmaster@estudemarxismo.test
```

Para começar de um banco novo já sintético, defina as duas variáveis com a mesma fixture
e suba a API (o 1º boot semeia o webmaster; o dev-login exige que o usuário exista):

```bash
export INITIAL_WEBMASTER_EMAIL="webmaster@estudemarxismo.test"
export DEV_AUTH_EMAIL="webmaster@estudemarxismo.test"
```

### 3.6 Subir a API e o Web

Terminal 1 — API (`http://localhost:3000`):

```bash
export DEV_AUTH_EMAIL="webmaster@estudemarxismo.test"   # habilita login dev (fixture .test)
npm run dev:api
```

Terminal 2 — Web (`http://localhost:5173`, com proxy `/api` → `:3000`):

```bash
npm run dev:web
```

```powershell
# PowerShell (equivalente ao Terminal 1)
$env:DEV_AUTH_EMAIL = "webmaster@estudemarxismo.test"
npm run dev:api
```

- Scripts: `dev:api`/`dev:web` em `package.json:14`; a API roda via `tsx watch src/index.ts` (`apps/api/package.json:7`); o web via `vite` (`apps/web/package.json:7`).
- Portas e proxy: `apps/web/vite.config.ts:8` (`port: 5173`, `proxy: { '/api': 'http://localhost:3000' }`).
- O primeiro boot **semeia o webmaster** a partir de `INITIAL_WEBMASTER_EMAIL` — `apps/api/src/db/client.ts:60`. `DEV_AUTH_EMAIL` **não** semeia ninguém: ele só escolhe quem o `dev-login` autentica, então em banco novo defina as duas variáveis (mesma fixture `.test`) ou o login responde `404 USER_NOT_FOUND`.

### 3.7 Login em desenvolvimento

Com `NODE_ENV=development` **e** `DEV_AUTH_EMAIL` definido (`apps/api/src/app.ts:109`), o atalho dev fica ativo:

- `GET /api/auth/config` retorna `mode: "development"` e a lista de usuários ativos (`apps/api/src/app.ts:112`).
- `POST /api/auth/dev-login` com `{ "email": "<colaborador>" }` grava o cookie `cms_dev_email` (`apps/api/src/app.ts:161`, `apps/api/src/auth/middleware.ts:21`).
- `POST /api/auth/logout` grava o sentinela `__logged_out__` (`apps/api/src/auth/middleware.ts:22`).

Sem `DEV_AUTH_EMAIL`, o modo é `cloudflare` e o login é feito pelo Cloudflare Access (§6).

---

## 4. Estrutura do repositório

```text
estudemarxismo-cms/
├── apps/
│   ├── api/          # Back-end Hono + SQLite/Drizzle + motor Git/Zod
│   │   ├── src/
│   │   │   ├── app.ts                 # Rotas, middlewares, auth, montagem dos routers
│   │   │   ├── index.ts               # Bootstrap: env, DB, SiteRepoService, GitHub App, serve()
│   │   │   ├── auth/                  # Verificação JWT do Cloudflare Access + RBAC
│   │   │   ├── config/boot-guard.ts   # Recusa produção com DEV_AUTH_EMAIL/E2E_MOCK_GITHUB
│   │   │   ├── db/                    # client.ts, schema.ts, migrations/ (0001..0006)
│   │   │   ├── git/                   # github-app.ts, site-repo.ts (worktree/PR), serializer.ts
│   │   │   ├── observability/         # logger JSON, request-id, error boundary
│   │   │   ├── routes/                # drafts, publish, webhooks, media, catalog, pages, ...
│   │   │   └── services/              # editorial-workflow, graph-integrity, media-publish, ...
│   │   └── tests/                     # vitest (unit/integração) + factories/
│   └── web/          # React 19 + Vite + Tailwind 4
│       └── src/
│           ├── components/            # inclui components/forms/* (primitivos reutilizáveis)
│           └── lib/api.ts             # cliente REST (onAuthFailure → /login)
├── docs/             # Documentação viva (arquitetura, DER, ADRs, este guia)
├── e2e/              # Playwright + axe-core (fluxo editorial, ambiente descartável)
├── scripts/          # check-shared-pin.mjs (guard de versão do pacote compartilhado)
├── .github/workflows/# ci.yml, cut-release.yml
├── Dockerfile        # multi-stage, node:24-alpine
└── docker-compose.yml# serviços cms + cloudflared
```

- **Workspaces npm:** só `apps/*` (`package.json:12`). **Não existe mais `packages/shared`** — o pacote `@estudemarxismo/shared` é **externo**, publicado no GitHub Packages (ver §3.2 e `docs/adr/adr-0001-extracao-shared.md`).
- **`docs/`** é a documentação viva: `arquitetura-cms.md`, `modelagem-dados-der.md`, `identidade-visual-estudio-modular.md`, `auditoria-ux-formularios.md`, `padroes-componentes-e-decisoes.md` e `adr/`. Índice em `docs/README.md`.

### API — mapa de rotas

Montadas em `apps/api/src/app.ts`. Públicas: `GET /api/health` (`:83`), `GET /api/version` (`:97`, metadados de build — issue #64), `GET /api/meta` (`:102`), `GET /api/auth/config` (`:128`), `POST /api/auth/logout` (`:157`), `POST /api/auth/dev-login` (`:177`, só dev), `POST /api/webhooks/github` (`:281`, autenticada por assinatura).

Protegidas por JWT do Cloudflare Access + RBAC (middleware em `apps/api/src/app.ts:219`):

| Prefixo | Router | Destaques |
| :--- | :--- | :--- |
| `/api/me` | inline | usuário + permissões (`apps/api/src/app.ts:235`) |
| `/api/users` | `routes/users.ts` | gestão de colaboradores |
| `/api/drafts` | `routes/drafts.ts` + `routes/publish.ts` | CRUD, histórico, `POST /:id/status`, `POST /:id/publish`, `POST /:id/sync-pr` |
| `/api/audit-logs` | `routes/audit.ts` | trilha append-only |
| `/api/site` | `routes/site-content.ts` | `POST /sync`, `GET /content/:type[/:slug]` |
| `/api/media` | `routes/media.ts` | upload, `GET /files/:filename`, restore |
| `/api/catalog` | `routes/catalog.ts` | categorias, autores, fontes, templates |
| `/api/pages` | `routes/pages.ts` | páginas do Webmaster (header/footer/FAQ…) |

Em produção, a API também serve o front estático: `apps/api/src/app.ts:274`.

---

## 5. Fluxo editorial Git/PR

### 5.1 GitHub App

O CMS fala com o GitHub como **GitHub App** (`apps/api/src/git/github-app.ts:43`), não como usuário. O fluxo é:

1. Assina um **JWT RS256** com a chave privada do App (`apps/api/src/git/github-app.ts:48`; a chave PKCS#1 do GitHub é convertida para PKCS#8 — `:32`).
2. Troca o JWT por um **installation token** (`POST /app/installations/:id/access_tokens`), com cache até ~2 min antes de expirar (`apps/api/src/git/github-app.ts:61`).
3. Usa o token para criar/consultar PRs (`apps/api/src/git/github-app.ts:92`, `:147`).

**Configuração do App (ação do dono):** criado na org `estudemarxismo`, instalado em `estudemarxismo/site`. Precisa, no mínimo, das permissões usadas pelo código:

- **Contents: Read & write** — clonar, criar branch `editorial/*`, push, e **deletar** a branch após merge (`apps/api/src/git/site-repo.ts:379`).
- **Pull requests: Read & write** — abrir/atualizar e consultar PR (`apps/api/src/git/github-app.ts:99`, `:149`).
- **Webhooks: Pull requests** — para o merge notificar o CMS (§5.5).

O `owner`/`repo` são fixos em `estudemarxismo/site` (`apps/api/src/index.ts:77`).

### 5.2 Clone local do site

O `SiteRepoService` mantém um clone de trabalho em `SITE_REPO_PATH` (`apps/api/src/index.ts:88`):

- Se não existir `.git`, faz `git clone --branch main <remote> <path>`; senão `fetch` + `checkout main` + `reset --hard FETCH_HEAD` (`apps/api/src/git/site-repo.ts:208`).
- O remoto clonado é a **URL limpa** — o token **nunca** é gravado em `.git/config` (`apps/api/src/git/site-repo.ts:211`).
- **Mutex por caminho** (`withRepoLock`): operações Git no mesmo clone são serializadas; clones distintos seguem em paralelo (`apps/api/src/git/site-repo.ts:100`).

### 5.3 Publish (branch + commit + PR)

`POST /api/drafts/:id/publish` (`apps/api/src/routes/publish.ts:42`), restrito a `revisor`/`webmaster`. Ordem exata:

1. **Máquina de estados:** só publica a partir de `in_review` (ou `pr_open`, para republicação idempotente); qualquer outro status → **409** (`apps/api/src/routes/publish.ts:66`).
2. **Gate do Grafo de Conhecimento:** valida referências (slug inexistente, `conceitos_chave` fora do glossário, duplicidade, ciclo) **antes** de tocar o Git; falha → **409 `GRAPH_INTEGRITY`** (`apps/api/src/routes/publish.ts:78`).
3. **Publicador configurado?** Sem `siteRepo`/`githubClient` → **503 `PUBLISHER_NOT_CONFIGURED`** (`apps/api/src/routes/publish.ts:95`).
4. **Serialização + validação Zod** do payload/body (`apps/api/src/routes/publish.ts:107`).
5. **Pipeline de mídia:** resolve assets, exige `widthPx`/`heightPx` para imagens/GIFs e reescreve `/api/media/files/<x>` → `/media/<sha256-12>.<ext>` (`apps/api/src/routes/publish.ts:131`).
6. **`astro check`** no worktree (ligado por padrão; `RUN_ASTRO_CHECK=false` desliga). Falha → **422 `ASTRO_CHECK_FAILED`** e o status editorial **não muda** (`apps/api/src/routes/publish.ts:174`).
7. **Commit + push** da branch `editorial/<tipo>-<slug>` via `git worktree` descartável (`apps/api/src/git/site-repo.ts:303`).
8. **Abre/atualiza o PR** (`apps/api/src/routes/publish.ts:199`).
9. **Transação única** (`withTransaction`) grava revisão, item, `editorial_reviews`, `publish_requests`, evento e auditoria — **rede fica fora do `BEGIN`** (`apps/api/src/routes/publish.ts:214`; `docs/adr/adr-0002-transacoes-atomicas-escrita.md`).

### 5.4 Merge → published

`POST /api/drafts/:id/sync-pr` (`apps/api/src/routes/publish.ts:329`) é a via **manual** (consulta o PR). A via **automática** é o webhook (§5.5). Ambas, ao confirmar merge: transitam para `published`, marcam `publish_requests` como `merged`, gravam evento e auditoria, e **podam** a branch remota `editorial/*` (`apps/api/src/routes/publish.ts:363`, `:410`).

### 5.5 Webhook GitHub → CMS

`POST /api/webhooks/github` (`apps/api/src/routes/webhooks.ts:75`):

- **Pública** (sem Cloudflare Access), autenticada por **HMAC-SHA256** do corpo cru no header `X-Hub-Signature-256`, comparada em tempo constante (`apps/api/src/routes/webhooks.ts:45`).
- **Sem `GITHUB_WEBHOOK_SECRET` → 503** e rota inativa (nunca aceita payload sem verificação) — `apps/api/src/routes/webhooks.ts:76`.
- No evento `pull_request` **`closed` + `merged: true`**, localiza o `publish_requests` por `pr_number` (ou `branch_name`) e transita `pr_open → published` pela máquina de estados (`apps/api/src/routes/webhooks.ts:113`, `:141`).
- **Idempotente:** reenvio do GitHub para um PR já publicado é no-op (`apps/api/src/routes/webhooks.ts:132`).
- Ao final, **poda** a branch `editorial/*` (falha na limpeza não invalida o `published`) — `apps/api/src/routes/webhooks.ts:205`.

**Configuração do webhook (dono):** no GitHub App → *Webhook* → URL `https://central.estudemarxismo.com.br/api/webhooks/github` + o **mesmo valor** de `GITHUB_WEBHOOK_SECRET` do `.env`; habilitar o evento **Pull requests**.

---

## 6. Autenticação

### 6.1 Cloudflare Access (Zero Trust)

A autenticação é delegada ao **Cloudflare Access**: o Cloudflare injeta o header `Cf-Access-Jwt-Assertion` em toda requisição autenticada, e a API **valida o JWT** contra o JWKS do time.

- Verificador: `createCloudflareAccessVerifier` (`apps/api/src/auth/cloudflare-access.ts:24`), usando `jose` + `createRemoteJWKSet`.
- JWKS: `https://<team-domain>/cdn-cgi/access/certs` (`apps/api/src/auth/cloudflare-access.ts:35`).
- Valida **issuer** (`CF_ACCESS_TEAM_DOMAIN`) e **audience** (`CF_ACCESS_AUD`) — `apps/api/src/auth/cloudflare-access.ts:40`.
- Sem os dois valores, o verificador nem é criado (`apps/api/src/index.ts:63`) e a API responde `503 AUTH_MISCONFIGURED` se receber um token (`apps/api/src/auth/middleware.ts:57`).

**Setup do Zero Trust (resumo):** crie o time; adicione uma aplicação Access para o host do painel (ex.: `central.estudemarxismo.com.br`); crie uma política (e-mail/OTP ou SSO); copie o **AUD tag** para `CF_ACCESS_AUD` e o domínio do time para `CF_ACCESS_TEAM_DOMAIN`.

### 6.2 RBAC no SQLite

Depois de validar o JWT, a API resolve o **e-mail → usuário no SQLite** (`apps/api/src/auth/middleware.ts:101`) e aplica os papéis:

| Situação | Resposta |
| :--- | :--- |
| Header ausente / fora de dev | **401 `MISSING_ACCESS_TOKEN`** (`apps/api/src/auth/middleware.ts:91`) |
| Token inválido/expirado | **401 `INVALID_ACCESS_TOKEN`** (`:70`) |
| JWT válido, mas e-mail **não cadastrado** | **403 `USER_NOT_PROVISIONED`** (`:106`) |
| Usuário cadastrado, porém **inativo** | **403 `USER_INACTIVE`** (`:117`) |
| Papel sem permissão para a ação | **403 `FORBIDDEN_ROLE`** (`apps/api/src/auth/middleware.ts:132`) |

Papéis: `escritor`, `revisor`, `webmaster` (definidos em `@estudemarxismo/shared`; uso do RBAC em `apps/api/src/routes/*.ts`, ex.: `requireRole('revisor','webmaster')`). O **primeiro webmaster** é semeado no boot via `INITIAL_WEBMASTER_EMAIL` (`apps/api/src/db/client.ts:60`).

### 6.3 Autopublicação do Webmaster (ADR-0004)

Fluxo de **2 alvos** para todos os papéis. Exceção única e auditada: o **Webmaster** pode **autopublicar** (revisar o próprio material) desde que o self-review e a publicação fiquem registrados no `audit_log` (colunas `is_self_review` / `is_self_published`). A máquina de estados bloqueia publicar sem revisão aprovada registrada. Detalhes em `docs/adr/adr-0004-dominio-webmaster-workflow-editorial.md`.

### 6.4 Falhas de auth na UI

Respostas `401`/`403` (`USER_INACTIVE`/`USER_NOT_PROVISIONED`) limpam a sessão via `onAuthFailure` e redirecionam para `/login` (`AGENTS.md` §3; cliente em `apps/web/src/lib/api.ts`).

---

## 7. Deploy

Alvo: **VPS Oracle** (Docker Compose) exposta via **Cloudflare Tunnel**, sem portas públicas. Compose endurecido em `docker-compose.yml` (Etapa 0.11 / issue #46).

### 7.1 Imagem

`Dockerfile` multi-stage (`node:24-alpine`):

1. **deps:** `npm ci --include=dev` montando o `.npmrc` como **secret BuildKit** (`RUN --mount=type=secret,id=npmrc,target=/root/.npmrc …`) — o token do registry **não entra na imagem**.
2. **build:** `npm run build` + `npm prune --omit=dev`.
3. **runner:** `apk add git` (o motor Git precisa dele), copia `apps/api/dist` e `apps/web/dist`, roda como usuário `node`, `CMD ["node","apps/api/dist/index.js"]`.

Build local com o secret:

```bash
docker build --secret id=npmrc,src=$HOME/.npmrc .
```

### 7.2 Compose

Dois serviços (`docker-compose.yml`):

- **`cms`** — constrói a imagem, `env_file: .env`, volumes `cms_data:/data` e `site_repo:/workspace/site`, `expose: 3000`. Limites: `mem_limit: 512m`, `cpus: 1.0`, `pids_limit: 256`, log `json-file` com rotação (`max-size 10m`, `max-file 3`).
- **`cloudflared`** — imagem pinada `cloudflare/cloudflared:2026.12.0`, `command: tunnel --no-autoupdate run`, `TUNNEL_TOKEN=${CLOUDFLARE_TUNNEL_TOKEN}`, e **`depends_on: cms: condition: service_healthy`** — o túnel só sobe com o CMS saudável.

**Healthcheck profundo:** `GET /api/health` verifica `SELECT 1` (SQLite), `journal_mode=wal`, migrações aplicadas e o clone local do site; check **crítico** falhando → **503** → container `unhealthy` → `cloudflared` não sobe (`apps/api/src/health.ts:207`; teste do compose em `docker-compose.yml:24`).

### 7.3 Subir em produção

```bash
cp .env.example .env      # preencha os valores reais
docker compose up -d --build
```

No túnel da Cloudflare, aponte o host do painel (ex.: `admin.estudemarxismo.com.br` ou `central.estudemarxismo.com.br`) para **`http://cms:3000`**. Proteja o host com **Cloudflare Access** (§6.1).

### 7.4 Secrets e rotação

| Secret | Onde vive | Rotação |
| :--- | :--- | :--- |
| `CLOUDFLARE_TUNNEL_TOKEN` | `.env` na VPS | Gere novo token no Zero Trust → Networks → Tunnels; `docker compose up -d` para recriar o `cloudflared`. |
| `GITHUB_APP_PRIVATE_KEY_BASE64` | `.env` na VPS | Gere nova chave no GitHub App; atualize o base64 e reinicie o `cms`. |
| `GITHUB_WEBHOOK_SECRET` | `.env` **e** GitHub App | Atualize os dois lados na mesma janela; sem o secret a rota fica 503 (fail-safe). |
| `CF_ACCESS_AUD` / `CF_ACCESS_TEAM_DOMAIN` | `.env` na VPS | Só mudam se a aplicação Access for recriada. |
| `NODE_AUTH_TOKEN` | **build**, nunca na imagem | Token de leitura do registry; rotacione quando expirar e refaça o build. |

---

## 8. Troubleshooting

| Sintoma | Causa provável | Ação |
| :--- | :--- | :--- |
| `npm install` falha com **403** em `@estudemarxismo/shared` | `NODE_AUTH_TOKEN` ausente/sem `read:packages` | `export NODE_AUTH_TOKEN=$(gh auth token)` e reinstale (§3.2). |
| Boot da API aborta com `[FATAL] Configuração insegura: DEV_AUTH_EMAIL…` | `NODE_ENV=production` **e** `DEV_AUTH_EMAIL` preenchido | Remova `DEV_AUTH_EMAIL` do `.env` de produção (`apps/api/src/config/boot-guard.ts:32`). |
| Boot aborta com `[FATAL] … E2E_MOCK_GITHUB=1` | Stub do GitHub ligado em produção | Remova `E2E_MOCK_GITHUB` (`apps/api/src/config/boot-guard.ts:40`). |
| Login redireciona/`401` e some a sessão | `401`/`403` de auth | Verifique `CF_ACCESS_TEAM_DOMAIN`/`CF_ACCESS_AUD` e se o e-mail está cadastrado (§6.2). |
| `403 USER_NOT_PROVISIONED` | JWT válido, e-mail fora do CMS | Cadastre o colaborador (via `/api/users`, como webmaster) ou semeie `INITIAL_WEBMASTER_EMAIL`. |
| `403 USER_INACTIVE` | Colaborador desativado | Reative o usuário; a sessão é limpa por `onAuthFailure` (§6.4). |
| `503 AUTH_MISCONFIGURED` | `CF_ACCESS_TEAM_DOMAIN`/`CF_ACCESS_AUD` ausentes com token presente | Defina as duas variáveis (`apps/api/src/auth/middleware.ts:57`). |
| `/api/health` responde **503** / container `unhealthy` | `db`, `wal` ou `migrations` falhando | Veja `checks` no JSON do health; corrija o banco/migração (`apps/api/src/health.ts:207`). |
| `wal` com `journal_mode` diferente de `wal` | Banco aberto sem WAL (ou volume read-only) | Confirme permissão de escrita no volume `cms_data` (`apps/api/src/db/client.ts:30`). |
| `migrations` com `pending` não vazio | Migração nova não aplicada (boot não rodou) | Reinicie a API; o runner aplica no boot (`apps/api/src/db/migrations/runner.ts:73`). |
| Erro `Checksum mismatch na migração …` | Conteúdo de migração já aplicada foi alterado | **Nunca** edite migração aplicada; crie uma nova versão (`apps/api/src/db/migrations/runner.ts:118`). |
| `SQLITE_BUSY` / lock | Escrita concorrente; `busy_timeout` esgotado | O código já define `busy_timeout=5000` (`apps/api/src/db/client.ts:33`); evite processos externos escrevendo no mesmo arquivo. |
| Publish → **503 `PUBLISHER_NOT_CONFIGURED`** | `GITHUB_APP_*` ausente ou `SITE_REPO_PATH` inválido | Preencha as 3 vars do App e confira `SITE_REPO_PATH` (`apps/api/src/routes/publish.ts:95`). |
| Publish → **409 `GRAPH_INTEGRITY`** | Referências quebradas no Grafo de Conhecimento | Corrija os slugs/conceitos listados em `errors` (`apps/api/src/routes/publish.ts:83`). |
| Publish → **422 `ASTRO_CHECK_FAILED`** | `astro check` reprovou o conteúdo | Corrija os erros do `outputSummary`; o status editorial não mudou (`apps/api/src/routes/publish.ts:185`). |
| Publish → **400 `MEDIA_VALIDATION_ERROR`** | Imagem/GIF sem `widthPx`/`heightPx` ou arquivo ausente | Reenvie com dimensões (`apps/api/src/routes/publish.ts:135`). |
| Webhook responde **503 `WEBHOOK_NOT_CONFIGURED`** | `GITHUB_WEBHOOK_SECRET` ausente | Configure o secret no App e no `.env` (`apps/api/src/routes/webhooks.ts:76`). |
| Webhook responde **401 `INVALID_SIGNATURE`** | Secret divergente entre App e CMS | Iguale os dois valores (`apps/api/src/routes/webhooks.ts:93`). |
| Webhook responde **202 `ignored_action`** | Evento não é `pull_request`/`closed`+`merged` | Comportamento esperado; o CMS ignora outros eventos (`apps/api/src/routes/webhooks.ts:113`). |
| PR aberto mas nunca vira `published` | Webhook não configurado | Use `POST /api/drafts/:id/sync-pr` manualmente (`apps/api/src/routes/publish.ts:329`). |
| `git clone/push` do site falha com prompt de credencial | Token do App ausente/inválido | Confira `GITHUB_APP_*`; o motor usa header efêmero, sem prompt (`apps/api/src/git/site-repo.ts:196`). |
| CI: `✗ pin … diferente` | Versão do `@estudemarxismo/shared` divergente entre `cms` e `site` | Iguale o pin exato nos dois repos (`scripts/check-shared-pin.mjs`). |
| CI: `secret SHARED_PIN_GUARD_TOKEN ausente` | Secret não configurado no repo | Defina o secret no GitHub (`scripts/check-shared-pin.mjs`; `.github/workflows/ci.yml:41`). |

---

## 9. Checklist final de verificação (ambiente limpo)

Execute na ordem, num diretório vazio, e confirme o resultado esperado de cada passo:

1. **Pré-requisitos** — `node -v` mostra `v24.x` (ou `v26.x`).
2. **Clonar** — `git clone https://github.com/estudemarxismo/cms.git && cd cms`.
3. **Token do registry** — `export NODE_AUTH_TOKEN=$(gh auth token)`.
4. **Instalar** — `npm install` conclui **sem 403**.
5. **Configurar** — `cp .env.example .env`; em dev, defina `DEV_AUTH_EMAIL` e `INITIAL_WEBMASTER_EMAIL`.
6. **Migrar + subir a API** — `npm run dev:api`; o log mostra `database.ready` com `appliedMigrations: ['0001'…'0006']` (`apps/api/src/index.ts:112`).
7. **Subir o Web** — `npm run dev:web`; abra `http://localhost:5173`.
8. **Health** — `curl http://localhost:3000/api/health` retorna `status: "ok"` e `checks.db.ok = true`.
9. **Login** — em dev, `POST /api/auth/dev-login` com um e-mail cadastrado devolve `{ user, permissions }`; o cookie `cms_dev_email` é setado.
10. **Criar rascunho** — `POST /api/drafts` cria um rascunho; ele **não** toca o Git (`apps/api/src/routes/drafts.ts:138`).
11. **Enviar para revisão** — `POST /api/drafts/:id/status` transita para `in_review`.
12. **Publish de teste** *(exige GitHub App + clone do site configurados)* — `POST /api/drafts/:id/publish` com um `revisor`/`webmaster` retorna `{ published: true, branchName: "editorial/…", pr: { number, url } }`.
13. **Merge → published** — mescle o PR no GitHub; o webhook (ou `POST /:id/sync-pr`) transita o rascunho para `published` e poda a branch.
14. **Gates de qualidade** — `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` **verdes** (`AGENTS.md` §4).

> **Nota de validação:** os passos 1–9 e 14 são executáveis em qualquer máquina de dev (e foram conferidos por leitura contra o código). Os passos 12–13 exigem o **GitHub App** e o clone do **site** configurados — não são executáveis num ambiente sem essas credenciais.

---

## 10. Documentos relacionados (linkar, não duplicar)

- [`docs/README.md`](./README.md) — índice da documentação do CMS.
- [`docs/arquitetura-cms.md`](./arquitetura-cms.md) — arquitetura, stack, fluxo editorial detalhado e histórico das etapas (0.1–0.11).
- [`docs/modelagem-dados-der.md`](./modelagem-dados-der.md) — modelagem relacional (DER), tabelas, chaves e contratos do SQLite.
- [`docs/adr/`](./adr/README.md) — decisões de arquitetura:
  - [`adr-0001-extracao-shared.md`](./adr/adr-0001-extracao-shared.md) — extração do `@estudemarxismo/shared` para `estudemarxismo/schemas`.
  - [`adr-0002-transacoes-atomicas-escrita.md`](./adr/adr-0002-transacoes-atomicas-escrita.md) — transações atômicas nos fluxos multi-escrita.
  - [`adr-0003-modelo-deploy-github-actions.md`](./adr/adr-0003-modelo-deploy-github-actions.md) — modelo único de deploy do site (GitHub Actions).
  - [`adr-0004-dominio-webmaster-workflow-editorial.md`](./adr/adr-0004-dominio-webmaster-workflow-editorial.md) — fluxo de 2 alvos + autopublicação auditada.
  - [`adr-0005-hospedagem-de-midia.md`](./adr/adr-0005-hospedagem-de-midia.md) — hospedagem de mídia (assets no repo do site).
- [`docs/identidade-visual-estudio-modular.md`](./identidade-visual-estudio-modular.md) — identidade visual do painel.
- [`docs/auditoria-ux-formularios.md`](./auditoria-ux-formularios.md) — UX de formulários e acessibilidade.
- [`docs/padroes-componentes-e-decisoes.md`](./padroes-componentes-e-decisoes.md) — primitivos de `components/forms/*` e decisões consolidadas.
- [`../README.md`](../README.md) — visão geral e comandos rápidos.
- [`../CHANGELOG.md`](../CHANGELOG.md) — histórico curado e política de releases.
- **No repositório `estudemarxismo/site`:** `docs/DEPLOY` (pipeline de deploy do site), `docs/POLITICA_VERSOES_SEGURANCA.md` e `CONTRIBUTING.md` — a publicação do CMS termina num PR neste repositório; leia-os para fechar o ciclo CMS → site.
