---
feature: webmaster-reorganizacao
issue: "#153"
pr: "#157"
range: aadeadec5dc1fc7b22ec9249dd3910dbfae01713..85a422b8fc9aa05910e7a35a07d3341e27c06617
head: 85a422b8fc9aa05910e7a35a07d3341e27c06617
reviewed_at: 2026-12-20T15:25:00-03:00
verdict: APROVADO
rounds: 3
findings:
  bloqueante: 0
  alto: 0
  medio: 0
  sugestao: 4
checks:
  tests: PASS
  lint: PASS
  semgrep: PASS
  trivy: PASS
  gitleaks: PASS
fechados:
  - achado: "R2-1 [MÉDIO] foco cai em body depois de Tentar de novo"
    commit: 7e9a562
    teste: apps/web/tests/tab-error-boundary.test.tsx
  - achado: "R2-2 [MÉDIO] evidência de WCAG 2.2 fora do jsdom + registro dos critérios manuais"
    commit: 72d262a
    teste: e2e/editorial-flow.spec.ts
  - achado: "R2-3 [MÉDIO] sem saída na UI para chunk 404 pós-deploy"
    commit: d85f774
    teste: apps/web/tests/tab-error-boundary.test.tsx
  - achado: "N-1 [SUGESTÃO] log mínimo e mensagem chunk × render no boundary"
    commit: c1f5eba
    teste: apps/web/tests/tab-error-boundary.test.tsx
  - achado: "N-2 [SUGESTÃO] default fail-closed de canManage nos 5 painéis"
    commit: 8a4c0e3
    teste: apps/web/tests/webmaster-categories.test.tsx
  - achado: "N-3 [SUGESTÃO] comentário de ordem do B3"
    commit: be0112f
    teste: apps/web/tests/webmaster-tabs.test.tsx
  - achado: "N-4 [SUGESTÃO] spec §3.2 cita teste removido"
    commit: acc91b1
    teste: docs/specs/webmaster-reorganizacao.md
  - achado: "N-5 [SUGESTÃO] orçamento do payload inicial (folga 0,51 kB)"
    commit: e014458
    teste: scripts/check-bundle-budget.mjs
  - achado: "N-6 [SUGESTÃO] @example nas interfaces de props"
    commit: 5502332
    teste: apps/web/src/components/TabErrorBoundary.tsx
  - achado: "M3 [MÉDIO] (processo) GATE 1 na main"
    commit: 423f777
    teste: docs/specs/webmaster-reorganizacao.md
---

# Review — webmaster-reorganizacao (Área do Webmaster em abas)

- **Spec:** `docs/specs/webmaster-reorganizacao.md` · **UX:** `docs/ux/webmaster-reorganizacao.md`
- **Issue:** `#153` · **Branch:** `feat/issue-153-webmaster-reorganizacao` · **PR:** `#157` (base `main`, head `85a422b`)
- **Range congelado (rodada 3):** `aadeadec5dc1fc7b22ec9249dd3910dbfae01713..85a422b8fc9aa05910e7a35a07d3341e27c06617` (21 commits). É o delta de follow-ups do parecer da rodada 2: R2-1 (`0dcb3b4`, `7e9a562`, `885c000`), R2-2 (`72d262a`, `ac0d638`, `cfc46f6`, `99c1125`, `85a422b`), R2-3 (`8440e31`, `d85f774`, `df67064`), N-1 (`6299bac`, `c1f5eba`, `be8001d`), N-2 (`00c0890`, `8a4c0e3`, `df46c48`), N-3 (`be0112f`), N-4 (`acc91b1`), N-5 (`e014458`) e N-6 (`5502332`).
- **Rodada 1:** `e9261624..277df93`, REPROVADO. **Rodada 2:** `e9261624..aadeade`, APROVADO (texto integral em `a3eb55b`, mergeado na `main` via `#158`/`987ec50`).
- **Revisor:** @sec · **Rodada:** 3 (sem `REPROVADO` nas rodadas 1 e 2; circuit breaker não acionado) · **Data:** 20/12/2026
- **Veredito:** **APROVADO** para o escopo de código do range. Abertos: 0 `[BLOQUEANTE]`, 0 `[ALTO]`, 0 `[MÉDIO]`, 4 `[SUGESTÃO]` (N-7 a N-10). Fora do range: 1 `[MÉDIO]` pré-existente (O6).
- **Merge:** este parecer não autoriza o merge. Ele continua dependente do **GATE 2** (autorização do PO). O **GATE 1** agora está na `main` (`423f777`, spec e UX com `status: aprovado`). Qualquer commit novo no PR depois de `85a422b` invalida este veredito.

## Resumo executivo

- **R2-1, R2-2 e R2-3 fechados**, com prova em navegador real no dist do `85a422b` e testes que falham no código de `aadeade`. O foco vai para o `role=tabpanel` da aba depois de "Tentar de novo" (sucesso e falha); o alerta de chunk ganhou "Recarregar a página" e a recarga recupera o painel quando o "deploy novo" volta a servir os assets; a Área do Webmaster (5 abas) é auditada com `wcag22aa` em Chromium real no e2e de CI.
- **N-1 a N-6 fechados.** Log mínimo (`error.name` + rótulo da aba, sem URL/query/PII), mensagem de chunk separada da de render, default `canManage = false` nos 5 painéis sem GET sem permissão, comentário do B3, spec §3.2, orçamento 456 → 460 kB com plano em três lugares e `@example` nas 4 interfaces de props.
- **M3 fechado.** GATE 1 na `main`: `docs/specs/...` e `docs/ux/...` com `status: aprovado` (commit `423f777`, PR `#156`), conferido via `gh api contents?ref=main`.
- **Nada do escopo aprovado em `aadeade` regrediu.** Suíte 781/781 (+8 testes novos, zero removidos), e2e 4/4, lint 41 warnings (= baseline), bundle 456,52 / 460 kB brutos (132,31 / 140 gzip), `docs:check` sem warning novo.
- **Achado novo, fora do range (O6 `[MÉDIO]`, pré-existente).** O `ValidationSummary` tem links de 16 px de altura: com ≥2 itens (ex.: aba Categorias com o catálogo vazio) o axe reprova `target-size` (2.5.8 AA, `serious`, 4 nós). O e2e novo audita só o estado válido (o DB do e2e tem as 6 categorias canônicas com descrição). Componente não foi tocado no range; card `t_71325ba3`.
- **Quatro sugestões novas.** N-7 (o e2e não asserta que `target-size` rodou), N-8 (o 5º painel ficou sem teste direto do default fail-closed), N-9 (justificativa de 2.5.7 diz "N/A", mas `FilesView` tem drag-and-drop com alternativa por botão) e N-10 (sem teste do caminho `cause` de `isChunkLoadError`). Cards `t_c2e93543` e `t_dfa3c102`.

