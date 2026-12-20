---
feature: backup-restore-r2
status: implementado
area: infra
risco_provisorio: alto
risco_efetivo: alto
triagem:
  auth: false
  pii_menor: true
  contrato_cross_repo: false
  dinheiro: false
  migracao_destrutiva: false
contrato: nenhum
adr: [adr-0015]
issue: "#16"
branch: docs/retro-specs-alto-lote1-t_ed1af117
data: 20/12/2026
---

# Spec — backup-restore-r2 (Backup automático do SQLite com cifra AES-256-GCM e cópia offsite no R2)

> **Retro-spec.** Documenta a rotina **já em produção** (issue `#16`), validada em 19/12/2026 com ciclo real, objeto no R2 e restore drill a partir do objeto baixado. Decisão estrutural registrada em `adr-0015`.

## 1. Objetivo e escopo

- **Problema / motivação:** o SQLite do CMS (`/data/cms.db`, WAL ligado) guarda o que **não existe em nenhum outro lugar**: usuários e papéis, rascunhos, revisões, comentários de revisão e a trilha de auditoria. O acervo publicado tem cópia no Git (ADR-0014); o estado editorial e a identidade **não**. Antes da `#16` havia apenas procedimento manual; a rotina automática existe como código (`scripts/backup-sqlite.mjs`, `scripts/restore-sqlite.mjs`) e runbook, sem spec — `@sec` não tinha contrato para auditar custódia de PII nem restore.
- **Objetivo:** fixar o contrato do ciclo de backup e do restore — (a) snapshot **consistente** via API de backup online do `node:sqlite` (nunca `cp` do banco com WAL aberto); (b) **integridade verificada** antes de considerar o snapshot válido; (c) artefato **cifrado** (AES-256-GCM) antes de sair do host e **nunca** enviado em claro; (d) retenção determinística (14 diários + 4 semanais); (e) cópia offsite no Cloudflare R2 por `PUT` S3 SigV4; (f) dead-man switch (Healthchecks); (g) restore de primeira classe com `--verify-only` para drill barato.
- **Dentro do escopo:**
  - Snapshot consistente + normalização do WAL (`createSnapshot`) — `scripts/backup-sqlite.mjs:322-336`.
  - Verificação de integridade da cópia (`verifyIntegrity`, `PRAGMA integrity_check`) — `scripts/backup-sqlite.mjs:349-360`.
  - Cifra AES-256-GCM (`magic||iv||tag||ciphertext`) e decifra com validação de auth tag — `scripts/backup-sqlite.mjs:259-304`.
  - Retenção local grandfather-father-son (14 diários + 4 semanais ISO) — `scripts/backup-sqlite.mjs:192-222,536-559`.
  - Upload offsite R2 (SigV4 implementado em `node:crypto`, sem SDK) — `scripts/backup-sqlite.mjs:361-452,569-608`.
  - Ciclo completo, ordem das etapas e best-effort por camada (`runBackup`) — `scripts/backup-sqlite.mjs:624-696`.
  - Dead-man switch (Healthchecks) — `scripts/backup-sqlite.mjs:629-637`.
  - Restore (decifra → verifica → grava), `--verify-only`, `--force`, aviso de `-wal`/`-shm` órfão — `scripts/restore-sqlite.mjs:61-115`.
  - Agendamento em produção (Scheduled Task do Coolify, diária `0 3 * * *`) — `docs/runbooks/backup-restore.md` §2.2/§2.4.
  - Custódia da chave e do bucket — `docs/runbooks/backup-restore.md` §3.1/§3.2.
- **Fora de escopo:**
  - Criação/rotação da chave `BACKUP_ENCRYPTION_KEY` e do token R2 (procedimento do dono no runbook; rotação de segredos em `docs/runbooks/rotacao-segredos.md`).
  - Política de retenção **no bucket R2** (lifecycle rules) — não existe hoje; ver risco residual D1.
  - PITR/replicação contínua (Litestream) — descartado em ADR-0015 (RPO de 24h é aceitável).
  - Backup do repositório do site (o Git é o backup dele) e de volumes de mídia.
  - Monitoramento de infraestrutura (uptime do host) — Healthchecks cobre só o ciclo.
