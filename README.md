# Estude Marxismo — CMS

**Painel editorial e administrativo sob medida** para o portal [`estudemarxismo/site`](https://github.com/estudemarxismo/site). Centraliza rascunhos, fila de revisão, RBAC e publicação no acervo via **Git + Pull Requests**, atrás de **Cloudflare Access (Zero Trust)**.

<p align="center">
  <a href="https://github.com/estudemarxismo/cms/actions/workflows/ci.yml"><img src="https://img.shields.io/badge/CI-GitHub%20Actions-2088FF?style=flat-square&logo=githubactions&logoColor=white" alt="CI — GitHub Actions"></a>
  <a href="CHANGELOG.md"><img src="https://img.shields.io/badge/vers%C3%A3o-0.11.0-6E6E6E?style=flat-square" alt="Versão"></a>
  <a href="https://github.com/estudemarxismo/cms"><img src="https://img.shields.io/badge/licen%C3%A7a-Interno%20(privado)-6E6E6E?style=flat-square" alt="Licença"></a>
  <a href="https://nodejs.org"><img src="https://img.shields.io/badge/Node.js-24-339933?style=flat-square&logo=nodedotjs&logoColor=white" alt="Node.js"></a>
  <a href="https://hono.dev"><img src="https://img.shields.io/badge/Hono-4-E36002?style=flat-square&logo=hono&logoColor=white" alt="Hono"></a>
  <a href="https://react.dev"><img src="https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black" alt="React"></a>
  <a href="https://vite.dev"><img src="https://img.shields.io/badge/Vite-8-646CFF?style=flat-square&logo=vite&logoColor=white" alt="Vite"></a>
  <a href="https://tailwindcss.com"><img src="https://img.shields.io/badge/Tailwind%20CSS-4-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white" alt="Tailwind CSS"></a>
  <a href="https://orm.drizzle.team"><img src="https://img.shields.io/badge/SQLite-Drizzle-003B57?style=flat-square&logo=sqlite&logoColor=white" alt="SQLite"></a>
  <a href="https://zod.dev"><img src="https://img.shields.io/badge/Zod-3E67B1?style=flat-square&logo=zod&logoColor=white" alt="Zod"></a>
  <a href="https://coolify.io"><img src="https://img.shields.io/badge/Docker-Coolify-2496ED?style=flat-square&logo=docker&logoColor=white" alt="Docker"></a>
  <a href="https://www.cloudflare.com/zero-trust/products/access/"><img src="https://img.shields.io/badge/Cloudflare%20Access-Zero%20Trust-F38020?style=flat-square&logo=cloudflare&logoColor=white" alt="Cloudflare Access"></a>
</p>

## Arquitetura

- **Frontend (`apps/web`):** React 19 + Vite + Tailwind CSS v4 (identidade visual *Atlas Dialético*).
- **Backend (`apps/api`):** Node.js 24 + Hono + SQLite (rascunhos, fila de revisão, RBAC e logs) + motor Git/Zod.
- **Contratos (`@estudemarxismo/shared`):** pacote publicado no GitHub Packages (repositório [`estudemarxismo/schemas`](https://github.com/estudemarxismo/schemas), pin exato `1.4.0` em `apps/api` e `apps/web`) — schemas Zod, papéis (`escritor`, `revisor`, `webmaster`), tipos de conteúdo e áreas do Webmaster (`header`, `footer`, `navigation`, `categories`, `faq`).
- **Infraestrutura (`docker-compose.yml`):** container `cms` + `cloudflared` (Cloudflare Tunnel sem portas abertas na VPS Oracle), protegido por **Cloudflare Access (Zero Trust)**.

## Status das Fases

- **Fase 0 — Fundação & Infraestrutura:** concluída (`central.estudemarxismo.com.br` publicado via Coolify `Dockerfile` atrás do Cloudflare Access + One-time PIN).
- **Fase 1 — Auth, SQLite & Motor Git/Zod:** concluída:
  - Autenticação via `Cf-Access-Jwt-Assertion` (JWKS com `jose`) + RBAC (`escritor`, `revisor`, `webmaster`).
  - Banco SQLite (`node:sqlite` + `drizzle-orm/sqlite-proxy`) com tabelas `users`, `drafts`, `review_comments` e `audit_logs`.
  - Contratos Zod compartilhados com `estudemarxismo/site` via pacote `@estudemarxismo/shared@1.4.0` (fonte única em `estudemarxismo/schemas`).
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

> **Banco de dev e LGPD:** `apps/api/data/cms-dev.db` é dado de teste, então todo e-mail
> ali usa o TLD reservado `.test` (ex.: `webmaster@estudemarxismo.test`) — nunca o endereço
> real de um colaborador. Se o banco local tiver e-mail real, rode
> `node scripts/sanitize-dev-db.mjs --dry-run` e depois sem `--dry-run` (passo a passo em
> [`docs/RECONSTRUCAO.md`](./docs/RECONSTRUCAO.md) §3.5.1).

## Qualidade e Testes

```bash
npm run lint
npm run typecheck
npm run typecheck:e2e
npm test
npm run build
npm run docs:build   # Autodoc (TypeDoc) da API em docs/api/ — ver docs/autodoc.md
npm run docs:check   # gate: nenhum warning do TypeDoc fora do baseline versionado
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
