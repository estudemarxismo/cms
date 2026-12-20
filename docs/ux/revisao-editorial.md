---
feature: revisao-editorial
status: draft
issue: "#15"
spec: docs/specs/revisao-editorial-e-diff.md
telas:
  - fila-revisao
  - revisao-workspace
  - revisao-previa
  - revisao-comparacao
  - revisao-checklist
  - revisao-thread
  - revisao-pr-status
  - revisao-aprovacao
data: 20/12/2026
---

# UX — Revisão editorial (`#15`: prévia · comparação · checklist · thread · PR/CI)

> **Status do documento:** `draft` — especificação de UX para a **tela** da `#15`, que **ainda não existe**.
> O **backend está em produção** (`ae06b16`): thread com resolução, diff determinístico e `prStatus`/`ciStatus`
> no `Draft`. Este documento é o que o `@dev` segue quando a FE entrar na fila — **texto, estado e foco saem
> daqui**, nada é inventado na implementação.

## 0. Contexto · Issue · spec · telas afetadas

- **Issue:** `#15` (Fase 3.4 — revisão editorial dentro do CMS).
- **Spec:** `docs/specs/revisao-editorial-e-diff.md` — `risco_provisorio: alto` / `risco_efetivo: alto` ·
  `contrato: 1.3.0` · ADRs `0017` (thread/diff), `0014` (publicação via PR), `0010` (concorrência).
  A spec declara explicitamente fora de escopo “a **tela** de revisão (FE da `#15`): layout, ‘Comparação’,
  ‘1 clique’ — `docs/ux/` quando entrar”. **Este é esse documento.**
- **Contrato consumido** (nada aqui pede campo novo):
  - `GET /api/drafts/:id` → `{ draft, comments[] }` (`apps/api/src/routes/drafts.ts:621-641`)
  - `POST /api/drafts/:id/comments` → `201 { comment }` (`:1469`)
  - `POST /api/drafts/:id/comments/:commentId/resolve` → `200 { comment }` (`:1588`)
  - `GET /api/drafts/:id/diff` → `DraftDiff` (`:1663`; `DraftDiffSchema` em
    `estudemarxismo/schemas` `src/api-contracts.ts:312-332`)
  - `POST /api/drafts/:id/publish` → `{ pr }` (`apps/api/src/routes/publish.ts:833`)
  - `POST /api/drafts/:id/sync-pr` → sincroniza o merge (`apps/api/src/routes/publish.ts:1104`)
  - `POST /api/drafts/:id/validate-graph` → `GraphIntegrityReport` (`apps/api/src/routes/drafts.ts:689`;
    `apps/api/src/services/graph-integrity.ts:80-87`)
- **Design System:** [`../design-system/README.md`](../design-system/README.md).
- **Papéis / personas:**

| Papel | O que faz nesta tela | Permissão |
| :--- | :--- | :--- |
| **Revisor** (`reviewer`) | abre a Fila, lê prévia/comparação, comenta, resolve, **aprova em 1 clique** (abre o PR) ou solicita ajustes | `permissions.canReview` (`App.tsx:971`) |
| **Webmaster** (`webmaster`) | idem revisor; é o dono da publicação estrutural (outra tela) | idem |
| **Escritor** (`writer`) | **não** usa esta tela: vê o parecer no editor e responde comentários no próprio rascunho | sem acesso à Fila |
| **Público do site** | nunca vê a thread (spec R15) | — |

### 0.1 Telas / blocos afetados