- **Usuários / papéis afetados:** operador/`@infra` (executa e valida), dono (custódia da chave e do bucket), `@sec` (auditoria de PII), todos os colaboradores (dados pessoais no banco), público do site (indireto: continuidade do serviço).

## 2. Contratos (entrada, saída, erros)

### 2.1 Entrada

| Origem | Contrato (tipo/schema) | Validação na fronteira | Autorização |
| :--- | :--- | :--- | :--- |
| CLI `node scripts/backup-sqlite.mjs` | flags `--db <path>`, `--out <dir>`, `--loop`, `--help` — `scripts/backup-sqlite.mjs:712-737` | valores inválidos de retenção/intervalo caem no default (`toInt` só aceita inteiro ≥ 0) — `scripts/backup-sqlite.mjs:498-517` | acesso ao host/container (nenhuma auth de aplicação) |
| Env `BACKUP_ENCRYPTION_KEY` | base64 de 32 bytes **ou** hex de 64 chars | `resolveEncryptionKey` lança se o material não resulta em 32 bytes; vazio ⇒ `null` (cifra desligada) — `scripts/backup-sqlite.mjs:228-250` | segredo de runtime no Coolify |
| Env `BACKUP_R2_*` | `ENDPOINT`, `BUCKET`, `ACCESS_KEY_ID`, `SECRET_ACCESS_KEY`, `PREFIX` (default `backups`) — `scripts/backup-sqlite.mjs:509-515` | upload só ocorre com **as quatro** credenciais presentes (`scripts/backup-sqlite.mjs:570-574`) | token R2 com `Object Read & Write` **restrito ao bucket** (runbook §3.2) |
| Env `BACKUP_HEALTHCHECKS_URL` | URL do check (ping no sucesso, `…/fail` na falha **ou no ciclo degradado**) — `scripts/backup-sqlite.mjs:508,629-637` | ausente ⇒ no-op | — |
| Env `BACKUP_NETWORK_TIMEOUT_MS` | inteiro decimal (ms) do `PUT`, do `HEAD` de verificação e do ping; default `30000`, teto de produto `600000` — `scripts/backup-sqlite.mjs:93-101` | ausente, `0`, não-decimal (`3e4`) ou acima do teto ⇒ default; nunca um valor que estoure o `AbortSignal.timeout` (S1) | — |
| CLI `node scripts/restore-sqlite.mjs` | `--in`, `--out`, `--key`, `--verify-only`, `--force` — `scripts/restore-sqlite.mjs:117-139` | artefato ausente ⇒ `SOURCE_MISSING`; cifrado sem chave ⇒ `KEY_REQUIRED` — `scripts/restore-sqlite.mjs:65-83` | acesso ao host |

### 2.2 Saída

| Saída | Contrato | Campos-chave | Observações |
| :--- | :--- | :--- | :--- |
| Artefato de snapshot | nome `cms-backup-YYYYMMDDTHHMMSSZ.db` (claro) ou `.db.enc` (cifrado) — regex `scripts/backup-sqlite.mjs:74` | — | nome é o índice da retenção; arquivo fora do padrão é ignorado (`scripts/backup-sqlite.mjs:539`) |
| Formato cifrado | `EMBK1\n` (magic, 6 bytes) \|\| `iv` (12) \|\| `tag` (16) \|\| `ciphertext` — `scripts/backup-sqlite.mjs:77-83,259-289` | — | GCM: tag de autenticação cobre o corpo inteiro |
| Resultado do ciclo (`runBackup`) | `{ ok, code?, file?, sizeBytes?, encrypted?, uploaded?, pruned?, degraded? }` — `scripts/backup-sqlite.mjs:720,805` | `ok`, `code` (`SOURCE_MISSING`, `SNAPSHOT_FAILED`, `INTEGRITY_FAILED`), `uploaded`, `pruned`, **`degraded`** (offsite ausente/doente com o snapshot local ok; ping vai a `/fail`) | `ok:false` ⇒ `process.exitCode = 1` (`scripts/backup-sqlite.mjs:805`) |
| Logs | uma linha JSON por evento (`ts`, `level`, `msg`, campos) — `scripts/backup-sqlite.mjs:85-112` | `backup.snapshot_ok`, `backup.uploaded`, `backup.integrity_failed`, `backup.retention_applied`, … | é a evidência operacional do ciclo |
| Ping do monitor | `GET <healthchecks>` no sucesso, `GET <healthchecks>/fail` na falha — `scripts/backup-sqlite.mjs:630-634` | — | dead-man switch |
| Resultado do restore | `{ ok, code?, encrypted?, sizeBytes?, integrity? }` — `scripts/restore-sqlite.mjs:59-114` | `restore.integrity_ok`, `restore.written` | — |

