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
ENV NODE_ENV=production
ENV PORT=3000
WORKDIR /app

RUN apk add --no-cache git
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/package.json ./
COPY --from=build /app/apps/api/package.json ./apps/api/
COPY --from=build /app/apps/api/dist ./apps/api/dist
COPY --from=build /app/apps/web/dist ./apps/web/dist

RUN mkdir -p /data /workspace/site && chown -R node:node /app /data /workspace
USER node

EXPOSE 3000
CMD ["node", "apps/api/dist/index.js"]
