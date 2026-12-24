---
feature: ci-vitest-workers-e-min-release-age
issue: "N/A — card-only t_9fe1208b (follow-up do review do PR #157; PR #160)"
pr: "#160"
range: 579a4a5393ff2a7a9c2fe5a42b11c16d40126ae3..ef69d285394b321d871ee6026d101d82a38fe97a
reviewed_at: 2026-12-20T15:52:00-03:00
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
  - achado: "A1 [ALTO] — premissa falsa do min-release-age (.npmrc:3-6, docs/arquitetura-cms.md:686-688/:707-709, CHANGELOG.md:38 no head c943fbd)"
    commit: ef69d28
    teste: ".npmrc:10-11 (min-release-age=7 + min-release-age-exclude[]=@estudemarxismo/*) + docs e CHANGELOG corrigidos; probes npm 11.21.3 do @sec: config get min-release-age → 7; config get min-release-age-exclude → @estudemarxismo/*; install hono@4.13.27 --dry-run → ETARGET (exit 1); --min-release-age=0 → exit 0; npm ci com pin fresco → exit 0"
  - achado: "M1 [MÉDIO] — regra Semgrep npm-missing-minimum-release-age silenciada por acidente pelo comentário do .npmrc (c943fbd)"
    commit: ef69d28
    teste: "semgrep 1.190.0 p/default: .npmrc base 579a4a5 → 1 MEDIUM; head ef69d28 → 0 findings; controle negativo min-release-age=3 + mesmo comentário → 1 MEDIUM (branch 2 dispara); scan completo 4 configs → 0 ERROR/0 MEDIUM"
  - achado: "S1 [SUGESTÃO] — redação imprecisa do default de workers do Vitest (docs/arquitetura-cms.md:665-676, CHANGELOG.md:37 no head c943fbd)"
    commit: ef69d28
    teste: "docs/arquitetura-cms.md:683-686 e CHANGELOG.md:37: availableParallelism() − 1 (runner 4 vCPU: default 3 → 4 sobe; host 32 threads: 31 → 4 reduz)"
---

# Review — `ci-vitest-workers-e-min-release-age` (PR #160)

- **Spec:** não há — follow-up card-only (`t_9fe1208b`), aberto pelos achados **fora do range** do review do PR #157 (`t_5e1ebecf`)
- **PR:** estudemarxismo/cms#160 · **Branch:** `fix/ci-vitest-workers-npmrc-t_9fe1208b` · **Base:** `main` `579a4a5`
- **Range congelado:** `579a4a5393ff2a7a9c2fe5a42b11c16d40126ae3..ef69d285394b321d871ee6026d101d82a38fe97a` (2 commits, 4 arquivos, +99/−0) — a rodada 2 estende o veredito do head `c943fbd` para `ef69d28`
- **Delta da rodada 2:** `c943fbd729dd402cc74ce3e39fa0f50bcbed9d1b..ef69d285394b321d871ee6026d101d82a38fe97a` — 1 commit, 3 arquivos (`.npmrc`, `docs/arquitetura-cms.md`, `CHANGELOG.md`), +55/−27; `ci.yml`, `vitest.config.ts`, `package.json` e `package-lock.json` **idênticos** a `c943fbd` (`git diff --quiet` vazio)
- **Arquivos no range:** `.github/workflows/ci.yml` (+10) · `.npmrc` (+9) · `CHANGELOG.md` (+5) · `docs/arquitetura-cms.md` (+75)
- **Revisor:** @sec · **Rodadas:** 1 (lente *artifact*, `579a4a5..c943fbd`) e 2 (lente *execution*, delta `c943fbd..ef69d28`) · **Data:** 20/12/2026

## Veredito

**APROVADO** — 0 `[BLOQUEANTE]`, 0 `[ALTO]`, 0 `[MÉDIO]`, 0 `[SUGESTÃO]` abertos.