| # | Tela / bloco | Rota / âncora | Componente | Ref |
| :-: | :--- | :--- | :--- | :--- |
| 1 | Fila de Revisão (porta de entrada) | seção `review` | lista existente (mesma de *Rascunhos*) | `apps/web/src/App.tsx:1330-1337`, `:1531-1913` |
| 2 | Ação “Revisar” na linha | linha da fila | botão novo ao lado de “Publicar via PR” | `App.tsx:1785-1805` (padrão de ação de linha) |
| 3 | **Workspace de revisão** | substitui a lista | `ReviewWorkspace` (novo) | **novo** |
| 4 | Cabeçalho do workspace | topo | título + selo de status + autor + ações | **novo** |
| 5 | Aba **Prévia** | aba 1 | preview de conteúdo existente (`MdxPreview` / `StructureEditor` em modo leitura) | `apps/web/src/components/MdxPreview.tsx` |
| 6 | Aba **Comparação** | aba 2 | `DiffView` (novo) consumindo `GET /diff` | **novo** |
| 7 | Aba **Checklist** | aba 3 | `ChecklistPanel` (novo) sobre `ValidationSummary` + `validate-graph` | **novo** |
| 8 | **Thread** (painel lateral / aba no mobile) | direita | `ReviewThread` + `CommentComposer` (novos) | **novo** |
| 9 | Status PR/CI | cabeçalho | `PrStatusCard` (novo) + `Atualizar status` | **novo** |
| 10 | Aprovação 1 clique | cabeçalho | botão `Aprovar e abrir PR` (reusa `PublishProgressBanner`/`PublishFeedbackBanner`) | `components/SiteCatalogFeedback.tsx:242-660` |
| 11 | Solicitar ajustes | cabeçalho | `RejectReasonPanel` | `components/forms/RejectReasonPanel.tsx` |

### 0.2 O que já existe na UI (e o que falta)

- **Existe:** fila filtrada por `in_review` (`App.tsx:130`), parecer mais recente na linha (`:1662-1684`),
  histórico de pareceres em `<details>` no editor (`TextAnalysisEditor.tsx:1673-1696`), recusa com motivo
  (`RejectReasonPanel`), publicação via PR com progresso/erro/conflito (`:1725-1739`).
- **Falta (esta spec):** o cliente **não** expõe `comments` (o `GET /:id` já devolve, `lib/api.ts:554-555`),
  `POST /comments`, `resolve`, `GET /diff`, `validate-graph` nem `sync-pr` — **não há método em `lib/api.ts`**.
  Não há aba de comparação, checklist, thread nem leitura de `prStatus`/`ciStatus` (hoje a UI só mostra
  `prUrl`/`prNumber` na linha, `App.tsx:1637-1650`).

## 1. Fluxo do usuário

### 1.1 Caminho principal (revisor → decide → PR)

```mermaid
flowchart TD
    A["Login (revisor/webmaster)"] --> B["Nav: Revisão — Fila de Revisão (App.tsx:971)"]
    B --> C["Linha do rascunho: selo 'Em revisão' + parecer anterior (se houver)"]
    C --> D["Botão 'Revisar' (novo) — abre o Workspace"]
    D --> E["Workspace: cabeçalho + status PR/CI + 3 abas"]
    E --> F["Aba Prévia: lê o conteúdo renderizado"]
    E --> G["Aba Comparação: vê o que mudou vs. publicado"]
    E --> H["Aba Checklist: obrigatórios, direitos autorais, grafo, comentários abertos"]
    H --> I{"Há bloqueio?"}
    I -- "sim" --> J["Item vermelho + link para o campo; 'Aprovar' desabilitado com o motivo escrito"]
    J --> K["Solicitar ajustes (obrigatório) ou corrigir no editor"]
    I -- "não" --> L["Thread: comenta / responde / resolve"]
    L --> M["Aprovar e abrir PR (1 clique)"]
    M --> N["Barra de progresso indeterminada ('Publicando… 30–90 s')"]
    N -- "ok" --> O["Banner verde: PR #N + Ver Pull Request · status vira 'PR aberto'"]
    N -- "erro" --> P["Banner vermelho: mensagem da API + detalhes + 'Tentar de novo'"]
    O --> Q["Merge no GitHub (fora do CMS)"]
    Q --> R["Webhook atualiza prStatus=merged / ciStatus=success → status 'Publicado'"]
```

- **Caminho feliz (passos objetivos):** Fila → **Revisar** → Prévia (leitura) → Comparação (o que mudou) →
  Checklist (tudo verde) → (comentários, se necessário) → **Aprovar e abrir PR** → link do PR → merge no
  GitHub. Nenhum modal no caminho.
- **Por que 1 clique é seguro:** o *gate* é a aba **Checklist** (não um diálogo de confirmação). O botão
  fica **desabilitado com o motivo escrito** quando há bloqueio — o usuário nunca descobre o impedimento
  depois de clicar.

