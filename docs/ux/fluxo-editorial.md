---
feature: fluxo-editorial
status: draft
issue: "#34, #35, #42, #54, #70"
spec: "N/A — retro-UX de fluxo já implementado (não há spec v2 para o fluxo legado)"
telas:
  - login
  - meus-rascunhos
  - acervo-publicado
  - editor-preview
  - editor-metadados
  - fila-revisao
  - revisao-parecer
  - publicacao-pr
  - arquivos
  - historico-documento
data: 20/12/2026
---

# UX — Fluxo editorial (rascunho → editor → revisão → publicação)

> **Status do documento:** `draft` — retro-UX do fluxo **já implementado**; passa a `aprovado` no
> **GATE 1** do PO. Ele descreve o comportamento real (com `path:linha`) e marca explicitamente o que
> **ainda não existe** como `novo` — o `@dev` não inventa texto nem estado.

Retro-documentação do caminho completo de um conteúdo no CMS: **escritor cria** um rascunho (lazy),
**edita** em duas abas, **envia para revisão**, **revisor** aprova/recusa com parecer, **webmaster/revisor
publica via PR** no repositório `site`. Cobre **10 telas/blocos**. Design System de referência:
[`../design-system/README.md`](../design-system/README.md).

## 0. Contexto · Issue · spec · telas afetadas

- **Issues cobertas:** `#34` (padronização de formulários), `#35` (auth gate), `#42` (publicação via PR),
  `#54` (teclado/foco), `#70` (paginação da lista). Não existe spec v2 para o fluxo legado — este doc é a
  especificação de UX de referência a partir de agora.
- **Spec:** `N/A — retro-UX`. Quando o fluxo ganhar mudança estrutural (ex.: revisão `#15` na UI), a spec
  nasce em `docs/specs/` e este doc é atualizado junto.
- **Design System:** [`../design-system/README.md`](../design-system/README.md) (tokens, componentes, matriz de estados).
- **Regras de fluxo (autoridade):** [`../padroes-componentes-e-decisoes.md`](../padroes-componentes-e-decisoes.md) §2.
- **Personas / papéis:**

| Papel | O que faz neste fluxo | Permissão de UI |
| :--- | :--- | :--- |
| **Escritor** (`writer`) | cria, edita e envia para revisão | vê *Meus Rascunhos*; não vê *Revisão* |
| **Revisor** (`reviewer`) | lê parecer, recusa com motivo, publica via PR | vê *Fila de Revisão* (`App.tsx:971`) |
| **Webmaster** (`webmaster`) | tudo do revisor + *Webmaster* (cabeçalho/rodapé/categorias/FAQ/manutenção) | `App.tsx:974` |
| **Equipe** (`admin`) | gere usuários/papéis | `App.tsx:978` |
| **Público do site** | lê o conteúdo depois do merge do PR | fora do CMS |

- **Telas / componentes afetados:**

| # | Tela / bloco | Rota / âncora | Componente | Ref |
| :-: | :--- | :--- | :--- | :--- |
| 1 | Login | `/login` | tela inline no shell | `apps/web/src/App.tsx:778-880` |
| 2 | Meus Rascunhos | seção `drafts` | lista + `FilterBar` | `App.tsx:1326-1935` |
| 3 | Acervo publicado | seção `catalog` | `SiteCatalogView` | `apps/web/src/components/SiteCatalogView.tsx` |
| 4 | Editor — *Editor & Preview* | seção de documento | `DraftEditor` → `TextAnalysisEditor` / `StructureDraftEditor` | `TextAnalysisEditor.tsx:226`, `:1753-1843` |
| 5 | Editor — *Ficha & Metadados* | idem (aba 2) | `TextAnalysisEditor` | `TextAnalysisEditor.tsx:227`, `:1844+` |
| 6 | Fila de Revisão | seção `review` | mesma lista, ações de revisor | `App.tsx:1330-1337` |
| 7 | Revisão — parecer/recusa | dentro do editor | `RejectReasonPanel` + histórico | `TextAnalysisEditor.tsx:1591`, `:1454-1500` |
| 8 | Publicação via PR | ação na lista/editor | `SiteCatalogFeedback` (publish family) | `SiteCatalogFeedback.tsx:242-660` |
| 9 | Arquivos | seção `files` | `FilesView` | `apps/web/src/components/FilesView.tsx` |
| 10 | Histórico do documento | diálogo | `DraftHistoryTimeline` | `DraftHistoryTimeline.tsx:172-177` |

