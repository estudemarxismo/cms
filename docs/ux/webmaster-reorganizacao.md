---
feature: webmaster-reorganizacao
status: aprovado
issue: "#153"
spec: docs/specs/webmaster-reorganizacao.md
telas:
  - area-webmaster-abas
  - aba-manutencao
  - aba-cabecalho-menus
  - aba-rodape
  - aba-categorias
  - aba-faq
data: 20/12/2026
---

# UX — `webmaster-reorganizacao` (Área do Webmaster: painéis empilhados → abas organizadas)

> **Status do documento:** `aprovado` — especificação de interface para a Issue `#153`, aprovada no
> **GATE 1** (PO, em 20/12/2026) junto com a spec `docs/specs/webmaster-reorganizacao.md` (PR `#154`).
> **Texto, ordem de abas, estados e regras de foco/teclado saem prontos daqui** — o `@dev`
> não inventa microcopy, estado nem cor.

> **Mudou na `#198` (ADR-0019 — redesign do shell):** a aba `Modo manutenção` saiu do `tablist` — hoje a
> `WebmasterTabs` tem **4 abas estruturais** (`TAB_ORDER = ['header', 'footer', 'categories', 'faq']`,
> `WebmasterTabs.tsx:57`); o controle vive no pé da sidebar (`SidebarMaintenanceToggle`,
> `apps/web/src/components/shell/SidebarMaintenanceToggle.tsx:106`) e `?wm=maintenance` abre `header` e
> foca o toggle. Este documento continua sendo o registro de design da `#153`; as linhas que citavam o
> `WebmasterMaintenancePanel` foram atualizadas para o componente que o substituiu.

## 0. Contexto · Issue · spec (`docs/specs/webmaster-reorganizacao.md`) · telas afetadas

- **Issue:** `#153` — `[Webmaster] Reorganizar a Área do Webmaster: paineis empilhados -> UI organizada e intuitiva` (demanda do PO em 20/12/2026).
- **Spec:** `docs/specs/webmaster-reorganizacao.md` (PR `#154`, merge `1355c4b` em `main`, status `draft`) — `risco_provisorio: baixo` / `risco_efetivo: null` · `contrato: nenhum` · `adr: []`.
- **Relação com `docs/ux/area-webmaster.md`:** o documento guarda-chuva `area-webmaster.md` especificou os fluxos internos e a matriz dos cinco painéis em produção e registrou o risco **`U8`** (*"5 painéis empilhados ≈ 2.500 px, sem navegação interna"*). A feature `#153` **substitui a pilha vertical e a proposta de âncoras `AreaSubnav`** por um container de **abas WAI-ARIA com deep-link `?wm=<slug>` e montagem sob demanda**, mantendo paridade **1:1** com todas as funcionalidades existentes (guardrail §5.6 do `AGENTS.md`).
- **Design System:** [`../design-system/README.md`](../design-system/README.md) (tokens ↔ `apps/web/src/index.css`, inventário de componentes e WCAG 2.2 AA) e [`../padroes-componentes-e-decisoes.md`](../padroes-componentes-e-decisoes.md) (regras de fluxo, `Esc`, `DeferredBoundary` e publishes estruturais §6–§8).
- **Papel / persona:** **webmaster** (`permissions.canManageWebmaster`, gate em `apps/web/src/App.tsx:973` e `:1296`). `escritor` e `revisor` continuam sem acesso à seção — inclusive quando acessam uma URL com `?wm=<slug>`.

### 0.1 Telas / componentes afetados

| # | Tela / bloco | Onde / slug | Componente | Ref atual (`path:linha`) |
| :-: | :--- | :--- | :--- | :--- |
| 1 | Shell da Área do Webmaster + barra de abas | seção `webmaster` (`?wm=<slug>`) | `WebmasterTabs` (novo leve) + `App.tsx` | `apps/web/src/App.tsx:1296-1341` |
| 2 | Aba 1 — **Modo manutenção** (Operação) — **removida na #198** (ADR-0019) | `?wm=maintenance` vira deep-link legado → abre `header` e foca o toggle | `SidebarMaintenanceToggle` (no pé da sidebar, só `canManageWebmaster`) | `apps/web/src/components/shell/SidebarMaintenanceToggle.tsx:106` |
| 3 | Aba 2 — **Cabeçalho e menus** (Conteúdo do site) | `?wm=header` | `WebmasterNavigationPanel` via `lazy` + `DeferredBoundary` | `apps/web/src/App.tsx:90-94`, `:1311-1313`; `WebmasterNavigationPanel.tsx:33` |
| 4 | Aba 3 — **Rodapé** (Conteúdo do site) | `?wm=footer` | `WebmasterFooterPanel` via `lazy` + `DeferredBoundary` | `apps/web/src/App.tsx:95-99`, `:1315-1317`; `WebmasterFooterPanel.tsx:76` |
| 5 | Aba 4 — **Categorias** (Conteúdo do site) | `?wm=categories` | `WebmasterCategoriesPanel` via `lazy` + `DeferredBoundary` | `apps/web/src/App.tsx:105-109`, `:1319-1321`; `WebmasterCategoriesPanel.tsx:36` |
| 6 | Aba 5 — **FAQ** (Conteúdo do site) | `?wm=faq` | `WebmasterFaqPanel` via `lazy` + `DeferredBoundary` | `apps/web/src/App.tsx:100-104`, `:1323-1325`; `WebmasterFaqPanel.tsx:41` |
| 7 | Lista estática inferior `WEBMASTER_AREAS` | removida da tela | `—` (dobrada nas abas, spec P1) | `apps/web/src/App.tsx:33`, `:155-161`, `:1326-1340` |

### 0.2 Arquitetura de informação e ordem das abas (*Progressive Disclosure*)

A área deixa de expor cinco formulários longos de uma só vez e passa a mostrar **um módulo por vez**, agrupado em **duas famílias operacionais** numa única barra horizontal:

1. **Grupo `Operação`** — controle operacional urgente e leitura de estado de produção:
   - `maintenance` — **Modo manutenção** *(aba padrão ao abrir sem `?wm=`)*: expõe imediatamente o status real (`ATIVO` / `inativo`) sem obrigar o carregamento dos quatro editores de conteúdo.
2. **Grupo `Conteúdo do site`** — edição estrutural com publicação via PR no repositório `site`, ordenada por frequência de manutenção:
   - `header` — **Cabeçalho e menus** (`header_main` + CTA + prévia desktop/mobile)
   - `footer` — **Rodapé** (`footer_columns` + textos `brand.tagline`/`footer.*` + prévia desktop/mobile)
   - `categories` — **Categorias** (`categories` do Atlas + validação cruzada + prévia)
   - `faq` — **FAQ** (`faq_groups` + `faq_items` + prévia desktop/mobile)

- **Regra de progressive disclosure:** na primeira pintura da Área do Webmaster, **somente a aba ativa** tem seu painel montado (`1/5`). Todos os cinco wrappers `<div role="tabpanel">` ficam presentes no DOM (ocultos via `hidden` quando inativos) para que `aria-controls` nunca aponte para um `id` inexistente, mas o conteúdo interno (`React.lazy` + `DeferredBoundary` + chamadas `GET` da API) só é montado na **primeira visita** do usuário àquela aba, permanecendo montado após a primeira visita enquanto o usuário estiver na seção `webmaster` (*keep-alive*, spec R6/D2). Ao sair da seção `webmaster` para outra área do CMS, o container desmonta normalmente junto com a seção.
- **Remoção sem perda de função:** o bloco `WEBMASTER_AREAS`/`WEBMASTER_LABELS` ao final da seção (`App.tsx:1326-1340`) era meramente informativo e duplicava o catálogo de módulos; dobrá-lo na barra de abas reduz o ruído visual sem remover nenhuma ação (spec §9 P1). Ao remover a lista `<ul>`, limpar também o import `WEBMASTER_AREAS` e a constante `WEBMASTER_LABELS` (`App.tsx:33`, `:155-161`) por conta de `noUnusedLocals: true`.

## 1. Fluxo do usuário

```mermaid
flowchart TD
    A["Usuário autenticado no CMS (App.tsx)"] --> B{"permissions.canManageWebmaster?"}
    B -- "não (escritor/revisor)" --> C["Item Webmaster oculto; ?wm= ignorado — mantém seção permitida"]
    B -- "sim" --> D{"Entrada na área"}
    D -- "Clique em Webmaster no menu" --> E["Abre seção webmaster · aba padrão maintenance · replaceState ?wm=maintenance"]
    D -- "URL inicial com ?wm=slug" --> F{"Slug válido? (maintenance, header, footer, categories, faq)"}
    F -- "sim" --> G["Abre seção webmaster diretamente na aba alvo"]
    F -- "vazio ou desconhecido" --> H["Fallback silencioso: aba maintenance + replaceState ?wm=maintenance"]

    E --> I["Monta apenas a aba ativa (1/5)"]
    G --> I
    H --> I

    I --> J{"Carregamento da aba"}
    J -- "chunk pendente (lazy)" --> K["DeferredBoundary: role=status Carregando editor..."]
    K --> L{"GET do painel"}
    J -- "painel já em bundle" --> L
    L -- "erro de rede / 5xx" --> M["Banner role=alert no painel + Tentar de novo (outras abas seguem acessíveis)"]
    L -- "dados vazios / não configurado" --> N["Estado vazio ou aviso âmbar (ex.: Cloudflare não configurada)"]
    L -- "ok" --> O["Painel pronto para operação (switch, edição onBlur, prévia, Publicar via PR)"]

    O --> P{"Usuário troca de aba (clique ou setas/Home/End)"}
    P -- "aba anterior tinha operação/campo ativo" --> Q["Aba anterior fica oculta via hidden (keep-alive: mantém estado e fecha InlineConfirm)"]
    Q --> R{"Aba alvo já visitada?"}
    R -- "sim" --> S["Reexibe tabpanel instantaneamente; replaceState ?wm=novo-slug"]
    R -- "não" --> T["Monta nova aba sob demanda (lazy + DeferredBoundary); replaceState ?wm=novo-slug"]

    O --> U["Usuário sai para outra seção do CMS (Rascunhos, Acervo...)"]
    U --> V["Remove ?wm= da query string via replaceState e desmonta seção"]
```

- **Caminho feliz:**
  1. Webmaster clica em **Webmaster** no menu (desktop ou mobile) vindo de outra seção — abre a aba padrão `Modo manutenção` e atualiza a URL para `?wm=maintenance` via `window.history.replaceState` — **ou** abre diretamente um favorito com `?wm=footer`, caso em que `App.tsx` abre `activeSection = 'webmaster'` na aba `footer` assim que `sessionChecked && permissions.canManageWebmaster` resolvem. (Sem `?wm=` na URL inicial, o CMS continua abrindo em `Meus Rascunhos`.)
  2. Ao entrar na seção `webmaster`, o foco move-se para o título `<h2>Área do Webmaster</h2>` (`tabIndex={-1}`), anunciando o contexto sem pular para dentro de um input.
  3. Apenas a aba selecionada tem seu painel montado; o webmaster lê o estado ou edita o módulo sem rolar pelos outros quatro editores. Clicar novamente em **Webmaster** no topo enquanto já está na seção preserva a aba ativa atual.
  4. Para visitar outro módulo, clica na aba (ou usa `←`/`→`/`Home`/`End`) — o foco permanece no botão da aba recém-ativada, a URL atualiza para `?wm=<slug>` via `replaceState` (sem poluir o histórico do botão Voltar do navegador) e a aba anterior permanece viva em `hidden`.
  5. Ao sair para outra seção do CMS (`Rascunhos`, `Acervo`, `Arquivos`, `Revisão`, `Equipe` ou logo), o parâmetro `wm` é removido da query string via `replaceState` (preservando pathname e demais parâmetros, se houver).
