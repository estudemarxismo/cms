# Runbook — Backup e Restore do SQLite (CMS)

**Escopo:** o banco operacional do CMS — **SQLite** em `node:sqlite` + `drizzle-orm/sqlite-proxy`
(`apps/api/src/db/client.ts:20`). Fase 4.1 / issue **#16**.

> **Status da automação (validado em produção, 19/12/2026).** Rotina **automatizada e no ar**:
> o script `scripts/backup-sqlite.mjs` roda por uma **Scheduled Task do Coolify** (diária, `0 3 * * *`)
> na aplicação do CMS, gera snapshots consistentes, verifica integridade, cifra (AES-256-GCM),
> envia para o **Cloudflare R2** e pinga o Healthchecks. O 1º ciclo real, o objeto no R2 e um
> `restore-sqlite.mjs --verify-only` **a partir do objeto baixado do R2** foram comprovados — ver §2.4.
> O procedimento **manual** da §2.3 continua válido como *fallback* (recuperação pontual).

---

## 1. Arquitetura da rotina automática

| Peça | Onde | O quê |
| :--- | :--- | :--- |
| Script | `scripts/backup-sqlite.mjs` | Snapshot (`node:sqlite` *online backup API*), `PRAGMA integrity_check` na cópia, cifra AES-256-GCM opcional, retenção, upload R2 opcional, ping Healthchecks opcional. |
| Script (par) | `scripts/restore-sqlite.mjs` | Decifra (se `.db.enc`), verifica integridade **e a identidade do banco (B10)** e grava o destino; `--verify-only` para só conferir. |
| Agendamento (produção) | **Scheduled Task do Coolify** na aplicação do CMS | `node scripts/backup-sqlite.mjs --out /backups` (1×/dia, cron `0 3 * * *`). **O serviço `backup` do `docker-compose.yml` NÃO roda** — o Coolify usa build pack `dockerfile`; ver §2.1/§2.2. |
| Volume de dados | `gi420cyg12gm6d82vlp3fpqa_cms-data:/data` | Banco de produção (`/data/cms.db`). Montado **rw** (o WAL exige o `-shm`), mas a conexão é **readOnly** — o script nunca escreve no banco. |
| Volume de backups | `gi420cyg12gm6d82vlp3fpqa-cms-backups:/backups` | Snapshots persistentes. Sobrevive a redeploys. **Criado pelo dono em 19/12/2026** (ver §2.4, pitfall do `chown`). |

### Por que um serviço próprio (no compose) e o que mudou em produção

- O desenho original previa um serviço `backup` no `docker-compose.yml` (mesma imagem do cms,
  loop `--loop`). **Em produção ele nunca rodou**, porque o Coolify deploya o CMS como Application
  com build pack `dockerfile` e **ignora o compose do repositório** (§2.1).
- O container do CMS é **recriado a cada deploy**, então um loop dentro dele morreria no restart.
  A **Scheduled Task do Coolify** resolve isso: o agendamento vive no Coolify (não no container) e
  executa `docker exec` no container do CMS a cada dia — sobrevive a redeploys e herda as envs runtime.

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
| Volume de backups | `gi420cyg12gm6d82vlp3fpqa-cms-backups` → `/backups` (criado em 19/12/2026) |
| Scripts na imagem | `scripts/backup-sqlite.mjs` e `scripts/restore-sqlite.mjs` presentes (`Dockerfile:46`) |
| Usuário do container | `node` (uid 1000) — `Dockerfile:49` (`USER node`) |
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

Ou seja: a imagem do CMS **já roda backup/restore**; faltava **agendar** o ciclo e definir as
envs `BACKUP_*` — feito em 19/12/2026 (§2.4).

### 2.2 Caminho de ativação — **Opção A (Scheduled Task) escolhida e ativada**

**Opção A (recomendada, e a que está em produção) — *Scheduled Task* do Coolify na aplicação do CMS.**
Não cria recurso novo, reusa a imagem, as envs e o volume do CMS. O scheduler do Coolify
(`php artisan schedule:work`) está ativo no container `coolify`.

