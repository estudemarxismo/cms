---
feature: backup-restore-r2
issue: "#16"
range: 187daf0a16475744573e8cd97b13de50de775c50..f9308963b1146b8ed40802f2f74cf5cd08471d62
reviewed_at: 2026-12-20T02:58:00-03:00
verdict: APROVADO
rounds: 1
findings:
  bloqueante: 0
  alto: 0
  medio: 5
  sugestao: 5
checks:
  tests: PASS
  lint: PASS
  semgrep: N/A
  trivy: N/A
  gitleaks: N/A
fechados:
  - achado: B1
    commit: 15e9274
    teste: "apps/api/tests/backup-sqlite.test.ts — 'R2 configurado sem chave ⇒ ping /fail e degradado, mas o ciclo local segue ok (B1)' + 'R2 + chave ⇒ upload ok e ping de sucesso (não degrada) (B1)'; arquivo 29/29 e suíte 616/616 (80 arquivos) sobre o fix original 51a0b25, na main em 15e9274 (PR #172)"
  - achado: B4
    commit: 15e9274
    teste: "apps/api/tests/backup-sqlite.test.ts — 'timeout no upload do R2 não trava o ciclo: retorna ok com uploaded:false e degradado (B4)' + 'timeout no ping do Healthchecks não trava o ciclo (B4)', com fetch que só rejeita no AbortSignal"
---

# Review — backup-restore-r2 (snapshot SQLite, AES-256-GCM, R2, restore)

- **Spec:** `docs/specs/backup-restore-r2.md` (`risco_efetivo: alto`, ADR-0015) — *a retro-spec entra em `main` pelo PR #90 (`t_ed1af117`); referência textual até o merge*
- **Issue:** `#16` · **Em produção desde:** `187daf0` (17/12/2026) · drill real de restore em 19/12/2026
- **Range congelado:** `187daf0a16475744573e8cd97b13de50de775c50..f9308963b1146b8ed40802f2f74cf5cd08471d62`
- **Revisor:** @sec · **Rodada:** `1` · **Data:** `20/12/2026`
- **Tipo:** **retro-review** (rotina já em produção na adoção da v2).

> **Veredito: `APROVADO`** — `0` bloqueante, `0` alto. A cifra está correta (AES-256-GCM com auth tag verificada), o segredo não é logado nem gravado junto do artefato, o backup **nunca** sobe em claro, o restore valida antes de gravar e a suíte prova adulteração/truncamento/chave errada. Os 5 `[MÉDIO]` e 5 `[SUGESTÃO]` ficam como pendência com card; nenhum é requisito para o gate.

## Checks determinísticos

Mesmo worktree isolado do review de `publicacao-via-pr` (`docs/reviews-onda2-t_90ed5f30`), código byte-idêntico ao `main@f930896`.

| Check | Comando · versão | Saída (exit · contagem) | SHA |
| :--- | :--- | :--- | :--- |
| Testes | `npm test` · vitest `4.0.15` | `exit 0 · 79 arquivos / 595 testes passed` (backup: `apps/api/tests/backup-sqlite.test.ts`, 25 casos) | `f930896` |
| Lint | `npm run lint` · eslint `9.39.5` | `exit 0 · 0 erros / 35 warnings` | `f930896` |
| Markdown | `npx -y markdownlint-cli2@0.24.2` | `exit 0 · 51 arquivos · 0 issues` | `f930896` |
| Semgrep | — | `N/A — não instrumentado no repo (card t_f0e171f1)` | `f930896` |
| Trivy | — | `N/A — não instrumentado no repo (card t_f0e171f1)` | `f930896` |
| Gitleaks | — | `N/A — sem job no CI (card t_aa477665)`; rodada manual: 2 achados, ambos FP de fixture, **0 segredos** | `f930896` |

**Como a suíte foi executada:** `npm test` com `VITEST_MAX_WORKERS=4` (flake conhecido de a11y sob paralelismo máximo — card `t_ee817419`; nenhum teste pulado).

**Sondas de comportamento** (executadas contra o script de produção, banco descartável em `tmp`, sem PII):

```text
# 1) R2 configurado SEM chave de cifra
{"probe":"r2-configurado-sem-chave","result":{"ok":true,"uploaded":false,"encrypted":false},
 "logMsgs":["backup.snapshot_ok","backup.upload_skipped_no_key","backup.healthcheck_ping"],
 "pings":[{"url":"https://hc.example/ping/abc","method":"GET"}]}

# 2) retenção 0/0
{"probe":"retencao-0-0","ok":true,
 "pruned":["cms-backup-20261221T030000Z.db","cms-backup-20261220T030000Z.db"],
 "arquivosRestantes":[]}
```

