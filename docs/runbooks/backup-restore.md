# Runbook — Backup e Restore do SQLite (CMS)

**Escopo:** o banco operacional do CMS — **SQLite** em `node:sqlite` + `drizzle-orm/sqlite-proxy`
(`apps/api/src/db/client.ts:20`). Fase 4.1 / issue **#16**.

> **Status da automação.** Rotina **automatizada** desde a Fase 4.1: o script
> `scripts/backup-sqlite.mjs` roda no serviço `backup` do `docker-compose.yml`
> (loop diário), gera snapshots consistentes, verifica integridade, aplica
> retenção (14 diários + 4 semanais), e — quando configurado — cifra e envia para
> o Cloudflare R2 e pinga o Healthchecks. O procedimento **manual** da §2 continua
> válido como *fallback* (host sem o serviço, recuperação pontual).

---

## 1. Arquitetura da rotina automática

| Peça | Onde | O quê |
| :--- | :--- | :--- |
| Script | `scripts/backup-sqlite.mjs` | Snapshot (`node:sqlite` *online backup API*), `PRAGMA integrity_check` na cópia, cifra AES-256-GCM opcional, retenção, upload R2 opcional, ping Healthchecks opcional. |
| Script (par) | `scripts/restore-sqlite.mjs` | Decifra (se `.db.enc`), verifica integridade e grava o destino; `--verify-only` para só conferir. |
| Agendamento | serviço `backup` do `docker-compose.yml` **ou** Scheduled Task do Coolify | `node scripts/backup-sqlite.mjs` (1×/dia; intervalo em `BACKUP_INTERVAL_SECONDS`). **Em produção o serviço `backup` do compose não roda — o Coolify usa build pack `dockerfile`; ver §2.1/§2.2.** |
| Volume de dados | `cms_data:/data` | Banco de produção (`/data/cms.db`). Montado **rw** (o WAL exige o `-shm`), mas a conexão é **readOnly** — o script nunca escreve no banco. |
| Volume de backups | `cms_backups:/backups` | Snapshots persistentes. Sobrevive a redeploys. |

### Por que um serviço próprio (e não cron/systemd no host)

- O container `cms` é **recriado a cada deploy** — um loop dentro dele morreria no restart e o agendamento se perderia.
- A VPS gerenciada por **Coolify** não expõe de forma confiável cron/systemd do host; tirar o agendamento do compose tornaria o backup dependente de ação manual (o oposto do objetivo).
- O serviço `backup` usa a **mesma imagem** do cms (mesmo Dockerfile, reusa camadas) e é o único que enxerga `cms_backups`. `depends_on: cms: service_healthy` garante que o banco já existe quando o primeiro ciclo roda.

### Como o snapshot é feito (por que não `cp`)

O boot liga **WAL mode** (`apps/api/src/db/client.ts:30`). Em WAL, transações commitadas podem
viver no `cms.db-wal` e **ainda não** estar no `cms.db`. Copiar o `.db` com `cp` produz um
arquivo inconsistente. O script usa a **online backup API** do SQLite (`backup()` de
`node:sqlite`, equivalente a `sqlite3 .backup`): abre a origem **read-only** e grava um
**arquivo único e autocontido** (a cópia é comutada para `journal_mode=DELETE` e os
`-wal`/`-shm` são removidos). Nenhuma dependência externa: só módulos nativos do Node.

---

## 2. Ativação no Coolify (realidade verificada) e procedimento manual (fallback)

### 2.1 Como o serviço `backup` roda hoje (verificado em 18/12/2026)

O CMS é deployado pelo Coolify como uma **Application** com **build pack `dockerfile`**
(uuid `gi420cyg12gm6d82vlp3fpqa`, projeto `estude-marxismo`, fqdn
`central.estudemarxismo.com.br`) — ou seja, **um único container**. O Coolify **gera o próprio
compose** a partir do `Dockerfile` e **ignora o `docker-compose.yml` do repositório**.

