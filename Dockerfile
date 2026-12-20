# syntax=docker/dockerfile:1
FROM node:24-alpine AS base
WORKDIR /app

FROM base AS deps
COPY package.json package-lock.json ./
COPY apps/api/package.json ./apps/api/
COPY apps/web/package.json ./apps/web/
# O pacote @estudemarxismo/shared vem do GitHub Packages (npm privado).
# O token NÃO entra na imagem: é montado como secret BuildKit em /root/.npmrc.
# Build local:
#   docker build --secret id=npmrc,src=<caminho/para/.npmrc COM token real> .
RUN --mount=type=secret,id=npmrc,target=/root/.npmrc npm ci --include=dev

FROM deps AS build
COPY tsconfig.base.json ./
COPY apps/api ./apps/api
COPY apps/web ./apps/web
RUN npm run build && npm prune --omit=dev

FROM base AS runner
# Issue #64: metadados de versão do build expostos por `GET /api/version`.
# Chegam como `--build-arg` (o `docker-compose.yml` passa `APP_VERSION`,
# `APP_COMMIT_SHA` e `APP_BUILT_AT`). Vazios quando não informados → a API
# devolve `null` para `commit`/`builtAt` e o `version` do `package.json`.
ARG APP_VERSION
ARG APP_COMMIT_SHA
ARG APP_BUILT_AT
ENV NODE_ENV=production
ENV PORT=3000
ENV APP_VERSION=${APP_VERSION}
ENV APP_COMMIT_SHA=${APP_COMMIT_SHA}
ENV APP_BUILT_AT=${APP_BUILT_AT}
WORKDIR /app

# Segurança (card t_7a1b3ad3 · achado Trivy [ALTO] da Onda 3): a base
# `node:24-alpine` publicada em 16/12/2026 ainda embute busybox/ssl_client
# 1.38.0-r9, e o repositório Alpine v3.25 já publica r13 — que corrige
# 3 HIGH + 6 MEDIUM + 3 LOW (4 CVEs em busybox/busybox-binsh/ssl_client, entre
# elas CVE-2026-124747 HIGH, fix em r12). `apk upgrade` aplica as
# correções de patch da MESMA série (3.25), sem trocar de série nem adicionar
# repositório; deixa de ser necessário quando o upstream reconstruir a base.
# Os HIGH restantes são do `tar` embutido no npm (correção só em tar 8.x, que o
# npm não adotou): justificativa em `docs/arquitetura-cms.md` §3 "Base da imagem".
RUN apk upgrade --no-cache \
 && apk add --no-cache git
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/package.json ./
COPY --from=build /app/apps/api/package.json ./apps/api/
COPY --from=build /app/apps/api/dist ./apps/api/dist
COPY --from=build /app/apps/web/dist ./apps/web/dist
# Fase 4.1 (issue #16): scripts de backup/restore do SQLite. O serviço `backup`
# do compose usa ESTA imagem e roda `node scripts/backup-sqlite.mjs --loop`.
# Só dependem de módulos nativos do Node (`node:sqlite`, `node:crypto`), então
# entram direto do contexto (não passam pelo estágio de build).
COPY scripts/backup-sqlite.mjs scripts/restore-sqlite.mjs ./scripts/

RUN mkdir -p /data /workspace/site && chown -R node:node /app /data /workspace
USER node

EXPOSE 3000
CMD ["node", "apps/api/dist/index.js"]