## Decisão e critério

A aprovação exige zero `[BLOQUEANTE]`, zero `[ALTO]` e checks determinísticos verdes. Os três critérios estão atendidos, e os quatro itens `[MÉDIO]` abertos na rodada 2 (R2-1, R2-2, R2-3 e M3) estão fechados com evidência. Não há dado de menor no escopo.

O6 é `[MÉDIO]` e **pré-existente** (fora do diff `aadeade..85a422b`): não reprova a rodada, recebe card próprio e não é contado em `findings` — mesma convenção de O1–O5 na rodada 2. N-7 a N-10 são `[SUGESTÃO]`, com card, e não bloqueiam.

## Checks determinísticos

Ambiente: Windows 11 · Node v26.14.0 (dentro de `engines` `^24.11.0 || ^26.0.0`) · worktree de review `rev-head-r3` (detached) no SHA `85a422b`. O `node_modules` é junction do worktree `rev-head` (rodada 2, `npm ci` em `aadeade`): `git diff aadeade..85a422b -- package.json package-lock.json` é vazio, então o lock é idêntico e a instalação vale para os dois SHAs. Todas as linhas são no SHA `85a422b`.

| Check | Comando · versão | Resultado |
| :--- | :--- | :--- |
| Lint | `npm run lint` · eslint 9.39.5 | exit 0 · **0 erros · 41 warnings** (baseline `e9261624`: 41). Por arquivo: `WebmasterFooterPanel` 17, `WebmasterNavigationPanel` 17, `WebmasterFaqPanel` 17, `AppShell` 54 — iguais ao baseline. `TabErrorBoundary` e os outros painéis sem warning |
| Typecheck | `npm run typecheck` · tsc 5.9.3 | exit 0 (api e web) |
| Typecheck E2E | `npm run typecheck:e2e` | exit 0 |
| Testes | `VITEST_MAX_WORKERS=4 npm run test:coverage` · vitest 4.1.12 | exit 0 · **99/99 arquivos · 781/781 testes** (53,49 s de parede; o campo `tests` do vitest soma 121,61 s em paralelo). lcov: statements 79,80% (8293/10392), branches 71,55% (6458/9025), functions 75,15% (1767/2351), lines 81,60% (7766/9517). O dev reportou 71,54 em branches; 0,01 pp é agregação |
| Build | `npm run build` · vite 8.4.4 | exit 0 (342 ms) |
| Bundle (U4) | `npm run check:bundle` | exit 0 · **456,52 kB bruto / 132,31 kB gzip** · orçamento 460 / 140 · **folga 3,48 kB** · 4 chunks iniciais, 21 chunks lazy (780,49 kB), CSS 70,28 kB |
| TSDoc dos exports | `npm run check:exports-doc` | exit 0 · 599 exports · 88 arquivos |
| Markdown | `npm run lint:md` · markdownlint-cli2 0.24.2 | exit 0 · 71 arquivos · 0 issues |
| Autodoc | `npm run docs:build` + `npm run docs:check` · typedoc 0.28.20 | exit 0 · 4 warnings, todos no baseline ("4 no baseline, 4 no código") |
| Gitleaks (range) | `gitleaks detect --log-opts=aadeade..85a422b --redact --no-banner --exit-code 1` · gitleaks 8.30.1 | exit 0 · **21 commits** · no leaks found |
| Semgrep | CI, run `50660741798`, job "Semgrep (SAST — fail-on ERROR)" | **PASS no CI no SHA `85a422b`** (`head_sha` confirmado via API). Sem binário local nesta sessão (como na rodada 2). O delta não toca `apps/api/src` |
| Trivy | CI, run `50660741798`, job "Trivy (fs — vuln,secret,misconfig · fail CRITICAL/HIGH)" | **PASS no CI no SHA `85a422b`**. Sem binário local. `package.json`/`package-lock.json` inalterados no range → superfície de dependência idêntica à de `aadeade` |
| CI remoto | `gh pr checks 157` + API dos runs | **6/6 success no SHA `85a422b`**: run `50660741775` (Supply-chain/Lint/Typecheck/Unit & Build, Autodoc, E2E editorial) e run `50660741798` (Gitleaks, Semgrep, Trivy) |
| E2E Playwright | `npx playwright test` · Playwright 1.66.0, Chromium 160.0.8195.19 | exit 0 · **4/4** (26,0 s), incluindo o caso novo "a11y (axe-core): Área do Webmaster (5 abas) com WCAG 2.2 AA em navegador real" (6,8 s). Rodado com portas 3100/5273 porque a 3000 está ocupada por um processo `node` do host; `e2e/paths.ts` e `apps/web/vite.config.ts` alterados só no worktree de review e restaurados (`git status` vazio) |
| RED/GREEN independente | testes do head contra o código de `aadeade` (`git archive` + junction de `node_modules`) | **9 failed / 29 passed** em 6 arquivos: 4 casos N-2, 4 casos de `tab-error-boundary` (R2-1, R2-3, N-1 ×2) e B3. No head: 781/781 |
| GATE 1 | `gh api repos/estudemarxismo/cms/contents/docs/specs/webmaster-reorganizacao.md?ref=main` | `status: aprovado` (idem `docs/ux/...`), commit `423f777` (`#156`) |