1. Coolify → aplicação **estudemarxismo-cms** → **Scheduled Tasks** → **Add**.
2. **Command:** `node scripts/backup-sqlite.mjs --db /data/cms.db --out /backups`
   (comando limpo/recomendado; o `DATABASE_PATH` default `/data/cms.db` torna `--db` opcional).
3. **Frequency:** diária (`0 3 * * *`).
4. **Container:** deixe **em branco** (default = o próprio container da aplicação).
5. As **6 envs `BACKUP_*` ficam na própria aplicação** (runtime); o `docker exec` do scheduled task
   as herda — **nada a duplicar**. O snapshot vai para `/backups` (volume persistente dedicado,
   §2.1); a durabilidade real vem do R2 offsite.

*Limitação:* se o CMS estiver em redeploy no minuto agendado, o ciclo do dia é pulado — o
dead-man's switch do Healthchecks (§3.3) alerta nesse caso.

> **Sobre `--loop=once`:** o parser do script só reconhece `--loop` sem valor (`a === '--loop'`),
> então **`--loop=once` é um argumento desconhecido silenciosamente ignorado** — o efeito é rodar
> **um** snapshot (que é o desejado numa Scheduled Task). Não quebra nada, mas prefira o comando
> limpo do passo 2. (`--loop` puro, com `BACKUP_INTERVAL_SECONDS`, é para o serviço de loop do compose.)

**Opção B (alternativa, fiel ao compose) — segundo recurso no Coolify rodando o serviço `backup`.**
Mantida como referência; **não** é o que está em produção.

1. Criar um recurso **Docker Compose** (mesmo repositório, arquivo dedicado, ex.: `docker-compose.backup.yml`).
2. O volume de dados precisa apontar para o **mesmo** volume da aplicação, declarado como externo:

   ```yaml
   volumes:
     cms_data:
       external: true
       name: gi420cyg12gm6d82vlp3fpqa_cms-data
     cms_backups:
   ```

3. Volume próprio `cms_backups:/backups` para os snapshots.
4. **Duplicar** as 6 envs `BACKUP_*` nesse recurso (o Coolify **não** compartilha envs entre recursos).

### 2.3 Procedimento manual (fallback)

Use quando o backup agendado não estiver disponível ou para um snapshot pontual.

| Pré-requisito | Observação |
| :--- | :--- |
| Acesso ao host da VPS (SSH) com `docker` (use `sudo -n docker`) | Para localizar volumes e rodar o dump. |
| Cliente `sqlite3` | O container `cms` **não** traz `sqlite3` (`node:24-alpine`). Use o script novo (Node) ou um container efêmero com `sqlite3`. |
| Saber o caminho do banco em produção | Default: **`/data/cms.db`** (`DATABASE_PATH`), no volume `cms_data`. |

**Opção A — script novo (recomendado, sem instalar nada):** rode o script **dentro** do container
do CMS (é o mesmo caminho que o agendador usa):

```bash
C=gi420cyg12gm6d82vlp3fpqa-<timestamp>   # docker ps | grep gi420cyg12gm6d82vlp3fpqa
sudo -n docker exec $C node scripts/backup-sqlite.mjs --db /data/cms.db --out /backups
```

**Opção B — container efêmero com `sqlite3`** (equivalente ao histórico):

```bash
# .backup: snapshot consistente; destino NA RAIZ do volume de dados
sudo -n docker run --rm -v gi420cyg12gm6d82vlp3fpqa_cms-data:/data alpine sh -c "apk add --no-cache sqlite && \
  sqlite3 /data/cms.db \".backup '/data/cms-backup-$(date -u +%Y%m%dT%H%M%SZ).db'\""
# validação
sudo -n docker run --rm -v gi420cyg12gm6d82vlp3fpqa_cms-data:/data alpine sh -c "apk add --no-cache sqlite && \
  sqlite3 /data/cms-backup-<STAMP>.db 'PRAGMA integrity_check;'"   # espera: ok
```

Tire o arquivo do servidor (backup no mesmo host não protege contra perda do host).

### 2.4 Validação em produção (19/12/2026) — 1º ciclo + R2 + restore drill

