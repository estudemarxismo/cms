---
feature: webmaster-reorganizacao
issue: "#153"
pr: "#157"
range: e9261624f309dad8e730bbb86b942b528641d488..aadeadec5dc1fc7b22ec9249dd3910dbfae01713
head: aadeadec5dc1fc7b22ec9249dd3910dbfae01713
reviewed_at: 2026-12-20T14:30:00-03:00
verdict: APROVADO
rounds: 2
findings:
  bloqueante: 0
  alto: 0
  medio: 4
  sugestao: 6
checks:
  tests: PASS
  lint: PASS
  semgrep: PASS
  trivy: PASS
  gitleaks: PASS
fechados: [A1, M1, S1, S2, S3, S4]
parciais: [M2]
---

# Review — webmaster-reorganizacao (Área do Webmaster em abas)

- **Spec:** `docs/specs/webmaster-reorganizacao.md` · **UX:** `docs/ux/webmaster-reorganizacao.md`
- **Issue:** `#153` · **Branch:** `feat/issue-153-webmaster-reorganizacao` · **PR:** `#157` (base `main`, head `aadeade`)
- **Range congelado (rodada 2):** `e9261624f309dad8e730bbb86b942b528641d488..aadeadec5dc1fc7b22ec9249dd3910dbfae01713`. Desde a rodada 1 entraram 9 commits: `516296f`, `f56668b`, `4e54e07`, `30f68ac`, `1e9491e` (retrabalho do dev) e `a732b66`, `664328b`, `7dc39d9`, `aadeade` (S1–S4 do card irmão, por fast-forward).
- **Rodada 1:** `e9261624..277df93`, REPROVADO. Texto integral em `38f7af0`.
- **Revisor:** @sec · **Rodada:** 2 (circuit breaker: 2 de 3) · **Data:** 20/12/2026 · **Cards:** `t_2c1a3439` (A1/M1/M2) e `t_3bc93f2b` (S1–S4, `done`).
- **Veredito:** **APROVADO** para o escopo de código do range. Abertos: 0 `[BLOQUEANTE]`, 0 `[ALTO]`, 4 `[MÉDIO]` (R2-1, R2-2, R2-3 e M3), 6 `[SUGESTÃO]` (N-1 a N-6).
- **Merge:** este parecer não autoriza o merge. Ele continua dependente de M3 (GATE 1 na `main`) e da autorização do PO (GATE 2). Qualquer commit novo no PR depois de `aadeade` invalida este veredito.

## Resumo executivo

- **A1 `[ALTO]` fechado, com prova em navegador real.** Com o chunk do Rodapé bloqueado, a falha fica na aba: nav, tablist e as outras abas continuam funcionando, e "Tentar de novo" refaz o download do chunk e monta o painel. O mesmo teste de regressão falha no código de `277df93`.
- **M1 fechado.** Default `canManage = false` (fail-closed), com teste que falha no pré-fix. O App passa a prop explicitamente (`App.tsx:1302`).
- **M2 parcial.** A tag `wcag22aa` entrou no axe, mas no jsdom ela não reprova nada: o axe dá `passes` para um alvo de 4 px. A evidência real de alvo (2.5.8) e de contraste veio do navegador, medida por mim.
- **S1–S4 fechados** (`[SUGESTÃO]` do card irmão). Complexidade dos painéis de volta ao baseline (41 warnings = baseline), CHANGELOG em `### Alterado`, 7 testes unitários do parse e referências da spec §8 corrigidas.
- **Dois problemas novos, medidos no navegador.** (a) O foco cai em `body` depois de "Tentar de novo" (R2-1). (b) Num deploy com a aba aberta, o chunk antigo dá 404 e o "Tentar de novo" nunca resolve, e a UI não oferece saída além de recarregar a página (R2-3). Os dois são `[MÉDIO]`.
- **Gates:** todos verdes localmente no `aadeade`. CI remoto 6/6 `success` no mesmo SHA.

## Decisão e critério

A aprovação exige zero `[BLOQUEANTE]`, zero `[ALTO]` e checks determinísticos verdes. Os três critérios estão atendidos. Os `[MÉDIO]` abertos não bloqueiam; viram follow-up com dono (card criado, seção Pendências) e devem entrar no próximo ciclo.

A severidade foi definida pelo critério de cada achado, não pelo resultado desejado. A1 era `[ALTO]` porque a falha derrubava o CMS inteiro, quebrando o isolamento contratado. R2-1 e R2-3 mantêm o isolamento: a nav e as outras abas seguem funcionando (probes A, B e C), e a UX §1 item 3 diz "tentando novamente **ou** alternando livremente". Por isso são problemas de recuperação e de foco, não de operação bloqueada nem de exposição.