### 1.2 Caminhos de erro (cada um com saída)

```mermaid
flowchart LR
    A["Abrir workspace"] --> B{"GET /drafts/:id"}
    B -- "404 DRAFT_NOT_FOUND" --> C["Estado 'Rascunho não encontrado' + botão 'Voltar para a fila'"]
    B -- "403 FORBIDDEN_DRAFT" --> D["'Acesso negado a este rascunho.' + Voltar"]
    B -- "rede/5xx" --> E["role=alert + 'Tentar de novo'"]

    F["Comentar"] --> G{"POST /comments"}
    G -- "400 VALIDATION_ERROR" --> H["Erro sob o campo ('O comentário não pode ser vazio.') — texto preservado"]
    G -- "400 INVALID_PARENT_COMMENT" --> I["'O comentário-pai não existe neste rascunho.' + recarrega a thread"]
    G -- "403" --> J["'Acesso negado a este rascunho.'"]
    G -- "ok" --> K["Comentário entra na thread + foco no novo comentário"]

    L["Resolver"] --> M{"POST /resolve"}
    M -- "404 COMMENT_NOT_FOUND" --> N["Recarrega a thread e avisa 'Comentário não encontrado neste rascunho.'"]
    M -- "403 FORBIDDEN_COMMENT_RESOLVE" --> O["'Sem permissão para resolver comentários deste rascunho.'"]
    M -- "ok (idempotente)" --> P["Selo 'Resolvido' + foco no próximo comentário aberto"]

    Q["Aprovar"] --> R{"POST /publish"}
    R -- "409 STALE_DRAFT" --> S["Banner âmbar: 'Recarregar rascunho' (re-monta com a versão atual)"]
    R -- "409 PUBLISH_IN_PROGRESS" --> T["Banner âmbar: 'Atualizar status'"]
    R -- "422 ASTRO_CHECK_FAILED" --> U["Banner vermelho com a saída do astro check"]
    R -- "503 PUBLISHER_NOT_CONFIGURED" --> V["Mensagem + runbook do GitHub App"]
    R -- "ok" --> W["Banner verde + link do PR"]

    X["Comparação"] --> Y{"GET /diff"}
    Y -- "erro" --> Z["role=alert no painel + 'Tentar de novo' (não bloqueia as outras abas)"]
```

- **Regra de contenção:** falha em **uma aba** não derruba o workspace: Prévia, Comparação, Checklist e
  Thread têm ciclo próprio (`loading | ready | error`) — igual aos painéis do Webmaster.
- **Nada é perdido:** texto do comentário e do motivo de recusa **nunca** são limpos por erro de rede.

## 2. Componentes e Design System