Caminho **Opção A** ativado pelo dono (envs + volume `/backups` + Scheduled Task + redeploy).
Comprovado de ponta a ponta (comandos equivalentes ao que o agendador executa; *logs reais*):

```text
# 1) ciclo de backup (sudo -n docker exec <cms> node scripts/backup-sqlite.mjs --out /backups)
{"msg":"backup.snapshot_ok","file":"cms-backup-20261219T020315Z.db.enc","sizeBytes":1085474,"encrypted":true,"integrity":"ok"}
{"msg":"backup.uploaded","bucket":"estudemarxismo-cms-backups","key":"backups/cms-backup-20261219T020315Z.db.enc","sizeBytes":1085474}
{"msg":"backup.healthcheck_ping","ok":true}

# 2) leitura offsite real: GET do MESMO objeto no R2 (SigV4, dentro do container, reusa o signer do script)
{"msg":"r2.get_ok","key":"backups/cms-backup-20261219T020315Z.db.enc","bytes":1085474}

# 3) restore drill sobre o objeto BAIXADO DO R2
{"msg":"restore.integrity_ok","encrypted":true,"sizeBytes":1085440}
```

- `--verify-only` sobre o artefato **baixado do R2** = a cópia offsite é decifrável e íntegra
  (1085440 bytes = tamanho do banco em claro; o arquivo cifrado tem 1085474).
- Scheduled Task confirmada no Coolify: `name=backup-sqlite`, `frequency=0 3 * * *`, `enabled=t`,
  `command=node scripts/backup-sqlite.mjs --loop=once --out /backups` (o `--loop=once` é inócuo, §2.2).
- Envs `BACKUP_*` **presentes** na aplicação: `BACKUP_R2_ENDPOINT`, `BACKUP_R2_BUCKET`,
  `BACKUP_R2_ACCESS_KEY_ID`, `BACKUP_R2_SECRET_ACCESS_KEY`, `BACKUP_ENCRYPTION_KEY`,
  `BACKUP_HEALTHCHECKS_URL`.

> **Pitfall crítico — dono do volume `/backups`.** O volume nomeado nasce `root:root` e o
> container roda como `node` (uid 1000): o 1º ciclo falhou com
> `{"msg":"backup.snapshot_failed","error":"unable to open database file"}` (o `node` não podia
> criar o snapshot em `/backups`). Correção aplicada **uma vez** (persiste no volume):

  ```bash
  sudo -n docker run --rm -v gi420cyg12gm6d82vlp3fpqa-cms-backups:/backups busybox:musl chown 1000:1000 /backups
  ```

> Se o volume de backups for **recriado** (ex.: removido no painel), repita o `chown`; o volume
> persistente mantém o dono entre redeploys normais. Confira antes/depois com
> `sudo -n docker exec <cms> sh -c 'ls -la /backups'` (esperado: `node node`).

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

A tag tem **16 bytes fixos** e o leitor passa `authTagLength: 16` ao
`createDecipheriv` (regra Semgrep `javascript.node-crypto.security.gcm-no-tag-length`,
card `t_7a1b3ad3`): sem a opção o Node inferiria o tamanho da tag a partir do
`setAuthTag`, aceitando uma tag de tamanho diferente de 16 **caso o formato evolua**.
Era **padrão latente, não falha explorável**: o leitor já fatia sempre `TAG_LEN`
bytes e o guard de tamanho mínimo barra payload curto, então tag truncada era
rejeitada antes e depois da correção. O formato **não mudou** (`EMBK1\n ||
iv 12 || tag 16 || ciphertext`), então snapshots gravados antes da correção continuam
legíveis — `apps/api/tests/backup-sqlite.test.ts` decifra um fixture gerado pelo
formato anterior e rejeita um artefato com tag curta.

O artefato cifrado é escrito de forma **atômica**: o corpo vai para `<snapshot>.ct`, o
cabeçalho + corpo para `<snapshot>.tmp` e só no fim há `rename` para o nome definitivo. Uma
falha no meio (disco cheio, OOM, `docker stop`) devolve `backup.encrypt_failed` com código
**`ENCRYPT_FAILED`**, remove os dois temporários **e** a cópia em claro do banco — nunca fica
um `.ct` órfão nem um `.enc` parcial. Sobras de um `SIGKILL` (que não roda o `finally`) são
varridas pela retenção depois de 1 h (§6).