## 1. Fluxo do usuário

### 1.1 Caminho principal (escritor → revisor → PR)

```mermaid
flowchart TD
    A["Login /login"] --> B["Meus Rascunhos"]
    B --> C["+ Novo Conteúdo (rascunho virtual, nada persistido)"]
    C --> D["Aba Editor & Preview: escreve o corpo MDX"]
    D --> E["Aba Ficha & Metadados: classificação, fonte, direitos autorais"]
    E --> F{"Salvar explícito (botão ou Ctrl+Enter)"}
    F -- "schema inválido" --> G["ValidationSummary no topo + erro inline no campo"]
    G --> E
    F -- "ok" --> H["Rascunho persistido (status Rascunho)"]
    H --> I["Enviar para revisão"]
    I --> J["Fila de Revisão (status Em revisão)"]
    J --> K{"Revisor decide"}
    K -- "Recusar com motivo" --> L["Status Ajustes solicitados + parecer no histórico"]
    L --> B
    K -- "Publicar via PR" --> M["Publicando… barra indeterminada + contador"]
    M -- "sucesso" --> N["PR aberto (status PR aberto) · link do PR"]
    M -- "falha" --> O["Banner de erro persistente + Tentar de novo"]
    O --> M
    N --> P["Merge no GitHub (fora do CMS)"]
    P --> Q["Publicado — somente leitura; nova revisão cria cópia"]
```

### 1.2 Caminhos de erro (cada um com saída)

```mermaid
flowchart LR
    A["Tentar salvar"] --> B{"Campos obrigatórios + direitos autorais"}
    B -- "falta" --> C["ValidationSummary role=alert + foco no resumo; sair pelo link do item ou corrigir"]
    D["Sair do editor com alteração"] --> E{"Escolha"}
    E -- "Descartar" --> F["Volta à listagem (alterações perdidas, avisado antes)"]
    E -- "Cancelar" --> G["Fica no editor"]
    H["Publicar"] --> I{"Resposta da API"}
    I -- "409 STALE_DRAFT" --> J["Banner âmbar: Recarregar rascunho (re-monta o editor)"]
    I -- "409 PUBLISH_IN_PROGRESS" --> K["Banner âmbar: Atualizar status"]
    I -- "409 PUBLISH_BRANCH_CONFLICT" --> L["Banner âmbar: Republicar do zero (desabilitado até o backend expor reset)"]
    I -- "422 ASTRO_CHECK_FAILED" --> M["Banner de erro com a saída do astro check"]
    I -- "502 / 503" --> N["Banner de erro com mensagem acionável + Tentar de novo"]
    O["Sessão expira / 401"] --> P["Limpa sessão e volta ao /login com 'Sessão encerrada. Faça login novamente para continuar.'"]
```

- **Caminho feliz:** login → *Meus Rascunhos* → `+ Novo Conteúdo` (tipo escolhido na própria tela, tipo
  fica fixo após o 1º save) → escrever (aba 1) → metadados (aba 2) → **Salvar** (manual, sem autosave) →
  **Enviar para revisão** → revisor abre a *Fila de Revisão* → **Publicar via PR** → link do PR → merge
  no GitHub → status *Publicado*.
- **Erros e saídas:**
  - **Validação:** resumo `role="alert"` no topo com link para cada campo; o botão de salvar **não** é
    desabilitado por validação — ele explica o que falta.
  - **Saída com alterações:** `InlineConfirm` ("Há alterações não salvas. Deseja descartar as alterações?")
    em botão, menu lateral, `Esc` e `beforeunload`.
  - **Conflito de concorrência (`409`):** banner âmbar com a ação de recuperação correspondente; nada foi
    publicado — nunca se republica o corpo velho com a versão nova.
  - **Publicação falhou (`422`/`502`/`503`):** banner **persistente** com detalhe acionável + *Tentar de novo*.
  - **Sessão expirada:** limpa sessão, redireciona para `/login` com aviso — nenhum conteúdo fica na tela.