## Relatório de análise

### Segurança (OWASP / STRIDE)

- **Superfície do delta.** `git diff --name-only aadeade..85a422b` fora de `apps/web/src`, `apps/web/tests`, `docs/`, `e2e/`, `scripts/` e `CHANGELOG.md` é vazio. Nenhum arquivo de `apps/api/src`, workflow, `Dockerfile`, `package.json` ou lock mudou. Sem endpoint, migração, env ou dependência nova.
- **Log (N-1).** `TabErrorBoundary.tsx:115-118` loga só `error.name` (ou `typeof`) e `tabLabel` fixo de `TAB_LABELS`. O teste `tab-error-boundary.test.tsx:114-143` joga um erro com URL + query + token + e-mail sintéticos e prova que nada disso chega ao log (`SEGREDO`, `wm=`, `usuario@x.test`, `central.estudemarxismo` ausentes). É o único `console.*` novo em `apps/web/src` (grep).
- **Saída de erro.** A tela mostra só `chunkMessage`/`renderMessage` fixos (`TabErrorBoundary.tsx:140` e `:148`); nenhum `error.message` ou stack vai ao DOM.
- **Classificação de erro.** `isChunkLoadError` (`:54-68`) percorre até 4 elos de `cause` e testa `name === 'ChunkLoadError'` ou regex na mensagem; só escolhe qual texto fixo exibir. Não faz request nem decide autorização.
- **Recarga (R2-3).** `handleReload` (`:129-131`) chama `window.location.reload()` sem parâmetro, só por clique. Sem open redirect: a URL não é reconstruída com dado de entrada.
- **RBAC (N-2).** Default `canManage = false` em `WebmasterCategoriesPanel.tsx:40`, `WebmasterFaqPanel.tsx:45`, `WebmasterFooterPanel.tsx:80`, `WebmasterMaintenancePanel.tsx:241` e `WebmasterNavigationPanel.tsx:37`, com `if (!canManage) return null` (`:150`, `:222`, `:272`, `:286`, `:201`) e guarda do efeito antes do `load()` (`:73`, `:84`, `:127`, `:278`, `:74`). O container repassa a prop (`WebmasterTabs.tsx:107` e `:288`) e o `App` também (`App.tsx:1302`). Como antes, `App.tsx:1282` só monta a seção com `canManageWebmaster`.
- **Deep-link `?wm`.** Só TSDoc em `useWebmasterDeepLink.ts`; a lógica (gate precede o parse, allowlist de 5 slugs) está inalterada.
- **Dois botões no alerta.** Sem `tabindex` novo, mesma caixa flex (`:149-164`), `type="button"`. O foco do teclado percorre "Tentar de novo" → "Recarregar a página". Nenhum laço automático: 1 request por clique de retry (probe B: `hitsAfterFirstFailure` 1 → `hitsAfterFirstRetry` 2).
- **STRIDE.** N/A — risco baixo (ver Triagem).

### Robustez e concorrência

- **Foco no retry (R2-1).** `handleRetry` (`TabErrorBoundary.tsx:121-126`) captura o `[role="tabpanel"]` ancestral via `closest` antes de chamar `onRetry()` e agenda `panel?.focus()` no callback do `setState({ failed: false })`, isto é, depois do commit. Probes no Chromium: A (retry com sucesso) `focusAfterRetry = div#wm-panel-footer[role=tabpanel]`; B (retry falha de novo) idem; C (deep-link `?wm=footer`, retry com sucesso) idem. O `tabpanel` tem nome acessível por `aria-labelledby="wm-tab-footer"` (`WebmasterTabs.tsx:331-343`), então o leitor de tela anuncia "Rodapé, painel".
- **Corrida do B3.** O assert do retry passou a ancorar no `data-testid="wm-tab-load-error"` (`webmaster-tabs.test.tsx:177`), não em `role="alert"`: o `ValidationSummary` do painel do Rodapé também tem `role="alert"` e monta em microtasks depois do GET. O foco no sucesso é assertado em `:179` (`expect(footerTabpanel).toHaveFocus()`).
- **Recarga pós-deploy (R2-3).** Probe B: com o chunk sempre 404 o retry volta a falhar (`hitsAfterFirstRetry = 2`) e o alerta permanece. Em seguida o "novo deploy" é simulado (assets voltam a responder): o clique em "Recarregar a página" navega o documento (`docHits` 2 → 3), a URL mantém `/?wm=footer` (`replaceState`), o painel monta e o boundary não volta (`boundaryAlertAfterReload = 0`).
- **Erro de render × chunk (N-1).** `getDerivedStateFromError` é puro e classifica por forma do erro; `componentDidCatch` não altera estado nem engole a exceção. `isChunkLoadError` percorre até 4 elos de `cause` (`TabErrorBoundary.tsx:56-66`), mas os testes só exercitam erro de chunk direto (`Loading chunk …`); o caminho `cause` embrulhada não tem caso dedicado (N-10). Os formatos "dynamically imported module" (Chrome/Firefox) e "Importing a module script failed" (Safari) estão no regex, medidos no Chromium da rodada 2 ("Failed to fetch dynamically imported module").
- **Sem escrita, timeouts ou idempotência novos.** Keep-alive (`hidden`) e publicação em andamento inalterados.

### Qualidade dos testes

