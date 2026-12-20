---
feature: webmaster-reorganizacao
issue: "#153"
range: e9261624f309dad8e730bbb86b942b528641d488..277df93b6ab7a9410fa20df8580e689dd23c01c1
reviewed_at: 2026-12-20T13:55:00-03:00
verdict: REPROVADO
rounds: 1
findings:
  bloqueante: 0
  alto: 1
  medio: 3
  sugestao: 4
checks:
  tests: PASS
  lint: PASS
  semgrep: PASS
  trivy: PASS
  gitleaks: PASS
fechados: []
---

# Review — webmaster-reorganizacao (Área do Webmaster em abas)

- **Spec:** `docs/specs/webmaster-reorganizacao.md` · **UX:** `docs/ux/webmaster-reorganizacao.md`
- **Issue:** `#153` · **Branch:** `feat/issue-153-webmaster-reorganizacao` · **PR:** `#157` (base `main`, head `277df93`)
- **Range congelado:** `e9261624f309dad8e730bbb86b942b528641d488..277df93b6ab7a9410fa20df8580e689dd23c01c1` (2 commits: `63ebca0` feat, `277df93` docs release)
- **Revisor:** @sec · **Rodada:** 1 · **Data:** 20/12/2026 · **Card:** `t_5e1ebecf`
- **Veredito:** **REPROVADO**. Abertos: 0 `[BLOQUEANTE]`, 1 `[ALTO]`, 3 `[MÉDIO]`, 4 `[SUGESTÃO]`. Circuit breaker: rodada 1 de 3.

## Resumo executivo

A reorganização está bem feita no essencial. O gate RBAC precede o parse de `?wm=`, o keep-alive fecha as confirmações de `Esc` em aba oculta (U2), não há endpoint novo nem dependência nova, nenhum segredo foi encontrado no range, e os 764 testes passam. Os 5 scanners e o CI remoto estão verdes.

Há um defeito de robustez que reprova a rodada. Se o chunk de uma aba lazy não carrega (ex.: deploy novo com a aba aberta), o CMS inteiro desmonta. A UX aprovada exige que esse erro fique isolado na aba (UX §1, UX §3 e spec B3), e nenhum teste cobre o caso. Os MÉDIOS são o default fail-open do novo container, a alegação "WCAG 2.2 AA" sem verificação automatizada e o registro do GATE 1 que não está na `main`.

Verifiquei por conta própria os critérios visuais que a UX exige e que nenhum teste automatizado cobre: 320 px sem overflow, alvos de 44 px no mobile e contraste das abas. Todos passaram.

## Checks determinísticos

Ambiente: Windows 11 · Node v26.14.0 · npm 11.6.2 (`engines` `^24.11.0 || ^26.0.0`). `node_modules` por `npm ci` independente no SHA `277df93` (exit 0, 24 s). O token do GitHub Packages veio do `gh auth` e foi passado por variável de ambiente, sem impressão.

Todas as linhas são no SHA `277df93b6ab7a9410fa20df8580e689dd23c01c1`.