Não há dado de menor no escopo, então "aprova com ressalva" é permitido pela regra. As ressalvas estão listadas abaixo.

## Checks determinísticos

Ambiente: Windows 11 · Node v26.14.0 (dentro de `engines` `^24.11.0 || ^26.0.0`) · `node_modules` no worktree de review `rev-head` no SHA `aadeade`. O diff de `package-lock.json` entre `277df93` e `aadeade` muda só `version` (0.12.0 para 0.13.0). Todas as linhas são no SHA `aadeade`.

| Check | Comando · versão | Resultado |
| :--- | :--- | :--- |
| Lint | `npm run lint` · eslint 9.x | exit 0 · **0 erros · 41 warnings** (baseline `e9261624`: 41). Por arquivo: `WebmasterFooterPanel` 17, `WebmasterNavigationPanel` 17, `WebmasterFaqPanel` 17, `App` (AppShell) 54, todos iguais ao baseline. `WebmasterMaintenancePanel` sem warning |
| Typecheck | `npm run typecheck` · tsc 5.9.x | exit 0 (api e web) |
| Typecheck E2E | `npm run typecheck:e2e` | exit 0 |
| Testes | `VITEST_MAX_WORKERS=4 npm run test:coverage` · vitest 4.1.12 | exit 0 · **98/98 arquivos · 773/773 testes**. Cobertura agregada do `lcov`: linhas 81,57%, funções 75,13%, branches 71,46%. O dev reportou 81,56 / 75,11 / 71,45; a diferença de 0,01–0,02 pp é de agregação e não afeta o gate |
| Build | `npm run build` · vite | exit 0 |
| Bundle (U4) | `npm run check:bundle` | exit 0 · **455,49 kB bruto / 131,98 kB gzip** · orçamento 456 / 140 · **folga 0,51 kB** (na rodada 1 era 1,45 kB) |
| TSDoc dos exports | `npm run check:exports-doc` | exit 0 · 599 exports · 88 arquivos |
| Markdown | `npm run lint:md` · markdownlint-cli2 0.24.2 | exit 0 · 71 arquivos · 0 issues |
| Autodoc | `npm run docs:check` · typedoc | exit 0 · "Autodoc sem warning novo (4 no baseline, 4 no código)" |
| Gitleaks (range) | `gitleaks detect --log-opts=e9261624..aadeade --redact --no-banner` · gitleaks 8.30.1 | exit 0 · 11 commits · no leaks found |
| CI remoto | `gh pr checks 157` | **6/6 success no SHA `aadeade`**: runs `50655842151` (Supply-chain/Lint/Typecheck/Unit & Build, Autodoc e E2E editorial) e `50655842164` (Gitleaks, Semgrep e Trivy) |
| Semgrep | CI, run `50655842164` | **PASS no CI** (mesmo SHA). Não há binário local nesta sessão; o resultado do CI é o registro deste check |
| Trivy | CI, run `50655842164` | **PASS no CI** (mesmo SHA). Sem binário local nesta sessão. A superfície de dependência não mudou (lock só com `version`) |
| Dependências | `npm audit`, `npm audit signatures` | não reexecutados nesta rodada: nenhuma dependência mudou. Os resultados da rodada 1 continuam válidos |
| Pin do shared | `scripts/check-shared-pin.mjs` | exige secret do CI. Job remoto "Supply-chain, Lint, Typecheck, Unit & Build" PASS no mesmo SHA |
| E2E Playwright | `npm run test:e2e` | não rodado localmente. Job remoto "E2E editorial" PASS no mesmo SHA. O spec de CI não visita a Área do Webmaster (R2-2) |

## Relatório de análise

### Segurança (OWASP / STRIDE)