### 3.2 Envio offsite ao Cloudflare R2

Só ocorre quando **as quatro** `BACKUP_R2_*` **e** `BACKUP_ENCRYPTION_KEY` estão definidas.
O upload é um `PUT` S3 com **AWS Signature V4** implementado em `node:crypto` (sem SDK).

> **Ciclo degradado (B1 + residuais R1/R2).** O snapshot local continua `ok:true`, mas o ciclo
> vira **degradado** (`result.degraded:true`) e o ping do monitor vai para `<url>/fail` (§3.3) em
> vez de verde sempre que o offsite **não existe de fato**:
>
> - **R2 parcial** — alguma `BACKUP_R2_*` definida sem as quatro obrigatórias (log
>   `warn backup.upload_config_partial` com os nomes das variáveis em falta): o operador acha que
>   tem offsite e o monitor concordava (achado R2 do review de `t_ce6d19f1`);
> - **R2 completo sem chave** — upload recusado (nunca subimos em claro, R5);
> - **R2 completo + chave + upload falhou** (`backup.upload_failed`/`backup.upload_timeout` — rede,
>   `4xx`/`5xx` ou timeout) ou a **verificação pós-PUT** falhou (`backup.upload_verify_failed`,
>   `uploaded:false`, B7).
>
> Sem nenhuma `BACKUP_R2_*` — as **quatro** credenciais; `BACKUP_R2_PREFIX` tem default e **não**
> conta — o no-op intencional (só snapshot local) **não** degrada. Um único `PUT` falho marca o ciclo
> como degradado e já deixa o check **Down**: o Healthchecks notifica a mudança de estado assim que
> recebe o `<url>/fail` (o *grace* só vale para um check **atrasado**, não para um `/fail` explícito).
> Com o agendamento diário, o próximo ciclo com sucesso devolve o check para Up — para absorver uma
> falha transitória de verdade seria preciso lógica de N falhas consecutivas no script (fora do escopo).
>
> **Rede com timeout (B4).** O upload, o `HEAD` da verificação e o ping usam
> `AbortSignal.timeout(BACKUP_NETWORK_TIMEOUT_MS)` (default `30000` ms). Se estourar, o log é
> `backup.upload_timeout` / `backup.healthcheck_timeout` — distinto de `backup.upload_failed` — e
> o ciclo **termina** mesmo com o R2/Healthchecks pendurado, em vez de travar o processo e a
> próxima execução agendada.

**Upload em streaming (B6).** O artefato **não** é carregado em memória: o `sha256`/`md5` e o
tamanho são calculados lendo o arquivo em blocos (`hashFile`) e o corpo do `PUT` vai por
*stream* (`createReadStream` + `Content-Length`). O pico de RSS do container é O(1) mesmo com um
snapshot de centenas de MB.

**Verificação pós-PUT (B7).** Um `PUT` aceito (`2xx`) **não** basta: depois dele o script faz um
`HEAD` assinado do objeto e compara `Content-Length` (obrigatório) e `ETag` (quando for um MD5
hex de 32 chars) com o artefato local. Só então loga `backup.uploaded` (`verified:true`). Objeto
ausente ou truncado no bucket vira `warn backup.upload_verify_failed` (`reason:
head_failed|content_length_missing|size_mismatch|etag_mismatch`) e **não** loga `uploaded` — um
backup truncado deixa de passar silencioso até o dia do restore (e, como `uploaded:false`, o
ciclo é marcado degradado).

**Bucket criado pelo dono em 19/12/2026:** `estudemarxismo-cms-backups` (privado), prefixo
`backups/` (default). Passos de (re)criação, se necessário:

1. No painel Cloudflare → **R2** → **Create bucket**. Nome: `estudemarxismo-cms-backups`. Deixe **privado** (dados de produção).
2. **R2 → Manage API Tokens → Create API Token** com permissão **Object Read & Write** restrita **a este bucket**.
3. Anote: **Access Key ID** e **Secret Access Key** (o secret só aparece uma vez) e o **endpoint** `https://<accountid>.r2.cloudflarestorage.com`.
4. Cole na **aplicação** `estudemarxismo-cms` (Coolify → Environment Variables, *runtime*):

   ```bash
   BACKUP_R2_ENDPOINT=https://<accountid>.r2.cloudflarestorage.com
   BACKUP_R2_BUCKET=estudemarxismo-cms-backups
   BACKUP_R2_ACCESS_KEY_ID=<access key id>
   BACKUP_R2_SECRET_ACCESS_KEY=<secret access key>
   BACKUP_R2_PREFIX=backups
   ```

5. Não há "redeploy do serviço `backup`" (§2.1): garanta a **Scheduled Task** (§2.2) e o próximo
   ciclo deve logar `backup.uploaded` com `bucket`/`key`.
6. **Teste de leitura offsite** (validado, §2.4): baixe um objeto e rode `restore-sqlite.mjs --verify-only`.
   O host **não** tem `aws`/`rclone`/`boto3` por padrão — baixe com o helper SigV4 *dentro* do container
   (reusa o `computeSigV4` do próprio `backup-sqlite.mjs`; ver §2.4) ou instale `aws-cli`/`rclone`.

### 3.3 Dead-man's switch (Healthchecks.io)

1. Em [healthchecks.io](https://healthchecks.io) (Free), crie um check (ex.: período 1 dia,
   grace ~1 h). O *grace* é o tempo de espera para um check **atrasado** — ele **não** absorve um
   ping `/fail` explícito, que marca o check Down na hora (§3.2). Copie a **Ping URL**.
2. `BACKUP_HEALTHCHECKS_URL=https://hc-ping.com/<uuid>` na aplicação.
3. O script pinga `GET <url>` no fim OK e `GET <url>/fail` quando o ciclo falha **ou fica
   degradado** (R2 parcial, R2 sem chave de cifra, upload/verificação que falhou — §3.2). Sem a
   env → sem ping. Cada ping tem timeout de `BACKUP_NETWORK_TIMEOUT_MS` (default 30 s; estouro ⇒
   log `backup.healthcheck_timeout`; timeout de upload ⇒ `backup.upload_timeout`). O registro de
   cada ping traz `ok` e `degraded`. Validado em produção: `{"msg":"backup.healthcheck_ping","ok":true}`
   (§2.4); os casos degradado (`/fail`) e timeout são cobertos por `apps/api/tests/backup-sqlite.test.ts`.

### 3.4 Retenção e imutabilidade do bucket R2 (B8)

**Problema.** Sem política no bucket, os objetos crescem **indefinidamente** (a retenção GFS da
§6 só vale para o disco local) e o token R2 — que hoje é **`Object Read & Write`** — pode
**apagar todos os backups**. Uma credencial comprometida, portanto, destrói o offsite *e* a
origem do restore.

> **Correção de premissa (20/12/2026).** A primeira versão desta seção assumia semântica do
> **AWS S3** — "Object Lock só liga na criação do bucket" + passo de versioning. **O Cloudflare
> R2 não tem Object Lock do S3 nem versioning**: `PutBucketVersioning` e
> `PutObjectLockConfiguration` não são implementados. O equivalente do R2 é a **Bucket lock
> rule** (prefixo + retenção), que vale para um bucket **já existente** e cobre objetos
> existentes e futuros. Doc: <https://developers.cloudflare.com/r2/buckets/bucket-locks/>.

**Aplicado (20/12/2026, painel Cloudflare — ação do dono).** Bucket `estudemarxismo-cms-backups`
→ **Settings → Bucket lock rules** → regra **`lock-backups-35d`**:

| Campo | Valor |
| :--- | :--- |
| Prefix | `backups/` |
| Retenção | **35 dias** |

A bucket lock **tem precedência sobre o lifecycle**: enquanto a retenção vale, `DELETE` e
*overwrite* dos objetos sob `backups/` são bloqueados (resposta `409 ObjectLockedByBucketPolicy`),
mesmo com o token `Object Read & Write`. Os backups ficam **imutáveis por ~35 dias** — uma
credencial comprometida não consegue destruir o offsite recente.

