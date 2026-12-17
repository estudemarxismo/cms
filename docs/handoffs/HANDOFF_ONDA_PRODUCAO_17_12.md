# Handoff — Onda de Produção 17/12

- **Projeto:** `estudemarxismo/cms` — painel editorial (`central.estudemarxismo.com.br`)
- **Bloco:** `Onda de Produção 17/12` — **não é um milestone do GitHub**: é o bloco de trabalho de
  produção da madrugada/manhã de 17/12/2026 que fechou o **go-live do painel** e os **P0 de produção**
  (sincronização do catálogo, Rascunhos, rodapé, publicação via PR e busca do portal).
- **Janela:** 17/12/2026 — commits de `01:33` (`39eddde`) a `13:08` (deploy de `9de24ee`);
  escopo nominal do card: **`39eddde` → `9ac5d87`**, mais os *follow-ups* de publish `5a74b9c` e `9de24ee`
- **Status:** **entregue** — 3 pendências de **ação do dono** permanecem abertas (§6)
- **SHA final do bloco:** `9de24ee` (é o `HEAD` da `main` no encerramento)
- **Issues envolvidas:** [`#42`](https://github.com/estudemarxismo/cms/issues/42) (fechada) ·
  [`#59`](https://github.com/estudemarxismo/cms/issues/59) (fechada) ·
  [`#16`](https://github.com/estudemarxismo/cms/issues/16) (**aberta** — código entregue)
- **Commits de referência:** `39eddde`, `be62b68`, `06c5713`, `7fe02be`, `43c4255`, `087ce86`,
  `187daf0`, `71c66fe`, `9ac5d87`, `5a74b9c`, `9de24ee`
- **Handoffs relacionados:** [Fase 4](HANDOFF_FASE_4_HARDENING_E_GOLIVE.md) (herda `#16`/`#17`) ·
  [Fase 6](HANDOFF_FASE_6_EXCELENCIA.md) · [Etapa 0](HANDOFF_ETAPA_0_CONTRATOS_E_FUNDACAO.md)

---

## 1. Escopo entregue (commit → entrega → evidência)

| Commit | Entrega | Issue / card | CI run |
| :--- | :--- | :--- | :--- |
| `39eddde` | Catálogo do site resiliente: *boot-sync* best-effort, `502 SYNC_FAILED` mapeado, estado "não sincronizado" na UI e **volume persistente** do clone | *(sem issue)* card `t_b310a58d` | [`49951607090`](https://github.com/estudemarxismo/cms/actions/runs/49951607090) |
| `be62b68` | Variantes de imagem `avif`/`webp` via `sharp` no publish (teto 1600px, não-fatal) | `#47` parte A — ver [Fase 6](HANDOFF_FASE_6_EXCELENCIA.md) §1 | [`49954578717`](https://github.com/estudemarxismo/cms/actions/runs/49954578717) |
| `06c5713` | Feedback visual do **Sincronizar**: spinner/`aria-busy`, banner de sucesso com contagem e erro com *retry* | *(sem issue)* card `t_5c9487c7` → [ADR-0009](../adr/adr-0009-feedback-visual-sync-acervo.md) | [`49958963060`](https://github.com/estudemarxismo/cms/actions/runs/49958963060) |
| `7fe02be` | `GET /api/drafts` sem `status` (ou `?status=all`) passa a filtrar **status ATIVOS** — espelhos `published` do sync saem do default | *(sem issue)* card `t_018b55e0` | [`49960506202`](https://github.com/estudemarxismo/cms/actions/runs/49960506202) |
| `43c4255` | UI de filtros alinhada ao default ATIVOS (`status` no servidor, contagem de arquivados própria, retomada de `pr_open`) | *(sem issue)* card `t_a3ea798e` | [`49961957238`](https://github.com/estudemarxismo/cms/actions/runs/49961957238) |
| `087ce86` | **Publicar via PR** no fluxo editorial: link do PR, estados `pr_open`/`published`, erros mapeados (422/409/503/502) | [`#42`](https://github.com/estudemarxismo/cms/issues/42) (Etapa 0.7) | [`49964584097`](https://github.com/estudemarxismo/cms/actions/runs/49964584097) |
| `187daf0` | **Backup automático do SQLite**: snapshot online + cifra AES-256-GCM + retenção 14d/4s + R2/Healthchecks opcionais + restore testado | [`#16`](https://github.com/estudemarxismo/cms/issues/16) (Fase 4.1) | [`49966411324`](https://github.com/estudemarxismo/cms/actions/runs/49966411324) |
| `71c66fe` | Fixture pós-sync: prova do default ATIVOS e da **idempotência** de `syncSiteCatalogToDatabase` | *(test gap)* card `t_890a5455` | [`49967864113`](https://github.com/estudemarxismo/cms/actions/runs/49967864113) |
| `9ac5d87` | **Sticky footer** no shell (rodapé fixo na base da viewport com lista vazia) | *(sem issue)* card `t_542602a4` | [`49978462102`](https://github.com/estudemarxismo/cms/actions/runs/49978462102) |
| `5a74b9c` | **P0 publish**: `npm ci` idempotente no clone + `node_modules` exposto ao worktree por symlink + `npm run check` com binário **local** em ambiente não-interativo (`CI=1`) | *(sem issue)* card `t_33060fbf` | [`50055490787`](https://github.com/estudemarxismo/cms/actions/runs/50055490787) |
| `9de24ee` | **P0b publish**: credencial do registry privado (`NODE_AUTH_TOKEN` do ambiente → token do App restrito a `packages: read` → `503 PUBLISH_REGISTRY_AUTH_MISSING` acionável) e separação install × check | *(sem issue)* cards `t_4862a309` / `t_46754967` | [`50059816794`](https://github.com/estudemarxismo/cms/actions/runs/50059816794) |

> `be62b68` está **dentro** da janela de SHAs do bloco, mas é trabalho da Fase 6 (`#47` parte A) — por
> isso aparece aqui apenas como referência cruzada.

---

## 2. Os P0 de produção (o que quebrou e o que foi feito)

### P0-1 — Catálogo do site vazio + `Sincronizar` devolvendo `500` (`39eddde`)

- **Sintoma:** o dono abriu o painel em produção e o catálogo do site estava **vazio**; o botão
  *Sincronizar* devolvia **HTTP 500**.
- **Causa raiz:** o `git clone` do repositório privado `estudemarxismo/site` falhava
  (`could not read Username for 'https://github.com'`) porque o container de produção rodava o **GitHub
  App em modo stub** (só `GITHUB_APP_ID`, sem instalação/chave). Agravantes estruturais: clone **não
  persistente**, **sem sync no boot** (catálogo nascia vazio), erro do sync virando **500 cego** e a UI
  mostrando lista vazia muda.
- **Correção:** *boot-sync* best-effort (`SYNC_ON_BOOT`,
  [`apps/api/src/boot/sync-on-boot.ts:39`](../../apps/api/src/boot/sync-on-boot.ts)), erro do sync
  mapeado em **502 `SYNC_FAILED`** com mensagem acionável (stack só no log, por `reqId`), estado
  "nunca sincronizado" (`200 {items: [], synced: false}` + aviso na UI) e **volume persistente** do
  clone. O volume `site_repo` **já existia** desde `a612fc5` — foi documentado, não recriado (correção de
  premissa registrada na revisão do card `t_b310a58d`).

### P0-2 — "Meus Rascunhos" listava o acervo publicado (`7fe02be` + `43c4255`)

- **Sintoma:** a tela do estúdio exibia itens do acervo com badge "Publicado".
- **Causa raiz:** sem `status` explícito, `GET /api/drafts` não aplicava filtro e devolvia os **espelhos
  `published`** criados por `syncSiteCatalogToDatabase`.
- **Correção:** default passa a ser **status ATIVOS** (`draft`, `in_review`, `changes_requested`);
  `published`/`archived` só com filtro explícito; as visões de lixeira permanecem inalteradas. Na UI, o
  filtro "Status editorial" passou a **consultar o servidor** (antes filtrava no cliente sobre o conjunto
  baixado), a contagem de arquivados virou consulta própria (`?status=archived`) e a retomada de rascunho
  em `pr_open` passou a usar a visão `includeDeleted` (evitando `409 REVISION_ALREADY_OPEN`).
- **Regressão travada:** `apps/api/tests/drafts-published-mirrors.test.ts` (card `t_890a5455`) prova o
  default e a idempotência do sync com um clone de fixture (sem rede/git).

### P0-3 — Rodapé flutuante com a lista vazia (`9ac5d87`)

- **Sintoma:** o `AppVersionFooter` "subia" e ficava no meio da página quando o conteúdo era curto.
- **Correção:** shell raiz como coluna flex com `min-height: 100dvh`
  ([`apps/web/src/App.tsx:942`](../../apps/web/src/App.tsx)), `<main>` com `flex: 1 0 auto`
  ([`apps/web/src/App.tsx:1128`](../../apps/web/src/App.tsx)) e rodapé `shrink-0` — **sem**
  `position: fixed`. Cobertura estrutural em `apps/web/tests/shell-sticky-footer.test.tsx`.

### P0-4 — Busca do portal morta (CSP × WASM do Pagefind) — **repositório `site`**

- Não é um commit deste repositório: a correção é `bcad930` em `estudemarxismo/site`
  (`'wasm-unsafe-eval'` no `script-src`), com a regressão travada por contrato capacidade ↔ CSP e por
  E2E sob o `_headers` real. O detalhamento está no handoff da **Fase 5** daquele repositório
  (`docs/handoffs/HANDOFF_FASE_5_AUDITORIA_QUALIDADE.md` §2). Registrado aqui porque foi um dos P0 da
  mesma janela de produção.

### P0-5 — Publicar via PR falhava **sempre** no `astro check` (`5a74b9c`)

- **Sintoma:** todo publish falhava, com a mensagem mostrando só o banner de telemetria do Astro.
- **Causa raiz:** o motor Git rodava `npx astro check` no **worktree** recém-criado, que não traz
  `node_modules` (é *gitignored*); sem `@astrojs/check` instalado, o `npx` sem pin baixava
  `astro@7.5.2` avulso e caía em **prompt interativo** — não-TTY na API → falha em 100% dos publishes.
- **Correção:** sob o mesmo mutex do motor Git — (1) `npm ci` idempotente no clone persistente
  (`--no-audit --no-fund --ignore-scripts --include=dev --prefer-offline`, pulando quando
  `node_modules/astro` e `@astrojs/check` já existem); (2) `node_modules` do clone exposto ao worktree
  por **symlink/junction**, removido logo após o check; (3) `npm run check` com o **binário local**
  (nunca `npx` remoto) em ambiente não-interativo (`CI=1`, `ASTRO_TELEMETRY_DISABLED=1`, `NO_COLOR=1`).
  O `422 ASTRO_CHECK_FAILED` passou a devolver o **tail real** (10 linhas, teto de 4 KB) em vez do
  *head* — o gate continua (o bug era a execução, não a verificação). O boot aquece as deps
  (`warmSiteDeps`). Cobertura em `apps/api/tests/astro-check-pipeline.test.ts`.

### P0-6 — `npm ci` do site dava `401` no GitHub Packages (`9de24ee`)

- **Sintoma:** o publish mascarava a falha como *"astro check falhou (timeout: 600000ms)"*.
- **Causa raiz:** o clone do site depende do pacote **privado** `@estudemarxismo/shared` (GitHub
  Packages) e o container do CMS não tinha `NODE_AUTH_TOKEN`; o `npm ci` falhava com `E401`.
- **Correção:** o publish injeta a credencial do registry em `NODE_AUTH_TOKEN` no env do `npm ci` **e**
  do `npm run check`, com precedência: **(a)** `NODE_AUTH_TOKEN` do ambiente; **(b)** token de
  instalação do GitHub App **restrito a `packages: read`** (`createPackagesTokenProvider`, cacheado em
  memória ~5 min antes de `expires_at`); **(c)** sem nenhum dos dois → **503
  `PUBLISH_REGISTRY_AUTH_MISSING`** com mensagem acionável (`RegistryAuthError`,
  [`apps/api/src/observability/errors.ts:87`](../../apps/api/src/observability/errors.ts),
  [`apps/api/src/routes/publish.ts:145`](../../apps/api/src/routes/publish.ts)), nunca o "timeout"
  genérico. O log separa os estágios (`site.deps.install_failed` × `site.deps.check_failed`) e o 422
  carrega `stage` + o `stderr` real. Cobertura: 16 casos em `apps/api/tests/astro-check-pipeline.test.ts`.
- **Pendência de ativação:** em produção ainda falta a credencial (ver §6).

#### Follow-up (17/12) — classificação do 403 + docs honestas + warm honesto

- **Docs mentiam:** `docs/arquitetura-cms.md`, `.env.example` e o runbook prometiam que
  `Packages: Read-only` no App resolveria o registry npm. **Não resolve** — o GitHub Packages
  npm só autentica **PAT (classic)** com `read:packages`. Textos corrigidos (§2 de
  [`../runbooks/github-app.md`](../runbooks/github-app.md), [`../runbooks/incidentes.md`](../runbooks/incidentes.md)).
- **Erro mal-classificado:** o `403`/`E403`/`E401` do `npm ci` caía em
  `site.deps.install_failed` → **422 `ASTRO_CHECK_FAILED` stage:install**. Agora é classificado
  por `isRegistryAuthFailure` (código `E401`/`E403`, `401 Unauthorized`/`403 Forbidden`/
  `Permission installation not allowed`/`unauthenticated` em `npm.pkg.github.com`) → **503
  `PUBLISH_REGISTRY_AUTH_MISSING`** com o hint do PAT; **pacote/versão inexistente (`E404`/
  `ETARGET`) segue 422**, contrato preservado. Log próprio: `site.deps.install_auth_failed`.
  **Detalhe que decidia o fix:** o `npm ci` roda com `npm_config_loglevel=error` (o check segue
  `silent`) — com `silent` o npm não emite NADA no stderr (comprovado contra o npm real neste
  host), e sem o `npm error code E401/E403` não havia o que classificar.
- **Warm honesto:** deps em cache ⇒ `npm ci` pulado ⇒ log `site.deps.warm_skipped
  { installed: true, credentialExercised: false }` (o antigo `warm_ok {"installed":false}` dava
  a entender que o caminho de credencial havia sido validado). `warm_ok` agora só quando o
  `npm ci` roda de fato.

---

## 3. Operações de produção

### 3.1 Coolify / auto-deploy

- O **auto-deploy** voltou a disparar por **webhook do GitHub App** durante esta janela. A fila do
  Coolify (`application_deployment_queues` no Postgres do container `coolify-db`, consultada por SSH na
  VPS) mostra os deploys finais **criados ~1 s depois do push**:

  | Deploy | Status | Criado | Finalizado | Commit |
  | :--- | :--- | :--- | :--- | :--- |
  | `74` | finished | 17/12/2026 13:06:21 | 13:08:42 | `9de24ee` |
  | `73` | finished | 17/12/2026 12:42:49 | 12:45:14 | `5a74b9c` |
  | `72` | finished | 17/12/2026 12:31:21 | 12:32:13 | *(diagnóstico do auto-deploy)* |
  | `71` | finished | 17/12/2026 04:55:45 | 04:57:59 | `9ac5d87` |
  | `70` | finished | 17/12/2026 04:23:08 | 04:25:35 | — |
  | `69` | finished | 17/12/2026 02:05:44 | 02:06:34 | — |
  | `68` | finished | 17/12/2026 02:04:12 | 02:05:05 | — |
  | `67` | finished | 17/12/2026 02:01:10 | 02:02:02 | — |
  | `66` | finished | 17/12/2026 01:56:27 | 01:59:02 | — |
  | `65` | **failed** | 17/12/2026 01:52:35 | 01:52:58 | — |
  | `64` | **failed** | 17/12/2026 01:21:44 | 01:22:05 | — |
  | `63` | **failed** | 17/12/2026 01:20:48 | 01:21:13 | — |

  Os três deploys **falhos** (`63`–`65`) ocorreram entre 01:20 e 01:52, no meio da madrugada, e foram
  seguidos de deploys concluídos. **A causa dessas falhas não está registrada no repositório — não
  rastreado** (não inferimos motivo).

- **Prova de versão (tag da imagem = SHA):** o container em produção roda a imagem com o SHA do commit:

  ```text
  gi420cyg12gm6d82vlp3fpqa-20261217T130621  gi420cyg12gm6d82vlp3fpqa:9de24ee0d9f84f02cd2f995ca69c06f17be51bc0  Up (healthy)
  ```

  (verificado por `sudo -n docker ps` na VPS; o sufixo do container é o timestamp do deploy `74`).

### 3.2 Cloudflare Access e exposição controlada do health

- O painel segue protegido: **raiz `302`** para o login do Access.
- `/api/health` ganhou **public path override** (bypass) no Access — sem ele o probe recebia a tela de
  login e o monitor reportava "up" **sempre** (falso-verde). Verificado: `200` no endpoint com JSON
  completo (`db`/`wal`/`migrations`/`repo`).

### 3.3 Uptime e alertas (`#59`)

- **UptimeRobot Free** (plano do dono): monitor do **site** (`https://estudemarxismo.com.br`, HTTP) +
  monitor do **CMS** (`https://central.estudemarxismo.com.br/api/health`) em **Keyword monitoring**
  (incidente quando `"status":"ok"` **não** existe — cobre o falso-verde de `3xx`). Alertas por
  **e-mail** (Telegram não está disponível no plano Free do UptimeRobot).
- **Alert sink interno** (`ea13bee`, Fase 4.9): `ALERT_WEBHOOK_URL` + `ALERT_TELEGRAM_CHAT_ID` no
  Coolify — **testado de dentro do container: HTTP 200, `ok:true`, mensagem entregue** (bot
  `@EstudeMarxismoBot`). Cobre 5xx, `astro_check` e `PUBLISHER_NOT_CONFIGURED`, com *dedupe* de 10 min e
  *best-effort*. O secret `ALERT_WEBHOOK_URL` também foi configurado no GitHub Actions do repo `cms`
  para o step `if: failure()`.
- **Runbook:** [`../runbook-observabilidade.md`](../runbook-observabilidade.md).

### 3.4 Backup (`#16`)

- Serviço `backup` no [`docker-compose.yml:102-116`](../../docker-compose.yml) roda
  `scripts/backup-sqlite.mjs --loop` (1×/dia por default) no volume `cms_backups`; `scripts/restore-sqlite.mjs`
  faz o caminho de volta (`--verify-only` disponível). Camadas opcionais (cifra AES-256-GCM, upload S3/R2
  por SigV4 sem SDK, ping no Healthchecks) são **opt-in**: ausentes → `warn` e o backup local segue.
- Procedimento completo e **ações do dono** em [`../runbooks/backup-restore.md`](../runbooks/backup-restore.md).

---

## 4. Decisões consolidadas

| ADR | Decisão | Status | Origem |
| :--- | :--- | :--- | :--- |
| [`adr-0009`](../adr/adr-0009-feedback-visual-sync-acervo.md) | Feedback visual de operações assíncronas — spinner inline + `aria-busy`, banner verde **transitório** com a contagem real do sync, banner vermelho **persistente** com "Tentar de novo" e skeleton de primeira carga (`SiteCatalogFeedback`) | Proposto | card `t_5c9487c7` |

Decisões operacionais tomadas nesta onda:

- **D-O1 — O catálogo tem estado explícito.** A ausência de sincronização é um **estado da UI**
  (`synced: false`), não uma lista vazia silenciosa. *Fonte:* `39eddde`.
- **D-O2 — "Ativo" é o default, "publicado" é exceção explícita.** O acervo publicado vive no banco como
  espelho do sync e **não** polui as listas de trabalho. *Fonte:* `7fe02be`, `43c4255`, `71c66fe`.
- **D-O3 — Erro de publish precisa ser acionável.** `503 PUBLISH_REGISTRY_AUTH_MISSING` com `hint` de
  correção substitui "timeout genérico"; o 422 carrega `stage` (`install`/`check`) e o `stderr` real.
  *Fonte:* `5a74b9c`, `9de24ee`.
- **D-O4 — O rodapé de versão é prova de deploy.** A versão exibida no painel vem de
  `GET /api/version`, alimentada por `APP_COMMIT_SHA`/`APP_BUILT_AT` no build Docker — e a tag da imagem
  no container é a mesma prova. *Fonte:* `d1b0b07` ([Fase 4](HANDOFF_FASE_4_HARDENING_E_GOLIVE.md) §3).

---

## 5. Estado da suíte e verificação externa (17/12/2026, sobre `9de24ee`)

- **CI:** run [`50059816794`](https://github.com/estudemarxismo/cms/actions/runs/50059816794) = `success`
  (job `quality`, com lint/typecheck/test/build/coverage/exports-doc/markdownlint).
- **Testes:** a suíte chegou a **319 testes** (44 arquivos) nos cards de P0/P0b — o número por momento
  está nos cards (`t_33060fbf`: 309; `t_4862a309`/`t_46754967`: 319).
- **Lint:** 0 erros.
- **Produção (verificado agora, sem sessão):**

  ```bash
  curl -s -o /dev/null -w '%{http_code}\n' https://central.estudemarxismo.com.br/api/health  # 200
  curl -s -o /dev/null -w '%{http_code}\n' https://central.estudemarxismo.com.br/            # 302 (Access)
  curl -s -o /dev/null -w '%{http_code}\n' https://central.estudemarxismo.com.br/api/version # 302 (Access)
  ```

- **Imagem em produção:** tag = SHA do `HEAD` (`9de24ee…`), `Up (healthy)` (§3.1).

---

## 6. Pendências (ações do dono)

1. **`#16` — ligar o offsite do backup:** criar o bucket **R2** e colar
   `BACKUP_R2_ENDPOINT`/`BACKUP_R2_BUCKET`/`BACKUP_R2_ACCESS_KEY_ID`/`BACKUP_R2_SECRET_ACCESS_KEY` no
   Coolify; gerar e guardar a `BACKUP_ENCRYPTION_KEY` em cofre (sem ela o restore de `.db.enc` é
   impossível); criar o check no **Healthchecks.io** (`BACKUP_HEALTHCHECKS_URL`). A issue só fecha
   quando o backup diário rodar com offsite + monitor ativos.
2. **P0b do publish em produção:** definir `NODE_AUTH_TOKEN` = **PAT (classic) com `read:packages`**
   no env do app no Coolify. É o **único** caminho: o GitHub Packages npm **não** autentica
   *installation tokens* do App, então `Packages: Read-only` no App **não** resolve (mint 201, mas
   `npm ci` → `403 Permission installation not allowed to Read organization package`). Sem o PAT, o
   publish em produção segue respondendo `503 PUBLISH_REGISTRY_AUTH_MISSING` (comportamento
   intencional, mas o fluxo não completa).
3. **PR [`#74`](https://github.com/estudemarxismo/cms/pull/74) — runbook de auto-deploy:** o fix do
   webhook foi aplicado e comprovado; falta **mergear o PR** (card `t_0d7c6a0d`). Opcional para fechar o
   critério ao pé da letra: um commit vazio na `main` para exercitar o gatilho.
4. **`t_834f16b9` — decisão sobre o aviso *"Weak key"* do Coolify:** a chave é a *private key* RSA 2048
   do GitHub App (exigência do GitHub para JWT RS256); Ed25519 não se aplica. Falta decidir entre
   aceitar+documentar, migrar o clone para deploy key SSH, ou reportar upstream.
5. **`#17` — escopo restante da Fase 4:** hardening de segurança final e go-live em
   `admin.estudemarxismo.com.br` (hoje o painel é servido em `central.estudemarxismo.com.br`).