## Rodadas

### Rodada 1 — 2026-12-20 — `APROVADO` (com 5 `[MÉDIO]` e 5 `[SUGESTÃO]`)

| # | Severidade | Local (`Arquivo:linha`) | Achado | Evidência |
| :--- | :--- | :--- | :--- | :--- |
| B1 | `[MÉDIO]` | `scripts/backup-sqlite.mjs:575-580` (+ `:629-637`) | **Offsite mudo com ciclo verde**: R2 configurado sem `BACKUP_ENCRYPTION_KEY` ⇒ `upload_skipped_no_key` (warn), `runBackup` devolve `ok:true` e `finish()` pinga o Healthchecks na URL de **sucesso**. O backup offsite deixa de existir e o dead-man switch continua verde — só resta o backup local, no mesmo host. | Sonda 1 acima: `ok:true, uploaded:false` + ping em `https://hc.example/ping/abc` (sem `/fail`). |
| B2 | `[MÉDIO]` | `scripts/backup-sqlite.mjs:536-547` | **`protect` existe, é testado, e a produção não usa**: `selectBackupsToPrune` aceita `protect` (`:189-203`) e o teste prova que o snapshot novo nunca é removido (`backup-sqlite.test.ts:181`), mas `applyRetention` chama sem ele. Com `BACKUP_RETENTION_DAILY=0` (aceito por `toInt`, `:498-501`) o ciclo **apaga o snapshot que acabou de criar**. | Sonda 2: `pruned` inclui o arquivo recém-criado; `arquivosRestantes: []`. |
| B3 | `[MÉDIO]` | `scripts/restore-sqlite.mjs:111-112` | **Restore não-atômico**: `writeFileSync(p.outPath, plain)` escreve direto no destino. Disco cheio, OOM ou `docker stop` no meio deixa `/data/cms.db` **truncado** — no caminho de recuperação, quando o banco antigo já foi renomeado (runbook §5). | Leitura: sem `.tmp` + `rename`; `writeFileSync` em uma única chamada, sem fsync/atomicidade. |
| B4 | `[MÉDIO]` | `scripts/backup-sqlite.mjs:526-533` (usado em `:593` e `:633`) | **Nenhuma chamada de rede do ciclo tem timeout**: `fetchQuiet` não passa `AbortSignal.timeout`. R2 ou Healthchecks pendurado trava o processo: o job agendado não termina, a próxima execução não começa e o dead-man só dispara pelo período do check. | Leitura: `fetchFn(url, init)` sem `signal`; o `PUT` (:593) e o ping (:633) são `await` no caminho do ciclo. |
| B5 | `[MÉDIO]` | `scripts/backup-sqlite.mjs:292-304` | **`encryptFile` deixa lixo e destino parcial com nome final**: escreve `${dest}.ct`, depois header + corpo em `dest`. Em falha, o `.ct` fica órfão (não casa com `BACKUP_NAME_RE` ⇒ **nunca é podado**) e `dest` pode existir parcialmente com o nome definitivo. | Leitura: `rmSync(tmp)` só no caminho feliz; nenhum `finally`. |
| B6 | `[SUGESTÃO]` | `scripts/backup-sqlite.mjs:582` | Upload lê o **arquivo inteiro** em memória (`readFileSync`). Com DB de centenas de MB, pico de RSS no container. | Leitura + ordem de grandeza atual (1.085.474 B no drill). |
| B7 | `[SUGESTÃO]` | `scripts/backup-sqlite.mjs:598-603` | **Sem verificação pós-PUT**: o ciclo confia no `res.ok`. Objeto truncado no bucket só aparece no dia do restore. | Leitura: nenhum `HEAD`/`Content-Length`/`ETag` conferido. |
| B8 | `[SUGESTÃO]` | Bucket R2 (spec D1) | Sem **lifecycle**, **versioning** ou **Object Lock**: objetos crescem indefinidamente e o token (`Object Read & Write`) pode **apagar todos** os backups. | Spec `backup-restore-r2` §9 D1; runbook §3.2 (token restrito ao bucket, mas com escrita). |
| B9 | `[SUGESTÃO]` | `scripts/restore-sqlite.mjs:134` | `--key` na CLI põe a chave em **argv/histórico**. O runbook usa `BACKUP_ENCRYPTION_KEY` no container (correto), mas o HELP não desencoraja o uso em produção. | `parseArgs`: `else if (a === '--key') args.key = argv[++i];` |
| B10 | `[SUGESTÃO]` | `scripts/restore-sqlite.mjs:86-93` | O restore valida integridade **estrutural** (SQLite), não **identidade**: qualquer SQLite íntegro de outro sistema passa e é gravado em `/data/cms.db`. | `PRAGMA integrity_check` não diz nada sobre `schema_migrations`. |