- **Caminhos de erro e recuperação:**
  1. **Acesso sem permissão com `?wm=categories` na URL:** o gate RBAC roda antes do parse (`App.tsx:1296`). Nenhum componente Webmaster monta, nenhuma chamada `/api/webmaster/*` é disparada e nenhum erro falso é exibido; o usuário vê apenas as seções do seu papel (`escritor`/`revisor`) ou `/login` se não autenticado (`App.tsx:293-295`, `:310-311`).
  2. **Slug inválido (`?wm=invalido` ou `?wm=`):** cai silenciosamente em `maintenance` e normaliza a URL para `?wm=maintenance` via `replaceState`, sem banner nem toast de erro.
  3. **Falha de chunk ou de API em uma aba:** `role="alert"` fica isolado dentro daquela aba com duas ações: `Tentar de novo` (recria o `lazy` — resolve falha transitória de rede) e `Recarregar a página` (`window.location.reload()` — saída para chunk 404 após um deploy, quando o hash antigo não existe mais no servidor). O usuário pode ainda alternar livremente para qualquer outra aba que continue saudável.
  4. **Troca de aba durante `Publicar via PR` (`busy` = 30–90 s):** graças ao *keep-alive* (`hidden`), a requisição não é abortada ao consultar outra aba; ao voltar, o banner de sucesso (`Ver Pull Request`) ou erro espera o usuário no painel de origem.
  5. **Tecla `Esc` na seção:** `Esc` cancela primeiro um `InlineConfirm` aberto na aba ativa; confirmações deixadas em abas ocultas são fechadas/desabilitadas ao trocar de aba para nunca capturar `Esc` à distância; sem confirmação aberta, `Esc` não muda de aba nem fecha a seção.

## 2. Componentes e Design System

Regra: **reusar antes de criar**. Todos os painéis e primitivos abaixo já existem no projeto; a reorganização altera apenas a camada de orquestração na seção `webmaster`.

| Elemento | Componente reutilizado / especificação | Tokens / classes CSS | Observação |
| :--- | :--- | :--- | :--- |
| Casca externa da seção | `<section className="cms-card space-y-5 p-4 sm:p-6">` | `--surface-pure`, `--border-hairline`, `--shadow-card` | evoluir `p-6` (`App.tsx:1297`) para `p-4 sm:p-6` para folga em 320 px |
| Cabeçalho da área | Eyebrow `font-mono` + `h2.font-display` + subtítulo `text-sm` | `--accent`, `--ink`, `--ink-muted`, `--border-hairline` | `h2` com `tabIndex={-1}`, `scroll-mt-20` (compensa header `sticky` de `56 px`) e anel `focus-visible` |
| **Container de abas (novo)** | `WebmasterTabs` (`apps/web/src/components/WebmasterTabs.tsx`) seguindo o padrão APG de `apps/web/src/components/review/ReviewWorkspace.tsx:514-588` | `--accent`, `--accent-soft`, `--ink-secondary`, `--surface-subtle`, `--border-hairline` | **justificativa de componente novo:** encapsular 5 abas, mapa de slugs `?wm=`, `visitedTabs` (keep-alive) e roving tabindex mantém `App.tsx` abaixo do teto de complexidade ciclomática (`eslint complexity <= 15/20`, `padroes-componentes-e-decisoes.md` §4.2) |
| Botões de aba (`role="tab"`) | Botões nativos `<button type="button" role="tab">` sem ícone extra (padrão `review/ReviewWorkspace.tsx:520-541`) | ativa: `border-b-2 border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)] font-semibold`; inativa: `border-b-2 border-transparent text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)] font-medium`; base: `rounded-t-md px-3 py-2 min-h-11 sm:min-h-10 lg:min-h-9 whitespace-nowrap text-xs sm:text-sm transition-colors duration-150 motion-reduce:transition-none scroll-mt-20` | **usar utilitários Tailwind explícitos** (não `.cms-doc-tab` de `index.css:212`, que é não-layered e sobrescreveria `motion-reduce:transition-none`); **não importar ícones novos** no chunk inicial (orçamento em `451,40 / 456,00 kB` — `scripts/check-bundle-budget.mjs:21`); `border-b-2` nos dois estados evita salto vertical de 2 px; indicador nunca depende só de cor (WCAG 1.4.1) |
| Agrupamento `Operação` × `Conteúdo do site` | Subtítulos decorativos (`aria-hidden="true"`) + divisor vertical 1 px (`aria-hidden="true"`) dentro de wrappers `role="none"` | `--ink-muted`, `--border-hairline` | `role="none"` + `aria-hidden="true"` nos nós não-`tab` preservam `aria-required-children` em `role="tablist"` |
| Painel de aba (`role="tabpanel"`) | `<div role="tabpanel" id="wm-panel-<slug>" aria-labelledby="wm-tab-<slug>" tabIndex={0} hidden={!isActive}>` (wrapper sempre no DOM; conteúdo só monta quando `visitedTabs.has(slug)`) | `scroll-mt-20 outline-none focus-visible:outline-2 focus-visible:outline-[var(--accent)]` | padrão idêntico ao `review/ReviewWorkspace.tsx:544-588`; evita `aria-controls` apontando para `id` inexistente antes da 1ª visita |
| Carregamento sob demanda | `DeferredBoundary` (`apps/web/src/components/DeferredBoundary.tsx:27`) | `cms-card`, `min-h-40`, `--ink-muted`, `--accent` | envolve `Navigation`, `Footer`, `Categories` e `Faq`; `Maintenance` segue montagem direta por ser a aba padrão leve e já estar no bundle (evita flake nos testes atuais); incluir `motion-reduce:animate-none` no spinner de `DeferredBoundary.tsx:39` |
| Casca dos 5 painéis | `Webmaster{Maintenance,Navigation,Footer,Categories,Faq}Panel` | `--surface-card`, `--border-hairline`, `aria-busy` | **reuso integral** sem reescrever lógica interna (spec §1) |
| Campos de edição nos painéis | `FormField` (`apps/web/src/components/forms/FormField.tsx:73`) | `cms-input`, `--border-control` | já aplicado nos 4 editores de estrutura |
| Resumo pré-publicação | `ValidationSummary` (`apps/web/src/components/forms/ValidationSummary.tsx:35`) | `role="alert"`, tints `red-*` | já aplicado em `Navigation`, `Footer`, `Categories`, `Faq` |
| Confirmações destrutivas / toggle | `InlineConfirm` (`apps/web/src/components/forms/InlineConfirm.tsx:18`) | `layout="banner"` (`role="alertdialog"`) em manutenção; `compact` nos editores | **regra nova para keep-alive:** fechar/desabilitar `InlineConfirm` quando `isActive === false` (§5 e §7 `U2`) |
| Toasts de CRUD e publish | `useToast()` (`apps/web/src/components/ToastProvider.tsx:99`) | `aria-live="polite"`, 5 s / 6,5 s | já integrado em todos os 5 painéis |