- **Autorização.** O gate RBAC precede o parse. `useWebmasterDeepLink.ts:53` retorna antes de `:54`, então `?wm` só é lido com `canManageWebmaster`. A seção só renderiza com a permissão (`App.tsx:1282`, `:1302`). Os testes de escritor, revisor e não autenticado passam. Não há IDOR: a UI não escolhe recurso por id da URL.
- **Entrada `?wm`.** Allowlist de 5 slugs (`WebmasterTabs.tsx:12`, `:52`, `:133-137`). `TAB_ORDER.includes` evita a armadilha de prototype (`__proto__`, `constructor`), coberta por `webmaster-tab-parse.test.ts:30-34`. O valor cru nunca vai para o DOM: os rótulos vêm de `TAB_LABELS` fixo.
- **Saída de erro.** `TabErrorBoundary.tsx:62-65` mostra só texto fixo (`message`). Nenhum `error.message` ou stack vai para a tela.
- **Injeção e XSS.** No diff da rodada 2 (`277df93..aadeade`, em `apps/web/src`), a busca por linhas adicionadas com `fetch(`, `cmsApi`, `console.`, `localStorage`, `sessionStorage`, `document.cookie`, `innerHTML`, `dangerouslySetInnerHTML` e `eval(` não retorna nada.
- **Open redirect.** `writeWmParam` (`WebmasterTabs.tsx:143-149`) reconstrói só `pathname + search + hash` via `replaceState`.
- **Backend.** Nenhum arquivo de `apps/api/src` mudou no delta. Sem endpoint, migração ou env nova.
- **Demais categorias STRIDE.** Triagem N/A (ver seção Triagem). O único elemento de DoS possível é o retry manual: cada clique gera uma requisição de chunk, sem laço automático (probe B: 1 requisição por clique).

### Robustez e concorrência

- **Correção do A1.** O boundary envolve só o `DeferredBoundary` das 4 abas lazy (`WebmasterTabs.tsx:93-100`). A `React.lazy` é recriada no retry (`:91` cria, `:95` recria com `setPanel(() => lazy(load))`). `setPanel` e `setState({ failed: false })` (`TabErrorBoundary.tsx:47-50`) entram na mesma transição, então não há render intermediário com o erro antigo.
- **Retry no navegador.** Verifiquei se um `import()` que falhou pode ser refeito na mesma página. No Chromium 160, a segunda tentativa faz nova requisição e resolve (probe de semântica, abaixo): o cache de módulo não guarda a falha. O retry funciona para falha transitória. Firefox e WebKit não foram testados.
- **Falha silenciosa.** `TabErrorBoundary` não tem `componentDidCatch`. Nenhum erro chega a log ou telemetria. A mensagem "Falha ao carregar o editor de …" também cobre erros de render que não são de chunk. Ver N-1.
- **Idempotência e timeouts.** Nenhuma escrita nova. As publicações continuam nos painéis, com o keep-alive já testado (B5).

### Qualidade dos testes

- **B3 (A1), `webmaster-tabs.test.tsx:122-173`.** Falha no pré-fix com `Unable to find role="alert"` e passa no head. Asserta texto, `nav`, o tablist com 5 abas, a aba de origem visível, outra aba abrindo e o retry montando o painel. Não é teste superficial.
- **M1, `:533-541`.** Falha no pré-fix (tablist montado) e passa no head. Asserta DOM vazio, zero chamadas e URL sem `wm`.
- **U7, `:543-561`.** Checa a configuração (`WCAG_FILTER` contém `wcag22aa`) e roda o axe sobre o painel. O resultado do axe não tem poder de detecção em 2.2 (R2-2).
- **Ordem.** O comentário em `:127-130` diz que B3 "precisa ser o 1º caso do arquivo". Não se confirma: com B3 movido para o fim, 13/13 passam; com ordem embaralhada (seeds 1, 7 e 42), 13/13 em cada seed. Ver N-3.
- **Cascata observada.** No pré-fix, a falha do B3 faz três outros testes darem timeout (deep-link, "sair da seção" e StrictMode). Isolados, os três passam. A suíte vaza estado depois de uma falha. Não é defeito do head, mas aumenta o ruído de diagnóstico se o B3 voltar a falhar.
- **S3, `webmaster-tab-parse.test.ts`.** 7 casos, com comportamento e não constante: 5 slugs válidos, 8 entradas inválidas, 4 chaves de prototype e 4 casos de `readWmParam` (ausente, vazio, parâmetros parecidos e hash, `window` ausente).

### Aderência ao contrato (UX, spec, AGENTS)

| Contrato | Onde | Situação |
| :--- | :--- | :--- |
| UX §1 item 3: falha de chunk isolada, "pode corrigir tentando novamente **ou** alternar livremente" (`docs/ux/webmaster-reorganizacao.md:101`) | B3, probes A e C | **Atendido**: isolamento e troca de aba medidos. O "tentando novamente" funciona para falha transitória (probe A), mas não para chunk 404 pós-deploy (R2-3) |
| UX §3, troca de aba, coluna Error (`:135`) | probes A e C | **Atendido** |
| Spec B3 (`docs/specs/webmaster-reorganizacao.md:103`) | B3 e probes | **Atendido** |
| UX §1 item 4: foco permanece no botão da aba ao trocar (`:96`) | probes A e B | **Atendido** na troca. No retry o foco não é especificado e cai em `body` (R2-1). É violação do princípio de foco (WCAG 2.4.3), não do texto literal |
| Spec §8 itens 2 e 3 (`:152`, `:153`) | S4 e S3 | **Atendido**. Resíduo em `:91` (N-4) |
| AGENTS §4: categoria `Alterado` no CHANGELOG | `CHANGELOG.md:35` | **Atendido** |