- **Novos casos (8):** `tab-error-boundary.test.tsx` com 4 — R2-1 foco no tabpanel com retry falhando (`:32-55`), R2-3 botão de recarga na mesma caixa do retry e chamada a `window.location.reload` (`:57-86`, mock restaurado em `finally`), N-1 mensagem de chunk × render (`:88-112`) e N-1 log mínimo com erro "vazado" (`:114-143`); mais 4 casos N-2 (um por painel: `webmaster-categories.test.tsx:155-166`, `-faq:166-177`, `-footer:248-259`, `-navigation:161-172`), todos assertando DOM ausente e `calls: []`.
- **Alterados:** B3 ganhou os dois botões no alerta (`webmaster-tabs.test.tsx:148-149`), `retry.focus()` + `toHaveFocus()` (`:169-170`) e foco no tabpanel no sucesso (`:179`); U7 foi renomeado e comentado para dizer que a tag 2.2 no jsdom não mede 2.5.8 (`:554-563`); comentário de ordem do B3 corrigido (`:129-133`).
- **Não são testes superficiais.** Asserta `document.activeElement` pelo id do tabpanel, o `parentElement` comum dos dois botões, a chamada real ao `reload`, o texto do alerta e a ausência de 4 pedaços da PII sintética no log.
- **RED/GREEN independente:** contra o código de `aadeade`, os 9 casos novos/alterados falham (4 N-2 + 4 do boundary + B3) e 29 passam; no head, 781/781. Nenhum teste foi removido no range: 773 (aadeade) + 8 = 781.
- **Resíduos de fragilidade:** o e2e novo filtra só `violations` e não asserta que `target-size` rodou (N-7); a auditoria cobre só o estado válido — o estado de erro com ≥2 itens de summary tem violação real (O6).

### Aderência ao contrato (UX, spec, AGENTS)

| Contrato | Onde | Situação |
| :--- | :--- | :--- |
| UX §1 item 3: falha isolada + `Tentar de novo` **ou** recarregar (`docs/ux/webmaster-reorganizacao.md:101`) | probe B e `d85f774`/`df67064` | **Atendido.** O texto agora descreve as duas ações e o caso 404 pós-deploy |
| UX §4: microcopy de chunk (`…o editor de …` + 2 botões) e de render (`Falha ao exibir …`) (`:165-166`) | `TabErrorBoundary.tsx:140,148` + testes | **Atendido** |
| Spec §3.2: custo de abrir = 1/5, provado por contagem de GET + bundle (`docs/specs/webmaster-reorganizacao.md:91`) | `acc91b1`; probe A (`hitsBefore: 0`; 1 request ao abrir a aba) | **Atendido** |
| Spec B3 / UX §3: isolamento da falha | B3 + probes A e C | **Atendido** (nav, tablist 5 abas, outra aba abre, alerta persiste ao voltar) |
| N-1: log mínimo e mensagem distinta | `TabErrorBoundary.tsx:115-118,140`; testes; UX/CHANGELOG | **Atendido** |
| N-2: fail-closed nos painéis | 5 painéis + 4 testes diretos | **Atendido** (teste direto do 5º painel → N-8) |
| N-5: orçamento 456 → 460 com plano | `scripts/check-bundle-budget.mjs:21-29,51-53`; `docs/arquitetura-cms.md:600-621`; `CHANGELOG.md:37` | **Atendido.** Medido 456,52 / 132,31; folga 3,48 kB |
| N-6: `@example` nas interfaces de props | `TabErrorBoundary.tsx:6-19`; `WebmasterTabs.tsx:163-168`; `useWebmasterDeepLink.ts:7-16`; `WebmasterTabs.tsx:14-19` | **Atendido.** Os 4 exemplos são fiéis ao uso real (props, `ToastProvider` no `WebmasterTabs`, 5 campos do contexto, slug literal) |
| AGENTS §4: categoria `Alterado` no CHANGELOG | `CHANGELOG.md:37` | **Atendido.** Alegação de WCAG qualificada (jsdom × navegador real) |
| GATE 1 (`status: aprovado` na `main`) | `423f777` (`#156`); `gh api contents?ref=main` | **Atendido** |

### Performance

- Bundle: 456,52 kB brutos (vs. 455,49 em `aadeade`; +1,03 kB pelo boundary com foco, recarga, mensagem de render e log) e 132,31 kB gzip; orçamento 460 / 140 com **3,48 kB** de folga. Nenhum chunk novo; 21 chunks lazy (780,49 kB) preservados.
- Abrir a seção continua sem baixar editor: probe A `hitsBefore = 0` do chunk do Rodapé; o primeiro request só ocorre ao clicar na aba. `check:bundle` confirma o boundary no chunk inicial (por desenho) e os 4 painéis lazy fora dele.
- Nenhuma consulta N+1 nova; nenhum laço de retry automático.

### Acessibilidade (medida por mim em navegador real, `85a422b`)

- Chromium 160.0.8195.19 via Playwright 1.66.0, viewport 1280×900, `apps/web/dist` do head, axe-core 4.14.1 com `wcag2a, wcag2aa, wcag21a, wcag21aa, wcag22aa`.
- **5 abas no estado válido** (probe `probe-categories-axe.mjs`, 6 categorias canônicas com descrição): **0 violations** em todas; `target-size` em `passes` nas 5. `incomplete`: 1 `label-content-name-mismatch` no switch `maintenance-toggle` da aba Modo manutenção (pré-existente; incomplete não é violation) e 1 `color-contrast` no link do shell dentro do Rodapé (já observado na rodada 2, fora do escopo).
- **Estado de erro** (chunk 404, alerta com os dois botões): **0 violations, 0 incomplete**; `color-contrast` e `target-size` em `passes` (probe B).
- **Foco:** R2-1 fechado; o `tabpanel` tem `tabIndex=0` e nome via `aria-labelledby`.
- **E2E de CI:** o caso novo (`e2e/editorial-flow.spec.ts:362-406`) faz login pelo e-mail fixture `qa.webmaster@estudemarxismo.test`, abre a seção, audita Modo manutenção e depois as 4 abas lazy (cada uma no estado visível) e reprova `serious`/`critical`. Passou local (4/4) e no CI.
- **O6 (fora do range):** com ≥2 itens no `ValidationSummary` (ex.: Categorias vazia → 7 itens), os links de 16 px falham `target-size` (4 nós, `serious`). Detalhe em "Fora do range".
- **Não verificado:** leitor de tela real (NVDA/JAWS/VoiceOver); zoom de 200% em navegador real; Firefox e WebKit; mobile 320 px não re-medido nesta rodada (medido na rodada 1; o range não altera classes responsivas das abas).

## Achados da rodada 3

