---
feature: redesign-shell-dashboard
status: implementado
area: frontend
risco_provisorio: baixo
risco_efetivo: baixo
triagem:
  auth: false
  pii_menor: false
  contrato_cross_repo: false
  dinheiro: false
  migracao_destrutiva: false
contrato: nenhum
adr: [adr-0019]
issue: "#198"
branch: feat/issue-198-redesign-shell-dashboard
data: 24/12/2026
---

# Spec — redesign-shell-dashboard (Redesign do painel CMS: sidebar colapsável, Home dashboard híbrido A+C e refinamentos editoriais)

> **Tier do blueprint:** Tier 2 (ADR leve + STRIDE + Mermaid cirúrgico, Schema-First, TDD + smoke, CI `lint`/`typecheck`/`test` + Semgrep/Trivy/Gitleaks bloqueantes). `risco_efetivo` não desce abaixo do Tier.

## 1. Objetivo e escopo

- **Problema / motivação:** hoje o CMS utiliza navegação horizontal no topo (`apps/web/src/App.tsx:976`, fechada em `apps/web/src/App.tsx:1156`), abre diretamente na lista de rascunhos sem visão consolidada (`apps/web/src/App.tsx:178`, `activeSection` inicial `'drafts'`), exige navegar até `Webmaster` para alternar o Modo Manutenção (aba `maintenance` é a primeira de `TAB_ORDER`, `apps/web/src/components/WebmasterTabs.tsx:59`), ainda usa `Fraunces` nos títulos (`apps/web/src/index.css:5`) em vez de `Archivo` do portal público e exibe jargões técnicos (*Lazy Draft*, *Zod*, *Sharp*, caminhos `src/content/...`) na interface editorial.
- **Objetivo:** entregar o novo shell administrativo com **barra lateral esquerda colapsável**, **Home (`Início`) com KPIs consolidados, fila acionável por papel e atalhos rápidos** (híbrido A + C, sem Favoritos) e os **refinamentos de UI/UX aprovados no protótipo do FigCraft**, sem remover nenhuma funcionalidade existente e mantendo o orçamento de bundle e a conformidade WCAG 2.2 AA.
- **Dentro do escopo:**
  - **Backend (`apps/api`):** novo endpoint autenticado `GET /api/dashboard/summary` retornando contagens agregadas (KPIs), fila `actionItems` ("Precisa de você"), `recentDrafts` (top 5 do usuário) e `recentActivity` (top 6 eventos da trilha editorial `revision_events`, sem `actorEmail` e sem `audit_logs`), respeitando rigorosamente o papel e o id da sessão.
  - **Shell (`apps/web`):** substituição do header horizontal superior por `AppSidebar` (256px expandida / 64px trilho colapsado com `Ctrl+B` e persistência em `localStorage`, auto-colapso ao abrir editor, drawer móvel `< 768px` com `useFocusTrap` e `Esc`) + `AppTopbar` enxuta (breadcrumb, busca rápida, botão único `+ Novo Conteúdo`).
  - **Toggle de Modo Manutenção na sidebar:** componente `SidebarMaintenanceToggle` na base da sidebar (visível somente para `webmaster`), reutilizando `GET /api/webmaster/maintenance` (`apps/api/src/routes/webmaster.ts:127`) e `POST /api/webmaster/maintenance/toggle` (`apps/api/src/routes/webmaster.ts:141`) com `InlineConfirm` obrigatório antes de acionar a Cloudflare.
  - **Nova Home (`Início`):** seção padrão pós-login (`activeSection = 'home'`), estruturada no **grid de 12 colunas** (margem 32px, gutter 16px, base 8px), com saudação, seletor de visão **client-side** para quem acumula permissões (`Revisor | Webmaster`, apenas para `webmaster`), 4 KPI cards, fila **Precisa de você**, **Acesso rápido** (4 atalhos), **Meus rascunhos recentes** e **Atividade recente**.
  - **Refinamentos transversais de UI/UX:**
    - Fonte de destaque **`Archivo` (800/900, self-hosted OFL)** nos títulos principais (`--font-display`), mantendo `Source Serif 4`, `IBM Plex Sans` e `IBM Plex Mono`.
    - **Rascunhos:** chips de status alinhados à esquerda acima do título; botões de ação minimalistas (apenas ícones + tooltip acessível).
    - **Editor MDX (`TextAnalysisEditor`):** toggle explícito `Preview` (On/Off) na barra superior + rodapé fixo no painel de edição exibindo contador de palavras, caracteres e tempo estimado de leitura.
    - **Acervo (`SiteCatalogView`):** substituição do caminho físico `src/content/...` pelo `slug` legível; botões-ícone minimalistas com tooltip.
    - **Arquivos (`FilesView`):** seletor segmentado `[ Blocos | Lista ]` alinhado à direita dos filtros (filtros agrupados lado a lado à esquerda), reutilizando `SegmentedRadioGroup`.
    - **Webmaster (`WebmasterTabs`):** promoção de `Cabeçalho e menus` para primeira aba ativa das 4 abas estruturais (`header`, `footer`, `categories`, `faq`), mantendo retrocompatibilidade graciosa do deep-link `?wm=maintenance` (D2 — decidida no GATE 1).
    - **Limpeza de jargão técnico:** revisão da microcopy em todas as telas conforme o doc de UX `docs/ux/redesign-shell-dashboard.md §4` (entra em commit seguinte — card `@ui-ux`).