| Check | Comando · versão | Saída (exit · contagem) |
| :--- | :--- | :--- |
| Testes | `VITEST_MAX_WORKERS=4 npm run test:coverage` · vitest 4.1.12 | exit 0 · 97/97 arquivos · 764/764 testes · cobertura de linhas 81,06% (statements 79,00%, funções 74,08%, branches 70,67%) |
| Testes (sem workers, como o CI) | `npm run test:coverage` · vitest 4.1.12 | exit 1 · 763/764 · 1 timeout de 15 s em `apps/web/tests/editor-and-preview.test.tsx:109`. Passa isolado e com `VITEST_MAX_WORKERS=4`. Registrado como O2 (fora do range) |
| Lint | `npm run lint` · eslint 9.39.5 | exit 0 · 0 erros · 42 warnings (`complexity`, ver S1) |
| Markdown | `npm run lint:md` · markdownlint-cli2 0.24.2 | exit 0 · 71 arquivos · 0 issues |
| TSDoc dos exports | `npm run check:exports-doc` | exit 0 · 599 exports · 88 arquivos |
| Typecheck | `npm run typecheck` · tsc 5.9.3 | exit 0 · `noUnusedLocals` ativo (`tsconfig.base.json:10`) |
| Typecheck E2E | `npm run typecheck:e2e` | exit 0 |
| Build | `npm run build` · vite 8.4.4 | exit 0 |
| Bundle (U4) | `npm run check:bundle` | exit 0 · 454,55 kB bruto / 131,67 kB gzip · orçamento 456 / 140 · folga 1,45 kB |
| Autodoc | `npm run docs:build` e `npm run docs:check` · typedoc | exit 0 e exit 0 · 0 erros e 4 warnings, todos pré-existentes em `routes/drafts` · "4 no baseline, 4 no código" (sem warning novo) |
| Supply-chain | `npm audit --audit-level=high` · npm 11.6.2 | exit 0 · 0 high · 0 critical · 2 moderate (devDependency `typedoc` → `minimatch`, pré-existente, fora do PR) |
| Assinaturas | `npm audit signatures` | exit 0 · 379 assinaturas verificadas · 172 attestations |
| Pin do shared | `node scripts/check-shared-pin.mjs` (local) | N/A local: exige o secret `SHARED_PIN_GUARD_TOKEN`, que só existe no CI. O job remoto "Supply-chain, Lint, Typecheck, Unit & Build" está PASS (run `50647815780`, job `156288079153`). O PR não altera a dependência `@estudemarxismo/shared` (no diff de `package.json` só muda `version`). |
| E2E Playwright | `npm run test:e2e` (CI) | não rodei localmente. Job remoto "E2E editorial (Playwright + axe-core)" PASS (job `156288078834`). O spec não cobre a seção Webmaster. |
| Semgrep (gate incremental) | `semgrep scan --metrics=off --config p/default --config p/secrets --config p/owasp-top-ten --config p/typescript --baseline-commit e9261624f309dad8e730bbb86b942b528641d488` · semgrep 1.190.0 (pin do CI) | exit 0 · 217 regras · 14 arquivos alterados · 0 achados (ERROR = 0) |
| Semgrep (scan completo do head) | mesmo comando, sem baseline · semgrep 1.190.0 | exit 0 · 277 regras · 254 arquivos · 5 achados: 0 ERROR; 1 WARNING em `deploy-cms.yml:49` (falso positivo, O4); 1 MEDIUM em `.npmrc:1` (O3); 3 INFO em `apps/api/src/observability/alert.ts:104` (pré-existentes) |
| Trivy | `trivy fs --scanners vuln,secret,misconfig --severity CRITICAL,HIGH --exit-code 1 --format json` sobre o export de `277df93` sem `node_modules` · trivy 0.77.0 (binário Windows; SHA-256 `a9edb7f1…5115ceb` conferido com `trivy_0.77.0_checksums.txt`; o CI pina o tarball Linux) | exit 0 · 0 CRITICAL · 0 HIGH (vuln, secret e misconfig) · DB v2 atualizada em 2026-12-20 07:12 UTC |
| Gitleaks (range) | `gitleaks detect --source . --config .gitleaks.toml --redact --no-banner --log-opts=e9261624f309dad8e730bbb86b942b528641d488..277df93b6ab7a9410fa20df8580e689dd23c01c1` · gitleaks 8.30.1 | exit 0 · "no leaks found" · 43,82 KB escaneados |
| Gitleaks (histórico completo do head) | `gitleaks detect --source . --config .gitleaks.toml --redact --no-banner` · gitleaks 8.30.1 | exit 0 · "no leaks found" · 7,69 MB escaneados |
| CI remoto (6 jobs) | `gh pr checks 157` | 6/6 pass: Autodoc (`156288079101`), E2E editorial (`156288078834`), Gitleaks (`156288071484`), Semgrep (`156288071738`), Supply-chain/Lint/Typecheck/Unit e Build (`156288079153`), Trivy (`156288071710`) |

Nota sobre o `N/A` local: o pin do shared e o E2E não rodaram aqui. Os dois têm PASS no CI remoto para este mesmo head. Nenhum check foi marcado PASS sem comando colado.

## Relatório de análise (AppSec + QA)

**Segurança (OWASP/STRIDE, triagem baixa).**