| Elemento | Componente reutilizado | Tokens / classes | Observação |
| :--- | :--- | :--- | :--- |
| Porta de entrada | lista + `FilterBar` existentes | `cms-card`, `cms-input` | **não** criar lista nova: a fila já é a lista filtrada |
| Abas | padrão de `role="tablist"` já usado no editor | `--accent`, `--accent-soft` | `TextAnalysisEditor.tsx:1312-1330` (`aria-selected`), `:1182-1184` (`ArrowRight`/`ArrowLeft`) |
| Painel de aba | `role="tabpanel"` + `aria-labelledby` | — | `TextAnalysisEditor.tsx:1755`, `:1847` |
| Prévia | `MdxPreview` / `StructureEditor` (leitura) | `--font-serif` (`cms-richtext-content`) | mesma renderização do site |
| Comparação — campos | `<dl>`/tabela com `before`/`after` | `--surface-subtle`, `--ink-muted` | não reusar `ValidationSummary` (é erro, não diff) |
| Comparação — linhas | lista de linhas com prefixo `+ (−) (=)` | `emerald`/`rose` tints + `--ink-muted` | **nunca só cor** (§5) |
| Checklist | `ValidationSummary` (blocos de bloqueio) + lista de checagem | `role="alert"` no resumo | `forms/ValidationSummary.tsx:35` |
| Thread | `<ol>` de comentários + `<details>` para resolvidos | `--surface-card`, `--border-hairline` | histórico já existe em `<details>` (`TextAnalysisEditor.tsx:1673`) |
| Composer | `FormField` + `<textarea>` + botão primário | `cms-input`, `--accent` | `Ctrl/Cmd+Enter` envia (`isPrimaryActionShortcut`) |
| Confirmações | `InlineConfirm` (`layout="banner"`) | `--red`/`--amber` | `forms/InlineConfirm.tsx:54-103` |
| Solicitar ajustes | `RejectReasonPanel` | `--rose` tints | `forms/RejectReasonPanel.tsx` |
| Progresso do publish | `PublishProgressBanner` / `PublishFeedbackBanner` / `PublishConflictBanner` | `--font-mono` no contador | `SiteCatalogFeedback.tsx:242-660` — **reusar, não recriar** |
| Erro de carga de módulo | `DeferredBoundary` | `cms-card` | `DeferredBoundary.tsx:27` |
| Toasts | `useToast()` | `aria-live="polite"` | `ToastProvider.tsx:138` |
| **Workspace (novo)** | `ReviewWorkspace` — `components/review/ReviewWorkspace.tsx` | layout `max-w-[1600px]` (igual ao editor) | **novo**: a tela não existe |
| **Diff (novo)** | `DiffView` — `components/review/DiffView.tsx` | ver acima | **novo**: é o único consumidor de `DraftDiff` |
| **Thread (novo)** | `ReviewThread` + `CommentComposer` | ver acima | **novo**: thread com âncora e resolução |
| **Checklist (novo)** | `ChecklistPanel` | ver acima | **novo**: agrega 4 checagens e define o *gate* do botão |
| **PR/CI (novo)** | `PrStatusCard` | `sky`/`emerald`/`rose` tints | **novo**: hoje a UI não lê `prStatus`/`ciStatus` |
| **Selo de status** | `WorkflowStatusBadge` (criado em `docs/ux/area-webmaster.md` §2) | `App.tsx:162-169` | **reusar** — não duplicar o mapa de cores |

- **Componente novo:** `ReviewWorkspace`, `DiffView`, `ReviewThread`, `CommentComposer`, `ChecklistPanel`,
  `PrStatusCard` (6, todos exclusivos desta tela). Fora esses, **zero** componente novo — e
  `WorkflowStatusBadge` vem do doc do Webmaster, não é recriado aqui.
- **Tokens:** cores de estado **não** existem no DS (§1.5, gap declarado). Até virarem token, usar os pares
  `sky-50/900`, `emerald-50/900`, `rose-50/900`, `amber-50/900` **com contraste medido** (§5) e registrar.

## 3. Matriz de estados (tela/bloco × Loading · Empty · Error · Success)