A rodada 1 devolveu o PR (**REPROVADO**): **A1 `[ALTO]`** — a justificativa do `min-release-age` "não adotado" se apoiava em premissa falsa ("a chave não existe no npm 11") — e **M1 `[MÉDIO]`** — o comentário novo do `.npmrc` desligava a regra Semgrep `npm-missing-minimum-release-age` por acidente. No head `ef69d28` o `@infra` refez a decisão sobre fatos verdadeiros e **adotou** `min-release-age=7` + `min-release-age-exclude[]=@estudemarxismo/*`, corrigindo os três arquivos. Reexecutei tudo no head novo: **A1, M1 e S1 fecham com prova própria** (§Rodada 2, §Fechados). O item 1 (`VITEST_MAX_WORKERS: '4'` no job `quality`) permanece **intocado e válido** (`ci.yml` diff contra `c943fbd`: vazio).

O veredito vale **exclusivamente** para o range `579a4a5393ff2a7a9c2fe5a42b11c16d40126ae3..ef69d285394b321d871ee6026d101d82a38fe97a`. Qualquer commit novo no PR depois de `ef69d28` invalida este veredito e exige rodada nova. **GATE 2 autorizado** para este range (merge squash pelo PO/`@maestro`).

## O que o range entrega

1. **`.github/workflows/ci.yml:34`** — `VITEST_MAX_WORKERS: '4'` no `env` do job `quality` (+ comentário em `:25-33`). O Vitest 4 lê a variável nativamente (`node_modules/vitest/dist/chunks/coverage.DM_a_rWm.js:380`: `if (process.env.VITEST_MAX_WORKERS) resolved.maxWorkers = Number.parseInt(...)`). Verificado na rodada 1; intocado na rodada 2.
2. **`.npmrc:3-11`** — adota `min-release-age=7` (`:10`) e `min-release-age-exclude[]=@estudemarxismo/*` (`:11`), com comentário registrando o fundamento (supply-chain CWE-829 / A08:2021; npm >= 11.10.0; npm do CI 11.21.3; `npm ci` não afetado; escopo da organização fora da carência).
3. **`docs/arquitetura-cms.md:659-732`** — seção "Determinismo do gate de testes no CI e adoção do `min-release-age`", reescrita sobre fatos medidos (11.10.0; npm global 11.6.2 rotulado como local; gatilho de revisita corrigido; `npm ci` imune; override `--min-release-age=0` / `NPM_CONFIG_MIN_RELEASE_AGE=0`).
4. **`CHANGELOG.md:37-38`** — duas entradas em `[Unreleased]` → `### Corrigido`: item 1 com a redação do default de workers corrigida (`availableParallelism() − 1`) e item 2 reescrito como adoção, registrando que a avaliação anterior partiu de premissa falsa.

## Checks determinísticos

Todos reexecutados por mim no head `ef69d28` (worktree próprio; `node_modules` junctionado do worktree do implementador, que está no **mesmo commit** `ef69d28`; `package.json` + `package-lock.json` idênticos a `579a4a5` — `git diff --quiet 579a4a5..ef69d28 -- package.json package-lock.json` → vazio, o range não toca o lock). O CI do PR foi lido nos logs dos jobs, não aceito por atestação.