### Performance

- Só a aba ativa monta na primeira pintura. Medido: ao abrir `/?wm=maintenance`, o chunk do Rodapé tem 0 requisições (probe A, `hitsBefore: 0`).
- Bundle: as mudanças de A1 e S1 somaram +0,94 kB brutos no chunk inicial (454,55 para 455,49 kB). A folga caiu para 0,51 kB (N-5).
- Lazy preservado: `check:bundle` reporta 21 chunks sob demanda, 780,47 kB.

### Acessibilidade (medida por mim em navegador real)

- Chromium 160.0.8195.19 via Playwright 1.66.0, sobre `apps/web/dist` do head, viewport 1280×900. axe-core 4.14.1 com as tags `wcag2a, wcag2aa, wcag21a, wcag21aa, wcag22aa` e `color-contrast` ativo.
- **Estado de erro** (chunk 404, alerta visível): 0 violações e 0 incompletos (probe B). Inclui o contraste do alerta.
- **Estado normal** (aba Rodapé aberta): 0 violações. Há 1 nó `color-contrast` "incomplete": um link do shell (`Sugerir melhoria / contribuir (GitHub)`), parcialmente sob outro elemento. Não pertence ao escopo deste PR (probe D).
- **Alvo 2.5.8** (target-size, layout real): passa nos dois estados, em desktop 1280 px. O mobile 320 px foi medido na rodada 1 (alvos de 44 px).
- **Foco:** R2-1 (medido).
- **Não verificado:** leitor de tela real (NVDA, JAWS, VoiceOver); zoom de 200% em navegador real; Firefox e WebKit; teclado além do que os testes cobrem.

## Achados da rodada 2

| # | Sev | Local | Achado | Evidência | Correção mínima |
| :--- | :--- | :--- | :--- | :--- | :--- |
| R2-1 | `[MÉDIO]` | `TabErrorBoundary.tsx:47-50` (`handleRetry`); `WebmasterTabs.tsx:93-100` | Depois de "Tentar de novo", o botão sai do DOM e o foco vai para `body`. Quem usa teclado ou leitor de tela perde a posição e precisa percorrer a página de novo, mesmo quando o retry tem sucesso | Probe A: `focusAfterRetry: "body"` (sucesso). Probe B: foco antes `button#wm-tab-footer`, depois `body` (falha). BR-1 | Depois de `onRetry`, mover o foco para o `role=tabpanel` da aba (já tem `tabIndex=0`, `WebmasterTabs.tsx:318`) ou para o alerta. Teste jsdom que confira `document.activeElement` após o retry |
| R2-2 | `[MÉDIO]` (M2 parcial) | `apps/web/tests/helpers/a11y.ts:19-22` (tag `wcag22aa`); `webmaster-tabs.test.tsx:543-561` (U7); `CHANGELOG.md:37`; `docs/arquitetura-cms.md:623-627`; `e2e/editorial-flow.spec.ts:331` e `:350` | (a) No jsdom, `wcag22aa` roda só `target-size`, e o axe dá PASS para um alvo de 4 px: a execução não tem poder de detecção em 2.2. (b) A lista de critérios manuais não cobre 2.5.7, 3.2.6, 3.3.7 e 3.3.8 (WCAG 2.2 AA), que não são automatizados nem registrados. (c) O e2e de CI não visita a Área do Webmaster e audita só tags 2.1. A frase do CHANGELOG "axe das abas com `wcag22aa` sem violação" é verdadeira e não prova nada | jsdom: `{"violations":[],"passes":["target-size"]}` para `<button style="min-height:1px;width:4px">`. Navegador real: 0 violações (probes B e D). BR-3 | (1) Qualificar U7 e o CHANGELOG: 2.5.8 só é medido em navegador real. (2) Registrar 2.4.11, 2.5.7, 2.5.8 (mobile e desktop), 3.2.6, 3.3.7 e 3.3.8 como manual ou N/A, com justificativa. (3) Incluir a Área do Webmaster (abas) no e2e de CI com `wcag22aa`, em navegador real |
| R2-3 | `[MÉDIO]` | `TabErrorBoundary.tsx:57-75` (alerta); `docs/ux/webmaster-reorganizacao.md:101` | Num deploy com a aba aberta, o hash do chunk antigo sai do servidor. O chunk dá 404, e o "Tentar de novo" nunca resolve, porque cada tentativa volta 404. Não há ação de recarregar a página no alerta, então a única saída é F5, e a UI não orienta o usuário a fazê-lo | Probe B: requisições 1, 2 e 3, todas 404. O alerta volta em cada tentativa, sem laço automático. BR-2 | Após falha de chunk, oferecer "Recarregar a página" (`window.location.reload()`) no alerta, ao lado de "Tentar de novo". Ajustar a UX §1 item 3 para o caso 404 |
| M3 | `[MÉDIO]` (processo) | `docs/specs/webmaster-reorganizacao.md` e `docs/ux/webmaster-reorganizacao.md` na `main` | GATE 1 (spec e UX com `status: aprovado`) ainda não está na `main`. Verificado em 20/12 via `gh api … ?ref=main`: `status: draft`. É pré-requisito do GATE 2 (AGENTS §3). Não é achado de código | `gh api repos/estudemarxismo/cms/contents/docs/specs/webmaster-reorganizacao.md?ref=main` retorna `status: draft` | Levar o registro do GATE 1 para a `main` antes do merge deste PR. Card `t_3122b387` |

