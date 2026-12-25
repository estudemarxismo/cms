---
feature: redesign-shell-dashboard
status: implementado
issue: "#198"
spec: docs/specs/redesign-shell-dashboard.md
telas:
  - "01 · Home — Desktop (Sidebar Expandida)"
  - "02 · Home — Desktop (Sidebar Colapsada / Trilho 64px)"
  - "03 · Home — Mobile (Drawer Aberto, 390px)"
  - "04 · Rascunhos (Listagem)"
  - "05 · Editor MDX (Sidebar Auto-Colapsada 64px)"
  - "06 · Acervo (Catálogo do Site)"
  - "07 · Arquivos (Galeria de Mídia)"
  - "08 · Revisão Editorial (Workspace + Diff)"
  - "09 · Webmaster (Cabeçalho, Rodapé, Categorias, FAQ)"
  - "10 · Equipe (Gestão de Usuários)"
  - "11 · Login (Cloudflare Access Gate — sem sidebar)"
data: 24/12/2026
---

# UX — redesign-shell-dashboard

> **Status do documento:** `implementado` — aprovado no **GATE 1** (PO, 26/12/2026) junto com a
> spec `docs/specs/redesign-shell-dashboard.md` (PR #199 mergeado em `66f05c6`, branch
> `feat/issue-198-redesign-shell-dashboard`); implementado no **GATE 2** (merge `2c03950`,
> PR #206; revisão rodada 2 `APROVADO`, PR #207, `eaf83d5`). **Microcopy, estados, foco e
> contraste saíram prontos daqui** — o `@dev` não inventa texto nem estado (`docs/ux/README.md`).

## 0. Contexto · Issue · spec (`docs/specs/redesign-shell-dashboard.md`) · telas afetadas

- **Issue:** `#198` — `[UX/UI] Redesign do painel CMS: sidebar colapsável, Home dashboard (híbrido A+C) e refinamentos editoriais` (`status:spec`, `area:frontend`, `prioridade:media`).
- **Spec:** `docs/specs/redesign-shell-dashboard.md` — `risco_provisorio: baixo` / `risco_efetivo: baixo` · `contrato: nenhum` · `adr: [adr-0019]` · **PR #199** (docs-only; base `main`, branch `feat/issue-198-redesign-shell-dashboard`).
- **ADR:** `docs/adr/adr-0019-redesign-shell-sidebar-dashboard.md` (Status **Aceito** — flip no commit do `@dev`, `2c03950`).
- **Protótipo de referência (FigCraft):** `estudemarxismo-cms-redesign-hibrido-ac.figcraft` — 4 páginas, **11 telas** (01–11), 12 comentários do PO resolvidos. O protótipo é a referência visual; **a spec é o contrato** e este doc é a interface executável: em estado/texto vale este doc; em funcionalidade vale a spec.
- **Design System:** [`../design-system/README.md`](../design-system/README.md) — a **decisão D8** (paleta v2.3.0, §8) é a **premissa P1/U1, decidida no GATE 1: aplicada antes desta entrega — card `#200`**; `apps/web/src/index.css:16-31` **ainda está na v2.2.1** (`#FAF6EF` / `#C41E3A`) até o card `#200`. Este doc especifica os **tokens alvo D8** (§2.2) e o mapa de contraste medido (§5).
- **Padrões de fluxo:** [`../padroes-componentes-e-decisoes.md`](../padroes-componentes-e-decisoes.md) — sem autosave `:42-44`, hierarquia do `Esc` `:47` (§2, item 4), sticky footer §5 `:105-112`.
- **Papéis / personas:** `escritor`, `revisor`, `webmaster`. O papel e o escopo de dados vêm sempre da sessão (`GET /api/dashboard/summary` sem parâmetros — spec P3/R5/R13).
- **Público externo:** `N/A` — painel interno autenticado; o portal público não muda nesta issue (fora de escopo `estudemarxismo/site`).
- **Fora de escopo (spec §1):** Favoritos na sidebar; Command Palette `Ctrl+K` (Onda 2); card *Saúde da plataforma* (Onda 2); sparklines/gráficos; `@estudemarxismo/shared`, `estudemarxismo/site`, auth JWKS/RBAC e migrações; autosave. **Também fora do redesenho funcional:** o workspace de Revisão Editorial (a tela 08 do protótipo é referência visual; a tela existente herda o shell e a limpeza de microcopy — §0.1).

### 0.1 As 11 telas do frontmatter: o que a `#198` faz em cada uma

| # | Tela (FigCraft) | Escopo nesta issue | Onde está hoje (`path:linha`) |
| :-: | :--- | :--- | :--- |
| 01 | Home — Desktop (Sidebar expandida) | Nova seção padrão pós-login (`activeSection = 'home'`), `AppSidebar` 256px, `AppTopbar` 56px, `DashboardHome` (4 KPIs, Precisa de você, Acesso rápido, Rascunhos recentes, Atividade recente). | Header horizontal a substituir: `apps/web/src/App.tsx:976-1156`; seção inicial atual `'drafts'`: `App.tsx:178`; contrato: `docs/specs/redesign-shell-dashboard.md` §2.2. |
| 02 | Home — Desktop (Sidebar colapsada / trilho 64px) | Trilho `64px` com ícones, tooltips acessíveis e badges; `Ctrl+B` fora de campos editáveis e `Ctrl+\` global (D1); preferência em `localStorage['cms.sidebar.collapsed']` (fallback expandida). | Novo `AppSidebar`; spec R2 e B1; header atual `apps/web/src/App.tsx:976-1156`. |
| 03 | Home — Mobile (Drawer aberto, 390px) | Drawer `288px` com backdrop, `useFocusTrap` e fechamento por `Esc` (fecha só o drawer); `☰` na topbar. | Toggle atual `apps/web/src/App.tsx:1093-1108`; `apps/web/src/lib/focus-trap.ts:36`; spec B6. |
| 04 | Rascunhos (Listagem) | Chip de status à esquerda acima do título; ações de linha só-ícone com tooltip; skeleton de 4 linhas (fecha P-4 do DS); empty com `Limpar filtros`; subtítulo editorial. Fluxo e ações preservados. | `apps/web/src/App.tsx:1304-1962` — título/subtítulo `:1309-1318`, loading `:1500`, empty `:1504`, ações `:1704-1906`, paginação `:1948-1960`. |
| 05 | Editor MDX (Sidebar auto-colapsada 64px) | Toggle `Preview` (On/Off) na barra superior; rodapé do painel de edição com `palavras · caracteres · tempo de leitura` (U3); selo de validação em linguagem editorial. Salvar manual, `ValidationSummary` e guarda de saída preservados. `StructureDraftEditor` recebe só a limpeza de jargão. | `apps/web/src/components/TextAnalysisEditor.tsx:1421` (toggle atual), `:1786-1876` (split), `:345` (`showPreviewSplit`), `:120-126` (`countBodyWords`), `:1407` (selo); `apps/web/src/components/StructureDraftEditor.tsx:493` e `:607`. |
| 06 | Acervo (Catálogo do site) | Slug legível (`/{coleção}/{slug}`) em vez de caminho físico; ações de linha só-ícone com tooltip; banner de sincronização sem jargão; textos de lixeira/arquivo sem "Soft". Sync e CRUD preservados. | `apps/web/src/components/SiteCatalogView.tsx:80` (componente), `:299-307` (título/subtítulo), `:321` (botão sincronizar), `:424` (filtro de inativos), `:452` (skeleton), `:468` (empty), `:520` (slug), `:535-608` (ações), `:541-546` (`InlineConfirm`). |
| 07 | Arquivos (Galeria de mídia) | Seletor segmentado `Blocos` / `Lista` à direita dos filtros (filtros lado a lado à esquerda); preferência em `localStorage['cms.files.viewMode']` (fallback `grid`); skeleton compatível com o modo ativo; título `Arquivos e Mídia`. Upload e CRUD preservados. | `apps/web/src/components/FilesView.tsx:32` (componente), `:178` (título), `:189` (enviar), `:246-290` (abas + `FilterBar`), `:329` (loading), `:337` (empty), `:344` (grade), `:478` (lixeira). |
| 08 | Revisão Editorial (Workspace + diff) | **Sem redesenho funcional:** herda o shell (sidebar/topbar) e a limpeza de microcopy; `ReviewWorkspace` preservado. A fila é a listagem da seção `review` (`Fila de Revisão`). | `apps/web/src/components/review/ReviewWorkspace.tsx:85` (componente), `:353` (loading), `:360-372` (erro), `:389` (h1), `:515-588` (abas); fila em `apps/web/src/App.tsx:1309-1318`. |
| 09 | Webmaster (Cabeçalho, rodapé, categorias, FAQ) | `Cabeçalho e menus` vira a 1ª aba ativa das **4 abas estruturais** (`header`, `footer`, `categories`, `faq`); a aba `Modo manutenção` sai do `tablist` e o controle passa à sidebar; `?wm=maintenance` abre `header` e foca o toggle (D2); aviso aponta o novo local; painéis reutilizados. | `apps/web/src/components/WebmasterTabs.tsx:59` (`TAB_ORDER`), `:65-71` (rótulos), `:210`; seção em `apps/web/src/App.tsx:1283-1308`; painel de manutenção `apps/web/src/components/WebmasterMaintenancePanel.tsx:240`. |
| 10 | Equipe (Gestão de usuários) | Herda o shell e a limpeza de microcopy (`Equipe e Permissões`, subtítulo); formulário, tabela e RBAC preservados. | `apps/web/src/components/UsersView.tsx:37` (componente), `:154-155` (título), `:292` (tabela), `:295` (loading). |
| 11 | Login (Cloudflare Access Gate — sem sidebar) | Continua **isolado, sem sidebar nem topbar** (`#35`); microcopy do protótipo; status em linguagem editorial (`Sistema no ar` em vez de `API: online`). | `apps/web/src/App.tsx:766-795` (shell do login), `:776` (h1), `:792` (status), `:922-935` (card), `:934` (botão). |

### 0.2 O que muda e o que não muda

| Área | Muda | Não muda |
| :--- | :--- | :--- |
| Shell | Header horizontal sai; entram `AppSidebar` (256/64/drawer) + `AppTopbar` (breadcrumb, busca, `+ Novo Conteúdo`); versão/status vão para o rodapé da sidebar (risco R1 em §7). | Papéis, permissões (`ROLE_PERMISSIONS` 1.5.0), rotas `/api/*`, login isolado (`#35`), `AppVersionFooter` como componente reutilizado. |
| Home | Nova seção padrão `home`; novos blocos e endpoint `GET /api/dashboard/summary` (contrato da spec §2.2); contagens e fila por papel. | Escopo de dados: sempre da sessão (R5/R13); `recentActivity` só de `revision_events` (P4/R6), sem `audit_logs` e sem e-mail. |
| Rascunhos | Ordem chip → título; ações só-ícone; skeleton; empty com `Limpar filtros`; subtítulo. | Status, transições, paginação, publish via PR, guarda de saída, fluxo de revisão. |
| Editor MDX | Toggle `Preview`; rodapé contador; selo de validação sem "Schema". | Sem autosave (`padroes :42-44`); `Salvar rascunho` / `Ctrl+Enter`; `ValidationSummary`; somente leitura em `pr_open`/`published`; demais editores (só microcopy). |
| Acervo | Slug legível, ícones com tooltip, textos de sync/lixeira sem jargão. | Sincronização, criação de cópia, arquivar, excluir, restaurar, `InlineConfirm`, `CatalogLoadingSkeleton`, `SyncFeedbackBanner`. |
| Arquivos | Seletor `Blocos` / `Lista` (persistido); filtros lado a lado; skeleton; título `Arquivos e Mídia`. | Upload, filtros por tipo, busca, excluir/restaurar, cópia de link/MDX. |
| Webmaster | 4 abas estruturais com `header` padrão; toggle de manutenção na sidebar; aviso do novo local; `?wm=maintenance` compatível (D2). | Painéis e publishes estruturais (§6–§8 de `padroes`); `?wm=` só depois do gate `canManageWebmaster`; manutenção continua com confirmação + releitura. |
| Revisão · Equipe · Login | Herdam shell e microcopy (Equipe/Login); Revisão só herda o shell. | Fluxos de revisão, aprovação, thread, diff, CI, RBAC e Equipe. |

## 1. Fluxo do usuário (Mermaid; caminhos de erro)

```mermaid
flowchart TD
    A["Acesso ao CMS"] --> B{"Sessão válida? (GET /api/me)"}
    B -- "não · 401 · 403" --> L["Login isolado: sem sidebar, sem topbar, sem dados internos"]
    L -- "Entrar via Cloudflare Access" --> A
    B -- "sim" --> H["Home / Início (padrão pós-login)"]
    H --> Q{"GET /api/dashboard/summary"}
    Q -- "200" --> OK["Saudação · 4 KPIs · Precisa de você · Acesso rápido · Rascunhos recentes · Atividade recente"]
    Q -- "500 ou falha de rede" --> ERR["Banner role=alert + Tentar de novo; sidebar, topbar e + Novo Conteúdo seguem operacionais"]
    Q -- "401 ou 403" --> L
    OK --> NAV{"Ação do usuário"}
    NAV -- "sidebar · atalho da Home · busca da topbar (P2)" --> SEC["Rascunhos · Acervo · Arquivos · Revisão · Webmaster · Equipe"]
    NAV -- "Novo Conteúdo ou abrir rascunho" --> ED["Editor: sidebar auto-colapsa para 64px"]
    ED --> PV{"Toggle Preview (U2)"}
    ED --> OUT{"Sair do editor"}
    OUT -- "com alterações" --> CF["InlineConfirm de descarte"]
    CF -- "Cancelar ou Esc" --> ED
    CF -- "Descartar" --> REST["Navega e restaura a largura salva da sidebar"]
    OUT -- "sem alterações" --> REST
    SEC -- "qualquer 401 ou 403" --> L
```

```mermaid
flowchart TD
    A["Sidebar — Modo manutenção (só canManageWebmaster)"] --> G{"GET /api/webmaster/maintenance"}
    G -- "200" --> T["Switch com o estado real: Site no ar ou Em manutenção"]
    G -- "502 ou 503" --> IND["Badge Indisponível + switch disabled + Tentar de novo"]
    T -- "clique no switch" --> C{"InlineConfirm obrigatório"}
    C -- "Cancelar ou Esc" --> T
    C -- "Confirmar" --> P["POST /api/webmaster/maintenance/toggle"]
    P -- "200" --> RR["Releitura do GET + toast + estado real (sem otimismo)"]
    P -- "502 ou 503" --> IND
    DL["URL com ?wm=maintenance (bookmark legado)"] --> RB{"canManageWebmaster?"}
    RB -- "não" --> IG["Ignora ?wm: segue na seção permitida, sem erro"]
    RB -- "sim" --> HD["Abre Webmaster na aba header + foco e anúncio discreto no toggle da sidebar (D2)"]
    MB["Abaixo de 768px: botão ☰"] --> DR["Drawer 288px + backdrop + useFocusTrap"]
    DR -- "Esc" --> CL["Fecha só o Drawer e devolve o foco ao ☰"]
    DR -- "item de navegação" --> NAV["Navega (drawer fecha) e aplica a guarda de alterações do editor"]
```

- **Caminho feliz:**
  1. O usuário autentica via Cloudflare Access; a sessão válida (`GET /api/me`) abre o shell com **Home (`Início`)** como seção padrão (substitui `drafts` — R1).
  2. `DashboardHome` carrega por `DeferredBoundary` e busca `GET /api/dashboard/summary` (sem parâmetros). O servidor devolve o recorte do papel da sessão; a Home mostra saudação, 4 KPIs, **Precisa de você**, **Acesso rápido**, **Meus rascunhos recentes** e **Atividade recente**.
  3. O usuário navega pela sidebar agrupada (`CONTEÚDO` · `PUBLICAÇÃO` · `SITE` · `ADMINISTRAÇÃO`), pela busca da topbar (P2/U5) ou pelos atalhos da Home. Itens e ações aparecem conforme o papel (`ROLE_PERMISSIONS`).
  4. Ao abrir um rascunho ou `+ Novo Conteúdo`, a sidebar **auto-colapsa para `64px`** sem sobrescrever a preferência salva; o editor mostra o split `Editor & Preview` e o toggle `Preview`.
  5. Ao sair do editor sem alterações (ou descartando), a largura salva da sidebar é restaurada. A navegação por sidebar, topbar, atalhos e `Sair` passa pela guarda `navigateWithEditorGuard` (`InlineConfirm` de descarte — R4).
  6. Webmaster: o switch `Modo manutenção` fica na sidebar (base, acima do rodapé do usuário), lê o estado real, pede `InlineConfirm` e, após o `POST`, relê o `GET` antes de anunciar sucesso (R7).
- **Caminhos de erro e recuperação:**
  - **Sessão ausente, expirada ou inativa (`401`/`403` — `MISSING_ACCESS_TOKEN`, `INVALID_ACCESS_TOKEN`, `LOGGED_OUT`, `USER_NOT_PROVISIONED`, `USER_INACTIVE`):** `onAuthFailure` limpa a sessão e mostra o **Login isolado**, sem sidebar/topbar nem dado interno (R1/#35). O aviso do `authMiddleware` aparece em `role="status"` na tela (`Autenticação necessária: {authNotice}`).
  - **Falha no `GET /api/dashboard/summary` (`500 DASHBOARD_SUMMARY_FAILED` ou rede):** banner vermelho persistente `role="alert"` no topo da Home com a mensagem da spec §2.3 + botão `Tentar de novo`; sidebar, topbar, busca, `+ Novo Conteúdo` e demais seções continuam operacionais (B3). Nenhum número é inventado (badges ficam sem contagem).
  - **Falha no toggle de manutenção (`502`/`503`, `MAINTENANCE_NOT_CONFIGURED` ou `CLOUDFLARE_API_ERROR`):** o bloco da sidebar mostra `Indisponível` (não o estado antigo como se fosse real), switch `disabled`, tooltip/mensagem acionável e `Tentar de novo`; a navegação não trava (B4). Sem otimismo: o estado só muda após a releitura.
  - **Saída do editor com alterações pendentes:** interceptada por `InlineConfirm` de descarte antes de navegar, fechar ou restaurar a sidebar (B5). `Cancelar`/`Esc` permanece no editor com a sidebar em `64px`; `Descartar` navega e restaura a largura salva.
  - **Deep-link `?wm=maintenance` (bookmark legado, D2):** para `webmaster`, abre `Webmaster` na aba `header` (4 abas estruturais) e move o foco para o toggle de manutenção na sidebar, com anúncio discreto em `aria-live="polite"`. Para quem não é webmaster, o `?wm=` é ignorado (o gate `canManageWebmaster` precede o parse — `useWebmasterDeepLink.ts:66`). Slug desconhecido cai silenciosamente em `header` (sem banner de erro).
  - **Mobile `< 768px` com o drawer aberto + `Esc`:** fecha **apenas** o drawer e devolve o foco ao botão `☰`; não aciona saída do editor (B6). Clique no backdrop também fecha.
  - **401/403 em qualquer outra seção:** mesmo caminho de `onAuthFailure` → Login isolado.
- **Regras de comportamento que não são óbvias pelo diagrama:**
  - **Seletor de visão `Revisor` · `Webmaster` (P3; só `webmaster`):** é estado de apresentação no cliente; **nenhuma requisição nova, nenhum parâmetro no endpoint**, nunca `?view=`. Decisão U8 (GATE 1): em `Revisor`, o KPI `Aguardando revisão` e os itens `review`/`fix_rejected` de **Precisa de você** ganham destaque/prioridade visual; em `Webmaster`, `PRs abertos no site`, `Publicados no acervo` e os itens `merge_pr` ganham destaque. **Nada é ocultado** nos dois estados; os dados são os mesmos (`role: webmaster`).
  - **Busca da topbar (P2/U5):** na Onda 1, `Enter` com termo aplica o filtro à listagem atual quando a seção é `Rascunhos` ou `Acervo`; nas demais seções, redireciona para `Rascunhos` com o termo no `FilterBar` (`App.tsx:1385`). Consulta vazia não navega; `Ctrl+K` fica para a Onda 2. Sem busca na topbar em `< 768px` (cada listagem mantém seu `FilterBar`).
  - **`+ Novo Clássico` / `+ Nova Análise` (Acesso rápido):** abrem o editor virtual (lazy draft, sem `POST`) com o tipo já selecionado; o botão único `+ Novo Conteúdo` da topbar continua sendo o caminho geral (padrão `padroes-componentes-e-decisoes.md` §2.1 preservado — os tiles vivem só na Home).
  - **Atalhos de colapso (D1, decidida):** `Ctrl+B` colapsa/expande **somente** quando `document.activeElement` não é `input`/`textarea`/`contenteditable` (preserva o negrito do TipTap — B1); `Ctrl+\` funciona globalmente.
  - **Atividade recente:** só `revision_events` (P4/R6) com `actorName` de `users.name` (fallback `Equipe editorial` — B9). O exemplo “Backup SQLite → R2 concluído” do protótipo **não existe** nesta Home (viria de `audit_logs`, fora do endpoint).

## 2. Componentes e Design System

Referência principal: [`../design-system/README.md`](../design-system/README.md) (inventário, WCAG 2.2 AA, decisão D8 §8) e [`../padroes-componentes-e-decisoes.md`](../padroes-componentes-e-decisoes.md) (fluxo, `Esc` `:47`, sticky footer §5). Regra: **reusar antes de criar**; componente novo só com justificativa e tokens.

### 2.1 Grid e tipografia

- **Grid padrão (Desktop ≥ 1280px):** **12 colunas**, margem lateral `32px`, gutter `16px`, unidade base `8px` (ADR-0019 §2).
  - Sidebar expandida `256px` (canvas útil `1184px` em 1440px); trilho `64px`; `AppTopbar` `56px` de altura.
  - Home: KPIs em `4 × 3 cols`; blocos **Precisa de você + Acesso rápido** e **Meus rascunhos recentes + Atividade recente** em **`8 cols + 4 cols`**, alturas pareadas; abaixo de 1280, ver §6.
- **Tipografia:**
  - `--font-display`: **`"Archivo", ui-sans-serif, system-ui, sans-serif`** (peso `800`/`900`, `letter-spacing: -0.02em`) — títulos de tela (`h1`/`h2`) e marca, espelhando o portal v2.3.0. **Hoje `index.css:5` usa `Fraunces`** (muda no PR junto com U4/P1).
  - `--font-serif`: `"Source Serif 4", Georgia, "Times New Roman", serif` — corpo editorial no Editor MDX e Preview.
  - `--font-sans`: `"IBM Plex Sans", system-ui, sans-serif` — toda a interface.
  - `--font-mono`: `"IBM Plex Mono", monospace` — contadores, datas curtas, slugs, versão.
  - Regras do DS §2 preservadas: serif é conteúdo, sans é controle; `font-display` só em título de tela; mono só para dado verificável; nada abaixo de 12px informativo.
  - **Fonte self-hosted (U4, decidida):** o mesmo `archivo-latin-normal-400-900.woff2` do site (OFL, subset `latin`) vai para `apps/web/public/fonts/` e entra em `apps/web/src/fonts.css` (`font-weight: 400 900`, `font-display: swap`, zero chamada externa — LGPD). Remover `Fraunces` do `@theme`/`fonts.css` quando nenhum uso restar.

### 2.2 Tokens: hoje (`index.css`) × alvo D8 (usados neste doc)

> `apps/web/src/index.css:16-31` ainda é a paleta **v2.2.1**. O mapa alvo é o **§8.3 do DS** (site v2.3.0). **Com P1/U1 decidida (D8 antes — `#200`)**, o `@dev` usa sempre `var(--...)` (nunca hex literal) para que o card D8 troque os valores no `:root` sem tocar componente.

| Token | Hoje (`index.css:16-31`, v2.2.1) | Alvo D8 / v2.3.0 (§8.3 do DS) | Nota |
| :--- | :--- | :--- | :--- |
| `--bg-paper` | `#FAF6EF` | **`#F2F2F0`** | `--color-bg` |
| `--surface-card` | `#FDFBF7` | **`#FAFAFA`** | `--color-bg-elevated` |
| `--surface-pure` | `#FFFFFF` | **`#FAFAFA`** | zero branco puro |
| `--surface-subtle` | `#F3ECE1` | **`#E9E9E5`** | `--color-bg-subtle` |
| `--ink` | `#1A1918` | **`#191918`** | texto primário |
| `--ink-secondary` | `#3D3A36` | **`#585751`** | apoio e ícones |
| `--ink-muted` | `#665F57` | **`#67665F`** | piso de texto (≥ 4,5:1 nas 3 superfícies) |
| `--accent` | `#C41E3A` | **`#9E1526`** | ação, link, foco, aba ativa |
| `--accent-hover` | `#9B162D` | **`#7A0F1C`** | hover/pressed |
| `--accent-soft` | `rgb(196 30 58 / .09)` | **`rgb(158 21 38 / .09)`** | fundo discreto |
| `--on-accent` | *(não existe; `text-white` em 23 lugares)* | **`#FAF6EF`** | texto sobre accent (D8 §8.4 item 12) |
| `--border-hairline` | `#E6DFD5` | **`#C8C8C2`** | decorativo (não delimita controle) |
| `--border-strong` | `#CFC6B8` | **`#A9A9A2`** | decorativo |
| `--border-control` | `#8C8275` | **`#898884`** | derivado 70% ink-secondary (D8 §8.3); ≥ 3:1 em bg/card |
| `--border-control-hover` | `#5E564C` | **`#585751`** | hover e uso sobre `--surface-subtle` |
| `--state-success` | *(não existe — `emerald-*`)* | **`#166534`** *(derivado)* | ver §5: `#15803D` do site dá 4,47:1 no bg e 4,12:1 no subtle |
| `--state-warning` | *(não existe — `amber-*`)* | **`#92400E`** *(derivado)* | ver §5: `#A16207` do site dá 4,39:1 no bg e 4,04:1 no subtle |
| `--state-error` | *(não existe — `red-*`/`rose-*`)* | **`#B91C1C`** | igual ao `--color-error` do site |
| `--state-info` | *(não existe — `sky-*`)* | **`#1D4ED8`** | igual ao `--color-info` do site |

- **Tokens novos:** nenhum de marca. Os `--state-*` e `--on-accent` são acréscimos já previstos no **D8 §8.4 item 13** (`estudemarxismo-site/src/styles/global.css:37-40`); os dois derivados (`success`, `warning`) têm razão medida em §5. Até o D8, vale a regra do DS §1.5: **cor de estado nunca é o único sinal** (ícone + texto).
- **Chips/pills:** `--accent` sobre `--accent-soft` em `#FAFAFA` = **6,62:1** (medido no doc `webmaster-reorganizacao.md` §5); `--on-accent` sobre `--state-error`/`--accent` ≥ 7,5:1.

### 2.3 Inventário: reuso × novo

| Elemento | Componente reutilizado ou novo | Tokens CSS | Observação |
| :--- | :--- | :--- | :--- |
| Navegação lateral (256 / 64 / drawer) | **Novo** `AppSidebar` — `apps/web/src/components/shell/AppSidebar.tsx` | `--surface-card`, `--bg-paper`, `--accent`, `--accent-soft`, `--border-hairline`, `--ink`, `--ink-secondary`, `--ink-muted` | Substitui o `<header><nav>` (`App.tsx:976-1156`); grupos por RBAC, badges, botão recolher, slot de manutenção e rodapé do usuário/versão. |
| Barra superior | **Novo** `AppTopbar` — `apps/web/src/components/shell/AppTopbar.tsx` | `--surface-card`, `--border-hairline`, `--border-control`, `--accent`, `--on-accent`, `--ink` | `56px`; breadcrumb, busca rápida e botão único `+ Novo Conteúdo`; `☰` só em `< 768px`. |
| Toggle de Modo Manutenção | **Novo** `SidebarMaintenanceToggle` — `apps/web/src/components/shell/SidebarMaintenanceToggle.tsx` | `--bg-paper`, `--state-success`, `--state-warning`, `--state-error`, `--border-control`, `--ink` | Só `canManageWebmaster`; mesma regra de `WebmasterMaintenancePanel.tsx:240` (GET real → `InlineConfirm` → POST com `confirm: true` → releitura → toast). Não duplicar a lógica: extrair hook/estado compartilhado. |
| Home | **Novo** `DashboardHome` — `apps/web/src/components/dashboard/DashboardHome.tsx` | `--bg-paper`, `--surface-card`, `--surface-subtle`, `--border-hairline`, `--ink`, `--ink-secondary`, `--ink-muted`, `--accent`, `--on-accent` | `React.lazy` + `DeferredBoundary`; grid de 12 colunas; blocos e estados da §3. |
| Ações de linha | **Novo** `IconActionButton` — `apps/web/src/components/ui/IconActionButton.tsx` | `--surface-card`, `--surface-subtle`, `--border-control`, `--ink-secondary`, `--accent`, `--on-accent` | `32×32px` desktop / `44×44px` em toque; `aria-label` = tooltip; tooltip visível em `:hover`/`:focus-visible` e dispensável com `Esc`; variante `href` para link externo. Usado em 2+ telas (Rascunhos, Acervo, trilho). |
| Confirmações | **Reutilizado** `InlineConfirm` — `apps/web/src/components/forms/InlineConfirm.tsx:18` | `--surface-card`, `--border-control`, `--state-error`, `--state-warning` | `role="alertdialog"` no layout banner; `Esc` cancela (`:45`); manutenção, descarte do editor, mover rascunho para lixeira, excluir no Acervo. |
| Seletor de visão e de modo | **Reutilizado** `SegmentedRadioGroup` — `apps/web/src/components/forms/SegmentedRadioGroup.tsx:24` | `--surface-subtle`, `--surface-card`, `--border-control`, `--accent` | `role="radiogroup"`, setas; `Revisor`/`Webmaster` (Home) e `Blocos`/`Lista` (Arquivos). |
| Filtros | **Reutilizado** `FilterBar` — `apps/web/src/components/forms/FilterBar.tsx:19` | `--surface-card`, `--border-control` | Contador “Exibindo X de Y” em `aria-live="polite"`, botão `Limpar filtros`; Rascunhos, Acervo, Arquivos, Revisão. |
| Campos e erros | **Reutilizado** `FormField` (`forms/FormField.tsx:73`) e `ValidationSummary` (`forms/ValidationSummary.tsx:35`) | `--border-control`, `--state-error` | Login dev e Equipe; validação dos editores inalterada. |
| Carregamento sob demanda | **Reutilizado** `DeferredBoundary` — `apps/web/src/components/DeferredBoundary.tsx:27` | `--ink-muted`, `--accent` | `DashboardHome`, `ReviewWorkspace`, painéis do Webmaster, views. |
| Feedback do Acervo | **Reutilizado** `SyncSuccessBanner` (`SiteCatalogFeedback.tsx:59`), `SyncErrorBanner` (`:100`), `SyncFeedbackBanner` (`:151`), `CatalogLoadingSkeleton` (`:186`) | `--state-success`, `--state-error`, `--state-info` | Fonte única de banner/skeleton; não criar markup paralelo. |
| Toasts | **Reutilizado** `ToastProvider` / `useToast` — `apps/web/src/components/ToastProvider.tsx:99` | `--accent`, `--state-*` | Manutenção, CRUD de Rascunhos/Acervo/Arquivos/Equipe; máx. 4; sucesso 5 s, erro 6,5 s. |
| Foco do drawer | **Reutilizado** `useFocusTrap` — `apps/web/src/lib/focus-trap.ts:36` | — | Prende `Tab`/`Shift+Tab` e devolve o foco ao gatilho ao fechar; `Esc` é do drawer. |
| Rodapé de versão | **Reutilizado** `AppVersionFooter` — `apps/web/src/components/AppVersionFooter.tsx:39` | `--ink-muted`, `--font-mono` | A informação (`formatVersionLabel` `:31`) migra para o rodapé da sidebar (R1 em §7); `title` sem as palavras “commit/build/ambiente” (`:64`). |
| Edição | **Reutilizado** `DraftEditor` (`components/DraftEditor.tsx:40`), `TextAnalysisEditor` (`components/TextAnalysisEditor.tsx:240`), `StructureDraftEditor` (`components/StructureDraftEditor.tsx:91`) | tokens atuais | `TextAnalysisEditor` recebe toggle + rodapé; `StructureDraftEditor` só limpeza de jargão; **sem autosave**. |
| Revisão e Equipe | **Reutilizado** `ReviewWorkspace` (`components/review/ReviewWorkspace.tsx:85`) e `UsersView` (`components/UsersView.tsx:37`) | tokens atuais | Preservados; só herdam shell e microcopy. |

- **Componentes novos:** `AppSidebar`, `AppTopbar`, `SidebarMaintenanceToggle`, `DashboardHome`, `IconActionButton` — **5**, todos justificados na tabela. Nenhum outro é criado. `@documentador` registra os 5 no inventário do DS no GATE 2 (governança §9 do DS).
- **Ícones:** reutilizar os `lucide-react` já presentes no chunk inicial de `App.tsx` (evitar import novo no chunk inicial — orçamento de bundle, R2 em §7); o trilho usa ícones já existentes dos itens.

## 3. Matriz de estados (tela/bloco × Loading · Empty · Error · Success)

Nenhuma célula em branco: onde não há estado de dados, `N/A — motivo`. "Herda banner da Home" = o erro do `summary` aparece uma única vez no topo da Home e vale para todos os blocos (um anúncio por evento).

| Tela / bloco | Loading | Empty | Error | Success |
| :--- | :--- | :--- | :--- | :--- |
| **Shell (AppSidebar + AppTopbar)** | `N/A` — o shell só monta depois de `GET /api/me`; antes disso o boot mostra a tela de sessão (`Verificando sessão...`, `role="status"`, `App.tsx:743-761`) | `N/A` — menus são fixos por papel (`CONTEÚDO` sempre tem 4 itens) | `N/A` — sem request próprio; `401`/`403` derruba para o Login isolado | Sidebar (256 ou 64) + topbar + `<main>` com o papel da sessão; item ativo com `aria-current="page"` |
| **Sidebar — badges de contagem** | Skeleton de `12×20px` no lugar do número, `aria-busy="true"` no item | `0` ⇒ **sem badge** (não exibir “0”) | Sem badge (nunca inventa número; erro do summary fica no banner da Home) | Badge `{N}` e o `aria-label`/tooltip do item inclui a contagem: `Rascunhos (12)` |
| **Sidebar — Modo manutenção (só webmaster)** | `Verificando…` + switch `disabled` (`aria-busy`) | `N/A` — estado booleano único (site no ar ou em manutenção) | `Indisponível` + switch `disabled` + tooltip/mensagem acionável + `Tentar de novo`; não trava a navegação (B4) | `● Site no ar` (`#166534`) ou `● Em manutenção` (`#92400E`) + toast após confirmar, com releitura real do `GET` (sem otimismo) |
| **02 · Home — sidebar no trilho 64px** | `N/A` — é o mesmo DOM com rótulos ocultos | `N/A` — mesmos itens do papel | `N/A` — estado visual, sem request | Trilho `64px` com ícones, tooltips 1.4.13 e `aria-label` com contagem; botão `Expandir menu lateral` com `aria-expanded="false"` |
| **03 · Home — drawer móvel (< 768px)** | `N/A` — navegação sem dados | `N/A` — mesmos itens do papel | `N/A` — sem request | Abre com `role="dialog"`, `aria-modal="true"`, `useFocusTrap`; `Esc`/backdrop fecham e devolvem o foco ao `☰` |
| **01 · Home — saudação + seletor de visão** | `N/A` — nome e papel já vêm da sessão | `N/A` — o seletor só existe para `webmaster`; os demais papéis não veem o bloco | `N/A` — estado 100% cliente (P3) | `Bom dia, {nome}.` + frase de pendências; `SegmentedRadioGroup` marca a visão ativa |
| **01 · Home — KPIs (4 cards)** | 4 cards skeleton com `aria-busy="true"` e `motion-reduce:animate-none` | Valores `0` com metadado neutro (ex.: `Nenhum criado nesta semana`, `em fila editorial`) | Herda banner da Home + `Tentar de novo` | Valores reais com metadados: `+{D} nesta semana`, `em fila editorial`, `aguardando merge no site`, `textos, análises e trilhas` |
| **01 · Home — Precisa de você** | 3 linhas skeleton | `Tudo em dia por aqui. Nenhuma pendência para o seu papel.` (card sereno, sem CTA) | Herda banner da Home + `Tentar de novo` | Lista até 6 itens na ordem da API, badge `{N} pendentes`, ação direta por linha (B10: `merge_pr` sem URL esconde `Ver PR` e mantém `Abrir revisão`) |
| **01 · Home — Acesso rápido** | `N/A` — estático por RBAC (sem fetch) | `N/A` — mínimo 3 atalhos para todos os papéis; o 4º (`Menu e rodapé`) só para webmaster | `N/A` — ações client-side | Abre o editor virtual com o tipo escolhido, a seção `Arquivos` ou `Webmaster`; sem toast |
| **01 · Home — Meus rascunhos recentes** | 3 linhas skeleton | `Você ainda não tem rascunhos ativos.` + CTA `+ Novo Conteúdo` (B2) | Herda banner da Home | Lista até 5 itens com tipo, chip de status e data relativa + link `Ver todos →` |
| **01 · Home — Atividade recente** | 3 linhas skeleton | `Nenhuma movimentação recente registrada.` | Herda banner da Home | Lista até 6 eventos de `revision_events` sem PII: `{summary}` + `{actorName} · há {tempo} · {context}` |
| **Topbar — busca rápida** | `N/A` — só filtra listas já carregadas | `N/A` — termo vazio não navega; “sem resultados” é o empty da listagem alvo | `N/A` — client-side | `Enter` aplica o termo em `Rascunhos`/`Acervo` (seção atual) ou redireciona para `Rascunhos` (P2/U5) |
| **04 · Rascunhos — listagem** | Skeleton de 4 linhas (`aria-busy` no cartão; fecha P-4 do DS) | `Nenhum rascunho encontrado para os filtros atuais.` + botão `Limpar filtros` | Banner persistente `role="alert"` + `Tentar de novo` | Linhas com chip de status à esquerda acima do título + ações `IconActionButton` (tooltip = `aria-label`) + `Carregar mais rascunhos` com contador em `aria-live="polite"` |
| **04 · Rascunhos — confirmação de lixeira** | Botão em `busy`/`disabled` enquanto a ação roda | `N/A` — é confirmação | `N/A` — erro vira banner/toast da listagem | `InlineConfirm` fecha; toast de sucesso; foco volta ao gatilho (ou ao próximo item lógico) |
| **05 · Editor MDX — casca e abas** | `DeferredBoundary` (`o editor de conteúdo`) ao abrir pelo dispatcher | Rascunho novo virtual nasce vazio (título/corpo em branco) — é estado de edição, não empty de tela | `ValidationSummary` + erros inline; tipo sem descritor mantém o aviso do `DraftEditor` | Abas `Editor & Preview`, `Ficha & Metadados`, `Conexões do Grafo`, `Código MDX` e barra de ações prontas; `pr_open`/`published` somente leitura |
| **05 · Editor MDX — Toggle Preview + rodapé** | `DeferredBoundary` só enquanto o `Preview` está ligado (`o preview ao vivo`) | Texto vazio: `0 palavras · 0 caracteres · ~0 min de leitura` (U3) | Erro de validação fica no `ValidationSummary`/inline, não no rodapé | Alternância Foco ↔ split 50/50 instantânea com o texto intacto; contagem em tempo real no rodapé |
| **05 · Editor MDX — selo de validação** | `N/A` — derivado do formulário | `N/A` — sempre há um estado (válido ou pendências) | `{N} pendências` (âmbar) + clique leva ao `ValidationSummary`/aba Ficha | `✓ Pronto para revisão · Direitos autorais confirmados` (substitui `Schema Válido`) |
| **06 · Acervo — listagem e sync** | `CatalogLoadingSkeleton` (reutilizado) | `Nenhum conteúdo publicado encontrado para os filtros selecionados.` + `Limpar filtros`; catálogo nunca sincronizado tem faixa própria (`Acervo ainda não sincronizado.`) | `SyncErrorBanner` persistente + `Tentar de novo` | Linhas com `/{coleção}/{slug}` em mono legível, ações `IconActionButton` e banner transitório `✓ Acervo atualizado (...) · {tempo}` |
| **06 · Acervo — excluir (InlineConfirm)** | Botão `disabled` + `busy` | `N/A` — é confirmação | `N/A` — erro vira banner/toast | `InlineConfirm` com a mensagem da §4 + `Excluir`/`Cancelar`; ao confirmar, toast de rascunho de exclusão preparado |
| **07 · Arquivos — biblioteca** | Skeleton compatível com o modo ativo: 6 cards (`Blocos`) ou 5 linhas (`Lista`) + `sr-only` `Carregando arquivos…` | `Nenhum arquivo encontrado nesta categoria.` + CTA `Enviar arquivo` | Banner inline `role="alert"` + `Tentar de novo` | Filtros lado a lado à esquerda; seletor `Blocos`/`Lista` à direita; preferência em `localStorage['cms.files.viewMode']` |
| **07 · Arquivos — envio** | Botão `Enviando…` + `disabled` + `aria-busy`; overlay/lista atualizam | `N/A` — upload não tem estado vazio próprio | Toast de erro + banner inline | Toast `Arquivo enviado com sucesso para a biblioteca.` ou `{N} arquivos enviados com sucesso.` |
| **08 · Revisão — fila** | Mesmo skeleton da listagem (`Rascunhos`/`Revisão` compartilham a lista em `App.tsx`) | `Nenhum rascunho encontrado para os filtros atuais.` + `Limpar filtros` (mesma lista) | Banner persistente + `Tentar de novo` (mesma lista) | Linhas com ações de revisão em ícone e abertura do workspace |
| **08 · Revisão — workspace** | `role="status"` `Carregando a revisão…` (`apps/web/src/components/review/ReviewWorkspace.tsx:353`) | `Rascunho não encontrado.` (`:368`) + botão `Voltar para a fila` | `role="alert"` + `Voltar para a fila`; erros de aba (`Comparação`, comentários) têm `Tentar de novo` próprios | `h1` focado, abas `Prévia`/`Comparação`/`Checklist`; `Aprovar e abrir PR`/`Recusar com motivo` preservados |
| **09 · Webmaster — shell e abas** | `DeferredBoundary` por aba lazy (`header`, `footer`, `categories`, `faq`); a 1ª aba (`header`) ao entrar | Gaps herdados P-3 do DS (microcopy reservada em `docs/ux/webmaster-reorganizacao.md` §3) — **fora do `#198`** | `TabErrorBoundary` isolado por aba + `Tentar de novo` e `Recarregar a página` | 4 abas estruturais com `Cabeçalho e menus` ativa por padrão; aviso do novo local do Modo manutenção; `?wm=maintenance` → `header` + foco no toggle (D2) |
| **10 · Equipe — formulário e tabela** | Skeleton de 3 linhas na tabela (substitui `Carregando usuários...`) | Gap herdado P-3 (DS §10), fora do `#198`; microcopy reservada: `Nenhum colaborador cadastrado ainda.` + `Adicionar usuário` | `role="alert"` inline + toast; erros por campo via `FormField` | Toast de cadastro/alteração; linha atualizada na tabela |
| **11 · Login** | `Verificando sessão...` (`role="status"`, `App.tsx:743-761`) antes de qualquer chrome | `N/A` — a tela só tem a ação de entrar | `role="status"` `Autenticação necessária: {authNotice}` na tela de login; `401`/`403`/`503` do auth caem aqui, sem sidebar | `Entrar via Cloudflare Access` leva ao provedor; sessão válida abre a Home (tela 01) |

## 4. Microcopy (textos finais em pt-BR — zero jargão técnico)

> **Regra consolidada (comentário #7 do PO):** termos de implementação interna (*Lazy Draft*, *Zod*, *Sharp*, *RBAC*, *JWKS*, `origin/main`, `commit SHA`, `src/content/...`, `lazy-loaded`, `Soft Delete`, `Clone espelhado`) **não** aparecem na interface visível. O que está nesta tabela é **texto final**; o `@dev` não improvisa rótulo. Onde o texto já existe e está limpo, o status diz **preservado** com a ref.

| Elemento | Texto final (pt-BR) | Onde / observação |
| :--- | :--- | :--- |
| Marca (sidebar) | `Estude Marxismo` · subtítulo `Central Editorial` | `Archivo` 800; substitui `Atlas Dialético` (`App.tsx:996`) |
| Grupos da sidebar | `CONTEÚDO` · `PUBLICAÇÃO` · `SITE` · `ADMINISTRAÇÃO` | Uppercase 11px; `aria-label` por grupo; grupo sem itens visíveis não renderiza |
| Itens da sidebar | `Início` · `Rascunhos` · `Acervo` · `Arquivos` · `Revisão` · `Webmaster` · `Equipe` | `Revisão` só com `canReview`; `Webmaster` só com `canManageWebmaster`; `Equipe` só com `canManageUsers`; no trilho, tooltip e `aria-label` = `{rótulo}` ou `{rótulo} ({N})` |
| Colapsar/expandir sidebar | `Recolher menu lateral` · `Expandir menu lateral` | Tooltip = `aria-label`; `aria-expanded` + `aria-controls="cms-sidebar"`; atalho (D1) pode aparecer no tooltip |
| Rodapé do usuário (sidebar) | `{nome}` · `{papel}` · `Sair` | `Sair` preserva `aria-label="Sair do CMS"` e tooltip `Sair / trocar usuário` (`App.tsx:1078`, `:1151`) |
| Status/versão (rodapé da sidebar) | `Sistema no ar · v{semver}` · `Sistema indisponível` · `Verificando sistema…` | Substitui `API: online`/`API: {apiStatus}` (`App.tsx:792`, `:1033`); `title` = `Versão {semver} · {sha} · {data}` (sem “commit/build/ambiente”, `AppVersionFooter.tsx:64`) |
| Topbar — trilha | `Início` na Home; `{título da seção}` nas demais (`Meus Rascunhos`, `Acervo Publicado`, `Arquivos e Mídia`, `Fila de Revisão`, `Área do Webmaster`, `Equipe e Permissões`) | `<nav aria-label="Trilha de navegação">`; última parte `aria-current="page"` |
| Topbar — busca | Placeholder `Buscar no acervo ou rascunhos…` | `aria-label="Buscar no acervo ou rascunhos"`; `Enter` aplica (P2/U5); sem `Ctrl+K` na Onda 1; oculta em `< 768px` |
| Topbar — ação global | `+ Novo Conteúdo` | `+ Novo` em `< 768px` com `aria-label="Novo Conteúdo"`; preservado (decisão `#31`); visível inclusive no erro da Home |
| Topbar — mobile | `☰` com `aria-label="Abrir menu de navegação"` / `"Fechar menu de navegação"`; `✕` do drawer com `aria-label="Fechar menu"` | Drawer: `aria-label="Menu de navegação"`; `aria-expanded` no `☰` |
| Home — saudação | `Bom dia, {nome}.` · `Boa tarde, {nome}.` · `Boa noite, {nome}.` | `h1` da Home; pelo horário local do navegador |
| Home — subtítulo | `{N} itens precisam da sua atenção hoje.` (`1 item precisa da sua atenção hoje.`) · `Nenhuma pendência aberta hoje.` | `N` = total de `actionItems` |
| Home — seletor de visão | Legenda `Visão`; opções `Revisor` e `Webmaster` | Só `webmaster`; `SegmentedRadioGroup`; comportamento em §1 (U8) |
| Home — KPIs (rótulo · metadado) | `Rascunhos ativos` · `+{D} nesta semana` ou `Nenhum criado nesta semana` · `Aguardando revisão` · `em fila editorial` · `PRs abertos no site` · `aguardando merge no site` · `Publicados no acervo` · `textos, análises e trilhas` | Valores em mono com destaque; o metadado de PRs substitui `estudemarxismo/site` do protótipo (caminho de repositório) |
| Home — Precisa de você (bloco) | Título `Precisa de você` · badge `{N} pendentes` (`1 pendente`) · vazio `Tudo em dia por aqui. Nenhuma pendência para o seu papel.` | Ações por linha: `Abrir revisão`, `Corrigir`, `Ver PR` |
| Home — Precisa de você (linhas por `kind`) | `review`: `Revisar · {title}` + `{subtitle}` + `Abrir revisão` · `fix_rejected`: `Corrigir · {title}` + `{subtitle}` + `Corrigir` · `merge_pr`: `PR #{prNumber} aguardando merge · {title}` + `{subtitle}` + `Ver PR`; sem `prNumber`/`prUrl`: `Aguardando merge no site · {title}` + `Abrir revisão` | `subtitle` vem da API (só `users.name`, nunca e-mail); B10 |
| Home — Acesso rápido | Título `Acesso rápido` · `+ Novo Clássico` (`Domínio público ou MIA`) · `+ Nova Análise` (`Ensaio, guia ou estudo`) · `↑ Enviar arquivo` (`Imagem ou documento`) · `⚙ Menu e rodapé` (`Área do Webmaster`) | 3 primeiros para todos os papéis; o 4º só para `webmaster`; abrem editor virtual com tipo pré-selecionado/seção (sem toast) |
| Home — Meus rascunhos recentes | Título `Meus rascunhos recentes` · link `Ver todos →` (`aria-label="Ver todos os rascunhos"`) · colunas `Título`, `Tipo`, `Status`, `Atualizado` · vazio `Você ainda não tem rascunhos ativos.` + CTA `+ Novo Conteúdo` | Status pelos `STATUS_LABELS` (`lib/editorial-status.ts:25`); datas relativas (`há 2h`, `ontem`, `há 3 dias`) |
| Home — Atividade recente | Título `Atividade recente` · linha principal `{summary}` · linha de apoio `{actorName} · há {tempo} · {context}` · vazio `Nenhuma movimentação recente registrada.` | `summary` e `actorName` vêm da API (fallback `Equipe editorial` — B9); o item “Backup SQLite → R2 concluído” do protótipo **não entra** (P4/R6) |
| Home — erro de carregamento | `500`: `Não foi possível carregar o resumo do painel. Tente novamente.` · rede: `Não foi possível carregar os dados agora. Verifique sua conexão e tente novamente.` + botão `Tentar de novo` | `role="alert"` persistente; um único anúncio (sem toast duplicado) |
| Sidebar — Modo manutenção | Rótulo `Modo manutenção` · estados `● Site no ar` · `● Em manutenção` · `Indisponível` · confirmação e toasts reutilizados de `WebmasterMaintenancePanel.tsx:141`, `:210-216`, `:300-303` | `Ativar o modo manutenção do site?` / `Desativar o modo manutenção?`; `Ativar manutenção` / `Desativar manutenção`; `Cancelar`; após sucesso, toast daquele componente |
| Sidebar — manutenção indisponível | `Não foi possível verificar o modo manutenção agora.` + `Tentar de novo` | Tooltip/mensagem do estado `Indisponível`; switch `disabled`; sem otimismo |
| 04 · Rascunhos — título e subtítulo | `Meus Rascunhos` · `Gerencie rascunhos locais, envios para revisão e PRs abertos no site.` | Substitui o subtítulo atual com “publicação no GitHub” (`App.tsx:1315`) |
| 04 · Rascunhos — filtros e empty | Placeholder `Título ou slug...` (preservado) · labels `Buscar`, `Tipo`, `Categoria`, `Status editorial` · empty `Nenhum rascunho encontrado para os filtros atuais.` + botão `Limpar filtros` · paginação `Carregar mais rascunhos` / `Carregando...` | O placeholder **não** promete busca por autor (a busca só indexa título/slug — `App.tsx:735-737`); rótulos atuais preservados (`App.tsx:1383-1449`) |
| 04 · Rascunhos — tooltips (`aria-label` idêntico) | `Editar rascunho` · `Visualizar` · `Ver histórico` · `Abrir revisão` · `Enviar para revisão` · `Publicar via PR` · `Atualizar PR` · `Recusar e solicitar ajustes` · `Arquivar` · `Restaurar rascunho` · `Restaurar da lixeira` · `Mover para a lixeira` | Todas as ações de linha viram `IconActionButton` (R9), sem remover nenhuma; `data-testid`s atuais preservados; o grupo tem `aria-label="Ações para {título}"` (contexto por linha) |
| 04 · Rascunhos — lixeira | Confirmação `Mover para a lixeira?` · botões `Mover para a lixeira` / `Cancelar`; na lixeira, tooltip `Restaurar da lixeira` | `InlineConfirm` (`forms/InlineConfirm.tsx:18`); confirmLabel explícito substitui `Confirmar` |
| 05 · Editor MDX — toggle | `Preview` (`aria-pressed`); tooltip `Mostrar pré-visualização` / `Ocultar pré-visualização` | Substitui os rótulos `Foco` / `Split Preview` (`TextAnalysisEditor.tsx:1427-1436`) |
| 05 · Editor MDX — rodapé | `{W} palavras · {C} caracteres · ~{M} min de leitura` (`1 palavra`, `1 caractere`, `~1 min`) | U3 (GATE 1); sem `aria-live` (não interromper a digitação); mono no rodapé do painel de edição; `~200 palavras/min` (R8) |
| 05 · Editor MDX — selo e pendências | `✓ Pronto para revisão · Direitos autorais confirmados` · `{N} pendências` (`1 pendência`) | Substitui `Schema Válido` (`TextAnalysisEditor.tsx:1407`); clique leva ao resumo/aba Ficha (preservado) |
| 05 · Outros editores (trilhas, glossário, linha do tempo) | Selo `✓ Sem pendências` · `{N} pendências` · ajuda `Os campos são conferidos ao sair do campo e antes de salvar.` · toast `Tudo certo: nenhuma pendência encontrada.` | Substitui `Schema Válido` (`StructureDraftEditor.tsx:493`), `Validação pelo schema do shared (Zod) — erros aparecem por campo.` (`:607`) e `Schema válido: nenhuma pendência encontrada.` (`:482`) |
| 06 · Acervo — título, subtítulo e sync | Título `Acervo Publicado` · subtítulo `Conteúdos publicados no portal Estude Marxismo. Clique no ícone de edição para abrir uma cópia editável.` · botão `Sincronizar acervo` (`Sincronizando…`) · banner `✓ Acervo atualizado ({N} conteúdos publicados · {tempo})` · fallback sem catálogo `✓ Acervo atualizado.` | Substitui “Clone espelhado de estudemarxismo/site” (`SiteCatalogView.tsx:302-306`) e `Sincronizar com GitHub` (`:321`); `commit` do detalhe sai (`:65-76`) |
| 06 · Acervo — não sincronizado e erro | Faixa: `Acervo ainda não sincronizado.` + `O acervo publicado ainda não foi carregado neste servidor.` + `Use o botão “Sincronizar acervo” para carregá-lo.` (ou `Peça a um revisor ou webmaster para sincronizar.`) · erro de sync: `Não foi possível atualizar o acervo agora. Tente novamente.` | Substitui `Catálogo ainda não sincronizado — clique em Sincronizar.` (`:454-464`) e `Falha ao sincronizar com o GitHub.` (`:145`) |
| 06 · Acervo — filtros, chips e lixeira | Checkbox `Mostrar itens arquivados e excluídos` · chip `Excluído` · busca `Filtrar por título ou slug...` (preservada) | Remove `(Soft Delete)` de `:424` e `:502`; placeholder atual preservado |
| 06 · Acervo — tooltips (`aria-label` idêntico) | `Criar cópia para edição` · `Abrir no portal (nova aba)` · `Arquivar` · `Excluir` · `Restaurar` | Todas as ações de linha em `IconActionButton` (R9); consolidar os dois botões atuais que chamam o mesmo `handleCloneToDraft(item, 'edit')` (`SiteCatalogView.tsx:549-569` — Eye “Visualizar ou editar” + Pencil “Editar”) em um só (`Criar cópia para edição`), sem perder função; `Abrir no portal (nova aba)` é link para a rota pública do item (`/textos/{slug}`, `/analises/{slug}`, `/trilhas/{slug}`, `/glossario/{slug}`, `/linha-do-tempo/#{slug}` — `estudemarxismo-site/src/lib/content-graph.ts:238-259`) com `target="_blank"` e `rel="noopener noreferrer"` |
| 06 · Acervo — excluir (InlineConfirm) | `Excluir este conteúdo do portal? Ele sai do ar, mas o histórico é preservado.` · botões `Excluir` / `Cancelar` | Substitui o `message="Soft delete?"` (`SiteCatalogView.tsx:541-546`); ao confirmar: `Rascunho de exclusão preparado para “{título}”.` (sem “Soft Delete/Git”) |
| 06 · Acervo — arquivar/restaurar (toasts) | `Rascunho de arquivamento preparado para “{título}”.` · `Rascunho de restauração preparado para “{título}”.` | Substituem as mensagens com `(status: …, arquivo preservado no Git)` (`SiteCatalogView.tsx:263-265`) |
| 07 · Arquivos — título, subtítulo e modo | Título `Arquivos e Mídia` · subtítulo `Imagens e documentos PDF disponíveis para uso nos conteúdos do portal.` · legenda do seletor `Visualização` · opções `Blocos` e `Lista` | Título/subtítulo do protótipo (`FilesView.tsx:178-181`); a área de envio continua listando todos os tipos aceitos |
| 07 · Arquivos — busca, empty e envio | Placeholder `Buscar por nome, legenda ou extensão (ex.: pdf, mp4, comuna)...` (preservado) · empty `Nenhum arquivo encontrado nesta categoria.` + CTA `Enviar arquivo` · `Enviando…` · toast `Arquivo enviado com sucesso para a biblioteca.` / `{N} arquivos enviados com sucesso.` | Empty atual (`FilesView.tsx:337-341`) ganha CTA real; textos de toast atuais preservados (`:88-92`) |
| 07 · Arquivos — tooltips e detalhes | `Copiar MDX` · `Copiar link` · `Mover para a lixeira` · `Restaurar` · `Excluir` · detalhe de imagem `Otimizada para web` | Remove `(Soft Delete)` de `:478`; `Otimizada para web` substitui menção a WebP/AVIF via Sharp |
| 08 · Revisão — textos | Preservados: `Revisão — {título}`, abas `Prévia`, `Comparação`, `Checklist`, `Aprovar e abrir PR`, `Recusar com motivo`, `Voltar para a fila`, `Ver no GitHub`, `Atualizar status`, `Carregando a revisão…` | Nada novo; `Comparação` já substitui “Diff GitHub” do protótipo; nenhum caminho `src/content/...` é exibido no diff atual (`apps/web/src/components/review/DiffView.tsx:160-200`) |
| 09 · Webmaster — título e subtítulo | `Área do Webmaster` · `Configurações de estrutura, navegação e páginas institucionais do portal.` | Substitui o subtítulo atual (`App.tsx:1299-1301`), que citava manutenção e “Pull Request no repositório do site” |
| 09 · Webmaster — aviso | `O controle rápido de Modo manutenção agora fica na barra lateral (abaixo dos menus), acessível de qualquer tela.` | Faixa informativa `role="note"` no topo da área; âmbar discreto (`--surface-subtle`, `--ink-secondary`); `aria-hidden` no ícone |
| 09 · Webmaster — abas | `Cabeçalho e menus` · `Rodapé` · `Categorias` · `FAQ` | Preservados (`WebmasterTabs.tsx:65-71`); a aba `Modo manutenção` sai do `tablist` |
| 09 · Webmaster — painéis | Textos internos dos 4 painéis preservados (incluindo `Publicar via PR`, `Tentar de novo`, `Recarregar a página`) | Ver `docs/ux/webmaster-reorganizacao.md` §4 (aprovado); nenhum novo texto nesta issue |
| 10 · Equipe — título, subtítulo e formulário | `Equipe e Permissões` · `Membros com acesso autorizado à Central Editorial.` · preservados `Cadastrar colaborador no CMS`, `E-mail`, `Nome`, `Papel`, `Adicionar usuário`, `Cadastrando...`, `Equipe cadastrada`, `Alterar papel`, `Reativar` | Título/subtítulo do protótipo (`UsersView.tsx:154-158`); formulário/tabela preservados |
| 10 · Equipe — dica e toast de papel | Preservados: `Mesmo endereço liberado na política do Cloudflare Access.`, `Nome exibido nas revisões, histórico e créditos editoriais.`, `Papel de {nome} atualizado para {papel}.` | `Cloudflare Access` é o provedor de login (não é jargão interno); remover `RBAC/JWKS/(#35)` — já não aparecem no texto visível atual |
| 11 · Login — marca e texto | `Central Editorial · Estude Marxismo` (`h1`) · subtítulo `Acesso restrito a escritores, revisores e webmasters autorizados. Nenhum conteúdo interno é exibido antes do login.` · botão `Entrar via Cloudflare Access` · card preservado `Entrar no Painel Editorial` | Substitui `Atlas Dialético · Acesso restrito` (`App.tsx:779`) e o parágrafo atual (`:924-925`) |
| 11 · Login — status | `Sistema no ar` · `Sistema indisponível` · `Verificando sistema…` | Substitui o badge `API: {apiStatus}` (`App.tsx:792`); mesmo par de cor + texto (nunca só o ponto colorido) |
| Placeholders (inventário) | Topbar `Buscar no acervo ou rascunhos…` · Rascunhos `Título ou slug...` · Acervo `Filtrar por título ou slug...` · Arquivos `Buscar por nome, legenda ou extensão (ex.: pdf, mp4, comuna)...` · Arquivos (legenda) `Ex.: Barricada da Comuna de Paris (1871) ou Caderno de Estudos em PDF` · Login dev e Equipe `colaborador@estudemarxismo.com.br` · Equipe nome `Nome completo` | Preservados os existentes (`App.tsx:1390` e `:901`, `SiteCatalogView.tsx:391`, `FilesView.tsx:220` e `:315`, `UsersView.tsx:212` e `:247`); só os da topbar são novos |
| Validação | `N/A` para campos novos — a issue não cria formulário; mensagens existentes (traduzidas de Zod em `TextAnalysisEditor.tsx:700-730` e `friendlyStructureMessage`) permanecem | `ValidationSummary` + inline; nunca expor chave crua de schema |

> **Nota sobre o `aria-label` das ações externas:** o `IconActionButton` mantém `aria-label` idêntico ao tooltip (regra R9/§5). Para links que abrem em nova aba, o aviso faz parte dos **dois**: tooltip e `aria-label` são `Abrir no portal (nova aba)` — mesmo texto, sem alerta escondido só para leitor de tela.

## 5. Acessibilidade WCAG 2.2 AA (foco, teclado/`Esc`, aria-*, contraste, reduced-motion)

- **Estrutura e landmarks:**
  - Um `<h1>` por tela (Home: a saudação; Rascunhos: `Meus Rascunhos`; Acervo: `Acervo Publicado`; Arquivos: `Arquivos e Mídia`; Revisão: `Revisão — {título}` no workspace (`apps/web/src/components/review/ReviewWorkspace.tsx:389-396`) e `Fila de Revisão` na fila; Webmaster: `Área do Webmaster`; Equipe: `Equipe e Permissões`; Login: `Central Editorial · Estude Marxismo`). Nas telas existentes que hoje usam `<h2>` no título (`App.tsx:1309`, `UsersView.tsx:154`, `SiteCatalogView.tsx:299`, `FilesView.tsx:178`, `App.tsx:1293`), promover a `<h1>` ao tocar a tela; mesmas classes.
  - `Skip link` como **primeiro** focável: `Pular para o conteúdo principal` → `<main id="cms-main" tabIndex={-1}>`; visível só em `:focus`.
  - `<aside id="cms-sidebar" aria-label="Navegação principal">` → `<nav>` com `aria-label="Seções do CMS"`; itens ativos com `aria-current="page"`. No mobile, o container do drawer vira `role="dialog" aria-modal="true" aria-label="Menu de navegação" tabIndex={-1}` e o `<aside>` interno mantém a navegação.
  - O `<header>` do shell abriga a `AppTopbar` (landmark *banner*); a `AppSidebar` é `<aside>`; o `<main>` é o landmark do conteúdo; a busca é `<form role="search" aria-label="Busca rápida">`.
- **Ordem de foco (DOM = visual, sem `tabindex` positivo):**
  1. **Toda tela:** skip link → sidebar (marca/botão recolher → itens por grupo → switch de manutenção → usuário/Sair) → topbar (busca → `+ Novo Conteúdo`; em `<768`: `☰` → `+ Novo`) → `<main>` (h1 → conteúdo → ações) → fim.
  2. **Drawer aberto:** foco preso no drawer; primeiro focável = botão `Fechar menu` do drawer (saída imediata), depois os itens na ordem dos grupos, o switch de manutenção e o rodapé do usuário; `useFocusTrap` garante o ciclo; ao fechar, o foco volta ao `☰`.
  3. **Home:** h1 → seletor de visão (quando webmaster) → KPIs (não focáveis, exceto se houver link) → Precisa de você (botão por linha) → Acesso rápido (tiles) → `Ver todos →` → linhas de rascunhos → Atividade recente. Os cards de KPI não são focáveis (não são controles) e não recebem `tabIndex`.
  4. **Rascunhos/Acervo/Arquivos/Revisão:** h1 → `FilterBar` (busca → selects/checkboxes → `Limpar filtros`) → lista (título/botão do item → grupo de ações) → `Carregar mais rascunhos`. A ordem de tabulação atual (`App.tsx:1370-1460`) é preservada.
  5. **Editor:** ao abrir, foco no heading/breadcrumb do editor (`tabIndex={-1}`) — nunca no campo de texto; depois: pill de validação → toggle `Preview` → `Histórico` → `Salvar rascunho` → `Enviar para revisão` → abas (`Editor & Preview`, `Ficha & Metadados`, `Conexões do Grafo`, `Código MDX`) → toolbar do `RichMdxEditor` → conteúdo → rodapé (contador é estático, não focável).
  6. **Equipe:** título → formulário (`E-mail` → `Nome` → `Papel` → `Adicionar usuário`) → tabela (ações por linha). Login: h1 → `Entrar via Cloudflare Access`; em modo dev, os botões de usuário vêm antes do formulário de e-mail.
- **Teclado e hierarquia do `Esc`:** a hierarquia de `docs/padroes-componentes-e-decisoes.md:47` (§2, item 4) e do DS §6.1 é preservada com um nível novo:
  1. Lista aberta de `AutocompleteInput`/`TagAutocompleteField`
  2. Helper do `RichMdxEditor`
  3. Popover do `MdxPreview`
  4. `InlineConfirm` (inclui o de manutenção na sidebar e os de lixeira) / `RejectReasonPanel`
  5. `DraftHistoryTimeline`
  5b. **Drawer móvel da sidebar** (quando aberto) — fecha só o drawer e devolve o foco ao `☰` (B6); se houver um `InlineConfirm` aberto dentro do drawer, o nível 4 age primeiro
  6. Editor aberto, sem overlay: fecha o editor (pedindo confirmação de descarte se há alterações não salvas)
  - `Esc` no tooltip do `IconActionButton` apenas o dispensa e mantém o foco no botão (WCAG 1.4.13).
  - `Enter`/`Espaço` ativam os controles nativos e os tiles (são `<button>`/`<a>`); `Alt+↓` não é usado. Sem `tabindex` positivo.
- **Atalhos (D1, decidida):** `Ctrl+B` colapsa/expande só quando o foco **não** está em `input`/`textarea`/`[contenteditable="true"]` (B1); `Ctrl+\` é global. Não capturar quando `isComposing` ou com `Ctrl+Alt/Meta` (não sequestrar atalhos do SO). O atalho não substitui o botão (`Recolher menu lateral`).
- **ARIA e live regions:**
  - `aria-expanded={!collapsed}` e `aria-controls="cms-sidebar"` no botão recolher; `aria-expanded` no `☰` do mobile.
  - Switch de manutenção: `role="switch"`, `aria-checked={enabled}`, `aria-label="Modo manutenção"`, `aria-describedby` apontando para o estado textual (`Site no ar`/`Em manutenção`/`Indisponível`); `aria-busy` no carregamento.
  - `IconActionButton`: `aria-label` = texto do tooltip; tooltip visual `aria-hidden="true"` (o nome acessível já é o `aria-label`); aparece em `:hover` e `:focus-visible`, permanece enquanto focado, dispensável com `Esc` (WCAG 1.4.13); o grupo de ações tem `aria-label="Ações para {título}"` (`App.tsx:1695`, `SiteCatalogView.tsx:538`) para desambiguar por linha.
  - Live regions únicas: erro persistente = `role="alert"` no banner (nunca banner + toast juntos — DS §7.2); sucesso transitório = `role="status" aria-live="polite"` (banner/toast); contagem de filtros e “Carregar mais” já anunciam em `polite`.
  - Anúncio do deep-link `?wm=maintenance` (D2): uma região `role="status" aria-live="polite"` com `Modo manutenção: controle movido para a barra lateral.` (uma vez), + foco no switch.
  - Drawer: `aria-modal="true"` e foco preso; enquanto aberto, aplicar `inert` no `<main>` e na topbar (`useFocusTrap` já prende `Tab`; o `inert` evita leitura do leitor de tela por trás) e remover ao fechar.
- **Contraste (pares calculados dos tokens D8 §2.2; WCAG 2.2 AA = 4,5:1 texto · 3:1 UI):**

| Par | `#F2F2F0` (bg) | `#FAFAFA` (card/pure) | `#E9E9E5` (subtle) | Situação |
| :--- | ---: | ---: | ---: | :--- |
| `--ink` `#191918` | 15,70:1 | 16,86:1 | 14,45:1 | AAA |
| `--ink-secondary` `#585751` | 6,47:1 | 6,94:1 | 5,95:1 | AA |
| `--ink-muted` `#67665F` | 5,14:1 | 5,52:1 | 4,74:1 | AA (piso de texto) |
| `--accent` `#9E1526` | 7,24:1 | 7,77:1 | 6,66:1 | AA/AAA |
| `--on-accent` `#FAF6EF` sobre `--accent` | — | — | — | 7,53:1 sobre `#9E1526` (AAA) |
| `--accent-hover` `#7A0F1C` sobre `--on-accent` | — | — | — | 10,19:1 (AAA) |
| `--border-control` `#898884` | 3,17:1 | 3,40:1 | **2,91:1** | AA 1.4.11 em bg/card; **sobre `--surface-subtle` usar `--border-control-hover` `#585751` (5,95:1)** |
| `--state-success` `#166534` | 6,36:1 | 6,83:1 | 5,86:1 | AA (derivado; `#15803D` do site: 4,47/4,81/4,12 — reprova em bg e subtle) |
| `--state-warning` `#92400E` | 6,33:1 | 6,79:1 | 5,82:1 | AA (derivado; `#A16207` do site: 4,39/4,72/4,04 — reprova em bg e subtle) |
| `--state-error` `#B91C1C` | 5,77:1 | 6,20:1 | 5,32:1 | AA |
| `--state-info` `#1D4ED8` | 5,98:1 | 6,42:1 | 5,51:1 | AA |

- **Achados para o D8 (`@documentador`/`@dev`):** (a) os tokens `--color-success` `#15803D` e `--color-warning` `#A16207` do site **não** atingem 4,5:1 sobre `#F2F2F0` nem sobre `#E9E9E5`; o CMS usa os derivados `#166534` e `#92400E` (medidos acima) e registra a divergência no DS §8.3; (b) `--border-control` `#898884` fica em 2,91:1 sobre `--surface-subtle` — nenhum input/controle novo deve nascer sobre `subtle` sem `--border-control-hover`; (c) o foco usa `outline: 2px solid var(--accent)` + halo `rgb(158 21 38 / 0.14)` (contraste ≥ 3:1 sobre bg/card).
- **Não depender só de cor:** chips/estados têm texto (`● Site no ar`, `Indisponível`, `Em manutenção`); o item ativo da sidebar tem `aria-current` + barra/fundo `--accent-soft` + peso; o CTA primário tem texto.
- **Movimento (`prefers-reduced-motion`):**
  - **Sem animar `width`** (DS §4: só cor, fundo, borda, sombra, `transform`, opacidade): o colapso 256↔64 é **instantâneo**; transições de cor/opacidade dos rótulos ≤ 140ms dentro de `motion-reduce:transition-none`.
  - O drawer móvel pode entrar/sair com `transform: translateX` ≤ 180ms **apenas** dentro de `@media (prefers-reduced-motion: no-preference)`; com `reduce`, abre/fecha instantâneo. Backdrop só opacidade.
  - Skeletons/spinners existentes mantêm `motion-reduce:animate-none` (`App.tsx:1823`; `DeferredBoundary.tsx:39` já tem).
- **Critérios WCAG 2.2 AA afetados:** `1.3.1` (estrutura/landmarks) · `1.4.1` (uso de cor) · `1.4.3` (contraste de texto) · `1.4.10` (reflow) · `1.4.11` (contraste não textual) · `1.4.13` (tooltip em hover/foco) · `2.1.1` (teclado) · `2.1.2` (sem armadilha de teclado no drawer) · `2.4.3` (ordem de foco) · `2.4.7` (foco visível) · `2.4.11` (foco não obscurecido — `scroll-mt-20` sob a topbar `56px`) · `2.5.3` (label in name) · `2.5.8` (alvo de toque ≥ 24px; alvo do CMS ≥ 44px em toque) · `3.3.1`/`3.3.2` (erros e rótulos) · `4.1.2` (nome/papel/valor) · `4.1.3` (mensagens de status).
- **Gate automatizado (spec §8):** `apps/web/tests/a11y.test.tsx` e `a11y-keyboard.test.tsx` devem rodar `axe-core` sem violações nas telas/estados novos (Home, sidebar expandida/colapsada, drawer fechado/aberto, Rascunhos, Acervo, Arquivos, Equipe, Login, editor com toggle) e no B6 (drawer + `Esc`). O helper `apps/web/tests/helpers/a11y.ts:16-21` **já inclui `wcag22aa`** (o DS §7.5/P-5 está desatualizado nesse ponto — atualizar no GATE 2); `color-contrast` segue desligado no jsdom (`:34-36`) e é coberto pela tabela de §5 + `e2e/editorial-flow.spec.ts` (hoje com axe em login `:327`, listagem `:343`, Webmaster `:362` e `ValidationSummary` `:415` — ampliar para a Home nova, sidebar/drawer, editor com toggle, Acervo, Arquivos e Equipe, gap P-5).

## 6. Responsividade (mobile/desktop, toque ≥ 44px, reflow 320px / 200%)

| Breakpoint | Comportamento | Alvo de toque |
| :--- | :--- | :--- |
| **≥ 1280px** (desktop completo) | Sidebar `256px` expandida (ou `64px` se a preferência salva for recolhida); Home no grid de 12 colunas: KPIs `4 × 3 cols` e blocos `8 + 4`; margem `32px`, gutter `16px`; Editor em split 50/50 com **Preview ligado** por padrão (U2); topbar completa (trilha, busca, `+ Novo Conteúdo`). | `32×32px` (ícones) em `pointer: fine`; `44×44px` em `pointer: coarse` |
| **1024–1279px** (desktop compacto) | Sidebar `256px` (colapsável; mantém a preferência salva); Home mantém KPIs `4 × 3` e **empilha** os blocos em 1 coluna (o `8 + 4` fica para ≥ 1280); Editor em split 50/50 (U2: ligado ≥ 1024); busca na topbar visível. | idem |
| **768–1023px** (tablet) | Sidebar **inicia em trilho `64px`** (estado visual do breakpoint; não sobrescreve `localStorage` enquanto o usuário não alternar manualmente); KPIs em `2 × 2`; blocos e tabelas empilhados em 1 coluna; Editor abre em **Foco** (Preview desligado — U2); topbar com trilha + busca compacta + `+ Novo Conteúdo`. | ≥ `44×44px` em `pointer: coarse` |
| **320–767px** (mobile) | Sidebar vira **Drawer `288px`** acionado por `☰` (backdrop, `useFocusTrap`, `Esc`); topbar: `☰` + trilha curta + `+ Novo` (sem campo de busca — cada listagem usa seu `FilterBar`); Home: KPIs em `2 × 2` (≥ 400px) e `1 col` em `320–399px`, demais blocos em 1 coluna; a tabela de “Rascunhos recentes” vira lista de cartões (tipo, status e data em linhas) — sem rolagem horizontal; `Arquivos`: `Blocos` em 1 coluna (a escolha `Lista` continua do usuário); `Equipe`: tabela dentro de região com `overflow-x-auto` rotulada (`role="region" aria-label="Tabela de colaboradores" tabIndex={0}`); abas de Revisão/Webmaster quebram ou rolam dentro do próprio `tablist`, nunca na página. | ≥ `44×44px` em todos os itens do drawer, `IconActionButton`, switch de manutenção e tiles (regra `@media (pointer: coarse)` — `index.css:198-206`) |
| **Zoom 200% / reflow 320px** | Sem rolagem horizontal no documento; conteúdo reflui em 1 coluna; única exceção é a tabela de dados de Equipe dentro da região rotulada (SC 1.4.10). Sidebar/drawer e topbar nunca empurram a página para os lados. | ≥ `44px` em `coarse` |

- **Decisão U2 (GATE 1, PO 26/12/2026):** `≥ 1024px` Preview **ligado** (split 50/50); `< 1024px` Foco (**desligado**). O toggle continua disponível em todos os tamanhos. Hoje o código inicia sempre ligado (`showPreviewSplit = true`, `TextAnalysisEditor.tsx:345`) — o `@dev` aplica o breakpoint no PR do `#198`.
- **Editores estruturados** (`StructureDraftEditor`) seguem o mesmo breakpoint atual; nada muda além de microcopy.
- **Nenhum conteúdo só em hover:** tooltips têm equivalente em foco e `aria-label`; ações de linha são sempre visíveis (não há menu “…” escondido).

## 7. Riscos e decisões abertas (PO)

| # | Risco / decisão | Impacto | Proposta / dono |
| :-: | :--- | :--- | :--- |
| **U1** *(= spec P1)* | **Ordem de implementação × D8:** este doc e o protótipo usam os tokens v2.3.0 (`#F2F2F0`/`#9E1526`), mas `index.css:16-31` ainda está na v2.2.1. Implementar o redesign antes do D8 exigiria estilizar sobre os hex antigos e recalcular todos os pares de §5. | médio | **Decidida no GATE 1 (PO, 26/12/2026):** D8 (v2.3.0) aplicada **antes** — card próprio `#200` (spec §9 P1) |
| **U2** | **Preview inicial no editor:** proposta de iniciar com Preview **ligado** em `≥ 1280px` (split 50/50) e **1024–1279px**, e **desligado** (Modo Foco) em `< 1024px`; hoje o código inicia sempre ligado (`TextAnalysisEditor.tsx:345`). O toggle continua disponível em qualquer breakpoint. | baixo | **Decidida no GATE 1 (PO, 26/12/2026):** Preview **ligado** em `≥ 1024px` e **desligado** em `< 1024px` (§6) |
| **U3** | **Contador de palavras no editor:** exibir `{W} palavras · {C} caracteres · ~{M} min de leitura` (proposta, absorvida pelo spec R8) ou apenas `{W} palavras · {C} caracteres`? | baixo | **Decidida no GATE 1 (PO, 26/12/2026):** contador `palavras · caracteres · ~X min de leitura` (`~200 palavras/min`, discreto em mono) |
| **U4** | **Fonte `Archivo` self-hosted:** copiar `archivo-latin-normal-400-900.woff2` do site (`estudemarxismo-site/public/fonts/`) para `apps/web/public/fonts/` e declará-la em `apps/web/src/fonts.css` (mesmo OFL, subset `latin`, `font-display: swap`, zero chamada externa — spec R12), substituindo `Fraunces` em `--font-display`. | baixo | **Decidida no GATE 1 (PO, 26/12/2026):** `Archivo` self-hosted — o mesmo WOFF2 OFL do site; o peso/`font-stretch` e a remoção de `Fraunces` entram no mesmo PR do `@dev` |
| **U5** *(= spec P2)* | **Busca da topbar na Onda 1:** campo com `Enter` filtra `Rascunhos`/`Acervo` (seção atual) ou redireciona para `Rascunhos` com o termo; `Ctrl+K`/Command Palette fica para a Onda 2. Sem busca na topbar em `< 768px`. | médio | **Decidida no GATE 1 (PO, 26/12/2026):** busca da topbar na Onda 1 filtra Rascunhos/Acervo (§1); `Ctrl+K` fica para a Onda 2 (spec §9 P2) |
| **U6** *(= spec D1)* | **Atalho de colapsar a sidebar:** `Ctrl+B` fora de `input`/`textarea`/`contenteditable` (não briga com o negrito do TipTap — B1) + `Ctrl+\` global; alternativa é outro atalho. | baixo | **Decidida no GATE 1 (PO, 26/12/2026):** `Ctrl+B` colapsa a sidebar só fora de campo editável; `Ctrl+\` global (spec §9 D1) |
| **U7** *(= spec D2)* | **Deep-link `?wm=maintenance`:** abre `Webmaster` na aba `header` (4 abas estruturais) e foca o toggle de manutenção na sidebar com anúncio discreto; slug desconhecido cai em `header`; não-webmaster ignora `?wm=`. | baixo | **Decidida no GATE 1 (PO, 26/12/2026):** `?wm=maintenance` abre Webmaster na aba `header` + foco no toggle de manutenção da sidebar; o `tablist` de 4 abas já é exigido pela spec §8 (spec §9 D2) |
| **U8** | **Semântica do seletor `Revisor` · `Webmaster` (P3):** proposta de “lente” de apresentação no cliente — prioriza/destaca `Aguardando revisão` + itens `review`/`fix_rejected` em `Revisor`, e `PRs abertos no site`/`Publicados` + `merge_pr` em `Webmaster`; **nada é ocultado**, nenhum request novo, servidor intocado. | baixo | **Decidida no GATE 1 (PO, 26/12/2026):** seletor `Revisor ↔ Webmaster` = lente de apresentação no cliente — nada é ocultado (spec §9 P3 ratificada) |
| **R1** | **Rodapé de versão × sticky footer:** o protótipo move a versão/status para o rodapé da sidebar; hoje `AppVersionFooter` é o **último filho** do shell no fluxo (`App.tsx:1966`), contrato de `padroes-componentes-e-decisoes.md` §5 e do teste `shell-sticky-footer.test.tsx`. | médio | **Decidida no GATE 1 (PO, 26/12/2026):** rodapé de versão vai para o rodapé da sidebar; o `@dev` migra `formatVersionLabel`/status e atualiza §5 + `shell-sticky-footer.test.tsx` no PR do `#198`; o `@documentador` registra no DS no GATE 2 |
| **R2** | **Orçamento de bundle (`≤ 460 kB` brutos / `≤ 140 kB` gzip — `scripts/check-bundle-budget.mjs:50-53`):** o shell novo entra no chunk inicial; `DashboardHome` é pesado. | médio | `DashboardHome` via `React.lazy` + `DeferredBoundary` (R5/spec §1); **não** importar ícones Lucide novos no chunk inicial (reutilizar os de `App.tsx`); `npm run check:bundle` obrigatório no PR do `@dev` |
| **R3** | **Cobertura `axe` WCAG 2.2 AA:** o helper já tem `wcag22aa` (`apps/web/tests/helpers/a11y.ts:16-21`), mas `color-contrast` está desligado em jsdom (`:34-36`) e o axe em navegador real cobre login, listagem, Webmaster e `ValidationSummary` (`e2e/editorial-flow.spec.ts:327`, `:343`, `:362`, `:415`) — faltam Home, sidebar/drawer, editor com toggle, Acervo, Arquivos e Equipe. | médio | `@dev` adiciona `auditA11y` nos testes das telas novas (spec §8) e amplia o e2e; `@sec` confere no GATE 2; contraste coberto por §5. O texto do DS §7.5/P-5 sobre “WCAG 2.1” e “só 2 telas no e2e” deve ser corrigido no GATE 2 (`@documentador`) |
| **R4** | **`recentActivity` só lê `revision_events` (P4/R6):** o protótipo mostra “Backup SQLite → R2 concluído”, que não existe no endpoint (viria de `audit_logs`, fora por PII). O rótulo `Movido para a lixeira (Soft Delete)` do mapa (`apps/api/src/services/content-repository.ts:1099`) ainda tem jargão. | baixo | **Decidida no GATE 1 (PO, 26/12/2026):** rótulo `Movido para a lixeira` (sem `(Soft Delete)`); a Home não exibe backup; teste do mapa no PR do `@dev` |
| **R5** | **Retrocompatibilidade de testes do shell (armadilha de merge):** `apps/web/tests/app.test.tsx`, `shell-sticky-footer.test.tsx`, `webmaster-tabs.test.tsx`, `webmaster-tab-parse.test.ts` e `e2e/editorial-flow.spec.ts` assumem o header horizontal, a entrada em `Rascunhos` e `?wm=maintenance` → aba `maintenance`. | médio | Atualizar os testes no mesmo PR do `@dev` (a spec §8 já lista os arquivos); não “consertar” a UI para caber em teste legado. `@dev` |

> **GATE 1 aprovado (PO, 26/12/2026):** este documento e a spec `docs/specs/redesign-shell-dashboard.md` passam a `aprovado`; **U1–U8, R1 e R4 decididas** (o registro normativo está na spec §9 e no Histórico §10). Próximo passo: o `@dev` codifica a UI (regra v2, `docs/ux/README.md`).
