# ADR-0015 — Backup automático do SQLite com snapshot consistente, cifra e cópia offsite no Cloudflare R2

- **Status:** Proposto
- **Data:** 20/12/2026
- **Aprovação:** — (ADR retroativo: a rotina da issue `#16` está em produção e foi validada em 19/12/2026; ratificação formal do texto pendente do PO — plano v2, Onda 1 item 7)
- **Card Kanban:** `t_81230f51` (tenant `estudemarxismo`)
- **Issues relacionadas:** CMS `#16` (Fase 4.1 — backup automático diário: snapshot local + Cloudflare R2 criptografado)
- **Autores:** `@arq` (retro-ADR), a partir do código em produção em `cms@f930896`
- **Supersedes:** —

---

## 1. Contexto

O CMS guarda em **SQLite** (`/data/cms.db`, WAL ligado) os dados que não existem em nenhum outro lugar: usuários e papéis, espelhos de conteúdo, rascunhos, revisões, comentários de revisão e a trilha de auditoria. O acervo publicado tem cópia no Git (ADR-0014), mas o estado editorial e a identidade **não** — perder o banco significa perder trabalho em andamento e a trilha de responsabilidade.

Até a Fase 4.1 existia apenas um procedimento manual (`docs/runbooks/backup-restore.md`). A rotina automática foi entregue na `#16` e validada em produção em 19/12/2026 (primeiro ciclo real, objeto no R2 e `restore-sqlite.mjs --verify-only` a partir do objeto baixado). Este ADR registra as decisões que estão no código.

### 1.1. Fatos verificados (evidência `path:line`)

| Fato | Evidência |
| :--- | :--- |
| O snapshot usa a **API de backup online do `node:sqlite`** (equivalente a `sqlite3 .backup`) com conexão **read-only** — nunca copia `cms.db`/`cms.db-wal` com `cp` | `scripts/backup-sqlite.mjs:14-18` (cabeçalho) |
| Cada cópia passa por `PRAGMA integrity_check` antes de ser considerada válida | `scripts/backup-sqlite.mjs:344-352` |
| A cifra é **AES-256-GCM** opcional (`BACKUP_ENCRYPTION_KEY`, 32 bytes em base64 ou 64 em hex) | `scripts/backup-sqlite.mjs:259` (`encryptBuffer`), env em `:38-41` |
| Retenção: **14 diários + 4 semanais ISO** distintos, sempre local | `scripts/backup-sqlite.mjs:192-194` (`selectBackupsToPrune` — defaults `dailyKeep`/`weeklyKeep`) |
| Upload offsite para o **Cloudflare R2** via **AWS Signature V4** (`PUT` de objeto), endpoint/bucket/credenciais por env | `scripts/backup-sqlite.mjs:382-453` (SigV4), `:667` (`uploadOffsite`) |
| Ping opcional de **dead-man switch** (Healthchecks) ao final do ciclo | `scripts/backup-sqlite.mjs:1-30` (tabela de env), `docs/runbooks/backup-restore.md:7-10` |
| O restore é um script par: decifra (se `.db.enc`), verifica integridade e só então grava; `--verify-only` confere sem gravar | `scripts/restore-sqlite.mjs:1-14` |
| Em produção o ciclo roda por **Scheduled Task do Coolify** (diária, `0 3 * * *`) — o serviço `backup` do `docker-compose.yml` **não** roda, porque o Coolify usa build pack `dockerfile` | `docs/runbooks/backup-restore.md:7-10`, `:21` |
| O ciclo real, o objeto no R2 e o restore a partir do objeto baixado foram **comprovados** | `docs/runbooks/backup-restore.md:5-10` (§2.4) |

### 1.2. O que está em jogo

- **RPO/RTO:** o CMS é operacional (não é só leitura). Perder 24h de revisão é aceitável; perder a auditoria não é.
- **PII:** o banco carrega e-mails e nomes de colaboradores. O backup precisa sair do host **cifrado**.
- **Falha silenciosa:** um backup que para de rodar é pior que não ter backup — o dead-man switch é parte da decisão.
- **Restore real:** backup não testado é hipótese. O par `restore-sqlite.mjs --verify-only` existe para tornar o teste barato.

---

## 2. Decisão

1. **Snapshot consistente, nunca cópia de arquivo.** O backup usa a API de backup online do `node:sqlite` sobre uma conexão read-only, produzindo um arquivo único consistente mesmo com WAL aberto e escritores concorrentes. `cp` de `cms.db`/`cms.db-wal` é proibido.

2. **Todo snapshot é verificado.** `PRAGMA integrity_check` roda na cópia; snapshot que não passa não é publicado como válido.

3. **Cifra antes de sair do host.** O artefato é cifrado com AES-256-GCM usando `BACKUP_ENCRYPTION_KEY`; a chave **não** é gravada junto do backup. Sem chave configurada o script não falha o backup local (best-effort), mas produção exige a env.

4. **Cópia offsite obrigatória em produção.** O envio ao Cloudflare R2 é feito por `PUT` S3 assinado com SigV4. O backup local sozinho não é considerado proteção suficiente (o host pode ser perdido).

5. **Retenção local determinística:** 14 dias distintos + 4 semanas ISO distintas. A retenção roda sempre; cifra, upload e ping são camadas independentes e best-effort.

