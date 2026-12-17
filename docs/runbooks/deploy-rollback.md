# Runbook — Deploy e Rollback (CMS)

**Escopo:** `estudemarxismo/cms` — o **painel** (`central.estudemarxismo.com.br`), container
`cms` + `cloudflared` na VPS Oracle, publicado por **Coolify** a partir do `Dockerfile` do
repositório (`README.md:14`, `docker-compose.yml:9`). Fase 6 / issue **#67**.

> **Atenção — não confundir os dois deploys.**
>
> - **Este runbook** cobre o **CMS** (painel), deployado por **Coolify** (build da imagem
>   `Dockerfile` + runtime `docker-compose.yml`).
> - O **site** (`estudemarxismo.com.br`) é um portal **estático** e usa outra rota: **GitHub
>   Actions** → `wrangler` → Cloudflare Workers, decidida no
>   [`adr-0003`](../adr/adr-0003-modelo-deploy-github-actions.md) e disparada ao **merge de PR**
>   no repositório `estudemarxismo/site` (o CMS só abre o PR — `apps/api/src/routes/publish.ts:220`).
>   Rollback do site = reverter o commit/PR lá, **não** é o assunto deste documento.

---

## Pré-requisitos

| Item | Como conseguir |
| :--- | :--- |
| Acesso ao **painel do Coolify** | Conta com papel Owner/Admin no projeto do CMS. |
| Acesso ao **host** da VPS (SSH) para `docker`/`docker compose` | Necessário para os passos de verificação e para o rollback por `.env`. |
| `curl` + `jq` na máquina de quem opera | Para checar `/api/health` e `/api/version`. |
| Saber **qual release** está no ar e qual é o alvo do rollback | `curl -s https://central.estudemarxismo.com.br/api/version` (ver §2). |
| CI do commit-alvo **verde** | `.github/workflows/ci.yml` — não se publica commit que não passou no CI. |

---

## 1. Deploy normal

O CMS é um app do tipo **Dockerfile** no Coolify. Um deploy corresponde a **reconstruir a
imagem do `Dockerfile`** e trocar o container.

### 1.1 Preparar o release

1. Garanta que o `main` está verde no CI (job `quality` + `e2e`):

   ```bash
   gh run list -R estudemarxismo/cms --branch main --limit 5
   ```

2. (Opcional, releases versionadas) corte uma tag `v0.y.z` pelo workflow de release — isso
   consolida o `CHANGELOG.md` (`docs/README.md:34`):

   ```bash
   gh workflow run cut-release.yml -f bump=patch
   ```

### 1.2 Disparar o deploy

> **Deploy automático pós-CI (card `t_0c6a590d`, 17/12/2026).** Um push em `main` **não** dispara
> mais o auto-deploy do Coolify (o toggle foi desligado). O deploy é disparado pelo workflow
> `.github/workflows/deploy-cms.yml` (`workflow_run` do CI) **só depois do CI verde**. Ou seja:
> o **caminho normal** é *mergear o PR e esperar o CI* — o deploy vem sozinho. Os passos manuais
> abaixo valem como **fallback** (CI/API fora do ar) ou para um deploy fora do fluxo. Detalhes e
> prova em [`github-app.md`](./github-app.md) §9.

- **No painel (Coolify):** abra a aplicação do CMS → botão **Deploy** (primeiro deploy) ou
  **Redeploy** (aplicar mudanças de código/`Dockerfile`/build args). Confirme na janela e
  acompanhe em **Deployment Logs**.
- **Alternativa por CLI/API do Coolify:** o deploy pode ser disparado pelo webhook/API da
  aplicação (o endpoint aceita `uuid` ou `tag`). Use a opção do painel como caminho padrão.