## 2. Componentes e Design System

**Reuso obrigatório** — nenhum componente novo é necessário para este fluxo (tudo já existe).

| Elemento da tela | Componente reutilizado | Tokens | Observação |
| :--- | :--- | :--- | :--- |
| Barra de navegação | `.cms-nav-link` + `aria-current="page"` | `--accent` | `index.css:211-265` |
| Cartão de lista/bloco | `.cms-card` | `--surface-pure`, `--border-hairline`, `--shadow-card` | `index.css:109-114` |
| Campos de formulário | **`FormField`** (+ `RequiredFieldsLegend`) | `--border-control`, `--ink-muted` | `forms/FormField.tsx:73` |
| Erros de submissão | **`ValidationSummary`** | `--accent` (erro usa vermelho literal — §1.5 do DS) | `forms/ValidationSummary.tsx:35` |
| Escolhas curtas (tipo, nível, idioma) | **`SegmentedRadioGroup`** | `--accent` | `TextAnalysisEditor.tsx:1762` |
| Fonte/autores/tags | **`AutocompleteInput`** + **`TagAutocompleteField`** | — | `forms/AutocompleteInput.tsx:35` |
| Filtros da lista | **`FilterBar`** (`role="search"`) | — | `forms/FilterBar.tsx:19` |
| Confirmar descarte/exclusão | **`InlineConfirm`** | `--accent` | `forms/InlineConfirm.tsx:18` |
| Recusa editorial | **`RejectReasonPanel`** | rose (semântico literal) | `forms/RejectReasonPanel.tsx:18` |
| Carregamento de módulo pesado | **`DeferredBoundary`** | `--ink-muted` | `DeferredBoundary.tsx:27` |
| Banners de sync/publicação/skeleton | **`SiteCatalogFeedback`** (família publish) | `--accent` / vermelho / âmbar | `SiteCatalogFeedback.tsx:242-660` |
| Feedback transitório | **`ToastProvider`** (`useToast`) | — | `ToastProvider.tsx:99` |
| Histórico | **`DraftHistoryTimeline`** (`role="dialog"` + focus trap) | — | `DraftHistoryTimeline.tsx:172` |
| Botão primário | `bg-[var(--accent)]` + `text-white` | `--accent`, `--accent-hover` | `App.tsx:1343` (ver D8: `text-white` → `--on-accent`) |

- **Componente novo:** **nenhum.** Se a revisão `#15` (thread/diff/prStatus) entrar na UI, o doc irmão
  `docs/ux/revisao-editorial.md` define os novos blocos — não este.
- **Dívida de DS que este fluxo herda** (não bloqueia o fluxo): `text-white` sobre accent, cores
  semânticas literais (`red-*`, `rose-*`, `amber-*`, `sky-*`) e a paleta v2.2.1. Ver
  [`../design-system/README.md`](../design-system/README.md) §8.

## 3. Matriz de estados

Célula sempre preenchida; `N/A — motivo` onde o estado não se aplica.