**Antes → correção proposta** (retro-review sem fix nesta rodada):

| # | Antes | Correção proposta (card) |
| :--- | :--- | :--- |
| B1 | `warn upload_skipped_no_key` + ping de sucesso | `finish` com `degraded` ⇒ ping `/fail` quando R2 configurado sem chave (ou `config_invalid` no boot) (`t_ce6d19f1`) |
| B2 | `selectBackupsToPrune(entries, {dailyKeep, weeklyKeep})` | passar `protect: fileName` + rejeitar `dailyKeep + weeklyKeep === 0` (`t_2f8c4dd7`) |
| B3 | `writeFileSync(outPath, plain)` | `<out>.tmp` no mesmo diretório + `fsync` + `renameSync`; limpar em erro (`t_2f8c4dd7`) |
| B4 | `fetch(url, init)` | `signal: AbortSignal.timeout(30_000)` (env), com log distinto de timeout (`t_ce6d19f1`) |
| B5 | `${dest}.ct` + `dest` parcial | cifrar para `<dest>.tmp`, `rename` no fim, `rmSync` no `finally` (`t_2f8c4dd7`) |
| B6–B10 | — | streaming, verificação pós-PUT, lifecycle/Object Lock, aviso do `--key`, check de `schema_migrations` (`t_662df05d`) |

## Fechados

**Dois achados fechados** (`B1` e `B4`): o fix original é o commit `51a0b25` — `fix(ops): backup offsite degradado explicito + timeout de rede (B1/B4, refs #16)`, branch `fix/backup-offsite-timeout-t_ce6d19f1`, aprovado no card `t_ce6d19f1` —, integrado à `main` pelo PR #172 (`15e9274`, rebase que supersede #162 e traz também B6–B10 e o residual `t_62271c74`). Os contadores `findings.medio: 5` do frontmatter permanecem como **histórico da rodada 1** (snapshot em `f930896`).

| Achado | Commit | Teste / evidência |
| :--- | :--- | :--- |
| `B1` `[MÉDIO]` — offsite mudo com ciclo verde: R2 configurado sem `BACKUP_ENCRYPTION_KEY` | `15e9274` (fix original `51a0b25`) — `fix(ops): backup offsite degradado explicito + timeout de rede (B1/B4, refs #16)` · branch `fix/backup-offsite-timeout-t_ce6d19f1` | `runBackup` devolve `degraded:true` e pinga `<url>/fail` nesse caso, mantendo `ok:true` no caminho local; `apps/api/tests/backup-sqlite.test.ts` com 2 casos novos (B1×2) — **29/29** no arquivo e **616/616** (80 arquivos) na suíte, executados pelo revisor sobre `51a0b25`. Sonda do revisor contra o módulo de produção: `{"ok":true,"uploaded":false,"degraded":true}` + ping `https://hc.example/ping/abc/fail`. |
| `B4` `[MÉDIO]` — nenhuma chamada de rede do ciclo tinha timeout | idem | `fetchQuiet` aplica `AbortSignal.timeout(BACKUP_NETWORK_TIMEOUT_MS)` (default `30000`; valor ≤ 0 cai no default) no `PUT` do R2 **e** no ping; logs `backup.upload_timeout` / `backup.healthcheck_timeout`, distintos de `upload_failed`. 2 casos novos com `fetch` que só rejeita no `AbortSignal`. Sonda do revisor: upload pendurado retornou em **84 ms** e ping pendurado em **72 ms** (timeout injetado de 60 ms), ambos com `ok:true, uploaded:false`. |

**Escopo do fechamento:** os dois achados fecham **apenas** o caso "R2 completo sem chave". A classe "offsite morto com monitor verde" por **falha de upload** ou **`BACKUP_R2_*` parcial** (endpoint sem credencial) ficou no card `t_62271c74` (@infra) e está fechada na `main` pelo mesmo PR #172 (`15e9274`). A descrição original em §Rodada 1 não é reescrita — permanece como o snapshot de `f930896`.

## Pendências