| Check | Comando · versão | Saída (exit · contagem) | SHA |
| :--- | :--- | :--- | :--- |
| Testes (cobertura, 4 workers) | `VITEST_MAX_WORKERS=4 npm run test:coverage` · vitest 4.1.12, node v26.14.0 | `exit 0 · 96/96 arquivos · 753/753 testes · 56,18 s · cobertura statements 79,59% · branches 71,36% · functions 74,79% · lines 81,47% (pisos 72/61/66/75)` | `ef69d28` |
| Lint | `npm run lint` · eslint 9.39.5 | `exit 0 · 0 erros · 40 warnings (complexity pré-existentes)` | `ef69d28` |
| Markdown | `npm run lint:md` · markdownlint-cli2 0.24.2 (markdownlint 0.42.2) | `exit 0 · 0 issues em 71 arquivos` | `ef69d28` |
| Typecheck | `npm run typecheck` · tsc 5.9.3 | `exit 0` | `ef69d28` |
| Typecheck E2E | `npm run typecheck:e2e` · tsc 5.9.3 | `exit 0` | `ef69d28` |
| Autodoc (TSDoc exports) | `npm run check:exports-doc` | `exit 0 · 599 exports em 88 arquivos` | `ef69d28` |
| Semgrep (scan completo) | `semgrep scan --config p/default --config p/secrets --config p/owasp-top-ten --config p/typescript .` · 1.190.0 | `exit 0 · 277 rules em 253 arquivos · 0 ERROR · 0 MEDIUM · 1 WARNING · 3 INFO (4)` — WARNING em `deploy-cms.yml:49` e 3 INFO em `alert.ts:104`, todos fora do diff; mesmos 7 `PartialParsing` benignos da rodada 1 | `ef69d28` |
| Semgrep (regra do `.npmrc`, antes → depois) | `semgrep scan --config p/default` em cópias de `.npmrc` · 1.190.0 | `579a4a5`: `1 MEDIUM` (`.npmrc:1`) → `ef69d28`: `0 findings`; **controle negativo** `min-release-age=3` + mesmo comentário → `1 MEDIUM` (`.npmrc:10`); `c943fbd` (só comentário): `0 findings` | `579a4a5` / `ef69d28` / `c943fbd` |
| Trivy (gate do CI) | `trivy fs --scanners vuln,secret,misconfig --severity CRITICAL,HIGH --exit-code 1 .` · 0.77.0 (DB de 20/12/2026 07:12 UTC) | `exit 0 · 0 CRITICAL · 0 HIGH (0 vulns, 0 secrets, 0 misconfigs)` | `ef69d28` |
| Gitleaks (range) | `gitleaks detect --source . --config .gitleaks.toml --redact --log-opts=579a4a5..ef69d28` · 8.30.1 | `exit 0 · 2 commits · no leaks found` (árvore: `0`) | `579a4a5..ef69d28` |
| npm 11.21.3 vs `.npmrc` do head | `node npm-cli.js config get/list · install hono@4.13.27 --dry-run · ci` · npm 11.21.3 | ver §Evidência R2-A1 (`ETARGET` com 7; `exclude[]=hono` → exit 0; `--min-release-age=0` → exit 0; `npm ci` pin fresco → exit 0) | `ef69d28` |
| CI do PR #160 | `gh pr checks 160` · runs 50664045411 (quality/docs/e2e) e 50664045403 (security), `headSha=ef69d28…` | `6/6 pass` — quality 1m27s (log: `node: v24.24.0` · `npm: 11.21.3`), Autodoc 33 s, E2E 57 s, Semgrep 25 s (`Ran 91 rules on 8 files: 0 findings`), Gitleaks 7 s (`no leaks found`), Trivy 21 s | `ef69d28` |

Probes de npm (a base factual de A1) estão em §Evidência R2-A1; o comportamento da regra Semgrep em §Evidência R2-M1; a redação do default de workers em §Evidência R2-S1.

## Rodadas

### Rodada 1 — `579a4a5..c943fbd` — REPROVADO

> Registro histórico: os números de linha abaixo são do head **`c943fbd`** (pré-correção). Fechados na rodada 2.