### 2.3 Erros padronizados

O backup é um script de CLI: não há HTTP. Os "códigos" abaixo são o contrato de falha (log + `exitCode`).

| Código | `exitCode` | Quando ocorre | Mensagem / log |
| :--- | :--- | :--- | :--- |
| `SOURCE_MISSING` | 1 | banco de origem inexistente — `scripts/backup-sqlite.mjs:639-642` | `backup.source_missing` |
| `SNAPSHOT_FAILED` | 1 | API de backup falhou (ex.: permissão no volume `/backups`) — `scripts/backup-sqlite.mjs:651-660` | `backup.snapshot_failed` |
| `INTEGRITY_FAILED` | 1 | `PRAGMA integrity_check` reprovou a cópia — `scripts/backup-sqlite.mjs:662-668` | `backup.integrity_failed` |
| `config_invalid` | 1 | `BACKUP_ENCRYPTION_KEY` malformada — `scripts/backup-sqlite.mjs:247,537` | `backup.config_invalid` |
| `upload_failed` (warn) | 0 | R2 fora/5xx/credencial inválida — **não** derruba o ciclo e passa a marcar o ciclo **degradado** (`degraded:true`, ping `/fail`) — `scripts/backup-sqlite.mjs:598-607` | `backup.upload_failed` |
| `upload_skipped_no_key` (warn) | 0 | R2 configurado **sem** chave de cifra ⇒ **não envia** (ciclo degradado) — `scripts/backup-sqlite.mjs:575-580` | `backup.upload_skipped_no_key` |
| `upload_disabled` (warn) | 0 | `BACKUP_R2_*` ausente ⇒ no-op **saudável** (não degrada) — `scripts/backup-sqlite.mjs:570-574` | `backup.upload_disabled` |
| `upload_config_partial` (warn) | 0 | alguma das **quatro** credenciais R2 sem as outras ⇒ sem offsite (ciclo degradado); lista os nomes em falta — `scripts/backup-sqlite.mjs:570-574` | `backup.upload_config_partial` |
| `upload_timeout` / `upload_verify_failed` (warn) | 0 | `PUT`/`HEAD` estourou o timeout ou a verificação pós-PUT falhou ⇒ `uploaded:false`, degradado (B4/B7) | `backup.upload_timeout`, `backup.upload_verify_failed` |
| `healthcheck_timeout` (warn) | 0 | ping ao Healthchecks estourou o timeout (nunca trava, B4) | `backup.healthcheck_timeout` |
| `restore.key_on_argv` / `restore.wrong_database` (warn/error) | 0/1 | `--key` na CLI (B9, só drill local) / artefato que não é banco do CMS (B10, `WRONG_DATABASE`) | `restore.key_on_argv`, `restore.wrong_database` |
| `SOURCE_MISSING`/`KEY_REQUIRED`/`DECRYPT_FAILED`/`INTEGRITY_FAILED`/`OUT_REQUIRED`/`TARGET_EXISTS` | 1 | restore — `scripts/restore-sqlite.mjs:65-102` | `restore.*` |

## 3. Regras de negócio e requisitos de performance

### 3.1 Regras de negócio