- Gate RBAC: `App.tsx:295-297` só ativa a seção quando `session.permissions.canManageWebmaster`. O render da seção é gated em `App.tsx:1288`, e `<WebmasterTabs>` monta em `App.tsx:1308`. Para escritor, revisor ou não autenticado, `?wm=` não monta nada e não dispara GET de webmaster (teste `webmaster-tabs.test.tsx:245-287`).
- Entrada: `?wm` passa por allowlist de 5 slugs (`WebmasterTabs.tsx:23`, `:26`, `:50-54`). O valor não é refletido no DOM.
- URL: `writeWmParam` reconstrói apenas `pathname + search + hash` (`WebmasterTabs.tsx:60-66`). Não há redirect aberto.
- Diff: nenhum `fetch` ou `cmsApi` novo nos componentes; nenhum `console`, `innerHTML`, `eval`, storage ou cookie; nenhum `apps/api/src` alterado (o diff em `apps/api` é só `package.json` e `tests/version.test.ts`).

**Listeners e keep-alive (U2).** O `InlineConfirm` só registra `keydown` no `document` enquanto está montado (`forms/InlineConfirm.tsx:41-52`). O render da confirmação é gated por `isActive` em todos os painéis (`isActive && confirmDeleteId === …`). `useResetWhenHidden` zera o estado quando a aba fica oculta. Resultado: nenhum listener de aba oculta captura `Esc`. Ao sair da seção, o `WebmasterTabs` desmonta e o `visitedTabs` é descartado. Nenhum timer novo foi adicionado nos painéis do Webmaster. O único `setInterval` do repo (`SiteCatalogFeedback.tsx:421`) não é usado por eles.

**Robustez e concorrência.** Não encontrei race nem falha silenciosa no código novo. Achado A1 (falha de chunk) em "Achados".

**Qualidade dos testes.** A suíte `webmaster-tabs.test.tsx` (11 casos) faz asserts de comportamento: ARIA completo, contador de GET, `replaceState`, teclado com wrap, `Esc` com U2, B5 com publish pendente e StrictMode. O afterEach restaura a URL (U5, linha 23). Não há teste de B3 (erro de chunk), e o axe não roda WCAG 2.2 (M2).

**Aderência ao contrato.** UX §7.1 itens 1 a 8 estão cobertos. O item 7 (320 px, zoom e contraste) foi verificado por mim (seção "Evidências do @sec"). A matriz completa está em "Casos de teste". Mais um ponto: a spec §9 P1 dizia para manter `WEBMASTER_LABELS` como fonte única, e a UX posterior pede remover a constante. O PR seguiu a UX, com `TAB_LABELS` local (`WebmasterTabs.tsx:32-38`). Isso é consistente com a UX, então não é achado.

**Performance.** Só a aba ativa monta na 1ª pintura (teste `webmaster-tabs.test.tsx:121-182`). O keep-alive é limitado a 5 painéis. O bundle fica em 454,55 kB de 456 kB. A complexidade cresceu em 4 painéis (S1).

**Autodoc (checklist 7).** `WebmasterTabs` (`WebmasterTabs.tsx:74-102`) e `useResetWhenHidden` (`useResetWhenHidden.ts:3-22`) têm TSDoc com `@example`. O `@example` de `WebmasterTabs` mostra `ToastProvider` envolvendo o componente, o que bate com o uso real no App. `check:exports-doc` e `docs:check` passam sem warning novo. Não há `[ALTO]` de Autodoc.

**Concisão.** Há 4 blocos `DeferredBoundary` quase iguais e um `switch` de 5 casos (`WebmasterTabs.tsx:177-208`). A entrada do CHANGELOG é um parágrafo longo (S2).

## Achados

### Rodada 1 — 2026-12-20 — REPROVADO

