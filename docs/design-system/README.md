---
documento: design-system
escopo: "apps/web — CMS editorial (estudemarxismo/cms)"
status: vigente
decisao_d8: "implementada (paleta v2.3.0 do site) — issue #200, PR #202, commit 0e3f8cc, v0.14.0 (24/12/2026)"
redesign_shell: "implementado (shell com sidebar + Home dashboard) — issue #198, PR #206, commit 2c03950, v0.15.0 (25/12/2026)"
fonte_da_verdade: apps/web/src/index.css
data: 20/12/2026
atualizado: 25/12/2026
mantido_por: "@ui-ux"
---

# Design System — CMS editorial (`apps/web`)

Fonte única do **design system do CMS**: tokens reais do CSS, tipografia, espaçamento, movimento,
inventário de componentes com **matriz de estados**, regras de teclado/salvamento e a decisão
**D8** (adoção da paleta v2.3.0 do portal público).

> **Regra de leitura:** este documento descreve o que está **no código hoje** (`apps/web/src/index.css`
> e `apps/web/src/components/**`), com referências `path:linha`. Se o CSS divergir daqui, **um dos dois
> está errado** e a correção é um PR de documentação ou de código — nunca um ajuste silencioso numa tela.

## 0. Escopo, precedência e como usar

| Documento | Papel | Status |
| :--- | :--- | :--- |
| **Este documento** | Tokens ↔ CSS, tipografia, espaçamento, movimento, inventário de componentes × estados, a11y, decisão D8 | **Referência principal da §2 do `docs/ux/TEMPLATE.md`** |
| [`../padroes-componentes-e-decisoes.md`](../padroes-componentes-e-decisoes.md) | Contratos de fluxo: criação preguiçosa, salvamento manual, hierarquia do `Esc`, publish via PR, shell sticky footer, publishes estruturais (§6–§8) | Vigente — **autoridade** em regra de fluxo |
| [`../auditoria-ux-formularios.md`](../auditoria-ux-formularios.md) | Pesquisa de UX de formulários + achados P0/P1/P2 da Fase 2.6 (base dos lotes de correção) | Vigente — referência de *como decidir* |
| [`../identidade-visual-estudio-modular.md`](../identidade-visual-estudio-modular.md) | Pesquisa de identidade (4 conceitos; Conceito 3 = *Estúdio Modular Git-Backed*) | Histórico — **não** é DS (sem tokens nem inventário) |
| [`../ux/README.md`](../ux/README.md) | Convenção dos documentos de UX por feature/retro-UX | Vigente |
| [`estudemarxismo-cms-redesign-hibrido-ac.figcraft`](./estudemarxismo-cms-redesign-hibrido-ac.figcraft) | Protótipo visual (FigCraft) do redesign do shell e da Home — híbrido A+C aprovado pelo PO, ref. `#198` · [ADR-0019](../adr/adr-0019-redesign-shell-sidebar-dashboard.md) | Referência visual — **o contrato é a spec** [`../specs/redesign-shell-dashboard.md`](../specs/redesign-shell-dashboard.md) |
| `apps/web/src/index.css` | **Fonte da verdade executável** dos tokens (CSS é o que o usuário vê) | Código |

**Ordem de precedência em caso de conflito:** (1) `apps/web/src/index.css` para *valor* de token;
(2) este documento para *uso* de token e inventário de componente; (3) `padroes-componentes-e-decisoes.md`
para *fluxo e teclado*; (4) ADRs para *decisão* e sua justificativa.

### Como usar na prática

1. Antes de criar qualquer elemento de UI, procure o componente na §5 (inventário) — se existe, **reuse**.
2. Antes de escrever cor, procure o token na §1 — **nunca** hex literal em `tsx` (a dívida atual está listada na §8.4).
3. Todo estado de tela que você desenhar precisa corresponder a uma linha da §5.4 (loading · empty · error · success).
4. Se precisar de um token/componente novo, siga a §9 (governança) — componente novo exige justificativa e, se for decisão global, ADR.

## 1. Tokens de cor

Declarados em `:root` (`apps/web/src/index.css:16-41`). O bloco de tokens vai de `:17` a `:39`; `color-scheme: light`
em `:40` **isola** o CMS do modo escuro do sistema (o escuro só existe no *preview* de conteúdo — §1.6).

### 1.1 Superfícies e tinta

| Token | Valor | Uso canônico | Contraste medido | Ref |
| :--- | :--- | :--- | :--- | :--- |
| `--bg-paper` | `#f2f2f0` | Fundo da aplicação (`body`) | — | `index.css:17`, uso em `:45` |
| `--surface-card` | `#fafafa` | Hover de linha de lista, superfície alternada | — | `index.css:18` |
| `--surface-pure` | `#fafafa` | Cartões (`.cms-card`) e fundo de controles (`.cms-input`) | — | `index.css:19` |
| `--surface-subtle` | `#e9e9e5` | Faixas/realces discretos | — | `index.css:20` |
| `--ink` | `#191918` | Texto primário | **15,70:1** sobre `--bg-paper` | `index.css:21` |
| `--ink-secondary` | `#585751` | Texto de apoio, ícones de ação | **6,47:1** sobre `--bg-paper` | `index.css:22` |
| `--ink-muted` | `#67665f` | Texto terciário (metadados, contadores, placeholders) | **5,14:1** sobre `--bg-paper` · **5,52:1** sobre `--surface-pure` · **4,74:1** sobre `--surface-subtle` | `index.css:23` |

> Contraste mínimo exigido (WCAG 2.2 AA): **4,5:1** texto normal · **3:1** componente de UI / texto grande.
> `--ink-muted` é o **piso** de texto: nada mais claro que ele pode carregar informação textual.

### 1.2 Ação, foco e seleção

| Token | Valor | Uso canônico | Contraste medido | Ref |
| :--- | :--- | :--- | :--- | :--- |
| `--accent` | `#9e1526` | Ação primária, link, `aria-invalid` de foco, indicador de aba ativa | **7,24:1** sobre `--bg-paper` · **7,77:1** sobre `--surface-pure` | `index.css:24` |
| `--accent-hover` | `#7a0f1c` | Hover/pressed de ação primária | — (mais escuro ⇒ mais contraste) | `index.css:25` |
| `--accent-soft` | `rgb(158 21 38 / 0.09)` | Fundo de chip, hover de ícone-ação, realce discreto | — (fundo decorativo) | `index.css:26` |
| `--on-accent` | `#faf6ef` | Texto/ícone sobre preenchimento `--accent` e sobre os destrutivos (`red-700`/`rose-700`/`emerald-700`) | **7,53:1** sobre `--accent` · **10,19:1** sobre `--accent-hover` | `index.css:27` |
| `accent-color` | `var(--accent)` | `<input type="checkbox/radio">` nativo | — | `index.css:47` |

**Anel de foco** (contrato único, §7.1): `outline: 2px solid var(--accent)` + `box-shadow: 0 0 0 3px rgb(158 21 38 / 0.14)`
para controles de texto (`.cms-input:focus-visible`, `index.css:139-143`). Nunca remover `outline` sem
substituto visível ≥ 3:1 contra as duas superfícies adjacentes.

### 1.3 Bordas

| Token | Valor | Uso canônico | Contraste medido | Ref |
| :--- | :--- | :--- | :--- | :--- |
| `--border-hairline` | `#c8c8c2` | Divisores e contorno de cartão (`.cms-card`) | 1,61:1 sobre `--surface-pure` — **decorativo, nunca delimita controle** | `index.css:28`, uso `:119` |
| `--border-strong` | `#a9a9a2` | Hover de contorno de cartão/botão secundário | 2,26:1 — **decorativo** | `index.css:29` |
| `--border-control` | `#898884` | **Borda de input/select/textarea** (`.cms-input`) | **3,40:1** sobre `--surface-pure` ✅ (SC 1.4.11) · **3,17:1** sobre `--bg-paper` | `index.css:32`, uso `:127` |
| `--border-control-hover` | `#585751` | Hover de input | — (mais escuro) | `index.css:33`, uso `:136` |

> **Regra herdada de A-03** (`../auditoria-ux-formularios.md:71`): a borda de controle **é** `--border-control`,
> não `--border-hairline`. Um input com borda *hairline* reprova WCAG 1.4.11 (1,61:1). Ao criar qualquer
> controle novo, use `--border-control`.