| # | Regra (testável) | Justificativa | Evidência / teste |
| :--- | :--- | :--- | :--- |
| R1 | O snapshot usa a **API de backup online** do `node:sqlite` sobre conexão **read-only**; `cp` de `cms.db`/`cms.db-wal` é proibido. | cópia de arquivo com WAL ativo pode sair inconsistente. | `scripts/backup-sqlite.mjs:322-328` |
| R2 | A cópia é normalizada para arquivo único (`journal_mode=DELETE`, sidecars removidos). | evita `-wal`/`-shm` órfão corrompendo o restore. | `scripts/backup-sqlite.mjs:329-340` |
| R3 | Todo snapshot passa por `PRAGMA integrity_check` **antes** de ser aceito; reprovado ⇒ não é publicado como válido e o ciclo falha. | backup inválido é pior que backup ausente (falsa segurança). | `scripts/backup-sqlite.mjs:344-360,662-668` |
| R4 | Com `BACKUP_ENCRYPTION_KEY` definida, o artefato final é **sempre** cifrado e o temporário em claro é apagado. | PII nunca fica em claro além do instante da cópia. | `scripts/backup-sqlite.mjs:671-676` |
| R5 | **Nunca** subir backup em claro: R2 configurado sem chave ⇒ log `warn` e **sem upload**. | vazamento de PII em bucket. | `scripts/backup-sqlite.mjs:575-580` |
| R6 | Retenção local determinística: **14 dias distintos + 4 semanas ISO distintas** (GFS), sempre aplicada; o mais recente de cada dia/semana é preservado. | janela útil sem crescimento infinito. | `scripts/backup-sqlite.mjs:192-222,536-559,768-781` |
| R7 | O ciclo é **fatal** só em falha de banco/integridade; cifra, upload e ping são **best-effort** e nunca quebram o backup local. | camada opcional não deve impedir o essencial. | `scripts/backup-sqlite.mjs:563-571,614-637,727-735` |
| R8 | O trecho de upload usa **SigV4** próprio (sem SDK), com região `auto` (R2) e `service: s3`. | poucas dependências; assinatura auditável. | `scripts/backup-sqlite.mjs:361-471` |
| R9 | Ao final, sempre pinga o Healthchecks (`/fail` quando `ok:false`). | backup que para sem aviso é pior que não ter backup. | `scripts/backup-sqlite.mjs:629-637` |
| R10 | Restore só grava depois de decifrar **e** verificar integridade; sobrescrever destino exige `--force`; `-wal`/`-shm` órfão ao lado do destino gera `warn`. | restore parcial/corrompido é catastrófico. | `scripts/restore-sqlite.mjs:59-109` |
| R11 | O artefato é autocontido: o nome carrega o timestamp UTC e é o único índice da retenção. | retenção/reconstrução não dependem de banco de metadados. | `scripts/backup-sqlite.mjs:74,141-160` |
| R12 | Em produção o ciclo roda por **Scheduled Task do Coolify** (diária `0 3 * * *`), não por loop dentro do container da aplicação. | container é recriado a cada deploy; loop morreria. | `docs/runbooks/backup-restore.md` §2.2/§2.4 |

### 3.2 Performance

| Métrica | Alvo | Como medir |
| :--- | :--- | :--- |
| RPO (perda máxima aceitável) | **≤ 24 h** (agendamento diário 03:00 UTC) | ADR-0015; `docs/runbooks/backup-restore.md` §2.4 |
| RTO (tempo de recuperação) | N/A — sem alvo formal; baseline: restore verificado em segundos sobre snapshot de ~1 MB (1.085.440 bytes em claro) | log `restore.integrity_ok` + `restore.written` do drill (§2.4) |
| Duração do ciclo | N/A — dominado por I/O do snapshot + upload; instrumentado por log com `sizeBytes` e `integrity` | `backup.snapshot_ok`/`backup.uploaded` no log do Scheduled Task |
| Tamanho do artefato | sobrecarga de cifra = 34 bytes (magic 6 + iv 12 + tag 16) sobre o banco em claro | `scripts/backup-sqlite.mjs:77-83`; drill: 1.085.474 (cifrado) × 1.085.440 (claro) |

## 4. Casos de borda