| # | Sev | Local | Sugestão | Evidência | Card |
| :--- | :--- | :--- | :--- | :--- | :--- |
| N-7 | `[SUGESTÃO]` | `e2e/editorial-flow.spec.ts:376-390` | O e2e novo filtra só `violations` (`serious`/`critical`); se uma versão futura do axe remapear `wcag22aa`, a auditoria vira vácuo em silêncio (o modo de falha do U7 no jsdom). Assertar que a regra rodou: `results.passes.map((p) => p.id)` contém `target-size` | Probe no dist do head: `passes` contém `target-size` nas 5 abas (estado válido) | `t_c2e93543` |
| N-8 | `[SUGESTÃO]` | `WebmasterMaintenancePanel.tsx:241,278`; `apps/web/tests/` | O fix N-2 chegou aos 5 painéis, mas só 4 têm o caso direto "sem `canManage` não renderiza e não faz GET". O painel de manutenção não tem teste direto; a mutação reversa só é pega pelos outros 4 | `grep WebmasterMaintenancePanel apps/web/tests` não retorna nada; os 4 testes existem (`-categories:155`, `-faq:166`, `-footer:248`, `-navigation:161`) | `t_dfa3c102` |
| N-9 | `[SUGESTÃO]` | `docs/arquitetura-cms.md:646-647`; `apps/web/src/components/FilesView.tsx:226-231` | O registro de 2.5.7 diz "**N/A** — não há `draggable`/`onDragStart`". Existe arrastar-e-soltar de upload (`onDragOver`/`onDragLeave`/`onDrop`); o critério **é atendido** porque há alternativa sem arrastar (botão `Enviar arquivo` + `input type="file"`, `:191`). Trocar para "conforme com alternativa" | Leitura de `FilesView.tsx:186-238`; grep sem `draggable`/`onDragStart` é verdadeiro, mas incompleto | `t_dfa3c102` |
| N-10 | `[SUGESTÃO]` | `TabErrorBoundary.tsx:54-68`; `apps/web/tests/tab-error-boundary.test.tsx` | A cadeia `cause` (até 4 elos) é percorrida no código, mas os testes só usam erro de chunk direto. Adicionar caso com erro embrulhado (`new Error('wrapper', { cause: new Error('Failed to fetch dynamically imported module') })`) esperando a mensagem de chunk, e um `TypeError` embrulhado esperando a de render | Leitura dos testes: `CHUNK_ERROR` e o erro do B3 são diretos, sem `cause` | `t_dfa3c102` |

### Fora do range (não entram no veredito)

| # | Sev | Local | Achado | Evidência | Card |
| :--- | :--- | :--- | :--- | :--- | :--- |
| O6 | `[MÉDIO]` (pré-existente) | `apps/web/src/components/forms/ValidationSummary.tsx:57-79` | Com **≥2 itens**, os links do summary (`inline-flex`, `text-xs`, `ul.space-y-1`) têm 16 px de altura e 4 px de vão: axe `target-size` (2.5.8 AA) reprova com impacto `serious`. O componente não foi tocado no range; o e2e novo audita só o estado válido (o DB do e2e tem as 6 categorias canônicas com descrição, medido em `e2e/.artifacts/cms-e2e.db`) | Probe `probe-categories-axe.mjs`, abas Categorias: vazio → 7 itens, violation `target-size` `serious` 4 nós, `a[href$="#category-issue-1"]` "Target has insufficient size (532.6px by 16px, should be at least 24px by 24px). Safe clickable space has a diameter of 23.8px". 1 item isolado → 0 violações (exceção de espaçamento); seed válido → 0 violações | `t_71325ba3` |
| O1 | `[MÉDIO]` (pré-existente) | `/api/webmaster/*` | Leituras sem `requireRole` — **resolvido na `main`** por `25b0c02` (`#159`, escopo de leitura autenticada + teste de matriz). Fora deste veredito | `git log origin/main` | — |
| O2, O3 | flake e `.npmrc` (Semgrep MEDIUM) | `test:coverage` sem W=4 e `.npmrc` sem `min-release-age` | Fora do range | `t_9fe1208b` | `t_9fe1208b` |
| O4, O5 | falso positivo e INFO pré-existente | Semgrep em `deploy-cms.yml:49` e `alert.ts:104` | n/a | n/a | n/a |

## Fechados nesta rodada