| Tela / bloco | Loading | Empty | Error | Success |
| :--- | :--- | :--- | :--- | :--- |
| **Fila de Revisão** (lista) | “Carregando rascunhos…” (`App.tsx:1519-1520`) — **evoluir** para 3 skeletons de linha (sem shift) | **novo** — “Nenhum conteúdo aguardando revisão.” + “Quando um escritor enviar um material, ele aparece aqui.” (sem CTA: o revisor não cria conteúdo) | `dashboardError` `role="alert"` (`:1477-1484`) + ação “Tentar de novo” | `N/A` — a fila não tem ação de sucesso própria |
| **Abrir workspace** | `DeferredBoundary` “Carregando a revisão…” (`:1180` padrão) | `N/A` — sempre há um rascunho | “Rascunho não encontrado.” / “Acesso negado a este rascunho.” + **Voltar para a fila** | `N/A` |
| **Cabeçalho do workspace** | herda o load do workspace | `N/A` | herda | selo de status + autor + última revisão (`draft.reviewerName`) |
| **Aba Prévia** | spinner do boundary do preview + `aria-busy` | `N/A` — conteúdo vazio é conteúdo (MDX vazio renderiza “Sem conteúdo no corpo ainda.”) | erro de render do MDX → `role="alert"` + “Abrir no editor” | `N/A` — leitura |
| **Aba Comparação** | skeleton de 3 linhas (não spinner solto) | **dois vazios distintos:** (a) `hasBase=false` → “Este conteúdo ainda não tem versão publicada — tudo aqui é novo.” (**mostra** as linhas `added`, não esconde); (b) `summary.fieldsChanged = 0` e `linesAdded/Removed = 0` → “Sem diferenças em relação à versão publicada.” | `role="alert"` + “Tentar de novo” (só nesta aba) | resumo “3 campos alterados · +12 linhas · −4 linhas” |
| **Aba Checklist** | 4 itens em estado “verificando…” com `aria-busy`, resolvidos em paralelo | `N/A` — sempre há 4 itens | item com erro de verificação → “Não foi possível verificar o grafo.” + “Verificar de novo” (item, não a aba) | 4 itens verdes + “Tudo pronto para publicar.” |
| **Thread** | “Carregando comentários…” (`role="status"`) | **novo** — “Nenhum comentário ainda.” + “Deixe a primeira observação para o escritor.” + composer em foco | `role="alert"` + “Tentar de novo”; erro de envio preserva o texto | novo comentário entra na lista com `aria-live="polite"`; toast “Comentário publicado.” |
| **Resolver comentário** | botão “Resolver” com spinner + `aria-busy` na linha | `N/A` | “Comentário não encontrado neste rascunho.” (recarrega a thread) | selo “Resolvido por {nome} em {data}” + foco no próximo aberto |
| **Status PR/CI** | skeleton de 2 linhas até `draft` carregar | **novo** — sem PR: “Nenhum PR aberto para este rascunho.” (é o normal em `in_review`) | “Não foi possível ler o status do PR.” + “Atualizar status” | badges `PR aberto #N` + `CI: …` + link “Ver no GitHub” |
| **Aprovar e abrir PR** | botão `disabled` + `Loader2` + “Publicando…” + `PublishProgressBanner` (contador) | `N/A` | banner vermelho/âmbar com ação de recuperação (§1.2) | banner verde + “Ver Pull Request” + status vira `PR aberto` |
| **Solicitar ajustes** | botão do painel `disabled` durante o envio | `N/A` | erro inline (`actionError`) + texto do motivo preservado | toast “{título} devolvido ao escritor…” + fecha o workspace (volta à fila) |

### 3.1 Regras do *gate* de aprovação (o que habilita o botão)

| # | Checagem | Fonte | Bloqueia? | Como sai do bloqueio |
| :-: | :--- | :--- | :-- | :--- |
| C1 | Campos obrigatórios do tipo + `revisao_direitos_autorais` | `validateSiteContentPayload` (client, `@estudemarxismo/shared`) | **sim** | link “Abrir ficha e metadados” (aba do editor) |
| C2 | Grafo de conhecimento (`ok`, `errors`) | `POST /api/drafts/:id/validate-graph` | **sim** quando `ok === false` | link “Corrigir referências” → campo indicado |
| C3 | Comentários abertos | `comments.filter(c => !c.resolvedAt)` | **não** (aviso) | “Resolver” na thread; o revisor decide |
| C4 | Diferenças desde o publicado | `summary` do diff | **não** (informativo) | — |

> **Decisão de produto (U1):** publicar **exige** C1 e C2 verdes; C3 é aviso de consciência (“2 comentários
> abertos”) e **não** bloqueia — o revisor pode aprovar com observações abertas, como no GitHub. Se o PO
> quiser C3 como bloqueio, é uma linha no `ChecklistPanel` (marcar em §7).

### 3.2 `prStatus` × `ciStatus` — rótulos honestos

O CMS **só** grava `queued` ao abrir o PR e `success`/`merged` ao mesclar; **não** há ingestão de check-runs
(spec R14; ADR-0017 §4). A UI não pode fingir tempo real.

| `prStatus` | `ciStatus` | Texto do `PrStatusCard` | Ação |
| :--- | :--- | :--- | :--- |
| `—` | `—` | `Nenhum PR aberto para este rascunho.` | — |
| `open` | `unknown` | `PR #N aberto · CI: sem informação` | `Ver no GitHub` · `Atualizar status` |
| `open` | `queued` | `PR #N aberto · CI: aguardando veredito no GitHub` | `Ver no GitHub` · `Atualizar status` |
| `open` | `in_progress` | `PR #N aberto · CI: em execução` | idem |
| `open` | `failure` | `PR #N aberto · CI: falhou` | `Ver no GitHub` (log) |
| `merged` | `success` | `PR #N mesclado · publicado` | `Ver no GitHub` |
| `closed` | qualquer | `PR #N fechado sem merge` | `Ver no GitHub` |

