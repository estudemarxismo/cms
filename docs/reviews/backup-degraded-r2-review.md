---
feature: backup-degraded-r2
issue: "N/A — card-only t_62271c74 (refs #16, issue histórica fechada; PR #162)"
pr: "#162"
range: 579a4a5393ff2a7a9c2fe5a42b11c16d40126ae3..9234726c1379379446df8f18cc070d0a84eb6e70
head: 9234726c1379379446df8f18cc070d0a84eb6e70
reviewed_at: 2026-12-20T16:10:00-03:00
verdict: APROVADO
rounds: 2
findings:
  bloqueante: 0
  alto: 0
  medio: 0
  sugestao: 0
checks:
  tests: PASS
  lint: PASS
  semgrep: PASS
  trivy: PASS
  gitleaks: PASS
fechados:
  - achado: "M1 [MÉDIO] — BACKUP_R2_PREFIX sozinho conta como 'R2 parcial' (0d50398)"
    commit: 9234726
    teste: "scripts/backup-sqlite.mjs:657-662 (R2_ENV_KEYS só com as quatro credenciais) + :974 (log do uploadOffsite usa o r2Partial do resolveConfig) + :692/:1086/:1199; testes apps/api/tests/backup-sqlite.test.ts:851-872 ('só BACKUP_R2_PREFIX … ⇒ no-op intencional, sem degraded e ping verde (M1)') e :1001-1006 ('BACKUP_R2_PREFIX sozinho NÃO conta como R2 parcial'); sonda @sec: 0d50398 ⇒ r2Partial:true, degraded:true, ping /ping/abc/fail; 9234726 ⇒ r2Partial:false, ok:true sem degraded, ping /ping/abc"
  - achado: "S1 [SUGESTÃO] — BACKUP_NETWORK_TIMEOUT_MS sem teto nem validação estrita (3e4→3 ms; >2^31−1→timer de 1 ms; >2^32−1→RangeError fora do try)"
    commit: 9234726
    teste: "toStrictInt + MAX_NETWORK_TIMEOUT_MS (scripts/backup-sqlite.mjs:101, :647-652, :726-728); signal criado dentro do try do fetchQuiet (:768-772); testes :976-983 (it.each 3e4/2147483648/5000000000/600001/' 50 x' → 30000), :985-988 (teto 600000 aceito), :923-933 (runBackup com networkTimeoutMs 5e9 ⇒ ok:true, fetchFn não chamado); sonda @sec: pré-fix REJECTED RangeError × head resolve ok:true"
  - achado: "S2 [SUGESTÃO] — runbook afirmava que o grace do Healthchecks absorve falha transitória"
    commit: 9234726
    teste: "docs/runbooks/backup-restore.md:253-258 (§3.2) e :303-305 (§3.3) — /fail marca o check Down na hora; grace só vale para check atrasado; grep 'grace' no runbook ⇒ só as duas linhas corrigidas"
  - achado: "S3 [SUGESTÃO] — retro-spec backup-restore-r2 defasada depois do merge"
    commit: 9234726
    teste: "docs/specs/backup-restore-r2.md §2.1 (:57 BACKUP_NETWORK_TIMEOUT_MS), §2.2 (:66 degraded?), §2.3 (:81-87 logs novos), §4 B7 (:128 degraded:true + /fail), §7 (:206), §8 (:218-219), §10 (:244 'Alterada por #162')"
  - achado: "S4 [SUGESTÃO] — restore.key_on_argv sem teste; fixtures de e-mail fora do TLD .test"
    commit: 9234726
    teste: "apps/api/tests/backup-sqlite.test.ts:1120-1145 (spawn de restore-sqlite.mjs --key: stdout tem restore.key_on_argv e não a chave) e :337 (a@example.test/b@example.test/c@example.test); spawn próprio do @sec: exit 1 (SOURCE_MISSING), warn restore.key_on_argv no stdout, chave ausente de stdout/stderr"
---

# Review — `backup-degraded-r2` (dead-man degradado em upload falho/R2 parcial + hardening B1/B4/B6–B10)

- **Spec:** `docs/specs/backup-restore-r2.md` (retro-spec, `status: implementado`, `risco_efetivo: alto`) — sincronizada na rodada 2 (S3 fechado)
- **Card:** `t_62271c74` (rodada 1) e `t_e01db8e3` (pendências, rodada 2) · **Issue:** N/A (refs `#16`, fechada) · **PR:** estudemarxismo/cms#162
- **Branch:** `fix/backup-degraded-r2-t_62271c74` · **Base:** `main` `579a4a5`
- **Range congelado:** `579a4a5393ff2a7a9c2fe5a42b11c16d40126ae3..9234726c1379379446df8f18cc070d0a84eb6e70` (2 commits, 11 arquivos na rodada 1 + 6 na rodada 2) — a rodada 2 estende o veredito do head `0d50398` para `9234726`
- **Delta da rodada 2:** `0d50398384da2a19633e93fbf31df5201c2c86de..9234726c1379379446df8f18cc070d0a84eb6e70` — 1 commit, 6 arquivos (`scripts/backup-sqlite.mjs`, `apps/api/tests/backup-sqlite.test.ts`, `.env.example`, `docs/runbooks/backup-restore.md`, `docs/specs/backup-restore-r2.md`, `CHANGELOG.md`), +172/−33
- **Arquivos no range (rodada 1):** `scripts/backup-sqlite.mjs` (+456/−…), `scripts/restore-sqlite.mjs` (+102/−…), `apps/api/tests/backup-sqlite.test.ts` (36→60 testes), `apps/api/tests/version.test.ts`, `docs/runbooks/backup-restore.md`, `.env.example`, `CHANGELOG.md`, `package.json`, `apps/api/package.json`, `apps/web/package.json`, `package-lock.json` (só `version`)
- **Revisor:** @sec · **Rodadas:** 1 (lente *artifact*, `579a4a5..0d50398`) e 2 (lente *artifact* + execução própria, delta `0d50398..9234726`) · **Data:** 20/12/2026
- **Pendências:** card `t_e01db8e3` (`@infra`, M1 + S1–S4) — **fechadas em `9234726`** (§Fechados)

## Veredito

**APROVADO** (rodada 2, head `9234726`) — 0 `[BLOQUEANTE]`, 0 `[ALTO]`, 0 `[MÉDIO]`, 0 `[SUGESTÃO]` abertos.

A rodada 1 aprovou `579a4a5..0d50398` com 1 `[MÉDIO]` (M1) e 4 `[SUGESTÃO]` (S1–S4) — nenhum bloqueante — e devolveu os cinco como pendências no card `t_e01db8e3` (`@infra`). O `@infra` resolveu os cinco em `9234726`, empilhado no PR #162 sobre o head revisado. Reexecutei tudo no head novo e provei o antes → depois com sonda própria no módulo de produção (pré-fix `0d50398` × head `9234726`): **M1, S1, S2, S3 e S4 fecham** (§Rodada 2, §Fechados); os controles (R2 parcial, R2 sem chave, happy path, no-op) ficam iguais.