- **Fora de escopo:**
  - Seção de *Favoritos* na sidebar (explicitamente descartada pelo PO; evita nova tabela/migração no SQLite).
  - Paleta de comandos modal `Ctrl+K` completa com execução arbitrária de ações (Onda 2; nesta Onda 1 o campo da topbar filtra/redireciona busca rápida em Rascunhos/Acervo).
  - Card *Saúde da plataforma* com chamadas externas ao vivo (Cloudflare/GitHub/R2) na Home (Onda 2).
  - Sparklines ou bibliotecas de gráficos no frontend (respeito ao orçamento de bundle, ADR-0006).
  - Alterações em `@estudemarxismo/shared` (permanece em `1.5.0`), no repositório `estudemarxismo/site`, em autenticação JWKS/RBAC (`apps/api/src/auth/`) ou em migrações de banco.
  - Autosave no editor (proibido por contrato em `docs/padroes-componentes-e-decisoes.md:42`).
- **Usuários / papéis afetados:** `escritor`, `revisor` e `webmaster` (cada um vendo na sidebar e na Home apenas os blocos e ações permitidos pelo seu papel).

## 2. Contratos (entrada, saída, erros)

> O endpoint `GET /api/dashboard/summary` é **interno ao CMS** (consumido exclusivamente por `apps/web`). Por não cruzar fronteira com `estudemarxismo/site`, seus tipos vivem no novo `dashboard.ts` de `apps/api/src/routes/` e em `apps/web/src/lib/api.ts`, sem exigir release de `@estudemarxismo/shared`.

### 2.1 Entrada

| Origem | Contrato (tipo/schema) | Validação na fronteira | Autorização |
| :--- | :--- | :--- | :--- |
| `GET /api/dashboard/summary` | **Sem parâmetros**: query string e body não são lidos; papel (`role`) e id vêm exclusivamente da sessão (`c.get('user')`) | Nenhuma entrada externa a validar (não há 400 de validação) | Registrado atrás de `authMiddleware` (`apps/api/src/app.ts:271`; padrão de registro em `apps/api/src/app.ts:278-294`) + filtragem por `user.role` e `user.id` no servidor (R5, R13) |
| `GET /api/webmaster/maintenance` *(existente)* | Sem parâmetros (`apps/api/src/routes/webmaster.ts:127`) | N/A | Sessão autenticada; a UI só renderiza/dispara o bloco com `permissions.canManageWebmaster` (R7) |
| `POST /api/webmaster/maintenance/toggle` *(existente)* | `{ enabled: boolean, confirm: true }` (`parseToggleInput` em `apps/api/src/routes/webmaster.ts:46`) | Validação estrita já vigente (`confirm: true` obrigatório; `enabled` booleano) | `requireRole('webmaster')` (`apps/api/src/routes/webmaster.ts:141`) |
| `localStorage['cms.sidebar.collapsed']` | `'true' \| 'false'` | Leitura defensiva com fallback `'false'` (expandida por padrão) | Cliente (preferência visual não sensível) |
| `localStorage['cms.files.viewMode']` | `'grid' \| 'list'` | Leitura defensiva com fallback `'grid'` (Blocos) | Cliente (preferência visual não sensível) |
| `?wm=<slug>` *(atualizado)* | `enum { header, footer, categories, faq, maintenance }` | Valor desconhecido ou ausente ⇒ `header` (nova aba padrão); `maintenance` (bookmark legado) ⇒ abre `header` e foca/destaca o controle de manutenção na sidebar (D2) | Avaliado **após** o gate `permissions.canManageWebmaster` (`apps/web/src/components/useWebmasterDeepLink.ts:66`) |

### 2.2 Saída

`200 OK` de `GET /api/dashboard/summary`:

```ts
interface DashboardSummaryResponse {
  generatedAt: string; // ISO-8601 UTC
  role: 'escritor' | 'revisor' | 'webmaster'; // papel da sessão (nunca vem do cliente)
  kpis: {
    // Rascunhos ativos = workflow_status IN ('draft','in_review','changes_requested')
    // (ACTIVE_DRAFT_STATUSES, apps/api/src/routes/drafts.ts:138), deleted_at IS NULL.
    // Escopo: escritor = created_by = sessão; revisor/webmaster = todos.
    activeDrafts: number;
    activeDraftsDelta7d: number;   // criados nos últimos 7 dias (created_at >= now - 7d) no mesmo escopo
    inReviewCount: number;         // workflow_status = 'in_review' no escopo da sessão (escritor: próprios; revisor/webmaster: fila global)
    openPrsCount: number;          // workflow_status = 'pr_open' no escopo da sessão (escritor: próprios; revisor/webmaster: todos)
    publishedCatalogCount: number; // content_items com lifecycle_status = 'publicado' AND deleted_at IS NULL (global, igual para todos os papéis)
  };
  sidebarBadges: {
    drafts: number; // = kpis.activeDrafts (escopo da sessão)
    review: number; // 0 para escritor; = kpis.inReviewCount para revisor/webmaster
  };
  actionItems: Array<{
    id: string;                    // content_revisions.id
    kind: 'review' | 'fix_rejected' | 'merge_pr';
    title: string;
    targetType: 'textos' | 'analises' | 'glossario' | 'trilhas' | 'timeline' | 'header' | 'footer' | 'navigation' | 'categories' | 'faq';
    subtitle: string;              // ex.: "Enviado por Ana Silva há 2h" — só users.name, nunca e-mail
    draftId: string;
    prNumber: number | null;       // de publish_requests da revisão, quando houver
    prUrl: string | null;
    updatedAt: string;
  }>; // máximo 6; ordem: kind (review → fix_rejected → merge_pr), empate por updatedAt DESC
  recentDrafts: Array<{
    id: string;
    title: string;
    targetType: string;   // DraftTargetType
    status: string;       // EditorialStatus
    updatedAt: string;
  }>; // máximo 5; created_by = sessão, deleted_at IS NULL, updatedAt DESC; sem bodyMdx
  recentActivity: Array<{
    id: string;         // revision_events.id
    actorName: string;  // users.name (fallback "Equipe editorial"); NUNCA users.email
    summary: string;    // rótulo pt-BR do mapa de mapRevisionEventToHistory
    context: string;    // título do rascunho/conteúdo relacionado
    createdAt: string;
  }>; // máximo 6; fonte exclusiva revision_events (R6)
}
```

- **Escopo por papel (R5):** o servidor nunca aceita filtro de escopo vindo do cliente. A resposta usa `role`/`id` da sessão conforme a tabela §3.1; `recentDrafts` é sempre do próprio usuário autenticado (`created_by = sessão`).
- **Nomenclatura:** campos espelham o contrato `Draft` do `@estudemarxismo/shared` (`targetType`, `status`), não `contentType` — evita ambiguidade com `content_items.content_type`.

### 2.3 Erros padronizados

Formato do corpo: `{ "error": "<CODE>", "message": "<pt-BR amigável>", "details"?: {...} }`.

| HTTP | `error` | Quando ocorre | Mensagem (pt-BR) |
| :--- | :--- | :--- | :--- |
| 401 | `MISSING_ACCESS_TOKEN` · `INVALID_ACCESS_TOKEN` · `LOGGED_OUT` | Sessão ausente, JWT expirado/inválido ou logout local (`apps/api/src/auth/middleware.ts:110`) — a UI aciona `onAuthFailure` | textos do `authMiddleware` (não alterados) |
| 403 | `USER_NOT_PROVISIONED` · `USER_INACTIVE` | Usuário do Access sem cadastro no CMS ou desativado (`apps/api/src/auth/middleware.ts:146`, `apps/api/src/auth/middleware.ts:157`) | textos do `authMiddleware` (não alterados) |
| 503 | `AUTH_MISCONFIGURED` | Verificador JWKS não configurado — fail closed (`apps/api/src/auth/middleware.ts:97`) | texto do `authMiddleware` (não alterado) |
| 500 | `DASHBOARD_SUMMARY_FAILED` | Falha inesperada de leitura no SQLite durante a agregação | `Não foi possível carregar o resumo do painel. Tente novamente.` |

> Não há `400 VALIDATION_ERROR`: o endpoint não lê query string nem body (a versão anterior desta spec previa `?view=`; removido — ver §9 P3). Os códigos de 401/403/503 são emitidos pelo `authMiddleware` existente e **não** são recriados pelo router.

## 3. Regras de negócio e requisitos de performance

### 3.1 Regras de negócio