| Item | Sev original | Commits (subject, conferido por `git log --grep` no range) | Evidência |
| :--- | :--- | :--- | :--- |
| R2-1 | `[MÉDIO]` | `0dcb3b4 test(R2-1) … (RED)`, `7e9a562 fix(R2-1): devolve o foco ao tabpanel da aba depois de Tentar de novo`, `885c000 test(R2-1): ancora o assert do retry no testid do boundary` | RED: `tab-error-boundary` R2-1 e B3 falham em `aadeade`. GREEN: probes A/B/C com `focusAfterRetry = div#wm-panel-footer[role=tabpanel]`; B3 asserta `footerTabpanel` focado no sucesso (`webmaster-tabs.test.tsx:179`); o `tabpanel` é nomeado por `aria-labelledby`. `TabErrorBoundary.tsx:121-126` |
| R2-2 | `[MÉDIO]` | `72d262a test(R2-2): e2e audita a Área do Webmaster com wcag22aa em navegador real`, `ac0d638 test(R2-2): qualifica o U7`, `cfc46f6 docs(R2-2): registra 2.4.11, 2.5.7, 2.5.8, 3.2.6, 3.3.7 e 3.3.8`, `99c1125 docs(R2-2): qualifica a alegação de WCAG 2.2 no CHANGELOG`, `85a422b test(R2-2): localiza o webmaster pelo e-mail fixture na tela de login do e2e` | E2E local 4/4 (caso novo 6,8 s) e CI PASS no head; probe próprio nas 5 abas: 0 violações e `target-size` em `passes`; U7 renomeado/comentado (`webmaster-tabs.test.tsx:554-563`); `docs/arquitetura-cms.md:642-662`; `CHANGELOG.md:37` qualificado. Resíduos N-7 (assert de `passes`) e N-9 (texto 2.5.7) |
| R2-3 | `[MÉDIO]` | `8440e31 test(R2-3) … (RED)`, `d85f774 fix(R2-3): oferece "Recarregar a página" ao lado de Tentar de novo`, `df67064 docs(R2-3): documenta a saída de chunk 404` | RED: caso R2-3 falha em `aadeade`. GREEN: probe B — botão presente; com o "novo deploy" o clique navega (`docHits` 2 → 3), a URL mantém `/?wm=footer`, o painel monta e o alerta não volta. UX `:101` e `:165`, CHANGELOG `:37`. `TabErrorBoundary.tsx:129-131,157-163` |
| N-1 | `[SUGESTÃO]` | `6299bac test(N-1) … (RED)`, `c1f5eba fix(N-1): separa mensagem de chunk da de render e adiciona componentDidCatch com log mínimo`, `be8001d docs(N-1) …` | 2 testes RED→GREEN; `TabErrorBoundary.tsx:54-68,110-118,140`; teste com PII sintética prova ausência de URL/query/e-mail no log; UX `:166`, CHANGELOG `:37` |
| N-2 | `[SUGESTÃO]` | `00c0890 test(N-2) … (RED)`, `8a4c0e3 fix(N-2): default fail-closed de canManage nos 5 painéis e sem GET sem permissão`, `df46c48 docs(N-2) …` | 4 testes N-2 falham em `aadeade` e passam no head; 5 painéis com `canManage = false` e guarda do efeito; `WebmasterTabs.tsx:107,288` e `App.tsx:1302` passam a prop. O 5º painel ficou sem teste direto (N-8) |
| N-3 | `[SUGESTÃO]` | `be0112f docs(N-3): corrige o comentário de ordem do B3` | `webmaster-tabs.test.tsx:129-133` descreve o `vi.doMock` sem hoist e a evidência de ordem (B3 por último e seeds 1, 7, 42), coerente com a medição da rodada 2 |
| N-4 | `[SUGESTÃO]` | `acc91b1 docs(N-4): troca a referência de lazy-code-splitting pela prova de contagem de GET` | `docs/specs/webmaster-reorganizacao.md:91` aponta para a contagem de GET em `webmaster-tabs.test.tsx` + `npm run check:bundle` |
| N-5 | `[SUGESTÃO]` | `e014458 fix(N-5): revê o orçamento do payload inicial para 460 kB bruto e registra o plano` | `scripts/check-bundle-budget.mjs:21-29,51-53` (460 kB, plano de orçamento no cabeçalho); `docs/arquitetura-cms.md:600-621`; `CHANGELOG.md:37`. Medido por mim: 456,52 / 132,31; folga 3,48 kB |
| N-6 | `[SUGESTÃO]` | `5502332 docs(N-6): adiciona @example nas interfaces de props` (+ `@example` de `TabErrorBoundaryProps` no N-1) | `TabErrorBoundary.tsx:6-19`, `WebmasterTabs.tsx:14-19` e `:163-168`, `useWebmasterDeepLink.ts:7-16`; os 4 exemplos conferem com o uso real; `check:exports-doc` 599/88 e `docs:check` sem warning novo |
| M3 | `[MÉDIO]` (processo) | `423f777 docs(webmaster): registra GATE 1 aprovado (status + histórico) (#156)` | `gh api contents?ref=main`: spec e UX com `status: aprovado` |

## Bug reports

Os três bugs da rodada 2 (`BR-1` foco em `body`, `BR-2` sem saída para chunk 404, `BR-3` cegueira do `wcag22aa` no jsdom) estão **fechados** — reexecutados no head:

- **BR-1:** probe `probe-app-chunk-r3.mjs` cenários A, B e C — `focusAfterRetry` = `div#wm-panel-footer[role=tabpanel]` (antes: `body`).
- **BR-2:** probe B — o alerta oferece "Recarregar a página"; com assets novos, a recarga navega e monta o painel.
- **BR-3:** permanece como fato do jsdom (documentado em U7/CHANGELOG/arquitetura); a evidência real de 2.5.8 agora é o e2e em Chromium + o registro manual. **Novo (O6):** `ValidationSummary` com ≥2 itens falha `target-size` — BR-4.

**BR-4 (O6, `[MÉDIO]`, pré-existente): links do `ValidationSummary` abaixo de 24 px quando há ≥2 itens.**

- Ambiente: Chromium 160.0.8195.19 (Playwright 1.66.0), dist do `85a422b`, viewport 1280×900; dados sintéticos (categorias canônicas do seed; estado vazio para reproduzir).
- Passos: (1) abrir `/?wm=categories` como webmaster com o catálogo de categorias vazio (ou ≥2 problemas de validação); (2) aguardar o `ValidationSummary`; (3) rodar axe com `wcag22aa`.
- Esperado: `target-size` sem violação (alvos ≥ 24×24 px).
- Obtido: violation `target-size` `serious`, 4 nós; `a[href$="#category-issue-1"]` mede 532,6 × 16 px; espaço clicável seguro entre vizinhos de 23,8 px (< 24). Com 1 único item a exceção de espaçamento salva.
- Script: `probe-r3/probe-categories-axe.mjs` (scratch do @sec, fora do repo). Card `t_71325ba3`.

## Evidências do @sec (verificação própria, rodada 3)

