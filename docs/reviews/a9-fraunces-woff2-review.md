---
feature: a9-fraunces-woff2
issue: "#198"
pr: "#209"
range: aa54cbf2cea258ed5270d980c81bd4109f9763ab..49ccd7e2632a5704b3a133c297dc0d7e2de85846
head: 49ccd7e2632a5704b3a133c297dc0d7e2de85846
reviewed_at: 2026-12-25T09:05:00-03:00
verdict: APROVADO
rounds: 1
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
  - achado: "A9 [SUGESTÃO] (parecer redesign-shell-dashboard-review.md, rodada 2, PR #206) — 2 WOFF2 órfãos do Fraunces servidos em dist/fonts sem @font-face em fonts.css"
    commit: 49ccd7e2632a5704b3a133c297dc0d7e2de85846
    teste: "apps/web/tests/font-assets.test.ts (2 casos: public/fonts ↔ url(/fonts/…) de fonts.css nos dois sentidos; RED no base aa54cbf, GREEN no head 49ccd7e, 3 probes de mutação) + npm run build sem fraunces em dist/fonts (19 woff2)"
---

# Review — a9-fraunces-woff2 (remoção dos WOFF2 órfãos do Fraunces + anti-drift dos assets de fonte)

- **Spec:** `N/A` — follow-up de achado (`chore`); AGENTS.md §3 dispensa spec para alteração trivial. É o achado **A9** (`[SUGESTÃO]`, P5) do parecer `docs/reviews/redesign-shell-dashboard-review.md` (rodada 2, PR #206).
- **Issue:** `#198` (issue do redesign-shell-dashboard; fechada no merge do #206) · **PR:** `#209` (`main` ← `fix/a9-fraunces-woff2-t_9199fd50`, head `49ccd7e`) · **Card:** `t_9199fd50`
- **Range congelado:** `aa54cbf2cea258ed5270d980c81bd4109f9763ab..49ccd7e2632a5704b3a133c297dc0d7e2de85846` (**1 commit**, **5 arquivos**, +61/−1; `merge-base(origin/main, 49ccd7e) = aa54cbf = origin/main`; parent de `49ccd7e` = `aa54cbf`).
- **Revisor:** @sec · **Rodada:** 1 · **Data:** 25/12/2026
- **Veredito:** **APROVADO** para o range `aa54cbf..49ccd7e`. Abertos: **0 `[BLOQUEANTE]`**, **0 `[ALTO]`**, **0 `[MÉDIO]`**, **0 `[SUGESTÃO]`**. Fecha o achado **A9** (`[SUGESTÃO]`, P5) do parecer `docs/reviews/redesign-shell-dashboard-review.md`.
- **Estado do PR no veredito:** head `49ccd7e2632a5704b3a133c297dc0d7e2de85846`, OPEN, `MERGEABLE`/`BLOCKED` (só pelo check obrigatório `GATE 2 — parecer @sec`), labels `[]`; CI: **6 checks técnicos `success`** no mesmo `head_sha` + `GATE 2 — parecer @sec` `failure` **por design** (o parecer ainda não está na `main`; este arquivo o entrega por PR docs-only). O PR **não** foi mergeado por este parecer.

## Resumo executivo

- **O que o PR entrega (A9):** remove os dois WOFF2 que ficaram órfãos depois que a U4 trocou `--font-display` de `Fraunces` para `Archivo` (`apps/web/src/fonts.css` já não tinha `@font-face` para eles): `apps/web/public/fonts/fraunces-latin-normal-400-700.woff2` (67 380 B) e `apps/web/public/fonts/fraunces-latin-ext-normal-400-700.woff2` (59 472 B) — **126 852 B** que o build copiava para `dist/fonts/` e servia sem referência em CSS. Ajusta também, conforme a nota do @sec no card, o comentário pré-existente de `apps/web/src/index.css:413` que ainda citava `Fraunces` (a regra usa `var(--font-serif)`, Source Serif 4) e adiciona o teste anti-drift `apps/web/tests/font-assets.test.ts` (2 casos, nos dois sentidos), além da linha em `CHANGELOG.md` (`[Unreleased]` → `Alterado`).
- **Verificação independente (reproduzida por mim):** worktree `rev-209` em `49ccd7e` (`git status --short` = 0 linhas) e `rev-209-base` em `aa54cbf`, ambos com `node_modules` do lock de `aa54cbf` (o range não toca `package.json` nem `package-lock.json` — `git diff --stat aa54cbf..49ccd7e -- package.json package-lock.json` vazio). Teste novo: **2 passed** no head; copiado para o base `aa54cbf`, **1 failed / 1 passed** com `orphans = ["fraunces-latin-ext-normal-400-700.woff2","fraunces-latin-normal-400-700.woff2"]` (RED pelo motivo certo). **3 probes de mutação** (órfão novo → RED; `@font-face` apontando para arquivo ausente → RED; `url()` dentro de comentário CSS → GREEN), com `fonts.css` restaurado byte a byte (`sha256 4fba6af1…` antes = depois). Suíte completa **110 arquivos / 925 testes**; E2E **7 passed**; lint **0 erros / 46 warnings** (baseline); typecheck + typecheck:e2e exit 0; `lint:md` **90 arquivos / 0 issues**; `check:exports-doc` **633/633**; build head = `dist/fonts` **19 woff2** (base = **21**, os 2 Fraunces a menos) e `check:bundle` **453,35 kB bruto / 133,59 kB gzip** — **idêntico** ao base (fontes não entram no payload JS).
- **Segurança/qualidade:** diff sem código de runtime — só deleção de 2 binários estáticos, 1 linha de comentário CSS, 1 arquivo de teste e 1 parágrafo de CHANGELOG. **Sem segredo/PII** (`gitleaks` no range: 1 commit, ~3,21 KB, no leaks found; grep de PII no diff: 0 linhas). Semgrep 0 resultados; Trivy (CI no head) pass com guard fail-closed (`lang-pkgs: 1`, SBOM com 96 componentes); `npm audit --audit-level=high` exit 0 (2 moderate pré-existentes de `typedoc`→`minimatch`). Acessibilidade: nenhuma fonte ainda referenciada foi tocada (`archivo-latin-normal-400-900.woff2` sha256 `e3a28ead…` igual a `aa54cbf`); o E2E com axe passou.
- **Escopo cirúrgico:** 5 arquivos, todos do A9: 2 deleções, o comentário **autorizado na nota do @sec no card `t_9199fd50`**, o teste anti-drift (item "Opcional" do card) e a linha do CHANGELOG. Nenhum arquivo fora do pedido; nada removido silenciosamente; `package.json`/lockfile/.github intocados.
- **Protocolo de deleção (AGENTS.md §5.5):** pedido registrado no card `t_9199fd50` (criado pelo @sec com a ressalva "Remoção pede OK do PO"), liberado pelo @maestro depois do GATE 2 da #198; backup local em `C:/Users/pspon/backups/cms-198-fonts-fraunces-20261225/` com sha256 **idêntico** aos blobs de `aa54cbf` (`latin 46072044…` = blob `901ceb23…`; `latin-ext bf67426d…` = blob `f24cf0d0…`); reversível por `git revert`.

## Decisão e critério

`APROVADO` exige zero `[BLOQUEANTE]`, zero `[ALTO]` e **checks sem `FAIL`** (`docs/reviews/README.md`) — atendido no head `49ccd7e`: `bloqueante: 0`, `alto: 0`, `tests/lint/semgrep/trivy/gitleaks = PASS` (comandos colados em §Checks determinísticos), LGPD preenchida (com `N/A` explícito) e STRIDE `N/A — risco baixo`.

**Rubrica de severidade usada neste parecer:** `[ALTO]` = quebra de gate determinístico obrigatório no head, quebra de critério de aceite do card ou condição de segurança (alcance remoto, exposição de dado pessoal, quebra de fronteira de confiança); `[MÉDIO]` = exige precondição e não expõe dado pessoal; `[SUGESTÃO]` = sem impacto demonstrado de segurança/gate. Nenhum achado nesta rodada.

## Checks determinísticos

Ambiente: Windows 11 · Node **v26.15.1** · npm **11.6.2** (binário do host; o CI usa Node 24 do `.node-version` → npm 11.21.3) · vitest **4.1.12** · eslint **9.39.5** · tsc **5.9.3** · Playwright **1.66.0** · semgrep **1.190.0** · gitleaks **8.30.1** · trivy **0.77.0** (só no CI — binário ausente no host e Docker daemon desligado). Worktrees meus em `cache/scratch/`: `rev-209` (detached em `49ccd7e`), `rev-209-base` (detached em `aa54cbf`) e `rev-209-docs` (branch do PR deste parecer, empilhado em `origin/docs/reviews-mdxpreview-contrast-a8`). `node_modules` por symlink ao install do lock de `aa54cbf` (o range não muda `package.json`/`package-lock.json`; `git diff --stat aa54cbf..49ccd7e -- package.json package-lock.json` = vazio; sha256 de `package.json` e `package-lock.json` idênticos entre `aa54cbf` e `49ccd7e`).

| Check | Comando · versão | Saída (exit · contagem) | SHA |
| :--- | :--- | :--- | :--- |
| Escopo do diff | `git diff --name-status aa54cbf..49ccd7e` · `git diff --stat aa54cbf..49ccd7e` | exit 0 · **5 arquivos**: `M CHANGELOG.md` (+4), `D` `fraunces-latin-ext-normal-400-700.woff2`, `D` `fraunces-latin-normal-400-700.woff2`, `M apps/web/src/index.css` (+1/−1, comment), `A apps/web/tests/font-assets.test.ts` (+56) · +61/−1 · 1 commit, sem merge | `49ccd7e` |
| Range e merge-base | `git rev-parse aa54cbf 49ccd7e` · `git merge-base origin/main 49ccd7e` | `aa54cbf2cea258ed5270d980c81bd4109f9763ab`..`49ccd7e2632a5704b3a133c297dc0d7e2de85846` · merge-base = `aa54cbf` = `origin/main` · parent = `aa54cbf` | `49ccd7e` |
| Referências aos woff2 removidos | `git grep -in fraunces 49ccd7e` (fora de `docs/` e `CHANGELOG.md`) · `git grep -n "url(/fonts" 49ccd7e` | `apps/web/src` + `apps/web/index.html` + `apps/web/tests` → **0 linhas**; fora de `docs/` só o `CHANGELOG.md`; `url(/fonts/…)` só em `apps/web/src/fonts.css` (19 linhas `src:`), mais o próprio teste | `49ccd7e` |
| Inventário de fontes (probe) | `node -e` (lê `fonts.css` sem comentários e `readdirSync` de `public/fonts`) | exit 0 · `urls 19 · unique 19 · disk 19 · unique 19` · `@font-face`: Archivo 1 · Source Serif 4 4 · IBM Plex Sans 8 · IBM Plex Mono 6 · `orphans []` · `missing []` | `49ccd7e` |
| Teste anti-drift (head) | `npx vitest run apps/web/tests/font-assets.test.ts` · vitest 4.1.12 | exit 0 · **2 passed (2)** · 195 ms | `49ccd7e` |
| Teste anti-drift (RED no base) | mesmo teste copiado para o worktree de `aa54cbf` (`git show 49ccd7e:… > apps/web/tests/font-assets.test.ts`) | exit 1 · **1 failed / 1 passed** — `expected [ …(2) ] to deeply equal []` com `fraunces-latin-ext-normal-400-700.woff2` e `fraunces-latin-normal-400-700.woff2` | `aa54cbf` |
| Mutação — asset órfão | `cp archivo-latin-normal-400-900.woff2 orphan-probe-000.woff2` → teste → `rm` do probe | exit 1 · `expected [ 'orphan-probe-000.woff2' ] to deeply equal []`; probe removido; `git status --short` = 0 linhas | árvore de teste |
| Mutação — `@font-face` sem arquivo | linha `@font-face` fictícia com `url(/fonts/nao-existe-000-normal-400.woff2)` em `fonts.css` → teste → `git checkout --` | exit 1 · `expected [ 'nao-existe-000-normal-400.woff2' ] to deeply equal []`; `fonts.css` restaurado: sha256 `4fba6af1…` antes = depois | árvore de teste |
| Mutação — `url()` comentado não conta | `/* probe: url(/fonts/comentado-000.woff2) */` em `fonts.css` → teste → `git checkout --` | exit 0 · **2 passed** (o `stripCssComments` remove o comentário); `fonts.css` restaurado (`4fba6af1…`) | árvore de teste |
| Testes (unit) | `VITEST_MAX_WORKERS=4 npm test` · vitest 4.1.12 | exit 0 · **110 arquivos / 925 testes** (50,58 s) — +1 arquivo / +2 testes vs `aa54cbf` (109/923) | `49ccd7e` |
| E2E (Playwright + axe) | `npm run test:e2e` · Playwright 1.66.0 | exit 0 · **7 passed** (26,5 s) — portas 3000/5173 livres no host; `git status --short` = 0 linhas depois | `49ccd7e` |
| Lint | `npm run lint` · eslint 9.39.5 | exit 0 · **0 erros · 46 warnings** (baseline) | `49ccd7e` |
| Typecheck | `npm run typecheck` + `npm run typecheck:e2e` · tsc 5.9.3 | exit 0 (api + web + e2e) | `49ccd7e` |
| Markdown | `npm run lint:md` · markdownlint-cli2 0.24.2 (markdownlint 0.42.2) | exit 0 · **90 arquivos · 0 issues** | `49ccd7e` |
| TSDoc dos exports | `npm run check:exports-doc` | exit 0 · **633/633 exports** · 92 arquivos | `49ccd7e` |
| Build (head) | `npm run build` · vite | exit 0 · `apps/web/dist/fonts/` = **19 woff2**, grep `fraunces` = 0 · `archivo-latin-normal-400-900.woff2` sha256 `e3a28ead…` | `49ccd7e` |
| Build (base) | `npm run build` no worktree de `aa54cbf` | exit 0 · `dist/fonts/` = **21 woff2** (19 + 2 `fraunces-*`) → delta = −2 arquivos / −126 852 B | `aa54cbf` |
| Bundle | `npm run check:bundle` (head e base) | exit 0 · **453,35 kB bruto / 133,59 kB gzip** nos dois (orçamento 460/140; folga 6,65 kB) — inalterado | `49ccd7e` |
| `npm audit` | `npm audit --audit-level=high` | exit 0 · **2 moderate** pré-existentes (`typedoc`→`minimatch`); nenhuma dependência nova (pacotes idênticos a `aa54cbf`) | `49ccd7e` |
| Semgrep | `semgrep scan --json --metrics=off --config p/default --config p/secrets --config p/owasp-top-ten --config p/typescript --baseline-commit aa54cbf .` · 1.190.0 | exit 0 · paths escaneados **2** (`apps/web/src/index.css`, `CHANGELOG.md`) · **0 resultados** · probe direto no arquivo novo (`--config p/default --config p/secrets --config p/typescript apps/web/tests/font-assets.test.ts`) → 1 path, **0 resultados** | `49ccd7e` |
| Trivy | CI job `Trivy (fs — vuln,secret,misconfig · fail CRITICAL/HIGH)` — run [51777226473](https://github.com/estudemarxismo/cms/actions/runs/51777226473) (job 160068075870) · trivy 0.77.0 pinado por versão + sha256 + guard fail-closed | **pass** no head `49ccd7e` · guard: `Targets de pacote (lang-pkgs): 1 · componentes no SBOM: 96` · (local não rodei: binário trivy ausente no host e Docker daemon desligado; lockfile idêntico a `aa54cbf`, 0 dependência nova) | `49ccd7e` |
| Gitleaks (range) | `gitleaks detect --config .gitleaks.toml --log-opts=aa54cbf..49ccd7e --redact --no-banner --exit-code 1` · 8.30.1 | exit 0 · **1 commit** · ~3,21 KB · **no leaks found** (o range não tem commit de merge a varrer) | `49ccd7e` |
| CI no head | `gh api repos/estudemarxismo/cms/commits/49ccd7e…/check-runs`; `gh pr checks 209` | **6 success** com `head_sha=49ccd7e`: `Supply-chain, Lint, Typecheck, Unit & Build` · `E2E editorial (Playwright + axe-core)` · `Autodoc (TypeDoc + baseline)` · `Semgrep (SAST — fail-on ERROR)` · `Gitleaks (secret scan)` · `Trivy (fs …)`; **`GATE 2 — parecer @sec` failure** (2 check-runs, ambos antes deste parecer: "Sem parecer APROVADO cobrindo este head" — esperado) | `49ccd7e` |
| Estado do PR | `gh pr view 209 --json headRefOid,state,mergeable,mergeStateStatus,labels` | head `49ccd7e2632…`, OPEN, `MERGEABLE`/`BLOCKED` (só GATE 2), labels `[]` | `49ccd7e` |
| Protocolo de deleção | `sha256sum` backup local vs `git cat-file blob aa54cbf:<path>` · `git rev-parse aa54cbf:<path>` | backup `C:/Users/pspon/backups/cms-198-fonts-fraunces-20261225/`: latin `46072044…` = blob `901ceb23…`; latin-ext `bf67426d…` = blob `f24cf0d0…`; pedido no card `t_9199fd50`; reversível por `git revert` | `aa54cbf` |

## Rodadas

### Rodada 1 — 2026-12-25 — `APROVADO` · 0 `[BLOQUEANTE]` · 0 `[ALTO]` · 0 `[MÉDIO]` · 0 `[SUGESTÃO]`

**Nenhum achado nesta rodada.** Conformidade com o card `t_9199fd50` (A9) e com a linha A9/P5 do parecer `redesign-shell-dashboard-review.md`:

| Critério de aceite (card) | Resultado | Evidência |
| :--- | :-: | :--- |
| Remover os 2 woff2 não referenciados em `apps/web/public/fonts` | ✅ | `git ls-tree --name-only 49ccd7e apps/web/public/fonts/` = **19** `.woff2`, nenhum `fraunces-*`; `git diff --name-status aa54cbf..49ccd7e` = 2 `D` |
| `npm run build` ok; `dist` sem os arquivos | ✅ | build exit 0; `dist/fonts/` = **19 woff2** (base 21), grep `fraunces` = 0 |
| Opcional: teste/checagem anti-drift de que todo woff2 em `public/fonts` é referenciado por `fonts.css` | ✅ feito nos **dois sentidos** | `apps/web/tests/font-assets.test.ts` (2 casos); RED no base `aa54cbf`; 3 probes de mutação (tabela §Checks) |
| Nota do @sec no card: comentário de `apps/web/src/index.css:413` citando `Fraunces` | ✅ (1 linha, comment-only) | diff de `index.css` = `-… Source Serif 4 + Fraunces */` / `+… Source Serif 4 */`; regra `font-family: var(--font-serif)` intocada |
| Escopo cirúrgico — só o follow-up | ✅ | 5 arquivos, todos do A9; `git diff --name-only aa54cbf..49ccd7e` fora de `apps/web/public/fonts`, `apps/web/src/index.css`, `apps/web/tests/font-assets.test.ts` e `CHANGELOG.md` = vazio |
| Fontes efetivamente usadas seguem servidas (Archivo, Source Serif 4, IBM Plex Sans, IBM Plex Mono) | ✅ | probe: `url(/fonts/…)` 19 = arquivos 19; famílias 1 + 4 + 8 + 6; nenhum `woff2` removido além dos 2 Fraunces (só 2 `D` no diff) |
| Bundling não regrediu | ✅ | `check:bundle` **453,35 kB / 133,59 kB** no head e no base (fontes não entram no payload JS); `dist/fonts` perde 126 852 B |
| Deleção confirmada/backup (AGENTS §5.5) | ✅ | backup local com sha256 idêntico aos blobs de `aa54cbf`; blobs no histórico (`901ceb23…`, `f24cf0d0…`); pedido no card; `git revert` restaura |
| Gates determinísticos verdes no head | ✅ | CI **6/6** técnicos `success` no head `49ccd7e` + checks locais (tabela §Checks) |
| Rastreabilidade (issue no commit/PR, roteiro manual, Accuracy Score) | ✅ | commit `chore(web): … (#198)`; PR com `Refs #198`, roteiro manual de 6 passos e `Accuracy Score: 96/100` |

**Antes → depois (A9):**

| Item | `origin/main` (`aa54cbf`) | head `49ccd7e` |
| :--- | :--- | :--- |
| `apps/web/public/fonts/fraunces-latin-normal-400-700.woff2` | presente (67 380 B) | removido |
| `apps/web/public/fonts/fraunces-latin-ext-normal-400-700.woff2` | presente (59 472 B) | removido |
| `apps/web/dist/fonts/` (build) | 21 woff2 (2 `fraunces-*` servidos sem CSS) | **19 woff2**, 0 `fraunces-*` |
| `apps/web/src/index.css:413` (comentário) | `… Source Serif 4 + Fraunces */` | `… Source Serif 4 */` |
| Anti-drift `public/fonts` ↔ `fonts.css` | inexistente | `apps/web/tests/font-assets.test.ts` (2 casos, 2 sentidos; RED em `aa54cbf`) |
| Payload inicial JS | 453,35 kB / 133,59 kB | 453,35 kB / 133,59 kB (inalterado) |

**Avaliação do teste anti-drift (qualidade do teste):** as duas asserções comparam conjuntos reais (`expect(orphans).toEqual([])` e `expect(missing).toEqual([])`), não texto-fonte; `stripCssComments` impede que um `url()` comentado conte como referência (probe provou); `fontsOnDisk()` ordena para saída estável (determinismo). O teste cobre exatamente as 4 famílias e os 19 arquivos de `apps/web/src/fonts.css` (Archivo 1 · Source Serif 4 4 · IBM Plex Sans 8 · IBM Plex Mono 6) — inclusive os `@font-face` de `Source Serif 4` usados por `--font-serif`. `cp` do teste para o base `aa54cbf` falha pelos 2 arquivos certos. Observação (não-achado): o invariante é restrito a `apps/web/src/fonts.css` e a `.woff2` — hoje o repo tem um único CSS de fontes (`git grep "url(/fonts"` = só `fonts.css`) e só `.woff2` no diretório, então a cobertura é completa para o estado atual.

## Fechados

| Achado | Commit | Teste / evidência |
| :--- | :--- | :--- |
| A9 `[SUGESTÃO]` — 2 WOFF2 órfãos do Fraunces servidos em `dist/fonts` sem `@font-face` em `fonts.css` (parecer `redesign-shell-dashboard-review.md`, rodada 2, PR #206) | `49ccd7e2632a5704b3a133c297dc0d7e2de85846` | `apps/web/tests/font-assets.test.ts` (2 casos, `public/fonts` ↔ `url(/fonts/…)` de `fonts.css` nos dois sentidos; RED no base `aa54cbf`, GREEN no head, 3 probes de mutação) + `npm run build` sem `fraunces-*` em `dist/fonts` (19 woff2) |

## Pendências

**Nenhuma pendência de achado aberta** (0 `[MÉDIO]`, 0 `[SUGESTÃO]`).

Notas de processo (não são achados; sem efeito no veredito):

1. **Re-disparo do GATE 2 no #209:** depois do merge do PR docs-only deste parecer, reexecutar o check no mesmo SHA (ex.: `gh run rerun` do run do `GATE 2 — parecer @sec` do PR #209, ou evento `edited`/`labeled` no PR) — o script (`scripts/check-gate2-review.mjs`) lê o parecer da `origin/main` e casa `pr: "#209"` + `head: 49ccd7e…`. Dry-run local do parser sobre este commit incluso em §Verificação do gate.
2. **PR docs-only empilhado:** este parecer foi aberto sobre o commit mais recente de parecer empilhado (`origin/docs/reviews-mdxpreview-contrast-a8`, que por sua vez contém `docs/reviews-lockfile-emnapi-review.md`) para evitar conflito de linha no índice `docs/reviews/README.md`; enquanto os PRs irmãos não são mergeados, o diff do PR deste parecer mostra os arquivos deles também (todos em `docs/**`, dentro da allowlist do GATE 2). Se um irmão mergear antes e o `README.md` conflitar, resolver mantendo as linhas da `main` + a linha deste parecer.
3. **Sem issue própria / sem `Closes #N`:** a issue do feature (`#198`) foi fechada pelo merge do #206; o commit cita `(#198)`, o PR cita `Refs #198` e o card é `t_9199fd50` — rastreabilidade preservada; `chore` dispensa spec (AGENTS.md §3).
4. **Trivy sem execução local:** binário ausente no host e Docker daemon desligado; a evidência é o job do CI no head `49ccd7e` (run 51777226473), com guard fail-closed (`lang-pkgs: 1`, SBOM 96 componentes). O range não altera lockfile/manifestos.
5. **`npm ci` não rodado de novo:** `node_modules` reaproveitado por symlink do install do lock de `aa54cbf`, que é byte-idêntico ao de `49ccd7e` (`package.json`/`package-lock.json` com sha256 iguais); nenhum pacote mudou no range.

## Verificação do gate (dry-run do parser)

`node scripts/check-gate2-review.mjs --repo estudemarxismo/cms --pr 209 --base aa54cbf2cea258ed5270d980c81bd4109f9763ab --head 49ccd7e2632a5704b3a133c297dc0d7e2de85846 --author opedropontes --mode report --target HEAD` rodado no worktree deste parecer (com o commit deste arquivo): resultado registrado no handoff do card `t_2bd26839` — esperado `PASS` (`parecer APROVADO localizado — docs/reviews/a9-fraunces-woff2-review.md (head 49ccd7e2632a = head do PR)`).

## LGPD

| # | Item | Resultado | Evidência / motivo do N/A |
| :--- | :--- | :--- | :--- |
| 1 | Base legal e finalidade | `N/A — sem tratamento novo` | o range só remove 2 binários de fonte órfãos, ajusta 1 comentário CSS, adiciona 1 teste e 1 parágrafo de CHANGELOG; nenhum dado pessoal é coletado, lido ou exposto |
| 2 | Minimização | `N/A` | idem — nenhum campo/dado novo; o teste lê apenas nomes de arquivo de `public/fonts` |
| 3 | PII em logs/URLs | `OK` | o diff não toca código de log, URL ou resposta HTTP; grep de PII no diff (cpf, cnpj, email, e-mail, token, secret) = **0 linhas**; `gitleaks` no range = no leaks found |
| 4 | Dado de menor | `N/A` | sem dado de menor no ecossistema |
| 5 | Retenção e descarte | `N/A` | nenhum armazenamento novo; a remoção descarta 2 assets órfãos do bundle e os blobs seguem no histórico do git + backup local (`C:/Users/pspon/backups/cms-198-fonts-fraunces-20261225/`) |
| 6 | Direitos do titular | `N/A` | nenhum cadastro/tratamento novo |
| 7 | Fixtures e ambientes não-produção | `OK` | nenhuma fixture nova com dado pessoal; o teste novo só usa nomes de arquivo estáticos; o E2E usa DB próprio (`e2e/.artifacts/cms-e2e.db`) e usuários `@estudemarxismo.test` (não alterados no range) |

## STRIDE

`N/A — risco baixo` (triagem 5×false declarada no PR: não muda auth/sessão, não trata PII/menor, não muda contrato cross-repo, não mexe em dinheiro, não tem migração; `risco_efetivo: baixo`).

Nota de supply-chain/acessibilidade (fora do STRIDE): a deleção reduz a superfície servida (2 arquivos estáticos órfãos a menos em `dist/fonts`, −126 852 B); nenhuma fonte ainda referenciada foi alterada (`archivo-latin-normal-400-900.woff2` sha256 `e3a28ead…` idêntico a `aa54cbf`; os 17 demais woff2 não aparecem no diff); `check:bundle` inalterado; E2E com axe-core 7/7.