| # | Regra (testável) | Justificativa | Evidência / teste |
| :--- | :--- | :--- | :--- |
| R1 | Após login válido, o CMS abre na seção `home` (`Início`), substituindo `drafts` como padrão (`apps/web/src/App.tsx:178`). Antes da autenticação, **nenhum** componente do shell (sidebar/topbar/home) é montado | Home como ponto de entrada consolidado + preservação absoluta do Auth Gate (`#35`) | `apps/web/tests/app.test.tsx` (regressão `#35` + default `home`) |
| R2 | A sidebar alterna entre `256px` (expandida) e `64px` (trilho) pelo botão `«`/`»` ou atalho `Ctrl+B` (ignorado quando o foco está em `<input>`/`<textarea>`/`contenteditable`), persistindo em `localStorage['cms.sidebar.collapsed']`. `Ctrl+\` colapsa/expande globalmente (D1) | Ergonomia de painel admin sem conflitar com `Ctrl+B` = negrito do TipTap | `sidebar.test.tsx` (novo, em `apps/web/tests/`) |
| R3 | Ao abrir um rascunho no `DraftEditor`, a sidebar recolhe automaticamente para `64px` (sem sobrescrever a preferência salva no `localStorage`); ao fechar o editor, restaura o estado salvo | Preservar largura útil para o split 50/50 *Editor \| Preview* em notebooks (`1366px`) | `sidebar.test.tsx` (novo) |
| R4 | Navegar pela sidebar ou pelos atalhos da Home com alterações não salvas no editor dispara o mesmo `navigateWithEditorGuard` (`InlineConfirm` de descarte) já vigente | Garantir que nenhuma alteração seja perdida silenciosamente (`docs/padroes-componentes-e-decisoes.md:42`) | `apps/web/tests/app.test.tsx` |
| R5 | `GET /api/dashboard/summary` aplica menor privilégio no servidor a partir de `c.get('user')`: `escritor` ⇒ `content_revisions.created_by = user.id` em todos os blocos (`sidebarBadges.review = 0`, `actionItems` só `fix_rejected` próprios); `revisor` ⇒ escopo global nos KPIs/badges, `actionItems` = fila `in_review` (`review`) + `fix_rejected` próprios; `webmaster` ⇒ idem + `merge_pr` (`pr_open`). `publishedCatalogCount` é global | Evitar vazamento de estado editorial ou administrativo entre papéis | `dashboard.test.ts` (novo, em `apps/api/tests/`) |
| R6 | `recentActivity` é alimentada **exclusivamente** por `revision_events` (`apps/api/src/db/schema.ts:686`), com `actorName = users.name` (fallback `"Equipe editorial"` quando vazio — nunca e-mail) e `summary` pelos rótulos pt-BR do mapa de `mapRevisionEventToHistory` (`apps/api/src/services/content-repository.ts:1076`). O DTO **não existe** com campo `actorEmail`; `audit_logs` (`actor_email_snapshot`, `metadata_json`) nunca é fonte do endpoint. Escopo: `escritor` só eventos de revisões criadas por ele; `revisor`/`webmaster` todos os eventos editoriais | Conformidade LGPD e alinhamento ao achado A3 (`apps/api/src/routes/audit.ts:32`) | `dashboard.test.ts` (novo) |
| R7 | O toggle de Modo Manutenção na sidebar só renderiza quando `permissions.canManageWebmaster === true`, lê o estado real via `GET /api/webmaster/maintenance` e **sempre** exige confirmação via `InlineConfirm` antes de enviar `POST /api/webmaster/maintenance/toggle` com `{ enabled, confirm: true }`; após o POST relê o `GET` (sem otimismo) | Evitar queda acidental do portal público com um clique errado | `sidebar-maintenance.test.tsx` (novo) + `apps/web/tests/webmaster-maintenance.test.tsx` |
| R8 | No `TextAnalysisEditor`, o toggle `Preview` liga/desliga o painel de pré-visualização mantendo o texto digitado intacto, e o rodapé calcula contagem de palavras, caracteres (sem tags HTML/MDX cruas do TipTap) e tempo estimado de leitura (~200 palavras/min) em tempo real sem bloquear digitação | Ergonomia de escrita solicitada no protótipo | `apps/web/tests/editor-and-preview.test.tsx` |
| R9 | Em `Rascunhos` e `Acervo`, todas as ações de linha usam botões-ícone minimalistas com `aria-label` igual ao tooltip e nenhuma funcionalidade existente (editar, histórico, abrir revisão, corrigir, visualizar, criar cópia, abrir no portal, excluir/restaurar) é removida | Guardrail de escopo do `AGENTS.md §5` (item 6) + comentários #4 e #9 do PO | `apps/web/tests/app.test.tsx`, `apps/web/tests/site-catalog-synced.test.tsx` |
| R10 | Em `Arquivos`, a alternância `[ Blocos \| Lista ]` preserva filtros ativos, ações de cópia/exclusão e preferência em `localStorage['cms.files.viewMode']` | Comentários #10 e #12 do PO | `apps/web/tests/forms-ux.test.tsx` |
| R11 | Na área `Webmaster`, `Cabeçalho e menus` (`header`) é a primeira aba ativa (4 abas estruturais); `?wm=maintenance` (bookmark legado da `#153`) não gera erro: abre `header` e foca o controle de manutenção na sidebar (D2) | Comentário #11 do PO + retrocompatibilidade de bookmarks | `apps/web/tests/webmaster-tabs.test.tsx`, `apps/web/tests/webmaster-tab-parse.test.ts` |
| R12 | A fonte `Archivo` (800/900) é servida 100% self-hosted (`apps/web/public/fonts/archivo-latin-normal-400-900.woff2`, mesmo arquivo OFL do site), sem chamadas externas a Google Fonts | Política zero chamadas externas (LGPD/GDPR) já vigente no `fonts.css` do CMS | Verificação de build e CSP |
| R13 | O router do dashboard é montado **somente** atrás de `authMiddleware` (`app.use('/api/dashboard', authMiddleware)` + `app.route('/api/dashboard', createDashboardRouter(db))`), no mesmo bloco dos demais routers (`apps/api/src/app.ts:278-294`); o handler não lê `c.req.query()` para escopo | Fechar a fronteira: escopo só da sessão; nenhuma rota anônima | `dashboard.test.ts` (novo): 401 sem token |

### 3.2 Performance

