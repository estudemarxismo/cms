# Padrões de Componentes, UX/UI e Decisões Consolidadas

Documento vivo com as decisões globais de interface, comportamento de edição, autenticação e reaproveitamento de componentes consolidadas até as Issues `#31`, `#34`, `#35`, `#54` e o feedback visual de sync do Acervo Publicado (17/12/2026, ADR-0009).

> **Convenção de registro de decisões:** toda decisão **global** de arquitetura, modelagem de dados, UX/UI ou padrão de componentes deve ser registrada como um **ADR numerado** em `docs/adr/` (formato `adr-NNNN-<slug>.md`, imutável após aprovação; mudança de rumo = novo ADR marcando o anterior como *Superseded*). Ver [adr/README.md](./adr/README.md) e [adr/TEMPLATE.md](./adr/TEMPLATE.md). Padrão de documentação exigido pelo dono (16/12/2026).

## 1. Biblioteca de Componentes Compartilhados (`apps/web/src/components/forms/`)

Sempre reutilize os primitivos exportados em `apps/web/src/components/forms/index.ts` antes de criar novos controles de formulário ou modais/confirmações:

- **`FormField` / `RequiredFieldsLegend` / `buildDescribedBy`**: rótulo padronizado, indicador de obrigatório (`*`), mensagem de ajuda, contador de caracteres (`FieldCounterConfig`), slot de ação alinhado (`action`) e erro inline acessível (`aria-invalid` + `aria-describedby`).
- **`ValidationSummary` / `focusFieldById`**: resumo consolidado de erros de validação no topo do formulário com links que rolam e focam o campo com erro (`#ed-...`).
- **`SegmentedRadioGroup`**: seletor segmentado acessível (`radiogroup`) para escolhas curtas e mutuamente exclusivas (ex.: *Tipo de conteúdo*, *Formato da Análise*, *Nível de leitura*, *Idioma*).
- **`AutocompleteInput`**: campo de texto com sugestões filtradas sem distinção de acentos/maiúsculas (ex.: *Nome da Fonte* com deduplicação das fontes já existentes no acervo e nos rascunhos).
- **`TagAutocompleteField`**: entrada de chips/tags com autocomplete (ex.: *Autores*, *Tradutores*, *Transcritores*, *Tags*). **Regra:** `Backspace` no input vazio **não** deve remover o último chip; remoção é explícita pelo botão `×` no chip.
- **`InlineConfirm`**: confirmação inline padronizada para ações destrutivas ou descarte de alterações, com fechamento via `Escape`.
- **`RejectReasonPanel`**: painel inline padronizado para justificativa de rejeição editorial.
- **`FilterBar`**: barra de filtros e busca reutilizável nas listagens (*Meus Rascunhos*, *Acervo do Site*, *Arquivos*, *Usuários*).
- **`DeferredBoundary`** (`apps/web/src/components/DeferredBoundary.tsx`, não vive em `forms/`): boundary único de carregamento sob demanda (`React.lazy` + `Suspense`) com fallback acessível (`role="status"` + `aria-live="polite"`, spinner decorativo). **Regra:** todo módulo pesado que não é necessário na primeira pintura entra por `lazy` + `DeferredBoundary` — nunca por `import` estático (ver ADR-0006 e § Política de bundle em `docs/arquitetura-cms.md`).
- **`useFocusTrap`** (`apps/web/src/lib/focus-trap.ts`, não vive em `forms/`): prende o foco do teclado em diálogos/drawers enquanto abertos (`Tab`/`Shift+Tab` ciclam dentro do container) e **devolve o foco ao gatilho** ao fechar. **Regra:** todo diálogo modal (ex.: `DraftHistoryTimeline`) usa `useFocusTrap`; o container recebe `tabIndex={-1}`; o `Esc` continua no próprio componente. (Issue #54, ADR-0007.)
- **`SiteCatalogFeedback`** (`apps/web/src/components/SiteCatalogFeedback.tsx`, não vive em `forms/`): blocos de feedback de **operação assíncrona** — `SyncSuccessBanner` (verde, transitório, `role="status"` + `aria-live="polite"`), `SyncErrorBanner` (vermelho, **persistente**, `role="alert"` + "Tentar de novo"), `SyncFeedbackBanner` (dispatcher por `tone`), `CatalogLoadingSkeleton` (skeleton da primeira carga), `SyncInProgressOverlay` (overlay leve durante o sync), `PublishSuccessBanner`/`PublishErrorBanner`/`PublishFeedbackBanner` (publicação via PR), `PublishProgressBanner` (estado `publishing`: spinner + **barra indeterminada** `.cms-progress-indeterminate` + contador de tempo decorrido, `role="status"` + `aria-busy`) e `PublishConflictBanner` (conflitos `409` do publish — ADR-0010d: `role="alert"`, tom âmbar, ações "Recarregar rascunho"/"Atualizar status"/"Republicar do zero"). **Regra:** sucesso = banner **transitório** com o número real do resultado (fonte: resposta do endpoint); erro = banner **persistente** com a `message` acionável do backend + repetição; ação assíncrona em andamento = botão `disabled` + `aria-busy` + spinner inline, com guard contra clique duplo. Spinners/skeletons usam `motion-reduce:animate-none`. (Issues de UX 17/12, ADR-0009.)
- **`StructureEditor`** (`apps/web/src/components/StructureEditor.tsx`, não vive em `forms/`): editor **JSON estruturado** reutilizável (fundação da Fase 2.4, issue #41, ADR-0011). Renderiza a partir de um **descritor de campos** (`StructureSpec`, `apps/web/src/lib/structure-editor.ts`: `text | textarea | number | boolean | enum | tags | list`) e valida **pelo schema Zod do `@estudemarxismo/shared`** (`validateSiteContentPayload`) — nunca duplicando a regra na UI. Campos com `kind: 'list'` (ex.: `etapas` de trilha) têm **adicionar**, **remover** (sempre com `InlineConfirm`) e **reordenar** (`↑`/`↓`, botões desabilitados nos extremos, mudança anunciada em `role="status" aria-live="polite"`). Erros por campo usam `aria-invalid` + `aria-describedby` e o caminho amigável (`Etapa 1 — Título da etapa`); a mensagem crua do Zod é traduzida por `friendlyStructureMessage`. Erros **por item** de `tags` (`relacionados.0` — slug inválido numa tag) são agregados no campo (`fieldMessages`) para aparecerem inline **e** no resumo. **Regras:** (a) campos do payload fora do descritor são **preservados** (o `onChange` mescla, nunca remove); (b) validação é sempre por schema, não por regra ad-hoc; (c) listas aninhadas não são suportadas (os schemas atuais não as usam).
- **`StructureDraftEditor`** (`apps/web/src/components/StructureDraftEditor.tsx`, não vive em `forms/`): shell de **rascunho** do conteúdo estruturado (`trilhas` — #41; `glossario` — #48), montado pelo dispatcher. Reproduz o contrato do `TextAnalysisEditor`: *lazy draft*, salvamento manual, `ValidationSummary` navegável, bloqueio de save com schema inválido, `InlineConfirm` de descarte (`beforeunload` + `Esc` + navegação externa) e somente leitura em `pr_open`/`published`. Tudo o que varia por coleção vem do `StructureSpec`: `label` (breadcrumb), `titleKey` (campo do título — `titulo`/`termo`) e `body` (corpo **MDX** fora do payload, caso do glossário). O corpo é um `textarea` monoespaçado dentro de `FormField` (contador de palavras + pré-visualização `MdxPreview` sob demanda), persiste em `draft.bodyMdx` e entra na guarda de saída. Tipos sem descritor mostram aviso explícito — **nunca** um formulário que descartaria campos do payload.
- **`DraftEditor`** (`apps/web/src/components/DraftEditor.tsx`, não vive em `forms/`): **dispatcher** de editores por `draft.targetType`. A rota é decidida pela função pura `resolveDraftEditorKind()` (`apps/web/src/lib/draft-editor-routing.ts`: `textos`/`analises` → `mdx`; `trilhas`/`glossario` → `structured`; demais → `unsupported`) e o contrato comum vive em `apps/web/src/lib/draft-editor-props.ts` (`DraftEditorCommonProps`). **Regra:** telas não montam editor concreto — sempre o dispatcher, para que lazy draft/validação/guarda de saída valham para qualquer tipo. Todo editor novo = descritor/shell + uma linha no mapa de rota.
- **`WebmasterMaintenancePanel`** (`apps/web/src/components/WebmasterMaintenancePanel.tsx`, não vive em `forms/`): painel **"Modo manutenção do site"** da Área do Webmaster (Issue #30). Mostra o **estado REAL** lido de `GET /api/webmaster/maintenance` — "ATIVO" (destaque vermelho/âmbar + ícone `ShieldAlert`) vs. "inativo" (`ShieldCheck`), e "não configurado" quando `configured:false` (com instrução das envs `CLOUDFLARE_*`, **sem** quebrar a tela). O switch (`role="switch"` + `aria-checked`) **não** aplica direto: abre a **confirmação inline** (`InlineConfirm` em `layout="banner"`) avisando que todo o portal público passará a redirecionar para `/manutencao`. Após o `POST /api/webmaster/maintenance/toggle` a UI **relê** o `GET` (sem otimismo cego — a fonte de verdade é a regra na Cloudflare) e só então anuncia o sucesso. Feedback por `Toast` (sucesso/erro) + banner persistente acionável em `503 MAINTENANCE_NOT_CONFIGURED` (com o `hint` do backend) e `502 CLOUDFLARE_API_ERROR`. Renderiza **apenas** para `canManageWebmaster` (RBAC defensivo na UI; o backend também bloqueia). **Regra:** toggle de estado de infraestrutura crítica = sempre confirmação explícita + releitura do estado real. (Issue #30, 18/12/2026.)

## 2. Regras de Fluxo de Criação, Edição e Salvamento

1. **Botão único de criação (`+ Novo Conteúdo`)**:
   - Não exibir botões separados por tipo na listagem/cabeçalho.
   - O **Tipo de conteúdo** (`Texto Clássico` | `Análise & Dossiê`) — e o **Formato da Análise** quando `Análise & Dossiê` estiver selecionado — é escolhido dentro da própria tela de criação (`Editor & Preview` e `Ficha & Metadados`) enquanto o rascunho ainda é virtual. Após o primeiro salvamento, o tipo fica fixado.
2. **Criação preguiçosa (*Lazy Draft*)**:
   - Clicar em `+ Novo Conteúdo` (ou editar um item publicado do acervo) abre um rascunho virtual em memória (`virtual:new:...` ou cópia virtual), **sem** chamar `POST /api/drafts` até que o usuário clique explicitamente em salvar.
   - Se o usuário desistir e sair sem alterar nada, nenhum rascunho fantasma é persistido.
3. **Salvamento estritamente manual (sem autosave)**:
   - O editor **não** executa autosave automático por debounce nem salva ao trocar de aba/menu.
   - A persistência ocorre apenas por ação explícita (`Salvar`, `Salvar rascunho` ou `Ctrl+Enter`) e é **bloqueada** se houver campos obrigatórios inválidos ou se a revisão de direitos autorais (`revisao_direitos_autorais`) não estiver marcada — exibindo `ValidationSummary` e erros inline amigáveis.
   - Tentativas de sair com alterações não salvas (via botão *Fechar*, navegação no menu lateral ou `Esc`) disparam confirmação inline de descarte.
4. **Hierarquia da tecla `Escape`**:
   - `Escape` fecha primeiro o overlay mais interno aberto (helpers do `RichMdxEditor`, popover de termo do `MdxPreview`, `InlineConfirm`, painel de rejeição ou histórico).
   - Ao fechar um helper do `RichMdxEditor` (`Link`, `+ Termo`, `+ Nota`, `+ Original`, `+ Arquivo`, `+ Embutir`) via `Esc` ou *Cancelar*, todos os campos temporários e erros do helper são limpos.
   - Sem overlays abertos, `Escape` na tela de criação/edição aciona o fechamento e volta para a listagem (pedindo confirmação de descarte se houver alterações não salvas).
5. **Consistência de mensagens de erro e alinhamento**:
   - Mensagens inline nunca expõem chaves cruas de schema (ex.: exibir `URL da Fonte` em vez de `fonte_url`).
   - Cabeçalhos de campos em grade dupla (como `Ano original` e `Tempo de leitura (min)`) mantêm alinhamento vertical exato no `FormField`.
6. **Navegação por teclado e foco (Issue #54)**:
   - **Diálogos/drawers** (ex.: histórico do documento) prendem o foco (`useFocusTrap`) — `Tab`/`Shift+Tab` não escapam do overlay e o foco **volta ao gatilho** ao fechar. Nunca renderizar um `role="dialog" aria-modal="true"` sem focus-trap.
   - **Elementos interativos não nativos** (nós do `ConnectionsGraph` em SVG) expõem `role`, `tabIndex={0}`, nome acessível (`aria-label`), estado (`aria-pressed`) e ativação por **Enter/Espaço**. Seleções dinâmicas são anunciadas em um `role="status" aria-live="polite"` (live region).
   - **Nunca** usar `role="img"` em um `<svg>` que contenha nós interativos: ele esconde a subárvore da árvore de acessibilidade e quebra a navegação por teclado/leitor de tela. Use `role="group"`.
7. **Publicação via PR e máquina de estados na UI (Etapa 0.7 / issue #42)**:
   - Não existe mais o botão **"Aprovar"** que transicionava direto para `published` no SQLite (o conteúdo não chegava ao Git/site). A ação de publicação é o botão **"Publicar via PR"** (`POST /api/drafts/:id/publish`), oferecido apenas para `revisor`/`webmaster` em `in_review` (novo PR) ou `pr_open` (republicação idempotente → rótulo "Atualizar PR").
   - Durante o envio a UI entra em `publishing` e exibe o **`PublishProgressBanner`** no lugar do banner de resultado: spinner + **barra de progresso indeterminada** (`.cms-progress-indeterminate`, animação CSS — a API é um `POST` único, então **nunca** exibir `%` falso) + **contador de tempo decorrido** (`m:ss`, `setInterval` de 1s limpo no unmount), em um `role="status"` + `aria-live="polite"` + `aria-busy="true"`; as ações do rascunho (Publicar, "Tentar de novo" e destrutivas) ficam **desabilitadas** (guard contra duplo disparo) e o rótulo do botão vira "Publicando…". A animação respeita `prefers-reduced-motion` (barra cheia e estática). No sucesso exibe o **link do PR**; erros são mapeados para mensagens amigáveis com detalhes acionáveis: 422 `ASTRO_CHECK_FAILED` (saída do `astro check`), 409 `GRAPH_INTEGRITY` (lista de problemas do grafo), 503 `PUBLISHER_NOT_CONFIGURED` e 502.
   - `pr_open`/`published` são **somente leitura** na UI (o backend recusa `PATCH`): a listagem troca `Editar` por `Visualizar` e mostra o aviso "Em PR — aguardando merge" / "Publicado — crie nova revisão"; o editor desabilita todos os campos.
   - As ações por status são **dirigidas pelo backend** (`apps/api/src/services/editorial-workflow.ts`): a UI não cria status novos e deriva a permissão de publicar/editar de `getAvailableDraftActions` + `apps/web/src/lib/editorial-status.ts`.
   - **Conflitos `409` do publish (ADR-0010d):** o editor envia `expectedVersion` (versão carregada) no `POST /api/drafts/:id/publish` (`resolvePublishExpectedVersion`) e, quando o backend recusa por concorrência, troca o banner genérico de erro por um **`PublishConflictBanner` acionável** (`role="alert"`, tom âmbar — nada foi publicado), com o texto derivado por `describePublishConflict` (`apps/web/src/lib/api.ts`) + `describePublishConflictContent`:
     - `STALE_DRAFT` → "Outra pessoa alterou este rascunho ({lastEditedBy} às {lastEditedAt}). Recarregue para ver a versão atual antes de publicar." + botão **Recarregar rascunho** (`onReloadDraft`): refaz `GET /api/drafts/:id` e **re-monta** o editor (nova `key` em `App.tsx`) para reidratar o estado local com a versão atual — nunca publica o corpo velho com a versão nova;
     - `PUBLISH_IN_PROGRESS` → "Já existe uma publicação em andamento para este rascunho (desde {startedAt}). Aguarde concluir." + botão **Atualizar status** (mesmo refetch);
     - `PUBLISH_BRANCH_CONFLICT` → "O branch de publicação diverge no GitHub." + explicação + botão **Republicar do zero** (desabilitado com tooltip "em breve" enquanto o backend não expuser o parâmetro de reset — ADR-0010c pendente).
     As conversões de data usam `toLocaleString('pt-BR')` (formato curto); sem animação nova (reduced-motion não se aplica).

## 3. Segurança e Autenticação (`apps/web` e `apps/api`)

- **Bloqueio total sem autenticação (`#35`)**: nenhum conteúdo ou tela interna do CMS pode ser renderizado sem sessão autenticada válida.
- Qualquer resposta `401` ou `403` com `USER_INACTIVE` / `USER_NOT_PROVISIONED` (exceto `/api/auth/dev-login`) limpa a sessão local via `onAuthFailure` (`apps/web/src/lib/api.ts`) e redireciona imediatamente para `/login`.

## 4. Política de TypeScript e gates de qualidade (Issue `#71`, Fase 6)

Decisões consolidadas em 16/12/2026 para fechar os gates de qualidade do monorepo. Todas rodam no **job `quality`** do CI (`.github/workflows/ci.yml`) e localmente pelos scripts do `package.json`.

### 4.1. Política de `strict` do TypeScript

- **Base (`tsconfig.base.json`), desde sempre:** `"strict": true` (inclui `strictNullChecks`, `noImplicitAny`, `strictFunctionTypes`, `useUnknownInCatchVariables`, etc.).
- **Reforços de custo zero adicionados na `#71`** (0 erros medidos em `apps/api` e `apps/web`; aplicados a ambas as apps via `extends`):
  - `noImplicitOverride`, `noFallthroughCasesInSwitch`, `noImplicitReturns`, `noUnusedLocals`, `noUnusedParameters`, `allowUnreachableCode: false`.
- **Flags em backlog (NÃO aplicadas — gerariam divergência e/ou excederiam o teto de 30 erros):**

  | Flag | `apps/api` | `apps/web` | Situação |
  | :--- | ---: | ---: | :--- |
  | `noUncheckedIndexedAccess` | 26 erros | **58 erros** | Backlog — > 30 na web; exigiria tipar acessos a índice em rotas/editor. |
  | `exactOptionalPropertyTypes` | 19 erros | **34 erros** | Backlog — > 30 na web. |
  | `noPropertyAccessFromIndexSignature` | 371 erros | 189 erros | Backlog — volume muito alto. |

  Regra de adoção: uma flag só entra com **os erros resultantes corrigidos**; se gerar **> 30 erros**, vira item de backlog e **não** é forçada.

### 4.2. Complexidade ciclomática (ESLint `complexity`)

- **Regra core `complexity`** (sem plugin extra): `warn` no limite **15** em todo o repositório; `error` no limite **20** nos arquivos críticos (`apps/api/src/routes/**` e `apps/api/src/services/**`).
- Adoção **incremental**: as funções legadas que já excedem 20 estão marcadas com `/* eslint-disable-next-line complexity -- legado (…): refatoração pendente (#71). */`. O `error` passa a travar **novas** violações; os `warn` ficam visíveis para refatoração futura sem quebrar o CI.
- `npm run lint` sai **verde** (0 erros; os `warn` não falham o job).

### 4.3. Cobertura, TSDoc, Markdown e LOC

- **Coverage gate (`#55`):** `npm run test:coverage` no job `quality` com thresholds do baseline medido — **statements 72 / branches 61 / functions 66 / lines 75** (`vitest.config.ts`). Falha = CI vermelho.
- **TSDoc 100% (`#66`):** `npm run check:exports-doc` — todo export público de `apps/api/src/**` e `apps/web/src/lib/**` precisa de bloco `/** … */`.
- **Markdown (`#71`):** `npm run lint:md` = `npx -y markdownlint-cli2@0.24.2` (pinado; **sem dependência nova**). Config em `.markdownlint-cli2.jsonc`. Regras **desligadas por decisão** (não reformatamos prosa/tabelas): `MD013` (comprimento de linha), `MD024` `siblings_only` (headings repetidos entre seções irmãs), `MD029` (numeração intencional de lotes P0/P1/P2), `MD028` (bloco de citação seguido de alerta GitHub), `MD033` (HTML inline pontual), `MD038` (falso positivo com crases escapadas), `MD041`, `MD060` (alinhamento de colunas de tabela).
- **LOC informativo (`#71`):** `npm run loc:report` gera [`loc.md`](./loc.md) (contagem por área/extensão). **Sem gate** — nunca quebra o CI.

## 5. Shell da aplicação — sticky footer (layout)

- **Regra:** o shell autenticado (`AppShell` em `apps/web/src/App.tsx`, `data-testid="cms-shell"`) é uma **coluna flex que ocupa no mínimo a viewport**: `flex min-h-dvh flex-col`.
- O conteúdo principal (`<main>`) usa **`flex: 1 0 auto`** (`flex-[1_0_auto]`) para absorver o espaço livre e empurrar o rodapé para a base.
- O `AppVersionFooter` usa **`flex-shrink: 0`** (`shrink-0`) e **permanece no fluxo do documento** — fixo na base do *documento*, nunca `position: fixed` (o que cobriria conteúdo em páginas longas).
- **Motivo:** sem isso, com conteúdo curto (ex.: lista de Rascunhos vazia / "Nenhum rascunho encontrado") o rodapé "subia" para o meio da página, deixando área morta abaixo (bug reportado em 17/12/2026 — correção em `apps/web/tests/shell-sticky-footer.test.tsx`).
- `min-h-dvh` (unidade dinâmica de viewport) é preferido a `min-h-screen`/`100vh` por lidar corretamente com as barras de navegador móveis. Só layout — **nenhum token de cor novo**.
- Como `testing-library`/jsdom **não mede layout**, a garantia automatizada é **estrutural** (classes aplicadas + rodapé como último filho do shell); a verificação visual (prints 1440px, vazio + com itens) é manual.