> **Consequência direta:** os serviços `cloudflared` e **`backup`** do `docker-compose.yml`
> **não rodam em produção**. O `cloudflared` é substituído pelo proxy (Traefik) do Coolify, que
> serve o domínio; e o **loop de backup do serviço `backup` nunca foi ativado**. Antes de achar
> que "o backup já está rodando", confirme: `docker ps` no host mostra **um** container do CMS
> (`gi420cyg12gm6d82vlp3fpqa-<timestamp>`), sem `estudemarxismo-cms-backup`.

| Item | Valor real em produção |
| :--- | :--- |
| Tipo do recurso | Application / build pack `dockerfile` (container único) |
| `docker-compose.yml` do repo | **não usado** pelo Coolify (só serve para deploy manual) |
| Volume do banco | `gi420cyg12gm6d82vlp3fpqa_cms-data` → `/data` (contém `cms.db`, `cms.db-wal`, `cms.db-shm`) |
| Volume do site | `gi420cyg12gm6d82vlp3fpqa_site-repo` → `/workspace/site` |
| Volume de backups | **não existe** (o `cms_backups` do compose nunca foi criado) |
| Scripts na imagem | `scripts/backup-sqlite.mjs` e `scripts/restore-sqlite.mjs` presentes (`Dockerfile:46`) |
| `DATABASE_PATH` no container | ausente → default `/data/cms.db` |

O Coolify prefixa os nomes de volume com o uuid do recurso — por isso um recurso *novo* teria
outro prefixo e **não** enxergaria o banco, a menos que aponte explicitamente para
`gi420cyg12gm6d82vlp3fpqa_cms-data`.

**Evidência (execução real no container de produção, 18/12/2026, banco lido read-only):**

```text
docker exec <cms> node scripts/backup-sqlite.mjs --db /data/cms.db --out /tmp/bkdrill
{"msg":"backup.snapshot_ok","file":"cms-backup-20261218T222858Z.db","sizeBytes":1085440,"encrypted":false,"integrity":"ok"}
{"msg":"backup.upload_disabled","reason":"BACKUP_R2_* ausente (no-op)"}
docker exec <cms> node scripts/restore-sqlite.mjs --in /tmp/bkdrill/<arquivo> --verify-only
{"msg":"restore.integrity_ok","encrypted":false,"sizeBytes":1085440}
```

Ou seja: a imagem do CMS **já roda backup/restore**; falta apenas **agendar** o ciclo e definir as
envs `BACKUP_*`.

### 2.2 Caminho de ativação

**Opção A (recomendada) — *Scheduled Task* do Coolify na aplicação do CMS.**
Não cria recurso novo, reusa a imagem, as envs e o volume do CMS. O scheduler do Coolify
(`php artisan schedule:work`) está ativo no container `coolify`.

1. Coolify → aplicação **estudemarxismo-cms** → **Scheduled Tasks** → **Add**.
2. **Command:** `node scripts/backup-sqlite.mjs`
   (o `DATABASE_PATH` default `/data/cms.db` já aponta para o banco).
3. **Frequency:** diária (ex.: `0 3 * * *`).
4. **Destino dos snapshots** — o container do CMS **não** monta `/backups`. Duas variantes:
   - **A1 (mais simples):** defina `BACKUP_DIR=/data/backups` na aplicação. Os snapshots ficam no
     volume persistente `cms_data` (sobrevivem a redeploys); a durabilidade real vem do R2 offsite.
   - **A2 (separa backup do banco):** adicione um volume persistente `/backups` à aplicação
     (**Persistent Storage → Add Volume**) e deixe `BACKUP_DIR=/backups` (default). Exige um
     redeploy para o mount entrar.
5. As **6 envs `BACKUP_*` ficam na própria aplicação** (runtime); o `docker exec` do scheduled task
   as herda — **nada a duplicar**.

*Limitação:* se o CMS estiver em redeploy no minuto agendado, o ciclo do dia é pulado — o
dead-man's switch do Healthchecks (§3.3) alerta nesse caso.

**Opção B (alternativa, fiel ao compose) — segundo recurso no Coolify rodando o serviço `backup`.**

1. Criar um recurso **Docker Compose** (mesmo repositório, arquivo dedicado, ex.:
   `docker-compose.backup.yml`) ou um **Service** com o serviço `backup` do compose.