| # | Cenário | Comportamento esperado | Coberto por |
| :--- | :--- | :--- | :--- |
| B1 | Banco de origem ausente | `ok:false`, `code: SOURCE_MISSING`, exit 1, ping em `/fail` | `scripts/backup-sqlite.mjs:639-642` |
| B2 | Volume `/backups` com dono errado (`root:root` em vez de `node`, uid 1000) | `SNAPSHOT_FAILED`; corrigir com `chown 1000:1000` (pitfall real, §2.4 do runbook) | `scripts/backup-sqlite.mjs:651-660`; `docs/runbooks/backup-restore.md` §2.4 |
| B3 | Cópia corrompida | `INTEGRITY_FAILED`, arquivo temporário removido, nada vai ao R2 | `scripts/backup-sqlite.mjs:662-668` |
| B4 | `BACKUP_ENCRYPTION_KEY` com tamanho errado | `backup.config_invalid` + exit 1 **antes** de tocar no banco | `scripts/backup-sqlite.mjs:228-250,533-538` |
| B5 | Duas execuções no mesmo dia | retenção mantém o **mais recente** do dia e remove o anterior (log `retention_applied`) | `scripts/backup-sqlite.mjs:192-222`; drill de 17/12 |
| B6 | R2 configurado sem chave de cifra | **não envia**; `warn upload_skipped_no_key`; backup local intacto | `scripts/backup-sqlite.mjs:575-580` |
| B7 | R2 fora do ar / credencial revogada / 5xx | `warn upload_failed`; ciclo termina `ok:true` mas **`degraded:true`** e o dead-man **é** acionado (`GET <url>/fail`) | `scripts/backup-sqlite.mjs:593-607` |
| B8 | Healthchecks indisponível | `warn healthcheck_ping`; nunca lança | `scripts/backup-sqlite.mjs:630-635` |
| B9 | Artefato truncado | `decryptBuffer` detecta tamanho < header e lança ⇒ `DECRYPT_FAILED` | `scripts/backup-sqlite.mjs:274-277`; `scripts/restore-sqlite.mjs:79-83` |
| B10 | Chave errada no restore | auth tag GCM falha ⇒ `DECRYPT_FAILED` (nada é gravado) | `scripts/backup-sqlite.mjs:286-288`; `scripts/restore-sqlite.mjs:78-83` |
| B11 | Restore com destino existente sem `--force` | `TARGET_EXISTS`, nada sobrescrito | `scripts/restore-sqlite.mjs:99-102` |
| B12 | `-wal`/`-shm` órfão ao lado do destino | `warn restore.stale_sidecar` com instrução (remover antes de subir a API) | `scripts/restore-sqlite.mjs:210-217` |
| B13 | Nome de arquivo fora do padrão no diretório | ignorado pela retenção (nunca deletado por engano) | `scripts/backup-sqlite.mjs:539` |
| B14 | Host perdido (sem o volume local) | recuperação a partir do objeto do R2 (procedimento §5 do runbook), comprovada em 19/12/2026 | `docs/runbooks/backup-restore.md` §2.4/§5 |

## 5. Modelagem de ameaças (STRIDE)

`risco_provisorio: alto` (triagem `pii_menor: true`: o banco carrega e-mails e nomes de colaboradores).