- **`probe-r3/probe-app-chunk-r3.mjs`** (dist do `85a422b`, Chromium 160, API stubada com dados sintéticos):
  - **A (abort 1×):** alerta `Falha ao carregar o editor de rodapé.` com **Tentar de novo** e **Recarregar a página**; nav visível; tablist com 5 abas; painel de manutenção ainda montado; chunk hits 0 → 1; outra aba (`Cabeçalho e menus`) abre; ao voltar o alerta persiste; retry: hits 1 → 2, boundary some (`wm-tab-load-error` = 0), `footer-validation-summary` presente, foco no `div#wm-panel-footer[role=tabpanel]`.
  - **B (404 sempre):** hits 1 → 2 no retry, alerta volta, foco no tabpanel; axe no erro: 0 violations, 0 incomplete, `passes` com `color-contrast` e `target-size`; depois, com o "deploy novo" (assets voltam), o clique em "Recarregar a página": `docHits` 2 → 3, URL `/?wm=footer`, painel monta, boundary 0.
  - **C (deep-link `?wm=footer`, abort 1×):** alerta já no carregamento; nav e 5 abas; retry monta (hits 2) e foca o tabpanel.
  - **D (controle, 5 abas):** com o stub de categorias vazio, a aba Categorias acusou `target-size` (4 nós) → investigado em `probe-categories-axe.mjs` (O6).
- **`probe-r3/probe-categories-axe.mjs`** (isolando o estado de dados da aba Categorias): manutenção 0 violations (1 incomplete `label-content-name-mismatch` no switch); `categories_valid` (6 canônicas com descrição) 0 violations, `target-size` em `passes`, 7 itens no editor, sem summary; `categories_empty` 7 links de 16 px, violation `target-size` 4 nós; `categories_invalid-one` 1 link de 16 px, 0 violations (exceção de espaçamento); rodapé 0 violations.
- **RED independente** (`red-r3`, `git archive aadeade` + junction de `node_modules` + testes do head): 9 failed / 29 passed — 4 N-2, 4 do boundary (R2-1, R2-3, N-1 ×2), B3. No head: 781/781.
- **E2E local:** 4/4 (26,0 s) com portas 3100/5273; o caso novo da Área do Webmaster levou 6,8 s. O DB do e2e tem as 6 categorias canônicas com descrição (consulta via `node:sqlite` em `e2e/.artifacts/cms-e2e.db`), confirmando que a auditoria de CI cobre o estado válido.
- **Gitleaks** no range: 21 commits, no leaks found.
- **Worktrees:** `rev-head-r3` em `85a422b`, limpo (`git status` vazio); `rev-docs` na branch `docs/review-webmaster-reorganizacao-r3` criada de `origin/main` (`25b0c02`). Nenhum arquivo de `src/` ou `tests/` foi editado pelo @sec; probes e logs ficaram em scratch, fora do repositório. A única alteração temporária no worktree de review foram as duas linhas de porta em `e2e/paths.ts` e `apps/web/vite.config.ts`, restauradas dos originais.

**Limites declarados:** só Chromium; leitor de tela real e zoom de 200% não testados; Firefox e WebKit não testados; Semgrep e Trivy só pelo CI no mesmo SHA (sem binário local).

## LGPD (7 itens, rodada 3)

| # | Item | Resultado | Evidência / motivo |
| :--- | :--- | :--- | :--- |
| 1 | Base legal e finalidade | N/A | Sem tratamento novo de dado pessoal. O delta muda só UI, log de erro, foco e recarga. Nenhum `fetch` ou `cmsApi` novo |
| 2 | Minimização | N/A | Nada coletado. `?wm` aceita 5 slugs fixos; `tabLabel` vem de `TAB_LABELS` fixo |
| 3 | PII em logs, erros e URLs | OK | `componentDidCatch` loga só `error.name` + `tabLabel` fixo (`TabErrorBoundary.tsx:115-118`); teste com URL + query + token + e-mail sintéticos prova que nada disso vai ao log (`tab-error-boundary.test.tsx:114-143`); tela só com texto fixo; `?wm` é enum |
| 4 | Dado de menor | N/A | Sem dado de menor no ecossistema (AGENTS §4) |
| 5 | Retenção e descarte | N/A | `visitedTabs` e o estado do retry vivem só em memória; nada persistido |
| 6 | Direitos do titular | N/A | Sem dado pessoal novo |
| 7 | Fixtures e ambientes não-produção | OK | E2E usa `qa.webmaster@estudemarxismo.test` (TLD `.test`) e DB descartável `e2e/.artifacts/cms-e2e.db`; probes usam `webmaster@estudemarxismo.test` e nome fictício |

Repositório público desde 20/12/2026. Por isso fixtures e evidências foram tratadas com severidade de exposição pública. Nenhum dado real aparece neste parecer.

## Triagem de risco e STRIDE

Triagem `risco_provisorio: baixo` mantida (spec na `main`, `status: aprovado`). As cinco perguntas seguem sem SIM: nenhuma mudança de autenticação ou autorização (`apps/api/src` intacto no delta); nenhum PII novo (o log é `error.name` + rótulo fixo); nenhum contrato cross-repo mudou (`package.json`/lock intactos); sem dinheiro; sem migração. **STRIDE: N/A — risco baixo (triagem sem SIM).**

## Plano de correção priorizado

1. **O6 `[MÉDIO]` (fora do range, pré-existente):** alvo de 24 px nos links do `ValidationSummary` + cobrir o estado de erro com ≥2 itens na auditoria. Card `t_71325ba3`. Não bloqueia o PR `#157`.
2. **N-7 `[SUGESTÃO]`:** assertar `target-size` em `passes` na auditoria do e2e. Card `t_c2e93543`.
3. **N-8, N-9 e N-10 `[SUGESTÃO]`:** teste direto do default fail-closed do painel de manutenção, corrigir o texto de 2.5.7 (conforme com alternativa) e teste do caminho `cause` de `isChunkLoadError`. Card `t_dfa3c102`.
4. **GATE 2:** autorização do PO; fora do @sec.

**Se o código mudar antes do merge**, este veredito cai: ele vale para `aadeade..85a422b`. Nova rodada do @sec sobre o novo range.

## Casos de teste (matriz da rodada 3)