2. O volume de dados precisa apontar para o **mesmo** volume da aplicação, declarado como externo:

   ```yaml
   volumes:
     cms_data:
       external: true
       name: gi420cyg12gm6d82vlp3fpqa_cms-data
     cms_backups:
   ```

3. Volume próprio `cms_backups:/backups` para os snapshots.
4. **Duplicar** as 6 envs `BACKUP_*` nesse recurso (o Coolify **não** compartilha envs entre
   recursos).

*Vantagens:* loop isolado (sobrevive a redeploys do CMS) e separação backup/banco.
*Custo:* recurso extra, wiring de volume externo e envs duplicadas.

### 2.3 Procedimento manual (fallback)

Use quando o backup agendado não estiver disponível ou para um snapshot pontual.

| Pré-requisito | Observação |
| :--- | :--- |
| Acesso ao host da VPS (SSH) com `docker` | Para localizar volumes e rodar o dump. |
| Cliente `sqlite3` | O container `cms` **não** traz `sqlite3` (`node:24-alpine`). Use o script novo (Node) ou um container efêmero com `sqlite3`. |
| Saber o caminho do banco em produção | Default: **`/data/cms.db`** (`DATABASE_PATH`), no volume `cms_data`. |

**Opção A — script novo (recomendado, sem instalar nada):**

```bash
# do host, com o projeto buildado/clonado:
docker compose run --rm backup node scripts/backup-sqlite.mjs --db /data/cms.db --out /backups
```

**Opção B — container efêmero com `sqlite3`** (equivalente ao histórico):

```bash
# .backup: snapshot consistente; destino NA RAIZ do volume de dados
docker run --rm -v <projeto>_cms_data:/data alpine sh -c "apk add --no-cache sqlite && \
  sqlite3 /data/cms.db \".backup '/data/cms-backup-$(date -u +%Y%m%dT%H%M%SZ).db'\""
# validação
docker run --rm -v <projeto>_cms_data:/data alpine sh -c "apk add --no-cache sqlite && \
  sqlite3 /data/cms-backup-<STAMP>.db 'PRAGMA integrity_check;'"   # espera: ok
```

Tire o arquivo do servidor (backup no mesmo host não protege contra perda do host).

---

## 3. Camadas opcionais (cifra, offsite e monitor)

Todas **opt-in por env** (ver `.env.example`). Ausentes → **no-op com `warn`** e o backup
local segue normalmente. **Nunca** quebram o ciclo.

### 3.1 Cifra dos snapshots

```bash
# gere uma chave AES-256 e guarde em cofre (sem ela o restore de .db.enc é impossível):
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
# defina no .env:
BACKUP_ENCRYPTION_KEY=<base64 de 32 bytes>
```

Com a chave definida, cada snapshot vira `cms-backup-<STAMP>.db.enc`
(AES-256-GCM: `magic || iv || tag || ciphertext`). A chave é **obrigatória** para subir
o backup ao R2 (recusamos enviar backup em claro).

### 3.2 Envio offsite ao Cloudflare R2

Só ocorre quando **as quatro** `BACKUP_R2_*` **e** `BACKUP_ENCRYPTION_KEY` estão definidas.
O upload é um `PUT` S3 com **AWS Signature V4** implementado em `node:crypto` (sem SDK).

**Criação do bucket (ação do dono):**

1. No painel Cloudflare → **R2** → **Create bucket**. Sugestão de nome: `estudemarxismo-cms-backups`. Deixe **privado** (sem acesso público — são dados de produção).
2. **R2 → Manage API Tokens → Create API Token** com permissão **Object Read & Write** restrita **a este bucket**.
3. Anote: **Access Key ID** e **Secret Access Key** (o secret só aparece uma vez) e o **endpoint** `https://<accountid>.r2.cloudflarestorage.com` (o *Account ID* aparece no dashboard do R2).
4. Preencha no `.env` da VPS:

   ```bash
   BACKUP_R2_ENDPOINT=https://<accountid>.r2.cloudflarestorage.com
   BACKUP_R2_BUCKET=estudemarxismo-cms-backups
   BACKUP_R2_ACCESS_KEY_ID=<access key id>
   BACKUP_R2_SECRET_ACCESS_KEY=<secret access key>
   BACKUP_R2_PREFIX=backups
   ```

