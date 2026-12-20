# Runbook — Retenção e descarte de dados pessoais (LGPD)

**Escopo:** o dado pessoal que o CMS guarda no SQLite operacional — `users` (e-mail/nome do colaborador) e `audit_logs` (`actor_email_snapshot` e o `metadata` de `user.*`). Card `t_259fafaa`; achados **A6** (`docs/reviews/autenticacao-rbac-review.md`) e **L3** (`docs/reviews/lgpd-dados-pessoais-review.md`).

> **A decisão é do ADR-0013 §8** (emenda de 20/12/2026, `Proposto`). Este runbook é a **cópia operacional** dela: prazos, base legal e ordem de execução têm de ser idênticos aos da §8.2/§8.5 — divergência é bug de documentação e se corrige nos **dois** arquivos.
> **Nada aqui é automático.** Não há cron nem script de purga; a execução é manual, **anual**, e cada execução deixa registro na própria trilha.

---

## 1. Escopo e não-escopo

| Dentro do escopo | Fora do escopo (e onde está) |
| :--- | :--- |
| `users.email`, `users.name` de conta **inativa** há ≥ 3 anos | `authors`/`translators` (metadado bibliográfico de obra, não conta de usuário) |
| `audit_logs.actor_email_snapshot` anterior ao cutoff | `revision_events` (histórico editorial, sem PII) |
| `audit_logs.metadata_json` de `action LIKE 'user.%'` anterior ao cutoff | Logs de aplicação (o logger escreve em stdout; não persiste) |
| Janela de propagação em backup (§8) | Política de retenção **dos backups** (14 diários + 4 semanais): `docs/runbooks/backup-restore.md` §6 |
| — | Logs do **Cloudflare Access** e do **GitHub** (fora do repositório; item de contrato/DPA) |

**O que este procedimento NÃO faz:** não apaga linhas. A trilha continua completa — `id`, `actor_id`, `action`, `entity_type`, `entity_id`, `created_at` são preservados. O que sai é o dado que identifica a pessoa.

---

## 2. Prazos e finalidade (fonte: ADR-0013 §8.2)

| Dado | Finalidade | Base legal (LGPD) | Prazo | Ao fim do prazo |
| :--- | :--- | :--- | :--- | :--- |
| `users.email`/`name` — conta **ativa** | provisionar acesso, atribuir autoria, decidir papel | art. 7º, V (contrato com o prestador) + IX (segurança do acervo) | enquanto o acesso existir | — |
| `users.email`/`name` — conta **inativa** | responsabilização: ligar autoria passada à pessoa | art. 7º, VI (exercício regular de direitos) | **3 anos** da desativação | anonimização (bloco A) |
| `audit_logs.actor_email_snapshot` | provar quem fez o quê | art. 7º, VI | **3 anos** do evento | pseudonimização (bloco B) |
| `audit_logs.metadata_json` de `user.*` | idem | art. 7º, VI | **3 anos** do evento | `'{}'` (bloco B) |
| `audit_logs` (evento sem PII) | responsabilização e prova de diligência editorial | art. 7º, VI | **indefinido — decisão explícita (D5-c)** | nada a fazer |

O prazo de 3 anos ancora no prescricional da reparação civil (Código Civil, art. 206, §3º, V). **É premissa de engenharia, não parecer jurídico**: o controlador é o PO e a ratificação é dele (ADR §8.7.1). Se o prazo mudar, muda aqui **e** no ADR.

---

## 3. Quem decide e quando

| Papel | O que faz |
| :--- | :--- |
| **PO** (controlador) | Ratifica a política e é o **único** que a altera (prazo, base legal, exceção). Autoriza qualquer *legal hold*. |
| **Webmaster** | Executa a janela anual (janeiro) e responde por ela. É o `deleted_by`/`actor_id` dos eventos `retention.*`. |
| **`@sec`** | Audita a execução no review anual: confere que existe o par de eventos `retention.*` do ano e que as triggers voltaram. |

**Gatilhos de execução:**

1. **Janela anual — janeiro.** Única execução programada.
2. **Pedido de titular (art. 18).** Antecipa o procedimento **só para a conta afetada**, sem esperar janeiro. Registre o pedido no evento (`metadata.reason = "pedido de titular"`).
3. **Desligamento de colaborador.** A conta é desativada na hora (`PATCH active:false`); a anonimização espera o prazo — **não** antecipe.
4. **Congelamento (*legal hold*, D5-e).** Havendo disputa, denúncia ou processo sobre um conteúdo, a conta e os eventos relacionados **não são tocados** até a resolução. O congelamento tem precedência sobre o prazo e é registrado (conta, motivo, data, quem decidiu).