> **Metadados de versão no build.** `/api/version` lê `APP_VERSION` / `APP_COMMIT_SHA` /
> `APP_BUILT_AT`, injetados como **build args** (`Dockerfile:26`,
> `docker-compose.yml:17`). Para o commit aparecer no painel:
>
> - **No painel (Coolify):** em **Environment Variables**, crie `APP_COMMIT_SHA` com o valor
>   `$SOURCE_COMMIT` (variável predefinida do Coolify) e defina **Build time** = *Available
>   during build*; em **Advanced > Build > Source commit availability**, marque *Available
>   during build* (por padrão o Coolify exclui `SOURCE_COMMIT` do build para preservar cache).
>   Defina também `APP_VERSION` (ex.: a tag) e `APP_BUILT_AT`.
> - Sem esses valores, `commit`/`builtAt` voltam **`null`** (nunca inventados) —
>   `apps/api/src/version.ts:85`.
> - **Desde o card `t_0c6a590d`** as três envs são injetadas **automaticamente** pelo workflow de
>   deploy (`PATCH .../envs/bulk` antes do deploy), com `is_buildtime=true`; não é mais preciso
>   configurá-las à mão. O passo documentado acima continua válido como alternativa/fallback.

### 1.3 Aguardar o health subir

O `cloudflared` só sobe **depois** do `cms` ficar `healthy` (`docker-compose.yml:71`,
`depends_on: cms: condition: service_healthy`). O health é **profundo** (`apps/api/src/health.ts:207`).

---

## 2. Como saber que deu certo

```bash
# 1) Health profundo: espera HTTP 200 e status "ok"
curl -fsS https://central.estudemarxismo.com.br/api/health | jq '{status, version, checks}'

# 2) Versão no ar: commit == o commit do deploy
curl -fsS https://central.estudemarxismo.com.br/api/version | jq .
#    → { version, commit: "abcdef0", builtAt: "...", env: "production" }
```

Confirmações:

- `status: "ok"` e todos os checks **críticos** verdes: `db.ok`, `wal.journalMode == "wal"`,
  `migrations.pending == []` (`apps/api/src/health.ts:107`, `:122`, `:149`).
- `commit` em `/api/version` **bate** com o SHA do release.
- **No painel (Coolify):** a aplicação aparece *running/healthy* e **Deployment Logs** termina
  sem erro. Em **Runtime Logs**, a API loga `server.listening` + `database.ready`
  (`apps/api/src/index.ts:122`).

> **Cloudflare Access:** `/api/health` é pública **na aplicação**, mas o **Access** atua antes,
> no hostname. Para o `curl` externo e o monitor de uptime funcionarem, precisa existir uma
> política de **Bypass** para `/api/health` (ver
> [`runbook-observabilidade.md`](../runbook-observabilidade.md) §5). Sem isso, o probe recebe a
> tela de login (200/302). `/api/version` **não** precisa de bypass (o consumidor é o painel
> autenticado).

---

## 3. Rollback para a release anterior

> **Coolify:** um **rollback repõe uma imagem anterior que ainda está retida no servidor**.
> Ele **não** reverte migrações de banco, não restaura armazenamento persistente nem muda
> serviços externos (fonte: *Coolify Docs — Rollbacks*). Ou seja: **código** volta; **dados
> não**. Se a release mexeu no schema/dados, trate em conjunto com o
> [`backup-restore.md`](./backup-restore.md).

### 3.1 Antes de reverter (checagens)

1. A imagem do alvo aparece em **Rollback → Available images** (use **Reload images** se a
   lista estiver velha). Só tags de **commit** e de **pull request** suportam rollback; a
   imagem em execução não é selecionável.
2. As **variáveis de ambiente e runtime atuais** são compatíveis com a imagem antiga.
3. As mudanças de schema dessa janela são **retrocompatíveis** (a migração do runner é
   *forward-only* e idempotente — `apps/api/src/db/migrations/runner.ts:75`; **não** há
   `down`). Um rollback de imagem **não** desfaz uma migração já aplicada.

### 3.2 Reverter

- **No painel (Coolify):** abra a aplicação → **Rollback** → em *Available images* selecione a
  implantação anterior que funcionava → **Roll back to this image** → acompanhe em
  **Deployment Logs**.