| # | Severidade | Descrição | Card | Dono |
| :--- | :--- | :--- | :--- | :--- |
| P1 | `[MÉDIO]` | Offsite silencioso (R2 sem chave ⇒ ciclo verde) + timeouts de rede do ciclo — **FECHADO** (fix `51a0b25`, na `main` em `15e9274`) | `t_ce6d19f1` · residual `t_62271c74` | @infra |
| P2 | `[MÉDIO]` | Retenção sem `protect` (apaga o snapshot novo com `dailyKeep=0`), `encryptFile` não-atômico, restore não-atômico | `t_2f8c4dd7` | @dev |
| P3 | `[SUGESTÃO]` | Streaming do upload, verificação pós-PUT, lifecycle/Object Lock no bucket, aviso do `--key`, check de identidade do DB | `t_662df05d` | @infra |

## LGPD

O banco carrega **dado pessoal real**: identidade e e-mail dos colaboradores (`users`), autoria de rascunhos/revisões, trilha de auditoria com `actor_email`.

| # | Item | Resultado | Evidência / motivo do N/A |
| :--- | :--- | :--- | :--- |
| 1 | Base legal e finalidade | `OK` | Finalidade: continuidade do serviço e recuperação de estado editorial (ADR-0015). O snapshot existe para restaurar, não para analisar. |
| 2 | Minimização | `OK` | O snapshot é o banco **inteiro** — minimizar campos quebraria o restore. A compensação exigida é cifra + bucket privado + retenção, e as três estão implementadas. |
| 3 | PII em logs/URLs | `OK` | Todos os pontos de log foram lidos (`:85-112` logger JSON, `:599` `uploaded`, `:602/605` `upload_failed`, `:665` `integrity_failed`, `:679` `snapshot_ok`): só `file`, `sizeBytes`, `bucket`, `key`, `status`/`error.name`. **Nenhum** conteúdo de banco, nenhum e-mail, nenhuma chave. A URL do R2 não contém credencial (SigV4 em header). |
| 4 | Dado de menor | `N/A` | Sem dado de menor no ecossistema (usuários do CMS são colaboradores adultos). |
| 5 | Retenção e descarte | `PARCIAL` | Local: GFS 14 d + 4 sem implementado e testado (`:192-222`, teste `:146-196`). Offsite: **sem lifecycle no bucket** (B8) ⇒ retenção indefinida. |
| 6 | Direitos do titular | `OK` (com ressalva B8) | O descarte local é determinístico e o artefato é cifrado; eliminação definitiva depende de lifecycle/versioning no bucket. |
| 7 | Fixtures e ambientes não-produção | `OK` | Testes usam banco descartável em `mkdtemp` com uma tabela sintética (`backup-sqlite.test.ts:230-259`); nenhuma fixture com PII real. A sonda deste review repetiu o padrão (tabela `t`, uma linha `'x'`). |

## STRIDE

`risco_efetivo: alto` (PII no snapshot) → STRIDE completo.

| Categoria | Ameaça | Mitigação verificada | Evidência (`path:line`) / teste | Situação |
| :--- | :--- | :--- | :--- | :--- |
| **S** — Falsificação (Spoofing) | Usar credencial R2 roubada para **plantar** um "backup" falso e induzir um restore; ou usar token de registry falso no `npm ci`. | Token R2 restrito ao bucket e só em env de runtime; o restore **decifra com auth tag GCM** e roda `PRAGMA integrity_check` antes de gravar — objeto forjado não decifra nem valida; restaurar exige acesso ao host. | runbook §3.2; `backup-sqlite.mjs:274-289,349-358`; `restore-sqlite.mjs:73-90` | `OK` |
| **T** — Adulteração (Tampering) | Bit flip / edição manual / upload parcial, descoberto só no restore. | AES-256-GCM com tag de 128 bits (qualquer alteração falha); `magic` conferido com `timingSafeEqual`; `integrity_check` no backup **e** no restore. | `backup-sqlite.mjs:274-289`; `restore-sqlite.mjs:86-90`; testes `backup-sqlite.test.ts:217-228` (adulteração e magic errado) | `OK` |
| **R** — Repúdio (Repudiation) | Negar que houve backup/restore ou qual snapshot foi restaurado. | Log JSON por evento com `ts`, `file`, `sizeBytes`, `encrypted`, `uploaded`, `integrity`; o nome carrega o instante UTC; drill de 19/12/2026 registrado no runbook com objeto e tamanho reais. | `backup-sqlite.mjs:85-112,679,695`; runbook §2.4/§7 | `OK` |
| **I** — Vazamento (Information disclosure) | PII em claro no volume ou no bucket; chave vazando junto do artefato ou em log. | Sem chave ⇒ **não há upload** (recusa explícita, `:575-580`); temporário em claro removido após cifrar (`:671-676`); chave nunca logada nem gravada; bucket privado. **Ressalva:** a recusa é `warn` + ping verde (B1), e o `.ct` órfão pode ficar no volume (B5). | `backup-sqlite.mjs:569-608,671-676`; runbook §3.1/§3.2 | `OK` com pendências B1/B5 |
| **D** — Negação de serviço (Denial of service) | O backup **parar em silêncio** e a equipe só descobrir no incidente; ou o ciclo travar o banco. | Dead-man switch (ping a cada ciclo, `/fail` em falha); snapshot por API de backup online em conexão `readOnly` (não bloqueia escritores). **Ressalvas:** o ping é verde quando o offsite está desligado (B1) e não há timeout de rede (B4). | `backup-sqlite.mjs:322-328,629-637`; runbook §3.3 | `OK` com pendências B1/B4 |
| **E** — Elevação de privilégio (Elevation of privilege) | Alguém com acesso ao host usar o restore para **sobrescrever produção** (rebaixar papel / plantar webmaster) ou usar o script como escrita arbitrária. | Restore exige destino explícito e `--force` para sobrescrever (`TARGET_EXISTS` sem flag); o script **só grava** o arquivo — não sobe a API; execução exige acesso ao host; a auditoria pós-restore permite detectar usuário plantado. | `restore-sqlite.mjs:95-113`; runbook §2.4/§5 | `OK` |

