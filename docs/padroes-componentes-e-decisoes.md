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
- **`StructureEditor`** (`apps/web/src/components/StructureEditor.tsx`, não vive em `forms/`): editor **JSON estruturado** reutilizável (fundação da Fase 2.4, issue #41, ADR-0011). Renderiza a partir de um **descritor de campos** (`StructureSpec`, `apps/web/src/lib/structure-editor.ts`: `text | textarea | number | boolean | enum | tags | list | quiz | isotype`) e valida **pelo schema Zod do `@estudemarxismo/shared`** (`validateSiteContentPayload`) — nunca duplicando a regra na UI. Campos com `kind: 'list'` (ex.: `etapas` de trilha) têm **adicionar**, **remover** (sempre com `InlineConfirm`) e **reordenar** (`↑`/`↓`, botões desabilitados nos extremos, mudança anunciada em `role="status" aria-live="polite"`). Erros por campo usam `aria-invalid` + `aria-describedby` e o caminho amigável (`Etapa 1 — Título da etapa`); a mensagem crua do Zod é traduzida por `friendlyStructureMessage`. Erros **por item** de `tags` (`relacionados.0` — slug inválido numa tag) são agregados no campo (`fieldMessages`) para aparecerem inline **e** no resumo. **Regras:** (a) campos do payload fora do descritor são **preservados** (o `onChange` mescla, nunca remove); (b) validação é sempre por schema, não por regra ad-hoc; (c) listas aninhadas não são suportadas (os schemas atuais não as usam); (d) em listas com `ordinalKeys` (ex.: `ordem` das etapas), **adicionar/remover/mover renumera o ordinal** para que a posição na lista seja a ordem publicada (issue #49); (e) o `kind: 'quiz'` representa um **objeto aninhado** opcional (`quiz` da etapa) e é o único caso desse tipo — erros dele (`etapas.0.quiz.explicacao`) aparecem por **parte** no campo e no resumo (`Etapa 1 — Alternativa 2`); (f) o `kind: 'isotype'` representa um **objeto com discriminador** (`explorador_isotype` do marco — união `workday | polarity | sequence`): trocar a variante **substitui** o objeto pela forma nova (é união discriminada — manter campos da variante anterior seria inválido) e os erros internos (`explorador_isotype.polo_a.rotulo`, `explorador_isotype.etapas.0.nota`) aparecem por **parte** (issue #50).
- **`IsotypeBuilderField`** (`apps/web/src/components/forms/IsotypeBuilderField.tsx`): construtor do objeto **ISOTYPE** do marco da linha do tempo (issue #50) — a **união discriminada** `workday | polarity | sequence`. A variante é escolhida em radios (trocar **substitui** o objeto pelo modelo em branco da variante) e cada variante tem os seus campos (`workday`: jornada/mais-valia; `polarity`: dois polos com ícone/quantidade; `sequence`: 3–4 etapas com ícone). A síntese visual é **opcional**: nasce como botão "Adicionar síntese visual" e é removida com `InlineConfirm`. **Regra:** os limites (`minItems`/`maxItems` da sequência, 1–8 ícones por polo) são **guardas de UX** — a regra (`horas_necessarias < total_horas`, ícones permitidos, tamanho das etapas) continua sendo a do schema do shared; toda edição devolve o objeto completo.
- **`TimelineIsotypePreview`** (`apps/web/src/components/TimelineIsotypePreview.tsx`, resolvida por `apps/web/src/lib/structure-preview.ts`): **pré-visualização somente leitura** do payload de `timeline` na forma do portal (metadados do marco + a síntese ISOTYPE em SVG **estático** — `workday`/`polarity`/`sequence`), aberta pelo botão do `preview` do descritor. Carregada por `lazy` + `DeferredBoundary`. **Regra:** o explorador **interativo** (com `motion/react`, foco e seleção) vive no repositório do site — o CMS **não** mantém um explorador paralelo (nada aqui é interativo); o que se reutiliza é o mecanismo de preview do CMS e o próprio payload que o publish serializa.
- **`QuizBuilderField`** (`apps/web/src/components/forms/QuizBuilderField.tsx`): construtor de **verificação rápida (quiz)** da etapa de trilha (issue #49): pergunta, **2–4 alternativas** (limites declarados no descritor por `minOptions`/`maxOptions`; o schema do shared é quem bloqueia), exatamente **uma** alternativa correta (radio — por construção) e **explicação** da resposta. O quiz é **opcional**: o bloco nasce como botão "Adicionar verificação" e é removido com `InlineConfirm`; toda edição devolve o objeto completo (`pergunta`/`opcoes`/`resposta_correta`/`explicacao`) para o editor apenas mesclar. **Regra:** nunca reimplementar a regra do quiz na UI — só impedir pela UX (`disabled` nos limites) e exibir os erros do schema por parte.
- **`TrilhaPlayerPreview`** (`apps/web/src/components/TrilhaPlayerPreview.tsx`, resolvida por `apps/web/src/lib/structure-preview.ts`): **pré-visualização somente leitura** do payload de `trilhas` na forma do aluno (rótulo/ritmo/tempo/etapas + reflexão e quiz com a alternativa correta destacada), aberta pelo botão do `preview` do descritor. Carregada por `lazy` + `DeferredBoundary`. **Regra:** o player **do aluno** vive no repositório do site — o CMS **não** mantém um player paralelo (nada aqui é interativo, não há progresso nem persistência); o que se reutiliza é o mecanismo de preview do CMS e o próprio payload que o publish serializa.
- **`StructureDraftEditor`** (`apps/web/src/components/StructureDraftEditor.tsx`, não vive em `forms/`): shell de **rascunho** do conteúdo estruturado (`trilhas` — #41; `glossario` — #48; `timeline` — #50), montado pelo dispatcher. Reproduz o contrato do `TextAnalysisEditor`: *lazy draft*, salvamento manual, `ValidationSummary` navegável, bloqueio de save com schema inválido, `InlineConfirm` de descarte (`beforeunload` + `Esc` + navegação externa) e somente leitura em `pr_open`/`published`. Tudo o que varia por coleção vem do `StructureSpec`: `label` (breadcrumb), `titleKey` (campo do título — `titulo`/`termo`) e `body` (corpo **MDX** fora do payload, caso do glossário). O corpo é um `textarea` monoespaçado dentro de `FormField` (contador de palavras + pré-visualização `MdxPreview` sob demanda), persiste em `draft.bodyMdx` e entra na guarda de saída. Quando a coleção declara `preview` (trilhas, issue #49), o shell oferece o botão que abre a **pré-visualização do payload** (`TrilhaPlayerPreview`, `lazy` + `DeferredBoundary`) com o estado atual do formulário. Tipos sem descritor mostram aviso explícito — **nunca** um formulário que descartaria campos do payload.
- **`DraftEditor`** (`apps/web/src/components/DraftEditor.tsx`, não vive em `forms/`): **dispatcher** de editores por `draft.targetType`. A rota é decidida pela função pura `resolveDraftEditorKind()` (`apps/web/src/lib/draft-editor-routing.ts`: `textos`/`analises` → `mdx`; `trilhas`/`glossario`/`timeline` → `structured`; demais → `unsupported`) e o contrato comum vive em `apps/web/src/lib/draft-editor-props.ts` (`DraftEditorCommonProps`). **Regra:** telas não montam editor concreto — sempre o dispatcher, para que lazy draft/validação/guarda de saída valham para qualquer tipo. Todo editor novo = descritor/shell + uma linha no mapa de rota.
- **`WebmasterMaintenancePanel`** (`apps/web/src/components/WebmasterMaintenancePanel.tsx`, não vive em `forms/`): painel **"Modo manutenção do site"** da Área do Webmaster (Issue #30). Mostra o **estado REAL** lido de `GET /api/webmaster/maintenance` — "ATIVO" (destaque vermelho/âmbar + ícone `ShieldAlert`) vs. "inativo" (`ShieldCheck`), e "não configurado" quando `configured:false` (com instrução das envs `CLOUDFLARE_*`, **sem** quebrar a tela). O switch (`role="switch"` + `aria-checked`) **não** aplica direto: abre a **confirmação inline** (`InlineConfirm` em `layout="banner"`) avisando que todo o portal público passará a redirecionar para `/manutencao`. Após o `POST /api/webmaster/maintenance/toggle` a UI **relê** o `GET` (sem otimismo cego — a fonte de verdade é a regra na Cloudflare) e só então anuncia o sucesso. Feedback por `Toast` (sucesso/erro) + banner persistente acionável em `503 MAINTENANCE_NOT_CONFIGURED` (com o `hint` do backend) e `502 CLOUDFLARE_API_ERROR`. Renderiza **apenas** para `canManageWebmaster` (RBAC defensivo na UI; o backend também bloqueia). **Regra:** toggle de estado de infraestrutura crítica = sempre confirmação explícita + releitura do estado real. (Issue #30, 18/12/2026.)

- **`WebmasterFooterPanel`** (`apps/web/src/components/WebmasterFooterPanel.tsx`, não vive em `forms/`): editor de **Rodapé** da Área do Webmaster (issue #13 / Fase 3.2). Edita as colunas do menu `footer_columns` (CRUD do #51: título da coluna, links com rótulo/destino, ordem, remoção) e os textos institucionais/licença/avisos em `site_settings` (`brand.tagline` + chaves `footer.*`; salvos por `onBlur` via `PUT /api/webmaster/settings/:key`). **Pré-visualização ao vivo** do rodapé (desktop/mobile) + `ValidationSummary`; **Publicar via PR** chama `POST /api/webmaster/footer/publish` (gera `src/data/footer.ts` no repo `site`). Modelo/validação client-side em `apps/web/src/lib/footer-editor.ts` (`buildFooterPreview`/`validateFooterPreview`), **espelho** do serializador `apps/api/src/services/footer-serializer.ts`. **Regras:** (a) o **último** grupo de links recebe o botão de instalação do PWA (o `SiteFooter` não depende do título da coluna); (b) links de licença (`marxists.org`, `CC BY-SA 4.0`) são **destinos fixos** (não editáveis) e os textos ao redor preservam os **espaços explícitos** do template (`{' '}`) — não reintroduzir o bug de compressão de 18/12 (v0.2.1); (c) o seed da migração `0012` parte do conteúdo vigente do rodapé, para o editor não começar vazio. (Issue #13, 19/12/2026.)
- **`WebmasterNavigationPanel`** (`apps/web/src/components/WebmasterNavigationPanel.tsx`, não vive em `forms/`): editor de **Cabeçalho/Menus** da Área do Webmaster (issue #12 / Fase 3.1). Edita os itens do menu `header_main` (`navigation_items`) com **CRUD imediato** pelos endpoints do #51 — rótulo/destino (`onBlur`), reordenar (`↑`/`↓`, com **renumeração** das posições dos irmãos), **submenu** (um nível), visibilidade e remoção (`InlineConfirm`). Um bloco específico edita o **CTA** (`itemKind: 'cta'`). **Pré-visualização** do cabeçalho (desktop/mobile) a partir da árvore visível + `ValidationSummary` com os problemas antes de publicar. **Publicar via PR** chama `POST /api/webmaster/navigation/publish` (gera `src/data/navigation.ts` no repo `site`). O modelo/validação client-side vive em `apps/web/src/lib/navigation-editor.ts` (`buildPreviewTree`/`validatePreviewTree`), **espelho** do serializador do backend (`apps/api/src/services/navigation-serializer.ts`) — o gate autoritativo é a API + o PR do site. **Regras:** (a) itens estruturais **não** são rascunho de conteúdo — a edição persiste direto (como o resto do #51), o "rascunho" é o PR; (b) links internos são validados contra o **registro de rotas** do portal (`site-routes` no site; espelho no CMS) — um link inválido **bloqueia** a publicação na UI **e** no servidor (400 `NAVIGATION_VALIDATION_ERROR`); (c) carregado por `lazy` + `DeferredBoundary`. (Issue #12, 19/12/2026.)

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

## 6. Publicação estrutural da navegação (issue #12)

Contrato do **publish estrutural** do Cabeçalho/Menus (Fase 3.1), separado do publish de conteúdo (ADR-0010) por não haver `content_revision`.

- **Fonte da verdade do arquivo:** o CMS gera `src/data/navigation.ts` no repo `site` a partir dos itens do menu `header_main` (`apps/api/src/services/navigation-serializer.ts:serializeNavigationModule`). O módulo gerado é **determinístico** e reproduz o preâmbulo fixo (`NavItem` com `children`, `CONTENT_PREFIXES`, `isCurrent`) consumido por `src/components/SiteHeader.astro` — o arquivo é **gerado**: edições manuais são sobrepostas na próxima publicação.
- **Validação de links internos:** contra o **registro de rotas** do portal (`site/src/lib/site-routes.ts`). O CMS mantém um **espelho** (`apps/api/src/services/site-routes.ts` para o publish e `apps/web/src/lib/navigation-editor.ts` para a UI) — o gate autoritativo é o `npm run check` + `tests/unit/navigation-links.test.ts` no PR do `site`. Links **externos** (`https://`, `mailto:`, etc.) não são validados contra rotas.
- **Regras de estrutura:** somente itens `isVisible` são serializados; **um nível** de submenu; exatamente **um** CTA (`itemKind: 'cta'`) de topo; todo item precisa de rótulo e destino.
- **Fluxo de PR:** `POST /api/webmaster/navigation/publish` (webmaster-only) → valida → `SiteRepoService.commitAndPushBranch` (branch `editorial/navigation-<menuCode>`, com `astro check`) → `createPullRequest` (GitHub App) → `publish_requests` (`scope: 'navigation'`) + auditoria `webmaster.navigation.pr_opened`. Falhas são traduzidas: `422 ASTRO_CHECK_FAILED`, `503 PUBLISH_REGISTRY_AUTH_MISSING`/`PUBLISHER_NOT_CONFIGURED`, `502 PUBLISH_GIT_PUSH_*`, `409 PUBLISH_BRANCH_CONFLICT`.
- **ADR-0012 §2.1.2:** `pr_open`/`published` estavam **reservados** em `isStructureTransitionAllowed` (transições por linha) enquanto não houvesse serialização. O publish estrutural **aplica `pr_open`** diretamente após abrir o PR (como o publish de conteúdo faz em `content_revisions`), mantendo a máquina de transições por linha inalterada para o webmaster no painel genérico. `published` segue para a reconciliação pós-merge (webhook/sync), fora do escopo desta issue.

## 7. Publicação estrutural do rodapé (issue #13)

Contrato do **publish estrutural** do Rodapé (Fase 3.2), irmão do publish de navegação (§6).

- **Fonte da verdade do arquivo:** o CMS gera `src/data/footer.ts` no repo `site` a partir das colunas do menu `footer_columns` + textos de `site_settings` (`apps/api/src/services/footer-serializer.ts:serializeFooterModule`). O módulo é **determinístico** e reproduz o contrato consumido por `src/components/SiteFooter.astro` (`FOOTER_GROUPS`, `FOOTER_TEXTS`, `FOOTER_LICENSE_LINKS`) — o arquivo é **gerado**: edições manuais são sobrepostas na próxima publicação.
- **Colunas:** itens de topo do menu `footer_columns` (`item_kind = 'group'`) + filhos (`link`), ordenados por `position`; somente `isVisible`. A migração `0012` semeia o conteúdo vigente (Estudar/Projeto) e as chaves `footer.*`.
- **Textos:** `brand.tagline` (institucional) + `footer.copyright_lead`, `footer.copyright_middle`, `footer.archive_label`, `footer.license_label`, `footer.privacy_notice`, `footer.contribute_label`. Chave **ausente ou arquivada** ⇒ `400 FOOTER_SETTINGS_MISSING` (nunca publica valor obsoleto). Links de licença são **destinos fixos**.
- **Validação:** títulos únicos/não vazios, 1–12 links por coluna, rótulos e destinos (internos contra o registro de rotas — `/rss.xml` incluído), sem href duplicado na coluna, todos os textos não vazios ⇒ `400 FOOTER_VALIDATION_ERROR`.
- **Fluxo de PR:** `POST /api/webmaster/footer/publish` (webmaster-only) → valida → `commitAndPushBranch` (branch `editorial/footer-<menuCode>`, com `astro check`) → `createPullRequest` → `publish_requests` (`scope: 'footer'`) + auditoria `webmaster.footer.pr_opened`, aplicando `pr_open` nos itens (ADR-0012 §2.1.2). Falhas: `422 ASTRO_CHECK_FAILED`, `503 PUBLISH_REGISTRY_AUTH_MISSING`/`PUBLISHER_NOT_CONFIGURED`, `502/409 PUBLISH_GIT_PUSH_*`.
- **Paridade visual:** no `site`, `tests/unit/footer-data.test.ts` valida a integridade dos links e o HTML renderizado (normalizado só para ano/versão) e `tests/unit/footer-spacing.test.ts` continua travando os espaços explícitos e o `whitespace-nowrap` da versão (bug de 18/12, v0.2.1).

## 8. Publicação estrutural das categorias e do FAQ (issue #14)

Contrato dos **publishes estruturais** das Categorias do Atlas e do FAQ (Fase 3.3), irmãos dos publishes de navegação (§6) e rodapé (§7). Ambos geram módulos de dados no repo `site` a partir das tabelas `categories`, `faq_groups`/`faq_items` (CRUD do #51).

- **Fonte da verdade dos arquivos:** o CMS gera `src/data/category-meta.ts` (`apps/api/src/services/category-meta-serializer.ts:serializeCategoryMetaModule`) e `src/data/faq.ts` (`apps/api/src/services/faq-serializer.ts:serializeFaqModule`). Os módulos são **determinísticos** e reproduzem o contrato consumido por `src/lib/catalog.ts` (`CATEGORY_META_DATA` → mapa `CATEGORY_META`) e `src/pages/estudantes/faq/index.astro` (`FAQ_GROUPS`) — arquivos **gerados**: edições manuais são sobrepostas na próxima publicação.
- **Categorias — campos editáveis:** `title`, `short_title`, `code` (número `01..06`), `css_token` (token de cor) e `description`. Os **slugs** são canônicos (fonte `CATEGORIES` do `@estudemarxismo/shared`); o site tipa `CATEGORY_META` por esse conjunto. `position` define a ordem de exibição.
- **Categorias — segurança (validação cruzada com o acervo):** o publish recusa (`400 CATEGORY_META_VALIDATION_ERROR`) se um slug canônico estiver **ausente**, se surgir slug **não canônico**, ou — o ponto crítico — se algum slug **ainda referenciado por conteúdo ativo** (`content_revisions` não deletadas) tiver sido removido/arquivado. É **defesa em profundidade**: o `DELETE /api/catalog/categories/:id` já responde `409 CATEGORY_IN_USE`, mas o publish reconfere a referência no momento de gerar o arquivo. A migração `0002` já semeia as 6 categorias.
- **FAQ — campos editáveis:** grupos (`slug` = âncora, `eyebrow`, `title`, ordem) e perguntas (`question`, `answer`, par opcional `linkLabel`+`linkHref`, ordem). Grupos vazios são descartados da serialização. A migração `0013` semeia o conteúdo vigente (3 grupos, 12 perguntas), para o editor não começar vazio.
- **FAQ — validação:** `id`/slug único e não vazio, eyebrow/título não vazios, pergunta/resposta não vazias, rótulo e destino **em par**, links internos contra o registro de rotas do portal ⇒ `400 FAQ_VALIDATION_ERROR`.
- **Fluxo de PR:** `POST /api/webmaster/categories/publish` (branch `editorial/categories-atlas`) e `POST /api/webmaster/faq/publish` (branch `editorial/faq-pagina`), ambos **webmaster-only** → valida → `commitAndPushBranch` (com `astro check`) → `createPullRequest` → `publish_requests` (`scope: 'categories'` / `'faq'`) + auditoria `webmaster.categories.pr_opened` / `webmaster.faq.pr_opened`, aplicando `pr_open` nas linhas (ADR-0012 §2.1.2). Falhas: `422 ASTRO_CHECK_FAILED`, `503 PUBLISH_REGISTRY_AUTH_MISSING`/`PUBLISHER_NOT_CONFIGURED`, `502/409 PUBLISH_GIT_PUSH_*`.
- **Paridade:** no `site`, `tests/unit/category-meta-data.test.ts` trava a cobertura exata de `CATEGORIAS_PRINCIPAIS`/unicidade/tokens e `tests/unit/faq-data.test.ts` trava a integridade dos grupos/perguntas e a validade dos links. Na UI, `WebmasterCategoriesPanel`/`WebmasterFaqPanel` (`lazy` + `DeferredBoundary`) reusam o modelo/validação espelho em `apps/web/src/lib/category-meta-editor.ts` e `apps/web/src/lib/faq-editor.ts`.

## 9. Tela de Revisão Editorial (issue #15, Fase 3.4)

Contrato da **tela do revisor** (`apps/web/src/components/review/`), que consome o backend
da #15 (thread, diff e PR/CI) e substitui a revisão "de memória" + canais externos.

- **Componentes (todos exclusivos desta tela):** `ReviewWorkspace` (shell, `React.lazy` +
  `DeferredBoundary`), `DiffView` (aba Comparação), `ChecklistPanel` (aba Checklist),
  `ReviewThread` (thread + composer), `PrStatusCard` (PR/CI) e `ReviewPreview` (aba Prévia).
  Nada de editor/player paralelo: a Prévia reusa `MdxPreview` e o registro
  `lib/structure-preview.ts` (`STRUCTURE_PREVIEWS`) do editor estruturado.
- **Abas (APG):** `role="tablist"` + `role="tab"`/`aria-selected`/`aria-controls` +
  `role="tabpanel"`/`aria-labelledby`/`tabIndex={0}`, com *roving tabindex* e
  `←`/`→`/`Home`/`End`; os três painéis ficam montados (`hidden` nos inativos). Foco inicial
  no `h1` (`tabIndex={-1}`); trocar de aba **não** move o foco.
- **Gate de aprovação (1 clique):** `lib/editorial-review.ts:buildReviewChecklist` monta
  C1 (campos obrigatórios + direitos autorais, via `validateSiteContentPayload`),
  C2 (grafo, via `POST /api/drafts/:id/validate-graph`), C3 (comentários abertos) e C4
  (diferenças). **C1/C2 bloqueiam; C3/C4 avisam** (decisão U1 da UX). O botão
  "Aprovar e abrir PR" fica desabilitado **com o motivo escrito** (`review-approve-reason`)
  e `aria-describedby` — nunca um modal de confirmação surpresa.
- **Sem "publicar direto"/merge no CMS:** o merge continua no GitHub (ADR-0014). O card de
  PR/CI mostra o estado **conhecido** pelo CMS (`queued`→`success`, sem check-runs ao vivo —
  spec R14), oferece "Ver no GitHub" e "Atualizar status" (`POST /:id/sync-pr`, revisor/
  webmaster). Rótulos honestos em `lib/editorial-status.ts:describePrStatus`.
- **Diff é do servidor (spec R8):** a UI só renderiza `DraftDiff`; linhas têm prefixo
  textual `+`/`−`/`=` **e** `aria-label` (`linha adicionada|removida|inalterada`) — nunca
  depende só de cor. Campos em `<dl>` com estado textual "Alterado"/"Sem alteração".
- **Thread:** raízes em `<ol>` com respostas aninhadas; resolvidos vão para `<details>`
  (histórico preservado, nada é apagado); corpo renderizado como **texto** (React escapa
  HTML/Markdown). Composer aceita âncora `fieldPath` (`title`/`bodyMdx`/`payload`), resposta
  (`parentCommentId`), `Ctrl/Cmd+Enter` para enviar e **só limpa o texto após o 201**.
  "Resolver" aparece para revisor/webmaster e para o autor (`canResolveComments` espelha o
  servidor); resolver é idempotente.
- **Solicitar ajustes:** reusa `RejectReasonPanel` + `POST /api/drafts/:id/status`
  (`changes_requested` com comentário) — nenhuma transição nova.
- **Fonte única de status:** `STATUS_LABELS`/`STATUS_BADGE_STYLES` saíram de `App.tsx` para
  `lib/editorial-status.ts` (listagem e revisão usam o mesmo mapa).
- **Pitfall de bundle:** o chunk compartilhado do `lucide-react` entra no payload inicial —
  **não importe ícones novos** nos componentes da revisão (há comentário no
  `PrStatusCard`); reutilize os já carregados (ex.: `RotateCcw` em vez de `RefreshCw`).
  A porta de entrada (botão "Revisar" e a linha de PR/CI da listagem) vive no chunk inicial
  por desenho — ver § Orçamento do bundle em `docs/arquitetura-cms.md`.