| # | Severidade | Local (`arquivo:linha`) | Achado | Evidência |
| :--- | :--- | :--- | :--- | :--- |
| A1 | `[ALTO]` | `apps/web/src/components/WebmasterTabs.tsx:9-20` (lazy), `:183-206` (DeferredBoundary por aba); `apps/web/src/components/DeferredBoundary.tsx:27-47` | Falha de chunk de uma aba derruba o CMS inteiro. `DeferredBoundary` é só `<Suspense>` e não há ErrorBoundary em `apps/web/src`. A UX exige isolamento por aba: UX §1 "caminhos de erro" item 3 (`docs/ux/webmaster-reorganizacao.md:101`), UX §3 "Troca de aba", coluna Error (`:135`), e spec B3 (`docs/specs/webmaster-reorganizacao.md:103`). Nenhum teste cobre o caso. | Probe jsdom descartável: `import()` do `WebmasterFooterPanel` rejeitado, clique em "Rodapé" → nav, tablist e corpo desmontam (`afterClick: nav false, tablist false, body vazio`). Vitest reporta `Uncaught Exception: ChunkLoadError … WebmasterFooterPanel`. Controle sem a falha: `footerMounted true`, nav e tablist presentes. Detalhes em BR-1. |
| M1 | `[MÉDIO]` | `apps/web/src/components/WebmasterTabs.tsx:103` | `canManage = true` no container é fail-open. Contradiz a própria doc (`:70`, "quando falso nada é renderizado"). Hoje o App passa `permissions.canManageWebmaster` (`App.tsx:1308`), então não há exposição atual; é precondição de uso futuro. Os painéis também têm default `true`, mas isso já existia. | Leitura de código. Ver BR-2. O backend continua autoritativo para escritas. |
| M2 | `[MÉDIO]` | `apps/web/tests/helpers/a11y.ts:14-17` e `:29-31`; `apps/web/tests/webmaster-tabs.test.tsx:476-490`; `CHANGELOG.md:37`; corpo do PR #157 | "WCAG 2.2 AA" é alegado, mas o axe roda só com `wcag2a`, `wcag2aa`, `wcag21a` e `wcag21aa`, e `color-contrast` está desligado. Critérios 2.4.11 e 2.5.8 não são verificados por automação. | Leitura do helper. Os valores medidos por mim estão em "Evidências do @sec", e passam. |
| M3 | `[MÉDIO]` (processo) | `origin/main:docs/specs/webmaster-reorganizacao.md:3` (`status: draft`); `origin/main:docs/ux/webmaster-reorganizacao.md:3` (`status: draft`) | O registro do GATE 1 (commit `fb2934a`, `status: aprovado`) existe só em `origin/docs/gate1-webmaster-aprovado`. Não está na `main`. O PR body afirma "GATE 1 aprovado". GATE 2 depende de a spec estar aprovada na `main` (AGENTS §3). | `git merge-base --is-ancestor fb2934a origin/main` retorna NO. Não é achado de código. |
| S1 | `[SUGESTÃO]` | `WebmasterMaintenancePanel.tsx`, `WebmasterFooterPanel.tsx`, `WebmasterFaqPanel.tsx`, `WebmasterNavigationPanel.tsx`, `App.tsx` | Complexidade ciclomática do ESLint (warn acima de 15). Base `e926162` para head `277df93`: Maintenance sem warning para 16 (novo warning); Footer 17 para 18; Faq 17 para 18; Navigation 17 para 19; `App` (AppShell) 54 para 55. Causa: o gating `isActive &&` em cada painel. | ESLint 9.39.5 por stdin nos dois revisions, mesma config. |
| S2 | `[SUGESTÃO]` | `CHANGELOG.md:35` (`### Changed`), `:37` (entrada) | A categoria em inglês contraria AGENTS §4 (`Alterado`), e o card do dev pedia `Alterado`. A entrada é longa e repete o corpo do PR (concisão). | Leitura do arquivo. |
| S3 | `[SUGESTÃO]` | `docs/specs/webmaster-reorganizacao.md:153` (§8 item 3); `apps/web/tests/webmaster-tabs.test.tsx:224-243` | A spec pede "teste unitário do parse". `parseWebmasterTab` e `readWmParam` só têm cobertura de integração. | Leitura. |
| S4 | `[SUGESTÃO]` | `docs/specs/webmaster-reorganizacao.md:152` (§8 item 2) | A spec cita `lazy-code-splitting.test.tsx` como regressão do lazy do Webmaster. Esse teste cobre só o editor rico. A prova real é o contador de GET (`webmaster-tabs.test.tsx:166-178`). | Leitura de `apps/web/tests/lazy-code-splitting.test.tsx`. |

### Fechados

Nenhum achado foi fechado nesta rodada (rodada inicial).

**Justificativa da severidade de A1 (`[ALTO]`).** Três critérios, todos verificados no código e no diff:

1. Contrato aprovado não cumprido. UX §1 (caminho 3), UX §3 (coluna Error) e spec B3 exigem que a falha de chunk fique isolada na aba. O PR não implementa nem testa isso.
2. Alcance por uso ordinário, sem atacante. O deploy é automático a cada CI verde em `main` (`.github/workflows/deploy-cms.yml`), e o build gera chunks com hash (`dist/assets/*-<hash>.js`). Uma aba aberta durante um deploy pede o chunk antigo, que sai do servidor. A primeira troca para uma aba lazy derruba o CMS inteiro, e o webmaster só recupera recarregando a página.
3. Perda de estado em memória. O keep-alive (B5) promete preservar as demais abas. Com a árvore desmontada, campos em edição e a publicação em andamento são perdidos.

Não há vazamento de dado nem quebra de fronteira de autorização, então a classificação não é `[BLOQUEANTE]`.

**Ponto de decisão para o maestro e o PO:** se o cenário de deploy com aba aberta for considerado raro e aceito como risco, A1 cai para `[MÉDIO]` e o veredito passaria a `APROVADO`, com a pendência no card `t_2c1a3439`. O @sec **não recomenda** essa reclassificação, pelo critério 1 (contrato aprovado).

```yaml
fechados: []
```

### Positivos verificados (sem achado)

- Gate RBAC anterior ao parse de `?wm` (App.tsx:295-297 e :1288). Teste de escritor, revisor e não autenticado em `webmaster-tabs.test.tsx:245-287`.
- U2 correto: `InlineConfirm` só ouve `keydown` quando montado; render gated por `isActive`; `useResetWhenHidden` zera o estado. Teste em `:374-413`.
- `noUnusedLocals` ativo e typecheck verde. `WEBMASTER_AREAS` e `WEBMASTER_LABELS` removidos sem órfão.
- Bundle 454,55 kB de 456 kB (folga 1,45 kB).
- Nenhum segredo no range nem no histórico. Nenhuma env, migração ou dependência nova. Lockfile só com bump de `version`.
- Versão bumpada 0.12.0 para 0.13.0 (feat para minor, D5), coerente em `package.json` raiz, `apps/api`, `apps/web` e lock.
- StrictMode, B5 (publish pendente com troca de aba) e U5 (restauração de URL no afterEach) cobertos.

## Pendências (card obrigatório)

| # | Severidade | Descrição | Card | Dono |
| :--- | :--- | :--- | :--- | :--- |
| P1 | `[ALTO]` (bloqueia merge) | A1: ErrorBoundary por aba, com `role=alert` e "Tentar de novo", e teste de regressão | `t_2c1a3439` | `@dev` |
| P2 | `[MÉDIO]` | M1: default `canManage` fail-closed em `WebmasterTabs.tsx:103`, com teste | `t_2c1a3439` | `@dev` |
| P3 | `[MÉDIO]` | M2: axe com `wcag22aa` no teste de abas e alegação de WCAG ajustada ao que foi medido | `t_2c1a3439` | `@dev` |
| P4 | `[MÉDIO]` | M3: levar o registro do GATE 1 (spec e UX `status: aprovado`) para a `main` antes do GATE 2 | `t_3122b387` | `@documentador` |
| P5 | `[SUGESTÃO]` | S1 a S4: complexidade dos painéis, categoria e concisão do CHANGELOG, teste unitário do parse, referência ao teste de lazy | `t_3bc93f2b` | `@dev` |

### Fora do range (não entram no veredito)

| # | Severidade | Descrição | Card | Dono |
| :--- | :--- | :--- | :--- | :--- |
| O1 | `[MÉDIO]` (pré-existente) | Leituras sem `requireRole('webmaster')` em `apps/api/src/routes/webmaster.ts:127` (GET `/maintenance`) e `webmaster-structure.ts:477, 641, 892, 1094, 1292`. A escrita está protegida. Escritor ou revisor autenticado lê o estado do modo manutenção. | `t_22cb8c5d` | `@dev` (+ decisão do PO) |
| O2 | flake | `test:coverage` sem `VITEST_MAX_WORKERS` estourou 15 s em `editor-and-preview.test.tsx:109` (1 de 764). Passa isolado e com W=4. O CI roda sem a variável. | `t_9fe1208b` | `@infra` |
| O3 | `[MÉDIO]` (Semgrep, pré-existente) | `.npmrc:1` sem `min-release-age` (`npm-missing-minimum-release-age`). | `t_9fe1208b` | `@infra` |
| O4 | falso positivo | Semgrep WARNING `deploy-cms.yml:49` (`workflow-run-target-code-checkout`). O job roda só com `workflow_run.event == 'push'` e faz checkout do `head_sha` de push em `main` (código confiável). Sem ação. | n/a | n/a |
| O5 | INFO (pré-existente) | Semgrep INFO `alert.ts:104` (`replaceAll` usado como escape HTML). Não é do #153. | n/a | n/a |