| Categoria | Ameaça (como o ataque ou erro explora) | Mitigação obrigatória | Evidência (`path:line`) ou teste |
| :--- | :--- | :--- | :--- |
| **S** — Falsificação (Spoofing) | Usar credencial R2/NPM roubada para escrever ou **substituir** objetos no bucket (plantar um "backup" falso e induzir um restore). | Token R2 dedicado, com `Object Read & Write` **restrito ao bucket** (não à conta inteira); credenciais só em env de runtime do Coolify (nunca no repo); o restore valida integridade do SQLite e a auth tag GCM, então um objeto forjado não decifra/valida; acesso ao host é pré-requisito para restaurar. | `docs/runbooks/backup-restore.md` §3.2; `scripts/backup-sqlite.mjs:570-592`; `scripts/restore-sqlite.mjs:73-90` |
| **T** — Adulteração (Tampering) | Alterar/corromper o arquivo de backup (bit flip, edição manual, upload parcial) e descobrir só no restore. | AES-256-GCM com **auth tag** de 128 bits: qualquer alteração no corpo falha a decifra; `magic` conferido antes de tudo; `PRAGMA integrity_check` no restore e no backup; `timingSafeEqual` na comparação do magic. | `scripts/backup-sqlite.mjs:274-289,349-360`; `scripts/restore-sqlite.mjs:86-90` |
| **R** — Repúdio (Repudiation) | Negar que um restore/backup aconteceu, ou não conseguir provar qual snapshot foi restaurado. | Log JSON por evento com timestamp, `file`, `sizeBytes`, `encrypted`, `integrity` e `uploaded`; o drill de produção de 19/12/2026 está registrado no runbook com os logs reais (incluindo o objeto e o tamanho); o nome do artefato carrega o instante UTC. | `scripts/backup-sqlite.mjs:85-112,679,695`; `docs/runbooks/backup-restore.md` §2.4/§7 |
| **I** — Vazamento de dados (Information disclosure) | Backup com PII (e-mails, nomes, auditoria) em claro no volume ou no bucket; chave vazando junto do backup; chave em log. | Cifra **obrigatória** para sair do host (sem chave, não há upload); chave nunca é gravada junto do artefato nem logada; bucket **privado**; temporário em claro apagado após cifrar; logs não incluem conteúdo do banco. | `scripts/backup-sqlite.mjs:575-580,671-676`; `docs/runbooks/backup-restore.md` §3.1/§3.2 |
| **D** — Negação de serviço (Denial of service) | O backup **parar em silêncio** (job desabilitado, container recriado, volume recriado sem permissão) e a equipe só descobrir na hora do incidente; ou o ciclo travar o banco. | Dead-man switch (Healthchecks pinga a cada ciclo, `/fail` em falha); snapshot é feito em conexão read-only via API de backup (não bloqueia escritores por muito tempo); camadas opcionais são best-effort (uma falha de rede não aborta o backup local). | `scripts/backup-sqlite.mjs:629-637`; `scripts/backup-sqlite.mjs:322-328`; `docs/runbooks/backup-restore.md` §3.3 |
| **E** — Elevação de privilégio (Elevation of privilege) | Alguém com acesso ao container/host usar o restore para **sobrescrever o banco de produção** (inclusive rebaixando papéis ou plantando usuário webmaster); ou usar o script como caminho de escrita arbitrária. | Restore exige caminho de destino explícito e `--force` para sobrescrever (sem flag, `TARGET_EXISTS`); o script só **grava** o arquivo — não sobe a API nem aplica o banco; executar backup/restore exige acesso ao host/container (uid `node`, não root); a trilha de auditoria pós-restore permite detectar usuário/papel plantado. | `scripts/restore-sqlite.mjs:95-113`; `docs/runbooks/backup-restore.md` §2.4 (ownership `node`), §5 |

## 6. Fluxos e máquina de estados

```mermaid
stateDiagram-v2
    [*] --> snapshot: runBackup (Scheduled Task 03:00 UTC)
    snapshot --> falha_origem: banco ausente / erro de snapshot
    snapshot --> integridade: cópia criada (journal_mode=DELETE, sem sidecars)
    integridade --> falha_integridade: PRAGMA integrity_check ≠ ok
    integridade --> cifrado: ciphertext = EMBK1|iv|tag|ct
    integridade --> claro: sem BACKUP_ENCRYPTION_KEY
    cifrado --> retencao: temporário em claro removido
    claro --> retencao: arquivo renomeado para .db
    retencao --> upload: 14 diários + 4 semanais (GFS)
    upload --> publicado: PUT R2 SigV4 aceito
    upload --> local_apenas: R2 ausente / sem chave / 5xx (warn)
    publicado --> [*]: ping Healthchecks (ok)
    local_apenas --> [*]: ping Healthchecks (ok)
    falha_origem --> [*]: ping Healthchecks /fail + exit 1
    falha_integridade --> [*]: ping Healthchecks /fail + exit 1
```