**Evidência (sonda do worker, 20/12/2026).** Com o token `Object Read & Write` de produção:

- `PUT backups/_lockprobe-<ts>.txt` → **200**; `DELETE` do mesmo objeto → **409
  `ObjectLockedByBucketPolicy`** ⇒ a regra cobre `backups/` (o objeto-sonda fica retido ~35 d).
- `PUT _lockprobe-outside-<ts>.txt` (fora de `backups/`) → **200**; `DELETE` → **204** ⇒ a regra é
  **por prefixo** (`backups/`), não o bucket inteiro.
- Leitura da config pelo token object-scoped (`GetBucketVersioning`,
  `GetBucketLifecycleConfiguration`, `GetObjectLockConfiguration`) → **403 `AccessDenied`**: a
  confirmação viável pelo worker é a **sonda de objeto**; a leitura da config exige token
  **Admin**.

**Decisão (dono).** Object Lock = **bucket lock rule aplicada no bucket existente**; a opção de
criar um bucket **novo** com Object Lock foi **descartada** (não se aplica ao R2). **Sem
versioning** (o R2 não implementa) e **sem mudança** de `BACKUP_R2_BUCKET`/token/Coolify.

**Lifecycle (expiração/retenção do offsite ≈ GFS local).** Segue sendo o mecanismo que
**expira** o offsite (Settings → Object lifecycle rules; prefix `backups/`, *Delete objects*,
**35 dias**). Como a bucket lock tem precedência, a expiração só age **após** os 35 dias de
retenção — a ordem é segura. O worker **não lê** a config de lifecycle (token object-scoped →
403); a evidência do que está ativo no painel vem do dono.

> **Ordem obrigatória:** só habilite uma regra de expiração **depois** de confirmar que o drill
> de restore lê o objeto **mais recente** — o drill de §2.4 já valida isso.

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

1. **Pare o CMS** — Coolify: app do CMS → **Stop**.
2. **Preserve o banco atual** (renomeie, não apague) e **remova o WAL/SHM** (WAL órfão de
   outro banco corrompe o restore):

   ```bash
   sudo -n docker run --rm -v gi420cyg12gm6d82vlp3fpqa_cms-data:/data alpine sh -c "\
     mv /data/cms.db      /data/cms.pre-restore-$(date -u +%Y%m%dT%H%M%SZ).db 2>/dev/null; \
     rm -f /data/cms.db-wal /data/cms.db-shm; true"
   ```

3. **Restaure o snapshot** com o script, **dentro** do container do CMS (decifra, verifica
   integridade e grava). Baixe primeiro o artefato do R2 se ele não estiver em `/backups` (`§3.2`):

   ```bash
   C=gi420cyg12gm6d82vlp3fpqa-<timestamp>
   # o artefato precisa estar visível dentro do container (ex.: copie para /backups do volume):
   sudo -n docker exec $C node scripts/restore-sqlite.mjs \
     --in /backups/cms-backup-<STAMP>.db.enc --out /data/cms.db --force
   # espera nos logs: restore.integrity_ok e restore.written
   ```

   Sem cifra (`BACKUP_ENCRYPTION_KEY` vazio), use o `.db` direto — o script detecta que não é cifrado.

   > **Nunca passe a chave por `--key` em produção (B9).** O container já tem
   > `BACKUP_ENCRYPTION_KEY` no runtime e o `docker exec` a herda — use a env. `--key` coloca a
   > chave no argv, visível em `ps` e no histórico do shell; reserve-o para um **drill local com
   > chave descartável**. O script emite `warn restore.key_on_argv` quando detecta `--key`.

   > **O restore recusa banco alheio (B10).** Antes de gravar, além do `PRAGMA integrity_check`, o
   > script confere que o artefato é um banco do CMS (tabelas `schema_migrations`, `users`,
   > `content_items`, `content_revisions`, `audit_logs`). Um SQLite íntegro de outro sistema é
   > recusado com `error restore.wrong_database` (código `WRONG_DATABASE`) — nada é gravado em
   > `/data/cms.db`. Se isso acontecer, o artefato baixado **não é** o backup do CMS.

   A gravação é **atômica** (achado **B3**): o script decifra e verifica na memória, escreve
   `<dest>.tmp` no **mesmo diretório**, faz `fsync` e só então `rename` para `/data/cms.db`.
   Se o disco encher, o container morrer no meio ou o `rename` falhar, sai
   `restore.write_failed` com código **`WRITE_FAILED`** e o `.tmp` é removido — o banco
   anterior (`.pre-restore-*`, passo 2) fica **intacto** e o destino nunca é truncado.
   Libere espaço e repita o passo 3; não tente "consertar" um parcial.

