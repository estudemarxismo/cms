---
feature: ci-vitest-workers-e-min-release-age
issue: "N/A — card-only t_9fe1208b (follow-up do review do PR #157; PR #160)"
range: 579a4a5393ff2a7a9c2fe5a42b11c16d40126ae3..c943fbd729dd402cc74ce3e39fa0f50bcbed9d1b
reviewed_at: 2026-12-20T15:10:00-03:00
verdict: REPROVADO
rounds: 1
findings:
  bloqueante: 0
  alto: 1
  medio: 1
  sugestao: 1
checks:
  tests: PASS
  lint: PASS
  semgrep: PASS
  trivy: PASS
  gitleaks: PASS
fechados: []
---

# Review — `ci-vitest-workers-e-min-release-age` (PR #160)

- **Spec:** não há — follow-up card-only (`t_9fe1208b`), aberto pelos achados **fora do range** do review do PR #157 (`t_5e1ebecf`)
- **PR:** estudemarxismo/cms#160 · **Branch:** `fix/ci-vitest-workers-npmrc-t_9fe1208b` · **Base:** `main` `579a4a5`
- **Range congelado:** `579a4a5393ff2a7a9c2fe5a42b11c16d40126ae3..c943fbd729dd402cc74ce3e39fa0f50bcbed9d1b` (1 commit, 4 arquivos, +71/−0)
- **Arquivos no range:** `.github/workflows/ci.yml` (+10) · `.npmrc` (+4) · `CHANGELOG.md` (+5) · `docs/arquitetura-cms.md` (+52)
- **Revisor:** @sec · **Rodada:** 1 (lente *artifact*) · **Data:** 20/12/2026

## Veredito

**REPROVADO** — 0 `[BLOQUEANTE]`, **1 `[ALTO]` (A1)**, 1 `[MÉDIO]` (M1), 1 `[SUGESTÃO]` (S1).

O PR entrega duas coisas. A primeira está **correta e verificada de ponta a ponta**; a segunda
**não se sustenta** nos fatos e volta ao `@infra`:

1. **`VITEST_MAX_WORKERS: '4'` no job `quality` — OK.** Reproduzi o baseline vermelho sem a
   variável (`exit 1 · 1 failed / 752 passed (753)`, `Test timed out in 15000ms` em
   `apps/web/tests/editor-and-preview.test.tsx:109`), o caso isolado (`5/5`, caso de `:109` em
   **1733 ms**) e o head com a variável (`exit 0 · 96/96 arquivos · 753/753`, 51,75 s). O
   `testTimeout` de 15 s e o `vitest.config.ts` não mudaram; o diff estrutural do `ci.yml`
   mostra que só o `env` do job `quality` ganhou a chave (jobs `docs` e `e2e` intactos, 17/6/7
   steps preservados); só o `quality` roda Vitest. Rollback = revert simples.