```mermaid
sequenceDiagram
    autonumber
    participant T as Coolify (Scheduled Task)
    participant B as backup-sqlite.mjs
    participant DB as /data/cms.db
    participant FS as /backups
    participant R2 as Cloudflare R2
    participant HC as Healthchecks
    T->>B: node scripts/backup-sqlite.mjs --out /backups
    B->>DB: abre readOnly + backup() (API online)
    B->>FS: snapshot temporário (.plain)
    B->>B: PRAGMA integrity_check
    alt integridade falha
        B->>HC: GET <url>/fail
        B-->>T: exit 1 (INTEGRITY_FAILED)
    end
    B->>FS: cifra AES-256-GCM (.db.enc) e apaga o .plain
    B->>FS: retenção 14 diários + 4 semanais
    B->>R2: PUT SigV4 (só se cifrado e creds completas)
    B->>HC: GET <url>
    B-->>T: exit 0
    Note over FS,R2: restore drill: baixar o objeto do R2 →<br/>restore-sqlite.mjs --verify-only (decifra + integrity_check)
```

## 7. Especificação de integração

| Integração | Direção | Contrato / protocolo | Versão / pin | Permissões / segredo | Tratamento de falha |
| :--- | :--- | :--- | :--- | :--- | :--- |
| SQLite (`/data/cms.db`) | consumidor (read-only) | API de backup online do `node:sqlite` (`backup()`), `PRAGMA integrity_check` | `node:sqlite` do Node do container (`.node-version`) | leitura do volume `/data` | falha ⇒ `SNAPSHOT_FAILED`/`INTEGRITY_FAILED`, exit 1 |
| Cloudflare R2 (`estudemarxismo-cms-backups`) | produtor | S3 `PUT /<bucket>/<prefix>/<arquivo>` com AWS Signature V4 (`region: auto`, `service: s3`) | SigV4 implementado localmente (`scripts/backup-sqlite.mjs:361-471`), sem SDK | `BACKUP_R2_ACCESS_KEY_ID`/`BACKUP_R2_SECRET_ACCESS_KEY` (token restrito ao bucket), `BACKUP_R2_ENDPOINT`, `BACKUP_R2_BUCKET`, `BACKUP_R2_PREFIX` | best-effort: `warn upload_failed`, ciclo segue `ok` |
| Healthchecks.io | produtor | `GET <url>` (sucesso) / `GET <url>/fail` (falha) | — | `BACKUP_HEALTHCHECKS_URL` | best-effort: `warn`; nunca lança |
| Coolify Scheduled Task | consumidor (agendador) | `node scripts/backup-sqlite.mjs --out /backups`, cron `0 3 * * *` | — | acesso ao container | tarefa desabilitada ⇒ dead-man aciona |
| Cofre de segredos (custódia humana) | — | `BACKUP_ENCRYPTION_KEY` (32 bytes) fora do artefato e fora do repo | — | dono | sem a chave, o restore de `.db.enc` é **impossível** (por design) |

- **Envs novas:** nenhuma. Contrato atual: `BACKUP_DIR`, `BACKUP_RETENTION_DAILY` (14), `BACKUP_RETENTION_WEEKLY` (4), `BACKUP_INTERVAL_SECONDS` (86400), `BACKUP_ENCRYPTION_KEY`, `BACKUP_R2_*`, `BACKUP_HEALTHCHECKS_URL`, `BACKUP_NETWORK_TIMEOUT_MS` (30000; teto 600000) (`.env.example:116-153`), todas runtime-only no Coolify.
- **Migrações:** nenhuma (o backup é anterior e independente do runner de migrações; o restore de um snapshot antigo traz o `schema_migrations` da época e o runner aplica as pendentes no boot).
- **Contrato cross-repo:** `nenhum`.

## 8. Critérios de aceite (testes obrigatórios)