| Tela / bloco | Loading | Empty | Error | Success |
| :--- | :--- | :--- | :--- | :--- |
| **1. Login** | botão vira "Entrando..." + `disabled` (`App.tsx:871`) | N/A — a tela sempre oferece os colaboradores dev | "Não foi possível entrar. Verifique sua sessão..." + botão habilitado de novo (**novo**: mensagem sob o campo, `role="alert"`) | redireciona para *Meus Rascunhos*; aviso "Sessão encerrada..." quando aplicável (`:408`) |
| **2. Meus Rascunhos** | texto "Carregando rascunhos..." (`:1520`) — **novo**: substituir por skeleton do cartão (`CatalogLoadingSkeleton`), sem layout shift | "Nenhum rascunho encontrado para os filtros atuais." + orientação "Crie um novo conteúdo acima ou abra uma cópia a partir do Acervo publicado." (`:1524-1530`) | banner de publish persistente no topo (`SyncFeedbackBanner`) + toast de falha de listagem (**novo**: retry explícito) | toast "Rascunho "X" movido para a lixeira (exclusão lógica)." / "...restaurado da lixeira." (`:693`, `:713`) |
| **2a. Paginação da lista** | botão "Carregando..." + `disabled` (`:1924-1930`) | N/A — botão só existe com `hasMore` | falha ao carregar mais: manter itens e mostrar "Não foi possível carregar mais rascunhos." + "Tentar de novo" (**novo**) | rodapé "Exibindo {n} rascunhos · ..." (`:1933`) |
| **3. Acervo publicado** | `CatalogLoadingSkeleton` na 1ª carga (`SiteCatalogFeedback.tsx:186`) | "Nenhum item publicado encontrado para os filtros selecionados." (`SiteCatalogView.tsx:468`) | `SyncErrorBanner` persistente + "Tentar de novo" (`SiteCatalogFeedback.tsx:100-130`) | `SyncSuccessBanner` transitório com a contagem real (`:59`) |
| **4. Editor — Editor & Preview** | lazy draft: `DeferredBoundary` anunciando carregamento (`DeferredBoundary.tsx:32-33`) | N/A — editor de documento sempre tem corpo (vazio = campo vazio, não "sem dados") | `ValidationSummary` + erro inline; falha de rede ao abrir: banner com "Tentar de novo" (**novo**: hoje só há toast) | "Salvo às HH:MM" (**novo**) / estado "Alterações não salvas (use Salvar ou Ctrl+Enter)" (`TextAnalysisEditor.tsx:961`) |
| **5. Editor — Ficha & Metadados** | idem acima | N/A — formulário estático | erros por campo (`aria-invalid` + `aria-describedby`) + resumo | idem acima |
| **6. Fila de Revisão** | "Carregando rascunhos..." (`:1520`) | "Nenhum rascunho na fila de revisão." + "Conteúdos enviados aparecem aqui." (**novo** — hoje a mensagem é a genérica de filtros) | banner persistente + toast | toast de publicação com link do PR |
| **7. Revisão — parecer/recusa** | botão "Recusando..." durante o `PATCH` (**novo**: hoje só `disabled`) | N/A — parecer é opcional (textarea vazio é válido) | falha ao recusar: banner persistente com "Tentar de novo" (**novo**) | toast `"X" devolvido ao escritor com ajustes.` (**novo**) + status "Ajustes solicitados" na lista |
| **8. Publicação via PR** | `PublishProgressBanner`: "Publicando… enviando conteúdo e verificando o site (pode levar até 1 min)" + barra indeterminada + contador `m:ss` + `aria-busy` (`SiteCatalogFeedback.tsx:416-446`) | N/A — ação, não lista | `PublishErrorBanner` com `message` acionável + "Tentar de novo" (`:298-346`); conflito `409` → `PublishConflictBanner` âmbar (`:561`) | `PublishSuccessBanner` com "Abrir PR #{n} no GitHub" (`:242-266`) |
| **9. Arquivos** | upload: item em progresso no card (**novo**: barra por arquivo) | "Nenhum arquivo encontrado nesta categoria." (`FilesView.tsx:337`) | erro de upload inline no card + repetir (**novo**: hoje toast) | toast "Arquivo enviado." (**novo**) |
| **10. Histórico do documento** | fallback do `DeferredBoundary` | "Nenhum evento registrado ainda para este item." (`DraftHistoryTimeline.tsx:263`) | `role="alert"` dentro do diálogo (`:258`) | N/A — leitura |

**Regra transversal:** sucesso é **transitório** (banner/toast, com o número real do resultado); erro é
**persistente** com ação; operação em andamento desabilita o gatilho + `aria-busy`. Nunca `%` falso no publish.

## 4. Microcopy