### 1.4 Sombras (elevação)

| Token | Valor | Uso | Ref |
| :--- | :--- | :--- | :--- |
| `--shadow-card` | `0 1px 3px rgb(25 25 24 / 0.04), 0 1px 2px rgb(25 25 24 / 0.02)` | `.cms-card` | `index.css:38`, uso `:121` |
| `--shadow-popover` | `0 10px 28px rgb(25 25 24 / 0.12), 0 2px 6px rgb(25 25 24 / 0.06)` | Popover/lista flutuante | `index.css:39` |

Elevação **nunca** substitui contraste: um elemento elevado continua precisando de borda ou superfície
distinta para ser percebido (sombras de 4% são imperceptíveis em telas ruins).

### 1.5 Cores semânticas de estado — *parcial*

O D8 criou o trio de **erro** consumido pelo `.cms-input[aria-invalid]` (`--state-error`, `--state-error-strong`,
`--state-error-soft`, `index.css:35-37`). `success` / `warning` / `info` e a migração das classes literais do
Tailwind por tela seguem dívida de DS (item 13 do §8.4 — D8-R3, card próprio):

| Semântica | O que o código usa hoje | Onde (exemplos) | Token alvo (§8.4 item 13) |
| :--- | :--- | :--- | :--- |
| Erro / destrutivo | `--state-error`/`--state-error-soft`/`--state-error-strong` no `.cms-input[aria-invalid]`; `red-50`/`red-700` nos botões destrutivos (texto em `--on-accent`) | `index.css:35-37`, `:145-154`, `forms/InlineConfirm.tsx:96` | `--state-error` |
| Recusa editorial | `rose-200`/`rose-700`/`rose-50` | `forms/RejectReasonPanel.tsx:50-96` | `--state-error` (tom de recusa) |
| Atenção / conflito | `amber-200`/`amber-900` | `SiteCatalogFeedback.tsx` (`PublishConflictBanner`) | `--state-warning` |
| Informação / publish | `sky-50`/`sky-900` | `App.tsx:1794-1801` (botão Publicar via PR) | `--state-info` |
| Sucesso | `emerald-700` | banners de sync/publicação | `--state-success` |

Regra (independente do D8): **cor de estado nunca é o único sinal** — sempre ícone + texto
(WCAG 1.4.1). Isso já é a prática do `SiteCatalogFeedback` (banner com ícone e mensagem).

### 1.6 Temas do *preview* de conteúdo (isolados do `:root`)

O preview do editor (`MdxPreview.tsx:643-645`, classe `preview-theme-${theme}`) tem paleta **própria** —
ele simula o portal, não o CMS. Escopo `color-scheme: only light|dark` para não herdar o SO.

| Classe | Tokens | Ref | Alinhado ao site v2.3.0? |
| :--- | :--- | :--- | :--- |
| `.preview-theme-papel` | `--pv-bg #f2f2f0` · `--pv-surface #fafafa` · `--pv-ink #191918` · `--pv-muted #67665f` · `--pv-border #c8c8c2` · `--pv-accent #9e1526` | `index.css:73-85` | ✅ **idêntico** ao tema *Papel* do site (D8, `0e3f8cc`) |
| `.preview-theme-escuro` | `--pv-bg #100F0A` · `--pv-surface #1A1915` · `--pv-ink #F5F0EB` · `--pv-muted #A8A29A` · `--pv-border #2F2C26` · `--pv-accent #E85D75` | `index.css:87-99` | ✅ **idêntico** ao tema *Arquivo* do site |
| `.preview-theme-sepia` | `--pv-bg #fbf5e6` · `--pv-surface #f4ebd6` · `--pv-ink #2c241b` · `--pv-muted #635647` · `--pv-border #dfd3ba` · `--pv-accent #a81831` | `index.css:101-113` | ✅ **idêntico** ao tema *Sépia* do site (D8, `0e3f8cc`) |

> Os três temas espelham o site desde o D8 (`0e3f8cc`, `v0.14.0`): o revisor vê no preview o que o leitor vê.
> Pior par de texto do preview: accent do escuro `#E85D75` sobre `#100F0A` = **5,71:1** (§7.1).

## 2. Tipografia

Famílias declaradas no `@theme` do Tailwind 4 (`apps/web/src/index.css:4-9`) — o `@theme` é o que
gera as classes `font-*`; o `body` aplica `--font-sans` (`index.css:43-48`).

| Variável | Família (com fallback real) | Papel | Onde é usada | Ref |
| :--- | :--- | :--- | :--- | :--- |
| `--font-display` | `"Archivo", ui-sans-serif, system-ui, sans-serif` | Títulos de tela (`h2` de seção), nome de documento | `App.tsx:1269` (`font-display text-2xl`), `:1296` | `index.css:5` |
| `--font-serif` | `"Source Serif 4", Georgia, Cambria, "Times New Roman", serif` | **Conteúdo editorial** (corpo do texto, preview, editor rico) | `.cms-richtext-content` (`index.css:415`), `MdxPreview` | `index.css:6` |
| `--font-sans` | `"IBM Plex Sans", ui-sans-serif, system-ui, -apple-system, sans-serif` | **Interface** (labels, botões, tabelas, mensagens) | `body` (`index.css:44`) | `index.css:7` |
| `--font-mono` | `"IBM Plex Mono", ui-monospace, SFMono-Regular, Menlo, monospace` | Dados técnicos: SHA, versão, contador de tempo, caminho de arquivo | `AppVersionFooter`, `PublishProgressBanner` (`SiteCatalogFeedback.tsx:445`) | `index.css:8` |

> `--font-display` é **`Archivo`** desde a #198 (U4) — o mesmo WOFF2 OFL do portal v2.3.0, self-hosted (subset `latin`, `wght` 400–900, `wdth` 62–125%, `apps/web/src/fonts.css:3-14`), no lugar de `Fraunces`; zero chamada externa.

### Regras de uso

1. **Serif é conteúdo, sans é controle.** Texto que o escritor escreve (e o leitor lê) usa `font-serif`;
   tudo que é chrome (label, botão, filtro, aviso) usa `font-sans`. Não misture dentro do mesmo bloco.
2. **Nunca use `font-display` em `h3`/label** — display é hierarquia de tela, não de seção; repetir
   Archivo em tudo achata a hierarquia e aumenta a carga visual.
3. **Mono só para dado verificável** (SHA, versão, `m:ss`, tamanho de arquivo). Mono em prosa reduz
   legibilidade e é reservado para "isto é um valor exato".
4. **Sem `font-size` abaixo de 12px** (`text-xs`) para texto informativo; `10px` existe apenas em
   contador de notificação (`App.tsx:1067`) — é decorativo e tem `aria-label` no ancestral.
5. **Escala adotada** (utilitários Tailwind 4, `rem` = 16px): `text-xs` 12/16 · `text-sm` 14/20 ·
   `text-base` 16/24 · `text-lg` 18/28 · `text-xl` 20/28 · `text-2xl` 24/32. Não existem tamanhos
   customizados no CSS do CMS: qualquer `text-[13px]` é desvio e deve ser `text-sm`.
6. **Medida de leitura** do corpo editorial: `--font-serif` a `1.03rem`/`1.75` (`.cms-richtext-content`,
   `index.css:414-417`), largura máxima controlada pelo container (split view 50/50, §6).

## 3. Espaçamento, raio e layout

**Base:** `0.25rem` (escala nativa do Tailwind 4 — o CMS **não** redefine `spacing`; `theme(spacing)` é a fonte).
Passos usados na prática: `1` 4px · `2` 8px · `2.5` 10px · `3` 12px · `3.5` 14px · `4` 16px · `5` 20px ·
`6` 24px · `8` 32px · `10` 40px.

| Contexto | Valor | Ref |
| :--- | :--- | :--- |
| Padding interno de cartão (`.cms-card`) | **16px (`p-4`, padrão — 10×) · 24px (`p-6`, conteúdo denso — 7×)**; `p-3`/`p-5`/`p-7`/`p-8` são casos isolados (dívida) | `TextAnalysisEditor.tsx:1758` (`p-4`), `StructureDraftEditor.tsx:603` (`p-5`), `index.css:117-122` |
| Padding de lista (linha de rascunho) | `px-5 py-4` (20/16px) | `App.tsx:1557` |
| Gaps de grade de formulário | `gap-4`/`gap-5` (16/20px) | `TextAnalysisEditor.tsx:2614` |
| Separação entre seções de página | `space-y-5` (20px) | `App.tsx:1517` |
| Altura mínima de controle em toque | **2.75rem (44px)** | `index.css:206-214` (`@media (pointer: coarse)`) |