O veredito vale **exclusivamente** para o range `579a4a5393ff2a7a9c2fe5a42b11c16d40126ae3..9234726c1379379446df8f18cc070d0a84eb6e70` (rodada 1 `579a4a5..0d50398` + delta `0d50398..9234726`). Qualquer commit novo no PR depois de `9234726` (inclusive o do `@documentador`) invalida este parecer e exige rodada nova sobre o novo `head`; a exceção são os dois commits pós-head permitidos pelo protocolo (release/doc e review), cada um confinado ao próprio diretório.

O PR é **cumulativo por necessidade**: as duas branches das pendências anteriores nunca foram mergeadas e partiam de base anterior à consolidação `#149` — `fix/backup-offsite-timeout-t_ce6d19f1` @ `51a0b25` (B1/B4) e `fix/backup-hardening-b6b10-t_662df05d` @ `5aaa507` (B6–B10). O range reconcilia as duas sobre `origin/main` `579a4a5` (port, não merge cru) e acrescenta o fechamento do residual **R1/R2** desta card. Por isso revisei o **range inteiro**, não só o delta do residual — e confirmei que o port não perdeu nada do que já estava na `main` (B2/B3/B5 e `authTagLength` do GCM) nem das duas branches.

## O que o range entrega (mapa achado → evidência)

| Origem | Item | O que entra | Verificação independente do @sec |
| :--- | :--- | :--- | :--- |
| card `t_ce6d19f1` (B1) | dead-man verde com R2 sem chave | `isDegradedCycle` (`scripts/backup-sqlite.mjs:1024-1030`) + `pingHealthchecks` (`:778-787`) — `degraded:true` e ping `<url>/fail` | sonda `b1_sem_chave`: `ok:true, uploaded:false, degraded:true`, ping `/ping/abc/fail`, log `backup.upload_skipped_no_key` |
| card `t_ce6d19f1` (B4) | endpoint pendurado trava o ciclo | `fetchQuiet` com `AbortSignal.timeout` e `timeoutMs` injetável (`:738-747`), `BACKUP_NETWORK_TIMEOUT_MS` (`:699`, `:714`), logs `backup.upload_timeout` / `backup.healthcheck_timeout` | sonda `b4_put_hang` (80 ms): termina em **94 ms**, `degraded:true`; `b4_head_hang` (80 ms): **103 ms**, `upload_verify_failed head_failed` |
| card `t_62271c74` (R1) | `PUT` falho ainda pinga sucesso | `uploaded !== true` com R2 completo + chave ⇒ degradado (`:1029`) | sonda `r1_put_reset` e `r1_put_500`: `degraded:true`, ping `/ping/abc/fail`, log `backup.upload_failed` preservado. **No pré-fix `579a4a5`: ping `/ping/abc` (verde)** |
| card `t_62271c74` (R2) | `BACKUP_R2_*` parcial ainda pinga sucesso | `resolveConfig.r2Partial` (`:660-670`, `:703`, `:712`) + `warn backup.upload_config_partial` com nomes em falta (`:941-945`) | sonda `r2_parcial_ep_bucket`: `degraded:true`, ping `/fail`, `missing: [BACKUP_R2_ACCESS_KEY_ID, BACKUP_R2_SECRET_ACCESS_KEY]`. **No pré-fix: ping verde** |
| card `t_662df05d` (B6) | `readFileSync` do snapshot inteiro | `hashFile` em streaming (`:427-437`), `createReadStream` + `Content-Length` + `payloadHash` no `PUT` (`:958-986`) | sonda `happy`: `PUT` com `Content-Length: 8226`, **sem chunked**, corpo 8226 B; `readFileSync` não existe mais em `backup-sqlite.mjs` |
| card `t_662df05d` (B7) | upload aceito sem conferir o objeto | `buildS3HeadRequest` (`:594-620`) + `verifyRemoteObject` (`:892-920`) — `Content-Length` obrigatório, `ETag` quando MD5; `backup.uploaded` só com `verified:true` | sonda `b7_head_mismatch` (`size_mismatch`) e `b7_head_404` (`head_failed`): `uploaded:false, degraded:true`. **No pré-fix: `uploaded:true`** |
| card `t_662df05d` (B8) | bucket sem lifecycle/versioning/Object Lock | runbook §3.4 (doc); aplicação no bucket segue no card `t_51eae19c` (`@infra`, `blocked`) | conferido no head: `docs/runbooks/backup-restore.md:310-343` (§3.4) — lifecycle 35 d em `backups/`, versioning; Object Lock exige bucket novo (decisão do dono, `t_51eae19c`) |
| card `t_662df05d` (B9) | `--key` no argv | `warn restore.key_on_argv` (`scripts/restore-sqlite.mjs:333-339`) + HELP e runbook §5 | `node scripts/restore-sqlite.mjs --help` mostra o aviso; sem teste (S4) |
| card `t_662df05d` (B10) | restore aceita SQLite íntegro de outro sistema | `verifyCmsDatabase` + `REQUIRED_TABLES` (`restore-sqlite.mjs:36-66`), `rejectInvalidArtifact` (`:205-219`), `WRONG_DATABASE` antes de gravar (`:261-263`) | 3 testes (recusa grava, recusa `--verify-only`, aceita CMS); `REQUIRED_TABLES` conferido contra `apps/api/src/db/migrations/0001_normalized_schema.ts` e `runner.ts` — as 5 tabelas existem |
| `main` (B2/B3/B5, `authTagLength`) | preservados no port | `protect` na retenção (`:1153`), `encryptFile` atômico (`:332-350`), `writeFileAtomic`/`persistRestore` (`restore-sqlite.mjs:120-176`), `authTagLength: TAG_LEN` nas 3 chamadas GCM (`:279`, `:311`, `:334`) | lidos no head; `git diff 5aaa507..0d50398` mostra que o port re-adicionou exatamente esses itens; testes 36→60 incluem os de B2/B5 |

## Checks determinísticos

Ambiente: Windows 11 · Node **v26.14.0** (host) e **v24.24.0** (container `node:24-alpine`, runtime da produção) · vitest 4.1.12 · eslint 9.39.5 · tsc 5.9.3 · worktree de review próprio em `0d50398` (`rev-head`), `node_modules` junctionado do worktree `t_9fe1208b` — `package-lock.json` idêntico ao de `579a4a5` exceto as 4 linhas de `version` (0.12.0→0.12.1), conferido com `diff --strip-trailing-cr`. O worktree do PR não foi tocado.