- [ ] Snapshot sai consistente e com `integrity: ok`, sem `-wal`/`-shm` ao lado do artefato (R1, R2).
- [ ] Cópia corrompida ⇒ `INTEGRITY_FAILED` e **nenhum** upload (R3, B3).
- [ ] Cifrado: `EMBK1|iv|tag|ct`; decifra com a mesma chave devolve os bytes originais; 1 bit alterado ⇒ `DECRYPT_FAILED` (R4, B9, B10).
- [ ] `BACKUP_ENCRYPTION_KEY` malformada ⇒ `config_invalid` + exit 1 sem tocar no banco (B4).
- [ ] R2 configurado sem chave ⇒ **nenhum** `PUT` e log `upload_skipped_no_key` (R5, B6).
- [ ] Retenção: 15 execuções no mesmo dia ⇒ 1 arquivo; tiers de 14 dias + 4 semanas preservados (R6, B5).
- [ ] R2 5xx / healthcheck fora ⇒ ciclo `ok:true` com `warn`, **`degraded:true`** e ping em `/fail` (R7, B7, B8).
- [ ] Ciclo degradado (R2 parcial, R2 sem chave, upload/verificação falho) pinga `/fail`; só o no-op sem nenhuma `BACKUP_R2_*` (as quatro credenciais) pinga sucesso (B1, R1/R2, M1).
- [ ] Restore com destino existente sem `--force` ⇒ `TARGET_EXISTS`; com `--force` grava e loga `restore.written` (R10, B11).
- [ ] SigV4 conferido contra vetores independentes (sem rede) — `apps/api/tests/backup-sqlite.test.ts`.
- [ ] Healthcheck: sucesso pinga a URL; falha pinga `/fail` (R9).
- [ ] Restore drill real sobre o objeto baixado do R2 com `--verify-only` (evidência do ciclo: runbook §2.4).

## 9. Premissas, ambiguidades e decisões abertas

| # | Tipo | Descrição | Decisão adotada / quem decide |
| :--- | :--- | :--- | :--- |
| P1 | Premissa | O bucket R2 é privado e a única via de acesso é a credencial do token R2 (sem domínio público). | `@infra` — verificado no runbook §3.2 |
| P2 | Premissa | A chave `BACKUP_ENCRYPTION_KEY` está em cofre humano; se for perdida, os `.db.enc` são irrecuperáveis. | ADR-0015; dono é o custodiante |
| P3 | Premissa | RPO de 24 h é aceitável para este CMS (equipe pequena). | ADR-0015 (Litestream descartado) |
| P4 | Premissa | O volume `/backups` fica no mesmo host do banco; o offsite é o R2. | `@infra` |
| D1 | Aberta | **Sem retenção no bucket R2**: os objetos offsite crescem indefinidamente (a retenção GFS só vale para o diretório local). Configurar lifecycle rule no bucket? | PO/`@infra` — recomendação: lifecycle equivalente ao GFS (14d/4 sem) **após** validar que o drill usa o objeto mais recente |
| D2 | Aberta | **Rotação da chave de cifra**: não há procedimento para re-cifrar snapshots antigos com chave nova. | `@infra` — hoje: manter a chave estável; rotação exige janela com dupla chave |
| D3 | Aberta | **Cadência do restore drill**: foi feito em 19/12/2026 (uma vez). Trimestral? Automático no CI contra um banco de teste? | PO |
| D4 | Aberta | **Monitoramento do `/fail`**: o dead-man aciona se o ciclo para, mas quem recebe o alerta e em quanto tempo é política do Healthchecks (não documentado aqui). | `@infra` |
| D5 | Aberta | O backup do **volume de mídia** e do **repo do site** não está no escopo desta rotina (mídia vive no Git do site — ADR-0005/0014). Confirmar que não há outro estado fora do banco. | `@arq` — premissa: não há |

## 10. Histórico

| Data | Status | Evento | Ref |
| :--- | :--- | :--- | :--- |
| 20/12/2026 | implementado | Retro-spec criada pelo `@arq` (Onda 2, lote 1) a partir do código em produção e da evidência de produção de 19/12/2026; `risco_efetivo: alto` (PII), ADR-0015 | `t_ed1af117` |
| 20/12/2026 | implementado | **Alterada por #162** (retro-spec sincronizada na resolução das pendências M1/S1–S4 de `t_e01db8e3`): o ciclo degradado passa a acionar o dead-man (`degraded:true` + `/fail`, §4 B7 / §8); `degraded` no resultado do `runBackup` (§2.2); `BACKUP_NETWORK_TIMEOUT_MS` com validação decimal estrita e teto de 600000 (§2.1/§7); logs novos `backup.upload_config_partial`/`upload_verify_failed`/`upload_timeout`/`healthcheck_timeout` e `restore.key_on_argv`/`wrong_database` (§2.3); `BACKUP_R2_PREFIX` sozinho não conta como R2 parcial (M1) | `t_e01db8e3` |