- Rodapé fixo do card: `O CMS atualiza o status ao abrir o PR e ao mesclar. Use “Atualizar status” para sincronizar.`
- `Atualizar status` = `POST /api/drafts/:id/sync-pr` (role `revisor`/`webmaster`), com spinner e `aria-busy`.

## 4. Microcopy (textos finais em pt-BR)

| Elemento | Texto | Observação (tom, aria) |
| :--- | :--- | :--- |
| Título do workspace | `Revisão — {título}` | `h1`/`h2` com `tabIndex={-1}` ao abrir |
| Botão de entrada (linha da fila) | `Revisar` | distinto de `Publicar via PR`, que continua na linha |
| Rótulo das abas | `Prévia` · `Comparação` · `Checklist` · `Comentários ({n} abertos)` | no mobile a 4ª aba só aparece < 1024 px |
| Cabeçalho — meta | `Por {autor} · enviado em {data} · revisão de {revisor}` | `—` quando não houver |
| Botão primário | `Aprovar e abrir PR` | ação **de 1 clique**; nunca “Publicar” (ambíguo com o site) |
| Botão secundário | `Solicitar ajustes` | abre o `RejectReasonPanel` |
| Botão terciário | `Voltar para a fila` | com guarda se houver rascunho de comentário |
| Bloqueio do primário | `Resolva os itens do checklist para aprovar.` | visível ao lado do botão desabilitado (não só `title`) |
| Checklist — títulos | `Campos obrigatórios e direitos autorais` · `Grafo de conhecimento` · `Comentários abertos` · `Alterações desde o publicado` | — |
| Checklist — status | `OK` · `Atenção` · `Bloqueio` · `Verificando…` | texto + ícone (nunca só cor) |
| Checklist — sucesso | `Tudo pronto para publicar.` | `role="status"` |
| Comparação — cabeçalho | `Rascunho × versão publicada` | subtítulo: `Comparação calculada no servidor — não é editável.` |
| Comparação — resumo | `{n} campos alterados · +{a} linhas · −{r} linhas` | `font-mono` |
| Comparação — sem base | `Este conteúdo ainda não tem versão publicada — tudo aqui é novo.` | mostra as adições |
| Comparação — sem mudanças | `Sem diferenças em relação à versão publicada.` | — |
| Diff — linha | `+ {texto}` · `− {texto}` · `= {texto}` | prefixo textual **e** `aria-label`: “linha adicionada/removida/inalterada” |
| Thread — título | `Comentários` | contador de abertos: `Comentários (2 abertos)` |
| Thread — vazio | `Nenhum comentário ainda.` + `Deixe a primeira observação para o escritor.` | CTA implícito = foco no composer |
| Composer — label | `Novo comentário` | placeholder `Escreva o que precisa mudar, com o porquê…` |
| Composer — âncora | `Vincular ao campo` (opcional) | select com `Título` · `Corpo` · `Metadados` → grava `fieldPath` |
| Composer — botão | `Comentar` | `Ctrl+Enter` envia; `Esc` cancela só com confirmação |
| Composer — validação | `O comentário não pode ser vazio.` | texto exato do schema |
| Resolver | `Resolver` / `Resolvido` | `aria-pressed`; após resolver: `Resolvido por {nome} em {data}` |
| Responder | `Responder` | abre composer filho (`parentCommentId`) |
| Recusa — título | `Recusar e devolver ao escritor para ajustes` | já existe no editor (`TextAnalysisEditor.tsx:1591`) |
| Recusa — descrição | `O material voltará ao escritor com status Ajustes solicitados e o motivo informado ficará visível no topo do editor.` | manter |
| Recusa — placeholder | `Explique o que deve ser revisado ou complementado antes do reenvio...` | manter |
| Recusa — validação | `Informe o motivo para devolver o material.` | `RejectReasonPanel` exige motivo |
| Erro de publish (genérico) | `Não foi possível publicar via Pull Request.` | + detalhes da API |
| Erro de sessão | `Sessão encerrada. Faça login novamente para continuar.` | já usado em `App.tsx:408` |
| PR/CI | ver §3.2 (textos completos) | — |
| Atualizar status | `Atualizar status` | spinner + `aria-busy` |

