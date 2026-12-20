---
feature: backup-gcm-e-imagem-base
issue: "N/A — card-only t_7a1b3ad3 (sem issue dedicada)"
range: aee23580a0c24e9fe9af2bb95c8460371c835b2d..5098913d542d22f4e4a400da2195be611ea28051
reviewed_at: 2026-12-20T08:52:00-03:00
verdict: APROVADO
rounds: 2
findings:
  bloqueante: 0
  alto: 0
  medio: 0
  sugestao: 1
checks:
  tests: PASS
  lint: PASS
  semgrep: PASS
  trivy: PASS
  gitleaks: PASS
fechados:
  - achado: "Semgrep ERROR javascript.node-crypto.security.gcm-no-tag-length (scripts/backup-sqlite.mjs:286)"
    commit: b383cc4
    teste: "apps/api/tests/backup-sqlite.test.ts — fixture do formato anterior, layout, tag curta e guard das três chamadas GCM"
  - achado: "Trivy HIGH da base node:24-alpine (busybox/busybox-binsh/ssl_client 1.38.0-r9, CVE-2026-124747)"
    commit: b383cc4
    teste: "trivy image na base vs base com apk upgrade, medido pelo @sec (25 → 22 HIGH)"
  - achado: "S1 [SUGESTÃO] — contagem de CVEs fechadas subdeclarada e com bases de contagem misturadas (Dockerfile:39, docs/arquitetura-cms.md:629, CHANGELOG.md:55)"
    commit: 5098913
    teste: "re-derivação dos JSONs do trivy da rodada 1 (base.json vs up2.json): 12 fechados = 3 HIGH + 6 MEDIUM + 3 LOW, 4 CVEs × 3 pacotes, 0 achados novos"
  - achado: "S2 [SUGESTÃO] — impacto pré-correção do GCM superestimado (CHANGELOG.md:53, docs/runbooks/backup-restore.md:221-224, JSDoc de encryptBuffer/decryptBuffer)"
    commit: 5098913
    teste: "probe da rodada 2 contra as duas versões do módulo: tag curta rejeitada igual em pré-fix e head; artefato byte a byte idêntico com IV fixo"
---

# Review — backup GCM (`authTagLength`) + base da imagem `node:24-alpine`