## LGPD (7 itens)

| # | Item | Resultado | Evidência / motivo do N/A |
| :--- | :--- | :--- | :--- |
| 1 | Base legal e finalidade | N/A | Nenhum tratamento novo de dado pessoal. A feature reorganiza a UI de módulos já existentes. Nenhuma chamada de API foi adicionada (0 linhas `fetch` ou `cmsApi` novas em `apps/web/src/components`). |
| 2 | Minimização | N/A | Nenhum dado novo exibido ou coletado. `?wm` aceita só 5 slugs fixos (`WebmasterTabs.tsx:23`, `:26`). |
| 3 | PII em logs e URLs | OK | `?wm` é enum sem identificador. `writeWmParam` usa `replaceState`, sem histórico (`WebmasterTabs.tsx:60-66`). O diff não adiciona `console.*` nem logger. |
| 4 | Dado de menor | N/A | Sem dado de menor no ecossistema (AGENTS §4). |
| 5 | Retenção e descarte | N/A | Nenhum dado persistido. `visitedTabs` vive só em memória e é descartado ao desmontar a seção (`WebmasterTabs.tsx:107-109`, cleanup em `:120-125`). |
| 6 | Direitos do titular | N/A | Sem dado pessoal novo. |
| 7 | Fixtures e ambientes não-produção | OK | Fixtures com TLD `.test` (`webmaster-tabs.test.tsx:33-43`). As evidências de QA usam `webmaster@estudemarxismo.test` e nome fictício. |

Repositório público desde 20/12/2026 (`gh repo view estudemarxismo/cms`: `PUBLIC`). Por isso PII e segredo foram tratados com severidade de exposição pública. Nenhum dado real aparece neste parecer.

## Triagem de risco e STRIDE

Triagem `risco_provisorio: baixo` confirmada. As cinco perguntas estão sem SIM:

| Pergunta | Resposta | Evidência |
| :--- | :--- | :--- |
| Muda autenticação, autorização, papéis ou sessão? | Não | `apps/api/src` não alterado. Gate `canManageWebmaster` preservado e anterior ao parse (`App.tsx:295-297`, `:1288`). |
| Trata PII novo ou dado de menor? | Não | Nenhum campo ou coleta novos. Nenhum `fetch` novo. |
| Muda contrato cross-repo? | Não | `@estudemarxismo/shared` continua em 1.4.0 (diff de `package.json` só muda `version`). |
| Mexe em dinheiro? | Não | n/a |
| Migração destrutiva ou irreversível? | Não | Nenhuma migração no diff. |

**STRIDE: N/A — risco baixo (triagem sem SIM).** A verificação de S e E (RBAC e deep-link) está no relatório de análise, sem STRIDE completo.

## Plano de correção priorizado

1. **P1, A1 `[ALTO]`:** ErrorBoundary por aba (só em volta das 4 abas lazy), com `role="alert"` e "Tentar de novo". Teste de regressão: import rejeitado gera alerta na aba, tablist e nav intactos, outra aba abre, retry remonta. Ver card `t_2c1a3439`.
2. **P2, M1 `[MÉDIO]`:** default `canManage = false` em `WebmasterTabs.tsx:103`, com teste de render sem props. Mesmo card.
3. **P3, M2 `[MÉDIO]`:** teste de abas com `wcag22aa`. Ajustar a alegação de WCAG no CHANGELOG e no corpo do PR ao que foi medido. Mesmo card.
4. **P4, M3 `[MÉDIO]`:** levar o registro do GATE 1 para a `main` antes do GATE 2. Card `t_3122b387`.
5. **P5, S1 a S4 `[SUGESTÃO]`:** não bloqueia. Card `t_3bc93f2b`.
6. **Fora do range:** O1 (`t_22cb8c5d`), O2 e O3 (`t_9fe1208b`).

**Critério para nova rodada:** novo head com commits `fix(A1): …`, `test(A1): …`, `fix(M1): …` e `fix(M2): …`. O CI precisa estar verde nos 6 jobs. A nova rodada do @sec roda sobre o novo range (rodada 2). Antes de pedir re-review, o dev roda `lint`, `typecheck`, `typecheck:e2e`, `test:coverage`, `build`, `check:bundle`, `check:exports-doc`, `lint:md` e `docs:check`.