Texto final em pt-BR. `código` = já existe (não alterar sem mudar o código); `novo` = a implementar.

| Elemento | Texto | Observação |
| :--- | :--- | :--- |
| Título — login | **Entrar no CMS** | `novo` (hoje: "Entrar no CMS (Modo Desenvolvimento)" — jargão interno visível; manter o parêntese só em `DEV`) |
| Ajuda — login | Faça login com um colaborador cadastrado para acessar o painel editorial. | código `App.tsx:831` |
| Botão — login | Entrar / Entrando... | código `:871` |
| Erro — sessão expirada | Sessão encerrada. Faça login novamente para continuar. | código `:408` |
| Títulos de seção | Meus Rascunhos · Fila de Revisão | código `:1330` |
| Subtítulo — Rascunhos | Rascunhos salvos no estúdio antes de seguir para revisão e publicação no GitHub. | código `:1336` |
| Subtítulo — Revisão | Conteúdos enviados por escritores aguardando revisão editorial e abertura de PR. | código `:1334` |
| Botão primário — lista | Novo Conteúdo | código `:1345` (verbo de ação + objeto) |
| Busca/filtro | Filtrar rascunhos | código `:1353` (`aria-label` do `role="search"`) |
| Contador de lista | Exibindo {n} rascunhos · há mais | código `:1933` |
| Botão — paginação | Carregar mais rascunhos / Carregando... | código `:1930` |
| Ação de linha — enviar | Enviar para revisão | código `:1770` (`aria-label`: "Enviar {título} para revisão") |
| Ação de linha — publicar | Publicar via PR / Atualizar PR / Publicando… | código `:1793`, `lib/editorial-status.ts:57`, `:1801` |
| Ação de linha — recusar | Recusar / Solicitar ajustes | código `:1811` (`aria-label`: "Recusar {título}") |
| Abas do documento | Editor & Preview · Ficha & Metadados | código `TextAnalysisEditor.tsx:226-227` |
| Botão salvar | Salvar rascunho (novo) · Salvar (existente) · Salvando... | código `:1421`, `:876`; tooltip "Salvar alterações (Ctrl+Enter)" `:1415` |
| Estado de salvamento | Alterações não salvas (use Salvar ou Ctrl+Enter) | código `:961` |
| Confirmação de descarte | Há alterações não salvas. Deseja descartar as alterações? | código `:1556` |
| Confirmação de descarte (contexto) | Se sair agora para "{destino}", as alterações não salvas serão descartadas. | código `:1559` |
| Botões do descarte | Descartar alterações e sair · Descartar alterações e fechar · Cancelar | código `:1569-1570` |
| Título do painel de recusa | Recusar e devolver ao escritor para ajustes | código `TextAnalysisEditor.tsx:1591` |
| Label do motivo | Motivo da recusa / orientações para o escritor (opcional) | código `RejectReasonPanel.tsx:62` |
| Placeholder do motivo | Descreva o que precisa ser ajustado (ex.: fonte, referências, revisão ortográfica ou termos do glossário)... | código `RejectReasonPanel.tsx:46` |
| Botão de recusa | Recusar | código `TextAnalysisEditor.tsx:1492` |
| Orientação pós-recusa | Realize as correções necessárias e clique em Enviar para revisão | código `:1640` |
| Publicação em andamento | Publicando… enviando conteúdo e verificando o site (pode levar até 1 min) | código `SiteCatalogFeedback.tsx:441` |
| Publicação concluída | Abrir PR #{n} no GitHub | código `:266` |
| Conflito de publicação | Outra pessoa alterou este rascunho ({autor} às {data}). Recarregue para ver a versão atual antes de publicar. | código (derivado por `describePublishConflictContent`) `:494` |
| Ação de conflito | Recarregar rascunho · Atualizar status · Republicar do zero | código `:561+` |
| Somente leitura — PR aberto | Em PR — aguardando merge no GitHub. O conteúdo já saiu do estúdio; para alterá-lo, crie uma nova revisão. | código `lib/editorial-status.ts:65-68` |
| Somente leitura — publicado | Publicado — conteúdo já incorporado ao site. Não é possível editar o publicado; crie uma nova revisão para alterar. | código `:69-72` |
| Vazio — lista | Nenhum rascunho encontrado para os filtros atuais. | código `:1524` |
| Ajuda do vazio — lista | Crie um novo conteúdo acima ou abra uma cópia a partir do Acervo publicado. | código `:1527` |
| Vazio — fila de revisão | Nenhum rascunho na fila de revisão. | **novo** |
| Ajuda do vazio — revisão | Conteúdos enviados para revisão aparecem aqui. | **novo** |
| Vazio — acervo | Nenhum item publicado encontrado para os filtros selecionados. | código `SiteCatalogView.tsx:468` |
| Vazio — arquivos | Nenhum arquivo encontrado nesta categoria. | código `FilesView.tsx:337` |
| Vazio — histórico | Nenhum evento registrado ainda para este item. | código `DraftHistoryTimeline.tsx:263` |
| Erro de rede (padrão) | Não foi possível concluir a operação. Verifique sua conexão e tente de novo. | **novo** (ação: "Tentar de novo") |
| Erro de validação (padrão) | Revise os campos destacados para salvar. | **novo** (nunca expor chave de schema: `fonte_url` → "URL da Fonte") |
| Toast — envio | "{título}" enviado para revisão. | código `App.tsx:1772` |