## 5. Acessibilidade — WCAG 2.2 AA

- **Abas (o ponto mais delicado):** `role="tablist"` com `aria-label="Seções da revisão"`; cada aba
  `role="tab"` + `id` + `aria-selected` + `aria-controls`; painéis `role="tabpanel"` + `aria-labelledby` +
  `tabIndex={0}`. **Roving tabindex** (só a aba ativa em `Tab`) e `←`/`→`/`Home`/`End` para navegar —
  exatamente o padrão já implementado em `TextAnalysisEditor.tsx:1182-1184` e `:1312-1330`.
- **Foco:** ao abrir o workspace, foco no `h1` (`tabIndex={-1}`); ao voltar, foco na linha de origem da
  fila (guardar `id`). Trocar de aba **não** move o foco para o painel (comportamento padrão APG);
  `Tab` a partir da aba entra no painel.
- **Thread:** `<ol>` de comentários raiz, `<ol>` aninhada para respostas; novo comentário anunciado por
  `aria-live="polite"` (região montada antes do texto, não recriada); “Resolver” é `aria-pressed`;
  após resolver, o foco vai para o **próximo comentário aberto** ou, se não houver, para o composer.
  Resolvidos ficam em `<details>` com `<summary>` (padrão já usado em `TextAnalysisEditor.tsx:1673-1680`).
- **Comparação:** o diff **não pode** depender de cor: prefixo `+`/`−`/`=` no texto **e** `aria-label` por
  linha (`linha adicionada`, `linha removida`, `linha inalterada`). A lista é `role="region"` +
  `aria-label="Diferenças do corpo do texto"` + `tabIndex={0}` para rolagem por teclado.
  Blocos de campo antes/depois usam `<dl>` (`<dt>` = rótulo do campo).
- **Checklist:** cada item é um `<li>` com texto de estado (`OK`/`Atenção`/`Bloqueio`) — **nunca** só o
  ícone; o resumo de bloqueio usa `role="alert"`; o botão desabilitado tem o motivo em texto **visível**
  (não apenas `title`) e `aria-describedby` apontando para esse texto.
- **PR/CI:** badges com texto completo (não abreviar “CI” sem o estado); link do PR com
  `aria-label="Abrir Pull Request #N no GitHub (nova aba)"`.
- **Teclado:** `Esc` — hierarquia do DS §6.1: (1) `RejectReasonPanel`/`InlineConfirm` abertos → cancela;
  (2) composer com texto → confirma descarte; (3) composer vazio → fecha o composer; (4) nada aberto →
  `Esc` **não** fecha o workspace (evita perder contexto). `Ctrl/Cmd+Enter` envia o comentário.
  Nenhum atalho global novo.
- **Live regions:** `aria-live="polite"` na thread e no resultado do publish; **não** duplicar com toast
  simultâneo do mesmo evento (escolher um: banner para resultado persistente, toast para ação por item).
- **Contraste:** `--ink` 16,30:1 / `--ink-secondary` 10,50:1 / `--ink-muted` 5,84:1 sobre `--bg-paper`
  (DS §7.1). Badges de estado usam tint + texto escuro da mesma família; **medir** os pares antes do gate
  (`sky-50/900`, `emerald-50/900`, `rose-50/900`, `amber-50/900`) e registrar no DS (U4). Linhas de diff
  `emerald-50`/`rose-50` são **fundo** — o texto continua `--ink` (≥ 4.5:1).
- **Movimento:** `animate-spin` sempre com `motion-reduce:animate-none`; a barra do progresso de publish
  já é indeterminada e usa `motion-reduce` (`SiteCatalogFeedback.tsx`); sem transição de aba animada.