| Métrica | Alvo | Como medir |
| :--- | :--- | :--- |
| Latência p95 de `GET /api/dashboard/summary` | `< 80 ms` com 1.000 revisões e 500 itens no acervo | Benchmark local + `EXPLAIN QUERY PLAN` (índices de `apps/api/src/db/migrations/0008_perf_indexes.ts:24`, `docs/performance-queries.md`) |
| Orçamento de bundle inicial (`apps/web`) | Gate executável `scripts/check-bundle-budget.mjs:50-53`: `≤ 460 kB` brutos / `≤ 140 kB` gzip (ADR-0006 registra 450/140; o script é a fonte do CI) | `npm run build && npm run check:bundle` |
| Contagem de palavras/caracteres no editor | `< 5 ms` por atualização em textos de 15.000 palavras (com debounce leve ou `useDeferredValue`) | Teste unitário de utilitário puro `countEditorialWords` |

## 4. Casos de borda

| # | Cenário | Comportamento esperado | Coberto por |
| :--- | :--- | :--- | :--- |
| B1 | Atalho `Ctrl+B` pressionado com cursor dentro do `RichMdxEditor` (TipTap) | Aplica **negrito** no texto e **NÃO** colapsa/expande a sidebar; `Ctrl+\` funciona globalmente (D1) | `sidebar.test.tsx` (novo) |
| B2 | Usuário sem nenhum rascunho, sem pendências e acervo ainda não sincronizado (estado zero) | KPIs exibem `0`, **Precisa de você** exibe estado vazio positivo ("Tudo em dia por aqui"), **Meus rascunhos recentes** oferece CTA `+ Novo Conteúdo` | `dashboard-home.test.tsx` (novo) |
| B3 | Falha de rede ou `500 DASHBOARD_SUMMARY_FAILED` em `GET /api/dashboard/summary` | Exibe banner persistente de erro (`role="alert"`) com botão `Tentar de novo`, mantendo sidebar e botão `+ Novo Conteúdo` totalmente operacionais | `dashboard-home.test.tsx` (novo) |
| B4 | `GET /api/webmaster/maintenance` retorna `503 MAINTENANCE_NOT_CONFIGURED` ou `502` | Bloco de Modo Manutenção na sidebar exibe estado `Indisponível` com tooltip/mensagem acionável e desabilita o switch sem quebrar a navegação | `sidebar-maintenance.test.tsx` (novo) |
| B5 | Usuário abre editor (sidebar auto-colapsa), fecha o editor clicando em outro item da sidebar com alterações não salvas | `InlineConfirm` de descarte abre antes da navegação; se cancelar, permanece no editor com sidebar em `64px`; se confirmar descarte, navega e restaura o estado salvo da sidebar | `sidebar.test.tsx` (novo) |
| B6 | Mobile `< 768px` com Drawer aberto + `Esc` pressionado | `Esc` fecha apenas o Drawer e devolve o foco ao botão `☰` (respeitando a hierarquia do `Esc` de `docs/padroes-componentes-e-decisoes.md:47` sem acionar saída do editor) | `apps/web/tests/a11y-keyboard.test.tsx` |
| B7 | Usuário `webmaster` acessa `?wm=maintenance` via bookmark antigo | Abre seção `Webmaster` na aba `header` e move o foco (com anúncio `aria-live` discreto) para o controle de Modo Manutenção na sidebar (D2) | `apps/web/tests/webmaster-tabs.test.tsx` |
| B8 | Usuário com papel `escritor` chama `GET /api/dashboard/summary` (com qualquer query string, ex.: `?view=webmaster&authorId=outro`) | Query ignorada; resposta estritamente do escopo do `escritor` (`role: 'escritor'`, `sidebarBadges.review === 0`, `actionItems` só `fix_rejected` próprios, zero itens de terceiros) | `dashboard.test.ts` (novo) |
| B9 | Ator de evento com `users.name` vazio/em branco | `recentActivity.actorName` = `"Equipe editorial"` — **nunca** cai em `users.email` | `dashboard.test.ts` (novo) |
| B10 | Rascunho em `pr_open` sem `pr_number`/`pr_url` em `publish_requests` (linha legada) | `actionItems[kind=merge_pr].prNumber/prUrl = null`; a UI esconde a ação "Ver PR" e mantém "Abrir revisão" | `dashboard-home.test.tsx` (novo) |

## 5. Modelagem de ameaças (STRIDE)

> **Triagem das 5 perguntas (`docs/specs/README.md`):** `auth: false` · `pii_menor: false` · `contrato_cross_repo: false` · `dinheiro: false` · `migracao_destrutiva: false` ⇒ `risco_provisorio: baixo` e `risco_efetivo: baixo` (valor do `@arq` na revisão de GATE 1; o `@sec` pode reavaliar no GATE 2). Justificativa do triagem: o mecanismo de autenticação, os 3 papéis e o login **não mudam** (o endpoint novo usa o mesmo `authMiddleware`); não há campo de PII novo (nome de exibição já sai em `GET /api/drafts` e `resolveHistoryActor`); o contrato do `shared` não muda; sem dinheiro; sem migração. Ainda assim registra-se STRIDE **simplificado** (padrão Tier 2) porque o endpoint agrega dados entre entidades e a sidebar passa a expor o toggle de manutenção em qualquer tela. Cada mitigação abaixo é um requisito numerado da §3.1.

| Categoria | Ameaça (como o ataque ou erro explora) | Mitigação obrigatória | Evidência (`path:line`) ou teste |
| :--- | :--- | :--- | :--- |
| **S** — Falsificação (Spoofing) | Chamar `GET /api/dashboard/summary` sem sessão, ou forjar identidade por header/cookie não assinado para se passar por revisor/webmaster | Router montado atrás de `authMiddleware`: JWT Cloudflare Access verificado contra o JWKS do time (`iss`/`aud`); nenhum header de identidade é lido; sem verificador ⇒ `503` fail closed (R13) | `apps/api/src/app.ts:271`; `apps/api/src/auth/middleware.ts:110` |
| **T** — Adulteração (Tampering) | Enviar parâmetros de escopo (`?view=`, `?authorId=`) para ler dados de outro papel, ou forjar o corpo do toggle de manutenção sem `confirm: true` | O handler não lê parâmetros de escopo — papel e id vêm só de `c.get('user')` (R13, B8); `POST /maintenance/toggle` rejeita `confirm !== true` no servidor e exige `requireRole('webmaster')` (R7) | `apps/api/src/routes/webmaster.ts:46`; `apps/api/src/routes/webmaster.ts:141` |
| **R** — Repúdio (Repudiation) | Webmaster nega ter ativado o Modo Manutenção pela sidebar, ou tenta apagar o rastro | O toggle continua chamando o endpoint existente, que grava `audit_logs` na mesma transação (`recordAuditLog` com `action`, `from`, `to`); `recentActivity` é leitura da trilha append-only `revision_events` (R6) | `apps/api/src/routes/webmaster.ts:161`; `apps/api/src/db/schema.ts:686` |
| **I** — Vazamento de dados (Information disclosure) | "Atividade recente"/"Precisa de você" expor `actorEmail`, `audit_logs` (`actor_email_snapshot`, `metadata_json`) ou ações `user.*` a não-webmasters; nome vazio cair em e-mail | `recentActivity` só de `revision_events`; `actorName = users.name` com fallback fixo `"Equipe editorial"` (R6, B9); `audit_logs` segue exclusivo de `webmaster`; o DTO do dashboard não tem campo de e-mail | `apps/api/src/routes/audit.ts:51`; `apps/api/src/auth/actor-visibility.ts:27` |
| **D** — Negação de serviço (Denial of service) | Agregações pesadas a cada carga da Home (SQLite) ou `DashboardHome` inflando o chunk inicial do bundle | Contagens com índices existentes (alvo p95 < 80 ms; `EXPLAIN QUERY PLAN` no PR) + `DashboardHome` via `React.lazy`/`DeferredBoundary` + gate `check:bundle` (140 kB gzip) | `apps/api/src/db/migrations/0008_perf_indexes.ts:24`; `scripts/check-bundle-budget.mjs:52` |
| **E** — Elevação de privilégio (Elevation of privilege) | `escritor`/`revisor` ver a fila global ou acionar o toggle de manutenção; deep-link `?wm=` contornar o RBAC para alcançar a área do Webmaster | Filtro de escopo por `user.role`/`user.id` no servidor (R5); toggle renderizado só com `canManageWebmaster` e `requireRole('webmaster')` no servidor (R7); `?wm=` só é lido depois do gate `canManageWebmaster` (R11) | `apps/api/src/routes/drafts.ts:253`; `apps/web/src/components/useWebmasterDeepLink.ts:66` |

## 6. Fluxos e máquina de estados

```mermaid
stateDiagram-v2
    [*] --> Unauthenticated
    Unauthenticated --> Home_Expanded: Login válido (pref default)
    Unauthenticated --> Home_Collapsed: Login válido (pref collapsed=true)

    Home_Expanded --> Home_Collapsed: Toggle « ou Ctrl+B (fora de input)
    Home_Collapsed --> Home_Expanded: Toggle » ou Ctrl+B (fora de input)

    Home_Expanded --> Editor_AutoCollapsed: Abrir rascunho / + Novo Conteúdo
    Home_Collapsed --> Editor_AutoCollapsed: Abrir rascunho / + Novo Conteúdo

    Editor_AutoCollapsed --> Home_Expanded: Fechar editor (restaura pref=false)
    Editor_AutoCollapsed --> Home_Collapsed: Fechar editor (restaura pref=true)
    Editor_AutoCollapsed --> Editor_AutoCollapsed: Toggle Preview On/Off