- **Via API do Coolify (opcional):** `POST /applications/{uuid}/rollback` com
  `{ "commit": "<tag>" }` (token precisa de `deploy`). A lista vem de
  `GET /applications/{uuid}/rollback-images`.

### 3.3 Verificar após reverter

Repita o **§2**. Confirmar que o `commit` em `/api/version` voltou ao release anterior e que
`/api/health` está `ok`.

> **Retenção de imagens.** O rollback depende da retenção: **No painel (Coolify)** →
> app → **Image retention** → **Images to keep** → **Save changes**. Se a aplicação **não**
> empurra para um registry Docker, uma imagem removida pela limpeza **deixa de** aparecer como
> alvo de rollback.

### 3.4 Rollback por configuração (quando o problema é env, não código)

Se o deploy subiu com uma **variável errada** (ex.: `DEV_AUTH_EMAIL` definido em produção — a
API **aborta o boot** com `exit(1)`, `apps/api/src/config/boot-guard.ts:56`):

1. Corrija o valor em **Environment Variables** (painel do Coolify) — ou no `.env` da VPS, se
   o deploy for por `docker compose`.
2. **Redeploy** (mudança de variável de **build** exige rebuild; variável **runtime** exige
   recriar o container). Revalide o §2.

---

## 4. Janela e comunicação

- **Janela de manutenção:** antes de um deploy planejado, **pause o monitor de uptime**
  (UptimeRobot → *Maintenance Window*) para evitar alarme falso
  ([`runbook-observabilidade.md`](../runbook-observabilidade.md) §6).
- **Comunique** no canal do time (dono) o **release/commit** e a janela prevista, antes e
  depois.
- O egress de alertas do CMS (5xx/`astro_check`/env quebrado) e o alerta de falha de CI
  continuam ativos durante o deploy — alerta real não precisa de pausa
  ([`runbook-observabilidade.md`](../runbook-observabilidade.md) §2).

---

## 5. Nota — aviso "Weak key" da chave do GitHub App (risco aceito)

O Coolify marca a chave de clone do CMS (`github-app-estudemarxismo-cms`) como **"Weak key — RSA
2048 bits"**. Ela **não é uma deploy key SSH**, e sim a **private key RSA do GitHub App** usada
como fonte de clone — o aviso é um **falso positivo estrutural** e **não some rotacionando** (o
GitHub só emite App keys RSA 2048; Ed25519 é inviável). **Risco aceito conscientemente pelo dono
(17/12/2026)** — a chave só assina JWT de ~1 h e não dá acesso SSH. Rotina de higiene: **revisar
anualmente** e **rotacionar se vazar** (procedimento em
[`github-app.md`](./github-app.md) §7 e [`rotacao-segredos.md`](./rotacao-segredos.md)). **Não**
tentar trocar por Ed25519 — quebraria o deploy.

---

## Quem chamar

| Situação | Acionar |
| :--- | :--- |
| Deploy vermelho / container não sobe | **@infra** (Coolify/VPS), com o link do **Deployment Logs** e o `reqId`/`event` do alerta. |
| `/api/health` degradado (db/wal/migrations) | **@be** (dono do back-end), com o JSON dos `checks`. |
| Banco/estado corrompido na janela | **@be** + [`backup-restore.md`](./backup-restore.md). |
| Suspeita de breach / secret vazado | **@infra** + [`rotacao-segredos.md`](./rotacao-segredos.md). |
| Decisão de negócio (adiar/reverter release) | **Dono (Pedro)** via **@pm**. |

**Refs deste runbook (verificadas contra o working tree):** `README.md:14`,
`docker-compose.yml:9`, `:71`, `:17`, `:31`, `Dockerfile:26`, `apps/api/src/app.ts:83`, `:97`,
`apps/api/src/health.ts:207`, `apps/api/src/version.ts:85`, `apps/api/src/index.ts:122`,
`apps/api/src/config/boot-guard.ts:56`, `apps/api/src/db/migrations/runner.ts:75`,
`apps/api/src/routes/publish.ts:220`, `docs/adr/adr-0003-modelo-deploy-github-actions.md`.