**Tom:** direto, segunda pessoa, sem jargão interno (`schema`, `payload`, `409`) e sem parênteses técnicos na
cara do escritor. Números sempre no texto do feedback (quantos itens, qual PR) — nunca "Alguns itens".

## 5. Acessibilidade — WCAG 2.2 AA

- **Foco:** ao entrar na lista, o foco fica no `h2` da seção; ao abrir o editor, no primeiro campo
  (não no topo do documento); ao abrir diálogo/overlay, o foco entra no container (`tabIndex={-1}`) e fica
  preso (`useFocusTrap`, `DraftHistoryTimeline.tsx:130`). Ao fechar, **volta ao gatilho**.
- **Teclado / `Esc` (cadeia completa):** lista aberta de autocomplete → helper do `RichMdxEditor` →
  popover do `MdxPreview` → `InlineConfirm`/`RejectReasonPanel` → diálogo de histórico → editor (abre
  confirmação de descarte ou volta à listagem). Autoridade:
  [`../padroes-componentes-e-decisoes.md`](../padroes-componentes-e-decisoes.md) §2.4.
  `Ctrl+Enter` salva (equivalente ao botão); `Enter`/`Espaço` ativam nós do grafo; `Backspace` em
  `TagAutocompleteField` vazio **não** remove chip.
- **ARIA obrigatório por bloco:**

| Bloco | Atributos |
| :--- | :--- |
| Campos | `<label>` associado + `aria-describedby` (hint/erro) + `aria-invalid` só quando inválido |
| Resumo de erros | `role="alert"`, foco no resumo ao submeter inválido |
| Banners de sucesso | `role="status"` + `aria-live="polite"` (transitório) |
| Banners de erro/conflito | `role="alert"` (persistente, não sai sozinho) |
| Publish em andamento | `role="status"` + `aria-live="polite"` + `aria-busy="true"` |
| Filtro | `role="search"` + `aria-label` + contador em `aria-live="polite"` |
| Diálogo de histórico | `role="dialog"` + `aria-modal="true"` + `aria-labelledby` |
| Navegação | `<nav>` + `aria-current="page"` no item ativo |
| Toasts | região `role="region"` + live region oculta (`polite`) |

- **Contraste:** pares usados neste fluxo (tabela completa em
  [`../design-system/README.md`](../design-system/README.md) §7.1): `--ink` 16,30:1 · `--ink-secondary`
  10,50:1 · `--ink-muted` 5,84:1 (piso de texto) · `--accent` 5,42:1 · branco sobre `--accent` 5,84:1 ·
  borda de controle 3,77:1. **Cores de estado** (vermelho/âmbar/verde/sky) são Tailwind literal —
  contraste validado por tela no e2e, com ícone + texto sempre (nunca cor sozinha).