| # | Sev | Local | Sugestão |
| :--- | :--- | :--- | :--- |
| N-1 | `[SUGESTÃO]` | `TabErrorBoundary.tsx:38-75` | Sem `componentDidCatch`, falha de chunk em produção não aparece em nenhum log. Adicionar log mínimo (nome do erro e rótulo da aba, sem URL com query e sem dado de usuário) e separar a mensagem de chunk da de erro de render |
| N-2 | `[SUGESTÃO]` | `WebmasterFooterPanel.tsx`, `WebmasterNavigationPanel.tsx`, `WebmasterCategoriesPanel.tsx`, `WebmasterFaqPanel.tsx` (default `canManage = true`, pré-existente) | Hoje o container passa a prop, então não há exposição. Defesa em profundidade: default `false`, igual ao container |
| N-3 | `[SUGESTÃO]` | `apps/web/tests/webmaster-tabs.test.tsx:127-130` | O comentário diz que B3 precisa ser o primeiro caso do arquivo. A prova em contrário está nesta rodada (B3 por último: 13/13). Corrigir o comentário ou manter com a evidência de ordem |
| N-4 | `[SUGESTÃO]` | `docs/specs/webmaster-reorganizacao.md:91` | Ainda cita `lazy-code-splitting.test.tsx` como regressão de "1/5 montado". O S4 corrigiu só o §8. Trocar pela prova de contagem de GET em `webmaster-tabs.test.tsx` |
| N-5 | `[SUGESTÃO]` | `scripts/check-bundle-budget.mjs` (orçamento do chunk inicial) | Folga de 0,51 kB. A próxima mudança no chunk inicial quebra `check:bundle`. Planejar o orçamento ou tirar o boundary do chunk inicial |
| N-6 | `[SUGESTÃO]` | `TabErrorBoundaryProps`, `WebmasterTabsProps`, `WebmasterDeepLinkContext`, `WebmasterTabSlug` | Interfaces de props têm TSDoc por campo, sem `@example`. O Autodoc do repo cobre só `apps/api/src` e `apps/web/src/lib` (`docs/padroes-componentes-e-decisoes.md:101`), então não é `[ALTO]`. Todas as funções, hooks e componentes exportados novos têm `@example` (verificado). Opcional |

Fora do veredito (observação): o `ValidationSummary` com `role="alert"` monta ao abrir um rodapé vazio. É pré-existente e anuncia de forma assertiva ao trocar de aba.

### Por que M2 continua aberto (parcial), e não fechado

A tag foi adicionada e a alegação foi reescrita. Mas, no jsdom, a execução de `wcag22aa` não consegue reprovar nada. A única medição real de 2.5.8 e de contraste é a minha (navegador), e o CI não roda a Área do Webmaster. Por isso o achado fica como R2-2, com correção específica.

## Fechados nesta rodada