- **Critérios AA afetados:** `1.3.1` estrutura, `1.4.1` uso de cor (diff), `1.4.3` contraste, `2.1.1`
  teclado, `2.4.3` foco, `2.4.7` foco visível, `3.3.1`/`3.3.3` erros, `4.1.2` (abas, `aria-pressed`),
  `4.1.3` status. **WCAG 2.2:** `2.5.8` alvo ≥ 24 px (projeto usa ≥ 44 px no mobile) e `2.4.11`
  foco não obscurecido (cabeçalho é `sticky` — o botão de aprovar **não** pode ficar sob a barra).

## 6. Responsividade

| Breakpoint | Comportamento | Alvo de toque |
| :--- | :--- | :--- |
| 320–639 px | 1 coluna; abas viram **strip rolável** (4ª aba “Comentários”); prévia em largura total; diff com quebra de linha por linha (não rolagem horizontal) | ≥ 44 px |
| 640–1023 px | abas completas; thread como **4ª aba**; ações do cabeçalho empilhadas em 2 linhas | ≥ 44 px |
| ≥ 1024 px | 2 colunas: conteúdo (abas) à esquerda, **thread como painel lateral** fixo de 360–420 px; cabeçalho com ações à direita | ponteiro — 32 px ok |
| ≥ 1440 px | painel lateral 420 px; conteúdo com `max-w-[1600px]` (igual ao editor) | — |
| Zoom 200 % / 320 px | sem rolagem horizontal na página; o diff quebra linha; o painel lateral colapsa para a aba | — |

- **Toque:** botões de ícone (resolver, responder, ver no GitHub) precisam de área ≥ 44×44 no mobile
  (`min-h-11 min-w-11`), mantendo o ícone de 16 px.
- **Sticky:** o cabeçalho do workspace `sticky top-14` (abaixo do header do CMS) — cuidado com `2.4.11`:
  margem de rolagem (`scroll-margin-top`) nos alvos de foco.

## 7. Riscos e decisões abertas (PO)

| # | Risco / decisão | Impacto | Proposta / dono |
| :-: | :--- | :--- | :--- |
| U1 | **C3 (comentários abertos) bloqueia a aprovação?** | **médio** — muda o fluxo de trabalho do revisor | proposta: **não bloquear** (aviso). Decisão no GATE 1; `PO` |
| U2 | `lib/api.ts` **não tem** `comments`, `resolve`, `diff`, `validateGraph`, `syncPr` | **alto** — bloqueia a FE inteira | adicionar os 5 métodos tipados (`@dev`), contrato já existe no `shared` |
| U3 | **CI não é tempo real** (spec R14): só `queued` → `success` no merge | **médio** — revisor pode achar que o CI travou | textos honestos (§3.2) + `Atualizar status`; webhook de `check_run` fica para issue futura (`@arq`) |
| U4 | Cores semânticas de estado sem token no DS (§1.5) | **alto** — contraste “no olho” | medir 4 pares e criar tokens `--state-*` no DS antes do gate (`@ui-ux` + `@dev`) |
| U5 | **Thread sem paginação** (`GET /:id` devolve todos os comentários) | **baixo** — rascunhos longos podem ter dezenas | aceitar no MVP; colapsar resolvidos em `<details>` já resolve a leitura |
| U6 | Comentário **não** pode ser editado/excluído pela API (fora de escopo da spec) | **médio** — erro de digitação fica na trilha | aceitar; escrever no composer “comentários não podem ser editados” |
| U7 | Aprovação em 1 clique **sem confirmação** abre PR real | **médio** — ação com efeito externo | aceito pela tarefa; mitigação = checklist como gate + rótulo explícito + link para fechar o PR no GitHub |
| U8 | `POST /publish` leva **30–90 s** (npm ci + astro check) e não é retomável | **médio** — aba fechada perde o feedback | progresso + `Atualizar status`; `PUBLISH_IN_PROGRESS` já cobre reentrada |
| U9 | `sync-pr` exige role `revisor`/`webmaster` — escritor não sincroniza | **baixo** — coerente com a tela | manter |
| U10 | Diff cobre `title`, `payload` e `bodyMdx`, **não** mídia/anexos | **baixo** — revisor pode não ver troca de imagem | declarar no subtítulo da aba (“mídia não entra na comparação”) |
