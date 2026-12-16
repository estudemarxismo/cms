# Runbook — Backup e Restore do SQLite (CMS)

**Escopo:** o banco operacional do CMS — **SQLite** em `node:sqlite` + `drizzle-orm/sqlite-proxy`
(`apps/api/src/db/client.ts:20`). Fase 6 / issue **#67**.

> **Status da automação.** **Ainda não existe** rotina automatizada de backup. A tabela
> `backup_runs` está no schema mas **sem uso em runtime** — reservada à Fase 4.1 / issue
> **#16** (backup do SQLite → R2), ainda `OPEN` (`apps/api/src/db/schema.ts:62`,
> `docs/limpeza-fase6.md:16`). Este runbook documenta o procedimento **manual** até lá.

---

## Pré-requisitos

| Item | Observação |
| :--- | :--- |
| Acesso ao **host** da VPS (SSH) com `docker` | Para localizar volumes e rodar o dump. |
| Cliente `sqlite3` | O container `cms` **não** traz `sqlite3` (imagem `node:24-alpine`, `Dockerfile:36`). Use um container efêmero com `sqlite3` montando o volume. |
| Cópia **fora** do servidor | Um backup no mesmo servidor não protege contra perda do servidor — leve o arquivo para o seu disco / R2. |
| Saber o caminho do banco em produção | Default de produção: **`/data/cms.db`** (`apps/api/src/index.ts:32`), no volume `cms_data` (`docker-compose.yml:27`). |

---

## 1. Por que WAL muda tudo

O boot liga **WAL mode** (`apps/api/src/db/client.ts:30`). Em WAL, transações commitadas podem
viver no arquivo **`cms.db-wal`** (e metadados em `cms.db-shm`) e ainda **não** estar no
`cms.db`. Consequências:

- **Nunca** copie só o `cms.db` (ex.: `cp`) com a API **rodando** — você perde o que está no
  WAL e pode levar um arquivo inconsistente.
- O caminho seguro é `sqlite3 .backup` ou `VACUUM INTO`, que geram um **snapshot consistente
  único** mesmo com escritores concorrentes (usam a *backup API* do SQLite).

---

## 2. Gerar o dump (consistente, com a API no ar)

1. Descubra o nome real do volume no host:

   ```bash
   docker volume ls | grep cms_data
   ```

2. Gere o snapshot com um container efêmero que monta o volume e instala o `sqlite3`:

   ```bash
   # .backup: snapshot consistente; grava o destino NA RAIZ do volume de dados
   docker run --rm \
     -v <projeto>_cms_data:/data \
     alpine sh -c "apk add --no-cache sqlite && \
       sqlite3 /data/cms.db \".backup '/data/cms-backup-$(date -u +%Y%m%dT%H%M%SZ).db'\""
   ```

   Alternativa (**`VACUUM INTO`**, gera um arquivo compacto e desfragmentado):

   ```bash
   docker run --rm \
     -v <projeto>_cms_data:/data \
     alpine sh -c "apk add --no-cache sqlite && \
       sqlite3 /data/cms.db \"VACUUM INTO '/data/cms-backup-$(date -u +%Y%m%dT%H%M%SZ).db'\""
   ```

   > Substitua `<projeto>` pelo nome do projeto do Compose/Coolify. Em Coolify, o volume pode
   > aparecer com um prefixo diferente — confirme no passo 1.

3. **Valide o snapshot** (integridade + sanidade):

   ```bash
   docker run --rm -v <projeto>_cms_data:/data alpine sh -c "apk add --no-cache sqlite && \
     sqlite3 /data/cms-backup-<STAMP>.db 'PRAGMA integrity_check;'"
   # espera: ok
   ```

4. **Tire o arquivo do servidor** (é a parte que dá valor ao backup):

   ```bash
   # do host, copie para fora (o destino é onde você guarda backups)
   docker run --rm -v <projeto>_cms_data:/data -v "$PWD":/out alpine \
     cp /data/cms-backup-<STAMP>.db /out/
   # depois, mova /out/cms-backup-<STAMP>.db para o seu armazenamento externo
   ```

### Onde guardar