| Check | Comando · versão | Saída (exit · contagem) | SHA |
| :--- | :--- | :--- | :--- |
| Testes (arquivo do range) | `VITEST_MAX_WORKERS=4 npx vitest run apps/api/tests/backup-sqlite.test.ts` · vitest 4.1.12, node v26.14.0 | `exit 0 · 60 passed (60)` | `0d50398` |
| Testes (suíte completa) | `VITEST_MAX_WORKERS=4 npm test` · vitest 4.1.12 | `exit 0 · 96 arquivos / 777 passed` (45,6 s) | `0d50398` |
| Lint | `npm run lint` · eslint 9.39.5 | `exit 0 · 0 erros / 40 warnings` — baseline medido em `579a4a5`: 40 warnings | `0d50398` |
| Markdown | `npm run lint:md` · markdownlint-cli2 0.24.2 | `exit 0 · 0 issues em 71 arquivos` | `0d50398` |
| Typecheck | `npm run typecheck` · tsc 5.9.3 | `exit 0` (api + web) | `0d50398` |
| Build + bundle | `npm run build && npm run check:bundle` | `exit 0 · 451,40 kB bruto / 130,87 kB gzip · 4,60 kB de folga` | `0d50398` |
| Autodoc | `npm run check:exports-doc` | `exit 0 · 599 exports documentados em 88 arquivos` | `0d50398` |
| Sintaxe | `node --check scripts/backup-sqlite.mjs scripts/restore-sqlite.mjs` | `exit 0` | `0d50398` |
| Semgrep | `semgrep scan --config p/default --config p/secrets --config p/owasp-top-ten --config p/typescript --metrics=off` · 1.189.0 (docker `semgrep/semgrep:latest`) | `exit 0 · Ran 277 rules on 253 files: 5 findings` = 0 ERROR, 1 WARNING (`deploy-cms.yml:49`, pré-existente), 1 MEDIUM (`.npmrc`, pré-existente, PR #160), 3 INFO (`alert.ts:104`) — **baseline idêntico ao review `backup-gcm-e-imagem-base`**; nenhum achado nos 2 scripts do range | `0d50398` |
| Trivy fs | `trivy fs --scanners vuln,secret,misconfig --severity CRITICAL,HIGH --exit-code 1` · 0.77.0, DB de 20/12/2026 | `exit 0 · package-lock 0 vuln · Dockerfile 0 misconfig · 0 secret` | `0d50398` |
| Gitleaks (range, não árvore) | `gitleaks detect --log-opts=579a4a5..0d50398` · 8.30.1 | `exit 0 · 1 commit scanned · no leaks found` | `579a4a5..0d50398` |
| Sonda em node 24 (runtime da produção) | `docker run --rm node:24-alpine node probe-degraded.mjs <head>` | 13/13 cenários idênticos ao host (v24.24.0); `PUT` streaming com `Content-Length` funciona; `node:sqlite` disponível sem flag | `0d50398` |
| CI do PR | `gh pr checks 162` · head OID `0d50398384da2a19633e93fbf31df5201c2c86de` | `6/6 pass` — Autodoc 30 s, E2E 51 s, Gitleaks 9 s, Semgrep 21 s, Trivy 15 s, Supply-chain/Lint/Typecheck/Unit/Build 2m20 s (iniciados 18:10Z, no head) | `0d50398` |

Semgrep/Trivy/Gitleaks **reexecutados por mim**, não aceitos por atestação. Semgrep em 1.189.0 (o CI usa 1.190.0): as 5 findings são as mesmas do baseline registrado no review anterior, e nenhuma toca `scripts/backup-sqlite.mjs` ou `scripts/restore-sqlite.mjs`.

**Rodada 2 — reexecutados por mim no head `9234726`.** Worktree de review próprio no `9234726`, `node_modules` symlinkado do clone principal `estudemarxismo-cms` (`package-lock.json` idêntico ao de `0d50398` no conjunto de pacotes — só as linhas de `version` do workspace diferem, conferido por parse dos dois JSON). Windows 11 · Node v26.14.0 · vitest 4.1.12 · eslint 9.39.5 · tsc 5.9.3.

| Check | Comando · versão | Saída (exit · contagem) | SHA |
| :--- | :--- | :--- | :--- |
| Testes (arquivo do range) | `VITEST_MAX_WORKERS=4 npx vitest run apps/api/tests/backup-sqlite.test.ts` · vitest 4.1.12, node v26.14.0 | `exit 0 · 70 passed (70)` | `9234726` |
| Testes (suíte completa) | `VITEST_MAX_WORKERS=4 npm test` · vitest 4.1.12 | `exit 0 · 96 arquivos / 787 passed` (50,2 s) | `9234726` |
| Lint | `npm run lint` · eslint 9.39.5 | `exit 0 · 0 erros / 40 warnings` (baseline 40) | `9234726` |
| Markdown | `npm run lint:md` · markdownlint-cli2 0.24.2 | `exit 0 · 0 issues em 71 arquivos` | `9234726` |
| Typecheck | `npm run typecheck` · tsc 5.9.3 | `exit 0` (api + web) | `9234726` |
| Build + bundle | `npm run build && npm run check:bundle` | `exit 0 · 451,40 kB bruto / 130,87 kB gzip · 4,60 kB de folga` | `9234726` |
| Autodoc | `npm run check:exports-doc` | `exit 0 · 599 exports documentados em 88 arquivos` (novo export `MAX_NETWORK_TIMEOUT_MS` com JSDoc) | `9234726` |
| Sintaxe | `node --check scripts/backup-sqlite.mjs scripts/restore-sqlite.mjs` | `exit 0` | `9234726` |
| Semgrep | `semgrep scan --config p/default --config p/secrets --config p/owasp-top-ten --config p/typescript --metrics=off` · 1.189.0 (docker `semgrep/semgrep:latest`) | `exit 0 · Ran 280 rules on 270 files: 5 findings` = 1 WARNING (`deploy-cms.yml:49`), 1 MEDIUM (`.npmrc:1`), 3 INFO (`alert.ts:104`) — **mesmo baseline da rodada 1**; nenhum achado nos 6 arquivos do delta (os 7 `PartialParsing` do relatório JSON são warnings de parse em `ci.yml`/`deploy-cms.yml`/`Dockerfile`, pré-existentes e fora do delta) | `9234726` |
| Trivy fs | `trivy fs --scanners vuln,secret,misconfig --severity CRITICAL,HIGH --exit-code 1` · 0.77.0 (docker `aquasec/trivy:latest`) | `exit 0 · package-lock 0 vuln · Dockerfile 0 misconfig · 0 secret` | `9234726` |
| Gitleaks (range, não árvore) | `gitleaks detect --redact --log-opts=0d50398..9234726` · 8.30.1 | `exit 0 · 1 commit scanned · no leaks found` (14,02 KB) | `0d50398..9234726` |
| Sonda própria (módulo de produção, `fetch` real em servidor HTTP local, banco sintético) | `node probe-backup-pend.mjs <head> <pré-fix>` | 17 resoluções de config + 7 ciclos × 2 versões: M1/S1 **RED no pré-fix `0d50398`, GREEN no head `9234726`**; controles (R2 parcial, R2 sem chave, happy path, no-op) idênticos | `0d50398` × `9234726` |
| Spawn `restore-sqlite --key` | `LOG_LEVEL=warn node scripts/restore-sqlite.mjs --in artefato-inexistente.db --verify-only --key <chave-descartável>` | `exit 1` (`SOURCE_MISSING`); stdout `{"level":"warn","msg":"restore.key_on_argv",…}`; chave com **0** ocorrências em stdout e stderr | `9234726` |
| CI do PR | `gh pr checks 162` · head OID `9234726c1379379446df8f18cc070d0a84eb6e70` | `6/6 pass` — Autodoc 33 s, E2E 38 s, Gitleaks 8 s, Semgrep 24 s, Trivy 18 s, Supply-chain/Lint/Typecheck/Unit/Build 1m58 s; runs `50665409372` e `50665409374` com `headSha = 9234726…` | `9234726` |

Semgrep/Trivy/Gitleaks **reexecutados por mim** também na rodada 2, não aceitos por atestação. O CI do PR foi conferido pelo `headSha` das duas runs (não só pelo status exibido).

## Relatório de análise (lente *artifact*, com execução)

Li o diff e os dois scripts de produção antes do handoff e só depois comparei com o que o autor afirmava. Depois provei o comportamento com **sonda própria** (script em `scratch/t_62271c74/probes/probe-degraded.mjs`): `runBackup` e `resolveConfig` do **módulo de produção** (import direto do arquivo do head e do pré-fix extraído com `git archive 579a4a5`), `fetch` real contra um servidor HTTP local que faz de R2 + Healthchecks (PUT/HEAD assinados chegam como HTTP de verdade; banco sintético com uma tabela `t(a)`, **sem PII**).

### Sonda: head `0d50398` × pré-fix `579a4a5` (mesma sonda, mesmo servidor)

| Cenário | `0d50398` (head) | `579a4a5` (pré-fix) |
| :--- | :--- | :--- |
| R2 completo + chave, PUT + HEAD ok | `ok:true, uploaded:true`, sem `degraded`; ping `/ping/abc` | igual |
| PUT rejeitado (`ECONNRESET`) | `ok:true, uploaded:false, degraded:true`; ping `/ping/abc/fail`; log `backup.upload_failed` | `ok:true, uploaded:false`, **sem** `degraded`; ping `/ping/abc` (verde) |
| PUT responde 500 | igual ao anterior | ping `/ping/abc` (verde) |
| `BACKUP_R2_*` parcial (endpoint+bucket) | `degraded:true`; ping `/fail`; log `backup.upload_config_partial` | ping `/ping/abc` (verde) |
| Só `BACKUP_R2_PREFIX=backups` | `degraded:true`; ping `/fail`; log `backup.upload_disabled` (M1) | ping `/ping/abc` |
| R2 completo sem chave | `degraded:true`; ping `/fail`; `upload_skipped_no_key` | ping `/ping/abc` (verde) |
| PUT 2xx, HEAD com `content-length` divergente | `uploaded:false, degraded:true`; `upload_verify_failed size_mismatch` | `uploaded:true` (sem verificação) |
| PUT 2xx, HEAD 404 | `uploaded:false, degraded:true`; `head_failed` | `uploaded:true` |
| HEAD pendurado (timeout 80 ms) | termina em **103 ms**; `upload_verify_failed head_failed`; `degraded:true` | (não existia verificação nem timeout) |
| PUT pendurado (timeout 80 ms) | termina em **94 ms**; `upload_timeout`; `degraded:true` | (travaria: sem `AbortSignal`) |
| Sem nenhuma `BACKUP_R2_*` (no-op) | `ok:true`, sem `degraded`; ping `/ping/abc` | igual |
| Origem ausente (`SOURCE_MISSING`) | `ok:false`; ping `/ping/abc/fail` | igual |
| Healthchecks URL com `///` no fim | ping `/ping/abc` (normaliza) | igual |
| `BACKUP_NETWORK_TIMEOUT_MS=2147483648` | `degraded:true`; `upload_timeout` + `healthcheck_timeout`; **ping não chega** (`pingPaths: []`) — S1 | — |
| `BACKUP_NETWORK_TIMEOUT_MS=5000000000` | `runBackup` **rejeita** `RangeError` (`delay … <= 4294967295`) — S1 | — |
| PUT responde 403 imediato, arquivo 4,2 MB, node 24.24.0 | sem crash nem `unhandledRejection`; `degraded:true`; `bodyStream.destroy()` limpo | — |

A sonda fechou os 5 critérios de aceite do card: (1) PUT rejeitado ⇒ `degraded:true` + `/fail` com `backup.upload_failed` preservado; (2) R2 parcial ⇒ `degraded:true` + `/fail`; (3) R2 completo + chave + upload ok ⇒ sem `degraded` + ping de sucesso; (4) sem `BACKUP_R2_*` e sem chave ⇒ `ok:true` sem `degraded` (com a ressalva M1 do PREFIX); (5) runbook §3.2/§3.3 registra a falha de upload como degradado (com a ressalva S2 sobre o grace). E o extra pedido na nota de escopo (`upload_verify_failed` com `content-length` divergente ⇒ `uploaded:false`) tem teste (`apps/api/tests/backup-sqlite.test.ts:614-641`) e sonda.

### Concorrência, robustez e outros pontos lidos

- **`fetchQuiet`** devolve `{ res, timedOut }`, nunca lança para falha de rede/abort — exceto o `RangeError` do `AbortSignal.timeout` fora do `try` (S1). `init.signal ?? AbortSignal.timeout(timeoutMs)` respeita signal externo.
- **`uploadOffsite`**: `bodyStream.destroy()` no `finally` fecha o fd mesmo com `fetch` que não consome o corpo; provado com servidor que responde 403 imediato e arquivo de 4,2 MB (node 24 e 26): zero `uncaughtException`/`unhandledRejection`, `upload_failed` + `degraded:true`.
- **`verifyRemoteObject`**: `res.headers.get('content-length')` ausente/NaN ⇒ `content_length_missing` ⇒ `uploaded:false` (fail-closed); `ETag` só comparado quando é MD5 hex de 32 chars (multipart ignora); `HEAD` usa o mesmo `timeoutMs` do `PUT` (`:995`).
- **`isDegradedCycle`** só olha `result.ok` verdadeiro; `ok:false` mantém `degraded` ausente e pinga `/fail` pelo próprio `ok:false` — o caminho local não regride.
- **`resolveBackupDeps`**: `encrypted = encryptionKey !== null && !== undefined` (endurecido vs. o `!== null` do pré-fix, que tratava `undefined` como cifrado); `r2Partial` cai em `isR2Partial(r2)` quando `config.r2Partial` não vem do `resolveConfig`.
- **`restore-sqlite.mjs`**: `inspectBuffer` roda `PRAGMA integrity_check` e só então `verifyCmsDatabase` (identidade do schema) no mesmo temp descartado; a recusa (`WRONG_DATABASE`) acontece **antes** de qualquer escrita, inclusive em `--verify-only`; `writeFileAtomic`/`persistRestore` (B3) intactos; `--key` só gera `warn` com hint, **nunca** ecoa a chave; HELP renderiza o escape de crase corretamente (`node scripts/restore-sqlite.mjs --help`).
- **Segredos em log**: `upload_config_partial` loga só **nomes** de variáveis; `upload_verify_failed` loga bucket, key, reason e tamanhos; `upload_failed` loga status ou `err.name` (não `err.message`); nenhum log novo contém valor de env, URL assinada ou conteúdo do banco.
- **Docs**: CHANGELOG (`[Unreleased] → Fixed`) descreve o que a sonda mediu; `.env.example` em paridade com o código (toda env lida presente: `DATABASE_PATH`, `BACKUP_DIR`, retenção, `BACKUP_ENCRYPTION_KEY`, `BACKUP_HEALTHCHECKS_URL`, `BACKUP_R2_*`, `BACKUP_INTERVAL_SECONDS`, `BACKUP_NETWORK_TIMEOUT_MS`, `LOG_LEVEL`); `package.json`/`apps/*/package.json`/`package-lock.json` só mudam `version` (0.12.0→0.12.1), coerente com `fix` e com `apps/api/tests/version.test.ts` atualizado — **nota:** a seção `[0.12.1]` do CHANGELOG ainda não existe (entrada em `[Unreleased]`); o commit de release do `@documentador` deve fechá-la, como em `#149`/`#151`. Não é achado.

## Rodadas

### Rodada 1 — `579a4a5..0d50398` — APROVADO

| # | Severidade | Local (`Arquivo:linha` no head) | Achado | Evidência |
| :--- | :--- | :--- | :--- | :--- |
| M1 | `[MÉDIO]` | `scripts/backup-sqlite.mjs:633-644`, `:660-670`, `:754-757`, `:940-949` · `.env.example:137-143` | `BACKUP_R2_PREFIX` sozinho conta como "R2 parcial": o `.env.example` traz `BACKUP_R2_PREFIX=backups` não comentado e o comentário novo logo acima diz que "alguma `BACKUP_R2_*` sem as quatro ⇒ DEGRADADO". Copiar o exemplo (como o cabeçalho manda no local; o compose usa `env_file: .env`) sem R2 e com `BACKUP_HEALTHCHECKS_URL` ⇒ todo ciclo `degraded:true` + ping `/fail`; em produção, desligar o R2 apagando as quatro e deixando o `PREFIX` (que tem default) ⇒ idem, contra o runbook §3.2. O log dessa hora diz `backup.upload_disabled` "ausente (no-op)", contradizendo `degraded:true`. Precondição: `PREFIX` definido (config não-default). Sem PII. | Sonda `r2_so_prefix`: env só com `BACKUP_R2_PREFIX=backups` ⇒ `{"ok":true,"uploaded":false,"degraded":true}`, ping `/ping/abc/fail`, logs `warn:backup.upload_disabled`; `resolveConfig({BACKUP_R2_PREFIX:'backups'}).r2Partial === true`; teste `:946` fixa esse contrato |
| S1 | `[SUGESTÃO]` | `scripts/backup-sqlite.mjs:627-630`, `:699`, `:714`, `:738-747`, `:778-787` | `BACKUP_NETWORK_TIMEOUT_MS` sem teto nem validação estrita: (a) `(2^31−1, 2^32−1]` estoura o timer do Node para **1 ms** (upload e ping estouram sempre; o ping **não chega** ao Healthchecks); (b) `> 2^32−1` faz `AbortSignal.timeout` lançar `RangeError` **fora do `try`** de `fetchQuiet` (contrato "nunca lança"), que propaga em `pingHealthchecks` e faz `runBackup` **rejeitar** (no `--loop`, o processo morre); (c) `3e4` vira **3 ms** via `parseInt`. Precondição: env não-default. | Sonda: `2147483648` ⇒ `degraded:true`, `pingPaths: []`, `upload_timeout` + `healthcheck_timeout`; `5000000000` ⇒ `REJECTED: RangeError … <= 4294967295` (inclusive sem R2); `resolveConfig({BACKUP_NETWORK_TIMEOUT_MS:'3e4'}).networkTimeoutMs === 3` |
| S2 | `[SUGESTÃO]` | `docs/runbooks/backup-restore.md:253-256`, `:300-301` | O runbook afirma que "o *grace* do Healthchecks absorve uma falha transitória — o check só abre alerta se o próximo ciclo também falhar". É **falso**: `/fail` marca o check como **Down** e o Healthchecks notifica a mudança de estado na hora; o *grace* é o tempo de espera para check **atrasado**. A frase veio da premissa do card (erro meu) — o implementador a reproduziu. | Docs oficiais: "the check goes down when … a failure endpoint is explicitly called" (discussion healthchecks#1157, mantenedor) e "you receive a notification right away" (issue #1232); `healthchecks.io/docs/configuring_checks` define grace como espera para check *late* |
| S3 | `[SUGESTÃO]` | `docs/specs/backup-restore-r2.md:123`, `:213`, `:65`, `:55`, `:80` | A retro-spec (`risco_efetivo: alto`) fica defasada: §4 B7 e §8 dizem que em R2 5xx "o dead-man **não** é acionado" (agora é `/fail`); §2.2 não lista `degraded`; §2.1/§2.3 não listam `BACKUP_NETWORK_TIMEOUT_MS` nem os logs novos (`upload_config_partial`, `upload_verify_failed`, `upload_timeout`, `healthcheck_timeout`, `restore.key_on_argv`, `restore.wrong_database`). A spec está na base (`c2fed0f`, PR #140) e não foi tocada pelo range. | `git cat-file -e 579a4a5:docs/specs/backup-restore-r2.md` ⇒ existe; `:123` "o dead-man **não** é acionado"; `:213` "R2 5xx / healthcheck fora ⇒ ciclo `ok:true` com `warn`" |
| S4 | `[SUGESTÃO]` | `scripts/restore-sqlite.mjs:333-339` · `apps/api/tests/backup-sqlite.test.ts:334` | `restore.key_on_argv` (B9) é o único comportamento novo sem teste (vive no `main()` da CLI). E as fixtures usam `a@x.com`/`b@x.com`/`c@x.com` — pré-existente, não introduzido aqui — fora do TLD reservado `.test` que a regra LGPD do repo pede. | `grep -rn key_on_argv` ⇒ só `restore-sqlite.mjs:336` e runbook `:394`; diff do teste não adiciona e-mail (linha `:334` é contexto) |

### Rodada 2 — `0d50398..9234726` — APROVADO

Lente *artifact* (diff lido antes do handoff) com execução própria no head. O delta não abre superfície nova: não toca rotas, auth, esquema, dependências, lockfile nem Dockerfile — só o script de backup, o teste do range, `.env.example`, o runbook, a retro-spec e o CHANGELOG.

| # | Severidade | Antes (`0d50398`) | Depois (`9234726`) — verificação do @sec | Situação |
| :--- | :--- | :--- | :--- | :--- |
| M1 | `[MÉDIO]` | env só com `BACKUP_R2_PREFIX=backups` + `BACKUP_HEALTHCHECKS_URL` ⇒ `r2Partial:true`; ciclo `{"ok":true,"uploaded":false,"degraded":true}`; ping `/ping/abc/fail`; log `warn backup.upload_disabled` (contradiz o estado) | `R2_ENV_KEYS` só com as **quatro** credenciais (`scripts/backup-sqlite.mjs:657-662`); `r2Partial` (`:692`) e o log do `uploadOffsite` (`:974`, `r2Partial ?? isR2Partial(r2)`) usam a mesma fonte (`:1086`, `:1199`). Sonda (A): `r2Partial:false`; `{"ok":true,"uploaded":false}`, **sem** `degraded`; ping `/ping/abc`; logs `snapshot_ok, warn upload_disabled, info healthcheck_ping`. Controles head: endpoint-sozinho ⇒ `degraded:true` + `/fail` + `upload_config_partial`; R2 sem chave ⇒ `degraded:true` + `/fail`; R2 completo + chave ⇒ `uploaded:true` (PUT+HEAD) sem `degraded` + ping `/ping/abc`; nenhum R2 ⇒ sem `degraded` | **Fechado** |
| S1 | `[SUGESTÃO]` | `resolveConfig`: `'3e4'` ⇒ **3 ms**; `'2147483648'` ⇒ 2147483648 (`TimeoutOverflowWarning`, timer de 1 ms); `'5000000000'` ⇒ 5e9 ⇒ `AbortSignal.timeout` lança `RangeError` fora do `try` do `fetchQuiet` e `runBackup` **rejeita** (inclusive sem R2) | `toStrictInt` decimal estrito com teto `MAX_NETWORK_TIMEOUT_MS = 600_000` (`:101`, `:647-652`, `:726-728`) e signal criado **dentro** do `try` (`:768-772`). Sonda: `3e4`/`2147483648`/`5000000000`/`600001` ⇒ **30000**; `600000` ⇒ 600000; `45000` (com espaços nas pontas) ⇒ 45000; `0`/`-5` ⇒ 30000; `+45000` ⇒ 30000 (sinal rejeitado, como documentado). `runBackup` com `networkTimeoutMs = 5e9` (override em runtime, fora do `resolveConfig`): pré-fix `REJECTED: RangeError: The value of "delay" is out of range…`; head **resolve** `ok:true` | **Fechado** |
| S2 | `[SUGESTÃO]` | runbook §3.2/§3.3 afirmavam que o *grace* absorve um `/fail` transitório | `docs/runbooks/backup-restore.md:253-258` e `:303-305`: `/fail` deixa o check **Down** e notifica na hora; o *grace* só vale para check **atrasado**; o próximo ciclo com sucesso devolve Up; absorver N falhas exigiria lógica no script (fora do escopo). `grep -n grace` no runbook ⇒ só as duas linhas corrigidas | **Fechado** |
| S3 | `[SUGESTÃO]` | retro-spec defasada (§4 B7/§8 "dead-man não é acionado"; §2.2 sem `degraded`; sem `BACKUP_NETWORK_TIMEOUT_MS` nem logs novos) | `docs/specs/backup-restore-r2.md` sincronizada: §2.1 (`:57`), §2.2 (`:66`, `degraded?`), §2.3 (`:81-87`, `upload_config_partial`, `upload_timeout`/`upload_verify_failed`, `healthcheck_timeout`, `restore.key_on_argv`/`wrong_database`), §4 B7 (`:128`, `degraded:true` + `/fail`), §7 (`:206`), §8 (`:218-219`), §10 (`:244`, "Alterada por #162") | **Fechado** |
| S4 | `[SUGESTÃO]` | `restore.key_on_argv` sem teste; fixtures `a@x.com`/`b@x.com`/`c@x.com` | Novo teste de spawn `backup-sqlite.test.ts:1120-1145` (`--in artefato-inexistente.db --verify-only --key <fill>`, `LOG_LEVEL=warn`, asserta `restore.key_on_argv` no stdout e a chave ausente). Repeti o spawn à mão: `exit 1` (`SOURCE_MISSING`), `warn restore.key_on_argv` no stdout, `restore.source_missing` no stderr, **0** ocorrências da chave. Fixtures `:337` ⇒ `a@example.test`/`b@example.test`/`c@example.test`; `grep -rn '@x\.com'` em `apps/api/tests`, `apps/web`, `e2e` ⇒ 0 | **Fechado** |

**Observações da rodada 2 (não-achados, sem impacto de contrato):**

1. `docs/specs/backup-restore-r2.md:104` (R9) ainda diz "`/fail` quando `ok:false`" e `:201` ("best-effort: `warn upload_failed`, ciclo segue `ok`") omite o `degraded` — o restante da spec (B7, §8) já diz o certo. As referências `path:line` antigas da retro-spec (ex.: `:570-574` para `backup.upload_disabled`, que no head está em `:980`) já estavam defasadas antes deste delta. Sugestão para a etapa do `@documentador`: atualizar as duas frases e refrescar as linhas.
2. A validação do timeout vive no `resolveConfig` (`:726-728`), o único caminho de produção até `runBackup` (`main()`); `runBackup` continua confiando no `config.networkTimeoutMs` que recebe — um config montado à mão com `2^31` ainda dispara o timer de 1 ms (sonda G: `healthcheck_timeout`). Nenhum chamador do repo faz isso; não é achado.

## Fechados

| Achado | Commit | Teste |
| :--- | :--- | :--- |
| M1 `[MÉDIO]` — `BACKUP_R2_PREFIX` sozinho contava como "R2 parcial" (`0d50398`) | `9234726` | `scripts/backup-sqlite.mjs:657-662` (`R2_ENV_KEYS` só com as quatro), `:692` (`r2Partial`), `:974` (log do `uploadOffsite` via `r2Partial`), `:1086`/`:1199`; testes `apps/api/tests/backup-sqlite.test.ts:851-872` e `:1001-1006`; sonda @sec: `0d50398` ⇒ `degraded:true` + `/fail`; `9234726` ⇒ `ok:true` sem `degraded` + `/ping/abc` |
| S1 `[SUGESTÃO]` — `BACKUP_NETWORK_TIMEOUT_MS` sem teto/validação (`3e4`→3 ms; `>2^31−1`→1 ms; `>2^32−1`→`RangeError` fora do `try`) | `9234726` | `toStrictInt` (`:647-652`), `MAX_NETWORK_TIMEOUT_MS` (`:101`), `resolveConfig` (`:726-728`), signal dentro do `try` em `fetchQuiet` (`:768-772`); testes `:976-983`, `:985-988`, `:923-933`; sonda @sec: pré-fix rejeita `RangeError`, head resolve |
| S2 `[SUGESTÃO]` — runbook afirmava que o *grace* absorve falha transitória | `9234726` | `docs/runbooks/backup-restore.md:253-258` (§3.2) e `:303-305` (§3.3) |
| S3 `[SUGESTÃO]` — retro-spec `backup-restore-r2` defasada | `9234726` | `docs/specs/backup-restore-r2.md` §2.1 `:57`, §2.2 `:66`, §2.3 `:81-87`, §4 B7 `:128`, §7 `:206`, §8 `:218-219`, §10 `:244` |
| S4 `[SUGESTÃO]` — `restore.key_on_argv` sem teste; fixtures fora do TLD `.test` | `9234726` | `apps/api/tests/backup-sqlite.test.ts:1120-1145` (spawn) e `:337` (`@example.test`); spawn próprio do @sec: `warn restore.key_on_argv`, chave ausente de stdout/stderr |

## LGPD — checklist de 7 itens

O range mexe no backup/restore do banco do CMS, que guarda dado pessoal (`users`, `audit_logs`), então o checklist é preenchido mesmo sem coleta nova.

| # | Item | Resultado | Evidência / motivo |
| :--- | :--- | :--- | :--- |
| 1 | Base legal e finalidade | `N/A` | Nenhum dado novo é coletado; o snapshot continua cópia integral do banco com a finalidade já existente (continuidade operacional, ADR-0015). O range só muda telemetria do ciclo e verificação pós-upload. |
| 2 | Minimização | `N/A` | Nenhum campo novo nem mudança no conteúdo do artefato (formato `EMBK1‖iv‖tag‖ct` inalterado). |
| 3 | PII em logs/URLs | `OK` | Logs novos só carregam **nomes** de variáveis (`upload_config_partial`), bucket/key/reason/tamanhos (`upload_verify_failed`), status ou `err.name` (`upload_failed`), e `ok`/`degraded` no ping. `--key` gera `warn` com hint sem ecoar a chave. Sonda e testes sem e-mail; nenhuma URL assinada logada. |
| 4 | Dado de menor | `N/A` | `N/A — sem dado de menor no ecossistema` (spec §5: `pii_menor: true` é sobre e-mails/nomes de colaboradores). |
| 5 | Retenção e descarte | `OK` | Retenção local (14 diários + 4 semanais) e `protect` do recém-criado não mudaram; temporários tocados por `encryptFile` (B5) e `removeStaleTemps` seguem cobertos. Offsite: lifecycle de 35 d documentado no runbook §3.4 com card `t_51eae19c` (aplicação no bucket pendente — já rastreado). |
| 6 | Direitos do titular | `N/A` | Nenhum fluxo de acesso/correção/eliminação alterado; o restore só grava artefato integral (sem rota entre titulares). |
| 7 | Fixtures e ambientes não-produção | `OK` | Sondas do revisor: banco sintético com uma tabela `t(a)` em `os.tmpdir()`, sem PII, contra servidor local; testes usam DB descartável em temp e e-mails placeholder (ver S4 para o TLD). Nenhum dado real de titular (muito menos de menor) em evidência. |

## STRIDE (escopo do range)

`risco_efetivo: alto` pela spec `backup-restore-r2` (`pii_menor: true` — o banco guarda e-mails e nomes de colaboradores). Aplico STRIDE ao que mudou.

| Categoria | Ameaça | Mitigação verificada | Evidência (`path:line`) / teste | Situação |
| :--- | :--- | :--- | :--- | :--- |
| **S** — Falsificação | Credencial R2 usada para plantar/substituir objeto no bucket | Sem mudança de credencial; upload só com as quatro vars **e** chave (nunca em claro, `:951-956`); `HEAD` de verificação assinado com as mesmas credenciais; restore continua validando GCM + `integrity_check` | Sonda `happy` (PUT + HEAD com o mesmo URL assinado), `b1_sem_chave`; `verifyRemoteObject` `:892-920` | OK |
| **T** — Adulteração | Objeto truncado/divergente no bucket ou backup adulterado em repouso | Verificação pós-PUT (B7): `Content-Length` obrigatório e `ETag` MD5; divergência ⇒ `uploaded:false` + `degraded:true`; GCM `authTagLength:16` preservado (`:279`, `:311`, `:334`) | Sonda `b7_head_mismatch`, `b7_head_404`; testes `:614-668`; Semgrep sem achado em `backup-sqlite.mjs` | OK |
| **R** — Repúdio | Não conseguir provar o que aconteceu no ciclo | Logs novos (`upload_config_partial`, `upload_verify_failed`, `upload_timeout`, `healthcheck_timeout`, `key_on_argv`, `wrong_database`) com timestamp; resultado do ciclo passa a carregar `degraded`; ping registra `ok`/`degraded` | Sonda (logMsgs por cenário); `pingHealthchecks` `:783-786` | OK |
| **I** — Vazamento de dados | Chave/PII em log, URL ou artefato | Nenhum valor de env em log; `upload_failed` sem `err.message`; artefato cifrado antes de sair; `--key` não ecoado; temporários em claro removidos (B5 intacto) | `uploadOffsite` `:1009-1012`, `restore-sqlite.mjs:333-339`; LGPD item 3 | OK |
| **D** — Negação de serviço | Backup morrer em silêncio ou travar o job | O range **reforça**: timeout obrigatório em PUT/HEAD/ping (B4) e dead-man passa a acusar offsite ausente (B1/R1/R2) em vez de ficar verde. Resíduo: teto do timeout (S1) — valores absurdos derrubam ou travam o ping. | Sondas `b4_put_hang` 94 ms, `b4_head_hang` 103 ms, `r1_*`, `r2_*`; S1 | OK com S1 |
| **E** — Elevação de privilégio | Restore sobrescrever o banco com artefato errado | `--force` continua obrigatório; **novo** `WRONG_DATABASE` recusa SQLite íntegro de outro sistema antes de gravar (B10); `--key` no argv sinalizado (B9) | Testes `:1022-1041`; sonda de restore da suíte (`60/60`) | OK |

## Pendências

Nenhuma aberta na rodada 2 — **M1 e S1–S4 foram fechadas em `9234726`** (card `t_e01db8e3`, concluído por este parecer; ver §Fechados).

| # | Severidade | Descrição | Card | Situação |
| :--- | :--- | :--- | :--- | :--- |
| M1 | `[MÉDIO]` | `BACKUP_R2_PREFIX` como intenção de R2 parcial (`.env.example` + `hasAnyR2Env` + log contraditório) | `t_e01db8e3` | Fechado em `9234726` |
| S1 | `[SUGESTÃO]` | Teto/validação estrita de `BACKUP_NETWORK_TIMEOUT_MS` (overflow p/ 1 ms, `RangeError` fora do try, `3e4`→3 ms) | `t_e01db8e3` | Fechado em `9234726` |
| S2 | `[SUGESTÃO]` | Runbook: grace do Healthchecks não absorve `/fail`; corrigir §3.2/§3.3 | `t_e01db8e3` | Fechado em `9234726` |
| S3 | `[SUGESTÃO]` | Retro-spec `backup-restore-r2` defasada (§4 B7, §8, §2.1/§2.2/§2.3) | `t_e01db8e3` | Fechado em `9234726` (observações de higiene na §Rodada 2) |
| S4 | `[SUGESTÃO]` | Teste do `restore.key_on_argv`; TLD `.test` nas fixtures de e-mail | `t_e01db8e3` | Fechado em `9234726` |

## Plano de correção priorizado (devolvido ao `@infra`, card `t_e01db8e3`)

1. **M1 — decidir e alinhar.** (a) tirar `BACKUP_R2_PREFIX` de `R2_ENV_KEYS` (o default `backups` não habilita nada) **ou** comentar `BACKUP_R2_PREFIX` no `.env.example` e ajustar o runbook §3.2; (b) usar `r2Partial` (não `isR2Partial(r2)`) no log do `uploadOffsite` para não sair `upload_disabled` com `degraded:true`; (c) atualizar o teste `:946` e a sonda do card.
2. **S1 — blindar o timeout.** validar `BACKUP_NETWORK_TIMEOUT_MS` como decimal estrito (`/^\d+$/`) e capar num teto (≤ `2^31−1`; sugestão de produto: 600000 ms) caindo no default; mover a criação do `signal` para dentro do `try` do `fetchQuiet`; testes para `2147483648`, `5000000000` e `3e4`.
3. **S2 — corrigir a frase do runbook** §3.2 (`:253-256`) e §3.3 (`:300-301`): `/fail` ⇒ Down + notificação; grace só para check atrasado.
4. **S3 — atualizar a retro-spec** (`@documentador`/`@arq`) antes do GATE 2: §4 B7, §8, §2.1, §2.2 (`degraded`), §2.3 (logs novos).
5. **S4 — cobertura:** teste de spawn do `restore-sqlite.mjs --key` capturando `restore.key_on_argv`; trocar os e-mails de fixture para `@example.test`.
6. **Re-rodar e colar no PR:** `VITEST_MAX_WORKERS=4 npx vitest run apps/api/tests/backup-sqlite.test.ts`, `npm run lint`, `npm run lint:md`, `npm run typecheck`, `npm run build && npm run check:bundle`, `npm run check:exports-doc`, Semgrep (4 configs), Gitleaks no range. Novo commit no PR #162 ⇒ nova rodada deste review.

## Bug report — M1 (reprodução)

- **Ambiente:** `scripts/backup-sqlite.mjs` @ `0d50398`, Node v26.14.0 (idem v24.24.0 em `node:24-alpine`), qualquer SO; nenhum dado real (banco sintético).
- **Passos:**
  1. Copiar `.env.example` para `.env` (como o cabeçalho do arquivo orienta no local) e apontar `DATABASE_PATH`/`BACKUP_DIR` para caminhos descartáveis.
  2. Definir só `BACKUP_HEALTHCHECKS_URL` (ex.: `http://127.0.0.1:8088/ping/abc`), **sem** as quatro de R2; manter `BACKUP_R2_PREFIX=backups` como está no exemplo.
  3. Rodar um ciclo (`node scripts/backup-sqlite.mjs`) com um servidor HTTP local ouvindo em `:8088` (registra o path do GET) ou chamar `resolveConfig(process.env)` e imprimir `r2Partial`.
- **Esperado (runbook §3.2, "no-op intencional"):** `ok:true`, sem `degraded`, ping em `/ping/abc`, log `backup.upload_disabled`.
- **Obtido:** `{"ok":true,"uploaded":false,"degraded":true}`, ping em `/ping/abc/fail`, log `backup.upload_disabled` (`reason: "BACKUP_R2_* ausente (no-op)"`) — estado e log se contradizem; `resolveConfig(...).r2Partial === true`.
- **Evidência:** saída da sonda `r2_so_prefix` (seção Relatório de análise) e teste `apps/api/tests/backup-sqlite.test.ts:946`.

## Casos de teste

**Executados nesta rodada** (evidência acima): sonda com 13 cenários no head e no pré-fix (RED/GREEN), nos runtimes 24 e 26; arquivo de backup 60/60; suíte 777/777; lint; lint:md; typecheck; build + bundle; exports-doc; `node --check`; Semgrep (4 configs); Trivy fs; Gitleaks de range; `--help` dos dois scripts; CI 6/6.

**Sugeridos como regressão futura** (não bloqueiam este range):

1. Teste de regressão do M1 (PREFIX só) depois de decidida a correção.
2. Testes dos limites do `BACKUP_NETWORK_TIMEOUT_MS` (S1).
3. Spawn do `restore-sqlite.mjs` cobrindo `restore.key_on_argv` (S4).
4. Smoke pós-deploy do PR #162: 1 ciclo real no Coolify com R2 + chave ⇒ `uploaded:true` (`verified:true`) e ping de sucesso; e um ciclo com `BACKUP_R2_BUCKET` errado numa env de teste (opcional) ⇒ `degraded:true` + `/fail`.

## Política de segredos e acessos

- **Segredos no range:** nenhum. `gitleaks detect --log-opts=579a4a5..0d50398` (8.30.1) ⇒ `1 commit, no leaks found`; a árvore do head foi escaneada pelo Trivy (`0 secret`) e o CI (Gitleaks) está verde no head.
- **Credenciais em evidência:** nenhuma. A sonda usa `AKIDEXAMPLE`/`fake-secret-not-real` (valores descartáveis) e chave de enchimento `Buffer.alloc(32, 7)`; nenhum token do ambiente foi usado (nem `NODE_AUTH_TOKEN`).
- **Chave de cifra:** segue só em env (`BACKUP_ENCRYPTION_KEY`); o range reforça (`--key` warning, B9) e não ecoa a chave em log/erro.
- **Acessos:** nenhuma mudança de RBAC, rota ou credencial; bucket R2 segue privado; lifecycle/versioning/Object Lock é doc + card `t_51eae19c`.

## Checklist de release / GATE 2

- [x] Range congelado em SHAs completos (`579a4a5..9234726`; rodada 1 `579a4a5..0d50398` + delta `0d50398..9234726`) e `verdict: APROVADO` com `bloqueante = 0`, `alto = 0` (e `medio = 0`, `sugestao = 0` na rodada 2).
- [x] Checks determinísticos colados (comando · versão · exit · contagem · SHA), todos `PASS`; Semgrep, Trivy e Gitleaks reexecutados pelo revisor nas duas rodadas.
- [x] Aceite do card verificado item a item (rodada 1: 1–5 + nota de escopo; rodada 2: M1 e S1–S4 fechados com sonda RED→GREEN e testes).
- [x] Port cumulativo conferido: B1/B4, B6–B10 e os itens da `main` (B2/B3/B5, `authTagLength`) presentes no head; suíte 787/787 (70/70 no arquivo do range).
- [x] LGPD (7 itens) preenchida item a item; STRIDE completo (spec `risco_efetivo: alto`); fixtures do range agora no TLD `.test`.
- [x] Nenhum segredo no range (`0d50398..9234726`); Gitleaks de range verde; `--key` não ecoado (teste + spawn próprio).
- [x] Nenhum arquivo de `src/`, `tests/` ou `scripts/` editado pelo revisor (review só em `docs/reviews/`).
- [x] `CHANGELOG` em `[Unreleased] → Fixed` com as duas entradas; bump `0.12.1` mantido (mesmo PR/release); seção `[0.12.1]` a fechar no commit de release do `@documentador`.
- [x] CI do PR #162 verde 6/6 no head `9234726` (runs `50665409372`/`50665409374`, `headSha` conferido).
- [ ] **Etapa seguinte (`@documentador`):** fechar a seção `[0.12.1]` do CHANGELOG e, se quiser, refrescar as refs `path:line` e a linha R9 da retro-spec (observação da rodada 2). O PR de review (`docs/reviews/`) segue docs-only.
- [ ] **GATE 2:** merge **squash** autorizado pelo PO — não autorizado por este parecer isoladamente.
- [ ] **Pós-merge:** smoke de 1 ciclo real (R2 + chave) e monitorar `backup.uploaded` com `verified:true`; `t_51eae19c` (B8 no bucket).
