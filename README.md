# Estude Marxismo — CMS (Atlas Dialético)

Painel editorial e administrativo sob medida para o portal [`estudemarxismo/site`](https://github.com/estudemarxismo/site).

## Arquitetura

- **Frontend (`apps/web`):** React 19 + Vite + Tailwind CSS v4 (identidade visual *Atlas Dialético*).
- **Backend (`apps/api`):** Node.js 24 + Hono + SQLite (rascunhos, fila de revisão, RBAC e logs) + motor Git/Zod.
- **Contratos (`@estudemarxismo/shared`):** pacote publicado no GitHub Packages (repositório [`estudemarxismo/schemas`](https://github.com/estudemarxismo/schemas), pin exato `1.0.1`) — schemas Zod, papéis (`escritor`, `revisor`, `webmaster`), tipos de conteúdo e áreas do Webmaster (`header`, `footer`, `navigation`, `categories`, `faq`).
- **Infraestrutura (`docker-compose.yml`):** container `cms` + `cloudflared` (Cloudflare Tunnel sem portas abertas na VPS Oracle), protegido por **Cloudflare Access (Zero Trust)**.

## Status das Fases

- **Fase 0 — Fundação & Infraestrutura:** concluída (`central.estudemarxismo.com.br` publicado via Coolify `Dockerfile` atrás do Cloudflare Access + One-time PIN).
- **Fase 1 — Auth, SQLite & Motor Git/Zod:** concluída:
  - Autenticação via `Cf-Access-Jwt-Assertion` (JWKS com `jose`) + RBAC (`escritor`, `revisor`, `webmaster`).
  - Banco SQLite (`node:sqlite` + `drizzle-orm/sqlite-proxy`) com tabelas `users`, `drafts`, `review_comments` e `audit_logs`.
  - Contratos Zod compartilhados com `estudemarxismo/site` via pacote `@estudemarxismo/shared@1.0.1` (fonte única em `estudemarxismo/schemas`).
  - Clone local gerenciado (`SiteRepoService`), serialização `.mdx`/`.json`, trabalho isolado em `git worktree` e abertura/sincronização de Pull Requests via GitHub App (`/api/site/*`, `/api/drafts/:id/publish`, `/api/drafts/:id/sync-pr`).

## Desenvolvimento local

```bash
# O pacote @estudemarxismo/shared vem do GitHub Packages (npm privado da org).
export NODE_AUTH_TOKEN=$(gh auth token)   # token com escopo read:packages
npm install
npm run build
npm run dev:api   # http://localhost:3000 (configure DEV_AUTH_EMAIL no .env para teste local)
npm run dev:web   # http://localhost:5173 (proxy /api -> :3000)
```

## Qualidade e Testes

```bash
npm run lint
npm run typecheck
npm run typecheck:e2e
npm test
npm run build
```

### Husky — gate local de pré-commit (#54)

O `npm install` dispara o script `prepare` (`husky`), que instala o **pre-commit hook**
versionado em `.husky/pre-commit`. A cada `git commit` ele roda, na ordem:

```bash
npm run lint        # ESLint
npm run typecheck   # tsc (api + web)
npm test            # Vitest (api + web, ~15s)
```

O commit é abortado se qualquer etapa falhar — as mesmas verificações do CI, antes de sair
da máquina. Pular pontualmente (ex.: commit só de documentação):

```bash
git commit --no-verify      # pula o hook neste commit
HUSKY=0 git commit -m "..." # desabilita o hook neste commit
```

O diretório gerado `.husky/_/` é ignorado pelo Git; só `.husky/pre-commit` é versionado
(a acessibilidade automatizada — axe-core nos 3 temas e fluxos de teclado — faz parte de
`npm test`; ver [`docs/arquitetura-cms.md`](docs/arquitetura-cms.md#política-de-acessibilidade-automatizada-fase-44--issue-54)).

## Changelog e Releases

- **Changelog:** histórico curado em [`CHANGELOG.md`](CHANGELOG.md) ([Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/) + SemVer `v0.y.z`), com marcos das fases e a seção `[Unreleased]`.
- **Política:** todo PR de `feat`/`fix` atualiza a seção `[Unreleased]`; as releases são cortadas por **tag anotada `v0.y.z`** + notas automáticas via [`.github/workflows/cut-release.yml`](.github/workflows/cut-release.yml) (ver [`docs/README.md`](docs/README.md#política-de-changelog-e-releases)).

```bash
gh workflow run cut-release.yml -f bump=minor   # corta a próxima release (v0.y.z)
```

## Produção (VPS Oracle + Cloudflare Tunnel)

1. Copie `.env.example` para `.env` e preencha `CLOUDFLARE_TUNNEL_TOKEN`, `CF_ACCESS_TEAM_DOMAIN`, `CF_ACCESS_AUD` e as credenciais do GitHub App.
2. No túnel da Cloudflare, aponte `admin.estudemarxismo.com.br` para `http://cms:3000`.
3. Execute:

```bash
docker compose up -d --build
```