6. **Agendamento fora do container da aplicação.** O ciclo roda por Scheduled Task do Coolify, porque o container do CMS é recriado a cada deploy (um loop interno morreria no restart). O serviço `backup` do compose é legado e não roda em produção.

7. **Dead-man switch.** O script pinga o Healthchecks ao final; a ausência do ping é o sinal de que o backup parou.

8. **Restore é um caminho de primeira classe.** `restore-sqlite.mjs` decifra, verifica e grava; `--verify-only` permite o drill sem tocar no banco de produção. Nenhum restore sobrescreve destino existente sem `--force`.

---

## 3. Alternativas consideradas

| Alternativa | Por que foi descartada |
| :--- | :--- |
| **`cp` do `cms.db` + `-wal`** | Cópia inconsistente com WAL ativo; pode gerar banco corrompido ou perder transações. |
| **Litestream (replicação contínua do WAL)** | Reduz o RPO a segundos, mas adiciona um daemon, um segundo formato de recuperação e uma peça a mais para monitorar. Para um CMS de equipe pequena, RPO de 24h é suficiente — fica como evolução possível. |
| **Snapshot de volume do provedor** | Não é offsite e fica acoplado ao host/volume; não protege contra perda da VPS ou do volume. |
| **Backup dentro do container da aplicação (loop)** | O container é recriado em cada deploy; o loop morre e o backup para sem aviso. |
| **Backup sem cifra** | PII em repouso em bucket/volume; viola minimização de exposição. |
| **Só backup local, sem R2** | Não protege contra perda do host — o cenário mais provável de desastre. |
| **Backup sem verificação de integridade** | Um artefato corrompido só é descoberto no restore, quando já é tarde. |

---

## 4. Consequências

- **Positivas:**
  - RPO de 24h e RTO de minutos (baixar o objeto, decifrar, verificar, gravar).
  - PII nunca sai do host em claro; a chave fica em env/gerenciador de senhas.
  - Falha de backup é detectável (ping ausente), não silenciosa.
  - Restore testável sem risco (`--verify-only`), o que torna o drill barato e repetível.
  - Zero dependência pesada: só módulos nativos do Node (`node:sqlite`, `node:crypto`, `node:fs`, `fetch`), roda na imagem `node:24-alpine`.

- **Negativas / custos:**
  - Perda da `BACKUP_ENCRYPTION_KEY` torna os backups **irrecuperáveis** — a custódia da chave é parte do backup.
  - RPO de 24h: até um dia de trabalho editorial pode ser perdido (mitigado pelo estado em Git do conteúdo publicado).
  - Duas superfícies de configuração (Coolify env + bucket R2) e um agendador externo para operar.
  - O compose mantém um serviço `backup` que não roda em produção — risco de confusão operacional documentado no runbook.

- **Neutras / a observar:**
  - O script é idempotente e não escreve no banco de produção (conexão read-only).
  - A retenção é local; o bucket R2 não tem lifecycle configurado por este ADR (verificação periódica manual).
  - O backup não substitui o Git: conteúdo publicado continua tendo o repo do site como cópia (ADR-0014).

---

## 5. Riscos e mitigações

| # | Risco | Prob. | Impacto | Mitigação |
| :--- | :--- | :--- | :--- | :--- |
| R1 | Backup para de rodar sem ninguém notar | média | alto | Ping de dead-man switch (Healthchecks) + alerta de ausência; verificação periódica do objeto mais recente no R2. |
| R2 | Perda da chave de cifra | baixa | crítico | Chave no gerenciador de senhas + env do Coolify; documentada no runbook; drill de restore usa a mesma chave. |
| R3 | Credencial R2 vazada | baixa | alto | Token S3 escopado ao bucket; rotação no runbook `rotacao-segredos.md`; bucket privado. |
| R4 | Backup nunca testado até o dia do desastre | média | alto | `restore-sqlite.mjs --verify-only` trimestral; §2.4 do runbook já registra um drill real. |
| R5 | Volume de backups enche o disco | baixa | médio | Retenção 14+4 aplicada a cada ciclo; monitor de disco no runbook de observabilidade. |
| R6 | Restore sobrescreve banco errado | baixa | alto | `--force` obrigatório para sobrescrever; aviso de `-wal`/`-shm` órfãos; procedimento no runbook. |

---

## 6. Plano de execução

**Este ADR é docs-only** — a rotina já está implementada e validada. Não altera código.

1. **Este card (`t_81230f51`):** persistir o ADR como `Proposto` + linha no índice.
2. **Ratificação (PO):** promover para `Aceito (DD/MM/AAAA)` no GATE do plano v2.
3. **Onda 2 (@arq):** retro-spec `docs/specs/backup-restore-r2.md` (risco ALTO — PII + credenciais) com STRIDE.
4. **Onda 2 (@sec):** retro-review do Backup/R2 usando este ADR como fonte.

---

## 7. Decisões do dono

- **Ratificar este ADR retroativo** (rotina da `#16`, validada em 19/12/2026) — pendente.
- **Confirmar RPO de 24h** como aceitável (alternativa Litestream fica registrada como evolução, não como dívida).
- **Custódia da `BACKUP_ENCRYPTION_KEY`:** onde a cópia de recuperação vive (gerenciador de senhas) e quem tem acesso.