| # | Severidade | Local (`Arquivo:linha` no head `c943fbd`) | Achado | Evidência | O que precisava mudar |
| :--- | :--- | :--- | :--- | :--- | :--- |
| A1 | `[ALTO]` | `.npmrc:3-6` · `docs/arquitetura-cms.md:686-688` e `:707-709` · `CHANGELOG.md:38` | Justificativa do item 2 apoiada em fato falso: "a chave **não existe no npm 11**" / o npm 11.21.3 do CI "não a lista" / `NPM_CONFIG_MIN_RELEASE_AGE` gera `Unknown env config`. O npm do CI é o 11.21.3 (`node v24.24.0` · `npm 11.21.3` no log do run 50656865006) e ele **tem** `min-release-age` e `min-release-age-exclude` desde o 11.10.0, com efeito funcional. O fundamento do `npm ci` também cai (`npm ci` com pin fresco sob `min-release-age=7` → `exit 0`). O gatilho de revisita ("migrar para Node 26/npm 12") estava errado duas vezes: o baseline atual já suporta e o Node 26.15.1 também empacota npm 11.21.3 | npm 11.21.3 real: `config list -l` lista as duas chaves; `install hono@4.13.27 --dry-run` → `ETARGET ... date before 13/12/2026` com `min-release-age=7`; `min-release-age-exclude[]=hono` → `exit 0`; `npm ci` pinado → `exit 0`; `npm/cli` CHANGELOG 11.10.0 `#8965`; nodejs.org/dist `v24.24.0` e `v26.15.1` → npm 11.21.3 | Refazer a decisão sobre fatos verdadeiros: **(a)** adotar `min-release-age=7` + `min-release-age-exclude[]=@estudemarxismo/*` no `.npmrc`; ou **(b)** manter não-adotado com razão verdadeira e gatilho correto. Corrigir os três arquivos, inclusive rotulando a saída do `11.6.2` como npm global local (não CI). Card `t_0915f0ba` |
| M1 | `[MÉDIO]` | `.npmrc:3-6` | O comentário adicionado contém o literal `min-release-age` e **desliga a regra Semgrep** `package_managers.npm.npm-missing-minimum-release-age` (branch 1 usa `pattern-not-regex: 'min-release-age'`). O achado MEDIUM (CWE-829 / A08:2021) sumia do scan completo **sem decisão nem supressão documentada** | cópia do `.npmrc` de `579a4a5` → `1 MEDIUM`; `.npmrc` do head → `0 findings`; árvore do head → 4 findings (1 WARNING, 3 INFO), contra 5 (1 WARNING, **1 MEDIUM**, 3 INFO) no head anterior `656045e` | Decidir explicitamente: se (a) adotar a chave, a regra fica silenciosa **legitimamente** (valor 7 ≥ 7) e confirma-se com `semgrep scan` no `.npmrc` → 0 findings; se (b) manter não-adotado, tirar do comentário a menção literal que desliga a regra por acidente e, se a supressão for desejada, fazê-la de forma deliberada (`--exclude-rule` documentado em `.github/workflows/security.yml` + justificativa em `docs/arquitetura-cms.md`). Card `t_0915f0ba` |
| S1 | `[SUGESTÃO]` | `docs/arquitetura-cms.md:665` e `:674-676` · `CHANGELOG.md:37` | "paralelismo default (≈ nº de vCPUs)" impreciso para o Vitest 4.1.12: o default é `availableParallelism() − 1` → no runner de 4 vCPU o default é **3** e a variável **sobe** para 4 (o knob é teto para runners maiores; no host de 32 threads ele reduz de 31 para 4). O flake de 15 s não foi observado no CI | `cli-api.B0Pz1_R7.js:2354-2357`; `gh run list --workflow ci.yml --branch main` e log do job 156204052058 | Ajustar a redação (opcional, não bloqueia): dizer que o default é `vCPU − 1` e que no CI o valor fixa 4 (teto), citando o baseline local como evidência do flake. Card `t_0915f0ba` |

### Rodada 2 — `c943fbd..ef69d28` — APROVADO

- **Lente:** *execution* — rodei tudo no head novo (npm 11.21.3, Semgrep 1.190.0, suíte, gates, Trivy, Gitleaks) antes de aceitar qualquer número do handoff.
- **Delta:** 1 commit (`ci(npmrc): adota min-release-age=7 e corrige a premissa falsa da avaliacao (t_0915f0ba)`), 3 arquivos, +55/−27. **Não toca** `.github/workflows/ci.yml`, `vitest.config.ts`, `package.json` nem `package-lock.json` (`git diff --quiet` vazio contra `c943fbd`).
- **Nenhum achado novo.**