## Verificações de contrato (spec × código)

| Regra da spec | Situação | Evidência |
| :--- | :--- | :--- |
| R1 snapshot por API online em conexão read-only (nunca `cp`) | `OK` | `backup-sqlite.mjs:322-328`; teste `:449-467` (dados que ainda estão no WAL) |
| R2 normalização para arquivo único (sem `-wal`/`-shm`) | `OK` | `:329-340`; teste `:259-277` |
| R3 `integrity_check` antes de aceitar o snapshot | `OK` | `:344-360,662-668` |
| R4 com chave definida o artefato é **sempre** cifrado e o `.plain` é apagado | `OK` | `:671-676` |
| R5 nunca subir em claro (R2 sem chave ⇒ sem upload) | `OK` | `:575-580`; teste `:406-425` |
| R6 retenção GFS 14 d + 4 sem, sempre aplicada | `OK` (ressalva B2) | `:192-222,536-559`; testes `:146-196` |
| R7 fatal só em falha de banco/integridade; resto best-effort | `OK` | `:562-565,614-637` |
| R8 SigV4 próprio (sem SDK, `region: auto`, `service: s3`) | `OK` | `:361-484`; teste com vetores independentes `:37-134` |
| R9 ping do Healthchecks sempre (`/fail` em falha) | `OK` (ressalva B1) | `:629-637`; testes `:426-447` |
| R10 restore só grava após decifrar **e** verificar; `--force` para sobrescrever | `OK` (atomicidade em B3) | `restore-sqlite.mjs:73-113`; testes `:310-337` |
| R11 artefato autocontido (timestamp UTC no nome) | `OK` | `:74,141-160` |
| R12 produção por Scheduled Task do Coolify (não `--loop`) | `OK` | runbook §2.2/§2.4; PR #83 |

## Observações

- **Custódia da chave**: `BACKUP_ENCRYPTION_KEY` só existe em env de runtime do Coolify + cofre humano (runbook §3.1/§7). Nada no repositório, nada no artefato, nada em log — verificado por leitura e pelo Gitleaks. A perda da chave torna os `.db.enc` irrecuperáveis **por design** (ADR-0015/P2); a rotação (D2) continua sem procedimento, como a spec registra.
- **Restore drill**: a evidência de produção de 19/12/2026 (objeto `backups/cms-backup-20261219T020315Z.db.enc`, 1.085.474 B, `restore.integrity_ok`) está no runbook §2.4/§7 e foi usada como linha de base; não reexecutei o drill contra o R2 neste review (exigiria a chave de produção, que não deve transitar por agente). O que verifiquei de forma independente foi o **código** e o comportamento em banco descartável.
- **PII no snapshot**: coberta — cifrada em repouso e no bucket; o risco residual é operacional (B1/B8), não de exposição.

## Escopo verificado (lido linha a linha)

`scripts/backup-sqlite.mjs` (767 l., integral), `scripts/restore-sqlite.mjs` (173 l., integral), `apps/api/tests/backup-sqlite.test.ts` (467 l. — 25 casos), `docs/runbooks/backup-restore.md` (§1–§7), `.env.example` (§backup: placeholders vazios), `docker-compose.yml`/Dockerfile (volume `/backups`), PR #83 (ativação no Coolify).