- **Fora da VPS** (disco local do operador ou objeto/cripto). A evolução planejada (#16) é
  enviar para **Cloudflare R2**.
- Nomeie com o **timestamp UTC** (já no comando acima) para ordenar releases.

---

## 3. Como saber que deu certo

- `PRAGMA integrity_check;` responde **`ok`** (§2.3).
- O snapshot tem **tamanho plausível** (mesma ordem de grandeza do `cms.db`) e a **data**
  bate.
- Contagens de sanidade no snapshot (compare com a produção, devem ser próximas/iguais):

  ```bash
  sqlite3 /caminho/cms-backup-<STAMP>.db \
    "SELECT 'content_items', count(*) FROM content_items UNION ALL \
     SELECT 'users', count(*) FROM users UNION ALL \
     SELECT 'media_assets', count(*) FROM media_assets;"
  ```

---

## 4. Restore passo a passo

> **Isto é destrutivo para o estado atual.** Antes de sobrescrever, **salve o banco atual**
> (mesmo que suspeito) — você pode precisar dele para diagnosticar. Pare a API primeiro.

1. **Pare o CMS** (para nenhuma conexão segurar o arquivo):
   - **No painel (Coolify):** app do CMS → **Stop**.
   - **Ou no host:** `docker compose stop cms` (o `cloudflared` fica sem upstream — esperado).
2. **Preserve o banco atual** (renomeie, não apague):

   ```bash
   docker run --rm -v <projeto>_cms_data:/data alpine sh -c "\
     mv /data/cms.db      /data/cms.pre-restore-$(date -u +%Y%m%dT%H%M%SZ).db 2>/dev/null; \
     mv /data/cms.db-wal  /data/cms.pre-restore-$(date -u +%Y%m%dT%H%M%SZ).db-wal 2>/dev/null; \
     mv /data/cms.db-shm  /data/cms.pre-restore-$(date -u +%Y%m%dT%H%M%SZ).db-shm 2>/dev/null; \
     true"
   ```

   > Remover/renomear `-wal`/`-shm` é essencial: um WAL órfão de outro banco corrompe o
   > restore.
3. **Coloque o backup no lugar** como `/data/cms.db`:

   ```bash
   docker run --rm -v <projeto>_cms_data:/data -v "$PWD":/in alpine \
     cp /in/cms-backup-<STAMP>.db /data/cms.db
   ```

4. **Suba o CMS:**
   - **No painel (Coolify):** **Start**/**Redeploy**.
   - **Ou no host:** `docker compose up -d cms`.
5. **As migrações rodam no boot** automaticamente (não há comando manual): `createDatabase`
   aplica `PRAGMA journal_mode=WAL` e o runner versionado (`apps/api/src/db/client.ts:36`,
   `apps/api/src/db/migrations/runner.ts:75`). O log mostra `database.ready` com
   `appliedMigrations` (`apps/api/src/index.ts:124`).

### Validar o restore

```bash
# 1) Health profundo: status "ok", migrations.pending == []
curl -fsS https://central.estudemarxismo.com.br/api/health | jq '{status, checks}'

# 2) Migrações aplicadas no banco restaurado (espera 0001..0007)
docker run --rm -v <projeto>_cms_data:/data alpine sh -c "apk add --no-cache sqlite && \
  sqlite3 /data/cms.db 'SELECT version FROM schema_migrations ORDER BY version;'"

# 3) Contagens batem com o snapshot (§3)
docker run --rm -v <projeto>_cms_data:/data alpine sh -c "apk add --no-cache sqlite && \
  sqlite3 /data/cms.db \"SELECT count(*) FROM content_items;\""
```

- Check `db.ok=true`, `wal.journalMode="wal"`, `migrations.pending=[]`
  (`apps/api/src/health.ts:107`, `:122`, `:149`).
- As migrações esperadas são `0001`–`0007` (`apps/api/src/db/migrations/runner.ts:15`).

---

## 5. Rollback (desfazer um restore)

Se o restore foi o errado (restaurou versão antiga / corrompeu), **volte para a cópia
preservada** no passo §4.2, repetindo exatamente os passos §4.1–§4.4 trocando o arquivo de
origem por `cms.pre-restore-<STAMP>.db`. O restore **não** mexe no Git nem no site — o conteúdo
publicado no repositório do site segue pela rota do [`deploy-rollback.md`](./deploy-rollback.md).

---

## Quem chamar

| Situação | Acionar |
| :--- | :--- |
| Restore necessário / banco corrompido | **@be** (dono do back-end). |
| Volume/disco da VPS, espaço para o dump | **@infra**. |
| Corrupção com suspeita de hardware/RAM (já houve 2 BSODs de corrupção) | **@infra** + dono (**Pedro**). |
| Aprovar rotina automática de backup (#16) / destino R2 | Dono (**Pedro**) via **@pm**. |

**Refs deste runbook (verificadas):** `apps/api/src/index.ts:32`, `:124`,
`apps/api/src/db/client.ts:20`, `:30`, `:36`, `apps/api/src/db/migrations/runner.ts:15`, `:75`,
`apps/api/src/db/schema.ts:62`, `apps/api/src/health.ts:107`, `:122`, `:149`,
`docker-compose.yml:27`, `Dockerfile:36`, `docs/limpeza-fase6.md:16`.