| # | Sev. | Local no head `ef69d28` | Antes (`c943fbd`) | Depois (`ef69d28`) — verificado pelo @sec |
| :--- | :--- | :--- | :--- | :--- |
| A1 | `[ALTO]` | `.npmrc:3-11` · `docs/arquitetura-cms.md:688-732` · `CHANGELOG.md:38` | "a chave não existe no npm 11" / "`npm config list -l` não a lista" / `NPM_CONFIG_MIN_RELEASE_AGE` gera `Unknown env config`; saída do 11.6.2 apresentada como se fosse o npm do CI; gatilho de revisita "Node 26/npm 12" | Decisão refeita e **adotada**: `.npmrc:10` `min-release-age=7` + `.npmrc:11` `min-release-age-exclude[]=@estudemarxismo/*`; cita o npm **11.10.0** como introdutor; rotula o 11.6.2 como **npm local (global antigo), não o CI**; gatilho de revisita corrigido (Node 26.15.1 também empacota npm 11.21.3); `npm ci` imune documentado; override `--min-release-age=0` / `NPM_CONFIG_MIN_RELEASE_AGE=0` documentado. Probes 11.21.3 reexecutados: `config get min-release-age` → `7`; `config get min-release-age-exclude` → `@estudemarxismo/*`; `install hono@4.13.27 --dry-run` → `ETARGET … date before 13/12/2026` (`exit 1`); `--min-release-age=0` → `exit 0`; `npm ci` com pin fresco → `exit 0` (§Evidência R2-A1) |
| M1 | `[MÉDIO]` | `.npmrc:10-11` | Comentário com o literal `min-release-age` sem a chave → regra silenciada por acidente (`0 findings` em `c943fbd`) | Regra **satisfeita de verdade**: `p/default` no `.npmrc` do head → `0 findings` (base → `1 MEDIUM`); **controle negativo** `min-release-age=3` + o mesmo comentário → `1 MEDIUM` na linha do valor, provando que a branch 2 (`valor < 7`) continua armada e o comentário não mascara a regra; scan completo 4 configs → `0 ERROR · 0 MEDIUM` (§Evidência R2-M1) |
| S1 | `[SUGESTÃO]` | `docs/arquitetura-cms.md:683-686` · `CHANGELOG.md:37` | "paralelismo default (≈ nº de vCPUs)" | `availableParallelism() − 1`: no runner de 4 vCPU o default é **3** e `4` **sobe** (teto); no host de 32 threads reduz de **31** para 4 — cenário em que o flake de 15 s apareceu. `CHANGELOG.md:37` idem (§Evidência R2-S1) |

### Evidência R2-A1 — npm 11.21.3 contra o `.npmrc` real do head

Binário: npm **11.21.3** (o empacotado no Node 26.14.0 deste host — mesma versão que o Node **24.24.0** do CI empacota; log do run 50664045411: `node: v24.24.0` · `npm: 11.21.3`). O `npm` do PATH deste host resolve um global antigo **11.6.2** (`%APPDATA%\npm`); os probes abaixo usam `node ".../node_modules/npm/bin/npm-cli.js"` (11.21.3) em diretório limpo com o `.npmrc` **verbatim** de `git show ef69d28:.npmrc`.

```text
$ node npm-cli.js --version
11.21.3

$ node npm-cli.js config get min-release-age
7
$ node npm-cli.js config get min-release-age-exclude
@estudemarxismo/*
$ node npm-cli.js config list -l | grep release-age
; min-release-age = null ; overridden by project
; min-release-age-exclude = [] ; overridden by project
min-release-age = 7
min-release-age-exclude = ["@estudemarxismo/*"]

# hono@4.13.27 publicado em 2026-12-14T08:31:06Z (6,4 dias antes de 20/12/2026 18:42 UTC)
$ node npm-cli.js install hono@4.13.27 --dry-run
npm error code ETARGET
npm error notarget No matching version found for hono@4.13.27 with a date before 13/12/2026, 15:42:03.
exit 1

$ node npm-cli.js install hono@4.13.27 --dry-run --min-release-age=0
added 1 package in 585ms                                    # exit 0
$ NPM_CONFIG_MIN_RELEASE_AGE=0 node npm-cli.js install hono@4.13.27 --dry-run
added 1 package in 724ms                                    # exit 0

# sintaxe de exclusão no arquivo (mesmo .npmrc + `min-release-age-exclude[]=hono`)
$ node npm-cli.js install hono@4.13.27 --dry-run
added 1 package in 538ms                                    # exit 0

# npm ci com lockfile pinado em hono@4.13.27 (6,4 dias), .npmrc do head (min-release-age=7)
$ node npm-cli.js ci
added 1 package in 1s                                       # exit 0

# npm global antigo 11.6.2 (PATH do host) com o mesmo .npmrc
$ npm config get min-release-age
npm warn Unknown project config "min-release-age". This will stop working in the next major version of npm.
npm warn Unknown project config "min-release-age-exclude". This will stop working in the next major version of npm.
7                                                           # eco cru; chave desconhecida para o 11.6.2
```

