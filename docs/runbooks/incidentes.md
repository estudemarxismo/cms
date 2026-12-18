# Runbook — Incidentes (CMS)

**Escopo:** `estudemarxismo/cms` (API Hono + painel). Fase 6 / issue **#67**.
Base de sinais e canais: [`runbook-observabilidade.md`](../runbook-observabilidade.md).

Uso: ache o **sintoma** na tabela, siga o **diagnóstico** e a **ação**. Sinais citados
(`event`/`code`) são os que o CMS realmente emite.

> **Correlação sempre por `reqId`.** Toda resposta traz `X-Request-Id` e toda linha de log
> carrega o `reqId` (`apps/api/src/observability/middleware.ts`). Guarde-o antes de ir ao log.

---

## Tabela sintoma → diagnóstico → ação

| Sintoma | Diagnóstico | Ação |
| :--- | :--- | :--- |
| **API devolvendo 500 em série** | Boundary de erro (`apps/api/src/observability/errors.ts:107`) mapeia exceção não tratada para `500 INTERNAL_ERROR` e emite `request.error` + alerta `request.error` (só 5xx: `:155`). Exceções ficam em `audit_logs.action = 'system.unhandled_error'` (`apps/api/src/observability/errors.ts:44`). | Pegue o `reqId` do alerta/Telegram → `docker compose logs cms \| jq 'select(.reqId=="<id>")'`. Veja o `error`/`stack`. Se a causa for o **banco**, ver as linhas de DB abaixo. Alerta de 5xx é **deduplicado por `code`+path** (cooldown 10 min) — não espere uma rajada. |
| **`503 PUBLISHER_NOT_CONFIGURED`** ao publicar | `siteRepo`/`githubClient` ausentes → o motor Git/GitHub não subiu. Emite `publish.publisher_not_configured` (`apps/api/src/routes/publish.ts:98`, `:101`). | Confira as **3 vars** `GITHUB_APP_ID`, `GITHUB_APP_INSTALLATION_ID`, `GITHUB_APP_PRIVATE_KEY_BASE64` e o `SITE_REPO_PATH` (`apps/api/src/index.ts:48`). Env quebrado = reinicie o container/`docker compose up -d`. Config completa em [`github-app.md`](./github-app.md). |
| **`503 PUBLISH_REGISTRY_AUTH_MISSING`** ao publicar | O `npm ci` do clone não autenticou (ou foi **recusado**) no registry npm privado (`@estudemarxismo/shared` no GitHub Packages): sem `NODE_AUTH_TOKEN`, divergente/sem `read:packages`, ou um *installation token* do App (que o npm **não** aceita). Emite `site.deps.install_auth_failed` (`apps/api/src/git/site-repo.ts`, `installSiteDepsIfNeeded`). | Defina `NODE_AUTH_TOKEN` = **PAT (classic) com `read:packages`** no ambiente do CMS e reinicie. `Packages: Read-only` no GitHub App **não** resolve (npm só autentica PAT classic). Confirme com `curl -H "Authorization: Bearer <PAT>" https://npm.pkg.github.com/@estudemarxismo/shared`. Ver [`github-app.md`](./github-app.md) §2. |
| **`422 ASTRO_CHECK_FAILED` / `astro_check falhando`** | O `astro check` no worktree reprovou o conteúdo antes do PR → alerta `publish.astro_check_failed` (`apps/api/src/routes/publish.ts:186`, `:199`); o status editorial **não** muda. Com `stage: 'install'`, a falha foi do `npm ci` por motivo **que não é credencial** (pacote/versão inexistente etc. — ver a linha do `503 PUBLISH_REGISTRY_AUTH_MISSING` para credencial). | Corrija o apontado em `outputSummary` (com `stage: 'install'`, o tail real do `npm ci`). Se for ambiente sem toolchain (dev/E2E), `RUN_ASTRO_CHECK=false` desliga (`apps/api/src/index.ts:115`). Timeout por `ASTRO_CHECK_TIMEOUT_MS` (default 120000 — `apps/api/src/git/site-repo.ts:25`). |
| **`409 PUBLISH_BRANCH_CONFLICT`** ao publicar | Push da `editorial/<slug>` rejeitado por **divergência** (`stale info`/`rejected`/`fetch first`/`non-fast-forward`): a branch editorial mudou (ou mudou entre o `ls-remote` e o push). **Nada foi sobrescrito.** Emite `site.publish.push_failed { subcode: 'BRANCH_CONFLICT' }` (`apps/api/src/git/site-repo.ts`, `pushBranch`) + auditoria `draft.publish_branch_conflict`. Alerta nível **`warn`** (conflito acionável, não é falha de servidor). | **Publique novamente** — o push refaz o lease explícito com o SHA atual e conclui (retry sem limpeza manual). Se persistir (ex.: outra publicação está mesclando a mesma branch), remova a `editorial/<slug>` no repositório do site e republique. Não é mais um `500` genérico. |
| **`409 STALE_DRAFT`** ao publicar | A revisão avançou em relação à versão que a aba carregou (`content_revisions.version` ≠ `expectedVersion`) — concorrência otimista do ADR-0010a (+ Errata 2). Dois caminhos: (a) a edição chegou **antes** do publish → o guard de entrada recusa **sem** tocar o repositório/GitHub (`resolvePublishVersionGuard`, `apps/api/src/routes/publish.ts`); (b) a edição chegou **durante** o publish (janela do push) → a revalidação fresca dentro da transação final recusa, **não grava bookkeeping** (`publish_requests`/`pr_open`) e **compensa** fechando o PR (`closePullRequest`) e apagando a branch (`deleteRemoteBranch`) — **exceto** se o PR **já foi mesclado**, quando **não** fecha nem apaga (a branch fica como evidência) e emite o alerta `publish.stale_after_merge`. Nos dois, a resposta traz `currentVersion` + `lastEditedBy`/`lastEditedAt` (quem/quando). Não gera alerta (conflito do cliente) — só o caso (b) com merge vencido emite alerta. | **Recarregue o rascunho e publique novamente** — a UI reenvia a versão carregada e o 409 só aparece quando ela ficou obsoleta. Se vier **`400 VALIDATION_ERROR`** com "informe `expectedVersion`", o cliente está desatualizado (versão antiga da UI, sem o ADR-0010a): atualize o CMS. Se aparecer o alerta **`publish.stale_compensation_failed`** (não deu para fechar o PR/apagar a branch) ou **`publish.stale_after_merge`** (o PR venceu e foi mesclado), faça a limpeza/revisão **manual** no repositório do site. |
| **`409 PUBLISH_IN_PROGRESS`** ao publicar | Já existe um publish **em andamento** para a MESMA revisão (double-click/multi-aba): o **single-flight lock** in-process por `revisionId` do ADR-0010b recusou a segunda requisição na hora (`acquirePublishLock`, `apps/api/src/services/publish-lock.ts`) e devolveu `{ startedAt }`. **Nada foi escrito** na 2ª tentativa; o 1º publish segue normalmente. Não gera alerta (conflito do cliente, não do servidor). | **Aguarde** o publish em andamento concluir (o botão reabilita quando ele termina) e **publique novamente** se ainda for necessário — é o caminho esperado do double-click, **não** uma falha do servidor. Se aparecer sem ninguém publicando, procure um publish **preso** de outra aba: o lock vive só no processo atual e é liberado no `finally` (sucesso/erro/timeout). |
| **`502 PUBLISH_GIT_PUSH_DENIED`** ao publicar | Push recusado por **permissão**: `Write access to repository not granted` / `403` — o GitHub App está sem **`Contents: Read and write`** no repo `site`. Emite `site.publish.push_failed { subcode: 'PERMISSION_DENIED' }` + auditoria `draft.publish_push_denied`. | No GitHub: **App → Permissions → Repository permissions → Contents = Read and write** e **aceite** a permissão na instalação (`Install App`). Depois republique. Ver [`github-app.md`](./github-app.md). |
| **`502 PUBLISH_GIT_PUSH_FAILED`** ao publicar | Não foi possível ler o SHA atual da branch remota (`git ls-remote`) antes do push — o publish **abortou sem sobrescrever** (subcódigo `LEASE_UNAVAILABLE`). Emite `site.publish.push_failed { subcode: 'LEASE_UNAVAILABLE' }` + auditoria `draft.publish_push_failed`. | É conectividade/DNS/credencial entre o CMS e o GitHub (não é lease implícito: o motor nunca cai para esse caminho). Confira a rede do container e as envs do App; republique. |
| **Webhook do GitHub sem entrega** | (a) rota **inativa**: sem `GITHUB_WEBHOOK_SECRET` → `503 WEBHOOK_NOT_CONFIGURED` (`apps/api/src/routes/webhooks.ts:76`); (b) **assinatura divergente** → `401 INVALID_SIGNATURE` (`:93`); (c) evento não é `pull_request/closed`+`merged` → `202 ignored_action` (`:113`); (d) PR nunca vira `published`. | No GitHub: **App → Advanced → Recent Deliveries** (veja o status HTTP e o corpo). Iguale o secret dos dois lados. Fallback manual: `POST /api/drafts/:id/sync-pr` (`apps/api/src/routes/publish.ts`). Passo a passo em [`github-app.md`](./github-app.md) §5. |
| **`SQLITE_BUSY` / DB locked** | Escrita concorrente; `busy_timeout` (5000 ms) esgotado (`apps/api/src/db/client.ts:33`). Sozinho, o app serializa transações (`apps/api/src/db/client.ts:162`); o problema costuma ser **processo externo** escrevendo no mesmo arquivo. | Encerre outros processos que abram o `cms.db` (scripts, `sqlite3` interativo). Nunca rode dois CMSs no mesmo volume. Se persistir, verifique I/O do disco da VPS. |
| **`/api/health` degraded / container `unhealthy`** | Check **crítico** falhando → HTTP 503 → container unhealthy → `cloudflared` **não sobe** (`apps/api/src/health.ts:207`, `:227`; `docker-compose.yml:71`). | Leia o JSON: `db` (SELECT 1), `wal` (`journal_mode` debe ser `wal`), `migrations` (`pending`). Corrija conforme o check. `repo` é **informativo** (clone do site criado no 1º publish). |
| **`wal.journalMode` ≠ `wal`** | Banco aberto sem WAL → volume provavelmente **read-only**/sem permissão de escrita (`apps/api/src/db/client.ts:30`). | Confirme permissão no volume `cms_data`. Restauração fora do padrão pode ter deixado `-wal` órfão (ver [`backup-restore.md`](./backup-restore.md) §4.2). |
| **`migrations.pending` não vazio** | Migração nova não aplicada (boot não rodou). | Reinicie a API; o runner aplica no boot (`apps/api/src/db/migrations/runner.ts:75`). |
| **`Checksum mismatch na migração …`** | Conteúdo de uma migração já aplicada foi alterado (`apps/api/src/db/migrations/runner.ts:120`). | **Nunca** edite migração aplicada — crie uma nova versão. (Auto-heal cobre só o checksum legado — `:112`.) |
| **Deploy vermelho (Coolify)** | Build/runtime falhou. | **No painel (Coolify):** abra **Deployment Logs** e comece pela **primeira** linha de erro (não pelo resumo final). Se for runtime, veja **Runtime Logs**. Procedimento e rollback em [`deploy-rollback.md`](./deploy-rollback.md) §3. |
| **Disco cheio na VPS** | Logs sem rotação, dumps antigos, imagens retidas. | Os logs do compose já têm rotação `max-size 10m`/`max-file 3` (`docker-compose.yml:56`). **No painel (Coolify):** revise **Image retention**; no host: `docker system prune`. Mova os dumps de backup **para fora** (`backup-restore.md` §2.4). |
| **Certificado expirado** | O host do painel é servido por **Cloudflare Tunnel** (TLS termina na Cloudflare); cert do túnel/edge. O CMS não serve TLS próprio. | **No painel (Cloudflare):** verifique o certificado/edge e o túnel (`cloudflared`). Confirmar `cloudflared` *running* (`docker-compose.yml:62`). Acione **@infra**. |
| **Login redireciona / `401` e some a sessão** | `MISSING_ACCESS_TOKEN`/`INVALID_ACCESS_TOKEN` (`apps/api/src/auth/middleware.ts:92`, `:70`) — Access mal configurado ou JWT expirado. | Verifique `CF_ACCESS_TEAM_DOMAIN`/`CF_ACCESS_AUD` (`apps/api/src/auth/cloudflare-access.ts:24`). A UI limpa a sessão via `onAuthFailure` (`AGENTS.md` §3). |
| **`503 AUTH_MISCONFIGURED`** | Token presente, mas verificador JWT não criado (faltam as duas vars do Access) — `apps/api/src/auth/middleware.ts:57`. | Defina `CF_ACCESS_TEAM_DOMAIN` **e** `CF_ACCESS_AUD` (`apps/api/src/index.ts:64`). |
| **`403 USER_NOT_PROVISIONED` / `USER_INACTIVE`** | JWT válido, mas e-mail fora do CMS ou usuário desativado (`apps/api/src/auth/middleware.ts:106`, `:117`). | Cadastre/reative em `/api/users` (webmaster) ou semeie via `INITIAL_WEBMASTER_EMAIL` (`apps/api/src/db/client.ts:60`). |
| **`403 FORBIDDEN_ROLE`** | Papel sem permissão para a ação (`apps/api/src/auth/middleware.ts:132`). | Confirme o papel (`escritor`/`revisor`/`webmaster`). |
| **Boot aborta: `[FATAL] Configuração insegura`** | `NODE_ENV=production` **e** `DEV_AUTH_EMAIL` preenchido **ou** `E2E_MOCK_GITHUB=1` (`apps/api/src/config/boot-guard.ts:29`, `:56`). | Remova a variável de produção. Redeploy. |
| **Publicar → mudança nunca chega ao PR** | Cheque o caminho antes do Git: `409 GRAPH_INTEGRITY` (grafo inválido — `apps/api/src/routes/publish.ts:81`), `400 MEDIA_VALIDATION_ERROR` (imagem/GIF sem dimensões), `409 INVALID_STATUS_TRANSITION` (status editorial). | Corrija conforme o `error`/`fieldErrors` da resposta. |
| **Página 404 no site após o merge do PR de publicação** | O arquivo gerado tem `status: rascunho`/`arquivado`/`excluido` no frontmatter (ou no JSON) → o `content-store.ts` do site só gera rota para `status === 'publicado'`. Causa histórica (P0, 17/12): o publish serializava o `status` **cru** do payload do rascunho. **Status do SITE ≠ status editorial do CMS** — o publish agora **força** `publicado` (`applySiteLifecycleStatus`, `apps/api/src/git/serializer.ts`, chamado em `preparePublishContent`). | No repo `site`, abra `src/content/<tipo>/pt-br/<slug>.mdx` (ou `.json`) e confira o `status` do frontmatter. Se **não** for `publicado`, o arquivo foi gerado por uma versão antiga do CMS ou foi editado à mão: rode o **novo publish** (branch `editorial/<slug>` → PR) com esta correção, ou ajuste o campo para `publicado` e mescle. Para conteúdo sob licença de terceiros, `status: publicado` exige `revisao_direitos_autorais: true` (schema do site). |
| **CI vermelho no `main`** | Job `quality`/`e2e` falhou (``.github/workflows/ci.yml`). | Veja o run no GitHub; o step final `if: failure()` posta em `ALERT_WEBHOOK_URL` (``.github/workflows/ci.yml:80`). Corrija e reenvie. |