| Item | Sev original | Commits (subject, conferido por `git log --grep` no range) | Evidência |
| :--- | :--- | :--- | :--- |
| A1 | `[ALTO]` | `516296f test(A1): … (RED)`, `f56668b fix(A1): isola falha de chunk por aba com TabErrorBoundary`, `1e9491e test(A1): documenta …` | RED: B3 falha no pré-fix (`Unable to find role="alert"`). GREEN: B3 passa no head. Probes A, B e C no Chromium: isolamento, troca de aba, retry que refaz o download e monta o painel. Axe no estado de erro: 0 violações |
| M1 | `[MÉDIO]` | `4e54e07 fix(M1): default fail-closed de canManage no WebmasterTabs` | `WebmasterTabs.tsx:192` (`canManage = false`) e `:276` (`return null`). M1 falha no pré-fix (isolado) e passa no head. `App.tsx:1302` passa a prop, então não há regressão funcional |
| S1 | `[SUGESTÃO]` | `a732b66 refactor(S1): …` | Lint por arquivo volta ao baseline: Footer 17, Navigation 17, FAQ 17, AppShell 54, Maintenance sem warning. Total 41 = baseline. `isActive !== false` preserva o default `true`, e `whenActiveTab` tem a mesma semântica de `isActive && …` |
| S2 | `[SUGESTÃO]` | `aadeade docs(S2): categoria Alterado …` | `CHANGELOG.md:35` = `### Alterado`; entrada encurtada. A alegação de WCAG segue pendente de R2-2 |
| S3 | `[SUGESTÃO]` | `664328b test(S3): …` | 7 casos em `webmaster-tab-parse.test.ts`, todos passam |
| S4 | `[SUGESTÃO]` | `7dc39d9 docs(S4): …` | `docs/specs/webmaster-reorganizacao.md:152` aponta para `webmaster-tabs.test.tsx`. Resíduo em `:91` (N-4) |
| M2 | `[MÉDIO]` | `30f68ac fix(M2): …` | **Parcial**: tag adicionada e alegação ajustada, mas a evidência é fraca. Ver R2-2 |

Commits de fechamento: os quatro subjects pedidos pelo card (`fix(A1)`, `test(A1)`, `fix(M1)` e `fix(M2)`) estão no range, conferidos com `git log --grep`.

## Bug reports

**BR-1 (R2-1, `[MÉDIO]`): foco cai em `body` depois de "Tentar de novo".**

- Ambiente: Chromium 160.0.8195.19 (Playwright 1.66.0), app do head `aadeade` servido de `apps/web/dist`, viewport 1280×900. Dados sintéticos (`webmaster@estudemarxismo.test`).
- Passos: (1) abrir `/?wm=maintenance` como webmaster; (2) falhar a primeira requisição do chunk do Rodapé (`WebmasterFooterPanel-*.js`) com erro de rede; (3) clicar na aba "Rodapé"; (4) focar "Tentar de novo" (Tab) e ativar (Enter ou clique).
- Esperado: o foco permanece na área da aba, ou no alerta, para o teclado continuar de onde estava.
- Obtido: `document.activeElement` = `body`, tanto quando o retry tem sucesso (probe A) quanto quando falha (probe B).
- Script: `probe-app-chunk.mjs`, cenários A e B. Saída em `probe-app-chunk.out.json`.

**BR-2 (R2-3, `[MÉDIO]`): não há recuperação na UI depois de deploy.**

- Passos: (1) abrir `/?wm=maintenance`; (2) responder 404 para o chunk do Rodapé (simula hash antigo após deploy); (3) clicar "Rodapé"; (4) clicar "Tentar de novo" duas vezes.
- Esperado (UX §1 item 3): o "tentando novamente" recupera, ou há um caminho de recuperação claro.
- Obtido: três requisições, todas 404. O alerta volta a cada tentativa. Não há ação "Recarregar a página" nem orientação. A troca para outras abas funciona.
- Script: `probe-app-chunk.mjs`, cenário B.

**BR-3 (R2-2, `[MÉDIO]`): axe com `wcag22aa` no jsdom não reprova alvo pequeno.**

- Passos: (1) em jsdom, inserir `<button style="min-height:1px;width:4px">x</button>`; (2) rodar `axe.run` com `runOnly: {type: 'tag', values: ['wcag22aa']}`.
- Esperado: violação de `target-size` (alvo de 4 px abaixo do mínimo de 24 px do 2.5.8).
- Obtido: `{"violations":[],"passes":["target-size"]}`. O teste U7 herda essa cegueira.
- No navegador real, a checagem mede. No head: 0 violações em desktop 1280 px (probes B e D).

## Evidências do @sec (verificação própria, rodada 2)