Contexto das versões (nodejs.org/dist/index.json, 20/12/2026): `v24.24.0` → npm **11.21.3**; `v26.14.0` → npm **11.21.3**; `v26.15.1` → npm **11.21.3**. Ou seja, o gatilho de revisita antigo ("Node 26/npm 12") estava errado nos dois lados, e o novo texto da doc está correto.

### Evidência R2-M1 — a regra Semgrep está satisfeita, não silenciada

Regra `package_managers.npm.npm-missing-minimum-release-age` (semgrep-rules): branch 1 = arquivo **sem** o literal `min-release-age`; branch 2 = `min-release-age\s*=\s*\d+` com `int(N) < 7` (sem `pattern-not-regex`); branches 3-4 = formato inválido/vazio. Medido com Semgrep **1.190.0** (`p/default`) em cópias isoladas:

| `.npmrc` testado | Resultado |
| :--- | :--- |
| base `579a4a5` (sem a chave) | `1 MEDIUM` — `npm-missing-minimum-release-age` @ `.npmrc:1` |
| head `ef69d28` (`min-release-age=7` + comentário) | `0 findings` |
| **controle negativo**: head com `min-release-age=3` (mesmos comentários) | `1 MEDIUM` @ `.npmrc:10` — branch 2 dispara |
| head antigo `c943fbd` (só comentário, sem chave) | `0 findings` — reproduz o M1 da rodada 1 |

O controle negativo é a prova decisiva: se o comentário mascarasse a regra, `=3` também daria 0. Como branch 2 dispara em `=3` mesmo com os comentários presentes, o `0 findings` em `=7` é a **satisfação legítima** (`7 ≥ 7`), não silenciamento acidental. Scan completo (4 configs, 277 regras, 253 arquivos): `0 ERROR · 0 MEDIUM · 1 WARNING · 3 INFO`; os 7 `PartialParsing` do JSON são os mesmos da rodada 1 (regras de snippet Bash em YAML/Dockerfile), não são findings.

### Evidência R2-S1 — redação do default de workers corrigida

`docs/arquitetura-cms.md:683-686` (head): "o valor funciona como **teto**: no runner de 4 vCPU do GitHub o default é `availableParallelism() − 1` = **3**, então `4` **sobe** o paralelismo; no host de 32 threads ele **reduz** de 31 para 4 — foi nesse cenário (alta contagem de núcleos) que o flake de 15 s apareceu." `CHANGELOG.md:37` (head) usa a mesma redação (`availableParallelism() − 1`). Alinhado ao código do Vitest 4.1.12 (`cli-api.B0Pz1_R7.js:2354-2357`, evidência da rodada 1).

## Fechados