- **Componente novo:** `WebmasterTabs` (container leve de abas + estado `?wm=` + keep-alive em `apps/web/src/components/WebmasterTabs.tsx`, sem dependências externas nem ícones novos no chunk inicial). Nenhum outro componente novo é criado nesta issue.
- **Tokens e cores:** nenhuma cor inventada. O container usa apenas tokens já declarados em `apps/web/src/index.css:16-31` (`--bg-paper`, `--surface-card`, `--surface-pure`, `--surface-subtle`, `--ink`, `--ink-secondary`, `--ink-muted`, `--accent`, `--accent-soft`, `--border-hairline`). Quando a decisão **D8** (`docs/design-system/README.md` §8) for implementada em seu próprio PR, as abas herdam os novos valores automaticamente via variáveis CSS.

## 3. Matriz de estados (tela/aba × Loading · Empty · Error · Success)

Nenhuma célula em branco. O container de abas controla visibilidade, montagem lazy e URL; os estados internos reutilizam os ciclos já existentes nos cinco painéis (e as pendências P1 já catalogadas em `docs/ux/area-webmaster.md` §3 permanecem documentadas como referência explícita).

| Tela / bloco / aba | Loading | Empty | Error | Success |
| :--- | :--- | :--- | :--- | :--- |
| **Shell da Área do Webmaster** (`section` + header) | `N/A` — o shell renderiza imediatamente após o `/api/me` já resolvido no `AppShell` | `N/A` — a área sempre possui as 5 abas fixas (`maintenance`, `header`, `footer`, `categories`, `faq`) | `N/A` — o shell não faz request próprio; acesso sem `canManageWebmaster` não renderiza a seção | Exibe o cabeçalho atualizado + barra de abas agrupada (`Operação` × `Conteúdo do site`) |
| **Deep-link `?wm=<slug>`** | `N/A` — parsing síncrono após `sessionChecked && permissions.canManageWebmaster` | Parâmetro ausente/vazio (`?wm=` ou sem `?wm`): sem `?wm=` abre `Meus Rascunhos`; na seção ou com `?wm=` vazio seleciona a aba padrão `maintenance` sem erro | Slug desconhecido (`?wm=x`): fallback silencioso para `maintenance` + `replaceState` sem banner de erro; usuário sem permissão: ignora `?wm=` | Aba correspondente monta (`1/5`) com `aria-selected="true"` e URL sincronizada (`?wm=<slug>`) |
| **Troca de aba (keep-alive)** | Primeira visita em aba `lazy`: `DeferredBoundary` (`role="status"`, `aria-live="polite"`, spinner `motion-reduce:animate-none` + `"Carregando o editor de …"`) | `N/A` — sempre há uma aba selecionada entre as 5 | Falha ao carregar chunk ou dados isola o erro na aba ativa; as outras 4 abas continuam clicáveis | Reexibição instantânea de abas já visitadas via `hidden`, preservando inputs em foco, `busy` de publish em curso e banner `outcome` |
| **Modo manutenção** (`SidebarMaintenanceToggle`, no pé da sidebar desde a #198 — a aba saiu do `tablist`) | “Verificando…” + ponto âmbar (`:211-218`), bloco com `aria-busy` (`:202`) | `N/A` — estado booleano único; quando as envs da Cloudflare não existem (`configured: false`), cai em **Indisponível** com o `hint` das envs (`:134-139`) | `Indisponível` + mensagem + `hint`/detalhe redigido da Cloudflare + botão “Tentar de novo” (`:219-272`); erro do `POST` ⇒ toast de erro + `Indisponível` (`:185-189`) | status **● Site no ar** / **● Em manutenção** relido da API (`:275-286`) + toast “Modo manutenção ATIVADO…” / “Modo manutenção desativado…” (`:179-184`) |
| **Aba 2 · Cabeçalho e menus** (`WebmasterNavigationPanel`) | (1) `DeferredBoundary` `"Carregando o editor de cabeçalho…"`; (2) painel `"Carregando o cabeçalho…"` (`:205-208`) | **Dependência herdada (`area-webmaster.md` §3, gap P1 fora do `#153`):** sem `header_main` ou sem itens, exibe lista vazia hoje (microcopy reservado: `"O cabeçalho está vazio."` + CTA `"Adicionar item de menu"`) | Load error (`role="alert"` + `"Tentar de novo"`); `actionError` inline + toast; `ValidationSummary` pré-publish; banner `outcome` vermelho no publish | Toasts por mutação (`"Item adicionado."`, `"Ordem atualizada."`, `"Item removido do cabeçalho."`) + `outcome` verde (`role="status"`) com link `"Ver Pull Request"` |
| **Aba 3 · Rodapé** (`WebmasterFooterPanel`) | (1) `DeferredBoundary` `"Carregando o editor de rodapé…"`; (2) painel `"Carregando o rodapé…"` (`:276-279`) | Menu `footer_columns` ausente no banco: aviso âmbar `role="alert"` (`:291-296`). Menu sem colunas: lista vazia hoje (gap P1 em `area-webmaster.md`: `"O rodapé está sem colunas."` + CTA `"Adicionar coluna"`) | Load error (`role="alert"` + `"Tentar de novo"`); `actionError` inline + toast; `ValidationSummary`; `outcome` erro | Toasts (`"Coluna adicionada."`, `"Texto do rodapé salvo."`, `"Rodapé atualizado."`) + `outcome` verde (`"Pull Request #N aberto para o rodapé."` + `"Ver Pull Request"`) |
| **Aba 4 · Categorias** (`WebmasterCategoriesPanel`) | (1) `DeferredBoundary` `"Carregando o editor de categorias…"`; (2) painel `"Carregando as categorias…"` (`:157-160`) | Sem categorias ativas: lista vazia hoje (gap P1 em `area-webmaster.md`: `"Nenhuma categoria ativa."` + CTA `"Recarregar categorias"`) | Load error (`role="alert"` + `"Tentar de novo"`); `actionError` (`409 CATEGORY_IN_USE` etc.); `ValidationSummary`; `outcome` erro | Toasts (`"Categoria atualizada."`, `"Categoria arquivada."`) + `outcome` verde (`"Pull Request #N aberto para as categorias."` + `"Ver Pull Request"`) |
| **Aba 5 · FAQ** (`WebmasterFaqPanel`) | (1) `DeferredBoundary` `"Carregando o editor de FAQ…"`; (2) painel `"Carregando o FAQ…"` (`:228-231`) | Prévia exibe `"Nenhum grupo com perguntas ainda."` (`:327`). Lista de editor sem grupos: gap P1 em `area-webmaster.md` (`"Nenhum grupo de perguntas ainda."` + CTA `"Criar primeiro grupo"`) | Load error (`role="alert"` + `"Tentar de novo"`); `actionError`; `ValidationSummary`; `outcome` erro | Toasts (`"Grupo adicionado."`, `"Pergunta atualizada."`, `"Ordem dos grupos atualizada."`) + `outcome` verde (`"Pull Request #N aberto para o FAQ."` + `"Ver Pull Request"`) |

## 4. Microcopy (textos finais em pt-BR)

Todos os textos abaixo são **finais** (o `@dev` não improvisa rótulos). A coluna **Status** distingue o que é novo/corrigido na `#153` do que é preservado intacto dos painéis.

| Elemento | Texto (pt-BR) | Status na `#153` | Observação (tom, `aria-*`) |
| :--- | :--- | :--- | :--- |
| Eyebrow da área | `Estrutura do Portal` | Mantido (`App.tsx:1300`) | `font-mono uppercase tracking-wider` |
| Título da área (`<h2>`) | `Área do Webmaster` | Mantido (`App.tsx:1302`) | `tabIndex={-1}` ao entrar na seção |
| Subtítulo da área | `Edite a operação e a estrutura do portal — manutenção, cabeçalho, rodapé, categorias e FAQ. Cada publicação abre um Pull Request no repositório do site.` | **Corrigido** (substitui `App.tsx:1304-1305`) | Remove o texto obsoleto `"planejados para a Fase 3"` |
| Nome acessível da `tablist` (`Label`) | `Módulos da Área do Webmaster` | **Novo** | Exclusivo para `aria-label` do `role="tablist"` |
| Rótulo decorativo do grupo 1 | `Operação` | **Novo** | `aria-hidden="true"` — organiza visualmente a 1ª aba |
| Rótulo decorativo do grupo 2 | `Conteúdo do site` | **Novo** | `aria-hidden="true"` — organiza visualmente as abas 2–5 |
| Aba 1 (`maintenance`) | `Modo manutenção` | **Novo** | Curto, verbo-objeto claro; `id="wm-tab-maintenance"` |
| Aba 2 (`header`) | `Cabeçalho e menus` | **Novo** | Alinhado ao `<h3>` do `WebmasterNavigationPanel` |
| Aba 3 (`footer`) | `Rodapé` | **Novo** | Alinhado ao `<h3>` do `WebmasterFooterPanel` |
| Aba 4 (`categories`) | `Categorias` | **Novo** | Conciso para caber na linha única em desktop |
| Aba 5 (`faq`) | `FAQ` | **Novo** | Conciso para caber na linha única em desktop |
| Loading de chunk (`DeferredBoundary`) | `Carregando o editor de cabeçalho…` · `…o editor de rodapé…` · `…o editor de categorias…` · `…o editor de FAQ…` | Mantido (`App.tsx:1311-1324`) | `role="status"` + `aria-live="polite"` |
| Lista inferior `WEBMASTER_AREAS` | *(removida)* | **Removido** (`App.tsx:1326-1340`) | Dobrada nas 5 abas (spec §9 P1) |
| Placeholders internos | `/rota/ ou https://…` (destinos em Cabeçalho, Rodapé e FAQ) | Mantido (`Webmaster*Panel.tsx`) | `N/A` no container de abas (não há input no shell) |
| Botões de ação nos painéis | `Ativar manutenção` / `Desativar manutenção` · `Item de menu` · `CTA` · `Coluna` · `Grupo` · `Publicar via PR` | Mantido (`docs/ux/area-webmaster.md` §4.1) | Preservar exatamente para compatibilidade com testes e leitura |
| Validação interna e de URL | Pré-publish: `Revisar o cabeçalho / o rodapé / as categorias / o FAQ antes de publicar` + `ValidationSummary` em pt-BR (sem `snake_case`); `?wm=` inválido: *(silencioso → `Modo manutenção`)* | Mantido + **Novo** (spec B1) | Nunca expor chaves cruas (`fonte_url`, `header_main` sem contexto); URL digitada errada não gera alerta |
| Erro de rede nos painéis + ação | `Falha ao carregar o estado do modo manutenção.` / `Falha ao carregar o cabeçalho.` / `…o rodapé.` / `…as categorias.` / `…o FAQ.` + botão `Tentar de novo` | Mantido (`Webmaster*Panel.tsx`) | `role="alert"` isolado na aba com falha |
| Falha de chunk na aba + ações | `Falha ao carregar o editor de cabeçalho.` / `…o editor de rodapé.` / `…o editor de categorias.` / `…o editor de FAQ.` + botões `Tentar de novo` e `Recarregar a página` | **Novo** (R2-3) | `role="alert"` isolado na aba; `Recarregar a página` chama `window.location.reload()` para o caso de chunk 404 pós-deploy |
| Erro de render do editor já carregado | `Falha ao exibir o editor de cabeçalho.` / `…o editor de rodapé.` / `…o editor de categorias.` / `…o editor de FAQ.` | **Novo** (N-1) | Mesma caixa do alerta de chunk, com mensagem distinta; o `componentDidCatch` loga só o nome do erro e o rótulo da aba (sem URL com query nem dado de usuário) |

## 5. Acessibilidade WCAG 2.2 AA (foco, teclado/`Esc`, `aria-*`, contraste, `reduced-motion`)

- **Padrão de abas (WAI-ARIA APG Tabs — ativação automática):**
  - Container da barra: `role="tablist"` + `aria-label="Módulos da Área do Webmaster"` (não usar `aria-orientation="vertical"` pois a barra é horizontal mesmo quando quebra em grupos no mobile).
  - Cada aba: `<button type="button" role="tab" id="wm-tab-<slug>" aria-selected={activeTab === slug} aria-controls="wm-panel-<slug>" tabIndex={activeTab === slug ? 0 : -1}>`.
  - Cada painel: `<div role="tabpanel" id="wm-panel-<slug>" aria-labelledby="wm-tab-<slug>" tabIndex={0} hidden={activeTab !== slug}>`.
  - Wrappers estruturais de grupo (`Operação` e `Conteúdo do site`) dentro de `role="tablist"` **devem** usar `role="none"` (e os rótulos/divisor devem usar `aria-hidden="true"`), garantindo que nenhum nó de papel estranho quebre a regra `aria-required-children` do `axe-core`.
- **Foco:**
  - Ao **entrar** na seção `webmaster` (pelo menu superior ou ao abrir a aplicação com `?wm=<slug>`), mover o foco programaticamente para o `<h2>Área do Webmaster</h2>` (`tabIndex={-1}`, igual ao padrão `titleRef.current?.focus()` de `apps/web/src/components/review/ReviewWorkspace.tsx:194-196`). Esse efeito dispara **apenas na entrada** da seção — **nunca** ao alternar de aba dentro dela.
  - Ao trocar de aba por **clique** ou **setas**, o foco **permanece no botão da aba recém-selecionada** (padrão APG Tabs; nunca pular o foco para dentro do painel ao navegar com `←`/`→`, pois impediria o usuário de continuar percorrendo as abas).
  - Pressionar `Tab` a partir da aba ativa entra diretamente no `<div role="tabpanel">` visível (e em seguida nos controles do painel ativo). Abas ocultas têm `hidden` (`display: none`), ficando 100% fora da ordem de tabulação e da árvore de acessibilidade.
- **Teclado e hierarquia do `Esc`:**
  - **`ArrowRight`:** move foco e ativa a próxima aba (da última `faq` dá a volta para `maintenance`).
  - **`ArrowLeft`:** move foco e ativa a aba anterior (da primeira `maintenance` dá a volta para `faq`).
  - **`Home`:** move foco e ativa a primeira aba (`maintenance`).
  - **`End`:** move foco e ativa a última aba (`faq`).
  - **`Enter` / `Espaço`:** ativação nativa do `<button>` (idempotente se a aba já estiver ativa pela ativação automática).
  - **Hierarquia do `Esc` (`../padroes-componentes-e-decisoes.md` §2.4 e DS §6.1):**
    1. Se houver `InlineConfirm` aberto na aba ativa (confirmação de manutenção ou remoção de item/coluna/grupo/categoria), `Esc` **cancela a confirmação** e mantém o usuário na mesma aba.
    2. **Contrato de segurança para keep-alive:** se o usuário abrir um `InlineConfirm` e trocar de aba sem cancelar, a confirmação anterior **não** pode continuar interceptando `Esc` no `document` enquanto estiver `hidden`. O `@dev` deve passar uma prop opcional `isActive = true` aos painéis para fechar confirmações pendentes quando `isActive` virar `false` **ou** desligar o listener de `InlineConfirm` via `disabled={busy || !isActive}` (mantendo `isActive = true` por padrão para preservar intactas as suítes unitárias isoladas `webmaster-*.test.tsx`).
    3. Sem confirmação aberta, `Esc` dentro da Área do Webmaster **não** troca de aba e **não** fecha a seção.
- **ARIA e Live Regions:**
  - `DeferredBoundary` anuncia `"Carregando o editor de …"` via `role="status"` + `aria-live="polite"`.
  - Cada painel mantém `aria-busy={busy}` no `<section>`, `role="status"` no badge de manutenção e no `outcome` de publish, e `role="alert"` em erros persistentes e `ValidationSummary`.
  - Evitar anúncio duplo: toasts de CRUD continuam no `ToastProvider` (`aria-live="polite"`); resultados de publish em `outcome` permanecem `role="status"`.
- **Contraste (WCAG 1.4.3 e 1.4.11):**
  - Pares calculados sobre os tokens reais de `apps/web/src/index.css:16-31`:
    - `--ink` (`#1A1918`) sobre `--surface-pure` (`#FFFFFF`): **17,56:1** ✅ · sobre `--bg-paper` (`#FAF6EF`): **16,30:1** ✅
    - `--ink-secondary` (`#3D3A36`) sobre `--surface-pure`: **11,31:1** ✅ · sobre `--surface-subtle` (`#F3ECE1`): **9,64:1** ✅
    - `--ink-muted` (`#665F57`) sobre `--surface-pure`: **6,29:1** ✅ · sobre `--surface-card` (`#FDFBF7`): **6,08:1** ✅
    - `--accent` (`#C41E3A`) sobre `--surface-pure`: **5,84:1** ✅ · sobre `--accent-soft` sobre `#FFFFFF` (`#FAEBED`): **5,06:1** ✅ (hover `--accent-hover` `#9B162D` sobre `--accent-soft`: **7,14:1** ✅ · sobre `--surface-pure`: **8,25:1** ✅)
    - Alvo D8 (`#9e1526` sobre `#fafafa`: **7,77:1** ✅ · sobre D8 `--accent-soft` em `#fafafa` `#F2E5E7`: **6,62:1** ✅ · `#67665f` sobre `#fafafa`: **5,52:1** ✅)
  - **Diferenciação sem depender só de cor (`1.4.1`):** aba ativa exibe **borda inferior de 2 px (`--accent`) + `font-semibold` + `--accent-soft`**, distinguível mesmo em monocromático ou daltonismo.
  - **Anel de foco (`2.4.7` / `1.4.11`):** `focus-visible:outline-2 focus-visible:outline-[var(--accent)]` (5,84:1 sobre `--surface-pure`, muito acima de 3:1).
- **Movimento (`prefers-reduced-motion`):**
  - Transições de hover/cor nas abas ≤ `150ms` com `motion-reduce:transition-none`; **zero** animação de entrada/deslize ao trocar de aba. Os spinners dos cinco painéis mantêm `motion-reduce:animate-none` e o spinner de `DeferredBoundary.tsx:39` deve receber `motion-reduce:animate-none`.
- **Critérios WCAG 2.2 AA cobertos:**
  `1.3.1` (Info e Relações), `1.4.1` (Uso de Cor), `1.4.3` (Contraste Mínimo), `1.4.10` (Reflow), `1.4.11` (Contraste Não Textual), `2.1.1` (Teclado), `2.4.3` (Ordem de Foco), `2.4.7` (Foco Visível), `2.4.11` (Foco Não Obscurecido — aplicar `scroll-mt-20` no `<h2>`, nos botões de aba e nos `tabpanel`s para compensar o `<header className="sticky top-0 ...">` com `h-14` de `App.tsx:990-991`), `2.5.8` (Tamanho do Alvo ≥ 24 px, elevado para ≥ 44 px no mobile), `4.1.2` (Nome, Função, Valor) e `4.1.3` (Mensagens de Status).

## 6. Responsividade (mobile/desktop, toque ≥ 44 px, reflow 320 px / 200%)

| Breakpoint | Comportamento da Área do Webmaster e das abas | Alvo de toque |
| :--- | :--- | :--- |
| **320–639 px** (mobile / reflow) | Container com `p-4`; cabeçalho empilhado; os dois grupos de abas (`Operação` acima e `Conteúdo do site` logo abaixo) quebram com `flex-wrap` sem rolagem horizontal na página; painel ativo ocupa 100% da largura (editor acima, prévia abaixo, igual aos painéis atuais) | Abas com `min-h-11` (`44 px`) e `gap-1.5` entre botões (`≥ 44 px` de área útil) |
| **640–1023 px** (`sm` / `md`) | Barra de abas em **linha única** (ou quebra suave em `640 px` se zoom 200%) com divisor vertical 1 px (`hidden sm:inline-block`) entre `Operação` e `Conteúdo do site` | `min-h-11 sm:min-h-10` (≥ 40–44 px) |
| **≥ 1024 px** (`lg`) | `p-6`; barra de abas em **linha única** com folga no container `max-w-6xl`; dentro das abas 2–5, editor e pré-visualização seguem em `lg:grid-cols-2` | Ponteiro fino — `min-h-9` / `py-2` (`36–40 px`, bem acima de `2.5.8`) |
| **Zoom 200% / 320 px** | Zero rolagem horizontal no documento; todas as 5 abas continuam legíveis e clicáveis sem truncamento de texto (`whitespace-nowrap` seguro porque cada rótulo tem ≤ 17 caracteres) | ≥ 44 px em `pointer: coarse` |

> **Nota sobre alvos internos dos painéis:** os botões `h-7 w-7` (`28 px`) internos dos editores (`IconButton` de mover/remover em `Navigation`/`Footer`/`Categories`/`Faq`) seguem registrados como dívida separada (`U7` em `docs/ux/area-webmaster.md` §6–§7) — não fazem parte do container de abas do `#153`, mas **não** devem servir de modelo para os novos botões de aba (que obrigatoriamente atingem `min-h-11` no mobile).

## 7. Riscos e decisões abertas (PO)

| # | Risco / decisão | Impacto | Proposta / dono |
| :-: | :--- | :--- | :--- |
| **U1** | **Resolução de D1/D2/D3 da spec:** confirmamos `?wm=<slug>` em query string (com `replaceState`), keep-alive com `hidden` dentro da seção (sem modal ao trocar de aba) e linha única com grupos `Operação` × `Conteúdo do site` | **médio** — define a interface e o contrato de deep-link | **Proposta adotada neste doc.** Confirmação final do `PO` no **GATE 1** |
| **U2** | **Listener global de `Esc` em `InlineConfirm` dentro de aba `hidden`:** com keep-alive, um `InlineConfirm` deixado aberto numa aba oculta continuaria ouvindo `keydown` no `document` (`InlineConfirm.tsx:43-50`) | **médio** — `Esc` em outra aba cancelaria uma confirmação oculta ou colidiria com outra confirmação | `@dev` garante limpeza/desativação de confirmação pendente quando `isActive === false` (critério de aceite abaixo) |
| **U3** | **`WebmasterMaintenancePanel` síncrono vs. `React.lazy` (histórico — o painel foi removido na #198):** o controle passou ao `SidebarMaintenanceToggle`, que entra por `React.lazy` (`App.tsx:92-96`) em `Suspense` no slot da sidebar; os testes do toggle (`sidebar-maintenance.test.tsx`, `webmaster-tabs.test.tsx`) aguardam o chunk com `findByTestId` (`{ timeout: 5000 }` explícito em `sidebar-maintenance.test.tsx:61` e teto global de 5 s em `tests/setup.ts`) | **baixo** | **Resolvido na #198** — o toggle é `lazy` e a suíte aguarda o chunk |
| **U4** | **Budget de bundle (`451,40 / 456,00 kB` em `scripts/check-bundle-budget.mjs:21`):** folga inicial de apenas ~4,6 kB antes do teto | **médio** — importar ícones Lucide novos no chunk inicial pode quebrar o CI | **Proposta:** abas puramente textuais (sem novos ícones no chunk inicial) e `npm run check:bundle` obrigatório no PR do `@dev` |
| **U5** | **Poluição de `window.location.search` entre testes Vitest (jsdom):** testar `?wm=<slug>` altera `window.location` no mesmo ambiente jsdom compartilhado por testes do mesmo arquivo | **médio** — pode causar dependência de ordem entre testes | `@dev` deve restaurar `window.history.replaceState(null, '', '/')` no `afterEach` dos testes que navegam para Webmaster ou usam `?wm=` |
| **U6** | **Empty states e `WorkflowStatusBadge` dentro dos 4 editores (`area-webmaster.md` U3/U4/P1):** continuam pendentes nos painéis internos e fora do escopo do `#153` (spec §1) | **baixo** — não regride nada hoje, mas não resolve empty states internos | Manter fora do `#153` para preservar foco e TDD enxuto; tratar em card próprio de `area-webmaster.md` |
| **U7** | **Falta de cobertura `axe` em `wcag22aa` e na seção Webmaster (`tests/helpers/a11y.ts:16`):** hoje o axe roda WCAG 2.1 sem cobrir Webmaster | **médio** — garantia AA da nova barra de abas | Incluir verificação `auditA11y` no teste de `webmaster-tabs.test.tsx` (novas abas + painel ativo) + validação visual em 320 px e 1280 px |

### 7.1 Critérios de aceite visuais e de UX para o `@dev`

1. **Zero pilha vertical:** ao abrir a Área do Webmaster, apenas **um** painel fica visível por vez; a antiga lista estática `WEBMASTER_AREAS` no rodapé da seção (`App.tsx:1326-1340`) não é mais renderizada (e o import/mapa não usados em `App.tsx:33`, `:155-161` são limpos para atender `noUnusedLocals`).
2. **Cabeçalho atualizado:** o subtítulo não contém mais `"planejados para a Fase 3"` e exibe exatamente o texto da §4.
3. **Hierarquia e ordem das abas:** `role="tablist"` exibe, nesta ordem, o grupo `Operação` (**Modo manutenção**) separado visualmente do grupo `Conteúdo do site` (**Cabeçalho e menus**, **Rodapé**, **Categorias**, **FAQ**).
4. **Montagem sob demanda (1/4) e keep-alive (redesign da #198):** abrir a área sem `?wm=` monta apenas `WebmasterNavigationPanel` (nenhuma requisição `GET` é disparada para rodapé/categorias/FAQ na carga inicial); os 4 wrappers `role="tabpanel"` permanecem no DOM (`aria-controls` válido), e visitar outras abas carrega via `DeferredBoundary` na 1ª vez e preserva estado/publicação em andamento com `hidden` ao alternar. A aba `Modo manutenção` saiu do `tablist` (`TAB_ORDER = ['header', 'footer', 'categories', 'faq']`, `WebmasterTabs.tsx:57`) e o controle vive no pé da sidebar (`SidebarMaintenanceToggle`).
5. **Deep-link `?wm=<slug>` seguro:**
   - `?wm=header` / `footer` / `categories` / `faq` / `maintenance` abre diretamente a seção `webmaster` na aba correspondente (para `webmaster`);
   - `?wm=` vazio ou inválido cai silenciosamente em `maintenance` sem banner de erro;
   - para `escritor`, `revisor` ou não autenticado, `?wm=<slug>` **nunca** renderiza a seção nem dispara requisições de webmaster (confirmar em `app.test.tsx` que, além de `Cabeçalho (SiteHeader)` ausente, `tablist` e `webmaster-maintenance-panel` não montam);
   - trocar de aba usa `replaceState`; sair da seção `webmaster` limpa o parâmetro `wm` da URL.
6. **Teclado, foco e `Esc`:**
   - entrar na seção foca `<h2>Área do Webmaster</h2>` (`tabIndex={-1}`, com `scroll-mt-20`), sem roubar o foco ao trocar de aba;
   - roving tabindex (`0` apenas na aba ativa; `-1` nas demais) + `←`/`→`/`Home`/`End` com wrap-around movem foco e selecionam a aba;
   - `InlineConfirm` de uma aba `hidden` não reage a `Esc` enquanto outra aba está ativa.
7. **Responsividade, movimento e contraste:**
   - em `320 px` e zoom `200%`, nenhuma rolagem horizontal na página, os dois grupos de abas quebram de forma legível e cada botão de aba tem altura tocável `>= 44 px` (`min-h-11`);
   - aba ativa identificável sem depender só de cor (borda inferior `2 px` em `--accent` + `font-semibold` + `--accent-soft`, sem salto de 2 px ao alternar), com `motion-reduce:animate-none` também no spinner de `DeferredBoundary.tsx:39`, zero violações críticas/sérias no `auditA11y` e `npm run check:bundle` verde.
8. **Regressão:** as 5 suítes `webmaster-{maintenance,navigation,footer,categories,faq}.test.tsx` e `app.test.tsx` seguem verdes sem alteração de lógica interna dos painéis.