- **Spec:** não há — follow-up card-only da Onda 3 (`t_f0e171f1`, PR #143)
- **Card:** `t_7a1b3ad3` · **Issue:** N/A · **PR:** estudemarxismo/cms#146
- **Branch:** `fix/gcm-auth-tag-length-t_7a1b3ad3` · **Base:** `main`
- **Range congelado:** `aee23580a0c24e9fe9af2bb95c8460371c835b2d`..`5098913d542d22f4e4a400da2195be611ea28051` (a rodada 2 estendeu o veredito do head `656045e` para `5098913`)
- **Delta da rodada 2:** `656045e0a9d33875d3ed159a7aee76bf473fa576`..`5098913d542d22f4e4a400da2195be611ea28051` — 1 commit, 5 arquivos, +16/−9, apenas Markdown e comentários
- **Revisor:** @sec · **Rodadas:** 1 (lente *artifact*, `aee2358..656045e`) e 2 (lente *artifact*, delta `656045e..5098913`) · **Data:** 20/12/2026
- **Arquivos no range da rodada 1:** 6 (+124/−5) — `scripts/backup-sqlite.mjs`, `apps/api/tests/backup-sqlite.test.ts`, `Dockerfile`, `docs/arquitetura-cms.md`, `docs/runbooks/backup-restore.md`, `CHANGELOG.md`

## Veredito

**APROVADO** — 0 `[BLOQUEANTE]`, 0 `[ALTO]`, 0 `[MÉDIO]`, 3 `[SUGESTÃO]` (nenhuma bloqueia o GATE 2; viram pendência com card, conforme `AGENTS.md` §3).

O veredito vale **exclusivamente** para o range acima. Qualquer commit novo no PR (inclusive o do `@documentador`) exige nova rodada sobre o novo `head`; a exceção são os dois commits pós-head permitidos pelo protocolo (release/doc e review), cada um confinado ao próprio diretório.

A **rodada 2** (delta `656045e..5098913`) manteve o veredito e fechou S1 e S2; o que resta em aberto é S3, com card `t_ff7aa920`. O delta é documental e de comentário — provado, não afirmado: as instruções do `Dockerfile` ficam idênticas sem as linhas de comentário, e `scripts/backup-sqlite.mjs` minificado (`esbuild 0.28.2 --minify`) tem o **mesmo sha256** (`d78f2742…`) nos dois heads.

## O que o range entrega

1. **`[ALTO]` Semgrep `gcm-no-tag-length`** — as três chamadas GCM de `scripts/backup-sqlite.mjs` passam a declarar `authTagLength: TAG_LEN` (16), com o layout do snapshot inalterado.
2. **`[ALTO]` Trivy imagem** — `apk upgrade --no-cache` no estágio `runner` do `Dockerfile` (busybox/ssl_client r9 → r13) e a justificativa registrada do resíduo upstream (`tar` embutido no npm).

## Checks determinísticos

Todos reexecutados pelo revisor em `656045e`, não aceitos por atestação do autor.

| Check | Comando · versão | Saída (exit · contagem) | SHA |
| :--- | :--- | :--- | :--- |
| Testes (arquivo do achado) | `npx vitest run apps/api/tests/backup-sqlite.test.ts` · vitest 4.1.12, node v26.14.0 | `exit 0 · 36 passed (36)` | `656045e` |
| Testes (suíte completa) | `npm run test` · vitest 4.1.12 | `exit 0 · 83 arquivos / 656 casos` | `656045e` |
| Lint | `npm run lint` · eslint 9.39.5 | `exit 0 · 0 erros, 36 warnings complexity pré-existentes` | `656045e` |
| Markdown | `npm run lint:md` · markdownlint-cli2 0.24.2 | `exit 0 · 0 issues em 52 arquivos` (no head, antes deste parecer) | `656045e` |
| Typecheck | `npm run typecheck` · tsc 5.9.3 | `exit 0` | `656045e` |
| Autodoc | `npm run check:exports-doc` | `exit 0 · 563 exports em 84 arquivos` | `656045e` |
| Semgrep — prova RED | `semgrep scan` (p/default, p/secrets, p/owasp-top-ten, p/typescript) · 1.189.0 | `exit 0 · 1 ERROR` `javascript.node-crypto.security.gcm-no-tag-length` na **linha 286** do arquivo pré-fix | `aee2358` |
| Semgrep — GREEN no repo | idem, `scan .` na árvore do PR | `exit 0 · 0 ERROR · 1 WARNING · 1 MEDIUM · 3 INFO (5)` | `656045e` |
| Trivy — base | `trivy image --input base.tar` · 0.77.0, DB de 20/12/2026 | `exit 0 · 0 CRITICAL · 25 HIGH · 12 MEDIUM · 3 LOW (40)` | `node:24-alpine` @ `sha256:deb5d667…` |
| Trivy — base com a mudança | `trivy image --input upgraded.tar` (base + `apk upgrade` + `git`) | `exit 0 · 0 CRITICAL · 22 HIGH · 6 MEDIUM · 0 LOW (28)` | build local do `Dockerfile` |
| Gitleaks (range, não árvore) | `gitleaks detect --log-opts=aee2358..656045e` · 8.30.1 | `exit 0 · 2 commits, no leaks found` | `aee2358..656045e` |
| CI do PR | `gh pr checks 146` | `4/4 pass` (Supply-chain/Lint/Typecheck/Unit/Build 3m31s, E2E 45s, Autodoc 32s, Gitleaks 8s) | `656045e` |

Diferenças de ambiente, registradas para comparabilidade: o CI e o autor usaram Semgrep **1.190.0**; meu `semgrep/semgrep:latest` trouxe **1.189.0** — a regra existe e dispara/fecha igual nas duas versões (RED na 286 e GREEN no repo). O build Docker completo (com `apps/**` e `node_modules`) não foi reproduzido por mim: o estágio `deps` exige `NODE_AUTH_TOKEN` do GitHub Packages, e eu não uso credencial de terceiro em evidência. Medir a **camada de base** isola exatamente o efeito do `apk upgrade` e é o que decide o item 2; o resíduo de dependência da aplicação (`@hono/node-server`) já tem card próprio.

## Rodadas

### Rodada 1 — `aee2358..656045e` — APROVADO

Nenhum item `[BLOQUEANTE]`, `[ALTO]` ou `[MÉDIO]`. As três sugestões são de **exatidão documental e decisão de follow-up** — nenhuma altera o comportamento do código.

| # | Severidade | Local (`Arquivo:linha` no head) | Achado | Evidência |
| :--- | :--- | :--- | :--- | :--- |
| S1 | `[SUGESTÃO]` | `Dockerfile:39`, `docs/arquitetura-cms.md:629`, `CHANGELOG.md:55` | A contagem de CVEs fechadas pelo `apk upgrade` está subdeclarada e com base de contagem misturada: os três arquivos dizem "2 MEDIUM + 1 LOW", enquanto a própria medição da mesma frase registra `12 → 7` MEDIUM e `3 → 0` LOW. Meu scan mede **3 HIGH + 6 MEDIUM + 3 LOW** fechados. | São 3 CVEs distintos em 3 pacotes cada: `CVE-2026-124747` HIGH e `CVE-2026-38753` / `CVE-2026-38755` MEDIUM e `CVE-2025-60876` LOW, em `busybox`, `busybox-binsh` e `ssl_client` — 3 + 6 + 3 achados. "3 HIGH" conta achados (3 pacotes) e "2 MEDIUM + 1 LOW" conta CVEs distintas: as duas bases na mesma frase. O handoff do @dev usa a base correta (3 HIGH + 6 MEDIUM + 3 LOW). |
| S2 | `[SUGESTÃO]` | `CHANGELOG.md:53`, `docs/runbooks/backup-restore.md:221`, `scripts/backup-sqlite.mjs:257` | O impacto **pré-correção** está superestimado: o texto diz que o leitor "aceitava artefato com tag truncada". Não aceitava — nem antes nem depois. | `decryptBuffer` fatia **sempre** `TAG_LEN` bytes para a tag (`scripts/backup-sqlite.mjs:298`) e o guard de tamanho mínimo (`:289`) barra qualquer payload menor que `magic + iv + 16`. Reproduzi as duas versões do módulo com IV fixo: com tag truncada em 8 bytes, **pré-fix e pós-fix** falham igual em `Unsupported state or unable to authenticate data`. O ganho real é conformidade com a regra e robustez futura; a vulnerabilidade era **padrão latente**, não explorável neste formato. |
| S3 | `[SUGESTÃO]` | `docs/arquitetura-cms.md:635` | Dos 22 HIGH residuais do `tar`, **1 tem correção dentro do range declarado pelo npm** (`tar 7.5.24`, `npm` declara `^7.5.22`). A justificativa diz que depende do upstream, mas esse caso específico fecharia com `npm` 12.2.3 no build. | Meu scan: `tar@7.5.22` = 22 HIGH, com fix em `8.0.0` (20), `8.0.2` (1) e `7.5.24` (1, `CVE-2026-140242`). `npm@12.2.3` declara `tar: ^7.5.22` → resolve 7.5.24. Não bloqueia: subir npm de 11 para 12 é decisão de risco (muda o `npm ci` do publicador) e pertence ao card `t_ff7aa920`. |

### Rodada 2 — `656045e..5098913` — APROVADO

- **Range congelado:** `656045e0a9d33875d3ed159a7aee76bf473fa576`..`5098913d542d22f4e4a400da2195be611ea28051` — 1 commit (`docs(review): contagem de CVEs da imagem e impacto do GCM no registro (t_092eb621)`), 5 arquivos, +16/−9.
- **Lente:** *artifact* — li o diff antes do handoff e só depois comparei com o que o autor afirmava.
- **Natureza do delta:** só documentação e comentário, e isso foi **medido**: o `diff` das instruções do `Dockerfile` sem as linhas de comentário é vazio, e `scripts/backup-sqlite.mjs` minificado (`esbuild 0.28.2 --minify`) tem o **mesmo sha256** (`d78f2742f68727bc1279433e62fcd1b838f34eaf020d1f5e50567b9442ba38ab`) em `656045e` e `5098913`. Nenhum comportamento podia ter mudado.

| # | Sev. | Local no head | Antes (`656045e`) | Depois (`5098913`) | Prova |
| :--- | :--- | :--- | :--- | :--- | :--- |
| S1 | `[SUGESTÃO]` | `Dockerfile:39`, `docs/arquitetura-cms.md:629`, `CHANGELOG.md:55` | "3 HIGH + 2 MEDIUM + 1 LOW" (achados × CVEs na mesma frase) e `12 → 7` MEDIUM sem separar a camada da imagem | "3 HIGH + 6 MEDIUM + 3 LOW fechados — 4 CVEs em 3 pacotes"; base + `apk upgrade` + `git` em `25/12/3 → 22/6/0`; imagem buildada `22/7/0` (+1 de `@hono/node-server`) | §Re-derivação S1 |
| S2 | `[SUGESTÃO]` | `CHANGELOG.md:53`, `docs/runbooks/backup-restore.md:221-224`, JSDoc `scripts/backup-sqlite.mjs:255-258` e `:279-281` | "aceitava artefato com tag truncada" | "padrão latente, não falha explorável": o leitor fatia sempre `TAG_LEN` e o guard barra payload curto; o ganho é conformidade + robustez futura | §Probe S2 |
| S3 | `[SUGESTÃO]` | `docs/arquitetura-cms.md:634-638` | aberto | **inalterado** — fora do delta desta rodada | card `t_ff7aa920` |

Nenhum achado novo na rodada 2.

**Checks reexecutados no head `5098913`** (worktree próprio; `node_modules` junctionado de outro worktree instalado sobre o **mesmo `package-lock.json`** — o range não toca o lock, confirmado por `git diff --quiet aee2358:package-lock.json 5098913:package-lock.json`):

| Check | Comando · versão | Saída (exit · contagem) |
| :--- | :--- | :--- |
| Suíte completa | `VITEST_MAX_WORKERS=4 npx vitest run` · vitest 4.1.12, node v26.14.0 | `exit 0 · 83 arquivos / 656 casos` |
| Lint | `npm run lint` · eslint 9.39.5 | `exit 0 · 0 erros / 36 warnings complexity pré-existentes` |
| Markdown | `npm run lint:md` · markdownlint-cli2 0.24.2 | `exit 0 · 0 issues em 52 arquivos` |
| Typecheck | `npm run typecheck` · tsc 5.9.3 | `exit 0` |
| Autodoc | `npm run check:exports-doc` | `exit 0 · 563 exports em 84 arquivos` |
| Semgrep | `semgrep scan` (p/default, p/secrets, p/owasp-top-ten, p/typescript) · 1.189.0 | `exit 0 · 0 ERROR · 1 WARNING · 1 MEDIUM · 3 INFO (5)` — baseline da Onda 3 |
| Gitleaks | `gitleaks detect --log-opts=656045e..5098913` · 8.30.1 | `exit 0 · 1 commit, no leaks found` (range inteiro `aee2358..5098913`: `3 commits, no leaks found`) |
| CI do PR | `gh pr checks 146` | `4/4 pass` no head (Supply-chain/Lint/Typecheck/Unit/Build 2m11s, E2E 56s, Autodoc 28s, Gitleaks 8s) |

O Trivy **não** foi re-medido do zero, de propósito: o delta não altera nenhuma instrução da imagem (prova acima), então a medição da rodada 1 continua sendo o dado do head novo. O que fiz foi re-derivar os números **do JSON bruto** do scan, não da prosa do parecer anterior.

**Re-derivação S1** (`base.json` = `node:24-alpine`; `up2.json` = base + `apk upgrade --no-cache` + `git`; trivy 0.77.0, DB de 20/12/2026):

| Medição | CRITICAL | HIGH | MEDIUM | LOW |
| :--- | ---: | ---: | ---: | ---: |
| base | 0 | 25 | 12 | 3 |
| base + `apk upgrade` + `git` | 0 | 22 | 6 | 0 |
| fechados | 0 | 3 | 6 | 3 |

- Conjunto fechado (`base − up2`, chave `target + pacote@versão + CVE`): **12 achados** = 3 HIGH + 6 MEDIUM + 3 LOW; **4 CVEs** em **3 pacotes**, exatamente como a doc nova diz:
  - `CVE-2026-124747` HIGH, fix `1.38.0-r12` — `busybox`, `busybox-binsh`, `ssl_client` (3 achados);
  - `CVE-2026-38753` MEDIUM, fix `1.38.0-r10` — mesmos 3 pacotes (3 achados);
  - `CVE-2026-38755` MEDIUM, fix `1.38.0-r13` — mesmos 3 pacotes (3 achados);
  - `CVE-2025-60876` LOW, fix `1.38.0-r11` — mesmos 3 pacotes (3 achados).
- Achados novos introduzidos pela mudança: **0**.
- Resíduo do `up2`: 22 HIGH + 1 MEDIUM de `tar`, 3 MEDIUM de `glob`, 2 MEDIUM de `minimatch` (npm) = 6 MEDIUM. A imagem buildada soma `@hono/node-server` 1.19.20 (`CVE-2026-118663`, MEDIUM, faixa afetada 1.19.10→2.1.2, fix 2.1.3 — card `t_7cedacd1`) e fecha em **7 MEDIUM**, como `docs/arquitetura-cms.md:632` e `CHANGELOG.md:55` dizem.
- "4 CVEs" também corrige um erro do meu próprio parecer da rodada 1, que escreveu "3 CVEs distintos" ao enumerar quatro — a doc nova adotou o número aritmeticamente consistente.

**Probe S2** (módulo de produção pré-fix `aee2358` × head `5098913`; fixture sintética, chave de enchimento `Buffer.alloc(32, 7)`, nenhum dado real):

| Payload | pré-fix (`aee2358`) | head (`5098913`) |
| :--- | :--- | :--- |
| artefato legítimo | aceito (46 B de plaintext) | aceito (46 B de plaintext) |
| tag de 8 B (payload 8 B menor — o caso do teste `:288`) | rejeitado — `unable to authenticate data` | rejeitado — idem |
| tag de 8 B + 8 B de padding (tamanho total preservado) | rejeitado — idem | rejeitado — idem |
| tag de 16 B zerada | rejeitado — idem | rejeitado — idem |
| payload abaixo do mínimo (`magic + iv + 8 B`) | rejeitado — `artefato cifrado truncado` | rejeitado — idem |
| ciphertext com 1 byte invertido | rejeitado — idem | rejeitado — idem |

- **Nenhuma divergência entre as versões** em 6 formas de ataque: a opção explícita não fecha uma falha explorável neste formato — impede que uma evolução do formato (tag de tamanho variável) faça o leitor inferir o tamanho. É literalmente o que o texto novo afirma.
- **Formato inalterado:** com IV fixo as duas versões produzem artefato **byte a byte idêntico** (80 B, `454d424b310a…d730de`); leitura cruzada funciona nas duas direções (pré-fix decifra artefato do head e vice-versa).
- **Código no head:** guard `scripts/backup-sqlite.mjs:292`, slice da tag `:301`, `createDecipheriv` com a opção `:303`. O teste `apps/api/tests/backup-sqlite.test.ts:288` e o comentário `:295-296` descrevem a falha AEAD — consistente com a doc nova. O nome do teste ("rejeita auth tag curta … em vez de aceitar tag truncada") descreve a asserção, não o código pré-fix; não é achado.

## Como cada achado do card foi fechado

| Achado do card | Como foi fechado | Verificação independente do @sec |
| :--- | :--- | :--- |
| `[ALTO]` `gcm-no-tag-length` em `scripts/backup-sqlite.mjs:286` | `authTagLength: TAG_LEN` nas 3 chamadas GCM (`:269`, `:300`, `:323`), layout preservado, +4 casos de teste | Semgrep 1.189.0: **1 ERROR na linha 286** no arquivo pré-fix e **0 ERROR** no repo do PR. As 3 chamadas GCM de produção do repositório declaram a opção (`git grep`); nenhuma outra existe fora de teste. |
| `[ALTO]` Trivy HIGH da base `node:24-alpine` | `apk upgrade --no-cache` no estágio `runner` + justificativa do resíduo em `docs/arquitetura-cms.md` | `apk upgrade --simulate` na tag vigente: `busybox`/`busybox-binsh`/`ssl_client` r9 → **r13**. Trivy 0.77.0 na base: `25 HIGH / 12 MEDIUM / 3 LOW` (reproduz o baseline **exato** do card); na base com a mudança: `22 HIGH / 6 MEDIUM / 0 LOW`, **0 achados novos**. Smoke da imagem: `node v24.24.0`, `npm 11.21.3`, busybox build 2026-12-17, alpine 3.25.1, `git` funcional. |

DoD do card, item a item:

- **`scripts/backup-sqlite.mjs` sem o achado ERROR** — cumprido; medido com o comando do DoD (4 configs), 0 ERROR.
- **Teste de backup/restore verde; `lint`, `typecheck`, `test` verdes** — cumprido; 36/36 no arquivo, 656 casos na suíte, 0 erros de lint, typecheck 0.
- **Imagem-base sem HIGH (ou justificativa registrada)** — cumprido pela segunda via: 22 HIGH permanecem, todos `tar@7.5.22` do npm, com justificativa registrada em 3 lugares e **verificada como verdadeira** (npm 11.21.3 e 12.2.3 declaram `tar: ^7.5.22`; `tar` 8.x existe; remover o npm quebraria o publicador, que roda `npm ci`/`astro check` em `apps/api/src/git/site-repo.ts`).
- **PR com review do @sec no range** — este documento.

## Verificação independente do item 1 (cifra)

Não me baseei no fixture do autor: reproduzi as duas versões do módulo.

1. **Formato idêntico.** `git show aee2358:scripts/backup-sqlite.mjs` e o arquivo do PR, ambos com `randomBytes` trocado por IV fixo `000102…0b`, cifram o mesmo texto e produzem **byte a byte o mesmo artefato** (`454d424b310a…4d7402`). `authTagLength: 16` é o default do GCM, então a opção não muda o layout — muda só o tamanho que o Node aceita na leitura.
2. **Fixture autêntico.** O literal `FIXTURE_HEX` do teste é **exatamente** o que o código pré-fix produz com aquele IV e a chave `Buffer.alloc(32, 7)` — não é um fixture forjado na versão nova.
3. **Leitura cruzada.** Pré-fix decifra artefato pós-fix e vice-versa. Compatibilidade de leitura de snapshots já gravados: confirmada.
4. **Tag curta.** Rejeitada nas duas versões (ver S2) — o teste novo é **regressão**, não prova de ganho de segurança; o comentário do teste descreve isso corretamente e o texto da doc não (S2, corrigido em `5098913` e reconfirmado na rodada 2).
5. **Mutação.** Com `TAG_LEN` mutado para 12 em cópia de scratch: o artefato passa de 65 para 61 bytes (asserção de layout falha) e o fixture deixa de decifrar (asserção de compatibilidade falha) — os testes **não são vazios**, como o handoff afirma.

## Verificação independente do item 2 (imagem)

| Imagem medida por mim | CRITICAL | HIGH | MEDIUM | LOW |
| :--- | ---: | ---: | ---: | ---: |
| `node:24-alpine` (tag vigente, digest `sha256:deb5d667…`) | 0 | 25 | 12 | 3 |
| base + `apk upgrade --no-cache` + `git` (o `Dockerfile` do PR, sem `apps/**`) | 0 | 22 | 6 | 0 |

- **Fechados:** 3 HIGH + 6 MEDIUM + 3 LOW — todos da família `busybox`/`busybox-binsh`/`ssl_client` r9. **Nenhum achado novo** introduzido pela mudança.
- **Resíduo:** 22 HIGH + 1 MEDIUM de `tar@7.5.22` (npm), 3 MEDIUM de `glob@13.0.6`, 2 MEDIUM de `minimatch@10.2.5` — todos dentro do npm que a imagem do Node embute.
- **Diferença para o número do handoff (7 MEDIUM no lugar de 6):** meu probe mede só a camada de base; a imagem completa soma o `@hono/node-server` da aplicação (card `t_7cedacd1`). O **conjunto fechado** do busybox é o mesmo nas duas medições.
- **Alcançabilidade do resíduo `tar`:** explorar extração de tarball exige controlar o `package-lock.json` do repositório `site` e disparar o publicador; o `npm ci` roda como usuário `node`, sem privilégio. É pré-condição de acesso de escrita no repo, não superfície anônima — por isso o resíduo é **registrado**, não `[ALTO]` deste range, e está acompanhado em `t_ff7aa920`.

## Modelagem de ameaça (STRIDE, escopo do range)

Não há spec com `risco_efetivo`, então aplico STRIDE ao que mudou: a cifra do backup e a cadeia de build da imagem.

| Categoria | Análise do range |
| :--- | :--- |
| Spoofing | N/A — o range não toca autenticação nem sessão. |
| Tampering | **Positivo.** `authTagLength` fixa o tamanho da tag que o leitor aceita; um artefato adulterado segue rejeitado (verificado nas duas versões). O formato `magic ‖ iv ‖ tag ‖ ciphertext` mantém o `timingSafeEqual` no magic. |
| Repudiation | N/A — sem mudança de log de auditoria. |
| Information disclosure | **Neutro.** A cifra em repouso não muda; nenhuma chave, IV ou material sensível é logado no range. A tag de 16 bytes já existia. |
| Denial of service | N/A — `apk upgrade` roda no build, não no runtime; o guard de tamanho mínimo do leitor continua antes de qualquer operação cara. |
| Elevation of privilege | **Positivo (supply chain).** Fechar `busybox`/`ssl_client` remove 3 HIGH da base; a imagem continua rodando como `USER node`; o token do GitHub Packages segue como secret BuildKit e não entra na imagem. |

## LGPD — checklist de 7 itens

O range mexe no **backup** do banco do CMS, que contém dado pessoal (`users`, `audit_logs`), então o checklist é preenchido mesmo sem mudança de coleta.

| # | Item | Situação |
| :--- | :--- | :--- |
| 1 | Finalidade e base legal | **N/A ao range** — nenhum campo novo coletado; o backup já existe com finalidade de continuidade operacional. |
| 2 | Minimização | **N/A** — nenhuma alteração no conteúdo do snapshot; o formato cifrado tem os mesmos bytes de antes. |
| 3 | Menor de idade | **N/A explícito** — o CMS não trata dado de criança/adolescente neste fluxo, e o range não cria caminho novo de tratamento. |
| 4 | Retenção e descarte | **N/A** — a retenção (14 diários + 4 semanais) está fora do diff e não foi tocada. |
| 5 | Acesso restrito e auditável | **N/A** — sem mudança de RBAC nem de rota; o artefato cifrado continua exigindo `BACKUP_ENCRYPTION_KEY`. |
| 6 | Dado pessoal não vaza em log, erro, URL, nome de arquivo ou fixture | **Verificado.** Nenhum log novo no range; as mensagens de erro do leitor não incluem plaintext nem chave; o fixture do teste é **sintético** (`snapshot anterior à correção` com chave de enchimento), e o nome de arquivo segue o padrão `cms-backup-<STAMP>.db.enc` (timestamp, sem PII). |
| 7 | Terceiros e integrações | **N/A** — nenhum compartilhamento novo; o offsite R2 continua opcional e recusa backup em claro. |

Nenhum dado real de titular (muito menos de menor) foi usado na minha evidência: todas as provas usam fixture sintético e a chave de enchimento.

## Segredos e acessos

- **Segredos no range:** nenhum. `gitleaks` sobre o range (`aee2358..656045e`, 2 commits) retorna `no leaks found`; na rodada 2 o delta (`656045e..5098913`, 1 commit) e o range inteiro (`aee2358..5098913`, 3 commits) também voltam `no leaks found`; o scan da árvore é job verde do CI.
- **Credenciais em evidência:** não usei `NODE_AUTH_TOKEN` nem qualquer token do ambiente; a medição da imagem foi feita sobre a camada de base, que não exige registry privado.
- **Chave do backup:** segue fora do código (env `BACKUP_ENCRYPTION_KEY`), sem eco em log nem em mensagem de erro — o range não altera esse caminho.
- **Build:** token do GitHub Packages permanece como secret BuildKit em `/root/.npmrc`, não vira camada da imagem.

## Casos de teste

**Executados nesta rodada** (evidência acima): fixture do formato anterior decifrado pelo código novo; layout do artefato (magic, tamanho); rejeição de tag curta; guard de `authTagLength` nas 3 chamadas; ciclo real backup → integridade → restore em banco descartável; suíte completa; lint; typecheck; Markdown; Autodoc; Semgrep RED/GREEN; Trivy base vs mudança; Gitleaks de range.

**Sugeridos como regressão futura** (não bloqueiam este range):

1. Leitura de um snapshot **real** anonimizado de produção (cópia descartável) após o deploy — fecha a lacuna entre fixture sintético e artefato de campo.
2. Teste que exercita `encryptFile` (streaming) contra `decryptBuffer` com IV fixo, para cobrir o terceiro call site por comportamento e não só pelo guard textual.
3. No card `t_ff7aa920`: comparar `node:26-alpine` e `npm@12.2.3` antes de decidir o bump, registrando a contagem por severidade.

## Observações (não são achados)

- **`apk upgrade` é não determinístico por natureza:** o conteúdo da imagem passa a depender da data do build. É o preço de fechar CVE de base sem esperar o upstream; o card `t_ff7aa920` já prevê remover a linha quando a base for reconstruída. Se o Coolify cachear o estágio `runner`, promover a checagem de `busybox` no smoke de deploy.
- **O guard de `authTagLength` inspeciona o texto-fonte** (`apps/api/tests/backup-sqlite.test.ts:300`) em vez de comportamento. Aceitável como cinto de segurança para o terceiro call site, porque os outros três casos são comportamentais e a mutação de `TAG_LEN` derruba dois deles — mas não é a prova principal.
- **Cobertura do Semgrep:** o scan da rodada 2 no head `5098913` devolve os mesmos 5 achados (0 ERROR) e **7 `PartialParsing`** — `.github/workflows/ci.yml:104` e `:207`, `.github/workflows/deploy-cms.yml:114` e `Dockerfile:46`, alguns duplicados. O `Dockerfile:46` é a linha `RUN apk upgrade --no-cache`, idêntica nos dois heads; nenhum snippet é do arquivo de produção alterado. O baseline não piorou, então não é achado aqui — mas o gate que chega com #143 não deve ser lido como "100% do repositório analisado" enquanto esses avisos existirem.
- **Versão do Semgrep:** autor/CI em 1.190.0, meu pull em 1.189.0. Ambas concordam no RED e no GREEN; registrar a versão junto do resultado em rodadas futuras, como o `README` de reviews pede.

## Pendências

| # | Severidade | Descrição | Card | Dono |
| :--- | :--- | :--- | :--- | :--- |
| S3 | `[SUGESTÃO]` | 1 dos 22 HIGH do `tar@7.5.22` (`CVE-2026-140242`) tem correção dentro do range declarado pelo npm (`tar` 7.5.24); a doc ainda diz que depende do upstream | `t_ff7aa920` | `@infra` |
| — | `[SUGESTÃO]` | `@hono/node-server` 1.19.20 com MEDIUM `CVE-2026-118663` — é o +1 MEDIUM da imagem buildada (`22/7/0`) | `t_7cedacd1` | `@dev` |

## Checklist de release (GATE 2)

- [x] Range congelado em SHAs completos e veredito APROVADO com `bloqueante = 0` e `alto = 0`.
- [x] Checks determinísticos colados (comando · versão · exit · contagem · SHA), todos `PASS`.
- [x] `[ALTO]` do Semgrep reexecutado e fechado pelo revisor, não apenas declarado.
- [x] Imagem-base avaliada com medição própria; resíduo com justificativa registrada e card de acompanhamento (`t_ff7aa920`).
- [x] RGPD/LGPD preenchido item a item, com `N/A` explícito onde não se aplica.
- [x] Nenhum segredo no range; `gitleaks` de range verde.
- [x] Nenhum arquivo de `src/` ou `tests/` editado pelo revisor.
- [x] CHANGELOG em `[Unreleased] → Security`; versão **não** bumpada (política D5).
- [x] **S1 corrigido em `5098913`:** `Dockerfile:39`, `docs/arquitetura-cms.md:629` e `CHANGELOG.md:55` dizem 3 HIGH + 6 MEDIUM + 3 LOW (4 CVEs × 3 pacotes), com o delta separado por camada — conferido contra o JSON do `trivy` da rodada 1 (§Rodada 2).
- [x] **S2 corrigido em `5098913`:** `CHANGELOG.md:53`, `docs/runbooks/backup-restore.md:221-224` e JSDoc de `encryptBuffer`/`decryptBuffer` descrevem padrão latente, não falha explorável — confirmado pelo probe contra as duas versões do módulo (§Rodada 2).
- [ ] GATE 2: merge **squash** autorizado pelo PO, depois do #143 entrar na `main` (o `trivy-image.yml` depende dele).
- [ ] Pós-merge: `t_ff7aa920` (dispatch do `trivy-image.yml`, rebuild no Coolify, monitorar `tar`/npm e `node:26-alpine`) e `t_7cedacd1` (`@hono/node-server`).