---

## 4. Pré-requisitos

- Acesso ao host do Coolify e ao volume do banco: `gi420cyg12gm6d82vlp3fpqa_cms-data` → `/data` (nome verificado em `docs/runbooks/backup-restore.md` §2.1).
- A aplicação **parada** (§5.1): a execução mexe em DDL (trigger) e a janela não deve ter escrita concorrente.
- Backup **imediato** do banco pelo script de produção. Sem snapshot recente e íntegro, **não execute**.
- Dois valores em mãos: `CUTOFF` e `EXECUTOR` (como obter, abaixo).

**Backup imediatamente antes** — confira o `backup.snapshot_ok` e o `integrity:"ok"` na saída:

```bash
docker exec <cms> node scripts/backup-sqlite.mjs --out /backups
```

**`CUTOFF`** = hoje − 3 anos, em ISO 8601 com milissegundos (o mesmo formato que o app grava):

```bash
docker exec <cms> node -e "const d=new Date(); d.setUTCFullYear(d.getUTCFullYear()-3); console.log(d.toISOString())"
```

**`EXECUTOR`** = `users.id` do webmaster que executa; é o valor de `deleted_by` e do `actor_id` dos eventos `retention.*`:

```bash
docker exec <cms> node --input-type=module -e "import {DatabaseSync} from 'node:sqlite'; const db = new DatabaseSync('/data/cms.db', { readOnly: true }); console.log(JSON.stringify(db.prepare(\"select id, role_code from users where is_active = 1 and role_code = 'webmaster'\").all()));"
```

> **Nunca** rode isto no banco de desenvolvimento por engano, e **nunca** rode depois de gerar backups cifrados sem ter o `BACKUP_ENCRYPTION_KEY`: um snapshot cifrado sem a chave não é um backup.

---

## 5. Execução

### 5.1. Abrir a janela (aplicação parada)

Parar o container do CMS pelo Coolify (Application `gi420cyg12gm6d82vlp3fpqa` → **Stop**) e rodar a manutenção num **container descartável** que monta o mesmo volume — assim não há escrita concorrente e você não depende de `sqlite3` (a imagem é `node:24-alpine`, sem o CLI):

```bash
docker run --rm --user 1000:1000 \
  -v gi420cyg12gm6d82vlp3fpqa_cms-data:/data -v /tmp/retention:/work \
  node:24-alpine node --input-type=module -e "
    import { DatabaseSync } from 'node:sqlite';
    import { readFileSync } from 'node:fs';
    const db = new DatabaseSync('/data/cms.db');
    db.exec(readFileSync('/work/retention.sql','utf8'));
    console.log('retention: ok');"
```

> **`--user 1000:1000` não é detalhe.** A imagem roda como `node` (uid 1000, `Dockerfile:49`) e o volume pertence a esse uid. Um container `root` reescreveria `cms.db`/`-wal`/`-shm` como `root:root` e o CMS não abriria o banco no próximo boot. Se rodar sem isso, devolva a posse antes de subir a aplicação (`chown -R 1000:1000` no diretório do volume). O mesmo uid precisa **ler** o `retention.sql` do §5.3: criado como root, ele falha no container com `EACCES` — instale com `install -m 644 retention.sql /tmp/retention/retention.sql` (ou `chmod 644` antes de rodar).

Se preferir executar **com a aplicação no ar**, saiba o risco aceito: entre o `DROP TRIGGER` e o `CREATE TRIGGER` (milissegundos) a trilha fica sem a proteção de imutabilidade. Nenhum código do CMS faz `UPDATE`/`DELETE` em `audit_logs`, então o risco é teórico — mas a migração `0006` existe justamente para que a imutabilidade não dependa de disciplina (`apps/api/src/db/migrations/0006_immutable_audit_tables.ts:15-25`).

### 5.2. Bloco C — contas inativas **sem** evento de desativação

Antes do bloco A, rode o diagnóstico. Se voltar alguma linha, **não anonimize por inferência**: registre a contagem no evento `retention.users.skipped` e trate o caso com o PO.

```sql
-- C) contas inativas que não têm evento de desativação (criadas já inativas, ou sem trilha)
SELECT u.id, u.created_at
  FROM users u
 WHERE u.is_active = 0 AND u.deleted_at IS NULL
   AND NOT EXISTS (SELECT 1 FROM audit_logs a
                    WHERE a.entity_id = u.id AND a.action = 'user.updated'
                      AND json_valid(a.metadata_json)
                      AND json_extract(a.metadata_json, '$.active') = 0);
```