---

## Escalonamento

1. **Alerta** chega no Telegram do dono com `event`/`code`/`reqId`
   ([`runbook-observabilidade.md`](../runbook-observabilidade.md) §2).
2. Identifique o sintoma na tabela e aplique a ação.
3. Sem resolução: **@infra** (infra/VPS/Coolify) ou **@be** (back-end) conforme a linha, com o
   `reqId` e o JSON do `/api/health`.
4. Decisão de negócio (reverter release, mexer em dados): **Dono (Pedro)** via **@pm**.

---

## Quem chamar

| Domínio | Responsável |
| :--- | :--- |
| API/servidor, regras, banco | **@be** |
| VPS, Coolify, Cloudflare Tunnel/Access, disco | **@infra** |
| Conteúdo editorial, Grafo, licenças | **@be** + revisor/webmaster |
| Prioridade / comunicação externa | **@pm** / **Dono (Pedro)** |

**Refs deste runbook (verificadas):** `apps/api/src/observability/errors.ts:44`, `:107`, `:155`,
`apps/api/src/observability/middleware.ts`, `apps/api/src/routes/publish.ts:81`, `:98`, `:101`,
`:186`, `:199`, `apps/api/src/routes/webhooks.ts:76`, `:93`, `:113`,
`apps/api/src/db/client.ts:30`, `:33`, `:60`, `:162`,
`apps/api/src/db/migrations/runner.ts:75`, `:112`, `:120`, `apps/api/src/health.ts:207`, `:227`,
`apps/api/src/auth/middleware.ts:57`, `:70`, `:92`, `:106`, `:117`, `:132`,
`apps/api/src/auth/cloudflare-access.ts:24`, `apps/api/src/config/boot-guard.ts:29`, `:56`,
`apps/api/src/index.ts:48`, `:64`, `:115`, `apps/api/src/git/site-repo.ts:25`,
`docker-compose.yml:56`, `:62`, `:71`, `.github/workflows/ci.yml:80`.