2. **`min-release-age` "avaliado e NÃO adotado" — REPROVADO (A1).** A justificativa registrada
   em `.npmrc:3-6`, `docs/arquitetura-cms.md:686-688` e `:707-709` e `CHANGELOG.md:38` afirma
   que a chave **"não existe no npm 11"** e que o npm **11.21.3** do CI "não a lista". **É
   falso.** O npm do CI é o **11.21.3** (`node: v24.24.0` · `npm: 11.21.3` no log do run
   50656865006) e ele **tem** `min-release-age` e `min-release-age-exclude` — desde o npm
   **11.10.0** (2026-02-11) — e ambos **funcionam** (§Evidência A1). O segundo fundamento
   ("a carência recusaria o pin recém-publicado do `@estudemarxismo/shared` no `npm ci` dos
   consumidores") também não se sustenta: `npm ci` com lockfile pinado em versão de 6,4 dias
   sob `min-release-age=7` instala com `exit 0`, e o próprio npm 11.21.3 tem
   `min-release-age-exclude[]=@estudemarxismo/*` para o caso de `npm install`.
3. **Pergunta do card — "a justificativa de risco aceito é suficiente? precisa de
   `--exclude-rule`?"** A justificativa **não é suficiente**: a premissa é falsa, então não há
   aceite válido do achado MEDIUM `npm-missing-minimum-release-age`. **Não recomendo
   `--exclude-rule` agora**: o caminho é refazer a decisão sobre fatos verdadeiros — adotar
   `min-release-age=7` + `min-release-age-exclude[]=@estudemarxismo/*` (suportado pelo npm do
   CI, e `npm ci` não é afetado) ou manter não-adotado com uma razão verdadeira. Se a decisão
   final for manter não-adotado, a supressão precisa ser **deliberada e documentada**: hoje ela
   é acidental — o comentário novo do `.npmrc` contém o literal `min-release-age` e **desliga**
   a regra Semgrep no scan completo (M1).
4. **Devolvido ao `@infra`:** card `t_0915f0ba` com os pontos objetivos (corrigir os três
   arquivos, decidir sobre a chave e sobre a regra, re-rodar checks). Novo commit no PR = novo
   head ⇒ nova rodada deste review (rodada 2) sobre o delta.

O veredito vale **exclusivamente** para o range acima. GATE 2 **não autorizado** nesta rodada.

### Por que A1 é `[ALTO]` e não `[MÉDIO]`

Não é imprecisão de redação: o artefato que registra a exceção de um controle de supply-chain
(`.npmrc`, `docs/arquitetura-cms.md` e `CHANGELOG.md` — documentação viva, canônica) afirma um
fato falso sobre o npm do CI, e a decisão de **não** adotar `min-release-age` só se sustenta
nesse fato falso. O próprio `.github/workflows/ci.yml` fixa a política "Exceções só com
justificativa registrada em `docs/arquitetura-cms.md`": uma justificativa falsa não é
justificativa, logo a exceção ao achado `npm-missing-minimum-release-age` (CWE-829 /
OWASP A08:2021) existe **sem aceite válido**, e o achado ainda desaparece do scan completo
por efeito colateral do comentário (M1). Não é `[BLOQUEANTE]` porque não há segredo, dado
pessoal nem exploração remota; o efeito é de integridade do registro e da decisão de segurança.

## O que o range entrega

1. **`.github/workflows/ci.yml:34`** — `VITEST_MAX_WORKERS: '4'` no `env` do job `quality`
   (+ comentário em `:25-33`). O Vitest 4 lê a variável nativamente
   (`node_modules/vitest/dist/chunks/coverage.DM_a_rWm.js:380`:
   `if (process.env.VITEST_MAX_WORKERS) resolved.maxWorkers = Number.parseInt(...)`).
2. **`.npmrc:3-6`** — comentário justificando `min-release-age` não adotado (sem chave nova:
   o `.npmrc` funcional é idêntico ao da base; `npm config list` segue parseando
   `@estudemarxismo:registry`, `engine-strict` e `save-exact`).
3. **`docs/arquitetura-cms.md:659-709`** — nova seção
   "Determinismo do gate de testes no CI e avaliação do `min-release-age`".
4. **`CHANGELOG.md:37-38`** — duas entradas em `[Unreleased]` → `### Corrigido`.

## Checks determinísticos

Todos reexecutados por mim no head `c943fbd` (worktree próprio, `node_modules` instalado no
mesmo head a partir do mesmo lockfile: `git diff --quiet 579a4a5:package-lock.json
c943fbd:package-lock.json` → idênticos; o range não toca lock). O CI do PR foi lido no log dos
jobs (não aceito por atestação).

| Check | Comando · versão | Saída (exit · contagem) | SHA |
| :--- | :--- | :--- | :--- |
| Testes (cobertura, 4 workers) | `VITEST_MAX_WORKERS=4 npm run test:coverage` · vitest 4.1.12, node v26.14.0 | `exit 0 · 96/96 arquivos · 753/753 testes · 51,75 s · cobertura statements 78,93% · branches 70,58% · functions 73,85% · lines 80,98% (pisos 72/61/66/75)` | `c943fbd` |
| Baseline do flake (sem a variável) | `npm run test:coverage` · vitest 4.1.12 (host 32 threads → 31 workers default) | `exit 1 · 1 failed / 752 passed (753) · Test timed out in 15000ms` em `apps/web/tests/editor-and-preview.test.tsx:109` | `c943fbd` |
| Caso isolado | `npx vitest run apps/web/tests/editor-and-preview.test.tsx --reporter=verbose` · vitest 4.1.12 | `exit 0 · 5/5 · caso de :109 em 1733 ms` | `c943fbd` |
| Lint | `npm run lint` · eslint 9.39.5 | `exit 0 · 0 erros · 40 warnings (complexity pré-existentes)` | `c943fbd` |
| Markdown | `npm run lint:md` · markdownlint-cli2 0.24.2 (markdownlint 0.42.2) | `exit 0 · 0 issues em 71 arquivos` | `c943fbd` |
| Typecheck | `npm run typecheck` · tsc 5.9.3 | `exit 0` | `c943fbd` |
| Typecheck E2E | `npm run typecheck:e2e` · tsc 5.9.3 | `exit 0` | `c943fbd` |
| Autodoc (TSDoc exports) | `npm run check:exports-doc` | `exit 0 · 599 exports em 88 arquivos` | `c943fbd` |
| YAML do workflow | parse `yaml` + diff estrutural `579a4a5` vs `c943fbd` · node v26.14.0 | `jobs quality/docs/e2e`; steps 17/17, 6/6, 7/7 idênticos; única diferença `quality.env.VITEST_MAX_WORKERS = "4"` (string) | `579a4a5..c943fbd` |
| Semgrep (scan completo) | `semgrep scan --config p/default --config p/secrets --config p/owasp-top-ten --config p/typescript .` · 1.190.0 | `exit 0 · 0 ERROR · 0 MEDIUM · 1 WARNING · 3 INFO (4)` — o MEDIUM de `.npmrc` some por causa do comentário (ver M1) | `c943fbd` |
| Semgrep (regra do `.npmrc`, antes → depois) | `semgrep scan --config p/default` em cópias de `.npmrc` · 1.190.0 | `579a4a5`: `1 MEDIUM` (`package_managers.npm.npm-missing-minimum-release-age`, `.npmrc:1`) → `c943fbd`: `0 findings` | `579a4a5` / `c943fbd` |
| Trivy (gate do CI) | `trivy fs --scanners vuln,secret,misconfig --severity CRITICAL,HIGH --exit-code 1 .` · 0.77.0 (DB de 20/12/2026 07:12 UTC) | `exit 0 · 0 CRITICAL · 0 HIGH (0 vulns, 0 secrets, 0 misconfigs)` | `c943fbd` |
| Gitleaks (range) | `gitleaks detect --source . --config .gitleaks.toml --redact --log-opts=579a4a5..c943fbd` · 8.30.1 | `exit 0 · 1 commit · no leaks` (árvore: 0; histórico completo 173 commits: 0) | `579a4a5..c943fbd` |
| CI do PR #160 | `gh pr checks 160` · runs 50656865006 (quality/docs/e2e) e 50656864929 (security) | `6/6 pass` — quality 2m21s (vitest 70,49 s · 96/753 · env `VITEST_MAX_WORKERS: 4`), Autodoc 34 s, E2E 34 s, Semgrep 24 s (`0 ERROR` · `Ran 91 rules on 4 files: 0 findings`), Gitleaks 7 s (1 commit, no leaks), Trivy 16 s | `c943fbd` |

Probes de npm (a base factual de A1) estão em §Evidência A1; o comportamento da regra Semgrep
em §Evidência M1; o default de workers do Vitest em §Evidência S1.

## Rodadas

### Rodada 1 — 2026-12-20 — REPROVADO

| # | Severidade | Local (`Arquivo:linha` no head) | Achado | Evidência | O que precisa mudar |
| :--- | :--- | :--- | :--- | :--- | :--- |
| A1 | `[ALTO]` | `.npmrc:3-6` · `docs/arquitetura-cms.md:686-688` e `:707-709` · `CHANGELOG.md:38` | Justificativa do item 2 apoiada em fato falso: "a chave **não existe no npm 11**" / o npm 11.21.3 do CI "não a lista" / `NPM_CONFIG_MIN_RELEASE_AGE` gera `Unknown env config`. O npm do CI é o 11.21.3 (`node v24.24.0` · `npm 11.21.3` no log do run 50656865006) e ele **tem** `min-release-age` e `min-release-age-exclude` desde o 11.10.0, com efeito funcional. O fundamento do `npm ci` também cai (`npm ci` com pin fresco sob `min-release-age=7` → `exit 0`). O gatilho de revisita ("migrar para Node 26/npm 12") está errado duas vezes: o baseline atual já suporta e o Node 26.15.1 também empacota npm 11.21.3 | §Evidência A1 (npm 11.21.3 real: `config list -l` lista as duas chaves; `install hono@4.13.27 --dry-run` → `ETARGET ... date before 13/12/2026` com `min-release-age=7`; `min-release-age-exclude[]=hono` → `exit 0`; `npm ci` pinado → `exit 0`; `npm/cli` CHANGELOG 11.10.0 `#8965`; nodejs.org/dist `v24.24.0` e `v26.15.1` → npm 11.21.3) | Refazer a decisão sobre fatos verdadeiros: **(a)** adotar `min-release-age=7` + `min-release-age-exclude[]=@estudemarxismo/*` no `.npmrc`; ou **(b)** manter não-adotado com razão verdadeira e gatilho correto. Corrigir os três arquivos (`.npmrc:3-6`, `docs/arquitetura-cms.md:684-709`, `CHANGELOG.md:38`), inclusive rotulando a saída do `11.6.2` como npm global local (não CI). Card `t_0915f0ba` |
| M1 | `[MÉDIO]` | `.npmrc:3-6` | O comentário adicionado contém o literal `min-release-age` e **desliga a regra Semgrep** `package_managers.npm.npm-missing-minimum-release-age` (branch 1 usa `pattern-not-regex: 'min-release-age'`). O achado MEDIUM (CWE-829 / A08:2021) some do scan completo **sem decisão nem supressão documentada** | §Evidência M1: cópia do `.npmrc` de `579a4a5` → `1 MEDIUM`; `.npmrc` do head → `0 findings`; árvore do head → 4 findings (1 WARNING, 3 INFO), contra 5 (1 WARNING, **1 MEDIUM**, 3 INFO) no head anterior `656045e` (parecer do backup) | Decidir explicitamente: se (a) adotar a chave, a regra passa a ficar silenciosa **legitimamente** (valor 7 ≥ 7) e confirma-se com `semgrep scan` no `.npmrc` → 0 findings; se (b) manter não-adotado, tirar do comentário a menção literal que desliga a regra por acidente e, se a supressão for desejada, fazê-la de forma deliberada (`--exclude-rule` documentado em `.github/workflows/security.yml` + justificativa em `docs/arquitetura-cms.md`). Card `t_0915f0ba` |
| S1 | `[SUGESTÃO]` | `docs/arquitetura-cms.md:665` e `:674-676` · `CHANGELOG.md:37` | "paralelismo default (≈ nº de vCPUs)" é impreciso para o Vitest 4.1.12: o default é `availableParallelism() − 1` → no runner de 4 vCPU o default é **3** e a variável **sobe** para 4 (o knob é teto para runners maiores; no host de 32 threads ele reduz de 31 para 4). O flake de 15 s não foi observado no CI: a única falha de `main` em 20/12 (run 50622799059, `8cfed85`) foi `check-shared-pin` (drift de pin), não timeout | §Evidência S1 (`cli-api.B0Pz1_R7.js:2354-2357`); `gh run list --workflow ci.yml --branch main` e log do job 156204052058 | Ajustar a redação (opcional, não bloqueia): dizer que o default é `vCPU − 1` e que no CI o valor fixa 4 (teto), citando o baseline local como evidência do flake. Card `t_0915f0ba` |

### Evidência A1 — o npm do CI (11.21.3) suporta `min-release-age` desde 11.10.0

O binário testado é o npm **11.21.3** (baixado do registry com `npm pack npm@11.21.3`; é também
o empacotado no Node 26.14.0 deste host: `C:/Program Files/nodejs/node_modules/npm/package.json`
→ `11.21.3`, e o npm do `node v24.24.0` que o job `quality` usou: log do run 50656865006,
linhas 153-154). O `npm` do PATH deste host resolve um npm **global antigo 11.6.2**
(`%APPDATA%\npm\node_modules\npm`) — é de onde vieram o `Unknown env config` e o
`npm config list -l` vazio do parecer; o 11.6.2 é anterior ao 11.10.0 e não tem a chave.

```text
$ node npm-11.21.3-pkg/bin/npm-cli.js --version
11.21.3

$ node npm-11.21.3-pkg/bin/npm-cli.js config list -l | grep release-age
min-release-age = null
min-release-age-exclude = []

# .npmrc de projeto com min-release-age=7
$ node npm-11.21.3-pkg/bin/npm-cli.js config get min-release-age
7
$ NPM_CONFIG_MIN_RELEASE_AGE=7 node npm-11.21.3-pkg/bin/npm-cli.js config get min-release-age
7                      # sem warning

# @npmcli/config 10.14.1 (bundled no 11.21.3): definitions.js:1472 'min-release-age'
# e :1508 'min-release-age-exclude'; lib/commands/install.js:41-42 aceita as duas nos options.
# npm/cli CHANGELOG: "add min-release-age (#8965)" em 11.10.0 (2026-02-11);
# a própria regra Semgrep diz "Added in: v11.10".
```

Efeito funcional, contra o registry público (20/12/2026, ~17:55 UTC):

```text
# hono@4.13.27 publicado em 2026-12-14T08:31:06Z (6,39 dias antes)
$ node ... install hono@4.13.27 --dry-run          # .npmrc: min-release-age=7
npm error code ETARGET
npm error notarget No matching version found for hono@4.13.27 with a date before 13/12/2026, 14:55:09.
exit 1

$ node ... install hono@4.13.27 --dry-run          # min-release-age=7 + min-release-age-exclude[]=hono
add hono 4.13.27
added 1 package in 512ms
exit 0

$ node ... install eslint@10.17.0 --dry-run        # publicado em 2026-12-11 (8,93 dias)
added 76 packages in 1s
exit 0

# npm ci com lockfile pinado em versão fresca (package-lock com hono@4.13.27, 6,39 dias)
$ node ... ci                                       # .npmrc: min-release-age=7
added 1 package, and audited 2 packages in 1s
exit 0
```

Contexto das versões (nodejs.org/dist/index.json e log do CI):

| Fonte | Node | npm |
| :--- | :--- | :--- |
| CI do PR #160 (run 50656865006, job quality) | `v24.24.0` | `11.21.3` |
| Node 24.x mais recente (2026-12-07) | `v24.24.0` | `11.21.3` |
| Node 26.x mais recente (2026-12-17) | `v26.15.1` | `11.21.3` |
| npm 11.6.2 (global antigo neste host) | — | `11.6.2` — sem a chave (anterior a 11.10.0) |
| npm 12.2.2 (`npx npm@12.2.2 config list -l`) | — | `12.2.2` — `min-release-age = null` · `min-release-age-exclude = []` |

### Evidência M1 — o comentário do `.npmrc` desliga a regra Semgrep

Regra `package_managers.npm.npm-missing-minimum-release-age` (semgrep-rules,
`package_managers/npm/npm-missing-minimum-release-age.yaml`):

```yaml
pattern-either:
  - patterns:
      - pattern-regex: '...'
      - pattern-not-regex: 'min-release-age'   # branch 1: "Missing min-release-age"
      - focus-metavariable: $TARGET
  # branches 2-4: valor < 7, formato inválido, valor vazio
severity: MEDIUM
paths:
  include:
    - "**/.npmrc"
```

A branch 1 só casa quando o **literal** `min-release-age` não aparece em lugar algum do
arquivo. O comentário novo de `.npmrc:3-6` contém o literal (como texto de prosa, não como
chave), e nenhuma das branches 2-4 casa (não há `min-release-age = N`). Medido:

```text
$ semgrep scan --config p/default <dir com cópia de 579a4a5:.npmrc>    # sem o comentário
1 MEDIUM  package_managers.npm.npm-missing-minimum-release-age.npm-missing-minimum-release-age  .npmrc:1

$ semgrep scan --config p/default <dir com cópia de c943fbd:.npmrc>    # com o comentário
0 findings

$ semgrep scan --config p/default --config p/secrets --config p/owasp-top-ten --config p/typescript .
Ran 277 rules on 253 files: 4 findings     # 1 WARNING + 3 INFO, sem o MEDIUM
```

O parecer da rodada anterior do backup (`docs/reviews/backup-gcm-e-imagem-base-review.md`,
head `656045e`) registrou 5 findings (1 WARNING, **1 MEDIUM**, 3 INFO) para o mesmo repo. No CI
o efeito é nulo — o scan é incremental e já reportava `0 findings` nos 4 arquivos do PR —, mas
no scan completo o achado desaparece por acidente.

### Evidência S1 — default de workers do Vitest 4.1.12 é `availableParallelism() − 1`

```text
# node_modules/vitest/dist/chunks/cli-api.B0Pz1_R7.js:2354-2357
function getDefaultThreadsCount(config) {
  const numCpus = typeof nodeos.availableParallelism === "function" ? nodeos.availableParallelism() : nodeos.cpus().length;
  return config.watch ? Math.max(Math.floor(numCpus / 2), 1) : Math.max(numCpus - 1, 1);
}
```

Runner padrão do GitHub (4 vCPU): default 3 → `VITEST_MAX_WORKERS=4` **sobe** para 4 (ou seja,
o valor funciona como teto para runners maiores, e no CI de hoje é 3 → 4). No host do autor
(32 threads) o default era 31 → 4 reduz, e foi nesse cenário que o flake de 15 s apareceu
(reproduzido por mim: `exit 1 · 1 failed / 752 passed`). No CI, o flake nunca foi observado:
a única falha de `main` em 20/12 (run 50622799059, `8cfed85`) é `check-shared-pin` ("Drift de
versão de @estudemarxismo/shared: `cms 1.3.0` × `site 1.4.0`"), não timeout de teste.

## Fechados

Nenhum — rodada 1 (a feature nunca teve rodada anterior; `fechados: []`).

| Achado | Commit | Teste |
| :--- | :--- | :--- |
| — *(nenhum; A1 e M1 voltam ao `@infra` em `t_0915f0ba`)* | — | — |

## Pendências

| # | Severidade | Descrição | Card | Dono |
| :--- | :--- | :--- | :--- | :--- |
| A1 | `[ALTO]` | Corrigir a premissa falsa do `min-release-age` nos três arquivos e refazer a decisão (adotar as chaves ou registrar aceite verdadeiro) | `t_0915f0ba` | `@infra` |
| M1 | `[MÉDIO]` | Supressão acidental da regra Semgrep pelo comentário do `.npmrc` — decidir explicitamente (adoção, supressão documentada via `--exclude-rule`, ou aceite com achado visível) | `t_0915f0ba` | `@infra` |
| S1 | `[SUGESTÃO]` | Redação do default de workers do Vitest (`vCPU − 1`; CI 3 → 4) e da observação do flake só em host de alta contagem | `t_0915f0ba` | `@infra` |

## Plano de correção (prioridade, devolvido ao @infra)

1. **A1 — decidir e corrigir os três arquivos.** Adotar `min-release-age=7` +
   `min-release-age-exclude[]=@estudemarxismo/*` no `.npmrc` **ou** manter não-adotado com
   justificativa verdadeira. Em qualquer caso: `docs/arquitetura-cms.md:684-709` (fatos como em
   §Evidência A1; saída do 11.6.2 rotulada como npm local; gatilho de revisita corrigido),
   `.npmrc:3-6` e `CHANGELOG.md:38` coerentes. Não tocar no item 1 (`ci.yml` /
   `VITEST_MAX_WORKERS=4`) nem em `vitest.config.ts`.
2. **M1 — decisão explícita sobre a regra.** Se adotar a chave, confirmar `0 findings` no
   `.npmrc`. Se não adotar, remover do comentário a menção que desliga a regra por acidente e,
   se a supressão for a política, documentá-la (`--exclude-rule` em
   `.github/workflows/security.yml` com justificativa + registro em `docs/arquitetura-cms.md`).
3. **S1 — redação (opcional).**
4. **Re-rodar e colar no PR:** `VITEST_MAX_WORKERS=4 npm run test:coverage` (96/753), `npm run
   lint`, `npm run lint:md`, `npm run typecheck`, `npm run check:exports-doc`, Semgrep 1.190.0
   (4 configs) no `.npmrc` e Gitleaks no range. Novo commit ⇒ nova rodada deste review.

## LGPD

| # | Item | Resultado | Evidência / motivo |
| :--- | :--- | :--- | :--- |
| 1 | Base legal e finalidade | `N/A` | Nenhum tratamento de dado pessoal novo: o range só altera workflow, `.npmrc` (comentário) e documentação |
| 2 | Minimização | `N/A` | Nenhum campo coletado ou alterado |
| 3 | PII em logs/URLs | `OK` | O range não adiciona log nem URL; logs de CI lidos pelo revisor têm e-mail mascarado (`w***@estudemarxismo.test`, TLD `.test`) de testes pré-existentes |
| 4 | Dado de menor | `N/A` | `N/A — sem dado de menor no ecossistema` |
| 5 | Retenção e descarte | `N/A` | Nenhum dado novo; nada a reter ou descartar |
| 6 | Direitos do titular | `N/A` | Nenhum dado de titular tocado |
| 7 | Fixtures e ambientes não-produção | `OK` | Nenhuma fixture nova; o range não usa dado real; probes do revisor rodaram contra registry público e diretórios descartáveis em `scratch`, sem dado pessoal |

## STRIDE

`N/A — risco baixo (triagem sem SIM)`: o range não muda autenticação, PII/menor, contrato
cross-repo, dinheiro nem migração. Ameaças de supply-chain/CI consideradas e registradas em A1
e M1 (`.npmrc` e regra Semgrep; workflow sem mudança de permissões, actions seguem pinadas por
SHA; nenhum segredo novo — Gitleaks limpo em range, árvore e histórico). STRIDE completo não se
aplica.

## Checklist de release / GATE 2

- [ ] `verdict: APROVADO` em rodada seguinte sobre o novo head — **pendente** (esta rodada é
      `REPROVADO` por A1).
- [x] Range congelado em SHAs completos e checks determinísticos colados (`c943fbd`).
- [x] Checks determinísticos sem `FAIL` (tests, lint, semgrep, trivy, gitleaks).
- [x] LGPD (7 itens) preenchida; STRIDE `N/A — risco baixo` justificado.
- [x] CI do PR #160 verde em `c943fbd` (6/6).
- [ ] GATE 2 (merge squash pelo PO/`@maestro`) — **não autorizado** nesta rodada; devolver ao
      `@infra` (`t_0915f0ba`), corrigir, re-rodar e abrir rodada 2.
