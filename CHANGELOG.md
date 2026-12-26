# Changelog — Estude Marxismo CMS (Atlas Dialético)

Todas as mudanças relevantes do painel editorial `estudemarxismo/cms` são documentadas neste arquivo.

O formato segue o **[Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/)** e o
**[Versionamento Semântico](https://semver.org/lang/pt-BR/)** (`v0.y.z` enquanto o
CMS estiver em beta — ver
[`docs/README.md`](docs/README.md#política-de-changelog-e-releases)).

## Como ler este arquivo

- Cada marco histórico é rastreável ao histórico do Git (`git log`); os hashes curtos
  entre parênteses apontam para os commits correspondentes em
  [`estudemarxismo/cms`](https://github.com/estudemarxismo/cms).
- A seção **[Unreleased]** concentra o que ainda não foi versionado. Todo Pull Request
  de `feat`/`fix` deve adicionar a sua linha ali (ver
  [`docs/README.md`](docs/README.md#política-de-changelog-e-releases)).
- As seções **[0.3.0] → [0.12.0]** foram promovidas a partir do histórico real
  (`git log`) e cada entrada cita o commit de origem. **[0.13.0] → [0.15.1]** foram
  promovidas do bloco `[Unreleased]`: a `0.13.0` foi reconstruída a partir do bloco presente na
  tag `v0.13.0` (`dff63ba`), a `0.14.0` é o bloco acumulado desde então (bump em `0e3f8cc`), a
  `0.15.0` é o bloco da #198 (bump em `2c03950`) e a `0.15.1` é o bloco dos follow-ups A8–A13
  do parecer #198 (bump neste release).
- **Gaps de versão deste repositório.** `0.5.0` e `0.6.0` nunca existiram: o
  `package.json` saltou de `0.4.0` para `0.7.0` no commit de release `cb80964` (ver
  `[0.7.0]`). Já `0.11.1` **existiu** no `package.json` (bump de patch do `#103`,
  preservado pelo `#91`) mas **nunca teve seção, tag nem release** — o que estava sob
  ela foi consolidado em `[0.12.0]`. `0.12.1` **existiu** no `package.json` em um único
  commit (`15e9274`, hardening do backup), sem tag nem seção — o que estava sob ela
  entrou em `[0.13.0]`. A `0.13.0` tem tag (`v0.13.0`, `dff63ba`) e Release, mas a seção
  não foi fechada no commit da tag; foi reconstruída aqui a partir do bloco `[Unreleased]`
  daquele commit. Só `0.11.2` foi versão citada em prosa como planejada que nunca existiu.
- As **Releases** (`v0.y.z`) são criadas por tag anotada + notas geradas
  automaticamente via [`.github/workflows/cut-release.yml`](.github/workflows/cut-release.yml)
  (`gh release create --generate-notes`).
- O projeto usa **Conventional Commits**; as notas de cada Release são derivadas deles.

---

## [Unreleased]

### Adicionado

- **Auto-merge (squash) do PR de conteúdo no publish do CMS (spec `pipeline-conteudo` §7.2, ADR-0020 §2.6, estudemarxismo/site#107):** `GitHubPublisherClient.enableAutoMerge(prNumber, mergeMethod = 'SQUASH')` (`apps/api/src/git/github-app.ts`) obtém o `node_id` do PR por REST (`GET /repos/{owner}/{repo}/pulls/{n}`) e dispara a mutation GraphQL `enablePullRequestAutoMerge(input: {pullRequestId, mergeMethod: SQUASH})`; **nunca lança** — HTTP ≠ 2xx, `errors[]` do GraphQL (ex.: `allow_auto_merge=false` no repo, o kill-switch global), PR sem `node_id` ou erro de rede viram `{ enabled: false, reason }` (reason truncado, sem token). O publish de conteúdo (`apps/api/src/routes/publish.ts`) chama o método **1×** **depois** de o bookkeeping do publish estar persistido (`commitPublishBookkeeping` devolve `null`; o PR novo ou reutilizado já foi aberto por `createPullRequest`) e antes do `200`, em `try/catch` próprio: sucesso loga `publish.auto_merge_armed` (`info`), falha loga `publish.auto_merge_failed` (`warn` com o `reason`) e o publish **segue** 200/`published: true` com `prStatus: open` (resposta inalterada). Se o bookkeeping falhar (500 não-stale na transação) ou a revisão estiver stale (409 `STALE_DRAFT`), o auto-merge **não** é armado — o PR fica aberto sem auto-merge para merge humano (achado M1 do parecer do PR #232, card `t_d7c7f591`: antes, o 500 deixava o PR aberto com auto-merge armado e sem linha em `publish_requests`). As rotas `webmaster-*.ts` (PR de `src/data/*.ts` = código) **não** chamam `enableAutoMerge` (R11). Testes: `apps/api/tests/github-app.test.ts` (mutation/variáveis, `errors[]`, HTTP 5xx, PR 404, sem `node_id`, erro de rede, `createPullRequest` sem `/graphql`) e `apps/api/tests/publish-automerge.test.ts` (chamada 1× depois de o bookkeeping estar persistido, PR reutilizado, `enabled:false` e throw não derrubam o publish, 500 no bookkeeping não arma o auto-merge, nenhuma rota webmaster arma, guard estático); `apps/api/tests/publish-race-integration.test.ts` (409 `STALE_DRAFT` não arma, 200 arma 1×). Runbook: `docs/runbooks/github-app.md` §5.1 (pré-requisito `allow_auto_merge=true` em `estudemarxismo/site` e como desligar). O stub E2E (`apps/api/src/git/e2e-mock-github.ts`) implementa o novo método do contrato.

### Alterado

- **PR template do `cms`: campo `Accuracy Score 0–100` no corpo do PR (card `t_0b473187`, mesma causa-raiz do `site#139`).** [`.github/pull_request_template.md`](.github/pull_request_template.md) ganha a subseção `### Accuracy Score` dentro de `## Evidência de checks`, com a fórmula do contrato de handoff `@infra` (regra do PO 22/12/2026 — ver skill `kanban-team-tracking`, §"Handoff de entrega (@infra)"): o score passa a nascer com o template em vez de depender só da disciplina do worker. Os PRs `#233`–`#238` foram conferidos com `grep -ic 'accuracy score'` = 0 (nenhum trazia o campo). Sem mudança de comportamento de CI (template-only; `.github/**` segue fora da allowlist docs-only do GATE 2).

### Segurança

- **GATE 2 `pull_request_target` — anti-forja do PRÓPRIO workflow (`t_2b76109d`, espelha `site#125`, `#113`):** o anti-forja anterior protegia o **código** do gate (roda `scripts/` do ref base), mas o **arquivo de workflow** ainda era o do merge ref do PR: em `pull_request` o GitHub executa a definição **trazida pelo PR**, então bastava editar `.github/workflows/gate2-review.yml` (trocar o `run:` do gate por `echo ok`) para o check obrigatório `GATE 2 — parecer @sec` ficar **verde sem parecer**. O gatilho passa a `pull_request_target`: nele o GitHub executa **sempre a definição do branch padrão** (a `main`) — o workflow, e qualquer `actions/checkout` sem `ref`, vêm do branch padrão do repositório base, nunca do PR — e a edição trazida pelo PR é ignorada. O job observa os cuidados do evento: checkout **explícito** do branch padrão (`ref: github.event.repository.default_branch`, `fetch-depth: 0`, `persist-credentials: false` — e sem nenhuma expressão `github.event.pull_request.*`/`github.head_ref` no `ref:`, o que deixaria a regra Semgrep `pull-request-target-code-checkout`, gate obrigatório, vermelha), head do PR materializado **apenas como objeto git** (`refs/pull/<N>/head`, vale para PRs de fork; validado contra o `head.sha` do evento, *fail-closed*), valores do evento só por `env:` (`PR_NUMBER`/base ref validados), token de **leitura** e nenhum `run`/checkout de código do PR. Invariante novo em `apps/api/tests/gate2-trigger.test.ts`; runbook `docs/runbooks/gate2-review-check.md` (§Gatilho `pull_request_target`, §Limites conhecidos). **Pré-requisito de plataforma:** desde **02/12/2026** o GitHub **bloqueia `pull_request_target` por padrão em repositórios públicos** — o gatilho só opera com uma **Actions event policy** aplicável (`POST /repos/estudemarxismo/cms/actions/policies`, `workflow_path` = `.github/workflows/gate2-review.yml`, `allowed_events: ["pull_request_target"]`; exige admin do repo). Sem a policy, cada run morre em **`startup_failure`** e o contexto obrigatório **não é publicado**. A mesma migração foi aplicada em `estudemarxismo/schemas` (card `t_2b76109d`).
- **GATE 2 à prova de auto-parecer — o parecer é lido só do ref base, nunca do diff do PR (card `t_3625ab93`):** o `scripts/check-gate2-review.mjs` aceitava um `docs/reviews/*-review.md` presente no **diff do próprio PR** e o lia da árvore do PR (`listReviewDocs().inPr` + `readDoc(path, preferHead)` lendo `HEAD_SHA:<path>`). Um colaborador com push deixava o check obrigatório `GATE 2 — parecer @sec` verde **sem revisão independente**, bastando incluir um parecer forjado (`verdict: APROVADO`, `pr: #N`, `head:` de um commit anterior do PR — o drift docs-only era permitido pela regra de ancestralidade). O parecer passa a ser procurado **exclusivamente no ref alvo** (`GATE2_TARGET_REF`, ex.: `origin/main`): a lista vem de `git ls-tree <ref alvo> docs/reviews` e o conteúdo de `git show <ref alvo>:<path>`; a árvore do PR nunca é consultada. Dry-run (forjado só no diff: 0 → 1): PR com parecer forjado no diff saía `0` (`✅ Parecer APROVADO localizado`) e passa a sair `1` (`❌ Sem parecer APROVADO`). Regressão em `apps/api/tests/gate2-self-review-forge.test.ts`; runbook `docs/runbooks/gate2-review-check.md` (§O que o check verifica). Mesma classe tratada em `site` (#124) e em `estudemarxismo/schemas` (PR #25).
- **GATE 2: o check deixa de cair para o disco (cwd) quando o `git show` do ref alvo falha (S1/S2/S3b do parecer `gate2-base-ref-cms`, card `t_3625ab93`, espelha `site` `ba04cc0`):** `readDoc`/`loadAllowlist` de [`scripts/check-gate2-review.mjs`](scripts/check-gate2-review.mjs) liam o **cwd** (árvore do PR no CI) se `git show <ref alvo>:<path>` falhasse — era o único caminho restante que consultava a árvore do PR, contradizendo o runbook. Removido o fallback: a lista vem de `git ls-tree <ref alvo> docs/reviews` e o conteúdo **exclusivamente** de `git show <ref alvo>:<path>`; um `git show` que falhe devolve `null` e o candidato é descartado (a allowlist ausente no ref alvo cai na *default*). Regressão E-D3 em [`apps/api/tests/gate2-self-review-forge.test.ts`](apps/api/tests/gate2-self-review-forge.test.ts): um PR que reescreve no próprio diff um parecer `REPROVADO → APROVADO` passa a sair `1` (o script anterior saía `0`). Runbook `docs/runbooks/gate2-review-check.md` (§O que o check verifica) e comentário do script deixam de citar o parecer `gate2-base-ref` do `site`.
- **GATE 2 à prova de forja — executa o check do ref base, nunca da árvore do PR (`t_37f37a63`, espelha `site#113`/PR #114):** o job `GATE 2 — parecer @sec` fazia checkout do **merge ref** e rodava `node scripts/check-gate2-review.mjs` — o **próprio código do PR**. Um PR podia substituir o script por `process.exit(0)` e ver o check **obrigatório** verde (contexto em `required_status_checks` do ruleset `protege-main`), sem parecer `APROVADO`. O passo passa a materializar `scripts/` do ref base confiável (`GATE2_TARGET_REF` = `origin/main`) num diretório temporário (`git archive`) e a rodar o gate de lá — *fail-closed* se o ref não tiver o arquivo. Invariante em `apps/api/tests/gate2-anti-forja.test.ts`; runbook `docs/runbooks/gate2-review-check.md` (§Anti-forja, §Limites conhecidos, com a dívida residual: o arquivo de workflow ainda vem do PR em `pull_request`).

## [0.15.1] - 2026-12-25

### Alterado

- **Limpeza dos WOFF2 órfãos do `Fraunces` + anti-drift dos assets de fonte (issue #198, achado A9 do parecer `docs/reviews/redesign-shell-dashboard-review.md`):** removidos `apps/web/public/fonts/fraunces-latin-normal-400-700.woff2` e `fraunces-latin-ext-normal-400-700.woff2`, que o build copiava para `dist/fonts/` sem `@font-face` correspondente em `apps/web/src/fonts.css` desde a troca do `--font-display` para `Archivo` (U4); o comentário de `apps/web/src/index.css:413` deixa de citar `Fraunces` (a regra usa `var(--font-serif)`, Source Serif 4). Teste anti-drift novo `apps/web/tests/font-assets.test.ts` iguala `public/fonts/*.woff2` ao conjunto de `url(/fonts/…)` do `fonts.css` nos dois sentidos (asset órfão ou `@font-face` apontando para arquivo ausente falha).
- **Índice `revision_events(created_at DESC)` para o `recentActivity` do dashboard (issue #198, achado A10 do parecer, card `t_e372832b`):** a migração `0014_revision_events_created_at_index` adiciona o índice aditivo `idx_revision_events_created_at` (os índices da 0001 são todos compostos por alvo: `(content_item_id|page_id|content_revision_id|page_revision_id, created_at DESC)`), tirando o `EXPLAIN QUERY PLAN` do escopo global (revisor/webmaster) de `SCAN revision_events` + `USE TEMP B-TREE FOR ORDER BY` para `SCAN revision_events USING INDEX idx_revision_events_created_at`. A query do `recentActivity` foi extraída para `buildRecentActivityQuery` (`apps/api/src/routes/dashboard.ts`) e o teste de regressão (`apps/api/tests/dashboard.test.ts`) roda `EXPLAIN QUERY PLAN` no SQL real do drizzle; o escritor mantém o plano indexado por autor (`idx_content_revisions_author` + `idx_revision_events_content_rev`) e o p95 do endpoint segue em ~1–2 ms no volume do parecer (1.000 revisões, 3.000 eventos). Doc: `docs/performance-queries.md`.
- **Rótulo de papel em fonte única — `lib/role-labels.ts` (achado A13 do parecer `redesign-shell-dashboard`, card `t_b1c19189`, refs #198):** o mapa `{ escritor: 'Escritor', revisor: 'Editor', webmaster: 'Webmaster' }` estava triplicado em `apps/web/src/App.tsx` (`ROLE_DISPLAY`), `apps/web/src/components/shell/AppSidebar.tsx` (`DASHBOARD_ROLE_LABELS` + `roleLabel`) e `apps/web/src/components/LoginScreen.tsx` (cópia criada no PR #206); agora vive só em `apps/web/src/lib/role-labels.ts` (`ROLE_LABELS` + `roleLabel(role)`, com fallback para o código cru quando o papel vem fora do contrato) e os três pontos importam de lá. Nenhum texto de papel muda (`UsersView` mantém o próprio `Revisor / Editor`, que é o rótulo da administração de equipe, não uma cópia deste mapa). Teste anti-drift `apps/web/tests/role-labels.test.ts`: falha se o literal `revisor: 'Editor'` voltar a aparecer fora de `lib/role-labels.ts` ou se algum dos três consumidores deixar de importar o módulo.

### Corrigido

- **A11y — contraste do rótulo "Exibir Original" desabilitado no `MdxPreview` (achado A8 do parecer `redesign-shell-dashboard`, card `t_055d0192`, refs #198):** o `<label>` do switch recebia `text-[var(--ink-muted)] opacity-60` quando o rascunho não tem bloco `<TextoParalelo>` (switch `disabled`) e media **2,47:1** sobre `--surface-card` `#fafafa` (`#a2a19d`), abaixo do 4,5:1 do SC 1.4.3 AA; agora o rótulo usa `--ink-muted` **cheio** (`5,52:1` sobre `#fafafa`; ≥ 4,5:1 em `--bg-paper`/`--surface-pure`/`--surface-subtle`, §5 da UX) e o estado desabilitado fica só com o `disabled` do switch (`cursor: not-allowed`). O e2e `editor com sidebar auto-colapsada (64px), Preview OFF/ON e restauração ao fechar` deixou de excluir `.opacity-60 > span` do axe (o helper `expectNoBlockingViolations` não tem mais escape de `exclude`) e mede a razão de contraste no Chromium (`measureTextContrast`, ≥ 4,5:1); `apps/web/tests/mdx-preview-contrast.test.tsx` trava o contrato de classes no jsdom (que não mede contraste).
- **Toast de sucesso do toggle de Modo manutenção mesmo quando a releitura do GET pós-POST falha (achado A12 do parecer `redesign-shell-dashboard`, card `t_d76bd01a`, refs #198):** em `handleConfirmToggle` (`apps/web/src/components/shell/SidebarMaintenanceToggle.tsx`) o `load(true)` engolia o erro do `GET /api/webmaster/maintenance` (virava `Indisponível`) e o toast de sucesso disparava do mesmo jeito — o operador via "Modo manutenção ATIVADO" e "Indisponível" ao mesmo tempo. Agora `load` devolve o estado confirmado (`MaintenanceState | null`) e o toast de sucesso só sai quando a releitura confirma o estado alvo; se a releitura falha depois do `POST` 200, o bloco segue em `Indisponível` com o aviso próprio ("A mudança foi enviada, mas não foi possível confirmar o estado agora. Use "Tentar de novo" para reler.") e um toast de erro, sem toast de sucesso; se a releitura funciona mas mostra o estado anterior, um toast de erro avisa a divergência e o switch fica no estado real (sem otimismo). Testes novos em `apps/web/tests/webmaster-maintenance.test.tsx`: `POST` 200 + `GET` 503 ⇒ `Indisponível` sem toast de sucesso e `Tentar de novo` relê até recuperar (sem novo `POST`); releitura divergente ⇒ sem toast de sucesso e switch no estado real.

## [0.15.0] - 2026-12-25

### Adicionado

- **Shell com sidebar colapsável + Home (dashboard) híbrida A+C (issue #198):** novo endpoint `GET /api/dashboard/summary` (atrás do `authMiddleware`, escopo por papel da sessão, `recentActivity` só de `revision_events` — nunca `audit_logs`/`actorEmail`, fallback "Equipe editorial"; `500 DASHBOARD_SUMMARY_FAILED` em falha de leitura) com KPIs consolidados, `sidebarBadges`, fila acionável "Precisa de você" (máx. 6: `review` → `fix_rejected` → `merge_pr`, `updatedAt DESC`), rascunhos recentes e atividade. No front, a seção inicial pós-login passa a ser a **Home** (`DashboardHome` em `React.lazy`), com 4 KPIs, fila por papel, Acesso rápido (`+ Novo Clássico`, `+ Nova Análise`, `Enviar arquivo`, `Menu e rodapé`), rascunhos recentes, atividade e lente de apresentação `Revisor ↔ Webmaster` (client-side, sem ocultar dados — U8). **Shell:** sidebar `256 ↔ 64px` (`AppSidebar`) com grupos `CONTEÚDO`/`PUBLICAÇÃO`/`SITE`/`ADMINISTRAÇÃO`, `aria-current`, badges da Home, `Ctrl+B` (fora de campo editável) e `Ctrl+\\` (global), persistência em `localStorage['cms.sidebar.collapsed']`, auto-colapso ao abrir o editor sem sobrescrever a preferência (R3), drawer `<768px` com `useFocusTrap` + `Esc` (nível 5b) e coluna direita `inert`; `AppTopbar` enxuta (trilha, busca que filtra Rascunhos/Acervo — P2, e o botão único `+ Novo Conteúdo`); `AppVersionFooter` migra para o rodapé da sidebar (R1) com status textual (`Sistema no ar` / `Sistema indisponível` / `Verificando sistema…`). **Modo manutenção** vira `SidebarMaintenanceToggle` na base da sidebar (só `webmaster`, `InlineConfirm` obrigatório, releitura do GET antes do toast, estado `Indisponível` em 503/502 com "Tentar de novo") e o deep-link legado `?wm=maintenance` abre Webmaster em `header`, anuncia e foca o toggle (D2). **Microcopy/UI:** `Archivo` self-hosted (U4, WOFF2 OFL do site) no lugar de `Fraunces`, chips de status acima do título, ações de linha em `IconActionButton` (tooltip = `aria-label`, grupo `Ações para {título}`), `Preview` com `aria-pressed` (ligado em ≥1024px, desligado abaixo — U2) e rodapé `{palavras} · {caracteres} · ~{min} min de leitura` no editor (U3/R8), selo `Pronto para revisão · Direitos autorais confirmados` (editor) e `Sem pendências` (estruturais), `Acervo` com slug legível `/{coleção}/{slug}` + `Abrir no portal (nova aba)` + `Criar cópia para edição`, confirmação de exclusão com nova redação, Rascunhos com skeleton e vazio com `Limpar filtros`, `Arquivos` com `Blocos | Lista` persistente, `Equipe e Permissões` (h1, skeleton, região rotulada), Login isolado em chunk lazy com `Central Editorial · Estude Marxismo`, e rótulo `Movido para a lixeira` (R4). Testes novos: `apps/api/tests/dashboard.test.ts`, `apps/web/tests/sidebar.test.tsx`, `sidebar-maintenance.test.tsx`, `dashboard-home.test.tsx`, `site-catalog-redesign.test.tsx`, `editorial-text.test.ts`; `webmaster-tabs.test.tsx`, `webmaster-tab-parse.test.ts`, `webmaster-maintenance.test.tsx`, `app.test.tsx`, `shell-sticky-footer.test.tsx`, `app-version-footer.test.tsx` reescritos. Bump minor 0.14.0 → 0.15.0.

## [0.14.0] - 2026-12-26

### Alterado

- **Paleta v2.3.0 do portal no CMS — decisão D8 (issue #200):** o `:root` de `apps/web/src/index.css` passa a espelhar o tema Papel do site (`--bg-paper` `#f2f2f0`, `--surface-card`/`--surface-pure` `#fafafa`, `--surface-subtle` `#e9e9e5`, `--ink` `#191918`, `--ink-secondary` `#585751`, `--ink-muted` `#67665f`, `--accent` `#9e1526`, `--accent-hover` `#7a0f1c`, bordas `#c8c8c2`/`#a9a9a2`/`#898884`/`#585751` e sombras na tinta `rgb(25 25 24 / …)`), com o token novo **`--on-accent`** (`#faf6ef`, 7,53:1 sobre o accent) substituindo os 25 `text-white` sobre accent/destrutivos; `.preview-theme-papel` e `.preview-theme-sepia` passam a espelhar `.paper`/`.sepia` byte a byte (o tema escuro já era idêntico ao site e não mudou); anel de foco e segmentado marcado usam a tinta nova do accent, o thumb do switch vira `var(--surface-pure)` e o `.mdx-chip-termo` usa `var(--accent-hover)`; o estado inválido do input passa a usar `--state-error`/`--state-error-soft`/`--state-error-strong`; os hex de marca saem de `ConnectionsGraph.tsx` (`var(--accent)`/`var(--bg-paper)`) e o `#FFFFFF` do termo selecionado do `MdxPreview` vira `var(--pv-bg)` (o `on-accent` de cada tema do preview, ≥ 4,5:1 nos três). Teste anti-drift novo `apps/web/tests/design-tokens.test.ts`: zero `#fff`/`#ffffff` em `apps/web/src`, `:root`/`--pv-*` = tabela do mapa §8.3 do `docs/design-system/README.md`, pares textuais ≥ 4,5:1 e borda de controle ≥ 3:1 calculados do próprio CSS e zero `text-white`. O item 13 do §8.4 (cores semânticas por tela) fica para card próprio (risco D8-R3). Bump minor 0.13.0 → 0.14.0.

### Corrigido

- **Banner de erro do publish — fallback da microcopy no 422 sem a chave `message` (issue #191, card `t_c955c595`):** `describePublishError` (`apps/web/src/lib/api.ts`) lia a mensagem do servidor por `error.message`, mas o `requestJson` troca corpo sem `message` pelo placeholder `Erro HTTP <status>` — um `422 PUBLISH_SECRET_SCANNING_BLOCKED` sem a chave `message` mostrava “Erro HTTP 422” em vez da microcopy de `PUBLISH_FRIENDLY_MESSAGES` (só `message: ''`/`'   '` caía no fallback). Agora a mensagem do servidor é lida do corpo cru (`error.details.message`, via `readErrorString`) e o placeholder não conta como texto do servidor; o pass-through das três mensagens por `stage` continua igual. Teste novo em `apps/web/tests/publish-error-push-protection.test.ts` passa pelo `cmsApi.publishDraft` (corpo do 422 sem `message` → `error.message === 'Erro HTTP 422'` → microcopy da UI). S2 do review do PR #186. Doc: `docs/arquitetura-cms.md` § Motor de publicação.
- **Banner de erro do publish — mensagem por `stage` do servidor e rodapé não absoluto (issue #189, card `t_2362c07f`):** `describePublishError` (`apps/web/src/lib/api.ts`) repassa a `message` do servidor no `422 PUBLISH_SECRET_SCANNING_BLOCKED` (`SERVER_AUTHORITATIVE_ERROR_CODES`), então as três mensagens por `stage` — `push`, `pr` com a branch compensada ("o CMS removeu a branch e nenhum Pull Request foi aberto") e `pr` sem compensação ("ela NÃO foi removida: remova a branch editorial manualmente antes de republicar") — chegam ao banner; a microcopy de `PUBLISH_FRIENDLY_MESSAGES` fica só como fallback quando o 422 não traz `message`. O rodapé do `PublishErrorBanner` (`apps/web/src/components/SiteCatalogFeedback.tsx`) deixa de afirmar em absoluto "Nenhum Pull Request foi aberto — você pode tentar de novo com segurança" (falso num 500 de `commitPublishBookkeeping` depois de `createPullRequest`, quando o PR já existe) e vira condicional ("Se o Pull Request já tiver sido aberto, confira-o no GitHub antes de tentar de novo"). Testes: `apps/web/tests/publish-error-push-protection.test.ts` (pass-through dos três textos + fallback sem `message`), `apps/web/tests/publish-progress-feedback.test.tsx` (banner com `stage: 'pr'` compensado/não compensado e rodapé), fixtures S2 dos painéis (`apps/web/tests/helpers/push-protection.ts`). Doc: `docs/arquitetura-cms.md` § Motor de publicação.
- **Push protection 422 — follow-ups do review do PR #180 (issue #183, card `t_a84773f5`):** (P1) o `hint` do 422 (`SECRET_SCANNING_BLOCKED_HINT`), a microcopy da UI e o runbook (`docs/runbooks/incidentes.md`) deixam de mandar abrir a `bypassUrl` gerada pelo push do **GitHub App** (a URL `…/unblock-secret/<token>` só abre para quem fez o push — outro usuário recebe `404`; o App não tem identidade de usuário e não é isento) e passam a descrever o caminho real: revisar/remover o segredo e, em falso positivo, quem tem privilégio de bypass refaz o push com a própria identidade e abre a URL gerada para o push dele. (P2) `extractPushProtectionLocations`/`GitPushError.locations` registram `locations` (`arquivo:linha`, sem o token da URL) no log `site.publish.push_failed` e na auditoria `draft.publish_secret_scanning_blocked` — o `reason`/`detail` cortam em 500 chars, antes da localização no GH013; o runbook é corrigido (a URL só existe na resposta HTTP). (S1) `stage: 'pr'` ganha mensagem própria (`SECRET_SCANNING_BLOCKED_PR_HINT`/`SECRET_SCANNING_BLOCKED_PR_COMPENSATED_HINT`) e compensa a branch já empurrada (`deleteRemoteBranch` best-effort; falha vira o alerta `publish.secret_scanning_compensation_failed`). (S2) os painéis estruturais (`Webmaster{Navigation,Footer,Faq,Categories}Panel`) passam a usar `describePublishError` e renderizar `details`/`bypassUrl` no banner de outcome. Testes: `apps/api/tests/publish-secret-scanning-blocked.test.ts`, `apps/web/tests/publish-error-push-protection.test.ts` e os quatro testes de painel (`webmaster-{navigation,footer,faq,categories}.test.tsx`).
- **Push protection do GitHub no publish → `422 PUBLISH_SECRET_SCANNING_BLOCKED` com a URL de bypass (card `t_3a447d62`):** o publish empurra a branch editorial por `git push` e a push protection (ligada nos 3 repos pelo card pai `t_29853cda`) recusa o envio de conteúdo com cara de segredo com **GH013** (`GITHUB PUSH PROTECTION`/`Push cannot contain secrets`) e a URL `…/security/secret-scanning/unblock-secret/<token>` — antes isso aparecia ao autor como falha genérica de publish. Novo subcódigo `GitPushSubcode` **`SECRET_SCANNING_BLOCKED`** (`classifyGitPushFailure` avalia a push protection ANTES de `rejected`/`BRANCH_CONFLICT`, porque a rejeição do GH013 contém `[remote rejected]`; `pushBranch` extrai a URL do output **completo**, já que ela fica além dos 1000 chars do `detail`), `GitPushError.bypassUrl` e o módulo `apps/api/src/git/push-protection.ts` (sinais, extração da URL e instrução acionável `SECRET_SCANNING_BLOCKED_HINT`, além do parser do corpo `secret_scanning` da API). Contrato HTTP em `describeGitPushError`/`describeSecretScanningBlockedApiError` (`apps/api/src/observability/errors.ts`): **422 `PUBLISH_SECRET_SCANNING_BLOCKED`** com `stage: 'push'`, `subcode` e `bypassUrl` (`null` quando ausente). A variante de **API** (`createGitHubAppClient.createPullRequest` recebendo 409/422 com `secret_scanning` no corpo → `SecretScanningBlockedError`) cai no mesmo contrato com `stage: 'pr'`; a criação do PR entrou no mesmo `try` do push em `routes/publish.ts` (auditoria `draft.publish_secret_scanning_blocked` + alerta `publish.secret_scanning_blocked`). As rotas estruturais (navegação/rodapé/FAQ/categorias) passaram a propagar o status do descritor (antes forçavam 502 fora do 409). Um 422 não relacionado (`ASTRO_CHECK_FAILED`/erro 422 sem `secret_scanning`) continua genérico. Na UI, `describePublishError` (`apps/web/src/lib/api.ts`) mostra a mensagem acionável e a `URL de bypass (GitHub)` nos detalhes. Testes: `apps/api/tests/publish-secret-scanning-blocked.test.ts` (GH013 real via hook `pre-receive` contra remoto *bare* + rota 422 + corpo da API + regressão do 422 genérico) e `apps/web/tests/publish-error-push-protection.test.ts`. Runbook: `docs/runbooks/incidentes.md`.

## [0.13.0] - 2026-12-20

> Seção reconstruída a partir do bloco `[Unreleased]` presente na tag `v0.13.0` (`dff63ba`,
> 2026-12-20) — a promoção não foi feita no commit da tag. Reúne o que entrou desde `[0.12.0]`:
> `6a0984e` (0.12.0), `15e9274` (bump `0.12.0 → 0.12.1`, sem tag nem seção) e `dff63ba` (bump
> `0.12.1 → 0.13.0`, tag `v0.13.0`).

### Adicionado

- **Área do Webmaster — abas WAI-ARIA, deep-link `?wm=<slug>`, keep-alive e erro isolado por aba (issue #153):** novo componente `apps/web/src/components/WebmasterTabs.tsx` agrupa os 5 módulos em **Operação** (`Modo manutenção`, aba padrão) e **Conteúdo do site** (`Cabeçalho e menus`, `Rodapé`, `Categorias`, `FAQ`) num `tablist` com `aria-selected`/`aria-controls` e 5 `tabpanel` sempre no DOM (`hidden` quando inativos). **Deep-link** por query string com `replaceState`: ausente, vazio ou desconhecido cai em `maintenance` e normaliza a URL; sair da seção remove o parâmetro; o gate `canManageWebmaster` precede o parse (`useWebmasterDeepLink.ts`) — `?wm=` nunca concede acesso nem dispara GET. **Keep-alive** por `hidden`: a aba visitada permanece montada, e estado e publicação em andamento sobrevivem à troca. Cada aba lazy tem **`TabErrorBoundary`** próprio — falha de chunk vira `role="alert"` com "Tentar de novo" (recria o `React.lazy` e devolve o foco ao `tabpanel`) e "Recarregar a página" (saída para chunk 404 pós-deploy); erro de render usa mensagem própria (`Falha ao exibir o editor de …`) e o `componentDidCatch` loga só o nome do erro e o rótulo da aba. **A11y:** `h2` focado ao entrar, roving tabindex com `←`/`→`/`Home`/`End` e wrap-around, alvos `min-h-11` (44 px) no mobile, `InlineConfirm` de aba oculta fechado via `useResetWhenHidden` (U2) e `motion-reduce:animate-none` no spinner do `DeferredBoundary`. Testes: `apps/web/tests/webmaster-tabs.test.tsx`, `tab-error-boundary.test.tsx` e `webmaster-tab-parse.test.ts`.

### Alterado

- **Área do Webmaster reorganizada em abas (issue #153):** os 5 módulos saem do empilhamento vertical (`App.tsx` deixa de renderizar a lista estática `WEBMASTER_AREAS`) e a abertura passa a montar **1/5** painéis (`WebmasterMaintenancePanel` síncrono — U3); os 4 editores seguem em `React.lazy` + `DeferredBoundary`. `canManage` default `false` (fail-closed) também nos 5 painéis (igual ao container). `WCAG_FILTER` do axe ganha `wcag22aa` — no jsdom a tag mapeia só `target-size` e não mede layout; a evidência real de WCAG 2.2 vem do e2e em Chromium (5 abas + `ValidationSummary` com ≥2 itens, com `target-size` em `passes` — achado N-7) e da verificação manual registrada em `docs/arquitetura-cms.md` (contraste, 2.4.11, 2.5.7, 2.5.8, 3.2.6, 3.3.7 e 3.3.8). Orçamento do payload inicial revisto de 456 → 460 kB bruto (medido 456,52 kB; gzip 132,31 / 140 kB), com plano em `scripts/check-bundle-budget.mjs` e `docs/arquitetura-cms.md`.

### Corrigido

- **`ValidationSummary` — alvo dos links ≥ 24×24 px (WCAG 2.5.8 AA; achado O6 do review `webmaster-reorganizacao`, rodada 3):** cada item do summary (`<a>` com `text-xs` dentro de `ul.space-y-1`) media **16 px de altura** e 4 px de vão; com **≥2 itens** — ex.: aba **Categorias** com o catálogo vazio (instalação nova/migração sem seed → 7 itens: "sem categorias" + 6 canônicas ausentes) — o `axe-core` 4.14.1 (`wcag22aa` → `target-size`) reprovava com impacto `serious` (4 nós; `a[href$="#category-issue-1"]`: "532.6px by 16px, should be at least 24px by 24px"). O `<a>` passou a `min-h-6 py-1 items-center` → **24 px de altura** medidos em Chromium real (0 violações; `target-size` em `passes`), com o mesmo resultado para 2 itens (duas categorias sem descrição). O e2e `e2e/editorial-flow.spec.ts` ganhou o caso **"ValidationSummary com ≥2 itens (Categorias vazias) sem violação de target-size (2.5.8)"**: intercepta `GET /api/catalog/categories` com catálogo vazio, asserta 7 links com caixa ≥ 24×24 px e audita com `wcag22aa` em navegador real — o caso das 5 abas só cobria o estado válido (seed canônico não renderiza o summary). Doc: `docs/arquitetura-cms.md` § 2.5.8.

- **E2E da Área do Webmaster — auditoria deixa de poder passar vazia quando a regra não roda (achado N-7 do review `webmaster-reorganizacao`, rodada 3):** o helper `expectNoBlockingViolations` filtrava só `violations` (`serious`/`critical`); se uma versão futura do `axe-core` remapeasse a tag `wcag22aa` (hoje mapeia só `target-size`/2.5.8), a auditoria das 5 abas passaria sem nunca ter medido alvo — o mesmo modo de falha do U7 no jsdom (R2-2). O helper passou a exigir `target-size` em `results.passes` (a regra rodou e passou), com mensagem que nomeia a aba; o caso do `ValidationSummary` (O6) já assertava. Prova por mutação reversa: sem `wcag22aa` no `withTags` (remapeamento simulado) o helper antigo passa e a asserção nova falha; com a tag, e2e 5/5. Doc: `docs/arquitetura-cms.md` § 2.5.8.

- **Gate de testes do CI determinístico: `VITEST_MAX_WORKERS=4` no job `quality` (card `t_9fe1208b`, follow-up do review do PR #157):** sob o paralelismo default do Vitest (`availableParallelism() − 1`) o caso pesado de `apps/web/tests/editor-and-preview.test.tsx:109` (Estúdio Modular; **1,6 s** isolado) cruzava o `testTimeout` de 15 s e o gate podia ficar vermelho de forma intermitente — reproduzido em `main` com 1 falha em 753. O `env` do job `quality` em `.github/workflows/ci.yml` passa a fixar **4 workers** (o Vitest 4 lê a variável nativamente, sem mudança de config); validado em **3 execuções consecutivas** de `npm run test:coverage` (753/753 em 96 arquivos). O `testTimeout` global **não** foi afrouxado — o teto continua sendo o sinal de regressão. Fundamento e números em `docs/arquitetura-cms.md` (§ Determinismo do gate de testes no CI).
- **`min-release-age` adotado no `.npmrc` (cards `t_9fe1208b` / `t_0915f0ba`; achado MEDIUM do Semgrep no `.npmrc`):** a avaliação inicial — "a chave não existe no npm 11" — partiu de **premissa falsa** e foi reprovada no review do PR #160 (card `t_17512a0f`, A1). A chave existe desde o npm **11.10.0** e o npm do CI (**11.21.3**, Node 24 via `.node-version`) a suporta; o `npm ci` **não** é afetado (instala exatamente o lockfile). O `.npmrc` passa a fixar `min-release-age=7` + `min-release-age-exclude[]=@estudemarxismo/*` — carência de 7 dias contra pacotes recém-publicados, com o escopo da própria organização fora da carência para não atrasar o release. A chave satisfaz a regra Semgrep `npm-missing-minimum-release-age` (`7 ≥ 7`; `semgrep scan` no `.npmrc` → 0 findings). Fundamentação e evidências em `docs/arquitetura-cms.md` (§ Determinismo do gate de testes no CI e adoção do `min-release-age`).
- **Backup offsite — pendências do review `backup-degraded-r2` (M1 + S1–S4, `t_e01db8e3`):** (M1) `BACKUP_R2_PREFIX` deixa de contar como "R2 parcial" — tem default (`backups`) e sozinho não habilita o offsite, então copiar o `.env.example` sem R2 **não** deixa mais o ciclo `degraded:true` + ping `/fail` para sempre (e o log do `uploadOffsite` passa a usar o `r2Partial` do `resolveConfig`, sem contradizer `degraded:true`); (S1) `BACKUP_NETWORK_TIMEOUT_MS` passa a exigir **inteiro decimal estrito** (`3e4` deixava de virar 3 ms) com teto de produto `600000` — acima disso cai no default, evitando o `TimeoutOverflowWarning` que estourava o timer para 1 ms e o `RangeError` do `AbortSignal.timeout` — e o sinal é criado **dentro** do `try` do `fetchQuiet`, honrando o contrato "nunca lança" (antes o `RangeError` do ping fazia `runBackup` **rejeitar** em vez de devolver o resultado); (S2) runbook §3.2/§3.3 corrigido — um único `/fail` já marca o check **Down** na hora (o *grace* só vale para check atrasado); (S3) retro-spec `backup-restore-r2` sincronizada (`degraded` no resultado, `BACKUP_NETWORK_TIMEOUT_MS`, logs novos); (S4) teste de spawn do `restore.key_on_argv` (B9) e fixtures de e-mail no TLD reservado `.test`. Testes: `apps/api/tests/backup-sqlite.test.ts` (60 → 70).
- **Backup offsite: ciclo degradado explícito no dead-man switch + timeout de rede (achados B1/B4 do review `backup-restore-r2` e residuais R1/R2 de `t_ce6d19f1`, refs #16):** o snapshot local continua `ok:true`, mas o ciclo passa a marcar **`degraded:true`** e pingar `<url>/fail` no Healthchecks sempre que o offsite **não existe de fato**: (a) **`BACKUP_R2_*` parcial** — alguma variável definida sem as quatro obrigatórias (novo `warn backup.upload_config_partial` com os nomes em falta; `resolveConfig` expõe `r2Partial`); (b) **R2 completo sem `BACKUP_ENCRYPTION_KEY`** — upload recusado (nunca subir em claro) mas o monitor ficava verde; (c) **R2 completo + chave + upload falhou** (rede/`4xx`/`5xx`/timeout) ou a **verificação pós-PUT** falhou (`uploaded:false`). Sem nenhuma `BACKUP_R2_*` o no-op intencional segue verde (sem `degraded`). O `fetchQuiet` passa a ter **timeout obrigatório** (`AbortSignal.timeout`, `BACKUP_NETWORK_TIMEOUT_MS` default `30000`, `0`/negativo/ inválido cai no default) no `PUT`, no `HEAD` da verificação e no ping, com logs distintos `backup.upload_timeout` / `backup.healthcheck_timeout` — um endpoint pendurado não trava mais o job agendado. Runbook §3.2/§3.3 e `.env.example` atualizados; testes novos em `apps/api/tests/backup-sqlite.test.ts` (PUT rejeitado/5xx, R2 parcial, no-op, timeouts, `resolveConfig`).
- **Hardening do ciclo de backup/restore (achados B6–B10 do review `backup-restore-r2`, refs #16):** (B6) upload ao R2 com **hash e corpo por *stream*** (`hashFile` + `createReadStream` + `Content-Length`) — o snapshot não é lido inteiro em memória (RSS O(1) mesmo com DB de centenas de MB); (B7) **verificação pós-PUT**: após o `PUT`, um `HEAD` SigV4 assinado confere `Content-Length`/`ETag` do objeto no bucket e só então loga `backup.uploaded` (`verified:true`) — objeto ausente/truncado/divergente vira `warn backup.upload_verify_failed` (`uploaded:false`, ciclo degradado) em vez de aparecer só no dia do restore; (B8) runbook §3.4 com **lifecycle (35 d em `backups/`), versioning e Object Lock** do bucket R2 (follow-up `t_51eae19c`); (B9) `--key` na CLI avisa (`warn restore.key_on_argv`) e é documentado como só para drill local — em produção a chave vem de `BACKUP_ENCRYPTION_KEY`; (B10) o restore **recusa** um SQLite íntegro de outro sistema (exige `schema_migrations`, `users`, `content_items`, `content_revisions`, `audit_logs`) com `error restore.wrong_database` (`WRONG_DATABASE`) antes de gravar. Testes em `apps/api/tests/backup-sqlite.test.ts` (truncado ⇒ warn; SQLite alheio ⇒ recusa). Bump 0.12.0 → 0.12.1 (fix = patch) no commit `15e9274`; a `0.12.1` não teve tag nem seção — consolidada em `[0.13.0]`.

## [0.12.0] - 2026-12-20

### Added

- **Tela de Revisão Editorial — abas (Prévia · Comparação · Checklist), thread e aprovação em 1 clique (issue #15, Fase 3.4, FE):** o revisor ganha um workspace único (`apps/web/src/components/review/`) aberto pelo botão **"Revisar"** da fila, em vez de comparar "de memória". A aba **Prévia** reusa `MdxPreview` e o registro `lib/structure-preview.ts` (sem editor/player paralelo); a **Comparação** só renderiza o `DraftDiff` calculado no servidor (campo-a-campo em `<dl>` + linhas `+`/`−`/`=` com `aria-label` — nunca depende de cor); o **Checklist** é o *gate* da aprovação: C1 (campos obrigatórios + direitos autorais via `validateSiteContentPayload`) e C2 (grafo via `POST /:id/validate-graph`) **bloqueiam**, C3 (comentários abertos) e C4 (diferenças) **avisam**, e o botão **"Aprovar e abrir PR"** fica desabilitado *com o motivo escrito* (`aria-describedby`). A **thread de comentários internos** (`POST /:id/comments`, `POST /:id/comments/:id/resolve`) aceita âncora de campo (`title`/`bodyMdx`/`payload`) e resposta (`parentCommentId`), preserva resolvidos em `<details>` e escapa o corpo como texto; **Solicitar ajustes** reusa `RejectReasonPanel` + `POST /:id/status` (`changes_requested` com nota). O card de **PR/CI** exibe `prStatus`/`ciStatus` honestos (`queued`→`success`; sem check-runs ao vivo) com "Ver no GitHub" e "Atualizar status" (`POST /:id/sync-pr`) — o merge continua no GitHub (ADR-0014). Os 5 métodos do contrato entraram em `lib/api.ts` (`getDraftDiff`, `createReviewComment`, `resolveReviewComment`, `validateDraftGraph`, `syncDraftPr`) e a listagem passou a mostrar **status do PR/CI** por rascunho. Lógica pura testável em `lib/editorial-review.ts` (thread, checklist e diff) e `lib/editorial-status.ts:describePrStatus`; `STATUS_LABELS`/`STATUS_BADGE_STYLES` viraram fonte única fora do `App.tsx`. Testes: `apps/web/tests/{editorial-review.test.ts,review-workspace.test.tsx}` (fluxo comentar → resolver → solicitar ajustes, aprovação em 1 clique, bloqueio do checklist, diff e a11y). Orçamento do bundle reavaliado (450→456 kB brutos, gzip 130,86/140) — ver `docs/arquitetura-cms.md`. Versão do pacote fica para o card de ENTREGA.
- **Revisor + data da revisão de direitos autorais no editor, em modo leitura (issue #52, follow-up de FE):** com os campos **`copyrightReviewedBy`/`copyrightReviewedByName`/`copyrightReviewedAt`** já publicados no contrato do `Draft` (`@estudemarxismo/shared@1.3.0`), o `TextAnalysisEditor` passa a exibir, no bloco **Revisão de direitos autorais** da aba de metadados, o **responsável + data** da confirmação quando o rascunho está em **somente leitura** (`pr_open`/`published`) — `Revisado por <nome> em <data>`, reusando `formatReviewDate` e **sem regra de negócio na UI**. A renderização é **defensiva**: sem nome e sem data (ou em rascunho virtual, que nunca foi persistido) o bloco não aparece; com apenas um dos dois, a frase parcial correspondente é exibida. Testes: `apps/web/tests/copyright-provenance.test.tsx` (presença, presença parcial e ausência).

### Changed

- **Revisão Editorial — backend consome o contrato publicado no lugar dos tipos locais (issue #15, follow-up da release 1.4.0):** com `@estudemarxismo/shared@1.4.0` pinado em `apps/api`/`apps/web` (e `DraftWithPrIntel` já removido no bump), sai o último tipo local que espelhava o contrato do #15: `ReviewCommentWithThread` deixa de existir (`mapReviewCommentRow` devolve o **`ReviewComment`** do pacote) e as `interface`s `DraftDiffField`/`DraftDiffLine`/`DraftDiffResult` de `services/draft-diff.ts` dão lugar a **`DraftDiff`/`DraftDiffField`/`DraftDiffLine`** (`DraftDiffSchema`; `buildDraftDiff` → `DraftDiff`). O `POST /api/drafts/:id/comments` para de ler `parentCommentId`/`fieldPath` do corpo cru (`rawRecord`) e passa a consumir o **`CreateReviewCommentInputSchema`** publicado, que já valida os dois campos — o `trim` e o teto de 200 caracteres do `fieldPath` permanecem apenas como normalização (vazio ⇒ sem âncora). Guard novo `apps/api/tests/shared-contract-adoption.test.ts`: varre `apps/api/src` e falha se um tipo local voltar a redeclarar campo de `Draft`/`ReviewComment`/`DraftDiff`; prova pelo schema do pacote que âncora/thread com tipo errado respondem `400 VALIDATION_ERROR` com `issues.parentCommentId`/`issues.fieldPath`; e o `GET /api/drafts/:id/diff` passa a ter o payload validado no `DraftDiffSchema` em `apps/api/tests/editorial-review.test.ts`.

### Fixed

- **Backup/restore do SQLite — atomicidade (achados B2/B3/B5 do review `backup-restore-r2`):** a retenção passa a receber o snapshot **recém-criado** como `protect` (antes, com `BACKUP_RETENTION_DAILY=0` o ciclo **apagava o arquivo que acabara de gerar**, e com `0 + 0` não sobrava nenhum backup) e `BACKUP_RETENTION_DAILY + BACKUP_RETENTION_WEEKLY = 0` é recusado no boot com `config_invalid`. `encryptFile` grava `<dest>.tmp` e só promove ao nome final no `rename` (falha ⇒ `backup.encrypt_failed`/`ENCRYPT_FAILED`, sem `.ct` órfão nem artefato parcial com nome definitivo, e a cópia **em claro** é removida). O restore grava `<out>.tmp` no **mesmo diretório**, faz `fsync` e só então `rename` (falha ⇒ `WRITE_FAILED` com o banco anterior **intacto** — o caminho de recuperação nunca deixa `/data/cms.db` truncado). A retenção também varre temporários órfãos de ciclo interrompido (`cms-backup-*.plain|.ct|.tmp` com mtime > 1 h). Runbook §5/§6 atualizado; testes: `apps/api/tests/backup-sqlite.test.ts` (+7 casos).
- **Flake de ambiente: esperas de 1 s do Testing Library × chunks lazy sob 32 workers (follow-up de #57, refs #54/#71):** com o paralelismo default (≈ nº de CPUs), o `import()` dinâmico do `RichMdxEditor`/`MdxPreview`/`DraftEditor`/`DraftHistoryTimeline` passava de **1 s** e `findByRole`/`waitFor` desistiam no default de **1000 ms** do Testing Library — falha intermitente (`Unable to find role="textbox" … "Editor rico do conteúdo"`) sem regressão de código, que bloqueava commits no husky. O novo `apps/web/tests/setup.ts` (`test.setupFiles` no `vitest.config.ts`) eleva `asyncUtilTimeout` para **5000 ms** em jsdom e os casos historicamente flaky (`a11y.test.tsx`, `app.test.tsx`) declaram `{ timeout: 5000 }` inline. É **teto, não retry**: um editor que não renderiza continua reprovando a mesma asserção (após 5 s). Reprodução determinística do RED/GREEN: chunk mockado com 1,2 s de latência falhava em 1029 ms antes e passa depois; editor que nunca monta falha em 5045 ms. Doc: `docs/arquitetura-cms.md` (§ a11y, esperas assíncronas).
- **Estrutura do Webmaster — edição bloqueada em `pr_open`/`published` (achado W2 do review `webmaster-endpoints-review.md`):** depois do publish estrutural a linha passava a `pr_open`, mas `PATCH`/`PUT` continuavam aceitando edição — o CMS mostrava o valor novo e o Pull Request/branch permanecia com o antigo, então o site recebia o valor antigo no merge (estado mentiroso, o mesmo que os drafts bloqueiam com `REVISION_LOCKED`). Agora `PATCH`/`DELETE` de `navigation_items`, `faq_groups`/`faq_items` e o `PUT` de `site_settings` respondem **`409 REVISION_LOCKED_STRUCTURE`** em `pr_open`/`published` (sem escrever nem auditar update), com o caminho de reabertura na mensagem: `POST .../:id/status` com `{"status":"changes_requested"}` a partir de `pr_open` ou `archived → draft` a partir de `published`, seguido de nova publicação (o publish reusa a branch e atualiza o PR). O estado é relido **dentro** da transação de escrita (ADR-0010 Errata 2), fechando a corrida publish→save; o `DELETE /settings/:key` continua permitido (é a transição para `archived`). Testes: `apps/api/tests/structure-revision-lock.test.ts` (HTTP em `pr_open`/`published`, `draft`/`in_review`/`changes_requested` editáveis, reabertura + republicação e corrida P→S determinística).
- **Publish: `timeout` + `maxBuffer` em *toda* execução de Git (achado A1 do review de 20/12; `t_cc264810`):** `SiteRepoService.runGit` rodava `execFile('git', …)` só com `cwd`/`env` — sem `timeout` e sem teto de saída. Como `withRepoLock` serializa *todas* as operações do clone e o `publish-lock` não expira, um `git fetch`/`push`/`ls-remote` pendurado (rede, DNS, GitHub lento, proxy) congelava a fila inteira: o publish ficava indisponível até o restart do container, sem watchdog. Agora cada comando Git roda com `timeout` configurável por `GIT_TIMEOUT_MS` (default `120000` ms, validado como `ASTRO_CHECK_TIMEOUT_MS` — valor inválido cai no default) e `maxBuffer` de 10 MB; o estouro vira `GitPushError('TIMEOUT')` → **502 `PUBLISH_GIT_PUSH_FAILED`** (`subcode: 'TIMEOUT'`) com log `site.git.timeout` e auditoria `draft.publish_push_timeout` — nunca um 500 genérico. O `detail` auditado é redigido (sem `-c http.extraHeader=…`, o token não entra em `audit_logs`/alerta) e a fila do clone é liberada, então a próxima operação do mesmo clone roda. A spec `docs/specs/publicacao-via-pr.md` §3.2 deixou de afirmar um timeout que só existia no runner de `npm`/`astro` (invariante R17 + caso de borda B19). Testes: `apps/api/tests/publish-git-timeout.test.ts` (hook `pre-push` que dorme 5 s, fila liberada) e o caso 502+auditoria em `apps/api/tests/publish-hardening.test.ts`.
- **Publish: fallback de 422 do PR confere `head`/`base` e cache do token sobrevive a `expires_at` inválido (achados A8/A9 do review de 20/12; `t_59196bbd`):** no 422, `createPullRequest` consultava `?head=owner:branch` e devolvia `list[0]` **sem validar** o PR — um 422 por outro motivo (ex.: validação) com qualquer PR aberto na mesma branch mascarava o erro real; agora só devolve um PR cujo `head.ref` **e** `base.ref` confiram com o pedido (senão o erro 422 original sobe). No cache do *installation token*, `Date.parse(data.expires_at)` sem validação virava `NaN` ⇒ `NaN - now > margin` é sempre falso ⇒ cada publish minava um token novo (latência + risco de rate limit); `expires_at` num formato inesperado agora cai num TTL de reserva de **50 min** (o GitHub emite ~1 h) e o cache volta a acertar. Testes: `apps/api/tests/github-app.test.ts` (A8: head/base divergentes, PR certo entre dois, lista vazia; A9: TTL de reserva com relógio falso + controle com `expires_at` válido).
- **Hierarquia da navegação — `PATCH /api/webmaster/navigation/items/:id` passa a validar `parentId` (review `t_a6e611fd`, achado W1):** o PATCH aceitava **qualquer** id — pai de outro menu (o item era promovido a topo no `navigation.ts` publicado), o **próprio item** (auto-pai) ou um descendente (ciclo), e nesses dois últimos o item **desaparecia** do arquivo publicado sem erro. Agora o POST e o PATCH compartilham o helper `validateNavigationParent` (`routes/webmaster-structure.ts`), que lê os itens do menu numa **única consulta** (Map id → `parentId`, sem N+1) e caminha pela cadeia de ancestrais: pai inexistente/soft-deletado/de outro menu ⇒ **`404 NAVIGATION_ITEM_NOT_FOUND`**; auto-pai ou descendente ⇒ **`400 VALIDATION_ERROR`** com `issues.parentId`. Em profundidade, o **publish** ganhou `validateNavigationHierarchy` (`services/navigation-serializer.ts`): `parentId` fora do menu ou ciclo — estado que o PATCH antigo gravava, ou escrita direta no banco — reprova com **`400 NAVIGATION_VALIDATION_ERROR`** (lista `{ path, message }`) e **nenhum commit/PR é feito**, em vez de o serializer promover o item ao topo ou descartá-lo em silêncio. Aproveita para restringir o charset de `navigation_menus.code` (vira sufixo do ref `editorial/navigation-<code>`): `NAVIGATION_MENU_CODE_PATTERN` = `^[a-z0-9][a-z0-9_-]{0,63}$` no POST e no PATCH de menus (sem espaço/`..`/`/`/maiúscula/hífen inicial ⇒ `400 VALIDATION_ERROR`). Testes HTTP em `apps/api/tests/webmaster-navigation-hierarchy.test.ts` (cross-menu, auto-pai, ciclo por descendente, pai excluído, anexar/desanexar válidos, publish sem item sumido e charset do código). Bump 0.11.0 → 0.11.1 (fix = patch).
- **Hierarquia do rodapé — `POST /api/webmaster/footer/publish` passa a validar a estrutura (follow-up do achado W1, review `t_a6e611fd`):** o publish montava as colunas e **descartava em silêncio** (`if (!parent) continue`) qualquer link cujo `parentId` não fosse uma coluna de topo — estado gravável pelo `PATCH /navigation/items/:id` antigo (cross-menu/auto-pai) ou direto no banco —, publicando um `footer.ts` diferente do que o webmaster vê no CMS. A validação de hierarquia saiu para o serviço compartilhado `apps/api/src/services/structure-hierarchy.ts` (`validateStructureHierarchy`, usado também pelo publish da navegação) e roda sobre **todas** as linhas do menu `footer_columns` antes de `buildFooterStructure`: pai fora do menu/soft-deletado, ciclo (auto-pai/descendente) e link cujo pai é outro link (o rodapé é `coluna → link`) reprovam com **`400 FOOTER_VALIDATION_ERROR`** + `errors[]` (`{ path, message }`) e **nenhum commit/PR é feito**. Semântica de coluna oculta documentada em `docs/arquitetura-cms.md`: `isVisible=false` na coluna oculta também os links dela no arquivo publicado (o publish continua válido — não é hierarquia corrompida). Testes HTTP em `apps/api/tests/webmaster-footer-publish-hierarchy.test.ts` (cross-menu, auto-pai, filho de link e coluna oculta). Fix sem bump próprio: a `0.11.2` chegou a ser planejada e não foi cortada — a entrada entra em `[0.12.0]`.

### Security

- **GitHub App: *installation token* fora do **argv** do Git e *mint* com permissões mínimas (achados A2/A3 do review de 20/12; `t_59196bbd`):** o header de autenticação era montado como `-c http.extraHeader="AUTHORIZATION: basic <base64>"` e passado ao `execFile` — `/proc/<pid>/cmdline` é **0444**, então qualquer usuário do host que lesse o argv decodificava de volta em `x-access-token:<token>` (base64 não é proteção). Agora a credencial vai por `GIT_CONFIG_COUNT`/`GIT_CONFIG_KEY_0`/`GIT_CONFIG_VALUE_0` no **env** do processo (`buildGitAuthEnv`, mesmo `http.extraHeader`, mesma semântica): em `/proc/<pid>/environ` o arquivo é **0400** (só o dono lê), a URL do remoto segue limpa e nada vai para `.git/config`. No *mint*, o publicador passou a pedir `permissions: { contents: write, pull_requests: write }` (`PUBLISHER_TOKEN_PERMISSIONS`) em vez de **herdar todas** as permissões do App — conceder algo a mais ao App, hoje ou depois, não amplia o token do publish (o provider do registry já fazia o certo com `packages: read`). Testes: `apps/api/tests/git-auth-env.test.ts` (fronteira do `execFile`: argv sem token nem base64, `GIT_CONFIG_*` só no processo remoto), `apps/api/tests/publish-hardening.test.ts` (bloco `#45 / A2`, incluindo um `git` real lendo `http.extraHeader` do env) e `apps/api/tests/github-app.test.ts`.
- **Allowlist de esquema nos hrefs da estrutura do site (achado W3 do review `webmaster-endpoints-review`):** o CMS aceitava **qualquer** esquema nos destinos de cabeçalho, rodapé e FAQ (`isExternalHref` usava `/^[a-z][a-z0-9+.-]*:/`), então `href: javascript:alert(1)` / `data:text/html,…` era gravado e **publicado** — o portal renderiza esses destinos crus em `<a href={item.href}>` (`SiteHeader.astro`, `SiteFooter.astro`, página do FAQ), configurando XSS armazenado clicável. A política passa a ser uma **allowlist fechada** — `https://`, `http://`, `mailto:`, `tel:`, caminho interno (`/…`) e âncora (`#…`) — implementada uma única vez no servidor (`classifyHref`/`isAllowedHref` em `apps/api/src/services/site-routes.ts`) e espelhada no cliente (`classifyHref` em `apps/web/src/lib/navigation-editor.ts`, usado pelos três editores). Defesa em duas camadas: a **borda** (`POST`/`PATCH` de `navigation/items` e `faq/items`) devolve `400 VALIDATION_ERROR` com `issues.href`/`issues.linkHref`, e os **serializadores** (`navigation`/`footer`/`faq`) recusam no publish (`NAVIGATION_VALIDATION_ERROR`/`FOOTER_VALIDATION_ERROR`/`FAQ_VALIDATION_ERROR`) — cobrindo o que já estava gravado no banco. `isExternal` segue **derivado** da classificação, URL protocol-relative (`//host`) e o bypass por TAB/CR/LF (`java\tscript:`) também são recusados. Testes: `apps/api/tests/site-routes-href-policy.test.ts`, casos novos nos três `*-serializer.test.ts` e em `webmaster-structure.test.ts`; `apps/web/tests/href-allowlist.test.ts`.
- **PII de ator fora do alcance de papéis de conteúdo — trilha de auditoria `webmaster`-only e histórico sem e-mail (achado A3/L1 dos reviews de auth e LGPD, `t_d4e07626`):** `GET /api/audit-logs` passou a exigir `webmaster` (`revisor`/`escritor` ⇒ `403 FORBIDDEN_ROLE`); antes, um `revisor` lia a trilha completa com `actor_email_snapshot` e `metadata` de mutações (`user.created` inclusive). `GET /api/drafts/:id/history` e `GET /api/pages/:id/history` deixam de devolver `actorEmail` a papéis de conteúdo (`resolveHistoryActor` em `apps/api/src/auth/actor-visibility.ts`): o campo vem `""` e a linha do tempo (`actorName`/`kind`/`action`/`createdAt`) fica intacta. Decisão registrada na spec `autenticacao-e-rbac` (R11/R12, D4) e em `docs/arquitetura-cms.md`. Testes: `apps/api/tests/audit-pii-scope.test.ts`.
- **Publicação sem PII do aprovador nas superfícies imutáveis do GitHub (decisão D2 do ADR-0014; achado W5 do review `webmaster-endpoints`):** os publishes estruturais (navegação, rodapé, FAQ e categorias) deixam de gravar nome/e-mail do aprovador no corpo do PR e no autor do commit. O commit passa a ser assinado pela identidade técnica do App e a linha de atribuição do PR não carrega dado pessoal, apontando para `audit_logs` (interno, só `webmaster`). Motivo: histórico de commits/PRs é imutável e `estudemarxismo/site` pode virar público. Testes: `apps/api/tests/webmaster-{navigation,footer,faq,categories}-publish.test.ts` (corpo sem e-mail + autor do commit).
- **Identidade do commit e atribuição do PR convergidas ao contrato do ADR-0014 §8.5 nos 6 fluxos (D2/A6):** o commit do CMS passa a ser autorado **e** commitado pelo GitHub App resolvido na própria fonte — `botCommitIdentity(GITHUB_APP_ID)` em `apps/api/src/git/site-repo.ts` (`estudemarxismo-cms[bot] <369241951+estudemarxismo-cms[bot]@users.noreply.github.com>`, com fallback do bot quando a env está vazia) — e `CommitBranchOptions` **perde `authorName`/`authorEmail` sem opção substituta**: um call site que tente reintroduzir identidade humana não compila. O corpo do PR usa a constante única `PUBLISH_ATTRIBUTION_LINE` (`apps/api/src/git/publish-attribution.ts`) nos 4 publishes estruturais **e** no publish editorial, que ainda montava `- **Aprovado por:** <nome> (<e-mail>)`. Testes: `apps/api/tests/pii-commit-identity.test.ts` (helper canônico/fallback, contrato sem os campos e commit real em repo fixture com `git log -1 --format='%an|%ae'` = App), `apps/api/tests/git-and-publish.test.ts` (fluxo editorial) e os 4 `webmaster-*-publish.test.ts` (corpo sem e-mail + constante).
- **`/api/health` deixa de expor o caminho do clone do site (achado A5, card `t_6f88eba1`):** o endpoint é **público** (*Bypass* no Cloudflare Access, por design — é o probe do `cloudflared`/UptimeRobot) e `checks.repo` devolvia `path` com o caminho absoluto do clone (`SITE_REPO_PATH`; em produção `/workspace/site`), entregando o layout interno do container a qualquer chamador anônimo. `checks.repo` passa a reportar apenas `configured`/`cloneExists`, e nenhum campo do payload carrega o caminho — o detalhe de diagnóstico fica nos logs. O healthcheck do `docker-compose.yml` usa só `r.ok`, então **não** há impacto operacional. Regressão: `apps/api/tests/health-deep.test.ts` varre todas as strings do relatório procurando o diretório do clone (pega o vazamento mesmo sob outro nome de campo).
- **LGPD — banco de dev deixou de guardar e-mail real (achado A7 do review `autenticacao-rbac`, refs #55):** `apps/api/data/cms-dev.db` (gitignored) tinha `webmaster@estudemarxismo.com.br` e o e-mail pessoal do escritor, violando a política de fixture com TLD reservado `.test`. Novo `scripts/sanitize-dev-db.mjs` (`npm run sanitize:dev-db`) reescreve `users.email`/`users.name` e **qualquer** coluna TEXT (inclusive `audit_logs.actor_email_snapshot` e JSON de auditoria) para fixtures derivadas do papel — `<role_code>@estudemarxismo.test` / `<Papel> de Teste` —, sem reproduzir o endereço real no código. É fail-closed (e-mail sem usuário correspondente aborta sem escrever), derruba e recria os triggers de imutabilidade em volta da transação, faz backup único `.bak-sanitize`, roda `VACUUM` e prova pelos **bytes** do arquivo que não sobrou resíduo (140 linhas reescritas, 0 bytes residuais). Docs de dev corrigidos (`docs/RECONSTRUCAO.md` §3.5.1 e `README.md`): `DEV_AUTH_EMAIL`/`INITIAL_WEBMASTER_EMAIL` usam `.test`, e o primeiro **não** semeia usuário — era a causa do e-mail real entrar no banco. Testes: `apps/api/tests/sanitize-dev-db.test.ts`.
- **Cifra do backup: `authTagLength` explícito no GCM (achado [ALTO] `javascript.node-crypto.security.gcm-no-tag-length`, card `t_7a1b3ad3`):** `decryptBuffer` chamava `createDecipheriv('aes-256-gcm', key, iv)` **sem** a opção, e o Node então inferia o tamanho da auth tag a partir do `setAuthTag` — era **padrão latente, não falha explorável**: o leitor fatia **sempre** `TAG_LEN` bytes para a tag e o guard de tamanho mínimo barra payload curto, então artefato com tag truncada era rejeitado antes e depois. O ganho é robustez para uma evolução do formato (tag de tamanho variável), não o fechamento de uma falha. As três chamadas GCM do script (`encryptBuffer`, `decryptBuffer` e `encryptFile`) passam a declarar `authTagLength: 16` (`TAG_LEN`). O **formato não mudou** (`EMBK1\n || iv 12 || tag 16 || ciphertext`): snapshots gravados antes da correção continuam legíveis — coberto em `apps/api/tests/backup-sqlite.test.ts` por um fixture literal gerado pelo código anterior, pela rejeição de tag curta e por um guard que exige a opção em toda chamada GCM do script (+4 casos).
- **Imagem de produção: `apk upgrade` no estágio `runner` (3 HIGH + 6 MEDIUM + 3 LOW fechados — 4 CVEs em `busybox`/`busybox-binsh`/`ssl_client`, entre elas `CVE-2026-124747` HIGH):** a base `node:24-alpine` publicada em 16/12/2026 embute `busybox` 1.38.0-r9 e o repositório Alpine v3.25 já publica r13 (correção da CVE). Medição real com `trivy image` na base + `apk upgrade` + `git`: **25 → 22 HIGH**, **12 → 6 MEDIUM** e **3 → 0 LOW**, zero achados novos; na imagem buildada o MEDIUM fica em **7** porque `@hono/node-server` (dependência nossa, card `t_7cedacd1`) acrescenta 1. Os 22 HIGH restantes são do `tar` 7.5.22 embutido no npm (correção só em `tar` 8.x, que nem o npm 11.21.3 nem o 12.2.3 adotaram) e ficam como risco upstream **registrado** em `docs/arquitetura-cms.md` §3 ("Base da imagem de produção e CVEs de infraestrutura"); remover o npm do runtime não é opção porque o publicador roda `npm ci`/`astro check` dentro do container (`apps/api/src/git/site-repo.ts`).
- **`@hono/node-server` 1.19.20 → 2.1.13 — bypass de middleware em `serveStatic` (GHSA-rmxm-3fg6-px4f / CVE-2026-118663):** o `serveStatic` decodificava o path uma **segunda** vez (o Hono já decodifica em `c.req.path`), então um path duplo-codificado (`/%2570rivate/x`) não casava o middleware montado por prefixo e ainda assim abria o arquivo no disco (CWE-174). Correção publicada em **2.1.3**; `apps/api` passa ao `latest` **2.1.13** (pin exato, `save-exact`), e o `npm audit` do monorepo fica em **0 vulnerabilidades**. Regressão travada em `apps/api/tests/serve-static-cve.test.ts` (piso da dependência, guarda de prefixo num harness com a ordem de montagem do `createApp` e SPA servida pelo `createApp` via `webDistDir` injetável). Fix sem bump próprio: a `0.12.1` chegou a ser planejada e não foi cortada — o pin entra em `[0.12.0]`.

### Test

- **QA de auth: critérios de aceite da spec §8 travados por código de erro (achado A4, refs #35):** a suíte deixa de afirmar só o `status` e passa a provar o contrato `{ error }` que o front usa para decidir logout. `apps/api/tests/auth-and-rbac.test.ts` agora assere `401 INVALID_ACCESS_TOKEN` (expirado/`aud` errado/`iss` errado), `403 USER_NOT_PROVISIONED` e `403 USER_INACTIVE`, `401 LOGGED_OUT` (cookie sentinela do dev), o caso **B3** `503 AUTH_MISCONFIGURED` (JWT presente sem verificador — nunca anônimo; com o contraste `401 MISSING_ACCESS_TOKEN` sem header) e a matriz de `requireRole`: `403 FORBIDDEN_ROLE` para escritor/revisor em `/api/users` e para escritor no publish (o revisor atravessa o middleware e o handler responde `404 DRAFT_NOT_FOUND`). No web, `apps/web/tests/api-auth-failure.test.ts` prova o **R9** nos dois lados: o predicado `isSessionInvalidError` (401 e 403 `USER_INACTIVE`/`USER_NOT_PROVISIONED` ⇒ `true`; `403 FORBIDDEN_ROLE` e erros de outra classe ⇒ `false`) e o disparo real de `onAuthFailure` através do `cmsApi`, incluindo a exclusão do `dev-login` (falha de troca de usuário em dev não desloga) e o unsubscribe do listener. Cada caso foi validado por **mutação reversa** (quebrar o código e ver o teste falhar) antes de commitar.

## [0.11.0] - 2026-12-19

> Revisão editorial (#15) e auditoria de direitos autorais completa (#52). O
> contrato compartilhado sai em três releases encadeadas do
> `@estudemarxismo/shared`: **1.2.0** (origem/fonte), **1.3.0** (revisor + data) e
> **1.4.0** (thread/diff/status de PR).

### Added

- **Revisão Editorial — backend: thread de comentários, diff vs `main` e status de PR/CI (issue #15, Fase 3.4):** o rascunho ganha a **thread de comentários internos** (`POST /api/drafts/:id/comments` agora aceita `parentCommentId`/`fieldPath`; `POST /api/drafts/:id/comments/:commentId/resolve` fecha o comentário — revisor/webmaster resolvem qualquer um, o autor os do próprio rascunho —, com `auditoria` `review_comment.resolved`), o **diff campo-a-campo + texto por linha** contra a versão publicada (`GET /api/drafts/:id/diff`, novo `services/draft-diff.ts`, base = `published_revision_id` — o espelho de `main`) e o **status do Pull Request/CI** (`prStatus`/`ciStatus`) exposto no `Draft` hidratado. A ação **"Solicitar ajustes"** reusa a máquina de estados existente (`POST /api/drafts/:id/status` com `status: changes_requested`). Contrato novo no `@estudemarxismo/shared` (`ReviewComment` com resolução/thread, `Draft` com `prStatus`/`ciStatus`, `DraftDiffSchema`), publicado na **1.4.0**. Testes: `apps/api/tests/editorial-review.test.ts`. (`ae06b16`)
- **Copyright auditável — origem canônica, créditos MIA e revisão com responsável/data (issue #52, Fase 3.6):** migração `0011` (`copyright_audit`, aditiva e idempotente) acrescenta a `content_revisions` o `fonte_origem` (`mia`/`autoral`/`outro`, com `CHECK`), o `obra_terceiros` e o par **`copyright_reviewed_by` + `copyright_reviewed_at`** — a revisão de direitos autorais deixa de ser um booleano anônimo. A resolução de fonte passa a ser dirigida pela **origem declarada** (`resolveOrCreateSourceId`), corrigindo o falso-positivo em que um conteúdo autoral que apenas cita o MIA era classificado como acervo MIA (a heurística por regex só permanece para o conteúdo legado sem o campo). No `POST`/`PATCH /api/drafts` o responsável e a data são gravados na transição `false → true` (preservados em reconfirmações) e auditados em `draft.copyright_reviewed`. As regras de schema (enum `fonte_origem`, exigência de tradutores/transcritores em **MIA + CC BY-SA**, e `obra_terceiros: true → tipo 'guia'`) vivem no pacote `@estudemarxismo/shared` — contrato publicado na **1.2.0**. Testes: `apps/api/tests/copyright-audit.test.ts`. (`d39f7f7`)
- **Copyright auditável — `Draft` hidratado expõe revisor + data (issue #52, follow-up):** `hydrateContentRevisionsAsDrafts` (`services/content-repository.ts`) passa a devolver, além de `revisao_direitos_autorais` no payload, os campos **`copyrightReviewedBy`** (id em `users`), **`copyrightReviewedByName`** (resolvido no `userNameMap` já montado) e **`copyrightReviewedAt`** (ISO) — todos `null` quando o conteúdo não foi revisado. Os três campos foram adicionados ao `DraftSchema` do `@estudemarxismo/shared` **1.3.0**. Testes: `apps/api/tests/copyright-audit.test.ts`. (`de79d44`)

### Changed

- **`FONTES_ORIGEM` deixa de ser duplicado no CMS:** o enum passa a ser importado do `@estudemarxismo/shared` e a cópia local é removida (`877ea1b`). O editor web declara o `fonte_origem` no formulário (select), com o toggle de `obra_terceiros` e os créditos MIA no próprio campo (`fd4d79b`).
- chore(deps): `@estudemarxismo/shared` 1.1.0 → 1.2.0 (`afcbaf7`) e 1.2.0 → 1.3.0 (`f930896`).

---

## [0.10.0] - 2026-12-19

### Added

- **Editores de Categorias do Atlas e FAQ — `category-meta.ts`/`faq.ts` estruturados + preview + PR (issue #14, Fase 3.3):** fecha a Fase 3 do painel do Webmaster com dois editores irmãos dos de cabeçalho/rodapé. O **`WebmasterCategoriesPanel`** edita os metadados de apresentação das categorias (`categories`: título, subtítulo, número, token de cor e descrição) com pré-visualização no formato do site e **validação cruzada com o acervo**: o publish recusa se um slug canônico estiver ausente ou se algum slug ainda referenciado por conteúdo ativo (`content_revisions`) tiver sido removido/arquivado (`400 CATEGORY_META_VALIDATION_ERROR`) — defesa em profundidade sobre o `409 CATEGORY_IN_USE` do CRUD de catálogo (#51). O **`WebmasterFaqPanel`** edita os grupos (`faq_groups`) e as perguntas/respostas (`faq_items`) com reordenação por `position`, pré-visualização em accordion e validação espelhada (pergunta/resposta não vazias, par rótulo↔destino, links internos contra o registro de rotas). Ambos publicam via Pull Request (`POST /api/webmaster/categories/publish` → `src/data/category-meta.ts`, branch `editorial/categories-atlas`; `POST /api/webmaster/faq/publish` → `src/data/faq.ts`, branch `editorial/faq-pagina`), reusando `commitAndPushBranch` + `astro check` + GitHub App, gravando `publish_requests` (`scope: 'categories'`/`'faq'`) e auditando `webmaster.categories.pr_opened`/`webmaster.faq.pr_opened`. No `site`, `src/lib/catalog.ts` passa a derivar `CATEGORY_META` de `src/data/category-meta.ts` e a página de FAQ consome `src/data/faq.ts`. A migração `0013` semeia o FAQ vigente (3 grupos, 12 perguntas); as categorias já vinham semeadas pela `0002`. Testes: `apps/api/tests/{category-meta,faq}-serializer.test.ts`, `apps/api/tests/webmaster-{categories,faq}-publish.test.ts`, `apps/web/tests/webmaster-{categories,faq}.test.tsx`, `site/tests/unit/{category-meta,faq}-data.test.ts`. Ver `docs/padroes-componentes-e-decisoes.md` § 8. (`20ee2b1`)

---

## [0.9.0] - 2026-12-19

### Added

- **Editor de Rodapé — `footer.ts` estruturado + preview + PR (issue #13, Fase 3.2):** o Webmaster passa a administrar as **colunas de links** (`footer_columns`), a ordem e os **textos institucionais/licença/avisos** do rodapé no painel `WebmasterFooterPanel` (Área do Webmaster, `lazy` + `DeferredBoundary`), com **pré-visualização ao vivo** desktop/mobile e `ValidationSummary` antes de publicar. No `site`, o `SiteFooter` deixa de ter os grupos/textos hard-coded e passa a consumir `src/data/footer.ts` tipado (`FOOTER_GROUPS`/`FOOTER_TEXTS`/`FOOTER_LICENSE_LINKS`), mantendo layout e links idênticos — inclusive os **espaços explícitos** (`{' '}`) e o `whitespace-nowrap` da versão corrigidos na v0.2.1 e o PWA sob o último grupo. O backend ganha o serializador determinístico `apps/api/src/services/footer-serializer.ts` (valida títulos, links internos contra o registro de rotas — `/rss.xml` incluído —, hrefs duplicados e textos obrigatórios) e a publicação estrutural `POST /api/webmaster/footer/publish` (webmaster-only), que reusa `commitAndPushBranch` + `astro check` + GitHub App na branch `editorial/footer-<menu>`, grava `publish_requests` (`scope: 'footer'`), audita `webmaster.footer.pr_opened` e marca os itens como `pr_open`. A migração `0012` semeia as colunas vigentes (Estudar/Projeto) e as chaves `footer.*` para o editor não começar vazio. Testes: `apps/api/tests/footer-serializer.test.ts`, `apps/api/tests/webmaster-footer-publish.test.ts`, `apps/web/tests/webmaster-footer.test.tsx` e `site/tests/unit/footer-data.test.ts`. Ver `docs/padroes-componentes-e-decisoes.md` § 7. (`d978bbd`)

---

## [0.8.0] - 2026-12-19

### Added

- **Editor de Cabeçalho/Menus — `navigation.ts` seguro + preview + PR (issue #12, Fase 3.1):** o Webmaster passa a administrar visualmente os itens do cabeçalho, submenus e o CTA (`Comece aqui`) no painel `WebmasterNavigationPanel` (Área do Webmaster, `lazy` + `DeferredBoundary`), com **pré-visualização** desktop/mobile e `ValidationSummary` antes de publicar. O backend ganha o **serializador seguro** (`apps/api/src/services/navigation-serializer.ts`) que monta a árvore ordenada (itens visíveis, um nível de submenu, CTA único), **valida os links internos** contra o registro de rotas do portal (espelho de `site/src/lib/site-routes.ts`) e gera o `src/data/navigation.ts` **determinístico** (preâmbulo fixo com `NavItem.children`) consumido pelo `SiteHeader`. A publicação estrutural `POST /api/webmaster/navigation/publish` (webmaster-only) reusa o motor de PR (`commitAndPushBranch` + `astro check` + GitHub App) na branch `editorial/navigation-<menu>`, grava `publish_requests` (`scope: 'navigation'`) + auditoria `webmaster.navigation.pr_opened` e marca os itens como `pr_open`. O `site` ganhou o registro de rotas (`src/lib/site-routes.ts`), o `NavItem.children`/renderização de submenu no `SiteHeader` e o gate de integridade `tests/unit/navigation-links.test.ts`. Testes: `apps/api/tests/navigation-serializer.test.ts`, `apps/api/tests/webmaster-navigation-publish.test.ts` e `apps/web/tests/webmaster-navigation.test.tsx`. ADR-0012 §2.1.2 (status por linha) — ver `docs/padroes-componentes-e-decisoes.md` § 6. (`c2fdb56`)

---

## [0.7.0] - 2026-12-19

> **Release de marco.** Consolida os editores da Fase 2.4 já descritos em
> [`0.4.0`](#040---2026-12-19) (#48, #49, #50) — nenhum comportamento novo além da
> versão reportada.

### Changed

- **Versão do marco `0.7.0`** alinhada em `package.json` (raiz + `apps/api` + `apps/web`) e no `package-lock.json`; `GET /api/version` e `GET /api/health` passam a responder `0.7.0` e o rodapé do painel exibe `v0.7.0 · <commit> · <data>` (`cb80964`).

---

## [0.4.0] - 2026-12-19

> Fase 2.4: editores estruturados de Glossário, Trilhas e Linha do Tempo, sobre a
> fundação do dispatcher por `targetType`.

### Added

- **Dispatcher de editores por `targetType` + `StructureEditor` (issue #41, fundação da Fase 2.4):** `components/DraftEditor.tsx` escolhe o editor pelo tipo do alvo (`resolveDraftEditorKind` em `lib/draft-editor-routing.ts`) e repassa o mesmo contrato (`DraftEditorCommonProps`) — *lazy draft*, validação e guarda de saída valem para qualquer tipo. O novo **`StructureEditor`** (JSON estruturado, reutilizável) renderiza a partir de um descritor de campos e valida pelo schema Zod do `@estudemarxismo/shared`, com listas de itens tipados (adicionar/remover com `InlineConfirm`/reordenar com anúncio em `aria-live`) e erros por campo acessíveis; campos do payload fora do descritor são preservados. **`StructureDraftEditor`** dá fluxo completo de rascunho às **trilhas** (salvar + enviar para revisão). Tipos ainda sem editor dedicado (`glossario`, `timeline`, áreas do webmaster) passam a mostrar aviso explícito em vez de abrir o editor MDX, que descartaria campos do payload (ADR-0011). (`9ed9c7b`)
- **Editor estruturado de Glossário (issue #48, Fase 2.4.1):** fecha o editor de **glossário** com o form completo do verbete (definição, **desenvolvimento** como corpo MDX com pré-visualização `MdxPreview` `lazy` e contador de palavras, termos relacionados e referências), validado **100% pelo schema Zod do `@estudemarxismo/shared`** (nenhuma regra duplicada na UI) e com o mesmo contrato de rascunho do shell (`StructureDraftEditor`: salvar manual, `ValidationSummary` navegável, guarda de saída e somente leitura em `pr_open`/`published`). O `StructureSpec` ganhou `label`/`titleKey`/`body`, deixando de ser "o editor de trilhas", e `glossario` passa a rotear para o editor estruturado. Corrige ainda um bug de tabela: erros por item de `tags` (ex.: `relacionados.0`) não apareciam em cima do campo nem no resumo — `fieldMessages()` agora agrega sub-caminhos (vale para `conceitos_chave`, `pre_requisitos`, `tradutores`). ADR-0011 § 8. (`cbb1288`)
- **Editor de Trilhas + construtor de Quiz (issue #49, Fase 2.4.2):** fecha o editor de **trilhas** com o que faltava da fundação: o **construtor de verificação rápida** (`quiz` da etapa — 2 a 4 alternativas, exatamente uma correta, explicação; controle `QuizBuilderField` em `components/forms/`, validado pelo schema Zod do shared e com erros navegáveis **por parte** do quiz: `Etapa 1 — Alternativa 2`), **etapas realmente ordenáveis** (adicionar/remover/mover passa a **renumerar `ordem`** — o site ordena o roteiro por esse campo, e antes a ordem publicada podia divergir da tela), **pré-visualização do player** na forma do aluno (`TrilhaPlayerPreview`, somente leitura, `lazy` + `DeferredBoundary`, resolvida pelo registro `lib/structure-preview.ts` a partir do `preview` do descritor) e **serialização JSON** no publish verificada ponta a ponta (`src/content/trilhas/<idioma>/<slug>.json`, com o gate de Grafo de Conhecimento exigindo o `ref` das etapas no catálogo). ADR-0011 § 9. (`434c581`)
- **Editor de Linha do Tempo + ISOTYPE (issue #50, Fase 2.4.3):** fecha o editor de **marcos** da linha do tempo (ano/período, trilha teórico/histórico, conceito, impacto e demais metadados do schema) e, principalmente, o **explorador ISOTYPE** (`explorador_isotype`) — a primeira **união discriminada** do CMS (`variant: workday | polarity | sequence`), editada pelo primitivo **`IsotypeBuilderField`** (`components/forms/`): a variante é escolhida em radios e **trocar substitui o objeto** pela forma nova; a variante `sequence` tem 3–4 etapas (limites declarados no descritor como guarda de UX — a regra continua sendo a do schema do shared). Os erros internos do objeto (`explorador_isotype.polo_a.rotulo`, `explorador_isotype.etapas.0.nota`, `explorador_isotype.horas_necessarias`) passam a ser navegáveis **por parte** (novo caminho em `structureValidationItems` para objetos **fora de lista**). **Pré-visualização do marco** na forma do portal (`TimelineIsotypePreview`, somente leitura, SVG estático, `lazy` + `DeferredBoundary`, resolvida pelo registro `lib/structure-preview.ts`) e **serialização JSON** no publish verificada ponta a ponta (`src/content/timeline/<idioma>/<slug>.json`). ADR-0011 § 10. (`1b4dc77`)

---

## [0.3.0] - 2026-12-19

### Added

- **CRUD + workflow + auditoria da estrutura do site (issue #51, Fase 3.0; ADR-0012):** as tabelas hoje órfãs `navigation_menus`/`navigation_items`, `faq_groups`/`faq_items` e `site_settings` ganham rotas de API em `/api/webmaster/{navigation,faq,settings}` (leitura autenticada; escrita e transições **apenas `webmaster`**). A migração `0010` adiciona `workflow_status TEXT NOT NULL DEFAULT 'draft'` às 4 tabelas com o enum canônico de `EDITORIAL_STATUSES` e **remove** `faq_items.is_published` (fonte duplicada). As transições reusam a máquina de estados única (#39) e, enquanto a estrutura não é serializada para o site, `pr_open`/`published` ficam **bloqueados** (reservados a #12–#14). Toda escrita grava `audit_logs` (`webmaster.<entidade>.<created|updated|deleted|workflow_status_changed>`); `site_settings` usa `archived` como estado terminal e o grupo `maintenance` segue gerido pelo toggle. Testes de contrato em `apps/api/tests/webmaster-structure.test.ts`. O ADR-0012 (status por linha nos itens estruturais) foi proposto e ratificado no mesmo dia (`547d3b5`, `ca6ab89`). (`41c8f96`)

### Changed

- **Política de versionamento a cada commit (Semver):** todo commit de mudança passa a bumpar a versão no **mesmo commit** da alteração — `feat`→**minor**, `fix`/`perf`/`refactor`→**patch**, breaking→**major** (em `0.x`, **minor**), `docs`/`chore`/`ci`/`test`/`style` **sem bump**. Mecânica: `npm version <tipo> --no-git-tag-version`, alinhando raiz + `apps/api` + `apps/web` + lockfile, no commit da mudança (ver [`docs/README.md`](docs/README.md#versionamento-do-produto-semver-a-cada-commit)). (`8d5c923`, `6dd317e`)

---

## [0.2.0] - 2026-12-18

> **Marco 0.2.0** — consolida o **modo manutenção** (toggle via CF Rulesets + endpoint público de
> estado), a **correção do webhook PR-merged** (P0), a **UX dos 409 do publish** e a
> **instrumentação timing/cache do publish**. A versão do produto foi bumpada **manualmente** para o
> marco `0.2.0` nos `package.json` do monorepo (semver — ver
> [`docs/README.md`](docs/README.md#versionamento-do-produto-semver-a-cada-commit)); `GET /api/version`
> e `GET /api/health` expõem `0.2.0`, e o rodapé do painel mostra `v0.2.0 · <commit> · <data>`.

### Added

<!-- Novas funcionalidades. -->

- **Modo manutenção — toggle via Cloudflare Rulesets API (Issue #30):** o webmaster
  liga/desliga a manutenção do portal pelo CMS. `GET /api/webmaster/maintenance` lê o
  estado **real** da regra (entrypoint da fase `http_request_dynamic_redirect`) e
  `POST /api/webmaster/maintenance/toggle` (`{enabled, confirm:true}`, **só webmaster**)
  faz `PATCH` com a **definição completa** da regra e **apenas** `enabled` alterado (a CF
  não faz patch parcial — ver *Fixed*); é idempotente. Cada alternância grava `site_settings` (`maintenance.enabled`) e
  `audit_logs` (`maintenance.toggled`). As 3 envs (`CLOUDFLARE_API_TOKEN`,
  `CLOUDFLARE_ZONE_ID`, `CLOUDFLARE_MAINTENANCE_RULE_ID`) são lidas em runtime:
  ausentes → `GET {enabled:null,configured:false}` e `POST 503 MAINTENANCE_NOT_CONFIGURED`
  (sem derrubar o boot). Token nunca em log/resposta (`redactSecrets`); erro da CF →
  `502 CLOUDFLARE_API_ERROR`. Novo `apps/api/src/services/cloudflare-maintenance.ts` +
  `apps/api/src/routes/webmaster.ts`; testes em `apps/api/tests/webmaster-maintenance.test.ts`.

- **Modo manutenção — endpoint público de estado (Issue #30-follow):** a página estática
  [`/manutencao`](https://estudemarxismo.com.br/manutencao/) do portal passou a conseguir voltar
  à raiz quando o site **não** está em manutenção. `GET /api/maintenance/state` é **público**
  (sem autenticação; registrado ao lado de `/api/health`) e devolve **só o booleano**:
  `{ enabled, configured: true }`, `{ enabled: null, configured: false }` sem as envs e
  `{ enabled: null, configured: true, error: "cf_unreachable" }` quando a Cloudflare falha —
  **sempre `200`** (fail-open; o cliente decide ficar na página), reutilizando
  `CloudflareMaintenanceService.getState()`. `Cache-Control: public, max-age=15` e
  `Access-Control-Allow-Origin: *` (o portal é cross-origin para o CMS); falha da CF sai como
  linha `debug` (sem spam). Novo `apps/api/src/routes/maintenance.ts`; testes em
  `apps/api/tests/maintenance-state.test.ts`. **@infra:** a rota precisa de public path
  (*Bypass*) no Cloudflare Access, como `/api/health`.

- **Backup automático do SQLite (Fase 4.1 / #16):** rotina de backup do banco
  operacional de ponta a ponta. `scripts/backup-sqlite.mjs` gera snapshots
  **consistentes** com a *online backup API* do `node:sqlite` (equivalente a
  `sqlite3 .backup`; abre a origem **read-only** e produz um arquivo único e
  autocontido), roda `PRAGMA integrity_check` na cópia, aplica **retenção
  14 diários + 4 semanais** e emite **log estruturado JSON**. Camadas *opt-in*
  (ausentes → **no-op com `warn`**, o backup local segue): **cifra AES-256-GCM**
  (`BACKUP_ENCRYPTION_KEY`), **envio offsite ao Cloudflare R2** por `PUT` S3
  **SigV4 sem SDK** (só `node:crypto`; exige cifra — nunca sobe backup em claro)
  e **ping de dead-man's switch** no Healthchecks (`BACKUP_HEALTHCHECKS_URL`).
  Agendamento no serviço `backup` do `docker-compose.yml` (`--loop`, mesmo
  Dockerfile do cms, volume persistente `cms_backups`), com o par
  `scripts/restore-sqlite.mjs` (decifra + verifica + grava; `--verify-only`).
  Runbook reescrito com o procedimento e as ações do dono
  (`docs/runbooks/backup-restore.md`) e testes em
  `apps/api/tests/backup-sqlite.test.ts` (SigV4 validado contra vetores
  independentes, cifra, retenção e ciclo backup→restore em banco descartável).

- **Publicar via PR na interface (#42, Etapa 0.7):** a UI deixa de "Aprovar" direto
  para `published` no SQLite e passa a **publicar via Pull Request**
  (`POST /api/drafts/:id/publish`). O botão "Publicar via PR" (revisor/webmaster em
  `in_review`/`pr_open`) mostra o estado `publishing` (`aria-busy` + spinner),
  exibe o **link do PR** no banner de sucesso e trata os erros de forma acionável
  (422 `ASTRO_CHECK_FAILED` com a saída do `astro check`, 409 `GRAPH_INTEGRITY` com
  a lista de problemas, 503 `PUBLISHER_NOT_CONFIGURED` e 502) — reutilizando o
  vocabulário visual do `SiteCatalogFeedback`. `pr_open`/`published` ficam somente
  leitura na UI (aviso "em PR — aguardando merge" / "publicado — crie nova
  revisão" e link do PR), com `Editar` → `Visualizar`; as ações por status seguem a
  máquina de estados do backend (`apps/api/src/services/editorial-workflow.ts`),
  sem estados novos.

- **Versão em produção no painel** (#64): novo endpoint público `GET /api/version`
  (`apps/api/src/version.ts`) que responde *qual commit está no ar* —
  `{version, commit, builtAt, env}`. `version` vem de `APP_VERSION` (fallback:
  `version` do `package.json`, hoje `0.1.0`); `commit`/`builtAt` são injetados no
  **build Docker** via `APP_COMMIT_SHA`/`APP_BUILT_AT` (`Dockerfile` `ARG`/`ENV` +
  `docker-compose.yml` `build.args`) e viram `null` quando ausentes — **nunca
  inventados**. `Cache-Control: public, max-age=60`. O rodapé do painel
  (`AppVersionFooter`) exibe a versão consultando o endpoint **uma única vez no
  boot** e esconde o rodapé se indisponível.

- **Alertas operacionais (egress best-effort)** (Fase 4.9 / #59): novo sink
  `apps/api/src/observability/alert.ts` (`createAlertSink`) que posta em
  `ALERT_WEBHOOK_URL` (bot de Telegram ou webhook genérico) com **dedupe** por
  `code`+`entityId` (`ALERT_MIN_INTERVAL_MS`, default 10 min) e **1 retry** — nunca
  lança nem bloqueia a request; sem credencial é no-op silencioso. Ligado ao
  boundary de erro (5xx), à rota de publicação (`astro_check_failed` e
  `PUBLISHER_NOT_CONFIGURED`) e a um step `if: failure()` no CI. Runbook em
  `docs/runbook-observabilidade.md`; envs documentadas em `.env.example`.

- **Acessibilidade automatizada e teclado** (Fase 4.4 / #54): a suíte Vitest ganhou
  auditoria com `axe-core` (WCAG 2.1 A/AA) sobre os fluxos de maior complexidade
  (Estúdio 50/50, painel de rascunhos, drawer de histórico) e sobre os **3 temas do
  preview** (`papel`, `escuro`, `sepia`) — helper `apps/web/tests/helpers/a11y.ts`.
  O drawer de histórico passou a **prender o foco** (`useFocusTrap`) e devolvê-lo ao
  gatilho; o `ConnectionsGraph` ficou **navegável por teclado** (`role="button"`,
  `tabIndex`, ativação por Enter/Espaço, `aria-pressed` e anúncio via `aria-live`).
  Zero violações críticas/sérias. Ver [ADR-0007](docs/adr/adr-0007-a11y-automatizada-teclado-husky.md).
- **Gate local de pré-commit (husky)** (#54): script `prepare` + `.husky/pre-commit`
  rodam `lint` + `typecheck` + `test` a cada commit (mesmas verificações do CI);
  `git commit --no-verify` pula pontualmente. Documentado no `README.md`.

- **Variantes de imagem `avif`/`webp` no publish** (Fase 6 / #47 parte A): cada
  imagem (JPEG/PNG) publicada passa a gerar **duas variantes ao lado do original**
  (`public/media/<sha256-12>.avif` e `.webp`), num staging temporário copiado ao
  worktree no mesmo commit — o site renderiza `<picture>` avif → webp → original e o
  **original continua publicado** como fallback. Geração em
  `apps/api/src/services/media-publish.ts` (`generateImageVariants`, `loadSharp`) com
  `sharp` **pinado** (`0.35.6`): qualidade `avif` 60 / `webp` 80, teto de **1600px** de
  largura **sem upscale** (`withoutEnlargement`), apenas `jpg/jpeg/png` (GIF fica de
  fora). **Não-fatal**: `sharp` indisponível ou falha por asset/variante vira `warn`
  (`media.sharp_unavailable` / `media.variant_skipped` / `media.variant_failed`) e o
  publish segue com o original. Dimensões/bytes das variantes são logados
  (`media.variants_generated`), auditados (`media.published.variants`) e devolvidos na
  resposta do publish (`variants[]`). Ver [ADR-0008](docs/adr/adr-0008-variantes-de-imagem-sharp.md).

### Changed

<!-- Mudanças em funcionalidades existentes. -->

- **Publish mais rápido — instrumentação por estágio + cache de deps do site keyed pelo
  hash do lock ("Opção A", 18/12):** o preparo do commit no "Publicar via PR" passa a
  (1) **medir cada estágio** e (2) **pular o `npm ci`** quando as deps do site já estão
  instaladas para o `package-lock.json` atual. Novo módulo
  `apps/api/src/observability/timing.ts` (`measureStage`/`logStage`) emite uma linha
  estruturada `publish.stage { stage, ms }` por estágio (`worktree_add`, `deps_install`,
  `astro_check`, `git_commit`, `git_push`, `repo_total`, `pr_create`, `bookkeeping`,
  `publish_total`) — sem isso não há prova de ganho. As deps do site deixam de viver no
  clone e passam a viver num **diretório persistente fora do clone**, keyed pelo
  **sha256 do `package-lock.json`** (`computeSiteDepsKey`, 16 hex; default irmão do
  clone, sobrescrevível por `SITE_DEPS_CACHE_DIR`, ex.: `/data/site-deps` no container):
  mesmo lock → **cache hit** (skip do `npm ci`); lock novo → chave nova → **clean
  install** (nunca deps obsoletas). O `npm ci` roda em `<cache>/<hash>` (com
  `package.json`/`package-lock.json`/`.npmrc` copiados) e o `node_modules` resultante é
  linkado ao worktree efêmero. **Decisão de validação:** o publish **não** roda build
  completo — valida schema/tipos com `astro check` (`npm run check`); o **build PURO e o
  deploy** são responsabilidade do **CI do PR** (o publish valida o que muda, o PR valida
  o site inteiro). Os invariantes do publish **não mudam** (lease explícito, CAS/`STALE_DRAFT`,
  single-flight, compensação S→P). Cobertura em `apps/api/tests/publish-deps-cache.test.ts`
  (chave hit/miss, estrutura do cache, timing por estágio) e ajuste em
  `apps/api/tests/astro-check-pipeline.test.ts`. Documentado em `docs/arquitetura-cms.md`
  (§ Motor de publicação endurecido).

- **Concorrência otimista no publish — `expectedVersion` obrigatório (ADR-0010a):**
  `POST /api/drafts/:id/publish` passou a **exigir corpo** com `{ "expectedVersion": <n> }`
  (a versão da revisão carregada na aba, `Draft.version` — o mesmo primitivo do CAS do save).
  O servidor recusa com **409 `STALE_DRAFT`** + `{ currentVersion, lastEditedBy, lastEditedAt }`
  quando a revisão já avançou: antes, uma aba com revisão obsoleta publicava o **corpo velho** e
  sobrescrevia a branch editorial (o `--force-with-lease` compara refs Git, não a revisão de
  negócio — incidente `stale info` de 17/12). Corpo ausente/`expectedVersion` inválido →
  **400 `VALIDATION_ERROR`**. Nos dois casos **nada** é escrito no repositório/GitHub nem no
  banco. A UI (lista editorial e editor) passou a enviar a versão carregada
  (`resolvePublishExpectedVersion`, `apps/web/src/lib/api.ts`); a UX completa do conflito
  (banner com "quem alterou/quando" + recarregar) é a parte **(d)** do ADR. Cobertura em
  `apps/api/tests/publish-stale-draft.test.ts` e no contrato compartilhado
  (`PublishDraftInputSchema`, `estudemarxismo-schemas`). Documentado em
  `docs/arquitetura-cms.md` (§ Motor de publicação) e no runbook de incidentes.
- **Single-flight lock por rascunho no publish (ADR-0010b):** o CAS do ADR-0010a detecta a
  aba **obsoleta**, mas **não** o double-click nem duas abas com a **mesma** versão: ambas
  passam o guard e disputam o mesmo trecho crítico (status → push → PR → transação). Um
  **mutex in-process por `revisionId`** (`acquirePublishLock`,
  `apps/api/src/services/publish-lock.ts`) envolve esse trecho: a segunda requisição
  concorrente para a **mesma** revisão recebe **409 `PUBLISH_IN_PROGRESS`** com
  `{ startedAt }` **na hora** (sem fila) e **nada** é escrito no repositório/GitHub nem no
  banco. O lock é liberado sempre no `finally` (sucesso/erro/timeout), rascunhos diferentes
  não se bloqueiam. Cobertura em `apps/api/tests/publish-single-flight.test.ts`. **Dívida
  rastreada (ADR-0010):** o lock é in-process — em multi-réplica a evolução é um lock
  durável (tabela `publish_locks`/advisory lock). Documentado em
  `docs/arquitetura-cms.md` (§ Motor de publicação) e no runbook de incidentes.
- chore(deps): bump `@hono/node-server` 1.19.19 → 1.19.20 (pin exato) — corrige
  *Host header spoofing* percent-encoded sob proxy (GHSA-9p9w-j23h-x3px) e o
  bypass de middleware em dot-segments, relevantes atrás do `cloudflared`.
- **Bundle do CMS web** (Fase 4.7 / #57): as telas de seção e os editores pesados
  passaram a ser carregados sob demanda (`React.lazy` + `Suspense` via
  `DeferredBoundary`) e os vendors grandes foram isolados em chunks próprios
  (`react-vendor`, `tiptap`, `lucide-react`). O payload inicial (JS síncrono) caiu de
  **995,77 kB para 411,91 kB** (gzip 292,10 kB → 121,41 kB) e ganhou gate no CI:
  `npm run check:bundle` (`scripts/check-bundle-budget.mjs`) falha se passar de
  450 kB brutos / 140 kB gzip. Comportamento da interface inalterado.
- **Higiene de schema — código morto** (Fase 6 / #68): migração **`0007`** remove a
  coluna morta `users.last_login_at` (nunca lida nem escrita em runtime) e o DER
  (`docs/modelagem-dados-der.md`) foi atualizado. A tabela **`backup_runs`**
  permanece (reservada à Fase 4.1 / #16 — backup R2), agora com comentário explícito
  no `schema.ts`.
- **Gate de documentação de exports** (Fase 6 / #66): novo script leve
  `npm run check:exports-doc` (`scripts/check-exports-doc.mjs`, Node + `typescript`,
  sem dependência nova) que falha (exit 1) se algum export público de
  `apps/api/src` ou `apps/web/src/lib` ficar sem TSDoc/JSDoc. Não entra no `eslint`
  (gate global é a #71); roda isolado no CI/local. Comportamento inalterado.

- **Gates de qualidade no CI** (Fase 6 / #71): o job `quality` passou a rodar, além de
  lint/typecheck/test/build, o **coverage gate** (`npm run test:coverage`, thresholds
  `72/61/66/75`), o **gate de TSDoc** (`npm run check:exports-doc`, #66), o **lint de
  Markdown** (`npm run lint:md` = `npx -y markdownlint-cli2@0.24.2`, config
  `.markdownlint-cli2.jsonc`) e o **relatório informativo de LOC** (`npm run loc:report`
  → `docs/loc.md`, sem gate). O lint ganhou a regra **`complexity`** (`warn` 15 global;
  `error` 20 em `apps/api/src/routes|services`), com as funções legadas que já excediam 20
  marcadas por `eslint-disable-next-line` e referenciando a #71 — o gate trava **novas**
  violações sem exigir refatoração imediata. `tsconfig.base.json` recebeu reforços de
  `strict` de custo zero (`noImplicitOverride`, `noFallthroughCasesInSwitch`,
  `noImplicitReturns`, `noUnusedLocals`, `noUnusedParameters`, `allowUnreachableCode:false`);
  `noUncheckedIndexedAccess`/`exactOptionalPropertyTypes`/`noPropertyAccessFromIndexSignature`
  ficaram em backlog (> 30 erros). Dois testes com `findByRole` receberam `timeout` explícito
  e pararam de oscilar sob carga paralela.
- **Performance de queries nas listas** (Fase 6 / #70): perfiladas com `EXPLAIN QUERY
  PLAN` sobre fixtures ~realistas (500 drafts, 2.000 `audit_logs`, 300 páginas + 60
  estruturais) via `scripts/perf-profile-queries.ts` — método e antes/depois em
  `docs/performance-queries.md`. A nova migração **`0008_perf_indexes`** adiciona 7
  índices aditivos que eliminaram os `SCAN TABLE` sem índice das listas
  (rascunhos, rascunhos do webmaster, páginas e catálogos). As **listagens passam a ser
  enxutas**: `GET /api/drafts` deixa de devolver `bodyMdx` por item (novo tipo
  `DraftListItem`; o corpo segue em `GET /api/drafts/:id`). E as quatro listas
  (`/api/drafts`, `/api/pages`, `/api/audit-logs`, `/api/catalog/*`) passam a usar a
  **paginação padronizada `limit`/`offset`** (helper `apps/api/src/http/pagination.ts`;
  `limit` default 100 em `1..500`, `offset` default 0).
- chore(deps): nova dependência **de produção** `sharp@0.35.6` (pin exato) em
  `apps/api` para gerar as variantes de imagem (#47 parte A). O `package-lock.json`
  traz os **prebuilds musl** (`@img/sharp-linuxmusl-x64` +
  `@img/sharp-libvips-linuxmusl-x64`), então o `Dockerfile` (Alpine) **não muda** e
  não há libvips do sistema a instalar. O carregamento é por **import dinâmico
  memoizado**: sem o binding nativo, a geração de variantes é desativada com `warn`
  (`media.sharp_unavailable`) em vez de derrubar o processo. A resposta do publish
  ganhou o campo aditivo `variants[]` e `createPublishRouter` passou a receber
  `logger`.

### Docs

<!-- Documentação (código, docs/ e afins). -->

- **Otimização de imagem deixou de ser "avaliar" e virou estado atual** (Fase 6 /
  #47 parte A): novo [ADR-0008](docs/adr/adr-0008-variantes-de-imagem-sharp.md)
  registra a decisão de qualidade/limites/não-fatalidade das variantes `avif`/`webp`
  (qualidade 60/80, teto de 1600px sem upscale, GIF fora, staging descartável,
  `sharp` pinado). O `docs/arquitetura-cms.md` (§Stack e *Pipeline de mídia*) passou a
  descrever o comportamento implementado e o `docs/adr/adr-0005-hospedagem-de-midia.md`
  ganhou uma **nota de status no rodapé** (§9, 16/12/2026) — o ADR-0005 permanece
  imutável e **não** foi superseded. Índice atualizado em `docs/README.md` e
  `docs/adr/README.md`.

- **Política de TypeScript e gates de qualidade** (Fase 6 / #71): nova seção **§4** em
  `docs/padroes-componentes-e-decisoes.md` documenta a política de `strict` (aplicada e em
  backlog), a regra de complexidade incremental, os thresholds de cobertura e os gates de
  Markdown/LOC. Relatório informativo de LOC gerado em `docs/loc.md`.

- **TSDoc em 100% dos exports públicos** (Fase 6 / #66): todos os **268 exports**
  públicos de `apps/api/src/**` (rotas, services, camada Git, observabilidade, DB,
  migrações e schema) e `apps/web/src/lib/**` agora carregam TSDoc com descrição e,
  quando aplicável, `@param`/`@returns`/`@throws` — além de exemplos
  request/response nas rotas principais (`/api/pages`, `/api/drafts`,
  `/api/publish` via `/api/drafts/:id/publish`, `/api/version`, `/api/health`,
  `/api/media`, `/api/site`, `/api/users`, `/api/audit-logs`, `/api/webhooks`).
  Objetivo do dono: "replicar lendo só a documentação". Apenas comentários — nenhuma
  mudança de comportamento; exports de teste (`apps/*/tests`) e `e2e/` ficaram fora.

### Test

<!-- Melhorias na suíte de testes (sem mudança de comportamento do produto). -->

- **Variantes de imagem (`avif`/`webp`) cobertas com fixtures reais** (Fase 6 /
  #47 parte A): fixtures de imagem **reais** em `apps/api/tests/fixtures/`
  (`tiny.png` 40×30, `tiny.jpg` 48×36 — geradas com o próprio `sharp`), suíte
  `media-variants.test.ts` (nomes/URLs/mime corretos, dimensões preservadas, `avif` 60
  /`webp` 80, **sem upscale**: 2000×1000 → 1600×800, GIF/documento pulados, fallback
  em arquivo corrompido e falha por variante isolada) e
  `media-variants-sharp-unavailable.test.ts` (import de `sharp` rejeitado →
  `media.sharp_unavailable` + publish segue). O caso end-to-end em
  `media-publish.test.ts` confere os **3 arquivos no commit do PR** (`<sha>.png`,
  `.webp`, `.avif`) com magic bytes válidos e as variantes na resposta do publish.

- **Mutation testing spot nas áreas críticas** (Fase 6 / #72): Stryker Mutator
  (vitest runner, via `npx` pinado — sem devDependency) muta a máquina de estados
  (`services/editorial-workflow.ts`), o router de publicação (`routes/publish.ts`),
  a validação do grafo (`services/graph-integrity.ts`) e o caminho transacional de
  `services/content-repository.ts` (linhas 423–977). Novo script `npm run
  test:mutation` e config em `stryker.conf.json` (`coverageAnalysis: perTest`,
  `ignoreStatic`, thresholds `{high:60, low:50, break:45}` no baseline medido —
  mesma metodologia do gate de cobertura da #55). 5 arquivos de teste novos
  (`apps/api/tests/mutation-*.test.ts`, +56 casos) elevam a suíte de **189 → 245**
  casos e o mutation score de **36,08% → 52,14%** (coberto: 59,5% → 80,0%).
  Relatório completo e triagem dos 158 sobreviventes em `docs/mutation-testing.md`.

### Fixed

<!-- Correções de bugs. -->

- **Toggle de manutenção mandava `PATCH` parcial e a Cloudflare recusava** (P0 do #30,
  18/12): `PATCH /zones/{zone}/rulesets/{ruleset}/rules/{rule_id}` **substitui a definição
  inteira** da regra — campos omitidos no corpo são **apagados**, não preservados (doc
  oficial: "You must include all the rule fields that you want to be part of the new rule
  definition"). O serviço enviava só `{ enabled }`, então a CF recebia uma regra sem
  `expression`/`action`/`action_parameters`: respondia erro, o CMS devolvia
  `502 CLOUDFLARE_API_ERROR` e **a manutenção não ligava nem desligava**. Correção:
  `buildRuleUpdatePayload` (em `apps/api/src/services/cloudflare-maintenance.ts`) clona a
  definição **completa** lida do `GET …/entrypoint` (`expression`, `action`,
  `action_parameters`, `description`, `ref`, `logging`…) e troca **apenas** `enabled`,
  descartando só os campos read-only (`id`, `version`, `last_updated`) e `position` (o
  toggle nunca reordena). Se a regra vier sem `expression`/`action` o serviço **aborta**
  em vez de reescrever uma definição incompleta. `PUT` no ruleset inteiro segue proibido
  (reescreveria todas as regras da fase). Cobertura em
  `apps/api/tests/webmaster-maintenance.test.ts` (mock com a semântica real da CF —
  substituição total + rejeição de corpo incompleto; os testes falham com o código antigo).
  Runbook (`docs/runbooks/manutencao-site.md` §1, §3.2, §5) e
  `docs/arquitetura-cms.md` § Modo manutenção corrigidos.

- **Webhook de PR mesclado respondia `200` mas o rascunho não saía de "Em PR — aguardando
  merge"** (P0, 17/12 — entrega `95893608`, PR #54): a rota `POST /api/webhooks/github` é
  pública **na aplicação**, mas o host `central.estudemarxismo.com.br` está atrás do
  **Cloudflare Access** e **faltava a política de *Bypass*** para a rota. O Access respondia
  `302` para a tela de login; o GitHub seguia o redirect e a entrega era registrada como
  **`200`** (a página de login) — verde no painel — enquanto o **handler nunca rodava** e o
  rascunho ficava preso em `pr_open`. Correção de infraestrutura: **Bypass** de
  `/api/webhooks/github` no Access (como `/api/health`); documentado em
  `docs/runbooks/github-app.md` §1.2 e `docs/arquitetura-cms.md` § webhooks. No código:
  (a) o handler agora **loga** cada entrega (`webhook.received`/`webhook.published`/
  `webhook.publish_request_not_found`) em vez de engolir o caso silenciosamente; (b) `closed`
  **sem** merge passa a transitar `pr_open → changes_requested` (`handleClosedWithoutMerge`)
  em vez de **ignorar** — o rascunho não fica mais preso em `pr_open`; (c) o merge é detectado
  por `merged: true` **ou** `merged_at` (defensivo). Cobertura:
  `apps/api/tests/webhook-pr-merged.test.ts` (fixture real do PR #54: localiza por
  `pr_number` **sem** depender da branch deletada, transita e é idempotente; `closed` sem
  merge → `changes_requested`).

- **Publish gravava `status: rascunho` no frontmatter do site → página 404** (P0, 17/12):
  o publish serializava o `status` **cru** do payload do rascunho (tipicamente `rascunho`,
  o valor do editor) e o `content-store.ts` do site só gera rota para `status: 'publicado'`
  — o conteúdo aprovado e mesclado **sumia do portal** (ex.: `/estudo/…` = 404). O
  frontmatter do site usa o **status de ciclo de vida do site**, **distinto** do status
  editorial do CMS (`content_revisions.workflow_status`). Correção num **ponto único** do
  fluxo de PR: `applySiteLifecycleStatus` (`apps/api/src/git/serializer.ts`) **força**
  `status: 'publicado'` no payload **antes** de `serializeContentEntry`
  (`preparePublishContent` em `routes/publish.ts`), só em tipos de coleção cujo schema do
  site **declara** `status` (derivado de `SITE_CONTENT_SCHEMAS`; tipos sem o campo passam
  intactos) e **sem mutar** o payload do rascunho. Cobertura:
  `apps/api/tests/publish-site-status.test.ts` (golden do frontmatter com `publicado`;
  rota real contra repo *bare*; arquivo gerado passa em `validateSiteContentPayload`).

- **Publish publicava o corpo VELHO quando a revisão era editada DURANTE o publish**
  (janela residual do CAS, ADR-0010 Errata 2, 17/12): o CAS por revisão do ADR-0010a era
  avaliado **uma vez**, no carregamento do handler, então um `PATCH` concorrente (CAS ok,
  ainda permitido em `in_review`) que comitasse v2 **na janela do `commitAndPushBranch`**
  (segundos) não era detectado — o publish empurrava a branch com o corpo **v1**, abria o
  PR e gravava `pr_open`, deixando o conteúdo do CMS (v2) **divergente** da branch (v1)
  (contrariava a garantia "save-durante-publish → 409"). Correção **dos dois lados**: (i)
  o publish reavalia a versão (SELECT fresco) como **1ª instrução** da transação final —
  `BEGIN IMMEDIATE` serializa com o save → **409 `STALE_DRAFT`** com quem/quando frescos e
  **compensação** do push/PR já ocorridos (novo `closePullRequest` em
  `GitHubPublisherClient`, `deleteRemoteBranch`, best-effort, nunca gravando `pr_open` com
  corpo velho; se o PR **já foi mesclado**, a compensação **não** fecha nem apaga — a
  branch fica como evidência — e emite `publish.stale_after_merge`); (ii) o `PATCH
  /api/drafts/:id` revalida **versão** e **status** **dentro**
  da sua transação → **409 `VERSION_CONFLICT`**/**`REVISION_LOCKED`** (fecha a ordem P→S).
  Cobertura: `apps/api/tests/publish-race-integration.test.ts` (casos S→P, P→S e S→P com
  merge vencido). Errata 2
  no `docs/adr/adr-0010-publicacao-concorrencia.md` e item 7 de `docs/arquitetura-cms.md`.
- **Publicar via PR → HTTP 500 no `publish_requests` com repo `site` sha256** (P0 de
  produção, 17/12): o repositório `estudemarxismo/site` usa **formato de objeto
  `sha256`** (SHAs de 64 chars) e o `CHECK` de `publish_requests.commit_sha` na 0001
  só permitia 40 (`length(commit_sha) = 40`) — o `INSERT` do *bookkeeping* do publish
  falhava com `CHECK constraint failed` (HTTP 500) enquanto o push e a abertura do PR
  seguiam OK. A **migração `0009`**
  (`apps/api/src/db/migrations/0009_publish_requests_commit_sha_object_format.ts`) faz o
  *rebuild* da tabela (o SQLite não altera `CHECK`), aceitando
  `length(commit_sha) IN (40, 64)`, com os três índices recriados e as demais
  restrições idênticas. Comentário no schema Drizzle
  (`apps/api/src/db/schema.ts`) e nota em `docs/arquitetura-cms.md`. Cobertura:
  `apps/api/tests/publish-requests-commit-sha.test.ts` (rebuild com dado de 40
  preservado, rejeição de 41/63/39, idempotência e base nova) e o caso de integração
  do publish com SHA de 64 em `apps/api/tests/publish-hardening.test.ts`.

- **Publicar via PR falhava sempre no `astro check`** (P0 de produção, reportado pelo
  dono em 17/12): o motor Git rodava `npx astro check` no **worktree** recém-criado, que
  não traz `node_modules` (é gitignored). Sem `@astrojs/check` instalado o `npx` sem pin
  baixava `astro@7.5.2` avulso e o Astro caía num **prompt interativo** — não-TTY na API
  → falha em todo publish, com a mensagem mostrando só o banner de telemetria.
  (`apps/api/src/git/site-repo.ts`) Agora o publisher, sob o mesmo mutex do motor Git:
  (1) roda **`npm ci` idempotente no clone persistente** (`--no-audit --no-fund
  --ignore-scripts --include=dev --prefer-offline`, pulando quando `node_modules/astro`
  e `@astrojs/check` já existem; timeout `SITE_DEPS_INSTALL_TIMEOUT_MS`, default
  `600000` ms) — `--include=dev` é obrigatório porque o container roda
  `NODE_ENV=production` e o `@astrojs/check`/`typescript` são **devDependencies** do
  site; (2) expõe o `node_modules` do clone ao worktree por **symlink/junction**,
  removido logo após o check; (3) executa **`npm run check` com o binário LOCAL**
  (nunca `npx` remoto) em ambiente não-interativo (`CI=1`,
  `ASTRO_TELEMETRY_DISABLED=1`, `NO_COLOR=1`, `npm_config_loglevel=silent`).
  `formatAstroCheckOutput` passa a devolver o **tail** real (10 linhas, teto de 4 KB) em
  vez do *head*, então o **422 `ASTRO_CHECK_FAILED`** mostra o erro de verdade no painel
  (o gate continua: o bug era a execução, não a verificação). O boot aquece as deps em
  background (`warmSiteDeps`) para o primeiro publish não pagar o `npm ci` dentro do
  HTTP. Cobertura em `apps/api/tests/astro-check-pipeline.test.ts` (6 casos: install+
  check local, cache com um único `npm ci`, tail do erro, falha do `npm ci`, timeout/
  2 MB sem travar e API → 422 com clone sem deps). Pré-requisitos documentados em
  `docs/arquitetura-cms.md` e `.env.example`.

- **`npm ci` do site dava `401` no GitHub Packages e o publish mascarava a falha**
  (P0b de produção, 17/12 — follow-up do P0 acima): o clone do site depende do pacote
  **privado** `@estudemarxismo/shared` (GitHub Packages) e o container do CMS não tinha
  `NODE_AUTH_TOKEN`; o `npm ci` falhava com `E401` e o erro subia disfarçado de
  "astro check falhou (timeout: 600000ms)". Agora o publish **injeta a credencial do
  registry** em `NODE_AUTH_TOKEN` no env do `npm ci` **e** do `npm run check`, com a
  precedência: **(a)** `NODE_AUTH_TOKEN` do ambiente (PAT *classic* com `read:packages` — o
  **único** caminho aceito pelo npm; desbloqueia a produção sem tocar no App); **(b)** token de
  instalação do GitHub App **restrito a `packages: read`** (`createPackagesTokenProvider`, menor
  privilégio; cacheado em memória até ~5 min antes de `expires_at`) — **atenção:** o GitHub
  Packages npm **não** aceita *installation tokens*, então este caminho não autentica o `npm ci`
  (mint 201, `npm ci` → `403 Permission installation not allowed`); **(c)** sem credencial válida →
  **HTTP 503 `PUBLISH_REGISTRY_AUTH_MISSING`** com mensagem **acionável**
  (`RegistryAuthError`), nunca o "timeout" genérico. O log separa os estágios
  (`site.deps.install_failed` vs `site.deps.check_failed`) e o **422 `ASTRO_CHECK_FAILED`**
  passa a carregar `stage` (`install`/`check`) e o **stderr real** do `npm ci`. O gate
  continua: erro de tipo do conteúdo segue 422 com o tail real do `astro check`.
  (`apps/api/src/git/github-app.ts`, `apps/api/src/git/site-repo.ts`,
  `apps/api/src/routes/publish.ts`, `apps/api/src/observability/errors.ts`,
  `apps/api/src/index.ts`.) Cobertura em `apps/api/tests/astro-check-pipeline.test.ts`
  (16 casos: precedência env vs App, cache do mint do App, ausência de credencial ≠ timeout,
  install vs check no log e no 422/503 na API). Pré-requisitos documentados em
  `docs/arquitetura-cms.md` e `.env.example`.

- **Credencial do registry: 403 do `npm ci` vira 503 acionável, docs sem promessa falsa e warm
  honesto** (follow-up do P0b, 17/12): o `403`/`E403`/`E401` do `npm ci` (token ausente,
  inválido ou sem `read:packages`) era classificado como falha de instalação → **422
  `ASTRO_CHECK_FAILED` stage:install**, escondendo que o problema é **credencial**. Agora
  `isRegistryAuthFailure` reconhece o código do npm (`E401`/`E403`) e as mensagens
  `401 Unauthorized`/`403 Forbidden`/`Permission installation not allowed`/`unauthenticated` em
  `npm.pkg.github.com` → **503 `PUBLISH_REGISTRY_AUTH_MISSING`** com hint apontando o **PAT
  (classic)**, enquanto pacote/versão inexistente (`E404`/`ETARGET`) **segue 422** (contrato
  preservado); o log ganhou o evento próprio `site.deps.install_auth_failed`. **O `npm ci` passou a
  rodar com `npm_config_loglevel=error`** (o check segue `silent`): com `silent` o npm não escreve
  **nada** no stderr — comprovado contra o npm real — e sem o `npm error code E401/E403` não há o
  que classificar; era essa a metade que faltava para o 403 deixar de escapar como 422. O aquecimento de
  boot deixou de mentir: deps em cache ⇒ `npm ci` pulado ⇒ `site.deps.warm_skipped
  { installed: true, credentialExercised: false }` (o antigo `warm_ok {"installed":false}`
  sugeria que o caminho de credencial havia sido validado); `warm_ok` só quando o `npm ci`
  rodou. **Docs corrigidas:** `Packages: Read-only` no GitHub App **não** resolve o registry npm
  (GitHub Packages só autentica PAT classic) — `docs/arquitetura-cms.md`, `.env.example`,
  `docs/runbooks/github-app.md`, `docs/runbooks/incidentes.md` e o handoff da onda. Cobertura em
  `apps/api/tests/astro-check-pipeline.test.ts` (classificação dos dois lados, 503 por
  credencial × 422 por conteúdo, warm com/sem credencial exercida) e
  `apps/api/tests/site-sync-hardening.test.ts` (`warm_skipped`/`warm_ok`/`warm_failed`).

- **Rodapé flutuante com a lista de Rascunhos vazia** (`apps/web`): o shell da
  aplicação não ocupava a altura da viewport, então o `AppVersionFooter` "subia"
  e ficava no meio da página quando o conteúdo era curto (ex.: "Nenhum rascunho
  encontrado"), deixando uma área morta abaixo. O shell raiz agora é uma **coluna
  flex com `min-height: 100dvh`** (`flex min-h-dvh flex-col`), o `<main>` empurra o
  rodapé com `flex: 1 0 auto` (`flex-[1_0_auto]`) e o rodapé é `flex-shrink: 0`
  (`shrink-0`), permanecendo no fluxo do documento (base do documento, **sem**
  `position: fixed`) (`apps/web/src/App.tsx`,
  `apps/web/src/components/AppVersionFooter.tsx`). Cobertura de estrutura em
  `apps/web/tests/shell-sticky-footer.test.tsx`.

- **"Meus Rascunhos" listava o acervo publicado** (`GET /api/drafts`): sem um
  `status` explícito (ou com `?status=all`, o rótulo "Todos os ativos" da UI) a
  listagem não aplicava filtro algum e devolvia os espelhos `published` criados
  por `syncSiteCatalogToDatabase` — a tela do estúdio exibia os itens do acervo
  com badge "Publicado". Agora o default filtra os **status ATIVOS**
  (`draft`, `in_review`, `changes_requested`); `published` e `archived` só
  aparecem com filtro explícito (`?status=published` / `?status=archived`) e as
  visões de lixeira (`onlyDeleted`/`includeDeleted`) permanecem inalteradas
  (`apps/api/src/routes/drafts.ts`, `apps/api/src/services/content-repository.ts`).

- **UI de filtros alinhada ao default de status ATIVOS** (`apps/web`): o filtro
  "Status editorial" agora mapeia o status escolhido para o parâmetro `status` do
  servidor e refaz a consulta (antes filtrava só no cliente sobre o conjunto
  baixado) — sem isso, "Arquivado"/"Publicado"/"PR aberto" apareceriam vazios após
  o default passar a devolver só ativos. A contagem "N arquivados ocultos · Ver
  arquivados" passa a vir de uma consulta própria (`?status=archived`). No Acervo,
  a retomada de um rascunho já em andamento volta a encontrar revisões em
  `pr_open` (consulta via visão `includeDeleted`, que ignora o default de ativos);
  sem isso o fluxo tentava `createDraft` e recebia **409 REVISION_ALREADY_OPEN**
  (`apps/web/src/App.tsx`, `apps/web/src/components/SiteCatalogView.tsx`).

### Security

<!-- Correções de vulnerabilidade / endurecimento. -->

### Removed

<!-- Funcionalidades removidas ou descontinuadas. -->

- **Código morto** (Fase 6 / #68): função `resolveMediaByFilenames`
  (`apps/api/src/services/media-publish.ts`, sem consumidores), 15 aliases de tipo
  `*Row` não utilizados em `apps/api/src/db/schema.ts`, e o tipo `MediaAssetInsert`
  - factory `makeMediaAsset` (`apps/api/tests/factories/index.ts`), sem nenhum uso
  em testes/e2e. Detritos `apps/api/apps/*` já não existiam no repositório
  (cobertos por `.gitignore`).

---

## Histórico

> Consolidação curada do histórico real do repositório (31 commits iniciais,
> 2026-12-14 → 2026-12-16). Todo item abaixo deriva de um commit rastreável — nenhuma
> entrada é inventada. Os marcos seguem as fases definidas em
> [`docs/arquitetura-cms.md`](docs/arquitetura-cms.md) (Roadmap de Execução em Fases).

### Fase 0 — Fundação & Infraestrutura — 2026-12-14 → 2026-12-15

Semente do monorepo: workspaces, empacotamento Docker e CI. (3 commits)

#### Added

- Fundação do monorepo CMS (workspaces `apps/api` + `apps/web`), `Dockerfile`, `docker-compose.yml` com serviço `cloudflared` e CI inicial (`a612fc5`).

#### Fixed

- CI compila `@estudemarxismo/shared` antes de `typecheck` e `test` (`19d8214`).
- `Dockerfile` garante `devDependencies` no build e adiciona `.dockerignore` (`cdaa70e`).

---

### Fase 1 — Auth, SQLite & Motor Git/Zod — 2026-12-15

Autenticação, banco relacional e motor de publicação via Pull Request. (2 commits)

#### Added

- Autenticação via Cloudflare Access JWT/JWKS (`jose`) com RBAC (`escritor`, `revisor`, `webmaster`) e banco SQLite (`node:sqlite` + `drizzle-orm/sqlite-proxy`) (#3, #4) (`574ed7a`).
- Sincronização dos schemas Zod com o `site`, clone Git local gerenciado (`SiteRepoService`) e motor de abertura/sincronização de Pull Requests via GitHub App (#5, #6) (`ceb2505`).

---

### Fase 2 — Editores de Conteúdo & Modelagem — 2026-12-15

Interface editorial, modelagem relacional e padronização de UX. (5 commits)

#### Added

- Estúdio Modular (Conceito 3), editor rico MDX, upload de mídia, fila de revisão, soft delete e histórico de versões (`76e544a`).
- Modelagem relacional normalizada (3FN/BCNF/4FN) e migrações versionadas do banco (#29) (`b0c842e`).
- Criação preguiçosa (*lazy draft*) ao alterar um item e botão Fechar com aviso de descarte (#31) (`c4c7726`).
- Padronização dos formulários, criação unificada de conteúdo (`+ Novo Conteúdo`) e bloqueio de rotas sem autenticação (#34, #35) (`b110067`).

#### Changed

- Definições globais de arquitetura, DER, UX/UI e padrões de componentes persistidas em `docs/` (#34) (`b826c57`).

---

### Etapa 0 — Auditoria Técnica & Endurecimento — 2026-12-16

Correções estruturais e decisões de arquitetura (ADRs) após a auditoria do Squad Tech
(15/12/2026): zod, `shared`, máquina de estados, transações, grafo, mídia, publish,
compose, deploy e webhook. (16 commits)

#### Added

- Validação referencial do grafo de conhecimento no publish + endpoint para o editor (Etapa 0.8 / #43) (`57bc061`).
- Compose de produção endurecido e guard de boot `NODE_ENV`/`DEV_AUTH_EMAIL` (#46) (`69efaf5`).
- Motor de publicação endurecido: `astro check` obrigatório, webhook `merge`→`published`, mutex por `repoPath` e *prune* de `editorial/*` (Etapa 0.10 / #45) (`fbd682b`).
- Pipeline de mídia no publish: cópia para o `site` com dedupe `sha256`, `publicUrl` e validação de dimensões (Etapa 0.9 / #44) (`23cb2b8`).
- Uploader de mídia envia `widthPx`/`heightPx` via `ImageBitmap` com fallback (#44) (`2bbc683`).

#### Changed

- Migração do Zod para `4.6.7` e persistência do ADR-0001 (extração do `shared`) (#60) (`42ca736`).
- Transações atômicas (`withTransaction`) em todos os fluxos multi-escrita + ADR-0002 (Etapa 0.3 / #38) (`8cca37b`).
- Consumo de `@estudemarxismo/shared@1.0.0` do GitHub Packages e remoção de `packages/shared` (#62) (`da5bccc`).
- ADR-0003 — GitHub Actions como modelo único de deploy do `site` (Etapa 0.12 / #47) (`d7b3ad4`).
- ADR-0004 — domínio Webmaster no workflow editorial: 2 alvos e autopublicação auditada (Etapa 0.2 / #37) (`5e8ae93`).
- *Bump* de `@estudemarxismo/shared` para `1.0.1` (`normalizeContentSlug` multi-locale) (#58) (`97120dd`).
- README com o pin de `@estudemarxismo/shared` atualizado para `1.0.1` (#58) (`790d453`).

#### Fixed

- Máquina de estados inviolável no publish e bloqueio de edição de revisões publicadas (Etapa 0.4 / #39) (`bf7720a`).
- `resolveOrCreate` idempotente e `revision_number` sem race (Etapa 0.5 / #40) (`8dc12f5`).
- Checksum de migração por conteúdo com auto-heal, `UNIQUE(revision_id, step_order)` e `normalizeContentSlug` multi-locale (#58) (`47bae54`).

#### Security

- Guard de versão idêntica do `@estudemarxismo/shared` entre os consumidores no CI (#63) (`0098266`).
- Token do GitHub fora da URL e *prune* de caminhos `editorial/*` no publish (#45) (`fbd682b`).

#### Removed

- Tabela `role_permissions` (substituída pelo RBAC estático) (#58) (`47bae54`).
- Pacote local `packages/shared` (fonte única migrada para `estudemarxismo/schemas`) (#62) (`da5bccc`).

---

### Fase 4 — Hardening, Observabilidade, CI/E2E & Cobertura — 2026-12-16

Endurecimento operacional: observabilidade, testes E2E e política de cobertura. (5 commits)

#### Added

- Suíte E2E Playwright do fluxo editorial com GitHub mockado + CI no padrão do `site` (audit, SHA pins, concurrency) (#53) (`9e79334`).
- Observabilidade: logs estruturados com `request-id`, error boundary auditado no Hono e `/api/health` profundo (Fase 4.6 / #56) (`4dd4c2d`).
- Coverage gate v8 com thresholds do baseline e factories determinísticas (#55) (`76aa84a`).

#### Fixed

- Asserção de toast ancorada em texto+tom (`data-toast-tone`) evita flake posicional (#53) (`8379259`).
- Estabilização dos timeouts da suíte (15s global para integração git/FS, 20s no editor) e filtro de ruído de log (#56) (`0b86b4a`).

#### Security

- Triggers imutáveis (append-only) em `audit_logs`/`revision_events` (#56) (`4dd4c2d`).
- Higiene LGPD das fixtures de teste (#55) (`76aa84a`).

---

<!--
  Convenções de manutenção:
  - Não reescreva entradas antigas; adicione novas linhas em [Unreleased].
  - Ordem das categorias: Added, Changed, Deprecated, Removed, Fixed, Security.
  - Escreva no imperativo/curto e, quando útil, cite a Issue (`#NN`) e o hash do commit.
-->