**Raio** — três degraus, sem exceção:

| Elemento | Raio | Ref |
| :--- | :--- | :--- |
| Cartão / superfície grande | `0.75rem` (12px) | `.cms-card` `index.css:118` |
| Controle (input, botão, popover de lista) | `0.5rem` (8px) | `.cms-input` `index.css:126` |
| Chip / pílula / botão-ícone pequeno | `0.375rem`–`rounded-full` | `.mdx-chip-termo` `index.css:508`, ícone-ação `App.tsx:1760` |

**Layout do shell (sticky footer)** — decisão registrada em `../padroes-componentes-e-decisoes.md` §5:
`AppShell` é `flex min-h-dvh flex-col` (`App.tsx`, `data-testid="cms-shell"`), `<main>` usa `flex-[1_0_auto]`
e `AppVersionFooter` é `shrink-0` **no fluxo** (nunca `position: fixed`). Consequência para qualquer tela nova:
o conteúdo curto (empty state) não pode deixar área morta nem empurrar o rodapé para o meio.

**Z-index:** o CMS não tem escala própria; empilhamento é local (`relative` + ordem no DOM). Diálogo
(`DraftHistoryTimeline`) e toast (`ToastProvider`) são os únicos overlays globais — ver §5.2.

## 4. Movimento

**Orçamento:** transição de interface **≤ 200ms**; nada de animação de *entrada de página*. Animar
apenas `color`, `background-color`, `border-color`, `box-shadow`, `transform`, `opacity` (nunca `width`/`top`).

| Duração | Onde | Ref |
| :--- | :--- | :--- |
| `140ms ease` | Cor/borda/sombra de controles (`.cms-input`, `.cms-*`) | `index.css:132`, `:178`, `:230` |
| `160ms ease` | Track do switch (`.cms-switch`) | `index.css:286` |
| `180ms ease-out` | Entrada de toast (`cms-toast-in`) | `index.css:371-383` |
| `180ms ease` / `160ms ease` | Chevron e `transform` do acordeão | `index.css:354`, `:358` |
| `200ms ease` | Expansão do acordeão (`block-size`) | `index.css:364` |
| `1.4s ease-in-out infinite` | Barra **indeterminada** do publish (`cms-progress-slide`) | `index.css:390-400` |

### Reduced motion — dois contratos que não podem ser quebrados

1. Tudo que é `no-preference` está dentro de `@media (prefers-reduced-motion: no-preference)`
   (`index.css:348-411`): com `reduce`, o acordeão abre sem animar e o toast aparece direto.
2. A barra indeterminada do publish, com `reduce`, vira **barra cheia e estática** (`index.css:404-408`) —
   o progresso continua comunicado por texto (`Publicando…` + contador `m:ss`), nunca só pelo movimento.
   Componentes que usam `animate-pulse`/`animate-spin` **sempre** carregam `motion-reduce:animate-none`
   (ex.: `App.tsx:1797`).

## 5. Inventário de componentes

Nível de abstração, em ordem de reuso obrigatório: **primitivo de formulário → componente de
estrutura/feedback → shell/tela**. Criar um componente novo só na falta de um que cubra o caso (§9).

### 5.1 Primitivos de formulário (11) — `apps/web/src/components/forms/`

Exportados pelo barrel `forms/index.ts` (o que o `AGENTS.md` §3.2 torna obrigatório reusar).

| # | Componente | Contrato (o que garante) | Ref |
| :-: | :--- | :--- | :--- |
| 1 | **`FormField`** | `<label>` visível + indicador `*` (`RequiredFieldsLegend`) + hint + contador + slot de ação + erro inline com `aria-invalid`/`aria-describedby`; id do erro vem de `buildDescribedBy` | `forms/FormField.tsx:26`, `:36`, `:73`, `:121-131` |
| 2 | **`ValidationSummary`** | Resumo de erros no topo, `role="alert"`, itens navegáveis via `focusFieldById` (rola e foca o campo) | `forms/ValidationSummary.tsx:19`, `:35`, `:48` |
| 3 | **`SegmentedRadioGroup`** | Escolha exclusiva 2–5 opções visíveis (`role="radiogroup"`), `aria-invalid` quando em erro | `forms/SegmentedRadioGroup.tsx:24`, `:47`, `:65` |
| 4 | **`AutocompleteInput`** | Combobox (`role="combobox"` + `listbox`/`option`), filtro sem acento/caixa, `Esc` fecha a lista, `aria-activedescendant` | `forms/AutocompleteInput.tsx:35`, `:93`, `:131-181` |
| 5 | **`TagAutocompleteField`** | Chips + combobox; `Backspace` **não** remove chip; remoção só pelo `×`; `emptyMessage` configurável | `forms/TagAutocompleteField.tsx:41`, `:52`, `:134`, `:261` |
| 6 | **`InlineConfirm`** | Confirmação de ação destrutiva; `role="alertdialog"`, `Esc` = cancelar, foco no container | `forms/InlineConfirm.tsx:18`, `:45`, `:58`, `:107` |
| 7 | **`RejectReasonPanel`** | Justificativa de recusa com `label` visível, `Esc` = cancelar, atalho de confirmação (ignora IME) | `forms/RejectReasonPanel.tsx:18`, `:34-48`, `:62` |
| 8 | **`FilterBar`** | Landmark `role="search"`, contador "Exibindo X de Y" em `aria-live`, botão limpar filtros | `forms/FilterBar.tsx:19`, `:36`, `:42`, `:55` |
| 9 | **`IsotypeBuilderField`** | Construtor do objeto ISOTYPE (união `workday`/`polarity`/`sequence`); trocar variante **substitui** o objeto | `forms/IsotypeBuilderField.tsx` (contrato em `../padroes-componentes-e-decisoes.md` §1) |
| 10 | **`QuizBuilderField`** | Quiz de etapa (2–4 alternativas, 1 correta, explicação); limites só como guarda de UX | `forms/QuizBuilderField.tsx` (idem) |
| 11 | **`AuthorsListField`** | Lista dinâmica de autores da obra (linha nome/slug + papel) | `components/AuthorsListField.tsx:152` |

> `FormField` é o **único** caminho para rótulo+erro. Placeholder **nunca** substitui `<label>`
> (achado A-04, `../auditoria-ux-formularios.md`).

### 5.2 Estrutura e feedback