- **Semântica do retry no navegador** (`probe-module-cache.mjs`, Chromium 160): o `import()` de `/chunk.js` falha na 1ª tentativa (HTTP 500). A 2ª tentativa na mesma página faz nova requisição (`serverHits` 1 para 2) e resolve. Recarregar a página também resolve (`serverHits` 3).
- **App real com bloqueio de chunk** (`probe-app-chunk.mjs`, `apps/web/dist` do head, API stub com as mesmas rotas dos testes, dados sintéticos):
  - A (falha 1×, clique): alerta isolado; nav e tablist com 5 abas; painel de manutenção montado; outra aba abre; o alerta persiste ao voltar; o retry refaz o download (hits 1 para 2) e remove o alerta do boundary.
  - B (404 sempre): o retry falha de novo (hits 1, 2, 3), o alerta volta, sem laço. Axe no erro: 0 violações.
  - C (deep-link `?wm=footer`, falha 1×): alerta no carregamento; nav intacta; o retry monta o painel (hits 2).
  - D (controle sem falha): 1 requisição do chunk; sem alerta do boundary. Axe no estado normal: 0 violações, 1 incompleto de contraste fora do escopo.
- **RED/GREEN** (testes do `aadeade` contra o código pré-fix de `277df93`, em worktree descartável com `git archive`): 8 de 13 passam. Falham B3 (`Unable to find role="alert"`) e M1 (isolado). No head: 13/13.
- **Ordem:** shuffle com seeds 1, 7 e 42: 13/13 em cada uma. B3 movido para o fim (cópia descartável): 13/13.
- **jsdom `wcag22aa`:** `passes: ["target-size"]` para alvo de 4 px (BR-3).
- **Gitleaks** no range: 11 commits, sem vazamentos.
- Nenhum arquivo de `src/` ou `tests/` foi editado pelo @sec. Os probes ficaram em scratch, fora do repositório.

**Limites declarados:** só Chromium; leitor de tela e zoom de 200% não testados; Semgrep e Trivy só pelo CI (mesmo SHA).

## LGPD (7 itens, rodada 2)

| # | Item | Resultado | Evidência / motivo |
| :--- | :--- | :--- | :--- |
| 1 | Base legal e finalidade | N/A | Sem tratamento novo de dado pessoal. O delta muda só UI, retry e foco. Nenhum `fetch` ou `cmsApi` novo no diff |
| 2 | Minimização | N/A | Nada coletado. `?wm` aceita 5 slugs fixos |
| 3 | PII em logs, erros e URLs | OK | Nenhum `console.`, logger ou `componentDidCatch` no delta. O boundary mostra texto fixo. `?wm` é enum. N-1 trata observabilidade, sem PII |
| 4 | Dado de menor | N/A | Sem dado de menor no ecossistema (AGENTS §4) |
| 5 | Retenção e descarte | N/A | `visitedTabs` e o estado do retry vivem só em memória |
| 6 | Direitos do titular | N/A | Sem dado pessoal novo |
| 7 | Fixtures e ambientes não-produção | OK | Probes e testes usam `webmaster@estudemarxismo.test` (TLD `.test`) e nome fictício |

Repositório público desde 20/12/2026. Por isso fixtures e evidências foram tratadas com severidade de exposição pública. Nenhum dado real aparece neste parecer.

## Triagem de risco e STRIDE

Triagem `risco_provisorio: baixo` mantida. As cinco perguntas continuam sem SIM: nenhuma mudança de autenticação ou autorização (`apps/api/src` intacto no delta); nenhum PII novo; nenhum contrato cross-repo mudou (`@estudemarxismo/shared` 1.4.0, e o diff de `package.json` só muda `version`); sem dinheiro; sem migração. STRIDE: N/A (triagem sem SIM).

## Plano de correção priorizado

1. **R2-1 `[MÉDIO]`:** foco após o retry, movido para o `tabpanel` ou o alerta. Teste jsdom com `activeElement`. Ver BR-1.
2. **R2-2 `[MÉDIO]`:** evidência de WCAG 2.2. (a) Qualificar U7 e o CHANGELOG. (b) Registrar os critérios manuais que faltam (2.5.7, 3.2.6, 3.3.7, 3.3.8), com N/A justificado. (c) Incluir a Área do Webmaster no e2e de CI com `wcag22aa`. Ver BR-3.
3. **R2-3 `[MÉDIO]`:** "Recarregar a página" no alerta de chunk, e ajuste da UX §1 item 3 para o caso 404. Ver BR-2.
4. **M3 `[MÉDIO]` (processo):** GATE 1 na `main` antes do GATE 2. Card `t_3122b387`.
5. **N-1 a N-6 `[SUGESTÃO]`:** próximo ciclo. Não bloqueiam.

**Se o código mudar antes do merge**, este veredito cai: ele vale para `e9261624..aadeade`. Nova rodada do @sec sobre o novo range.