- **Movimento:** todas as transições respeitam `prefers-reduced-motion`; a barra do publish vira
  estática e cheia (`index.css:396-400`); spinners usam `motion-reduce:animate-none`.
- **Critérios AA afetados:** 1.4.3 (contraste) · 1.4.11 (borda de controle) · 2.1.1 (teclado) ·
  2.4.3 (ordem de foco) · 2.4.7 (foco visível) · 3.3.1 (erro identificado) · 3.3.2 (rótulos) ·
  3.3.3 (sugestão de correção) · 4.1.2 (nome/papel/valor) · 4.1.3 (status).

## 6. Responsividade

| Breakpoint | Comportamento | Alvo de toque |
| :--- | :--- | :--- |
| 320–639px | Lista em coluna única; ações da linha quebram para a 2ª linha (`flex-wrap`); editor **sem** split view (preview abaixo do corpo, `lg:grid-cols-2` desativado em `TextAnalysisEditor.tsx:1792`); navegação superior rola horizontalmente (**novo**: hoje pode espremer — validar em 320px) | ≥ 44px (`@media (pointer: coarse)`, `index.css:198-206`) |
| 640–1023px | Duas colunas em blocos curtos (`sm:grid-cols-2` no seletor de tipo, `TextAnalysisEditor.tsx:1758`); editor ainda em coluna única | ≥ 44px |
| ≥ 1024px | **Split view 50/50** editor ↔ preview (`lg:grid-cols-2`, `:1792`, `:2614`); lista com ações inline na mesma linha | ponteiro fino (24px mínimo) |
| Zoom 200% / reflow 320px | Sem rolagem horizontal na lista e nos formulários; o preview do editor pode rolar internamente (não o body) | — |

> O CMS é usado majoritariamente em desktop (escritor/revisor no computador), mas o fluxo de **revisão**
> acontece em trânsito — por isso a lista e o parecer precisam funcionar em 320px.

## 7. Riscos e decisões abertas (PO)

| # | Risco / decisão | Impacto | Proposta / dono |
| :-: | :--- | :--- | :--- |
| U1 | **Ratificação do retro-UX**: este doc descreve o implementado; aprovar como referência oficial do fluxo | alto | PO aprova no **GATE 1** |
| U2 | **Empty state da Fila de Revisão** é a mensagem genérica de filtros — o revisor não sabe se a fila está vazia ou se o filtro esconde itens | médio | `@dev` implementa o texto da §4 (dono: `@ui-ux` especifica) |
| U3 | **Loading da lista** é texto solto, não skeleton — há salto de layout e a página "pula" ao carregar | médio | `@dev` troca por skeleton (`CatalogLoadingSkeleton`) — §3 |
| U4 | **Publish sem retry automático**: `502/503` exige clique em "Tentar de novo"; com 30–90s de espera o usuário pode achar que travou | médio | Manter manual (é decisão do ADR-0009/0010) e melhorar o copy do contador; **PO decide** se quer backoff automático |
| U5 | **Recusa sem confirmação**: hoje "Recusar" envia o parecer e muda o status direto; recusa acidental devolve trabalho ao escritor | alto | **PO decide**: adicionar passo de confirmação (aumenta cliques) ou manter 1 clique com "Desfazer" no toast |
| U6 | **Revisão `#15` na UI** (thread/diff/status PR-CI) muda a tela 6/7 | alto | Fora deste doc: `docs/ux/revisao-editorial.md` (card irmão). Este doc continua válido para o fluxo de lista/publish |
| U7 | **Mobile da navegação**: 6 itens + versão no topo não cabem em 320px sem rolagem | baixo | `@dev` valida; se necessário, menu colapsado (decisão de DS, exige entrada no inventário) |
| U8 | **Sessão expirada no meio do publish** deixa o PR em estado ambíguo para o usuário | médio | `@dev` verifica: após `401`, o retorno ao `/login` deve preservar a intenção (voltar à lista) — sem dado perdido |