| Componente | Contrato | Estados que cobre | Ref |
| :--- | :--- | :--- | :--- |
| **`DeferredBoundary`** | `React.lazy` + `Suspense` com fallback acessível (`role="status"`, `aria-live="polite"`, spinner decorativo) — **todo** módulo pesado entra por aqui | Loading | `components/DeferredBoundary.tsx:22-33` |
| **`SyncSuccessBanner`** | Banner verde **transitório** com número real do resultado | Success | `SiteCatalogFeedback.tsx:59-63` |
| **`SyncErrorBanner`** | Banner vermelho **persistente** com mensagem acionável + "Tentar de novo" (`role="alert"`) | Error | `SiteCatalogFeedback.tsx:100-130` |
| **`SyncFeedbackBanner`** | Dispatcher por `tone` (evita duplicar markup por tela) | Success/Error | `SiteCatalogFeedback.tsx:151` |
| **`CatalogLoadingSkeleton`** | Skeleton da **primeira** carga (substituiu o "Carregando…" solto) | Loading | `SiteCatalogFeedback.tsx:186` |
| **`SyncInProgressOverlay`** | Overlay leve durante sync (bloqueia duplo clique sem tirar contexto) | Loading | `SiteCatalogFeedback.tsx:211` |
| **`PublishSuccessBanner`** | Sucesso do publish com link `Abrir PR #N` | Success | `SiteCatalogFeedback.tsx:242-266` |
| **`PublishErrorBanner`** | Erro do publish com detalhe acionável + retry | Error | `SiteCatalogFeedback.tsx:298-346` |
| **`PublishProgressBanner`** | Estado `publishing`: spinner + barra indeterminada + contador `m:ss`, `role="status"`+`aria-busy` | Loading | `SiteCatalogFeedback.tsx:416-446` |
| **`PublishConflictBanner`** | Conflito `409` (STALE_DRAFT/IN_PROGRESS/BRANCH) com ações de recuperação | Error | `SiteCatalogFeedback.tsx:561`, `describePublishConflictContent` `:494` |
| **`ToastProvider`** | Fila de toast (máx. 4), `role="region"` + live region `polite`, pausa no hover/foco, erro dura 6,5s / sucesso 5s | Success/Error | `ToastProvider.tsx:99`, `:114`, `:138-143` |
| **`useFocusTrap`** | Prende `Tab`/`Shift+Tab` em diálogo e devolve foco ao gatilho | — | `lib/focus-trap.ts` (contrato em `../padroes-componentes-e-decisoes.md` §2.6) |
| **`DraftHistoryTimeline`** | Diálogo do histórico: `role="dialog"` + `aria-modal` + focus trap + `Esc` | Empty · Error | `DraftHistoryTimeline.tsx:130`, `:159`, `:175-177`, `:258`, `:263` |
| **`AppVersionFooter`** | Rodapé da sidebar (desde a #198; era o último filho do shell) com status textual (`Sistema no ar` / `Sistema indisponível` / `Verificando sistema…`) + `v<semver>` e tooltip `Versão · commit · data` | Status (`data-testid="api-status"`) | `AppVersionFooter.tsx:60`, `:82-85`, `:104`, `:127`; `../padroes-componentes-e-decisoes.md` §5 |

**Regra de ouro do feedback** (`../padroes-componentes-e-decisoes.md` §2.7, ADR-0009): sucesso =
banner **transitório** com o número real; erro = banner **persistente** com ação; operação em andamento =
botão `disabled` + `aria-busy` + spinner inline. Nunca `%` falso: o publish é um `POST` único.

### 5.3 Editores, painéis e shell

| Componente | Papel | Estados | Ref |
| :--- | :--- | :--- | :--- |
| **`DraftEditor`** | Dispatcher por `targetType` (`mdx` \| `structured` \| `unsupported`) — telas **nunca** montam editor concreto | Loading (lazy) · Error (tipo sem descritor) | `components/DraftEditor.tsx`, `lib/draft-editor-routing.ts` |
| **`TextAnalysisEditor`** | Editor de texto/análise (2 abas: *Editor & Preview*, *Ficha & Metadados*) + barra de ações + recusa + histórico | Loading · Error (validação) · Read-only (`pr_open`/`published`) · Success (save) | `TextAnalysisEditor.tsx:226-227`, `:1454`, `:1492`, `:1591` |
| **`StructureDraftEditor`** | Shell de rascunho para conteúdo estruturado (trilhas/glossário/timeline) com corpo MDX opcional | Loading · Error (schema) · Read-only · Empty (sem itens) | `StructureDraftEditor.tsx:797` |
| **`StructureEditor`** | Renderiza formulário a partir de `StructureSpec`, valida com Zod do `@studemarxismo/shared`; listas com add/remove/reorder renumerando ordinal | Empty (`emptyMessage`) · Error por campo/por parte | `StructureEditor.tsx:453`, `lib/structure-editor.ts` |
| **`RichMdxEditor`** | Editor WYSIWYG (TipTap) + 6 helpers inline; `Esc` fecha o helper mais interno | Error (link/URL) · Empty (galeria) | `RichMdxEditor.tsx:1131`, `:2049` |
| **`MdxPreview`** | Preview do MDX nos 3 temas (§1.6) | — | `MdxPreview.tsx:641-643` |
| **`ConnectionsGraph`** | Grafo SVG de conexões; nós são `role` + `tabIndex=0` + `aria-pressed` + Enter/Espaço | Loading/Empty | `ConnectionsGraph.tsx:169-263` |
| **`WebmasterCategoriesPanel`** | CRUD de categorias + validação + publish | `loading`/`ready`/`error` explícitos | `WebmasterCategoriesPanel.tsx:39`, `:156-159`, `:241` |
| **`WebmasterFaqPanel`** | Grupos + perguntas (âncora, eyebrow, link opcional) | `loading`/`ready`/`error` · **Empty** (`:327`) | `WebmasterFaqPanel.tsx:45`, `:227-230`, `:327` |
| **`WebmasterFooterPanel`** | Colunas do rodapé + textos institucionais + preview + publish | `loading` só na 1ª carga (`:275`) · Error (validação) | `WebmasterFooterPanel.tsx:82`, `:275-278`, `:423` |
| **`WebmasterNavigationPanel`** | Menus/cabeçalho + CTA + preview + publish | `loading` só na 1ª carga (`:204`) · Error (link inválido) | `WebmasterNavigationPanel.tsx:37`, `:204-207`, `:350` |
| **`AppSidebar`** | Sidebar do shell (256px expandida / 64px trilho) com grupos `CONTEÚDO`/`PUBLICAÇÃO`/`SITE`/`ADMINISTRAÇÃO` (`role="group"` + `aria-label`), item ativo com `aria-current="page"`, badge só com contagem > 0 e rodapé de versão/usuário | Loading (badge em `animate-pulse`) · Read-only (item ativo perde `aria-current` com editor aberto) | `shell/AppSidebar.tsx:121`, `:204-269`, `:246-260`, `:282-320` |
| **`AppTopbar`** | Barra superior (56px): `☰` móvel (`aria-expanded`), trilha `<nav aria-label="Trilha de navegação">`, busca rápida (`role="search"`, `Enter` aplica) e o botão único `+ Novo Conteúdo` | — | `shell/AppTopbar.tsx:60`, `:76`, `:112-141`, `:143-153` |
| **`SidebarMaintenanceToggle`** | Toggle de manutenção no pé da sidebar (`role="switch"` + `aria-checked` + `aria-describedby`, `InlineConfirm` em banner antes do `POST`, releitura do `GET` antes do toast) | `loading` (`Verificando…`) · Error (`Indisponível` + `Tentar de novo`) · Success (status `Site no ar`/`Em manutenção` + toast) | `shell/SidebarMaintenanceToggle.tsx:106`, `:211-218`, `:219-272`, `:287-306`, `:310-329` |
| **`DashboardHome`** | Home pós-login (lazy): saudação, lente `Revisor \| Webmaster` (só `webmaster`, client-side), 4 KPIs, fila `Precisa de você`, `Acesso rápido`, `Meus rascunhos recentes` e `Atividade recente` (só `revision_events`) | `loading` (skeleton `aria-busy`) · Empty (fila/rascunhos/atividade) · Error (`role="alert"` + `Tentar de novo`) | `dashboard/DashboardHome.tsx:259`, `:299`, `:331-339`, `:400-420`, `:516`, `:592` |
| **`IconActionButton`** | Botão-ícone minimalista com tooltip acessível: `aria-label` idêntico ao tooltip (WCAG 2.5.3), `Esc` dispensa o tooltip | — | `ui/IconActionButton.tsx:72`, `:94-104`, `:106-115`, `:133-142` |

> `WebmasterMaintenancePanel` — o toggle de manutenção que vivia na **Área do Webmaster** (abas da `#153`) — foi **removido** na `#198` (PR #206, squash `2c03950`; ADR-0019): a aba `Modo manutenção` saiu do `tablist` do `WebmasterTabs` (hoje 4 abas estruturais: `header`, `footer`, `categories`, `faq`) e o controle passou ao `SidebarMaintenanceToggle`, no pé da sidebar (só `canManageWebmaster`); `?wm=maintenance` abre `header` e foca o toggle.

### 5.4 Matriz de estados consolidada

Célula vazia = **o componente não declara esse estado** — se a tela dele precisar, é implementação nova
(com issue) e não "reuso".

| Componente | Loading | Empty | Error | Success | Read-only / Disabled |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `FormField` | — | — | inline + `aria-invalid`/`aria-describedby` | — | inputs `disabled` (cursors `not-allowed`, `index.css:63-69`) |
| `ValidationSummary` | — | — | `role="alert"` + links de foco | — | — |
| `SegmentedRadioGroup` | — | — | `aria-invalid` + erro inline | — | opção `disabled` |
| `AutocompleteInput` | — (lista síncrona) | lista sem resultado | `aria-invalid` + erro inline | — | `disabled` |
| `TagAutocompleteField` | — | `emptyMessage` (default "Nenhum item adicionado ainda.") | `aria-invalid` | — | `disabled` |
| `InlineConfirm` | botão em `busy` | — | — (é confirmação) | fecha ao concluir | `disabled` desliga o listener de teclado: `Esc` não cancela (`:42-52`) |
| `RejectReasonPanel` | — | textarea vazio (motivo opcional) | — | — | `disabled` desliga atalhos (`:36`) |
| `FilterBar` | — | contador "Exibindo 0 de 0" | — | — | — |
| `DeferredBoundary` | fallback anunciado | — | — | — | — |
| `DraftHistoryTimeline` | — | "Nenhum evento registrado ainda para este item." (`:263`) | `role="alert"` (`:258`) | — | — |
| `TextAnalysisEditor` | estado de save (`Salvando...`, `:876`) | — | `ValidationSummary` + inline | "Alterações não salvas" / toast (`:961`) | campos desabilitados em `pr_open`/`published` (`lib/editorial-status.ts:22`) |
| `StructureEditor` | — | `emptyMessage` por campo (`:453`) | por campo + por parte + resumo | — | botões de limite `disabled` |
| `WebmasterCategoriesPanel` | "Carregando as categorias…" (`:159`) | **ausente** (gap P1) | banner + retry | toast + pendências (`:241`) | `canManage=false` |
| `WebmasterFaqPanel` | "Carregando o FAQ…" (`:230`) | "Nenhum grupo com perguntas ainda." (`:327`) | banner + retry | toast | `canManage=false` |
| `WebmasterFooterPanel` | "Carregando o rodapé…" (`:278`) | **ausente** (gap P1) | validação + banner | toast de publish | `canManage=false` |
| `WebmasterNavigationPanel` | "Carregando o cabeçalho…" (`:207`) | **ausente** (gap P1) | 400 `NAVIGATION_VALIDATION_ERROR` na UI | toast | `canManage=false` |
| `SidebarMaintenanceToggle` | “Verificando…” (`:211-218`, bloco com `aria-busy` `:202`) | — (`configured:false` e falha do `GET` caem em `Indisponível`, `:134-139`) | `Indisponível` + `hint` das envs e `Detalhe da Cloudflare` (502) + `Tentar de novo` (`:219-272`); falha do `POST` ⇒ toast + `Indisponível` (`:185-189`) | status `● Site no ar` / `● Em manutenção` relido do `GET` (`:275-286`) + toast (`:179-184`) | `canManage=false` ⇒ nada renderizado nem buscado (`:152-157`) |
| `AppSidebar` | badge em `animate-pulse` até o resumo chegar (`:246-251`) | — | — | — | editor aberto ⇒ item ativo sem `aria-current` (`:224-232`); trilho 64px só com ícone + `aria-label` (`:233`) |
| `AppTopbar` | — | — | — | — | busca (`role="search"`) oculta em `< 768px` (`:112-115`); `+ Novo Conteúdo` mostra só `Novo` em `< 640px` (`:151-152`) |
| `DashboardHome` | skeleton dos blocos (`home-loading`, `aria-busy`, `motion-reduce`, `:207-230`) | fila vazia (`home-action-empty`, `:420`), rascunhos (`home-recent-drafts-empty`, `:516`), atividade (`home-activity-empty`, `:592`) | `role="alert"` + `Tentar de novo` (`home-error` `:331-339`) | KPIs/fila/rascunhos/atividade (`:299`) + `Ver PR` quando `prUrl` existe (`:440-447`) | lente `Revisor ↔ Webmaster` só para `webmaster` (`:314-328`); item `pr_open` sem URL não renderiza link |
| `IconActionButton` | — | — | — | — | `disabled` no botão / `aria-disabled` no link (`:123`, `:135`); tooltip em hover/`:focus-visible`, `Esc` dispensa (`:58-62`, `:86-92`) |
| `UsersView` | — | **ausente** (gap P1) | inline | toast | — |
| Lista de rascunhos (`App.tsx`) | skeleton de 4 linhas (`animate-pulse` + `motion-reduce:animate-none`, `data-testid="drafts-loading"`) (`:1476-1485`) | "Nenhum rascunho encontrado para os filtros atuais." + botão `Limpar filtros` (`:1486-1505`) | banner de publish + toast | banner transitório | `pr_open` → "Visualizar" |
| Lista do acervo (`SiteCatalogView`) | `CatalogLoadingSkeleton` | "Nenhum item publicado encontrado para os filtros selecionados." (`:468`) | `SyncErrorBanner` | `SyncSuccessBanner` | — |
| `FilesView` | — | "Nenhum arquivo encontrado nesta categoria." (`:337`) | inline | toast | — |

### 5.5 Reuso vs. novo

- **Antes de criar:** procure aqui e em `forms/index.ts`; se o padrão aparece em 2+ telas, **extraia** para
  `components/` (regra do `AGENTS.md` §3.2). A duplicação de confirmação de exclusão em 4 telas (A-11,
  `../auditoria-ux-formularios.md:97`) é o exemplo do que **não** fazer.
- **Componente novo é decisão de DS:** justificativa no PR (por que nenhum existente serve) + entrada
  nesta tabela + matriz de estados preenchida. Sem isso o PR de UI não passa no GATE 1.
- **Nunca** duplique markup de banner/skeleton: use `SiteCatalogFeedback` (banners ✅/❌) e `DeferredBoundary` (lazy).

## 6. Teclado, foco e salvamento

Autoridade: `../padroes-componentes-e-decisoes.md` §2.3–§2.6 e ADR-0007. Aqui fica o **contrato do DS**
(qualquer componente novo tem de obedecer):

### 6.1 Hierarquia do `Escape` (do mais interno para o mais externo)

| Ordem | Overlay | Fecha com `Esc` | Ref |
| :-: | :--- | :--- | :--- |
| 1 | Lista aberta de `AutocompleteInput` / `TagAutocompleteField` | sim, só a lista | `AutocompleteInput.tsx:93`, `TagAutocompleteField.tsx:134` |
| 2 | Helper do `RichMdxEditor` (`+ Link`, `+ Termo`, `+ Nota`, `+ Original`, `+ Arquivo`, `+ Embutir`) | sim + limpa campos e erros do helper | `RichMdxEditor.tsx` (regra §2.4) |
| 3 | Popover de termo do `MdxPreview` | sim | `MdxPreview.tsx` |
| 4 | `InlineConfirm` / `RejectReasonPanel` | sim = cancelar a ação | `InlineConfirm.tsx:45`, `RejectReasonPanel.tsx:36` |
| 5 | Diálogo de histórico (`DraftHistoryTimeline`) | sim | `DraftHistoryTimeline.tsx:159` |
| 6 | Editor (sem overlay) | abre confirmação de descarte se há alteração não salva; senão volta à listagem | `TextAnalysisEditor.tsx:1556` |

**Invariante:** `Esc` **nunca** sai da tela pulando um passo, e **nunca** descarta trabalho silenciosamente.

### 6.2 Foco

- Entrada: ao abrir tela, o foco fica no `<main>`/heading; em diálogo, no container (`tabIndex={-1}`) + `useFocusTrap`.
- Ordem: DOM = ordem visual (sem `tabindex` positivo em lugar nenhum).
- Saída: ao fechar overlay, o foco **volta ao gatilho** (`useFocusTrap`).
- Erro de submissão: `ValidationSummary` recebe o foco e cada item leva ao campo (`focusFieldById`).
- Alvo de foco sempre visível: `:focus-visible` com `outline: 2px solid var(--accent)` (nunca `outline: none` sozinho).

### 6.3 Salvamento (contrato de UI)

| Situação | UI | Ref |
| :--- | :--- | :--- |
| Rascunho novo, ainda não persistido | Rótulo "Salvar rascunho"; nenhum `POST` até o clique | `TextAnalysisEditor.tsx:1421`, `../padroes-componentes-e-decisoes.md` §2.2 |
| Alteração pendente | Mensagem "Alterações não salvas (use Salvar ou Ctrl+Enter)" | `TextAnalysisEditor.tsx:961` |
| Salvando | Botão `disabled` + `aria-busy` + "Salvando..." | `TextAnalysisEditor.tsx:876` |
| Submissão bloqueada (campo inválido / direitos autorais) | `ValidationSummary` no topo + erros inline; botão **não** fica desabilitado por validação | `../auditoria-ux-formularios.md` Parte I §4 |
| Saída com alteração | `InlineConfirm` de descarte (botão, menu lateral, `Esc` e `beforeunload`) | `TextAnalysisEditor.tsx:1556-1570` |
| Status `pr_open`/`published` | Tudo somente leitura + aviso textual | `lib/editorial-status.ts:22`, `:65` |

**Sem autosave** (decisão do dono, §2.3 do doc de padrões). Qualquer proposta de autosave vira ADR novo.

## 7. Acessibilidade — WCAG 2.2 AA

### 7.1 Contraste (pares aprovados)

| Par | Razão | Mínimo | Situação |
| :--- | ---: | :--- | :--- |
| `--ink` / `--bg-paper` | 15,70:1 | 4,5:1 | ✅ AAA |
| `--ink-secondary` / `--bg-paper` | 6,47:1 | 4,5:1 | ✅ AA |
| `--ink-muted` / `--bg-paper` | 5,14:1 | 4,5:1 | ✅ AA |
| `--ink-muted` / `--surface-pure` | 5,52:1 | 4,5:1 | ✅ AA |
| `--ink-muted` / `--surface-subtle` | 4,74:1 | 4,5:1 | ✅ AA |
| `--accent` / `--bg-paper` | 7,24:1 | 4,5:1 | ✅ AAA |
| `--accent` / `--surface-pure` | 7,77:1 | 4,5:1 | ✅ AAA |
| `--on-accent` / `--accent` | 7,53:1 | 4,5:1 | ✅ AAA |
| `--on-accent` / `--accent-hover` | 10,19:1 | 4,5:1 | ✅ AAA |
| `--border-control` / `--surface-pure` | 3,40:1 | 3:1 | ✅ AA (1.4.11) |
| `--border-control` / `--bg-paper` | 3,17:1 | 3:1 | ✅ AA (1.4.11) |
| `--border-hairline` / `--surface-pure` | 1,61:1 | 3:1 (se delimitar controle) | ⚠️ **decorativo apenas** |

Método: luminância relativa WCAG 2.x (fórmula `0.2126R+0.7152G+0.0722B` após linearização). Os números acima
foram calculados a partir dos hex do `index.css` em 24/12/2026 (tokens da v2.3.0, pós-D8) — se um token mudar, **recalcule** (o D8 §8.5
exige isso no PR).

### 7.2 Inventário de live regions

| Componente | `role` | `aria-live` | Quando anuncia | Ref |
| :--- | :--- | :--- | :--- | :--- |
| `DeferredBoundary` (fallback) | `status` | `polite` | início do lazy load | `DeferredBoundary.tsx:32-33` |
| `ValidationSummary` | `alert` | implícito (`assertive`) | erro de submissão | `ValidationSummary.tsx:48` |
| `SyncSuccessBanner` | `status` | `polite` | sync concluído | `SiteCatalogFeedback.tsx:62-63` |
| `SyncErrorBanner` / `PublishErrorBanner` / `PublishConflictBanner` | `alert` | implícito | falha persistente | `:103`, `:298`, `:561` |
| `PublishProgressBanner` | `status` + `aria-busy="true"` | `polite` | início/fim do publish | `:416-446` |
| `Toast` (region) | `region` + live region oculta | `polite` | cada toast | `ToastProvider.tsx:138-143` |
| `FilterBar` contador | — | `polite` | filtro aplicado | `FilterBar.tsx:42` |
| `FormField` contador de caracteres | — | `polite` | limite próximo | `FormField.tsx:131` |
| Reordenação de lista (`StructureEditor`, painéis) | `status` | `polite` | move ↑/↓ | `../padroes-componentes-e-decisoes.md` §1 |
| `DashboardHome` (erro do resumo) | `alert` | implícito | falha do `GET /api/dashboard/summary` | `dashboard/DashboardHome.tsx:331-339` |

**Regra:** um anúncio por evento. Não anuncie o mesmo erro em banner + toast + `alert` simultaneamente.

### 7.3 Mapa de teclado global

| Tecla | Onde | Efeito |
| :--- | :--- | :--- |
| `Tab` / `Shift+Tab` | global | ciclo normal; preso dentro de diálogo |
| `Enter` / `Espaço` | elementos não nativos (`ConnectionsGraph`) | ativa o nó (checa `isComposing`) |
| `Ctrl+Enter` (`Cmd+Enter`) | editor | salvar (equivalente ao botão) |
| `Ctrl+B` (`Cmd+B`) | global, **fora de campo editável** | colapsa/expande a sidebar; ignorado em `input`/`textarea`/`contenteditable` (não briga com o negrito do TipTap) — `App.tsx:419-435` |
| `Ctrl+\\` (`Cmd+\\`) | global | colapsa/expande a sidebar em qualquer contexto — `App.tsx:419-435` |
| `Esc` | global | cadeia da §6.1 |
| `↑`/`↓` | autocomplete | navega opções |
| `Backspace` | `TagAutocompleteField` com input vazio | **não** remove chip |

### 7.4 Preferências e adaptações

- `prefers-reduced-motion` (§4) — obrigatório em qualquer animação nova.
- `@media (pointer: coarse)` — `font-size: max(1rem, 1em)` (evita auto-zoom iOS) e `min-height: 2.75rem`
  em `.cms-input`/`.cms-segmented-option` (`index.css:206-214`).
- `forced-colors` não é tratado hoje (gap P2; o `outline` nativo sobrevive, mas os tokens não).

### 7.5 Gate automatizado (estado atual e o que falta)

| Item | Estado | Ref |
| :--- | :--- | :--- |
| axe em jsdom | tags **WCAG 2.1 A/AA + WCAG 2.2 AA** (`wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`, `wcag22aa`) | `apps/web/tests/helpers/a11y.ts:19-22` |
| axe `color-contrast` | **desligado** no jsdom (sem layout/pintura) | `tests/helpers/a11y.ts:34-36` |
| axe em navegador real (e2e) | **login**, **listagem de rascunhos**, **Área do Webmaster** (4 abas), `ValidationSummary` (2.5.8), **Home** (sidebar 256↔64px + drawer móvel) e **editor** (sidebar 64px, `Preview` OFF/ON) — tag `wcag22aa` + prova de que `target-size` rodou (`passes`) | `e2e/editorial-flow.spec.ts:381`, `:397`, `:417`, `:470`, `:532`, `:576` (`expectNoBlockingViolations` `:117-142`) |
| Cobertura de telas (jsdom) | preview 3 temas, estúdio, painel, drawer; **Home** (expandida/colapsada), drawer móvel e botões-ícone (`IconActionButton`); abas do Webmaster; workspace de Revisão; editores estruturados (trilha, glossário, timeline) | `tests/a11y.test.tsx:129`, `:166`, `:207`, `:229`, `:373`, `:384`, `:398`, `:416`; `a11y-keyboard.test.tsx:251`, `:278`; `webmaster-tabs.test.tsx:525`; `review-workspace.test.tsx:490` |

**Gaps P1 a fechar (com issue própria, fora do escopo deste doc):** o jsdom não mede pixels — contraste e `2.5.8` (alvo ≥ 24 px) só têm evidência no e2e em Chromium e na verificação manual registrada em `docs/arquitetura-cms.md` (2.4.11, 2.5.7, 2.5.8, 3.2.6, 3.3.7 e 3.3.8); Acervo, Arquivos e Equipe seguem sem auditoria `axe` automatizada.

### 7.6 Critérios AA que todo componente novo deve declarar

`1.4.3` contraste de texto · `1.4.11` contraste não textual · `2.1.1` teclado · `2.4.3` ordem de foco ·
`2.4.7` foco visível · `3.3.1` identificação de erro · `3.3.2` rótulos/instruções · `4.1.2` nome/papel/valor ·
`4.1.3` mensagens de status (`2.5.8` alvo de toque ≥ 24px quando aplicável).

## 8. Decisão D8 — o CMS adota a paleta v2.3.0 do site

**Status:** aprovada na Onda 2 do plano v2. **Implementação:** concluída nos itens 1–12 e 14 — issue `#200`,
PR `#202` (squash `0e3f8cc`, `v0.14.0`), parecer [`../reviews/paleta-d8-review.md`](../reviews/paleta-d8-review.md)
(`APROVADO`, 24/12/2026).
O item 13 (cores semânticas por tela) segue fora do escopo do D8 (D8-R3, card próprio).

### 8.1 Contexto

O CMS nasceu com a paleta do site **v2.2.1** (creme `#FAF6EF`, carmim `#C41E3A`) — comentário em
`index.css:11-15` dizia literalmente "Alinhado a estudemarxismo.com.br v2.2.1" (até o D8; hoje o mesmo comentário aponta a v2.3.0 e o §8.3). Em 17/12/2026 o site mudou
para a **v2.3.0** ("Opção 3", cinza-papel + carmim profundo, zero branco puro —
`estudemarxismo-site/src/styles/global.css:10-15`). Resultado:

1. O **preview** do editor deixou de ser fiel nos temas *papel* e *sépia* (§1.6) — o revisor aprova uma
   cor que o leitor não vê.
2. O CMS é a única superfície da marca ainda na paleta antiga: quem sai do painel para o portal vê
   dois sites diferentes.

### 8.2 Decisão

**O CMS adota a paleta v2.3.0 do site como fonte única de cor**, mantendo a *identidade de layout*
do Estúdio Modular (Conceito 3). O `:root` do CMS passa a ser um **espelho** do tema *Papel* do site,
com uma única derivação documentada (§8.3, borda de controle) exigida pelo WCAG 1.4.11.

Consequências de escopo:

- `apps/web/src/index.css` deixa de ter hex de marca hardcoded: passa a usar os tokens.
- Os 3 temas do preview passam a espelhar `.paper`/`.dark`/`.sepia` do site **byte a byte**.
- O CMS **não** ganha modo escuro de interface nesta decisão (o escuro é só preview).
- O `docs/identidade-visual-estudio-modular.md` continua sendo o registro histórico da pesquisa de
  layout; a **cor** passa a ser regida por este documento.

### 8.3 Mapa de tokens (CMS → site v2.3.0)

Valores do site: `estudemarxismo-site/src/styles/global.css:16-40` (Papel), `:103-135` (Arquivo/Escuro),
`:148-178` (Sépia). Contraste recalculado para os pares críticos.

| Token CMS | Antes (v2.2.1) | **Alvo (v2.3.0)** | Origem no site | Contraste novo |
| :--- | :--- | :--- | :--- | :--- |
| `--bg-paper` | `#FAF6EF` | **`#f2f2f0`** | `--color-bg` | — |
| `--surface-card` | `#FDFBF7` | **`#fafafa`** | `--color-bg-elevated` | — |
| `--surface-pure` | `#FFFFFF` | **`#fafafa`** | `--color-bg-elevated` | — (política "zero branco puro") |
| `--surface-subtle` | `#F3ECE1` | **`#e9e9e5`** | `--color-bg-subtle` | — |
| `--ink` | `#1A1918` | **`#191918`** | `--color-ink` | **15,70:1** sobre `#f2f2f0` |
| `--ink-secondary` | `#3D3A36` | **`#585751`** | `--color-ink-secondary` | **6,47:1** |
| `--ink-muted` | `#665F57` | **`#67665f`** | `--color-ink-muted` | **5,14:1** bg · 5,52:1 elevado · 4,74:1 subtle ✅ |
| `--accent` | `#C41E3A` | **`#9e1526`** | `--color-accent` | **7,24:1** |
| `--accent-hover` | `#9B162D` | **`#7a0f1c`** | `--color-accent-hover` | — |
| `--accent-soft` | `rgb(196 30 58 / .09)` | **`rgb(158 21 38 / .09)`** | derivado de `--color-accent` | — |
| *(novo)* `--on-accent` | — (`text-white` em 25 lugares) | **`#faf6ef`** | `--color-accent-ink` | **7,53:1** sobre `#9e1526` ✅ |
| `--border-hairline` | `#E6DFD5` | **`#c8c8c2`** | `--color-border` | 1,50:1 — decorativo |
| `--border-strong` | `#CFC6B8` | **`#a9a9a2`** | `--color-border-strong` | 2,11:1 — decorativo |
| `--border-control` | `#8C8275` | **`#898884`** ⚠️ derivado | `color-mix(in srgb, var(--color-ink-secondary) 70%, var(--color-bg-elevated))` | **3,40:1** elevado · **3,17:1** papel ✅ |
| `--border-control-hover` | `#5E564C` | **`#585751`** | `--color-ink-secondary` | **6,47:1** (hover sempre mais forte que o repouso) |
| `--shadow-card` / `--shadow-popover` | base `rgb(26 25 24 / …)` | **base `rgb(25 25 24 / …)`** | `--color-ink` `#191918` | — |

**Estado atual:** a coluna *Alvo* é o `:root` vigente desde `0e3f8cc` (`index.css:17-39`); *Antes* é histórico.

**Por que a borda de controle é derivada:** nenhum token de borda do site atinge 3:1
(`--color-border` 1,50:1 · `--color-border-strong` 2,11:1) — são **decorativos** no portal, onde input
quase não existe. No CMS, a borda do `input` **é** o controle (SC 1.4.11) e precisa de 3:1 nas duas
superfícies onde aparece (`#fafafa` do cartão e `#f2f2f0` do papel). A mistura de 70% de
`--color-ink-secondary` sobre `--color-bg-elevated` produz `#898884`, que passa em ambas as superfícies
(3,40:1 e 3,17:1) — é uma **derivação declarada**, não uma cor nova de marca.

### Temas do preview (espelho exato do site)

| Preview | `--pv-*` alvo |
| :--- | :--- |
| *papel* | bg `#f2f2f0` · surface `#fafafa` · ink `#191918` · muted `#67665f` · border `#c8c8c2` · accent `#9e1526` · accent-soft `rgb(158 21 38 / .08)` |
| *escuro* | **sem mudança** (`#100F0A`/`#1A1915`/`#F5F0EB`/`#A8A29A`/`#2F2C26`/`#E85D75`) |
| *sépia* | bg `#fbf5e6` · surface `#f4ebd6` · ink `#2c241b` · muted `#635647` · border `#dfd3ba` · accent `#a81831` · accent-soft `rgb(168 24 49 / .09)` |

### 8.4 Pontos de código do D8 — implementados em `0e3f8cc` (exceto o item 13)

Alteração **exclusivamente de cor**; nenhuma mudança de layout, componente ou contrato. Itens 1–12 e 14 aplicados no PR `#202` (issue `#200`, squash `0e3f8cc`, `v0.14.0`; parecer `docs/reviews/paleta-d8-review.md`); o item 13 segue pendente (D8-R3).

| # | Arquivo:linha | O que muda |
| :-: | :--- | :--- |
| 1 | `apps/web/src/index.css:11-15` | Comentário de cabeçalho: `v2.2.1` → `v2.3.0` (e citar este doc) |
| 2 | `apps/web/src/index.css:17-39` | Os 11 tokens de cor + sombras do mapa §8.3 (inclui `--on-accent` novo) |
| 3 | `apps/web/src/index.css:73-85` | `.preview-theme-papel`: os 7 `--pv-*` para o tema Papel v2.3.0 |
| 4 | `apps/web/src/index.css:87-99` | `.preview-theme-escuro`: **verificar, não alterar** (já idêntico ao site) |
| 5 | `apps/web/src/index.css:101-113` | `.preview-theme-sepia`: os 7 `--pv-*` para o tema Sépia v2.3.0 |
| 6 | `apps/web/src/index.css:142` | Anel de foco do `.cms-input`: `rgb(196 30 58 / .14)` → `rgb(158 21 38 / .14)` |
| 7 | `apps/web/src/index.css:145-154` | Estado inválido do input: `#B91C1C`/`#FEF2F2`/`#991B1B` → tokens semânticos (§1.5) |
| 8 | `apps/web/src/index.css:192` | Anel do segmentado marcado: `rgb(196 30 58 / .2)` → accent novo |
| 9 | `apps/web/src/index.css:304` | Thumb do switch `#FFFFFF` → `var(--surface-pure)` (política zero-branco) |
| 10 | `apps/web/src/index.css:502-520` | `.mdx-chip-termo`: `#8E1B2B`/`rgb(196 30 58 / .16/.35)` → `var(--accent-hover)`/accent novo |
| 11 | `apps/web/src/components/ConnectionsGraph.tsx:169,184,221,263` | `bg-[#C41E3A]`, `bg-[#FAF6EF]`, `fill '#C41E3A'`, `stroke="#FAF6EF"` → tokens (`var(--accent)`/`var(--bg-paper)`) |
| 12 | `apps/web/src/App.tsx:852,931,1323` · `components/TextAnalysisEditor.tsx:1484,1503` · `components/RichMdxEditor.tsx:1317,1534,1676,1766,1940,2199` · `components/WebmasterNavigationPanel.tsx:371,574` · `components/WebmasterFooterPanel.tsx:444` · `components/WebmasterCategoriesPanel.tsx:256` · `components/WebmasterFaqPanel.tsx:390` · `components/UsersView.tsx:275` · `components/StructureDraftEditor.tsx:523` · `components/FilesView.tsx:187,368` · `components/forms/InlineConfirm.tsx:96,123` · `components/forms/RejectReasonPanel.tsx:98` · `components/review/ReviewThread.tsx:276` · `components/review/ReviewWorkspace.tsx:423` | `text-white` sobre `bg-[var(--accent)]`/`bg-red-700` → `text-[var(--on-accent)]` (**25 ocorrências**, 14 arquivos; nas destrutivas, `--on-accent` também passa) |
| 13 | `apps/web/src/index.css:35-37` (dentro do `:root`) | **Não implementado no D8** (D8-R3, card próprio). O item 7 criou só `--state-error`/`--state-error-strong`/`--state-error-soft`; falta `--state-success/warning/info` (site `global.css:37-40`) e migrar `red-*`/`rose-*`/`amber-*`/`sky-*`/`emerald-*` **por tela**, começando por `SiteCatalogFeedback` e `InlineConfirm` |
| 14 | `apps/web/tests/a11y.test.tsx` | Nada a mudar no teste; rodar e confirmar que o snapshot de contraste/e2e continua verde |

**Fora da lista original do §8.4, exigidos pelo critério §8.5.1 (zero branco puro):** `components/MdxPreview.tsx:132` (`'#FFFFFF'` → `var(--pv-bg)` no termo selecionado) e `components/TimelineIsotypePreview.tsx:96,142` (`var(--surface-pure, #fff)` → `var(--surface-pure)`).

**Teste anti-drift (criado no card D8):** `apps/web/tests/design-tokens.test.ts` — espelho do
teste do site (`estudemarxismo-site/tests/unit/design-tokens.test.ts:14`), 11 casos que falham se: (a) aparecer
`#fff`/`#ffffff` em `apps/web/src`; (b) o `:root` ou os `--pv-*` dos 3 temas divergirem do mapa §8.3; (c) algum par
textual cair abaixo de 4,5:1 (calculado do próprio CSS) ou a borda de controle abaixo de 3:1; (d) `text-white` voltar
ou o uso de `--on-accent` sumir; `ConnectionsGraph` sem tokens; itens 1, 6–10 e 7. É o que impede o drift voltar.

### 8.5 Critérios de aceite da implementação (para o review do card @dev)

1. `grep -ri "#ffffff\|#fff\b" apps/web/src` → **zero** ocorrências.
2. Os 3 temas do preview re-renderizados lado a lado com o site (papel/escuro/sépia) — **nenhuma**
   diferença de hex visível na tabela §8.3.
3. Pares de contraste do §7.1 recalculados e ≥ 4,5:1 (texto) / ≥ 3:1 (controle).
4. `npm run lint` + `npm run typecheck` + `npm test` + `npm run build` verdes; `npm run lint:md` no doc.
5. `e2e/editorial-flow.spec.ts` (axe) continua verde — nenhuma tela nova sem contraste.
6. Diff restrito a cor: **nenhum** componente, prop ou contrato alterado.

### 8.6 Riscos e mitigação

| # | Risco | Impacto | Mitigação |
| :-: | :--- | :--- | :--- |
| D8-R1 | Contraste "cega" a mudança: `#9e1526` é mais escuro que `#C41E3A`, mas o **anel de foco** translúcido pode ficar sutil demais sobre `#e9e9e5` | médio | O anel tem `outline: 2px solid var(--accent)` sólido + halo; validar em e2e com contraste |
| D8-R2 | `--surface-card` e `--surface-pure` colapsam em `#fafafa` e a hierarquia de cartões "achata" | médio | Hierarquia passa a ser por **borda + sombra** (já é o desenho do `.cms-card`); conferir em 1440px e 320px |
| D8-R3 | Migração das cores semânticas literais (item 13) é ampla e toca ~36 pontos | alto | Separar em card próprio, por tela; **não** misturar com o D8 de cor de marca |
| D8-R4 | Preview fiel pode revelar problemas de conteúdo que a paleta creme escondia (ex.: imagens claras) | baixo | É o objetivo da decisão: o revisor vê o que o leitor vê |
| D8-R5 | Dois repos evoluem: site pode ir para v2.4.0 e o CMS ficar atrás outra vez | alto | O teste de espelho (§8.4) + este doc como fonte única; mudança de paleta no site obriga PR de espelho no CMS (regra na §9) |

## 9. Governança do design system

- **Adicionar/alterar token de cor** = mudança de DS: PR com este documento atualizado **no mesmo commit**
  (valor + contraste recalculado + `path:linha`). Se muda identidade de marca, exige **ADR novo**
  (`docs/adr/adr-NNNN-*.md`) — o ADR decide, este doc descreve.
- **Novo primitivo de formulário** só com: (a) 2+ telas usando, (b) matriz de estados na §5.4,
  (c) export no `forms/index.ts`, (d) teste de teclado/a11y.
- **Deprecar** um componente: marcar na §5 com `(deprecado em DD/MM/AAAA → use X)`, manter 1 release,
  remover com o último uso. Nunca remover sem substituição.
- **Espelho entre repos:** o site é a fonte de marca; o CMS espelha. Mudança de paleta **no site**
  abre automaticamente a obrigação de um PR de espelho no CMS (item 2/3/5 do §8.4). O revisor do site
  deve checar se o CMS foi avisado (checklist do PR do site).
- **Regra de markdown:** este documento passa em `npx -y markdownlint-cli2@0.24.2` com o
  `.markdownlint-cli2.jsonc` do repositório (sem exceções por arquivo).

## 10. Pendências conhecidas do DS (com dono)

| # | Pendência | Sev. | Dono | Onde |
| :-: | :--- | :-: | :--- | :--- |
| P-1 | **Resolvida** no D8 (`#200`, `0e3f8cc`, `v0.14.0`): paleta v2.3.0 implementada (§8.4 itens 1–12 e 14) | — | — | §8.4 |
| P-2 | Sem tokens semânticos de estado completos (§1.5) — só `--state-error*` (item 7 do §8.4) | P1 | `@dev` + este doc | `index.css:35-37` |
| P-3 | Empty state ausente: `UsersView`, `Webmaster{Categories,Footer,Navigation}Panel` | P1 | `@ui-ux` (doc) → `@dev` | §5.4 |
| P-4 | **Resolvida** na #198 (`2c03950`): lista de rascunhos com skeleton (`App.tsx:1476-1485`) e vazio com `Limpar filtros` (`:1486-1505`) | — | — | §5.4 |
| P-5 | **Resolvida** na #198 (`2c03950`): axe em jsdom com `wcag22aa` (`a11y.ts:19-22`), e2e em 6 estados (login, Rascunhos, Webmaster 4 abas, `ValidationSummary`, Home/sidebar/drawer, editor) exigindo `target-size` em `passes` (`e2e/editorial-flow.spec.ts:117-142`); `color-contrast` segue só no e2e/manual (jsdom não pinta) e Acervo/Arquivos/Equipe ainda não têm audit `axe` | P1 | `@dev`/`@sec` | §7.5 |
| P-6 | Sem tratamento de `forced-colors` | P2 | `@dev` | §7.4 |
| P-7 | **Resolvida** no D8: `text-white` 25× → 0 e hex de marca em tokens (§8.4 itens 11-12) | — | — | §8.4 |