## Casos de teste (matriz critério para teste)

| Critério (spec §8 e UX §7.1, casos B e U) | Onde é provado | Situação |
| :--- | :--- | :--- |
| Spec §8.1: paridade 1:1 com os 5 painéis | `webmaster-tabs.test.tsx:121-182` e `:184-222` | OK |
| Spec §8.2: só a aba ativa monta na 1ª pintura, lazy no resto | `:121-182` (nenhum GET de editor na abertura) | OK (prova por contagem de GET, ver S4) |
| Spec §8.3 e B1: deep-link `?wm` e fallback | `:184-222`, `:224-243` e `:492-517` (StrictMode) | OK (integração, ver S3) |
| Spec §8.4 e B2: RBAC antes do parse | `:245-287` (escritor, revisor, não autenticado). `app.test.tsx` inalterado e verde | OK |
| Spec §8.5, B5 e R6: keep-alive e publish pendente | `:289-321` e `:415-459` | OK |
| Spec §8.6 e B6: teclado e ARIA | `:323-372` (roving tabindex, ←/→/Home/End, wrap); ARIA em `:121-165` | OK |
| Spec §8.7: suítes dos painéis verdes sem alteração | Diff não toca os 5 testes. Suíte 764/764 | OK |
| Spec B3: erro de chunk na aba, isolado, com retry | Nenhum teste | FALHA (A1) |
| Spec B4: erro de API isolado no painel | Suítes dos painéis, inalteradas | OK |
| UX §7.1-1: zero pilha vertical, lista estática removida | `:121-137`; `WEBMASTER_AREAS` ausente em `App.tsx` | OK |
| UX §7.1-2: cabeçalho atualizado | `:126-136` | OK |
| UX §7.1-3: ordem e grupos das abas | `:139-148` | OK |
| UX §7.1-4: 1/5 e keep-alive | `:166-178` e `:289-321` | OK |
| UX §7.1-5: deep-link seguro | `:184-287` | OK |
| UX §7.1-6: teclado, foco e Esc | `:121-130` (foco no h2), `:323-372`, `:374-413` | OK |
| UX §7.1-7: responsividade, movimento e contraste | Verificado por mim com Playwright em 320 e 1280 px, e contraste computado (ver abaixo). Sem teste automatizado. | OK (verificação manual registrada) |
| UX §7.1-8: regressão | Suíte 764/764 | OK |
| UX U2: Esc de InlineConfirm em aba oculta | `:374-413` | OK |
| UX U3: maintenance síncrono | `WebmasterTabs.tsx:6-8` (código) | OK |
| UX U4: bundle | `check:bundle` 454,55 kB de 456 kB | OK |
| UX U5: restaurar URL no afterEach | `webmaster-tabs.test.tsx:19-24` | OK |
| UX U7 e WCAG 2.2 AA alegado | `:476-490`, mas só com WCAG 2.1 A/AA | PARCIAL (M2) |

## Bug reports

**BR-1 (A1, `[ALTO]`): falha de chunk derruba o CMS.**

- Ambiente: `apps/web` em `277df93`, Vitest 4.1.12 com jsdom. Probe descartável (não commitado).
- Passos: (1) entrar como webmaster; (2) abrir "Webmaster" (aba padrão "Modo manutenção"); (3) com o chunk `WebmasterFooterPanel` falhando (import rejeitado), clicar na aba "Rodapé".
- Esperado (UX §1 item 3, UX §3, spec B3): alerta `role="alert"` com "Tentar de novo" dentro da aba Rodapé. Nav, tablist e as outras abas continuam clicáveis.
- Obtido: nav, tablist, painel de manutenção e corpo somem (`afterClick: nav false, tablist false, maintenancePanel false, bodyHead ""`). Vitest reporta erro não capturado: `ChunkLoadError (probe): Loading chunk WebmasterFooterPanel failed`.
- Controle (mesmo fluxo sem falha): `footerMounted true`, nav e tablist presentes.
- Evidência (saída real dos dois probes, dados sintéticos):

