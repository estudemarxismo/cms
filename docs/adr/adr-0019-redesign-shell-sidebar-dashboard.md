# ADR-0019 — Redesign do shell do CMS: barra lateral colapsável, Home dashboard (híbrido A+C), fonte `Archivo` e toggle de manutenção na sidebar

- **Status:** Aceito
- **Data:** 24/12/2026
- **Aprovação:** GATE 1 aprovado pelo PO em 26/12/2026 (PR #199, commit 66f05c6); implementada na issue #198 (PR #206).
- **Card Kanban:** `t_480d7286` (GATE 1 — spec + ADR, tenant `estudemarxismo`); card filho do doc de UX na sequência
- **Issues relacionadas:** CMS `#198`
- **Autores:** `@arq` + `@ui-ux` (com validação de protótipo no FigCraft pelo PO)
- **Relacionados:** [`docs/specs/redesign-shell-dashboard.md`](../specs/redesign-shell-dashboard.md) (spec da feature — contrato, regras R1–R13, STRIDE em `§5`, decisões abertas em `§9`)

---

## 1. Contexto

O painel editorial e administrativo do CMS (`apps/web`) foi originalmente estruturado com navegação horizontal superior (Conceito 3 — *Estúdio Modular Git-Backed*, registrado historicamente em `docs/identidade-visual-estudio-modular.md`) e abrindo diretamente na lista de rascunhos (`apps/web/src/App.tsx:178`, `activeSection` inicial `'drafts'`).

Com a consolidação dos módulos de revisão editorial (`#15`), área do Webmaster em abas (`#153`), gestão de mídia, acervo sincronizado e equipe, surgiram quatro dores reais de uso:

1. **Ausência de visão consolidada (Home):** escritores, revisores e webmasters caem direto em uma lista crua de rascunhos, sem panorama da fila editorial, PRs abertos ou atalhos diretos para criar conteúdo.
2. **Navegação pouco idiomática para painel admin de CMS:** a barra superior horizontal (`apps/web/src/App.tsx:976-1156`) não agrupa seções por domínio (`Conteúdo`, `Publicação`, `Site`, `Administração`), não expõe contadores ao lado dos módulos e limita o crescimento de áreas administrativas.
3. **Acesso indireto ao Modo Manutenção:** o toggle de manutenção hoje exige abrir a área do Webmaster e é a primeira aba de `TAB_ORDER` (`apps/web/src/components/WebmasterTabs.tsx:59`), quando em incidentes operacionais o Webmaster precisa visualizá-lo e acioná-lo com acesso imediato a partir de qualquer tela.
4. **Desalinhamento tipográfico e técnico com o portal público:** em 17/12/2026 o site adotou a paleta v2.3.0 (já espelhada no Design System via decisão **D8**, `docs/design-system/README.md:427`) e a fonte de destaque **`Archivo` 800/900** (declarada no `fonts.css` do repositório `estudemarxismo/site`, linhas 6–13, com o arquivo `public/fonts/archivo-latin-normal-400-900.woff2`), enquanto o CMS ainda usa `Fraunces` nos títulos (`apps/web/src/index.css:5`) e expõe termos técnicos (*Lazy Draft*, *Zod*, *Sharp*, *RBAC*, *JWKS*, caminhos `src/content/...`) na interface editorial.

O PO avaliou três propostas comparativas (A — Painel Editorial Clássico; B — Centro de Operações; C — Mesa Editorial por Papel) e aprovou o protótipo **híbrido A + C (sem Favoritos)** nas 11 telas desenhadas no FigCraft (`estudemarxismo-cms-redesign-hibrido-ac.figcraft`, após 12 rodadas de comentários resolvidos).

## 2. Decisão

Adotar o **Redesign Híbrido A + C (Onda 1)** como arquitetura oficial de navegação, layout e identidade do CMS (`apps/web`):

1. **Shell com barra lateral esquerda colapsável (substituindo a barra horizontal superior):**
   - Sidebar clara (`--surface-card`, `#fafafa`, zero branco puro — aderente ao D8), com `256px` expandida e `64px` em trilho de ícones colapsado (`Ctrl+B`, estado persistido em `localStorage`).
   - Agrupamento semântico por domínio: `CONTEÚDO` (`Início`, `Rascunhos`, `Acervo`, `Arquivos`), `PUBLICAÇÃO` (`Revisão`), `SITE` (`Webmaster`) e `ADMINISTRAÇÃO` (`Equipe`), filtrado pelo RBAC existente (`ROLE_PERMISSIONS` do `@estudemarxismo/shared`). Sem seção de *Favoritos*.
   - **Auto-colapso no editor:** ao abrir qualquer editor de conteúdo (`DraftEditor`), a sidebar recolhe automaticamente para `64px` (preservando a largura útil do split 50/50 *Editor | Preview*) e restaura o estado anterior ao sair do editor.
   - **Mobile (`< 768px`):** gaveta lateral (*drawer*) com `useFocusTrap` (`apps/web/src/lib/focus-trap.ts:36`) e fechamento por `Esc` na hierarquia de `docs/padroes-componentes-e-decisoes.md:47`.
   - **Tela de Login (`#35`):** permanece totalmente isolada **sem sidebar**, garantindo que nenhum chrome ou dado interno seja renderizado antes da autenticação.
2. **Nova Home (`Início`) como tela inicial padrão pós-login:**
   - Grid padrão oficial do Design System: **12 colunas** (margem `32px`, gutter `16px`, base `8px`), com KPIs em `4 × 3 cols` e blocos principais alinhados em `8 cols + 4 cols`.
   - Composta por: saudação + seletor de visão **client-side** para quem acumula permissões (`Revisor | Webmaster`, apenas para `webmaster`), 4 KPIs consolidados, fila acionável **Precisa de você**, **Acesso rápido** (4 atalhos), **Meus rascunhos recentes** e **Atividade recente** sanitizada.
   - Abastecida por um novo endpoint interno **`GET /api/dashboard/summary`** exclusivo do `estudemarxismo/cms` (não entra em `@estudemarxismo/shared`, evitando acoplamento cross-repo com o `site`), **sem parâmetros**: papel e id vêm só da sessão (`authMiddleware`) e a resposta é sempre recortada pelo papel — o seletor de visão da UI não altera o contrato do servidor.
   - `recentActivity` lê **somente** `revision_events` (nome de exibição `users.name`, nunca e-mail); `audit_logs` fica fora do endpoint, preservando o menor privilégio hoje restrito a `webmaster` (`apps/api/src/routes/audit.ts:51`).
3. **Toggle rápido de Modo Manutenção promovido para a barra lateral:**
   - Exibido logo abaixo dos grupos de menu e acima do rodapé do usuário **somente para `webmaster`**, consumindo os endpoints existentes (`GET /api/webmaster/maintenance` e `POST /api/webmaster/maintenance/toggle`) e **mantendo confirmação inline obrigatória** antes de alterar o estado na Cloudflare.
   - Na tela `Webmaster`, **`Cabeçalho e menus`** passa a ser a primeira aba ativa (das 4 abas estruturais: `Cabeçalho e menus`, `Rodapé`, `Categorias`, `FAQ`), mantendo compatibilidade de deep-link `?wm=maintenance` (comportamento exato proposto na spec §9, decisão aberta D2).
4. **Paridade tipográfica (`Archivo`) e linguagem editorial livre de jargão:**
   - Adotar **`Archivo` (pesos 800/900, self-hosted OFL)** como fonte `--font-display` nos títulos de tela do CMS, em paridade com o portal público v2.3.0 (mantendo `Source Serif 4` para texto editorial e `IBM Plex Sans`/`Mono` para UI e dados verificáveis). O arquivo WOFF2 é copiado do `estudemarxismo/site` (mesmo subset `latin` OFL) para `apps/web/public/fonts/`, sem chamadas externas.
   - Padronizar a microcopy do CMS sem termos técnicos internos (ex.: exibir `slug` legível em vez de caminho `src/content/...`, traduzir validações e estados para linguagem editorial), adotar botões-ícone minimalistas com tooltip nas listagens (`Rascunhos` e `Acervo`), chips de status acima do título em `Rascunhos`, toggle explícito de `Preview` + rodapé contador de palavras/caracteres no `Editor MDX`, e alternância `Blocos | Lista` em `Arquivos`.

> **Relação com decisões anteriores:** este ADR evolui a escolha histórica de layout de `docs/identidade-visual-estudio-modular.md` (barra horizontal superior), estende a decisão **D8** (`docs/design-system/README.md:427`) com a fonte de destaque `Archivo` e ajusta a organização de abas de `docs/specs/webmaster-reorganizacao.md` (`#153`) ao mover o toggle de manutenção para a barra lateral. Nenhum ADR anterior (`adr-0001` a `adr-0018`) tem sua decisão revogada.

## 3. Alternativas consideradas

| Alternativa | Por que foi descartada |
| :--- | :--- |
| **Manter navegação horizontal superior (Conceito 3) e adicionar apenas uma aba "Início"** | Não atende à ergonomia esperada de um painel admin de CMS, não acomoda o acesso rápido global ao Modo Manutenção e deixa o topo congestionado em telas médias. |
| **Opção B pura — Centro de Operações (sidebar escura + sparklines + integrações externas na Home)** | Contraria a decisão D8 (sem modo escuro de interface no CMS), eleva custo e risco ao exigir série histórica e chamadas externas (GitHub/Cloudflare/R2) no carregamento inicial da Home, além de intimidar escritores não técnicos. |
| **Opção C completa na Onda 1 (incluindo *Favoritos* persistidos por usuário)** | Exigiria nova tabela/migração no SQLite e CRUD dedicado sem demanda imediata; o PO decidiu explicitamente excluir *Favoritos* do escopo. |
| **Publicar o schema de `GET /api/dashboard/summary` em `@estudemarxismo/shared`** | Criaria acoplamento cross-repo desnecessário: o portal `estudemarxismo/site` nunca consome métricas internas do painel admin do CMS. |
| **Consumir `GET /api/audit-logs` diretamente na Home para "Atividade recente"** | Inseguro e bloqueado por RBAC (`apps/api/src/routes/audit.ts:51` restringe a `webmaster` por carregar `actor_email_snapshot` e metadados de PII); a agregação sanitizada em `/api/dashboard/summary` sobre `revision_events` preserva o menor privilégio. |
| **Aceitar `?view=reviewer\|webmaster` no endpoint para alternar a fila** | Cada usuário tem um único papel (`USER_ROLES`; `users.role_code`) e o `webmaster` já acumula `canReview` + `canManageWebmaster` (`ROLE_PERMISSIONS`); o parâmetro seria um no-op de dados que só amplia a superfície de validação. O seletor fica no cliente (spec §9 P3). |

## 4. Consequências

- **Positivas:**
  - Experiência de painel administrativo madura, com navegação agrupada, contadores em tempo real e acesso imediato às pendências de cada papel.
  - Preservação integral da largura do Editor MDX graças ao auto-colapso da sidebar para `64px` e ao novo toggle de `Preview`.
  - Acesso imediato do Webmaster ao Modo Manutenção a partir de qualquer tela, sem perder a trava de confirmação inline.
  - Paridade visual completa (cores v2.3.0 + fonte `Archivo`) entre CMS e portal público, com linguagem acolhedora para escritores não técnicos.
- **Negativas / custos:**
  - Necessidade de atualizar os testes E2E (`e2e/editorial-flow.spec.ts`) e unitários de shell (`apps/web/tests/app.test.tsx`, `apps/web/tests/webmaster-tabs.test.tsx`, `apps/web/tests/webmaster-tab-parse.test.ts`) que hoje assumem `<header><nav>` superior, entrada direta em `Rascunhos` e fallback `?wm=` → `maintenance`.
  - Adição do arquivo self-hosted da fonte `Archivo` (`woff2`, subset `latin`) em `apps/web/public/fonts/` — requer atenção ao orçamento de bundle (gate `check:bundle`: `460 kB` brutos / `140 kB` gzip, `scripts/check-bundle-budget.mjs:50-53`; ADR-0006 registra `450/140`; fontes estáticas fora do JS não inflacionam o chunk inicial).
  - Novo endpoint `GET /api/dashboard/summary` no backend, exigindo testes de agregação, performance e isolamento RBAC/LGPD.
- **Neutras / a observar:**
  - A aplicação da paleta **D8 (v2.3.0)** em `apps/web/src/index.css` deve preceder ou acompanhar a implementação para evitar retrabalho visual (decisão aberta do PO, spec §9 P1).
  - Recursos de Onda 2 (card *Saúde da plataforma* só para Webmaster e paleta de comandos `Ctrl+K` funcional) ficam registrados para iteração futura, mantendo o campo de busca da topbar como atalho de busca do acervo/rascunhos ou ponto de extensão limpo (spec §9 P2).

## 5. Riscos e mitigações

| # | Risco | Prob. | Impacto | Mitigação |
| :--- | :--- | :--- | :--- | :--- |
| R1 | Acionamento acidental do Modo Manutenção por estar sempre visível na barra lateral | média | alto | Renderização estrita por `permissions.canManageWebmaster`; clique no switch **nunca** dispara `POST` direto — sempre abre `InlineConfirm` com `confirm: true` exigido também no backend (`apps/api/src/routes/webmaster.ts:46` e `requireRole('webmaster')` em `apps/api/src/routes/webmaster.ts:141`). |
| R2 | Vazamento de PII (`actorEmail` ou ações de outros usuários) no feed "Atividade recente" da Home | média | alto | `GET /api/dashboard/summary` projeta apenas nome público (`users.name`, fallback fixo "Equipe editorial") a partir de `revision_events`; sem `actorEmail`, sem `audit_logs` como fonte, e escopo do `escritor` restrito aos próprios rascunhos. |
| R3 | Perda de espaço horizontal no Editor MDX em notebooks (`1366px`) | média | médio | Auto-colapso automático da sidebar para `64px` ao abrir rascunho + toggle explícito `Preview` (On/Off) na barra do editor. |
| R4 | Regressão de acessibilidade em botões-ícone minimalistas e no trilho colapsado (WCAG 2.5.3 / 1.4.11) | média | alto | Todo botão-ícone obrigatório com `aria-label` idêntico ao tooltip, contraste ≥ 3:1, foco visível `2px solid var(--accent)`, alvo de toque ≥ 44px em `pointer: coarse` e cobertura `axe-core` nos testes. |
| R5 | Estouro do orçamento de bundle inicial (`460/140 kB` no gate `scripts/check-bundle-budget.mjs:50-53`) | baixa | médio | `DashboardHome` e módulos pesados carregados via `React.lazy` + `DeferredBoundary`; zero biblioteca de gráficos; `npm run check:bundle` como gate obrigatório. |
| R6 | Regressão de RBAC/escopo no endpoint novo (ex.: `escritor` lendo fila global) | média | alto | Filtro por `user.role`/`user.id` somente no servidor, endpoint atrás de `authMiddleware` e sem parâmetros de escopo; STRIDE e requisitos testáveis na spec §5 (S/T/I/E) e §3.1 (R5, R6, R13). |

## 6. Plano de execução

1. **GATE 1 (atual):** aprovação pelo PO deste ADR-0019, da spec (`docs/specs/redesign-shell-dashboard.md`) e do documento de UX (`docs/ux/redesign-shell-dashboard.md`, commit seguinte — card `@ui-ux`).
2. **Pré-requisito recomendado:** card D8 (paleta v2.3.0 em `apps/web/src/index.css`) aplicado antes ou no primeiro lote da Issue `#198` (decisão aberta do PO, spec §9 P1).
3. **Implementação (TDD, PR `feat/issue-198-redesign-shell-dashboard`):**
   - Backend: `GET /api/dashboard/summary` + testes unitários/integração (RBAC, LGPD, bordas e `EXPLAIN QUERY PLAN`).
   - Frontend: `AppSidebar` + `AppTopbar` + `SidebarMaintenanceToggle` + `DashboardHome` + refinamentos nas telas (`Rascunhos`, `TextAnalysisEditor`, `SiteCatalogView`, `FilesView`, `WebmasterTabs`, `UsersView`, login e microcopy).
   - Testes unitários, a11y (`axe-core`) e E2E (`Playwright`), além de `npm run check:bundle`.
4. **GATE 2:** review independente do `@sec`, atualização do Design System (`docs/design-system/README.md`) pelo `@documentador` e merge squash autorizado pelo PO.

## 7. Decisões do dono

- **Protótipo visual (FigCraft):** aprovado pelo PO em 24/12/2026 após 12 rodadas de comentários (híbrido A + C, sem Favoritos, sidebar clara, fonte `Archivo`, grid 12 colunas, toggle de manutenção na sidebar).
- **Ratificação formal (GATE 1):** pendente de aprovação explícita do PO sobre este ADR, a spec e o doc de UX antes de iniciar código.
- **Decisões abertas que o PO precisa fechar no GATE 1** (detalhe na spec §9):
  - **P1** — ordem de execução × paleta v2.3.0 (D8): aplicar o D8 antes ou no primeiro lote da `#198`?
  - **P2** — busca da topbar na Onda 1: filtro/redirecionamento para Rascunhos/Acervo (Onda 1) × Command Palette `Ctrl+K` na Onda 2.
  - **D1** — atalho de colapsar a sidebar: `Ctrl+B` fora de campos editáveis + `Ctrl+\` global × outro atalho.
  - **D2** — deep-link legado `?wm=maintenance`: abrir a aba `header` e focar o toggle de manutenção na sidebar (proposta) × manter aba dedicada.
