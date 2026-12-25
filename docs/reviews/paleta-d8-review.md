---
feature: paleta-d8
issue: "#200"
pr: "#202"
range: 66f05c66278b3a9438f62ccad28dc5558bc14273..705e55d6a3a8260043db5eea35d341f7c95bd453
head: 705e55d6a3a8260043db5eea35d341f7c95bd453
reviewed_at: 2026-12-24T23:10:00-03:00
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
fechados: []
---

# Review — paleta-d8 (D8: o CMS adota a paleta v2.3.0 do site)

- **Spec:** `docs/design-system/README.md §8` (D8 é decisão de design system registrada no doc; não há `docs/specs/` própria). Critérios: §8.3 (mapa), §8.4 (itens 1–12 e 14), §8.5 (aceite), §8.6 (riscos), §7.1 (contraste).
- **Issue:** `#200` (`Closes #200` no PR) · **PR:** `#202` (`main` ← `feat/issue-200-paleta-d8`, head `705e55d`)
- **Range congelado:** `66f05c66278b3a9438f62ccad28dc5558bc14273..705e55d6a3a8260043db5eea35d341f7c95bd453` (**1 commit**, 25 arquivos, +374/−86; `merge-base(origin/main, 705e55d) = 66f05c6`; `parent(705e55d) = 66f05c6`). A `main` andou para `f808573` (#201, docs-only em `docs/specs/` e `docs/ux/`) — não toca código nem altera o diff revisado.
- **Revisor:** @sec · **Rodada:** 1 · **Data:** 24/12/2026
- **Veredito:** **APROVADO** para o range `66f05c6..705e55d`. Abertos: **0 `[BLOQUEANTE]`**, **0 `[ALTO]`**, **0 `[MÉDIO]`**, **0 `[SUGESTÃO]`**.
- **Estado do PR no veredito:** head `705e55d6a3a8260043db5eea35d341f7c95bd453`, OPEN, `MERGEABLE`/`BLOCKED` (bloqueado só pelo check obrigatório `GATE 2 — parecer @sec`), **0 reviews**; CI: **6/6 técnicos `success`** no mesmo `head_sha` e `GATE 2 — parecer @sec` `failure` **por design** (o parecer ainda não está na `main`; este PR docs-only o entrega). O PR **não** foi mergeado por este parecer.

## Resumo executivo

- **O que o PR entrega (D8 — §8.4 itens 1–12 e 14; item 13 fora do escopo, D8-R3):**
  - **`apps/web/src/index.css` (itens 1–10):** cabeçalho `v2.2.1 → v2.3.0` citando `docs/design-system/README.md §8.3` (`:11-14`); `:root` = mapa §8.3 com os 11 tokens de cor, `--on-accent: #faf6ef` (novo), sombras na tinta `rgb(25 25 24 / …)` e `--border-control: #898884` (derivada declarada, `:16-40`); `.preview-theme-papel` (`:73-85`) e `.preview-theme-sepia` (`:101-113`) iguais a `.paper`/`.sepia` do site; `.preview-theme-escuro` (`:87-98`) **não alterado** (já idêntico ao `.dark`); anel de foco `rgb(158 21 38 / 0.14)` (`:139-143`); estado inválido em `--state-error`/`--state-error-soft`/`--state-error-strong` (`:35-37`, `:145-155`, mesmos valores literais antigos); segmentado marcado `rgb(158 21 38 / 0.2)` (`:192`); thumb do switch `var(--surface-pure)` (`:304`); `.mdx-chip-termo` em `var(--accent-hover)` e hover `rgb(158 21 38 / .16/.35)` (`:502-520`).
  - **TSX (itens 11–12):** `ConnectionsGraph.tsx` sem hex de marca (`:169,184,221,263` → `var(--accent)`/`var(--bg-paper)`); **25** `text-white` sobre accent/destrutivos → `text-[var(--on-accent)]` em 14 arquivos. O §8.4 contava 23; o PR também troca `ReviewThread.tsx:276` e `ReviewWorkspace.tsx:423` (mesmo padrão) — sem isso a varredura "zero `text-white`" do teste novo falharia.
  - **Dois hex de `#fff` fora da lista do §8.4, exigidos pelo critério §8.5.1 (zero branco puro):** `MdxPreview.tsx:130` `'#FFFFFF'` → `var(--pv-bg)` (contraste do "?" selecionado no tema escuro sobe de 3,36:1 para 5,71:1; papel 7,24:1; sépia 6,80:1) e `TimelineIsotypePreview.tsx:96,142` `var(--surface-pure, #fff)` → `var(--surface-pure)` (o fallback nunca era usado).
  - **Teste anti-drift `apps/web/tests/design-tokens.test.ts` (11 casos):** zero `#fff`/`#ffffff` varrendo todo `apps/web/src` (`:142-153`); `:root` = mapa §8.3 (`:155-164`); `--pv-*` dos 3 temas = tabela §8.3 (`:165-170`); contraste WCAG 2.x **calculado do próprio CSS** — 9 pares do `:root`, 7 pares × 3 temas do preview, borda de controle ≥ 3:1 nas duas superfícies e hover > repouso (`:171-219`); zero `text-white` + ≥ 23 usos de `--on-accent` (`:220-235`); `ConnectionsGraph` em tokens (`:236-244`); itens 1, 6–10 e 7 (`:245-275`).
  - **Bump D5 minor `0.13.0 → 0.14.0`:** `package.json` (raiz), `apps/api/package.json`, `apps/web/package.json`, `package-lock.json` (só as 4 linhas de versão) e 7 literais de `apps/api/tests/version.test.ts`; `CHANGELOG.md` `[Unreleased] → Alterado`. **Fora do escopo:** item 13 (cores semânticas por tela; ~36 pontos → D8-R3) e a sincronização de `docs/design-system/README.md` (pipeline: `@documentador` após o parecer).
- **Verificação independente (reproduzida por mim):** head `705e55d` em worktree limpo do card pai (`git status` = 0 linhas) — suíte **103 arquivos / 876 testes** exit 0; foco `design-tokens.test.ts` **11/11**; **RED pré-fix** reproduzido (worktree scratch em `66f05c6` + teste do head: **9 failed / 2 passed**, pelos motivos certos); **3 mutações reversas** testadas por mim (todas vermelhas); lint 0 erros / 43 warnings (baseline `66f05c6` = 43, **0 novo**); typecheck api+web+e2e; `lint:md` 90 arquivos / 0 issues; `check:exports-doc` 610 exports (inalterado, sem export novo); build + bundle **458,16 kB bruto / 132,83 kB gzip** (orçamento 460/140; folga 1,84 kB) · CSS 70,78 kB; `npm audit --audit-level=high` exit 0 (2 moderate, abaixo do corte); **Gitleaks 8.30.1 no range** (1 commit) sem leaks; **Semgrep 1.190.0** em 19 arquivos `.ts/.tsx` do diff, 0 erros, 1 finding WARNING/LOW em teste (FP, ver §Observações); **CI 6/6 técnicos `success`** no `head_sha=705e55d`.
- **Contraste recalculado por mim (fórmula WCAG 2.x, hex do `index.css` do head):** `--ink`/`--bg-paper` **15,70** · `--ink-secondary`/`--bg-paper` **6,47** · `--ink-muted` **5,14** (papel) / **5,52** (elevado) / **4,74** (subtle) · `--accent` **7,24** (papel) / **7,77** (elevado) · `--on-accent`/`--accent` **7,53** e / `--accent-hover` **10,19** · `--on-accent` sobre destrutivos: red-700 **6,01**, red-800 **7,71**, rose-700 **5,83**, rose-800 **7,44**, emerald-700 **5,09**, emerald-800 **7,13**, ink **16,33** · `--border-control` **3,40** (elevado) / **3,17** (papel) e hover **6,94** > repouso · preview: papel `bg/accent` **7,24**, escuro **5,71** (antes `#fff`/`#e85d75` = **3,36**, corrigido), sépia **6,80**; `ink`/`bg` e `muted`/`bg` dos 3 temas ≥ 5,14. `color-mix(in srgb, #585751 70%, #fafafa)` = `#898884` (confere com a derivação declarada).
- **Espelho do site conferido valor a valor:** tokens do `.paper`/`.dark`/`.sepia` em `estudemarxismo-site/src/styles/global.css` (`origin/main` @ `b81d5f4`, linhas 16-40 / 103-135 / 148-178) = tabela §8.3 e blocos `--pv-*` do head; `--state-error` `#b91c1c` = `--color-error` do tema Papel do site.
- **Escopo cirúrgico:** 25 arquivos, todos no tema D8 (19 de `apps/web/src` — CSS/`className`/`style`/SVG fill-stroke —, 1 teste novo, 4 arquivos de versão/lockfile, 1 `CHANGELOG.md`); **nenhum** componente, prop, contrato, rota ou lógica alterado (todos os hunks TSX são string de classe, um `style.color` e dois `fill`/`stroke` SVG); zero arquivo em `apps/api/src`, zero dependência nova (lockfile só com linhas de versão); nada removido silenciosamente.
- **Rastreabilidade (regras do PO):** Issue `#200` no commit (`feat(web): … D8 (#200)`) e no PR (`Closes #200`); Issue `#200` com **roteiro de validação manual** e **Accuracy Score 95/100** no comentário de handoff do `@dev`; `CHANGELOG.md` em `[Unreleased]`; bump minor conforme D5. Pré-requisito de processo do GATE 2: sync de `docs/design-system/README.md` pelo `@documentador` (pipeline `@dev → @sec → @documentador → GATE 2`) — ver §Pendências.

## Checks determinísticos

Ambiente: Windows 11 · Node v26.15.1 · npm 11.6.2 (binário do host; CI usa Node 24/26). Checks do head rodados no worktree do card pai (`t_c03468c8/repo`, `705e55d`, `git status` = 0 linhas, `rev-parse HEAD` = `705e55d6a3a82`, árvore do commit `705e55d`). RED/mutações em worktrees scratch próprios (`d8-base` em `66f05c6`, `d8-head-mut` em `705e55d`) com `node_modules` por junction do worktree do head (mesmo `package.json`/lockfile). Worktree do parecer (`docs/reviews-paleta-d8`) criado de `origin/main` (`f808573`) com `npm ci` (`NODE_AUTH_TOKEN`).

| Check | Comando · versão | Saída (exit · contagem) | SHA |
| :--- | :--- | :--- | :--- |
| Testes (suíte) | `VITEST_MAX_WORKERS=4 npm test` · vitest 4.1.12 | exit 0 · **103 arquivos / 876 testes** (42,55 s) | `705e55d` |
| Testes (anti-drift) | `npx vitest run apps/web/tests/design-tokens.test.ts` | exit 0 · **1 arquivo / 11 testes** (269 ms) | `705e55d` |
| RED pré-fix | `npx vitest run apps/web/tests/design-tokens.test.ts` com `apps/web/src` de `66f05c6` + teste do head (worktree scratch) | **9 failed / 2 passed (11)** — `#FFFFFF` em `index.css:296`; `--bg-paper` `#faf6ef`; `--pv-*` v2.2.1; 25 `text-white`; `#C41E3A`/`#FAF6EF` no grafo; cabeçalho sem `v2.3.0`; anel sem `158 21 38`; `--state-error` ausente | `66f05c6` (src) |
| Mutações reversas (3 amostras minhas) | head + mutação pontual em `index.css` (worktree scratch; restaurado com `git checkout`) | `--border-control`→`#c8c8c2`: **2 failed / 9 passed**; `--on-accent`→`#9e1526`: **2 failed / 9 passed**; `--pv-accent` sépia→`#b31b34`: **1 failed / 10 passed** — todas pelo motivo esperado (`git status` final = 0) | `705e55d` |
| Lint | `npm run lint` · eslint 9.39.x | exit 0 · **0 erros · 43 warnings** (baseline `66f05c6` = 43; 0 novo) | `705e55d` |
| Typecheck | `npm run typecheck` + `npm run typecheck:e2e` · tsc 5.9.3 | exit 0 (api, web, e2e) | `705e55d` |
| Markdown | `npm run lint:md` · markdownlint-cli2 0.24.2 | exit 0 · 90 arquivos · 0 issues | `705e55d` |
| TSDoc dos exports | `npm run check:exports-doc` | exit 0 · **610 exports** · 89 arquivos (sem export novo) | `705e55d` |
| Build / Bundle | `npm run build` + `npm run check:bundle` | exit 0 · **458,16 kB bruto / 132,83 kB gzip** (orçamento 460/140; folga 1,84 kB) · 21 chunks lazy · CSS 70,78 kB | `705e55d` |
| `npm audit` | `npm audit --audit-level=high` | exit 0 · 2 moderate (abaixo do corte `high`; sem dependência nova) | `705e55d` |
| Gitleaks (range) | `gitleaks detect --config .gitleaks.toml --log-opts=66f05c6..705e55d --redact --no-banner --exit-code 1` · gitleaks 8.30.1 | exit 0 · **1 commit** · no leaks found | `705e55d` |
| Semgrep (arquivos do diff) | `semgrep scan --config p/default --config p/secrets --config p/owasp-top-ten --config p/typescript --json <19 arquivos .ts/.tsx do diff>` · semgrep 1.190.0 | exit 0 · 0 erros · **1 finding WARNING/LOW** (`detect-non-literal-regexp` em `tests/design-tokens.test.ts:51`; FP — `new RegExp` com seletor constante escapado, sem entrada externa) · 19 paths | `705e55d` |
| CI no head (técnicos 6/6) | `gh api repos/estudemarxismo/cms/commits/705e55d…/check-runs` | **success** nos 6 com `head_sha=705e55d`: Supply-chain, Lint, Typecheck, Unit & Build (`159830493658`) · Gitleaks (`159830493260`) · Semgrep (`159830493176`) · Autodoc (`159830493637`) · E2E editorial + axe (`159830493173`) · Trivy fs (`159830492768`). **GATE 2 — parecer @sec** (`159830492913`) `failure` **por design** (parecer ainda ausente na `main`) | `705e55d` |
| Trivy (local) | — | **não repetido**: Docker daemon desligado no host e `trivy` não instalado; `package.json`/`package-lock.json` só com linhas de versão no range (sem delta de dependência). Evidência = job `159830492768` **success** no mesmo head | `705e55d` |

## Rodadas

### Rodada 1 — 2026-12-24 — `APROVADO` · 0 `[BLOQUEANTE]` · 0 `[ALTO]` · 0 `[MÉDIO]` · 0 `[SUGESTÃO]`

**Nenhum achado nesta rodada.** Conformidade ao §8.4 (itens 1–12 e 14; item 13 ausente) e ao §8.5:

| Item §8.4 | Verificado | Evidência (`Arquivo:linha` no head) |
| :-: | :--- | :--- |
| 1 | Cabeçalho `v2.3.0` cita `docs/design-system/README.md §8.3`; sem `v2.2.1` | `apps/web/src/index.css:11-14`; teste `design-tokens.test.ts:245-250` |
| 2 | `:root` = mapa §8.3 (11 tokens + `--on-accent` + sombras na tinta `25 25 24`); `--border-control` `#898884` = `color-mix(70% #585751, #fafafa)` recalculado | `index.css:16-40`; teste `:155-164` |
| 3 | `.preview-theme-papel` = `.paper` do site (`#f2f2f0`/`#fafafa`/`#191918`/`#67665f`/`#c8c8c2`/`#9e1526`/`rgb(158 21 38 / 0.08)`) | `index.css:73-85`; site `src/styles/global.css:16-40` |
| 4 | `.preview-theme-escuro` **não alterado**; valores = `.dark` do site | sem hunk em `index.css:87-98`; site `global.css:103-135` |
| 5 | `.preview-theme-sepia` = `.sepia` do site (`#fbf5e6`/`#f4ebd6`/`#2c241b`/`#635647`/`#dfd3ba`/`#a81831`/`rgb(168 24 49 / 0.09)`) | `index.css:101-113`; site `global.css:148-178` |
| 6 | Anel de foco do `.cms-input`: `rgb(158 21 38 / 0.14)` | `index.css:139-143` |
| 7 | Estado inválido: `--state-error`/`--state-error-soft`/`--state-error-strong` (`#b91c1c`/`#fef2f2`/`#991b1b`, mesmos literais antigos) | `index.css:35-37`, `:145-155`; teste `:266-275` |
| 8 | Segmentado marcado: `rgb(158 21 38 / 0.2)` | `index.css:187-193` |
| 9 | Thumb do switch: `var(--surface-pure)` | `index.css:299-307` |
| 10 | `.mdx-chip-termo`: `var(--accent-hover)`; hover `rgb(158 21 38 / .16)` e `/.35)` | `index.css:502-520` |
| 11 | `ConnectionsGraph` sem hex de marca; `var(--accent)`/`var(--bg-paper)` nos 4 pontos | `ConnectionsGraph.tsx:169,184,221,263`; teste `:236-244` |
| 12 | **25** `text-white` → `text-[var(--on-accent)]` em 14 arquivos (inclui `ReviewThread.tsx:276` e `ReviewWorkspace.tsx:423`, ausentes do inventário de 23) | grep head: 0 `text-white`, 25 `text-[var(--on-accent)]`; teste `:220-235` |
| 13 | **Não implementado** (fora do escopo, D8-R3) — nenhuma migração de `red-*`/`rose-*`/`amber-*`/`sky-*`/`emerald-*` por tela; só os 3 tokens de erro exigidos pelo item 7 | diff do range; §1.5 do doc segue como dívida |
| 14 | `apps/web/tests/a11y.test.tsx` intocado; suíte e e2e (axe) verdes | arquivo fora do diff; 103/876; job E2E `success` |

Critérios §8.5 (aceite):

| # | Critério | Resultado | Evidência |
| :-: | :--- | :--- | :--- |
| 1 | `grep -ri "#ffffff\|#fff\b" apps/web/src` → zero | **PASS** | grep no head = 0; teste (a) varre todos os arquivos de `apps/web/src` |
| 2 | 3 temas do preview = tabela §8.3 | **PASS** | comparação valor a valor com `estudemarxismo-site` (`b81d5f4`) e teste (b) |
| 3 | Pares do §7.1 recalculados ≥ 4,5:1 (texto) / ≥ 3:1 (controle) | **PASS** | tabela acima; teste (c) calcula do CSS do head |
| 4 | `lint` + `typecheck` + `test` + `build` + `lint:md` verdes | **PASS** | §Checks determinísticos |
| 5 | E2E `editorial-flow.spec.ts` (axe) continua verde | **PASS** | job `E2E editorial (Playwright + axe-core)` `159830493173` `success` no head |
| 6 | Diff restrito a cor — nenhum componente/prop/contrato alterado | **PASS** | todos os hunks TSX = `className`/`style.color`/`fill`/`stroke`; sem lógica/assinatura; 0 arquivo em `apps/api/src` |

**Prova por comportamento (não só leitura):** o teste novo lê o `index.css` real, extrai os tokens e calcula a luminância WCAG — não compara constantes consigo mesmo. Contra o `src` da base (`66f05c6`) falha **9 de 11** pelos motivos certos; três mutações reversas que testei (borda de controle afrouxada, `--on-accent` igual ao accent, `--pv-accent` sépia antigo) voltam a deixá-lo vermelho.

## Fechados

Nenhum — não há achado de rodada anterior (rodada 1); `fechados: []`.

## Pendências

**Nenhuma pendência de achado aberta** (0 `[MÉDIO]`, 0 `[SUGESTÃO]`).

Pré-requisitos de processo (não são achados; dono e ordem definidos pelo pipeline `docs/reviews/README.md` e `AGENTS.md` §2):

1. **`@documentador` — sincronizar `docs/design-system/README.md`** depois deste parecer e antes do GATE 2: frontmatter `decisao_d8`; §1.1–§1.6 (valores e refs `index.css:linha` deslocados); status do §8; §8.4 item 12 (**23 → 25 ocorrências**, citar `ReviewThread.tsx:276` e `ReviewWorkspace.tsx:423`); §10 P-1 e P-7. É o único ponto que este PR de código não podia fechar (o doc é do `@ui-ux`/`@documentador`).
2. **GATE 2 do PR #202:** após o merge deste PR docs-only, o check `GATE 2 — parecer @sec` (contexto obrigatório do ruleset `protege-main`) precisa ser re-disparado no **mesmo head** `705e55d` (ex.: `gh run rerun 51703566537`, ou evento `labeled`/`edited` no PR) para o script ler o parecer já na `origin/main`.
3. **D8-R3 (item 13 do §8.4):** continua fora do escopo por decisão do desenho (§8.6) — precisa de card próprio (`@dev`) para a migração das cores semânticas por tela (~36 pontos). Não é achado deste range.

## LGPD

| # | Item | Resultado | Evidência / motivo do N/A |
| :--- | :--- | :--- | :--- |
| 1 | Base legal e finalidade | `N/A` | Sem tratamento novo de dado pessoal — o PR muda tokens de cor, classes utilitárias, versão e teste; nenhum campo, coleta ou finalidade. |
| 2 | Minimização | `N/A` | Nenhum campo novo coletado/armazenado. |
| 3 | PII em logs/URLs | `OK` | Nenhum log/URL/mensagem novo; o diff não tem string de PII; `gitleaks` no range sem leaks; sem `dangerouslySetInnerHTML`; nenhum valor dinâmico novo. |
| 4 | Dado de menor | `N/A` | `sem dado de menor no ecossistema`. |
| 5 | Retenção e descarte | `N/A` | Nenhum dado novo persistido. |
| 6 | Direitos do titular | `N/A` | Sem novo titular/dado pessoal no escopo. |
| 7 | Fixtures e ambientes não-produção | `OK` | O único arquivo de teste novo (`apps/web/tests/design-tokens.test.ts`) lê o CSS local e calcula contraste; sem fixtures, rede ou e-mail/dado real. |

## STRIDE

`N/A — risco baixo`. O range não toca autenticação, autorização, papéis, sessão, PII, dado de menor, contrato cross-repo, dinheiro nem migração — é cor (CSS/classes/SVG), teste anti-drift de tokens e bump de versão. Sem nova entrada de usuário, sem nova rota/rede, sem novo log. A única expressão dinâmica nova é um `RegExp` de teste montado a partir de seletor constante e escapado (`design-tokens.test.ts:51`), sem dado externo.

## Observações (não são achados)

- **§8.4 item 12 está desatualizado (23 → 25):** o inventário do doc não listava `ReviewThread.tsx:276` e `ReviewWorkspace.tsx:423` (mesmo padrão `bg-[var(--accent)] … text-white`). O PR troca os 25 e o teste passa a proibir `text-white` em `apps/web/src`; a correção do texto do doc entra no sync do `@documentador` (§Pendências 1).
- **`MdxPreview.tsx:130` e `TimelineIsotypePreview.tsx:96,142` não estavam listados no §8.4**, mas o critério §8.5.1 (zero `#fff`/`#ffffff`) os alcança: `#FFFFFF` → `var(--pv-bg)` e remoção do fallback `#fff`. Só cor; no escuro o contraste do "?" selecionado sobe de 3,36:1 para 5,71:1. O `var(--pv-bg)` como `on-accent` do preview evita criar um 8º `--pv-*` fora da tabela §8.3 — decisão consciente, travada pelo teste (pares `bg/accent` ≥ 4,5:1 nos 3 temas).
- **`--state-error*` antes do item 13:** entraram só os 3 tokens que o estado inválido do input consome (`#b91c1c` = `--color-error` do tema Papel do site, `#fef2f2`, `#991b1b`); não há `--state-success/warning/info` nem migração de classes por tela. Consistente com o item 7 e com a separação do D8-R3.
- **Hex pré-existentes fora do §8.4 (declarados no PR; intocados):** `ConnectionsGraph.tsx` `#0C6B58`/`#1E40AF` (categorias), `#D8CFC2` (grade), `#1A1918` (tinta/aresta); `App.tsx:1051` `text-[#FAF6EF]` sobre `--ink`; `TimelineIsotypePreview.tsx:378-379`; `ToastProvider.tsx` `#F4FBF6`/`#FEF4F4`; `WebmasterNavigationPanel.tsx:568` fallback `#4b5563`. Nenhum foi introduzido por este range; ficam para item 13/limpeza de DS.
- **`.cms-switch` em repouso (pré-existente, fora dos pares do §7.1):** thumb `#fafafa` sobre trilho `#e9e9e5` ≈ 1,2:1 e borda `--border-strong` `#a9a9a2` sobre `#fafafa` ≈ 2,3:1 (antes ≈ 1,1 e 1,7 — o D8 **melhora**, mas segue abaixo de 3:1 se a borda for o único limite). O controle tem `role="switch"`, `aria-checked` e rótulo visível ("Exibir Original"); o estado marcado é accent (7,7:1). Não alterado além do thumb já previsto no item 9; candidato a entrar na pendência de a11y P-5/§7.5 (`@ui-ux`/`@dev`), não é achado deste range.
- **Semgrep WARNING/LOW em teste:** `javascript.lang.security.audit.detect-non-literal-regexp` em `tests/design-tokens.test.ts:51` — `new RegExp` montado com o seletor constante da tabela do teste, escapado (`replace(/[.*+?^${}()|[\]\\]/g, '\\$&')`) e sem entrada externa; FP, sem impacto. O job de CI (`fail-on ERROR`) passou.
- **Trivy local não repetido:** Docker daemon desligado no host e `trivy` não instalado; no range o lockfile só muda linhas de versão (sem delta de dependência). Evidência = job `Trivy (fs)` `159830492768` `success` no mesmo head.
- **Docs do processo:** `AGENTS.md` §3 ainda lista 6 checks obrigatórios (omite `GATE 2 — parecer @sec`, que já está em `required_status_checks` do ruleset `protege-main`; conferido por API em 24/12/2026) — fora do escopo deste PR; registrado para o `@documentador`/`@infra` não deixar o texto divergir do ruleset.

## Referências

- PR `estudemarxismo/cms#202` · Issue `#200` · branch `feat/issue-200-paleta-d8` · card `t_c03468c8` (dev) · card `t_1132d43f` (este review).
- `docs/design-system/README.md` §7.1, §8.2–§8.6 · `docs/reviews/README.md` · `docs/reviews/TEMPLATE.md` · `AGENTS.md` §2–§3.
- Site (fonte de marca): `estudemarxismo-site/src/styles/global.css:16-40` (`.paper`), `:103-135` (`.dark`), `:148-178` (`.sepia`), `origin/main` @ `b81d5f4`.