| Caso | Onde é provado | Situação |
| :--- | :--- | :--- |
| Falha de chunk isolada na aba (B3, A1) | teste B3 e probes A e C | OK |
| Retry refaz o download e monta o painel | B3 + probe A (hits 1 → 2) | OK |
| Retry que falha de novo, sem laço | tab-error-boundary R2-1 + probe B (hits 1 → 2) | OK |
| Foco no tabpanel após retry (sucesso) | B3 (`toHaveFocus`, `:179`) + probes A e C | OK (R2-1 fechado) |
| Foco no tabpanel após retry (falha) | tab-error-boundary R2-1 (`:32-55`) + probe B | OK (R2-1 fechado) |
| "Recarregar a página" recupera após deploy | probe B + tab-error-boundary R2-3 (`:57-86`) | OK (R2-3 fechado) |
| Mensagem de chunk × mensagem de render | tab-error-boundary N-1 (`:88-112`) | OK (N-1 fechado) |
| Log mínimo sem PII | tab-error-boundary N-1 (`:114-143`) | OK (N-1 fechado) |
| Default fail-closed nos 4 painéis lazy | 4 testes N-2 (RED em `aadeade`) | OK (N-2 fechado) |
| Default fail-closed no painel de manutenção | código (`WebmasterMaintenancePanel.tsx:241,278`), sem teste direto | N-8 |
| Deep-link com falha de chunk | probe C | OK |
| Axe real com `wcag22aa` nas 5 abas | e2e novo (4/4 local e CI) + probe D | OK, `target-size` em `passes` |
| O e2e prova que `target-size` rodou | não asserta `passes` | N-7 |
| Estado de erro com ≥2 itens de summary | probe `categories_empty` | FALHA (O6, pré-existente) |
| Orçamento de bundle | `check:bundle` 456,52 / 460 (3,48 kB) | OK (N-5 fechado) |
| GATE 1 na `main` | `gh api contents?ref=main` | OK (M3 fechado) |

## Checklist de release (estado no head `85a422b`)

- [x] CI remoto 6/6 `success` no head (runs `50660741775` e `50660741798`; `head_sha` confirmado via API).
- [x] Gates locais verdes: lint, typecheck, typecheck:e2e, test:coverage com W=4 (781/781), build, check:bundle, check:exports-doc, lint:md, docs:build + docs:check.
- [x] Gitleaks no range sem vazamentos (21 commits).
- [x] E2E local 4/4, incluindo a auditoria da Área do Webmaster (5 abas) com `wcag22aa`.
- [x] CHANGELOG em `[Unreleased]` com `### Alterado`; alegação de WCAG qualificada; orçamento 456 → 460 registrado.
- [x] GATE 1 na `main` (`423f777`; spec e UX `status: aprovado`).
- [x] Sem migração, sem env nova, sem mudança cross-repo; lock inalterado.
- [x] Follow-ups com card: `t_71325ba3` (O6), `t_c2e93543` (N-7), `t_dfa3c102` (N-8, N-9, N-10).
- [ ] GATE 2: merge só com `APROVADO` e autorização do PO. **Não executado pelo @sec.**

## Política de segredos e acessos

- **Segredos:** gitleaks limpo no range (21 commits, gitleaks 8.30.1) e job Gitleaks do CI `success` no head. Nenhum segredo, token ou e-mail real neste parecer; tokens do `gh` não foram impressos.
- **Acessos:** a UI é gated por `canManageWebmaster` (`App.tsx:1282`, `:1302`) e os 5 painéis agora são fail-closed por default. O backend desta feature não mudou no range. O1 (leituras `/api/webmaster/*`) foi tratado na `main` por `25b0c02` (`#159`), fora deste veredito.
- **Escopo do revisor:** nenhum arquivo de `src/` ou `tests/` foi editado pelo @sec. Worktrees de review limpos.

## Pendências (cards)

| # | Sev | Descrição | Card | Dono |
| :--- | :--- | :--- | :--- | :--- |
| O6 | `[MÉDIO]` (fora do range, pré-existente) | `ValidationSummary` falha `target-size` (2.5.8) com ≥2 itens; cobrir o estado de erro | `t_71325ba3` | `@dev` |
| N-7 | `[SUGESTÃO]` | e2e: assertar `target-size` em `passes` na auditoria da Área do Webmaster | `t_c2e93543` | `@dev` |
| N-8, N-9, N-10 | `[SUGESTÃO]` | Teste do default fail-closed do painel de manutenção + texto de 2.5.7 (conforme com alternativa) + teste do caminho `cause` de `isChunkLoadError` | `t_dfa3c102` | `@dev` |

### Fora do range / herança das rodadas anteriores

| # | Sev | Descrição | Card | Dono |
| :--- | :--- | :--- | :--- | :--- |
| O1 | `[MÉDIO]` (pré-existente) | Leituras de `/api/webmaster/*` sem `requireRole` — resolvido na `main` (`25b0c02`, `#159`) | — | — |
| O2, O3 | flake e `.npmrc` (Semgrep MEDIUM) | `test:coverage` sem W=4 e `.npmrc` sem `min-release-age` | `t_9fe1208b` | `@infra` |
| O4, O5 | falso positivo e INFO pré-existente | Semgrep em `deploy-cms.yml:49` e `alert.ts:104` | n/a | n/a |

## Rodadas anteriores (resumo)

- **Rodada 1** (`e9261624..277df93`, 20/12/2026): **REPROVADO** — A1 `[ALTO]` (falha de chunk derrubava o CMS), M1/M2/M3 `[MÉDIO]`, S1–S4 `[SUGESTÃO]`. Texto integral em `38f7af0` (mergeado via `#158`).
- **Rodada 2** (`e9261624..aadeade`, 20/12/2026): **APROVADO** — A1, M1 e S1–S4 fechados; M2 parcial virou R2-2; abertos R2-1, R2-2, R2-3, M3 `[MÉDIO]` e N-1..N-6 `[SUGESTÃO]`. Texto integral em `a3eb55b` (mergeado na `main` via `#158`/`987ec50`).

---

Assinado: @sec (AppSec + QA). Veredito **APROVADO** no range `aadeade..85a422b`, escopo de código. Abertos: 0 `[BLOQUEANTE]`, 0 `[ALTO]`, 0 `[MÉDIO]`, 4 `[SUGESTÃO]`; fora do range: 1 `[MÉDIO]` pré-existente (O6).
