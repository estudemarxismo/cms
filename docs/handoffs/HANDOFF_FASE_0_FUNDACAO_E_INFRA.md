# Handoff — Fase 0: Fundação & Infraestrutura

- **Projeto:** `estudemarxismo/cms` — painel editorial (`central.estudemarxismo.com.br`)
- **Fase encerrada:** `Fase 0 — Fundação & Infraestrutura` — setup do monorepo TypeScript,
  Docker/`cloudflared`, CI inicial e provisionamento de VPS Oracle, Cloudflare Tunnel,
  Cloudflare Access e GitHub App.
- **Período:** 14/12/2026 → 15/12/2026
- **Status:** **concluída**
- **Milestone (GitHub):** [`Fase 0 — Fundação & Infraestrutura`](https://github.com/estudemarxismo/cms/milestone/1)
  (`milestone/1`, fechado em 15/12/2026 04:59:21Z — 2 issues, 0 abertas)
- **SHA final do bloco:** `cdaa70e`
- **Issues concluídas:** `#1`, `#2`
- **Commits de referência:** `a612fc5`, `19d8214`, `cdaa70e`
- **Handoffs seguintes:** [Etapa 0 — Contratos & Fundação](HANDOFF_ETAPA_0_CONTRATOS_E_FUNDACAO.md) ·
  [Fase 2.5](HANDOFF_FASE_2_5_MODELAGEM_DE_DADOS.md) · [Fase 2.6](HANDOFF_FASE_2_6_UX_DE_FORMULARIOS.md) ·
  [Fase 4](HANDOFF_FASE_4_HARDENING_E_GOLIVE.md) · [Fase 6](HANDOFF_FASE_6_EXCELENCIA.md) ·
  [Onda de Produção 17/12](HANDOFF_ONDA_PRODUCAO_17_12.md)

---

## 1. Escopo entregue (issue → entrega → evidência)

| Issue | Título | SHA | CI run | Arquivos-chave |
| :--- | :--- | :--- | :--- | :--- |
| [`#1`](https://github.com/estudemarxismo/cms/issues/1) | [Fase 0.1] Fundação do monorepo TypeScript, Docker Compose/cloudflared e CI | `a612fc5` | [`49444051253`](https://github.com/estudemarxismo/cms/actions/runs/49444051253) (**failure**) | `package.json`, `apps/api`, `apps/web`, `packages/shared`, `Dockerfile`, `docker-compose.yml`, `.github/workflows/ci.yml` |
| `#1` | CI compila `@estudemarxismo/shared` antes de `typecheck`/`test` | `19d8214` | [`49444614067`](https://github.com/estudemarxismo/cms/actions/runs/49444614067) (success) | `.github/workflows/ci.yml` |
| `#1` | `Dockerfile` garante `devDependencies` no build + `.dockerignore` | `cdaa70e` | [`49459500587`](https://github.com/estudemarxismo/cms/actions/runs/49459500587) (success) | `Dockerfile`, `.dockerignore` |
| [`#2`](https://github.com/estudemarxismo/cms/issues/2) | [Fase 0.2] Provisionar VPS Oracle, Cloudflare Tunnel, Cloudflare Access e GitHub App | *(sem commit — `acao-manual`)* | — | `.env.example`, `docker-compose.yml`, [`../../docs/arquitetura-cms.md`](../arquitetura-cms.md) §6 |

**Notas de evidência:**

- O run do primeiro commit (`a612fc5`) **falhou** — é o registro honesto do CI ainda sem o passo de
  compilação do `shared`; foi corrigido no commit seguinte (`19d8214`), que ficou verde. O `HEAD` do
  bloco (`cdaa70e`) também fechou verde.
- A `#1` foi entregue em **3 commits** (a fundação do monorepo e os dois ajustes de CI/Docker).
- A `#2` é `acao-manual` por natureza: **não tem commit** no repositório (credenciais, DNS e políticas
  vivem na Cloudflare/VPS). O que é rastreável no repo é o **contrato de ambiente** que ela exige —
  `.env.example` (`CF_ACCESS_TEAM_DOMAIN`, `CF_ACCESS_AUD`, `CLOUDFLARE_TUNNEL_TOKEN`, `GITHUB_APP_ID`,
  `GITHUB_APP_INSTALLATION_ID`, `GITHUB_WEBHOOK_SECRET`) e o serviço `cloudflared` do compose
  ([`docker-compose.yml:66-69`](../../docker-compose.yml)). **IDs do túnel e da política de Access:
  não rastreado** (não são versionados, por design).

---

## 2. Decisões consolidadas

- **D0-1 — Monorepo npm workspaces com três pacotes.** `apps/api` (Hono + `node:sqlite` + Drizzle ORM),
  `apps/web` (React 19 + Vite + Tailwind CSS 4) e `packages/shared` (contratos Zod). Um único
  `npm install` na raiz, scripts orquestradores (`dev:api`, `dev:web`, `lint`, `typecheck`, `test`,
  `build`). *Fonte:* `package.json` (scripts), [`../arquitetura-cms.md`](../arquitetura-cms.md).
- **D0-2 — Um único ingress: `cloudflared` dentro do compose.** Não há porta pública do `cms`; o túnel
  leva o tráfego até o container e o **Cloudflare Access (Zero Trust)** é a única barreira de
  autenticação de borda. *Fonte:* [`docker-compose.yml:66`](../../docker-compose.yml),
  [`../arquitetura-cms.md`](../arquitetura-cms.md).
- **D0-3 — GitHub App restrito ao repositório do site.** O App da organização tem escrita **apenas**
  em `estudemarxismo/site` (branch/commit/PR) — nunca no próprio `cms`. *Fonte:*
  [`../runbooks/github-app.md`](../runbooks/github-app.md), [`../../AGENTS.md`](../../AGENTS.md).
- **D0-4 — O `shared` precisa ser compilado antes de `typecheck`/`test`.** O CI da Fase 0 já nasceu
  com o passo de build do `packages/shared` na ordem correta (fix `19d8214`); a decisão sobreviveu à
  extração do pacote na Etapa 0 (`#18`/`#62`). *Fonte:* `.github/workflows/ci.yml`, CHANGELOG `[Histórico]` §Fase 0.

---

## 3. Operações (provisionamento de infraestrutura)

O que foi provisionado nesta fase (execução do dono — issue `#2`, label `acao-manual`):

- **VPS Oracle** (host de produção do CMS) com Docker + Docker Compose; o host é acessado por SSH
  (`ssh vps-oracle` → `ubuntu@163.176.60.211`) e o Docker exige `sudo -n docker`.
- **Cloudflare Tunnel** publicado pelo serviço `cloudflared` do compose, pinado por versão
  (`cloudflare/cloudflared:2026.12.0` — [`docker-compose.yml:68`](../../docker-compose.yml)) e com
  `depends_on: service_healthy` do `cms` ([`docker-compose.yml:40`](../../docker-compose.yml)).
- **Cloudflare Access** cobrindo o host do painel — toda rota interna responde `302` para o login do
  Access sem sessão (ver §5).
- **GitHub App** da organização `estudemarxismo` com leitura/escrita restrita a `estudemarxismo/site`
  e permissão de webhook (merge → `published`).
- **Ambiente de desenvolvimento local sem túnel:** `DEV_AUTH_EMAIL` habilita `/api/auth/dev-login`
  (o compose tem guard de boot para nunca aceitar esse modo com `NODE_ENV=production` — `#46`, ver
  [Etapa 0](HANDOFF_ETAPA_0_CONTRATOS_E_FUNDACAO.md) §1).

**Runbooks aplicáveis:** [`../runbooks/deploy-rollback.md`](../runbooks/deploy-rollback.md),
[`../runbooks/github-app.md`](../runbooks/github-app.md),
[`../runbooks/rotacao-segredos.md`](../runbooks/rotacao-segredos.md) (escritos na Fase 6 / `#67`).

---

## 4. Pendências

- **Nenhuma pendência aberta nesta fase** — as duas issues foram concluídas e o milestone está fechado.
- Herdadas para as fases seguintes (não são falhas da Fase 0, são o escopo natural do que vem depois):
  - Segurança de borda fina e observabilidade → [Fase 4](HANDOFF_FASE_4_HARDENING_E_GOLIVE.md).
  - Fechamento do go-live e dos P0 de produção → [Onda de Produção 17/12](HANDOFF_ONDA_PRODUCAO_17_12.md).
- **Ações do dono ainda abertas no bloco de infra (rastreadas fora deste repo, em cards do Kanban):**
  - `t_0d7c6a0d` — auto-deploy do Coolify: fix aplicado e comprovado; falta **mergear o PR
    [#74](https://github.com/estudemarxismo/cms/pull/74)** (runbook de auto-deploy).
  - `t_834f16b9` — decisão sobre o aviso *"Weak key"* do Coolify (a chave do GitHub App é RSA 2048
    por imposição do GitHub; Ed25519 não se aplica a App key).

---

## 5. Como verificar (reprodutível)

Pré-requisitos: Node `.node-version` (26.x) e `npm install` na raiz do repositório.

```bash
npm run lint       # ESLint (0 erros)
npm run typecheck  # tsc em api + web
npm test           # Vitest (suíte api + web)
npm run build      # build de api e web
```

Pontos específicos desta fase:

- **Fundação do monorepo:** inspecione os scripts de `package.json` (workspaces `apps/*` + `packages/*`)
  e rode `npm run build` — deve compilar api e web sem depender de artefato externo.
- **Túnel + Access (produção):** o painel **não** expõe porta pública; prove pelo comportamento de borda:

  ```bash
  curl -s -o /dev/null -w '%{http_code}\n' https://central.estudemarxismo.com.br/          # 302 (login do Cloudflare Access)
  curl -s -o /dev/null -w '%{http_code}\n' https://central.estudemarxismo.com.br/api/health # 200 (public path override)
  ```

- **Compose:** `docker compose config` valida o `docker-compose.yml` (serviços `cms`, `cloudflared`,
  `backup`; volumes `cms_data`, `site_repo`, `cms_backups`).
- **Ambiente esperado:** compare o seu `.env` com `.env.example` (contrato de variáveis da fase).

---

## 6. Estado da suíte no encerramento

Não houve captura de números de suíte **no dia da Fase 0** — os totais de teste citados nos handoffs
seguintes são os do fechamento de cada bloco. Para a Fase 0, o registro verificável é o **CI**:
`49444614067` (`19d8214`) e `49459500587` (`cdaa70e`), ambos `success`.