Se o diagnóstico voltar linhas, registre o pulo (não é PII — é contagem):

```sql
-- C) registro do pulo: mesma população do diagnóstico acima
INSERT INTO audit_logs (id, actor_id, actor_email_snapshot, action, entity_type, entity_id, metadata_json, created_at)
SELECT lower(hex(randomblob(16))), '__EXECUTOR__', 'sistema@estudemarxismo.test',
       'retention.users.skipped', 'user', 'batch',
       '{"count":' || count(*) || ',"reason":"conta inativa sem trilha de desativacao"}',
       strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
  FROM users u
 WHERE u.is_active = 0 AND u.deleted_at IS NULL
   AND NOT EXISTS (SELECT 1 FROM audit_logs a
                    WHERE a.entity_id = u.id AND a.action = 'user.updated'
                      AND json_valid(a.metadata_json)
                      AND json_extract(a.metadata_json, '$.active') = 0);
```

### 5.3. Bloco A + B (script completo)

Salve como `/tmp/retention/retention.sql`, legível pelo uid 1000 (`install -m 644 retention.sql /tmp/retention/retention.sql`), e substitua `__CUTOFF__` e `__EXECUTOR__` pelos valores da §4. Os dois blocos rodam na **mesma transação** e nesta ordem — invertidos, o evento que marca a desativação perderia o `metadata` (`active:false`) antes de a conta ser encontrada, e o relógio da conta depende dele.

```sql
PRAGMA foreign_keys = ON;

BEGIN;

-- ----------------------------------------------- A) contas inativas >= 3 anos
CREATE TEMP TABLE retention_users AS
SELECT u.id AS user_id, MAX(a.created_at) AS deactivated_at
  FROM users u
  JOIN audit_logs a ON a.entity_id = u.id AND a.action = 'user.updated'
 WHERE u.is_active = 0
   AND u.deleted_at IS NULL
   AND json_valid(a.metadata_json)
   AND json_extract(a.metadata_json, '$.active') = 0
 GROUP BY u.id;

DELETE FROM retention_users WHERE deactivated_at >= '__CUTOFF__';

UPDATE users
   SET email = 'anon-' || id || '@removido.invalid',
       name = 'Colaborador removido',
       deleted_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'),
       deleted_by = '__EXECUTOR__',
       updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
 WHERE id IN (SELECT user_id FROM retention_users);

INSERT INTO audit_logs (id, actor_id, actor_email_snapshot, action, entity_type, entity_id, metadata_json, created_at)
SELECT lower(hex(randomblob(16))), '__EXECUTOR__', 'sistema@estudemarxismo.test',
       'retention.users.anonymized', 'user', 'batch',
       '{"count":' || (SELECT count(*) FROM retention_users) || ',"cutoff":"__CUTOFF__"}',
       strftime('%Y-%m-%dT%H:%M:%fZ', 'now');

-- --------------------------------------- B) PII da trilha antes do cutoff
DROP TRIGGER trg_audit_logs_immutable_update;

UPDATE audit_logs
   SET actor_email_snapshot = 'actor-' || COALESCE(actor_id, 'sistema') || '@anonimizado.invalid',
       metadata_json = CASE WHEN action LIKE 'user.%' THEN '{}' ELSE metadata_json END
 WHERE created_at < '__CUTOFF__';

CREATE TRIGGER trg_audit_logs_immutable_update
BEFORE UPDATE ON audit_logs
BEGIN
  SELECT RAISE(ABORT, 'audit_logs é imutável: UPDATE não é permitido (insira um novo registro)');
END;

INSERT INTO audit_logs (id, actor_id, actor_email_snapshot, action, entity_type, entity_id, metadata_json, created_at)
SELECT lower(hex(randomblob(16))), '__EXECUTOR__', 'sistema@estudemarxismo.test',
       'retention.audit_logs.minimized', 'audit', 'batch',
       '{"count":' || count(*) || ',"cutoff":"__CUTOFF__"}',
       strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
  FROM audit_logs WHERE created_at < '__CUTOFF__';

COMMIT;
```

Três detalhes que **não** são estilo:

1. **A trigger é recriada sem `IF NOT EXISTS`, de propósito.** A migração `0006` usa `IF NOT EXISTS`; aqui, sem ele, o comando falha alto se o `DROP` não tiver acontecido — em vez de mascarar o problema. O corpo é idêntico ao da migração (`apps/api/src/db/migrations/0006_immutable_audit_tables.ts:28-49`).
2. **Recriar é obrigatório.** A `0006` já está em `schema_migrations`: o boot **não** recria a trigger. Se a execução for interrompida depois do `DROP` e antes do `CREATE`, a trilha fica sem imutabilidade até alguém rodar o `CREATE TRIGGER` à mão (§6.2).
3. **O id do evento `retention.*` é hex aleatório**, não UUID v7 como os do app — a coluna é `TEXT` e nada valida formato; o que importa é não colidir.

---

## 6. Verificação (como saber que deu certo)

### 6.1. Consultas de aceite

```bash
docker run --rm --user 1000:1000 -v gi420cyg12gm6d82vlp3fpqa_cms-data:/data node:24-alpine \
  node --input-type=module -e "
    import { DatabaseSync } from 'node:sqlite';
    const db = new DatabaseSync('/data/cms.db', { readOnly: true });
    const q = (s) => db.prepare(s).all();
    console.log(q(\"select 'pii_restante_antes_cutoff=' || count(*) c from audit_logs where created_at < '__CUTOFF__' and actor_email_snapshot not like '%@anonimizado.invalid'\"));
    console.log(q(\"select 'contas_inativas_abertas=' || count(*) c from users where is_active = 0 and deleted_at is null\"));
    console.log(q(\"select 'triggers=' || count(*) c from sqlite_master where type = 'trigger' and tbl_name = 'audit_logs'\"));
    console.log(q('pragma integrity_check'));"
```

| Critério | Esperado |
| :--- | :--- |
| `pii_restante_antes_cutoff` | **0** — tudo abaixo do cutoff já é `@anonimizado.invalid` |
| `contas_inativas_abertas` | só as que estão **dentro** do prazo (e as do bloco C, pendentes de decisão) |
| `triggers` | **2** |
| `pragma integrity_check` | `ok` |

### 6.2. A trigger voltou mesmo?

Não dá para testar com `where 1=0`: a trigger `BEFORE UPDATE` dispara **por linha**, e zero linhas não disparam nada. O teste válido é um `UPDATE` que não muda valor nenhum **numa linha real** — com a trigger no lugar ele aborta; sem ela, grava o mesmo valor e não estraga dado:

```bash
docker run --rm --user 1000:1000 -v gi420cyg12gm6d82vlp3fpqa_cms-data:/data node:24-alpine \
  node --input-type=module -e "
    import { DatabaseSync } from 'node:sqlite';
    const db = new DatabaseSync('/data/cms.db');
    try { db.exec(\"update audit_logs set action = action where rowid = (select rowid from audit_logs limit 1)\"); console.log('FALHA: trigger ausente (UPDATE passou)'); }
    catch (e) { console.log('OK: ' + e.message); }"
```

Esperado: `OK: audit_logs é imutável: UPDATE não é permitido (insira um novo registro)`.
Se vier `FALHA`, reponha a trigger rodando só o `CREATE TRIGGER` do bloco B e repita esta checagem **antes** de subir a aplicação. Tabela vazia dá **falso** `FALHA`: com `audit_logs` sem linhas o `UPDATE` atinge 0 registros e a trigger não dispara — confira `select count(*) from audit_logs` antes; se estiver vazia, valide a existência pelo `sqlite_master` (§6.1) e repita este teste depois do primeiro evento.

### 6.3. Os eventos de auditoria da própria eliminação

```bash
docker run --rm --user 1000:1000 -v gi420cyg12gm6d82vlp3fpqa_cms-data:/data node:24-alpine \
  node --input-type=module -e "
    import { DatabaseSync } from 'node:sqlite';
    const db = new DatabaseSync('/data/cms.db', { readOnly: true });
    console.log(db.prepare(\"select action, metadata_json, created_at from audit_logs where action like 'retention.%' order by created_at desc limit 4\").all());"
```

Esperado: um `retention.users.anonymized` e um `retention.audit_logs.minimized` por execução, com `count` e `cutoff` no `metadata`.

---

## 7. Rollback e o que é irreversível