5. Redeploy do serviço `backup` (Coolify ou `docker compose up -d --build backup`). O próximo ciclo deve logar `backup.uploaded` com `bucket`/`key`.
6. **Teste de leitura offsite** (recomendado): baixe um objeto com `aws s3 cp s3://<bucket>/backups/<arquivo> . --endpoint-url <endpoint>` (ou `rclone`) e rode `restore-sqlite.mjs --verify-only`.

### 3.3 Dead-man's switch (Healthchecks.io)

1. Em [healthchecks.io](https://healthchecks.io) (Free), crie um check (ex.: período 1 dia,
   grace ~1 h). Copie a **Ping URL**.
2. `BACKUP_HEALTHCHECKS_URL=https://hc-ping.com/<uuid>` no `.env`.
3. O script pinga `GET <url>` no fim OK e `GET <url>/fail` quando o ciclo falha. Sem a env → sem ping.

---

## 4. Contributors — rodar/conferir localmente

```bash
npm run backup -- --db <caminho> --out <dir>   # um ciclo
npm run restore -- --in <artefato> --verify-only
```

Evidência real (banco descartável em tmp, 17/12/2026): snapshot `ok`, `integrity=ok`,
restore cifrado com contagem idêntica (`users=3`, `content_items=2`). Ver §7.

---

## 5. Restore passo a passo (produção)

> **Isto é destrutivo para o estado atual.** Antes de sobrescrever, **salve o banco atual**
> (mesmo que suspeito). Pare a API primeiro.

1. **Pare o CMS** — Coolify: app do CMS → **Stop**; ou no host: `docker compose stop cms`
   (o `cloudflared` fica sem upstream — esperado).
2. **Preserve o banco atual** (renomeie, não apague) e **remova o WAL/SHM** (WAL órfão de
   outro banco corrompe o restore):

   ```bash
   docker run --rm -v <projeto>_cms_data:/data alpine sh -c "\
     mv /data/cms.db      /data/cms.pre-restore-$(date -u +%Y%m%dT%H%M%SZ).db 2>/dev/null; \
     rm -f /data/cms.db-wal /data/cms.db-shm; true"
   ```

3. **Restaure o snapshot** com o script novo (decifra, verifica integridade e grava):

   ```bash
   # coloque o artefato em /backups (ou onde o serviço vê) e restaure:
   docker compose run --rm backup node scripts/restore-sqlite.mjs \
     --in /backups/cms-backup-<STAMP>.db.enc --out /data/cms.db --force
   # espera nos logs: restore.integrity_ok e restore.written
   ```

   Sem cifra (`BACKUP_ENCRYPTION_KEY` vazio), use o `.db` direto — o script detecta que não é cifrado.