4. **Suba o CMS** — Coolify: **Start**/**Redeploy** (não `docker compose`, que não é usado em prod).
5. As migrações rodam **no boot** (`createDatabase` + runner versionado). O log mostra
   `database.ready` com `appliedMigrations`.

### Validar o restore

```bash
C=gi420cyg12gm6d82vlp3fpqa-<timestamp>
# 1) Health profundo: status "ok", migrations.pending == []
curl -fsS https://central.estudemarxismo.com.br/api/health | jq '{status, checks}'
# 2) Migrações aplicadas (espera 0001..0008)
sudo -n docker exec $C node -e "const{DatabaseSync}=require('node:sqlite');\
  const d=new DatabaseSync('/data/cms.db',{readOnly:true});\
  console.log(d.prepare('SELECT version FROM schema_migrations ORDER BY version').all());"
# 3) Contagens batem com o snapshot
sudo -n docker exec $C node -e "const{DatabaseSync}=require('node:sqlite');\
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
- **Retenção de dado pessoal dentro do snapshot é outra política.** O que expira aqui é a
  **cópia**; o prazo do e-mail/nome de colaborador e do `actor_email_snapshot` da trilha é
  o de `docs/runbooks/retencao-e-descarte-lgpd.md` — e ele explica por que o snapshot mais
  antigo (até 4 semanas) é a janela real de erradicação de um dado minimizado.
- **Offsite:** o **bucket R2** combina duas políticas em `backups/` (§3.4): a **bucket lock rule**
  `lock-backups-35d` (imutabilidade — bloqueia `DELETE`/overwrite por 35 dias) e o **lifecycle**
  (expiração após 35 dias; a lock tem precedência, então só age depois da retenção). A §6 acima
  governa apenas o disco local. Alinhe os três ao mexer nos números.
- O snapshot **recém-criado** vai sempre como `protect` para `selectBackupsToPrune`: a
  retenção nunca exclui o arquivo que o ciclo acabou de gerar. (Antes dessa correção,
  `BACKUP_RETENTION_DAILY=0` apagava o snapshot em seguida — ver achado **B2** do review
  `docs/reviews/backup-restore-r2-review.md`.)
- **`0 + 0` é recusado no boot** (`backup.config_invalid`): sem tier diário nem semanal a
  política apagaria todo snapshot e o backup passaria a existir por segundos.
- **Temporários órfãos** de um ciclo interrompido (`cms-backup-*.plain`, `*.ct`, `*.tmp`)
  não casam com o nome canônico de snapshot e por isso nunca seriam podados; a retenção os
  remove quando o `mtime` passa de **1 h** (`backup.temp_cleanup`) — um `.tmp` em escrita
  pelo ciclo corrente é recém-criado e não é alcançado. Se o diretório acumular arquivos
  desses sufixos com mtime antigo, é sinal de que o processo morreu no meio da cifra
  (verifique memória/disco do host).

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

Suíte automatizada: `apps/api/tests/backup-sqlite.test.ts` (60 testes) — SigV4 contra
vetores independentes, cifra, retenção, ciclo backup→restore em tmp, camadas best-effort
(B1/B4: degradado + timeouts), **hash em streaming (B6)**, **verificação pós-PUT (B7)**,
**identidade do banco no restore (B10)** e os residuais **R1/R2** (upload falho/5xx e
`BACKUP_R2_*` parcial ⇒ `degraded:true` + ping `/fail`).

**Evidência em produção (19/12/2026):** ver §2.4 (snapshot cifrado → upload R2 → `healthcheck_ping ok`
→ download do objeto do R2 → `restore.integrity_ok`).

**Evidência de degradado/timeout (20/12/2026, sonda real contra servidor HTTP local — nenhum mock):**
`runBackup` com `fetch` real (PUT em streaming com `Content-Length` = 28706, sem chunked, `sha256`
do corpo == `x-amz-content-sha256` assinado; `HEAD` de verificação na mesma URL):

| Cenário | `result` | ping | log |
| :--- | :--- | :--- | :--- |
| R2 completo + chave, upload+HEAD ok | `ok:true, uploaded:true` | `<url>` | `backup.uploaded` |
| R2 completo + chave, `PUT` derruba a conexão | `ok:true, uploaded:false, degraded:true` | `<url>/fail` | `backup.upload_failed` |
| R2 completo + chave, `PUT` responde 500 | `ok:true, uploaded:false, degraded:true` | `<url>/fail` | `backup.upload_failed` |
| `BACKUP_R2_*` parcial (endpoint+bucket) | `ok:true, uploaded:false, degraded:true` | `<url>/fail` | `backup.upload_config_partial` |
| R2 completo sem chave | `ok:true, uploaded:false, degraded:true` | `<url>/fail` | `backup.upload_skipped_no_key` |
| `PUT` 2xx, `HEAD` com `content-length` divergente | `ok:true, uploaded:false, degraded:true` | `<url>/fail` | `backup.upload_verify_failed` (`size_mismatch`) |
| `PUT` 200, `HEAD` pendurado (timeout 80 ms) | termina em **109 ms**: `ok:true, uploaded:false, degraded:true` | `<url>/fail` | `backup.upload_verify_failed` (`head_failed`) |
| sem `BACKUP_R2_*` e sem chave (no-op) | `ok:true, uploaded:false` (sem `degraded`) | `<url>` | `backup.upload_disabled` |

---

## 8. Ações do dono — concluídas em 19/12/2026

| # | Ação | Estado |
| :-- | :--- | :--- |
| 1 | Criar bucket R2 privado + API token (Object Read & Write no bucket) | ✅ feito |
| 2 | Definir `BACKUP_ENCRYPTION_KEY` (gerar e guardar em cofre) | ✅ feito |
| 3 | Criar check no Healthchecks.io e definir `BACKUP_HEALTHCHECKS_URL` | ✅ feito (`healthcheck_ping ok:true`) |
| 4 | Colar as 6 envs `BACKUP_*` na aplicação **estudemarxismo-cms** (Coolify → Environment Variables, *runtime*) | ✅ feito |
| 5 | Ativar o caminho de ativação: **Opção A — Scheduled Task** na aplicação (cron `0 3 * * *`) + volume `/backups` + redeploy | ✅ feito |
| 6 | Conferir o 1º ciclo: log `backup.uploaded` (R2) + ping no Healthchecks | ✅ feito (§2.4) |

> **O caminho antigo ("redeploy do serviço `backup`") não se aplica.** O Coolify **não** usa o
> `docker-compose.yml` do repositório (§2.1) — não há serviço `backup` para redeployar. A ativação
> foi por **Scheduled Task** (§2.2/§2.4).

---

## Quem chamar

| Situação | Acionar |
| :--- | :--- |
| Restore necessário / banco corrompido | **@be** (dono do back-end). |
| Volume/disco da VPS, Scheduled Task `backup-sqlite`, volume `…-cms-backups`, `chown` do `/backups` | **@infra**. |
| Chave de cifra perdida / bucket R2 / Healthchecks | Dono (**Pedro**). |

**Refs deste runbook (verificadas):** `scripts/backup-sqlite.mjs`, `scripts/restore-sqlite.mjs`,
`apps/api/tests/backup-sqlite.test.ts`, `docker-compose.yml` (serviço `backup` — **não usado em prod**),
`Dockerfile` (`COPY` dos scripts `:46`, `USER node` `:49`), `apps/api/src/index.ts:32`,
`apps/api/src/db/client.ts:20`, `:30`, `apps/api/src/db/migrations/runner.ts`,
`apps/api/src/health.ts:107`, `:122`, `:149`, `.env.example` (bloco `BACKUP_*`).