## Casos de teste (matriz da rodada 2)

| Caso | Onde é provado | Situação |
| :--- | :--- | :--- |
| Falha de chunk isolada na aba (B3, A1) | teste B3 e probes A e C | OK |
| Retry refaz o download e monta o painel | teste B3 e probe A | OK (Chromium) |
| Retry que falha de novo, sem laço | probe B | OK |
| Deploy com chunk 404 (recuperação) | probe B | **FALHA** (R2-3) |
| Foco após o retry | probes A e B | **FALHA** (R2-1) |
| Deep-link com falha de chunk | probe C | OK |
| Controle sem falha | probe D | OK |
| M1: `<WebmasterTabs />` sem prop não monta | teste M1 (RED e GREEN) | OK |
| U7: axe `wcag22aa` com poder de detecção | jsdom (BR-3) | **FALHA** de evidência (R2-2) |
| Axe real: 0 violações no erro e no normal | probes B e D | OK |
| Target-size 2.5.8 em desktop | probes B e D | OK (1280 px) |
| S1: complexidade igual ao baseline | lint por arquivo | OK |
| S3: parse estrito | `webmaster-tab-parse.test.ts` | OK |
| Independência de ordem | shuffle em 3 seeds, B3 por último | OK (N-3) |
| Orçamento de bundle | `check:bundle` | OK, folga 0,51 kB (N-5) |

## Checklist de release (estado no head `aadeade`)

- [x] CI remoto 6/6 `success` no head (runs `50655842151` e `50655842164`).
- [x] Gates locais verdes: lint, typecheck, typecheck:e2e, test:coverage com W=4, build, check:bundle, check:exports-doc, lint:md, docs:check.
- [x] Gitleaks no range sem vazamentos.
- [x] CHANGELOG em `[Unreleased]` com `### Alterado`. Bump para 0.13.0 coerente no lock (só `version`).
- [x] Sem migração, sem env nova, sem mudança cross-repo.
- [ ] M3: GATE 1 na `main`. **Pendente** (`status: draft`).
- [ ] R2-1, R2-2 e R2-3: card de follow-up com dono (criado nesta rodada).
- [ ] Monitoramento de falha de chunk (N-1): **ausente**.
- [ ] GATE 2: merge só com `APROVADO` e autorização do PO. **Não executado pelo @sec.**

## Política de segredos e acessos

- **Segredos:** gitleaks limpo no range (11 commits). Nenhum segredo, token ou e-mail real neste parecer. Tokens do `gh` não foram impressos.
- **Acessos:** a UI é gated por `canManageWebmaster` (`App.tsx:295`, `:1282`, `:1302`). O backend desta feature não mudou. As leituras sem `requireRole` são pré-existentes (O1, fora do range).
- **Escopo do revisor:** nenhum arquivo de `src/` ou `tests/` foi editado pelo @sec. Worktree de review no SHA `aadeade`, limpo.

## Pendências (cards)

| # | Sev | Descrição | Card | Dono |
| :--- | :--- | :--- | :--- | :--- |
| R2-1, R2-2, R2-3 e N-1 a N-6 | `[MÉDIO]` / `[SUGESTÃO]` | Follow-ups deste parecer | card novo criado nesta rodada | `@dev` |
| M3 | `[MÉDIO]` (processo) | GATE 1 na `main` | `t_3122b387` | `@documentador` |

### Fora do range (não entram no veredito)

| # | Sev | Descrição | Card | Dono |
| :--- | :--- | :--- | :--- | :--- |
| O1 | `[MÉDIO]` (pré-existente) | Leituras de `/api/webmaster/*` sem `requireRole` (decisão de PO registrada no card) | `t_22cb8c5d` | `@dev` + PO |
| O2, O3 | flake e `.npmrc` (Semgrep MEDIUM) | `test:coverage` sem W=4 e `.npmrc` sem `min-release-age` | `t_9fe1208b` | `@infra` |
| O4, O5 | falso positivo e INFO pré-existente | Semgrep em `deploy-cms.yml:49` e `alert.ts:104` | n/a | n/a |

## Rodada 1 (resumo)

REPROVADO em `277df93`: A1 `[ALTO]`; M1, M2 e M3 `[MÉDIO]`; S1 a S4 `[SUGESTÃO]`. Texto integral em `38f7af0`.

---

Assinado: @sec (AppSec + QA). Veredito **APROVADO** no range `e9261624..aadeade`, escopo de código. Abertos: 0 `[BLOQUEANTE]`, 0 `[ALTO]`, 4 `[MÉDIO]`, 6 `[SUGESTÃO]`.