| Achado | Commit | Teste / prova |
| :--- | :--- | :--- |
| A1 `[ALTO]` — premissa falsa do `min-release-age` (`.npmrc:3-6`, `docs/arquitetura-cms.md:686-709`, `CHANGELOG.md:38` em `c943fbd`) | `ef69d28` | `.npmrc:10-11` com `min-release-age=7` + `min-release-age-exclude[]=@estudemarxismo/*`; docs/CHANGELOG corrigidos; probes npm 11.21.3 do @sec (§Evidência R2-A1): `config get` → `7`; `install hono@4.13.27 --dry-run` → `ETARGET` (exit 1); `--min-release-age=0` → exit 0; `npm ci` com pin fresco → exit 0 |
| M1 `[MÉDIO]` — regra `npm-missing-minimum-release-age` silenciada pelo comentário (`.npmrc:3-6` em `c943fbd`) | `ef69d28` | Semgrep 1.190.0: `.npmrc` base → 1 MEDIUM; head → 0 findings; controle negativo `min-release-age=3` → 1 MEDIUM; scan completo → 0 ERROR/0 MEDIUM (§Evidência R2-M1) |
| S1 `[SUGESTÃO]` — redação do default de workers (`docs/arquitetura-cms.md:665-676`, `CHANGELOG.md:37` em `c943fbd`) | `ef69d28` | `docs/arquitetura-cms.md:683-686` e `CHANGELOG.md:37`: `availableParallelism() − 1` (CI 3 → 4 como teto; host 32 threads 31 → 4) |

## Pendências

Nenhuma — A1, M1 e S1 estão fechados em `ef69d28`. Observações não-bloqueantes (sem card):

- O comentário do `.npmrc` mantém o literal `min-release-age` (necessário para documentar a chave). Se no futuro alguém **remover** a chave `min-release-age=7` mantendo o comentário, a branch 1 da regra (textual) volta a ficar silenciosa; a branch 2 (valor < 7) continua armada enquanto a chave existir — por isso o controle negativo desta rodada. Ao mexer na chave, ajustar o comentário junto.
- Com o npm global antigo 11.6.2 (PATH deste host) o arquivo gera **dois** `npm warn Unknown project config` (um por chave, não um só) — cosmeticamente diferente do "apenas `npm warn Unknown project config`" da doc; o efeito é o documentado (chave ignorada). Não é achado.

## LGPD

| # | Item | Resultado | Evidência / motivo |
| :--- | :--- | :--- | :--- |
| 1 | Base legal e finalidade | `N/A` | Nenhum tratamento de dado pessoal novo: o range só altera workflow, `.npmrc` e documentação |
| 2 | Minimização | `N/A` | Nenhum campo coletado ou alterado |
| 3 | PII em logs/URLs | `OK` | O range não adiciona log nem URL; a saída da suíte usa e-mail mascarado (`w***@estudemarxismo.test`, TLD `.test`) de testes pré-existentes; probes do revisor rodaram contra registry público e diretórios descartáveis em `scratch`, sem dado pessoal |
| 4 | Dado de menor | `N/A` | `N/A — sem dado de menor no ecossistema` |
| 5 | Retenção e descarte | `N/A` | Nenhum dado novo; nada a reter ou descartar |
| 6 | Direitos do titular | `N/A` | Nenhum dado de titular tocado |
| 7 | Fixtures e ambientes não-produção | `OK` | Nenhuma fixture nova; o range não usa dado real |

## STRIDE

`N/A — risco baixo (triagem sem SIM)`: o range não muda autenticação, PII/menor, contrato cross-repo, dinheiro nem migração. Ameaças de supply-chain/CI consideradas e endereçadas: `.npmrc` agora adota `min-release-age=7` (CWE-829 / A08:2021) com a regra Semgrep legitimamente satisfeita; workflow sem mudança de permissões, actions seguem pinadas por SHA; nenhum segredo novo — Gitleaks limpo em range (2 commits) e árvore. STRIDE completo não se aplica.

## Checklist de release / GATE 2

- [x] `verdict: APROVADO` em rodada 2 sobre o head `ef69d28` (range `579a4a5..ef69d28`).
- [x] Range congelado em SHAs completos e checks determinísticos colados (`ef69d28`).
- [x] Checks determinísticos sem `FAIL` (tests, lint, semgrep, trivy, gitleaks) — reexecutados pelo @sec.
- [x] LGPD (7 itens) preenchida; STRIDE `N/A — risco baixo` justificado.
- [x] CI do PR #160 verde em `ef69d28` (6/6).
- [x] A1, M1 e S1 fechados com prova própria (§Fechados).
- [x] **GATE 2 autorizado** para o range `579a4a5..ef69d28` (merge squash pelo PO/`@maestro`). Qualquer commit novo no PR depois de `ef69d28` invalida este veredito.
