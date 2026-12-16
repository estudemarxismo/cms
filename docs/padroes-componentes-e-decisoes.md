# Padrões de Componentes, UX/UI e Decisões Consolidadas

Documento vivo com as decisões globais de interface, comportamento de edição, autenticação e reaproveitamento de componentes consolidadas até as Issues `#31`, `#34`, `#35` e `#54`.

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

## 3. Segurança e Autenticação (`apps/web` e `apps/api`)

- **Bloqueio total sem autenticação (`#35`)**: nenhum conteúdo ou tela interna do CMS pode ser renderizado sem sessão autenticada válida.
- Qualquer resposta `401` ou `403` com `USER_INACTIVE` / `USER_NOT_PROVISIONED` (exceto `/api/auth/dev-login`) limpa a sessão local via `onAuthFailure` (`apps/web/src/lib/api.ts`) e redireciona imediatamente para `/login`.