```json
{"probe":"footer-chunk-failure","thrown":null,"steps":{"beforeClick":{"nav":true,"tablist":true},"afterClick":{"nav":false,"tablist":false,"maintenancePanel":false,"roleAlert":false,"bodyHead":""}},"consoleErrorsHead":[]}
{"control":"footer-no-failure","footerMounted":true,"navStill":true,"tablistStill":true}
```

Reprodução em navegador real (bloqueando o chunk na aba de rede) não foi feita. Recomendo que o dev a faça no teste de regressão.

**BR-2 (M1, `[MÉDIO]`): default fail-open do container.**

- Passo: `render(<WebmasterTabs />)` sem props.
- Esperado (doc de `WebmasterTabs.tsx:70`): nada é renderizado.
- Obtido por leitura de código: `WebmasterTabs.tsx:103` tem `canManage = true`, então o tablist monta. Não reproduzido em teste. Precondição: uso futuro sem a prop. Hoje o App passa a prop.

## Evidências do @sec (verificação própria)

- **Playwright (Chromium 1259, Playwright 1.66.0)** sobre `apps/web/dist` do head, com API stub de dados fictícios (`webmaster@estudemarxismo.test`):
  - 320 px: `documentScrollWidth` 320 = `documentClientWidth` 320 (sem overflow). As 5 abas com 44,0 px de altura. 3 linhas de abas. Nenhum overflow interno (tablist 254 = 254).
  - 1280 px: sem overflow. Abas com 38 px de altura. 1 linha.
  - Screenshot a 320 px: texto legível, sem truncamento. A aba ativa tem borda inferior, cor e negrito (não depende só de cor). Os rótulos "OPERAÇÃO" e "CONTEÚDO DO SITE" separam os grupos. O divisor vertical some no mobile, como a UX prevê.
- **Contraste** (fórmula WCAG 2.x sobre cores computadas): ativa `#C41E3A` sobre `#FAEBED` 5,06:1 (mín. 4,5); inativa `#3D3A36` sobre branco 11,31:1; hover sobre `#F3ECE1` 9,64:1; foco `#C41E3A` sobre branco 5,84:1 (mín. 3:1 não-texto); rótulos `#665F57` 6,29:1. Todos PASS e iguais aos números da UX.

**Não verificado por mim (limites declarados):** leitor de tela real (NVDA, JAWS, VoiceOver); zoom de 200% em navegador real; reprodução de A1 em navegador real; teste manual de teclado fora da suíte.

## Checklist de release (estado atual)

- [ ] A1 fechado com `fix(A1)` e `test(A1)` no novo head (P1). **Pendente**.
- [ ] M1 e M2 fechados (P2, P3). **Pendente**.
- [ ] M3: registro do GATE 1 na `main` (P4). **Pendente**.
- [ ] CI verde nos 6 jobs no novo head. **Pendente** (depende do push).
- [ ] `check:bundle` continua dentro de 456 kB após o ErrorBoundary. **Pendente**.
- [x] CHANGELOG em `[Unreleased]` e bump 0.13.0 (D5 feat para minor). Ajuste de categoria em S2.
- [x] `.env.example` sem mudança, nenhuma env nova (diff).
- [x] Nenhuma migração (diff).
- [x] Contrato cross-repo sem mudança (shared 1.4.0 inalterado).
- [ ] Re-review do @sec em nova rodada sobre o novo range. **Pendente**.
- [ ] GATE 2: merge squash só com `APROVADO` e autorização do PO. **Não executado pelo @sec**.

## Política de segredos e acessos

- Segredos: gitleaks limpo no range e no histórico. Nenhum segredo, token ou e-mail real neste parecer. O token do `gh` foi usado só como variável de ambiente para `npm ci`, e não foi impresso.
- Acessos: UI gated por `canManageWebmaster` (App.tsx:295-297, :1288). Backend desta feature não mudou. As leituras sem RBAC são pré-existentes (O1).
- Escopo: nenhum arquivo de `src/` ou `tests/` foi editado pelo @sec. Os probes foram removidos do worktree de review antes deste commit.

---

Assinado: @sec (AppSec + QA). Veredito `REPROVADO` no range `e9261624..277df93`. Pendências com card: `t_2c1a3439` (ALTO e MÉDIO, bloqueante), `t_3bc93f2b` (SUGESTÃO), `t_3122b387` (MÉDIO de processo). Fora do range: `t_22cb8c5d` e `t_9fe1208b`.