- **O dado apagado não volta.** Anonimização é eliminação (art. 18): não há rollback do e-mail/nome substituídos. O rollback possível é do **estado do banco**, via snapshot anterior (`docs/runbooks/backup-restore.md` §5) — e ele descarta tudo o que foi escrito depois do backup.
- **Por isso:** backup imediatamente antes (§4) e janela com a aplicação parada (§5.1).
- **Se a execução falhar no meio:** a transação é única, então ou tudo foi aplicado ou nada foi. Se o processo morrer entre o `DROP` e o `CREATE`, o SQLite desfaz o `DROP` (DDL é transacional) — confira com §6.2 e, em dúvida, reponha a trigger.
- **Se o resultado estiver errado mas o snapshot estiver íntegro:** restaurar o snapshot, corrigir o cutoff e reexecutar.

---

## 8. Propagação em backup (o prazo real de erradicação)

A minimização vale para o banco **vivo**. O snapshot mais antigo que ainda contém o dado original expira pela rotação *grandfather-father-son* em **até 4 semanas** (`scripts/backup-sqlite.mjs:38-39`) — esse é o prazo real de erradicação, e ele é **irredutível** (é o preço de ter backup).

| Cópia | Expira? |
| :--- | :--- |
| Banco vivo (`/data/cms.db`) | sim, na execução do procedimento |
| Snapshots locais (`/backups`, volume `…-cms-backups`) | sim, em até 4 semanas pela rotação |
| **Bucket R2** (`BACKUP_R2_PREFIX`) | **não** — o script só faz `PUT` (`scripts/backup-sqlite.mjs:594`); não há `DELETE` nem ciclo de vida |

> **Lacuna conhecida (risco R7 do ADR-0013).** Enquanto o bucket não tiver regra de ciclo de vida, a cópia *offsite* ignora a política. É **ação do dono** no painel do Cloudflare (R2 → bucket → Object lifecycle → expirar em ≥ 30 dias), registrada no ADR §8.7.2. Até lá, este runbook cobre o banco e o volume local, e diz isso explicitamente — não finge cobertura.

---

## 9. Evidência (dry-run real, 20/12/2026)

Executado em **cópia descartável** do `apps/api/data/cms-dev.db` (snapshot via `.backup`, nunca o original), com fixtures sintéticas: uma conta inativa desde 2020, uma inativa em 12/2026, eventos de 2019/2020 e um evento recente. `CUTOFF` = `2023-12-20T00:00:00.000Z`.

### 9.1. Saída do procedimento (via `node:sqlite`, o mesmo caminho do container)

```text
{
 "integridade": "ok",
 "anonimizadas": 1,
 "recentes_intactas": 2,
 "pii_antes_cutoff": 0,
 "pseudo_antes_cutoff": 1,
 "eventos_retention": [
  "retention.users.anonymized#{\"count\":1,\"cutoff\":\"2023-12-20T00:00:00.000Z\"}",
  "retention.audit_logs.minimized#{\"count\":1,\"cutoff\":\"2023-12-20T00:00:00.000Z\"}"
 ],
 "triggers": 2
}
```

### 9.2. A conta recente ficou intacta

`users.recente_intacta = 1` — a conta desativada em 12/2026 não foi tocada (está dentro do prazo). O cutoff é respeitado nos dois sentidos.

### 9.3. Nenhum evento foi apagado

`audit_logs` manteve **todas** as linhas (135 originais + fixtures + os 2 eventos `retention.*`): o evento mais antigo continua em `2019-06-01T00:00:00.000Z`. Só a PII saiu.

### 9.4. A imutabilidade sobreviveu ao procedimento

Executado sobre a cópia depois do bloco B:

```text
UPDATE bloqueado: audit_logs é imutável: UPDATE não é permitido (insira um novo registro)
DELETE bloqueado: audit_logs é imutável: DELETE não é permitido (insira um novo registro)
```

### 9.5. Bloco C (conta inativa sem evento)

```text
sem_evento=u-sem-evento
```

A conta apareceu no diagnóstico e **não** foi anonimizada — é exatamente o comportamento prescrito na §5.2.

---

## 10. Ações do dono

1. **Ratificar a política** (ADR-0013 §8.7.1) — 3 anos, base legal da §2, retenção indefinida do evento pseudonimizado.
2. **Ciclo de vida no bucket R2** (§8) — sem isso a cópia *offsite* não expira.
3. **Primeira execução da janela anual** — janeiro, pelo webmaster.

## Quem chamar

| Situação | Quem |
| :--- | :--- |
| Dúvida sobre prazo, base legal ou exceção | **PO** (controlador) |
| Falha na execução, trigger ausente, banco inconsistente | **@dev** (dono do schema e das migrações) |
| Pedido de titular, incidente com dado pessoal, auditoria da execução | **`@sec`** |