```

## 7. Especificação de integração

| Integração | Direção | Contrato / protocolo | Versão / pin | Permissões / segredo | Tratamento de falha |
| :--- | :--- | :--- | :--- | :--- | :--- |
| SQLite (`content_revisions`, `content_items`, `revision_events`, `publish_requests`, `users`) | leitor (`GET /api/dashboard/summary`) | Drizzle ORM (queries agregadas com índices existentes; `content_items.lifecycle_status = 'publicado'` para `publishedCatalogCount`) | — | Somente leitura | HTTP `500 DASHBOARD_SUMMARY_FAILED` + banner com retry na UI |
| Cloudflare Maintenance API (via `apps/api/src/routes/webmaster.ts`) | existente (`GET` / `POST /toggle`) | JSON `{ enabled, confirm: true }` | — | Env runtime-only já configurada (`CLOUDFLARE_*`) | `503`/`502` exibido como estado `Indisponível` na sidebar sem travar shell |
| Clone do repositório do site (`siteRepo`) | **não consumido** pelo dashboard | O Acervo (`GET /api/site/content/:type`) continua lendo o clone; `publishedCatalogCount` vem do SQLite (`content_items`), portanto a Home não depende de `siteRepo` configurado | — | — | — |
| `@estudemarxismo/shared` | consumidor (sem alteração) | `UserRole`, `EditorialStatus`, `DraftTargetType`, `ROLE_PERMISSIONS` | `1.5.0` (exato) | Nenhum | Guard `scripts/check-shared-pin.mjs` no CI |

- **Envs novas:** nenhuma.
- **Migrações:** nenhuma.
- **Contrato cross-repo:** nenhum (`@estudemarxismo/shared` permanece em `1.5.0`).

## 8. Critérios de aceite (testes obrigatórios)

- [ ] `dashboard.test.ts` (novo, em `apps/api/tests/`): `GET /api/dashboard/summary` sem token ⇒ `401 MISSING_ACCESS_TOKEN` (R13); usuário inativo ⇒ `403 USER_INACTIVE`; para cada papel (`escritor`, `revisor`, `webmaster`) devolve `role`, `kpis`, `sidebarBadges`, `actionItems`, `recentDrafts`, `recentActivity` com o escopo exato de R5; query string arbitrária (`?view=webmaster&authorId=outro`) não altera o resultado (B8); nenhuma resposta contém `actorEmail` nem dado de `audit_logs` para não-webmasters; `actorName` vazio ⇒ `"Equipe editorial"` (B9); erro de leitura ⇒ `500 DASHBOARD_SUMMARY_FAILED` (R5, R6, R13).
- [ ] `sidebar.test.tsx` (novo, em `apps/web/tests/`): colapsar/expandir sidebar (256↔64px), persistência em `localStorage`, atalho `Ctrl+B` respeitando foco em inputs/TipTap (B1) e `Ctrl+\` global, auto-colapso ao abrir editor e restauração ao fechar (R2, R3, B5).
- [ ] `sidebar-maintenance.test.tsx` (novo, em `apps/web/tests/`): toggle de manutenção oculto para `escritor`/`revisor`, visível para `webmaster`, exige `InlineConfirm` antes do `POST /toggle` (nenhum `POST` sem confirmação) e trata `503`/`502` com estado `Indisponível` (R7, B4).
- [ ] `dashboard-home.test.tsx` (novo, em `apps/web/tests/`): renderização dos 4 KPIs, fila "Precisa de você", 4 atalhos de acesso rápido, tabela de rascunhos, atividade recente, seletor de visão `Revisor | Webmaster` (somente para `webmaster`), estado vazio (B2), estado de erro com retry (`role="alert"`, B3) e item `pr_open` sem URL (B10).
- [ ] `apps/web/tests/editor-and-preview.test.tsx`: toggle `Preview` On/Off preservando o texto editado e rodapé com contagem de palavras, caracteres (sem tags HTML/MDX cruas) e tempo de leitura (R8).
- [ ] `apps/web/tests/site-catalog-synced.test.tsx` e `apps/web/tests/site-catalog-sync-feedback.test.tsx`: slug legível em vez de caminho físico + botões-ícone com `aria-label` igual ao tooltip no Acervo (R9); `apps/web/tests/forms-ux.test.tsx`: alternância `[ Blocos | Lista ]` em Arquivos preservando filtros e preferência (R10).
- [ ] `apps/web/tests/webmaster-tabs.test.tsx` e `apps/web/tests/webmaster-tab-parse.test.ts`: aba padrão `header`, ausência da aba de manutenção no `tablist` (4 abas estruturais) e fallback seguro de `?wm=maintenance` → `header` + foco no toggle da sidebar (R11, B7).
- [ ] `apps/web/tests/app.test.tsx`: sem sessão ⇒ nenhum componente do shell montado (regressão `#35`); com sessão ⇒ seção inicial `home`; navegação com alterações não salvas dispara `InlineConfirm` (R1, R4).
- [ ] `apps/web/tests/a11y.test.tsx` e `apps/web/tests/a11y-keyboard.test.tsx`: zero violações `axe-core` (WCAG 2.2 AA) na Home, sidebar expandida/colapsada, drawer móvel com `useFocusTrap` e `Esc` (B6), e botões-ícone minimalistas.
- [ ] `e2e/editorial-flow.spec.ts`: fluxo ponta a ponta atualizado (login sem sidebar → Home → criar rascunho → editor com sidebar auto-colapsada em 64px → revisão) verde no Playwright + `axe-core`.
- [ ] Gates do repo: `npm run lint`, `npm run lint:md`, `npm run check:exports-doc`, `npm run typecheck`, `npm run typecheck:e2e`, `npm test`, `npm run build` e `npm run check:bundle` (gate `460 kB` brutos / `140 kB` gzip) todos verdes.