4. **Suba o CMS** — Coolify: **Start**/**Redeploy**; ou `docker compose up -d cms`.
5. As migrações rodam **no boot** (`createDatabase` + runner versionado). O log mostra
   `database.ready` com `appliedMigrations`.

### Validar o restore

```bash
# 1) Health profundo: status "ok", migrations.pending == []
curl -fsS https://central.estudemarxismo.com.br/api/health | jq '{status, checks}'
# 2) Migrações aplicadas (espera 0001..0008)
docker compose run --rm backup node -e "const{DatabaseSync}=require('node:sqlite');\
  const d=new DatabaseSync('/data/cms.db',{readOnly:true});\
  console.log(d.prepare('SELECT version FROM schema_migrations ORDER BY version').all());"
# 3) Contagens batem com o snapshot
docker compose run --rm backup node -e "const{DatabaseSync}=require('node:sqlite');\
  const d=new DatabaseSync('/data/cms.db',{readOnly:true});\
  console.log(d.prepare('SELECT count(*) c FROM content_items').get());"
```

- Check `db.ok=true`, `wal.journalMode="wal"`, `migrations.pending=[]`
  (`apps/api/src/health.ts:107`, `:122`, `:149`).
- Migrações esperadas: `0001`–`0008` (`apps/api/src/db/migrations/runner.ts`).

---

## 6. Retenção

- **14 diários** (`BACKUP_RETENTION_DAILY`) + **4 semanais** (`BACKUP_RETENTION_WEEKLY`),
  política *grandfather-father-son* implementada em `selectBackupsToPrune`.
- O tier semanal preserva o snapshot mais recente de cada semana ISO **além** da janela
  diária, então na prática ficam ~14–18 arquivos. Deletados são logados em
  `backup.retention_applied`.

---

## 7. Evidência (execução real, banco descartável)

Sessão de 17/12/2026 (nenhum toque no DB de produção — banco de teste em tmp):

```text
# backup em claro
{"msg":"backup.snapshot_ok","file":"cms-backup-20261217T030952Z.db","sizeBytes":12288,"encrypted":false,"integrity":"ok"}
{"msg":"backup.upload_disabled","reason":"BACKUP_R2_* ausente (no-op)"}
# backup cifrado (com BACKUP_ENCRYPTION_KEY)
{"msg":"backup.snapshot_ok","file":"cms-backup-20261217T030953Z.db.enc","sizeBytes":12322,"encrypted":true,"integrity":"ok"}
# retenção (mesmo dia → mantém o mais recente)
{"msg":"backup.retention_applied","deleted":["cms-backup-20261217T030952Z.db"]}
# restore --verify-only
{"msg":"restore.integrity_ok","encrypted":true,"sizeBytes":12288}
# restore real
{"msg":"restore.written","outPath":".../restored/cms.db","sizeBytes":12288}
# dados restaurados
users {"c":3} · content_items {"c":2} · integrity ok
```

Suíte automatizada: `apps/api/tests/backup-sqlite.test.ts` (25 testes) — SigV4 contra
vetores independentes, cifra, retenção, ciclo backup→restore em tmp e camadas best-effort.

---

## 8. Ações do dono (pendentes)

| # | Ação | Onde |
| :-- | :--- | :--- |
| 1 | Criar bucket R2 privado + API token (Object Read & Write no bucket) | §3.2 |
| 2 | Definir `BACKUP_ENCRYPTION_KEY` (gerar e guardar em cofre) | §3.1 |
| 3 | Criar check no Healthchecks.io e definir `BACKUP_HEALTHCHECKS_URL` | §3.3 |
| 4 | Colar as 6 envs `BACKUP_*` na aplicação **estudemarxismo-cms** (Coolify → Environment Variables, *runtime*) | §3.1–§3.3 |
| 5 | **Escolher o caminho de ativação** (§2.2) e ativá-lo: **A** = Scheduled Task na aplicação (+ `BACKUP_DIR`); **B** = segundo recurso com o serviço `backup` | §2.2 |
| 6 | Conferir o 1º ciclo: log `backup.uploaded` (R2) e ping no Healthchecks | §3.2/§3.3 |

> **O caminho antigo ("redeploy do serviço `backup`") não se aplica.** O Coolify **não** usa o
> `docker-compose.yml` do repositório (§2.1) — não há serviço `backup` para redeployar. Ativar
> exige **criar o agendamento** (Scheduled Task) ou um **segundo recurso** — ver §2.2.

---

## Quem chamar

| Situação | Acionar |
| :--- | :--- |
| Restore necessário / banco corrompido | **@be** (dono do back-end). |
| Volume/disco da VPS, serviço `backup`, volume `cms_backups` | **@infra**. |
| Chave de cifra perdida / bucket R2 / Healthchecks | Dono (**Pedro**). |

**Refs deste runbook (verificadas):** `scripts/backup-sqlite.mjs`, `scripts/restore-sqlite.mjs`,
`apps/api/tests/backup-sqlite.test.ts`, `docker-compose.yml` (serviço `backup`),
`Dockerfile` (COPY dos scripts), `apps/api/src/index.ts:32`, `apps/api/src/db/client.ts:20`,
`:30`, `apps/api/src/db/migrations/runner.ts`, `apps/api/src/health.ts:107`, `:122`, `:149`,
`.env.example` (bloco `BACKUP_*`).