## 9. Premissas, ambiguidades e decisões abertas

| # | Tipo | Descrição | Decisão adotada / quem decide |
| :--- | :--- | :--- | :--- |
| P1 | Premissa (PO) | A paleta **v2.3.0 (D8)** (`docs/design-system/README.md:427` §8) será aplicada antes ou no primeiro commit desta entrega para evitar estilizar sobre os hex antigos (`#FAF6EF` / `#C41E3A`). | **PO no GATE 1 (26/12/2026):** D8 (v2.3.0) aplicada **antes** desta entrega — card próprio (`#200`) |
| P2 | Premissa (PO) | O campo de busca na topbar na Onda 1 redireciona/filtra a listagem de Rascunhos ou Acervo; uma Command Palette modal (`Ctrl+K`) completa fica para a Onda 2. | **PO no GATE 1 (26/12/2026):** adotada — busca da topbar na Onda 1 filtra Rascunhos/Acervo; `Ctrl+K` (Command Palette) fica na Onda 2 |
| P3 | Premissa (`@arq`) | `?view=reviewer\|webmaster` **saiu** do contrato do endpoint: cada usuário tem um único papel (`USER_ROLES` do `@estudemarxismo/shared`; `users.role_code`) e o `webmaster` já acumula `canReview` + `canManageWebmaster` (`ROLE_PERMISSIONS`), então o seletor `Revisor \| Webmaster` é estado de apresentação no cliente — o servidor devolve sempre o recorte do papel da sessão. Com isso não há `400 VALIDATION_ERROR` no endpoint. | **Ratificada pelo PO no GATE 1 (26/12/2026)** — `@arq` (decisão de arquitetura; sem impacto de contrato externo) |
| P4 | Premissa (`@arq`) | `recentActivity` lê **somente** `revision_events`; `audit_logs` fica fora do endpoint (carrega `actor_email_snapshot` e `metadata_json` — PII de colegas). Assim não há "eventos `user.*`" no feed para nenhum papel, nem para `webmaster`. | **Ratificada pelo PO no GATE 1 (26/12/2026)** — `@arq` (menor superfície de PII) |
| D1 | Decidida (GATE 1) | Atalho de colapsar a sidebar: `Ctrl+B` conflita com **negrito** quando o cursor está no editor rico. Proposta: `Ctrl+B` colapsa a sidebar **somente fora de campos editáveis** e `Ctrl+\` funciona globalmente. | **PO no GATE 1 (26/12/2026):** adotada — `Ctrl+B` colapsa a sidebar **só fora de campo editável**; `Ctrl+\` global |
| D2 | Decidida (GATE 1) | No deep-link legado `?wm=maintenance`, redirecionar silenciosamente para a aba `header` destacando/focando o toggle de manutenção na sidebar (em vez de manter uma 5ª aba redundante). | **PO no GATE 1 (26/12/2026):** adotada — `?wm=maintenance` abre Webmaster na aba `header` + foco no toggle de manutenção da sidebar |

- Decisões do doc de UX (`docs/ux/redesign-shell-dashboard.md §7`), todas fechadas pelo PO no GATE 1 (26/12/2026): **U1** (= P1) D8 antes — issue `#200`; **U2** `Preview` inicial ligado em `≥ 1024px` e desligado em `< 1024px`; **U3** contador `palavras · caracteres · ~X min de leitura`; **U4** `Archivo` self-hosted (WOFF2 OFL do site); **U5** (= P2); **U6** (= D1); **U7** (= D2); **U8** seletor `Revisor ↔ Webmaster` = lente de apresentação no cliente (nada oculto); **R1** rodapé de versão no rodapé da sidebar; **R4** rótulo `Movido para a lixeira`.
- Divergência factual registrada para o `@documentador`: o ADR-0006 registra `450 kB` brutos, mas o gate executável (`scripts/check-bundle-budget.mjs:50-53`) aplica `460 kB`; esta spec cita o gate real.

## 10. Histórico

| Data | Status | Evento | Ref |
| :--- | :--- | :--- | :--- |
| 24/12/2026 | draft | Spec criada após aprovação do protótipo no FigCraft (12 comentários resolvidos) | `#198`, `adr-0019` |
| 24/12/2026 | draft | Revisão do `@arq` para o GATE 1: evidências `path:line` conferidas contra a `main` (`1eb6231`), STRIDE §5 completo (6 linhas), `risco_efetivo: baixo` (triagem 5×false), `?view=` removido do endpoint (P3), `recentActivity` restrita a `revision_events` (P4), códigos 401/403/503 reais do `authMiddleware`, casos B8–B10 e critérios de aceite por arquivo de teste real | `#198`, `adr-0019` |
| 26/12/2026 | aprovado | GATE 1 aprovado pelo PO — aprovado ⭐; P1 → D8 antes (issue `#200`), P2/D1/D2 adotadas, P3/P4 ratificadas, U2/U3/U4/U8/R1/R4 decididas | `#198`, PR `#199`, `66f05c6` |
| 25/12/2026 | implementado | GATE 2 — merge `2c03950` (PR #206); revisão rodada 2 `APROVADO` (PR #207, `eaf83d5`) | `#198` |
