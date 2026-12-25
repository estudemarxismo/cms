---
feature: area-webmaster
status: draft
issue: "#12, #13, #14, #30"
spec: docs/specs/estrutura-webmaster-workflow.md
telas:
  - area-webmaster
  - cabecalho-menus
  - rodape
  - categorias-do-atlas
  - faq
  - modo-manutencao
  - publicacao-estrutural-pr
data: 20/12/2026
---

# UX — Área do Webmaster (cabeçalho · rodapé · categorias · FAQ · manutenção)

> **Status do documento:** `draft` — retro-UX do que **já está em produção** (`apps/web`, issues `#12`,
> `#13`, `#14`, `#30`). Passa a `aprovado` no **GATE 1** junto com a spec
> `docs/specs/estrutura-webmaster-workflow.md` (lote 2 dos retro-specs — PR próprio).
> O que **não existe** está marcado como `novo` — o `@dev` não inventa texto, estado nem cor.

Este documento cobre a **superfície de edição estrutural do portal**: os cinco módulos que mudam o site
sem passar pelo fluxo de conteúdo (cabeçalho/menus, rodapé, categorias do Atlas, FAQ e o toggle de
manutenção) e a **publicação estrutural via PR**. O backend já está em produção e specado; **a UI é o gap**
(a spec declara “UI dos editores do Webmaster e o formato visual dos previews” como fora de escopo — este
doc é essa camada).

O foco é fechar o que a auditoria apontou como **`P1` — empty state ausente** em
`Webmaster{Categories,Footer,Navigation}Panel`, além de microcopy, estados de publicação e a11y.

## 0. Contexto · Issue · spec · telas afetadas

- **Issues:** `#12` (cabeçalho/menus), `#13` (rodapé), `#14` (categorias + FAQ), `#30` (modo manutenção),
  `#51` (CRUD + `workflow_status` por linha, base de todos).
- **Spec:** `docs/specs/estrutura-webmaster-workflow.md`
  — `risco_provisorio: alto` / `risco_efetivo: alto` · `contrato: 1.3.0` · ADRs `0012`, `0004`, `0002`.
  Os 4 endpoints de publicação e o toggle estão specados nos §2.1–§2.3; **nada neste doc contradiz o
  contrato** — onde a UI precisa de campo novo, está em §7.
- **Design System:** [`../design-system/README.md`](../design-system/README.md) — tokens, componentes,
  matriz de estados e a decisão **D8** (o CMS adota a paleta v2.3.0 do site para o preview ser fiel).
- **Regras de fluxo/teclado:** [`../padroes-componentes-e-decisoes.md`](../padroes-componentes-e-decisoes.md) §2.
- **Papel / persona:** **webmaster** (único papel que vê e edita; `permissions.canManageWebmaster`,
  `App.tsx:974`). `revisor` e `escritor` **não** veem a seção. O público do site consome os arquivos
  gerados (`src/data/navigation.ts`, `footer.ts`, `category-meta.ts`, `faq.ts`).

### 0.1 Telas / blocos afetados

| # | Tela / bloco | Rota / âncora | Componente | Ref |
| :-: | :--- | :--- | :--- | :--- |
| 1 | Área do Webmaster (índice dos módulos) | seção `webmaster` | inline no shell | `apps/web/src/App.tsx:1278-1323` |
| 2 | Modo manutenção | base da sidebar (desde a #198; saiu das abas do Webmaster) | `SidebarMaintenanceToggle` | `apps/web/src/components/shell/SidebarMaintenanceToggle.tsx:106` |
| 3 | Cabeçalho e menus | idem | `WebmasterNavigationPanel` + `HeaderPreview` | `WebmasterNavigationPanel.tsx:33`, `:519` |
| 4 | Rodapé | idem | `WebmasterFooterPanel` + `FooterPreviewView` | `WebmasterFooterPanel.tsx:76`, `:657` |
| 5 | Categorias do Atlas | idem | `WebmasterCategoriesPanel` + `CategoryEditor` | `WebmasterCategoriesPanel.tsx:36`, `:266` |
| 6 | FAQ | idem | `WebmasterFaqPanel` + `FaqGroupEditor` | `WebmasterFaqPanel.tsx:41` |
| 7 | Publicação estrutural via PR | botão em cada módulo | `PublishOutcome` inline (`role="status"`) | `WebmasterCategoriesPanel.tsx:245-258` (padrão repetido nos 4) |
| 8 | Pré-visualização desktop/mobile | dentro de 3, 4, 6 | `role="group"` + `aria-pressed` | `WebmasterFaqPanel.tsx:307-319`, `WebmasterFooterPanel.tsx:393` |

### 0.2 Como os módulos chegam à tela

`App.tsx:1278-1323` renderiza os cinco painéis **em sequência vertical**, cada um dentro de um
`DeferredBoundary` (código sob demanda) — ver `DeferredBoundary.tsx:27-47` (`role="status"` +
`aria-live="polite"` + “Carregando {label}…”). O índice de módulos `WEBMASTER_AREAS` aparece **depois**
dos editores (`App.tsx:1308-1322`), o que hoje é redundante (ver U1 em §7).

## 1. Fluxo do usuário

### 1.1 Caminho principal (webmaster → edita → valida → PR)

```mermaid
flowchart TD
    A["Login como webmaster /login"] --> B["Nav: Webmaster (App.tsx:974)"]
    B --> C["Área do Webmaster: 5 painéis em sequência"]
    C --> D{"Qual módulo?"}
    D -- "Cabeçalho" --> E1["Editar itens/submenus/CTA"]
    D -- "Rodapé" --> E2["Editar colunas/links/legais"]
    D -- "Categorias" --> E3["Editar número, título, token, descrição"]
    D -- "FAQ" --> E4["Editar grupos e perguntas"]
    D -- "Manutenção" --> E5["Ler estado real e alternar (com confirmação)"]

    E1 --> F["Salva imediatamente no banco (onBlur / onChange do select)"]
    E2 --> F
    E3 --> F
    E4 --> F

    F --> G{"ValidationSummary do módulo (pré-publicação)"}
    G -- "pendências" --> H["Lista de pendências + link para o campo"]
    H --> F
    G -- "sem pendências" --> I["Pré-visualização desktop/mobile (fiel ao site)"]
    I --> J["Publicar via PR"]
    J --> K["POST /api/webmaster/{scope}/publish"]
    K -- "ok" --> L["Banner verde: PR #N aberto + Ver Pull Request"]
    K -- "erro" --> M["Banner vermelho: mensagem + detalhe; corrigir e reenviar"]
    L --> N["Linhas do escopo viram workflow_status = pr_open"]
    N --> O["Merge no GitHub (fora do CMS)"]
    O --> P["Site regenera com o arquivo publicado"]
```

- **Caminho feliz:** entrar como webmaster → escolher o módulo → editar (o *save* é imediato, sem botão
  “Salvar” no módulo) → conferir o `ValidationSummary` → conferir o preview → **Publicar via PR** → abrir
  o link do PR → merge no GitHub.
- **Regra de ouro do fluxo:** o CMS **só** chega ao site pelo PR. Publicar não muda o site; **merge muda**.
  A UI não pode dizer “publicado” quando o PR está aberto (§3, `Success`).

### 1.2 Caminhos de erro (cada um com saída)

```mermaid
flowchart LR
    A["carregar o módulo"] --> B{"GET do módulo"}
    B -- "falha" --> C["role=alert + 'Tentar de novo' (recarrega só o painel)"]
    B -- "ok, menu ausente (rodapé)" --> D["Alerta âmbar: menu não existe neste banco + instrução de semear"]
    B -- "ok, lista vazia" --> E["Empty state novo: explica + CTA de criação (ou de recarga)"]

    F["editar campo"] --> G{"PATCH/POST"}
    G -- "400 VALIDATION_ERROR" --> H["Erro inline do painel (role=alert) + toast"]
    G -- "403" --> I["Sessão sem papel: 'Sua conta não tem permissão…'"]
    G -- "409 / 5xx" --> H

    J["publicar"] --> K{"POST publish"}
    K -- "400 NAVIGATION/FAQ_VALIDATION_ERROR" --> L["Banner vermelho com a mensagem da API (já em pt-BR)"]
    K -- "503 PUBLISHER_NOT_CONFIGURED" --> M["Banner vermelho + runbook (App sem chave)"]
    K -- "409 STALE / branch existente" --> N["Banner vermelho com instrução de reenviar do zero"]
    K -- "ok" --> O["Banner verde + link do PR"]

    P["toggle de manutenção"] --> Q{"POST toggle"}
    Q -- "503 MAINTENANCE_NOT_CONFIGURED" --> R["Alerta âmbar com as 3 envs a definir"]
    Q -- "502 CLOUDFLARE_API_ERROR" --> S["Banner vermelho: estado NÃO confirmado + detalhe cfCode"]
    Q -- "403" --> T["Mensagem de permissão (webmaster only)"]
```

- **Carregar:** cada painel tem seu próprio ciclo `loading | ready | error` — falha em um **não** derruba os
  outros três (`WebmasterNavigationPanel.tsx:45-58`); o toggle de manutenção lê o `GET` por conta própria, com `Indisponível` + “Tentar de novo” isolado no pé da sidebar (`SidebarMaintenanceToggle.tsx:129-149`).
- **Editar:** erro de escrita aparece **duas vezes** (inline no painel + toast) — proposital: o toast
  confirma a tentativa, o inline fica legível para leitura de tela (`role="alert"`).
- **Publicar:** o erro é **persistente** e acionável (nunca só toast). A mensagem vem da API já em pt-BR
  (spec §2.3) — a UI **não** reescreve.
- **Manutenção:** o estado é **relido da API** depois do toggle; não há atualização otimista
  (`SidebarMaintenanceToggle.tsx:176-184`).

## 2. Componentes e Design System

Regra: **reusar antes de criar**. Tudo abaixo já existe em `apps/web/src/components/` — o que é `novo`
está isolado no fim da tabela com justificativa.

| Elemento | Componente reutilizado | Tokens / classes | Observação |
| :--- | :--- | :--- | :--- |
| Casca do painel | `<section className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)] p-5">` + `aria-busy={busy}` | `--border-hairline`, `--surface-card` | padrão idêntico nos 5 painéis (`WebmasterCategoriesPanel.tsx:134-139`) |
| Ícone + título do módulo | cabeçalho inline (ícone Lucide `aria-hidden` + `h3.font-display`) | `--accent`, `--accent-soft` | não criar `PanelHeader` — é 6 linhas repetidas |
| Campos | `FormField` (`components/forms/FormField.tsx`) | `cms-input`, `--border-control` | label + `aria-describedby` |
| Erro de campo | `FormField` + `aria-invalid` | `--accent` (foco) | erro textual, nunca só borda |
| Resumo de pendências | `ValidationSummary` (`forms/ValidationSummary.tsx:35`) | `role="alert"`, `--red-*` do tema | link por item → `focusFieldById` (`:19-33`) |
| Confirmação inline | `InlineConfirm` (`forms/InlineConfirm.tsx:18`) | `compact` (ícone) e `layout="banner"` (`role="alertdialog"`) | foco inicial no **Cancelar** (`:37-39`), `Esc` cancela (`:41-52`) |
| Carregando painel | `role="status"` + `Loader2` | `motion-reduce:animate-none` | texto “Carregando …” (não spinner sozinho) |
| Carregando chunk | `DeferredBoundary` (`DeferredBoundary.tsx:27`) | `cms-card`, `min-h-40` | evita salto de layout |
| Feedback de sucesso | `useToast()` (`ToastProvider`) | `aria-live="polite"` (`:138`), 5 s (erro 6,5 s, `:114`) | máximo 4 toasts (`:118`) |
| Erro de ação | `<p role="alert">` no painel + toast | `--red` tint | persistente até a próxima ação |
| Resultado do publish | bloco `role="status"` com link “Ver Pull Request” | `emerald`/`red` tints | padrão já usado nos 4 módulos |
| Alternância desktop/mobile do preview | `role="group" aria-label="Dispositivo de pré-visualização"` + `aria-pressed` | `--accent-soft` na ativa | `WebmasterFaqPanel.tsx:307-319` |
| Interruptor de manutenção | `<button role="switch" aria-checked aria-describedby>` | `--border-control`, vermelho quando ativo | `SidebarMaintenanceToggle.tsx:287-306` |
| Tabela de módulos | `<ul class="grid gap-3 sm:grid-cols-2">` | `--surface-card` | `App.tsx:1308-1322` |
| **Estado vazio (novo)** | `EmptyState` — `components/feedback/EmptyState.tsx` | `cms-card`, `--ink`, `--ink-muted`, `--accent` | **novo**: 6 lugares precisam do mesmo bloco (5 vazios + 1 “menu ausente”); hoje não existe nenhum |
| **Selo de status por linha (novo)** | `WorkflowStatusBadge` — `components/feedback/WorkflowStatusBadge.tsx` | mesmos pares do `STATUS_BADGE_STYLES` (`App.tsx:162-169`) | **novo**: `workflowStatus` já vem da API (`faq-editor.ts:20`, `navigation-editor.ts:27`) e **não é renderizado**; extrair o mapa do `App.tsx` evita 5 cópias |
| **Navegação interna da área (novo, opcional)** | `AreaSubnav` — âncoras com `aria-current="true"` | `cms-nav-link` | **novo**: 5 painéis em sequência = ~2.500 px de rolagem; decisão em §7/U8 |

- **Componente novo:** `EmptyState` e `WorkflowStatusBadge` (justificados na tabela). Nada mais.
- **Tokens proibidos de inventar:** o preview **não** usa hex solto — usa os tokens do site via D8
  (`../design-system/README.md` §8). Cores semânticas de status são **gap declarado** no DS (§1.5):
  enquanto não houver token, usar os pares Tailwind já em uso (`amber-50/900`, `rose-50/900`,
  `emerald-50/900`, `sky-50/900`) **com contraste medido** (§5).

## 3. Matriz de estados (tela/bloco × Loading · Empty · Error · Success)

Nenhuma célula em branco. `N/A` sempre com motivo.

| Tela / bloco | Loading | Empty | Error | Success |
| :--- | :--- | :--- | :--- | :--- |
| **Área do Webmaster** (índice, `App.tsx:1278`) | `DeferredBoundary` por painel + “Carregando o editor de …” (sem layout shift) | `N/A` — a área sempre tem os 5 módulos (não depende de dados) | `N/A` — a área não faz request próprio; cada painel trata o seu | `N/A` — container sem ação própria |
| **Cabeçalho e menus** (`WebmasterNavigationPanel`) | `role="status"` + “Carregando o cabeçalho…” (`:204-209`) | **novo** — 2 casos: (a) **sem menu** (`menus=[]` → hoje `ready` sem corpo nenhum, `:49-53`): “Nenhum menu de cabeçalho configurado.” + CTA “Criar menu do cabeçalho”; (b) **menu sem itens**: “O cabeçalho está vazio.” + CTA “Adicionar item de menu” (foca `nav-add-item`) | `role="alert"` com `loadError` + botão “Tentar de novo” (`:211-218`); erro de escrita inline (`:222-226`) | Toast “Item adicionado.” / “Ordem atualizada.” / “Item removido.”; publish → banner `role="status"` verde + “Ver Pull Request” (`:354-367`) |
| **Rodapé** (`WebmasterFooterPanel`) | `role="status"` + “Carregando o rodapé…” (`:276-280`) | **menu ausente** já existe (âmbar, `role="alert"`, `:291-296`); **novo** — menu sem colunas: “O rodapé está sem colunas.” + CTA “Adicionar coluna” | `role="alert"` + “Tentar de novo” (`:283-289`); erro de escrita inline (`:301`) | Toast por operação (“Coluna atualizada.”); publish → banner verde + link do PR (`:429`) |
| **Categorias do Atlas** (`WebmasterCategoriesPanel`) | `role="status"` + “Carregando as categorias…” (`:156-161`) | **novo** — `active.length === 0`: “Nenhuma categoria ativa.” + texto “O portal depende das 6 categorias canônicas.” + CTA “Recarregar categorias” (não há rota de *seed*; ver U5) | `role="alert"` + “Tentar de novo” (`:163-170`); erro de escrita (`:174-178`); pendências no `ValidationSummary` (`:179-181`) | Toast “Categoria atualizada.” / “Categoria arquivada.”; publish → banner `role="status"` + link (`:245-258`) |
| **FAQ** (`WebmasterFaqPanel`) | `role="status"` + “Carregando o FAQ…” (`:227-232`) | **novo** — sem grupos: “Nenhum grupo de perguntas ainda.” + CTA “Criar primeiro grupo” (**e** manter o vazio do preview, `:326-327`) | `role="alert"` + “Tentar de novo” (`:234-241`); erro de escrita (`:245-249`); pendências (`:250-252`) | Toast “Grupo atualizado.” / “Pergunta atualizada.” / “Pergunta removida.”; publish → banner + link (`:373-386`) |
| **Modo manutenção** (`SidebarMaintenanceToggle`) | “Verificando…” com ponto âmbar (`:211-218`), bloco com `aria-busy` (`:202`) | `N/A` — estado único booleano; `configured: false` e falha do `GET` caem em **Indisponível** (`:134-139`), não em vazio | `Indisponível` + mensagem + `hint` (envs `CLOUDFLARE_*`) + `Detalhe da Cloudflare` (502) + botão “Tentar de novo” (`:219-272`); falha do `POST` ⇒ toast de erro + `Indisponível` (`:185-189`) | status **● Site no ar** / **● Em manutenção** relido do `GET` após o `POST` (`:275-286`, `:176-184`) + toast “Modo manutenção ATIVADO/desativado…” (`:179-184`) |
| **Publicação estrutural via PR** (4 módulos) | botão com `Loader2` + `disabled` + `aria-busy` no `<section>` + texto “Publicando…” (só o rótulo muda; botão mantém largura) | `N/A` — a ação só existe com conteúdo carregado | banner `role="alert"`/vermelho com a mensagem da API; sem retry automático (o reenvio é do usuário) | banner `role="status"` verde “Pull Request #N aberto para …” + link; linha do escopo passa a `PR aberto` |
| **Preview (desktop/mobile)** | herda o loading do painel (é render local, sem rede) | **FAQ** já tem “Nenhum grupo com perguntas ainda.” (`:326-327`); **novo** para cabeçalho/rodapé/categorias: “Nada para pré-visualizar.” | `N/A` — render local, sem chamada | atualiza a cada edição (sem toast) |

### 3.1 Estados do `workflow_status` por linha (o que o selo novo deve mostrar)

O contrato usa o enum canônico (`ALLOWED_STATUS_TRANSITIONS`, `apps/api/src/services/editorial-workflow.ts:28-35`).

| Estado | Rótulo na UI (pt-BR) | Quando aparece | Cor/token |
| :--- | :--- | :--- | :--- |
| `draft` | **Rascunho** | linha editável, ainda não publicada | neutro (`--surface-subtle`, `--ink-secondary`) |
| `in_review` | **Em revisão** | transição manual (hoje não usada pelos painéis) | âmbar (`amber-50/900`) |
| `changes_requested` | **Ajustes solicitados** | devolvida para correção | rosa (`rose-50/900`) |
| `pr_open` | **PR aberto** | **após publicar** — o estado real de tudo que foi enviado | azul (`sky-50/900`) |
| `published` | **Publicado** | **inalcançável hoje** (não há reconciliação pós-merge — U2) | verde (`emerald-50/900`) |
| `archived` | **Arquivado** | soft delete | cinza (`stone-100/700`) |

> **Regra de honestidade:** como o webhook só reconcilia **conteúdo** (spec, “fora de escopo: reconciliação
> pós-merge dos itens estruturais — decisão aberta D1”), o selo **não** pode prometer `published`. Depois do
> publish a UI mostra **“PR aberto — aguardando merge no GitHub”** e o link do PR. Ver U2.

## 4. Microcopy (textos finais em pt-BR)

### 4.1 Textos existentes que **permanecem** (não reescrever)

| Elemento | Texto |
| :--- | :--- |
| Título da área | `Área do Webmaster` |
| Eyebrow da área | `Estrutura do Portal` |
| Subtítulo do cabeçalho | `Edite os itens do cabeçalho, submenus e o CTA. As alterações são salvas imediatamente; publicar abre um Pull Request no repositório do site.` |
| Subtítulo do rodapé | `Edite as colunas, os links e os textos institucionais do rodapé. As alterações são salvas imediatamente; publicar abre um Pull Request no repositório do site.` |
| Subtítulo das categorias | `Edite os metadados das categorias do acervo. O portal recusa publicar se um slug ainda referenciado por conteúdos for removido. Publicar abre um Pull Request no repositório do site.` |
| Subtítulo do FAQ | `Edite os grupos, as perguntas/respostas e a ordem do FAQ de /estudantes/faq/. Publicar abre um Pull Request no repositório do site.` |
| Subtítulo da manutenção | `Liga/desliga a página de manutenção do portal inteiro — todas as rotas públicas passam a redirecionar para /manutencao.` |
| Botão de publish (4 módulos) | `Publicar via PR` |
| Estado do publish | `Sem pendências — pronto para publicar.` · `{n} pendência(s) impedem a publicação.` |
| Erro de carga (padrão) | `Falha ao carregar o cabeçalho.` / `…o rodapé.` / `…as categorias.` / `…o FAQ.` / `Falha ao carregar o estado do modo manutenção.` + botão `Tentar de novo` |
| Erro de escrita (padrão) | `Não foi possível salvar a alteração.` |
| Confirmação de manutenção (ativar) | `Ativar o modo manutenção do site?` · descrição `Todo o portal público passará a redirecionar para /manutencao. Nenhum visitante verá o site normal até o modo manutenção ser desativado.` · botão `Ativar manutenção` |
| Confirmação de manutenção (desativar) | `Desativar o modo manutenção?` · descrição `O portal público voltará a ficar disponível para todos os visitantes.` · botão `Desativar manutenção` |
| Badge de manutenção | `ATIVO` / `inativo` |
| Aviso de não configurado | `Toggle de manutenção não configurado neste ambiente` + `Defina CLOUDFLARE_API_TOKEN, CLOUDFLARE_ZONE_ID e CLOUDFLARE_MAINTENANCE_RULE_ID no ambiente do CMS para habilitar o toggle.` |
| Confirmação de arquivar categoria | `Arquivar a categoria?` |

### 4.2 Textos **novos** (a implementar exatamente assim)

| Elemento | Texto (pt-BR) | Observação (tom, aria) |
| :--- | :--- | :--- |
| Empty — cabeçalho sem menu | Título `Nenhum menu de cabeçalho configurado.` · corpo `O site usa o menu “header_main” como cabeçalho. Crie o menu para começar a editar.` · CTA `Criar menu do cabeçalho` | só quando `menus.length === 0`; CTA cria `header_main` |
| Empty — cabeçalho sem itens | Título `O cabeçalho está vazio.` · corpo `Adicione o primeiro item de menu para montar a navegação do site.` · CTA `Adicionar item de menu` | CTA move o foco para `nav-add-item` |
| Empty — rodapé sem colunas | Título `O rodapé está sem colunas.` · corpo `Monte as colunas do rodapé: institucional, acervo, ajuda e legal.` · CTA `Adicionar coluna` | máximo 4 colunas (`footer-editor.ts:17`) |
| Empty — categorias | Título `Nenhuma categoria ativa.` · corpo `O portal depende das 6 categorias canônicas do Atlas. Restaure as categorias pela migração de seed ou peça ao suporte.` · CTA `Recarregar categorias` | **não** oferecer “criar” (slug é canônico) |
| Empty — FAQ sem grupos | Título `Nenhum grupo de perguntas ainda.` · corpo `Agrupe as perguntas por tema (ex.: “Primeiros passos”, “Conta e privacidade”).` · CTA `Criar primeiro grupo` | máximo 12 grupos (`faq-editor.ts:84`) |
| Empty — preview (genérico) | `Nada para pré-visualizar.` | herda `--ink-muted`; `aria-hidden="false"` (é conteúdo informativo) |
| Selo de status | `Rascunho` · `Em revisão` · `Ajustes solicitados` · `PR aberto` · `Publicado` · `Arquivado` | texto **sempre** presente (nunca só cor) |
| Aviso pós-publish | `PR aberto — aguardando merge no GitHub. O site só muda depois do merge.` | `role="status"`; substitui a leitura de “publicado” |
| Ação de atualizar estado | `Atualizar status` | recarrega o módulo (sem otimismo) |
| Erro de publish (fallback) | `Não foi possível publicar o cabeçalho.` / `…o rodapé.` / `…as categorias.` / `…o FAQ.` | quando a API não devolve mensagem |
| Erro de papel (403) | `Sua conta não tem permissão para alterar o modo manutenção (ação restrita ao webmaster).` | texto já existe em `SidebarMaintenanceToggle.tsx:70-75` |
| Confirmação de exclusão (FAQ) | `Remover a pergunta?` / `Remover o grupo e suas perguntas?` | `InlineConfirm` compacto |
| Título do índice de módulos (se mantido) | `Módulos da estrutura` | remove a promessa de “planejados” (U1) |

### 4.3 Textos a **corrigir** (bug de microcopy)

| Onde | Hoje | Deve ser |
| :--- | :--- | :--- |
| `App.tsx:1285-1288` | `Módulos estruturais planejados para a Fase 3: gestão visual do cabeçalho, rodapé, menus de navegação, categorias e FAQ.` | `Edite a estrutura do portal — cabeçalho, rodapé, categorias, FAQ e manutenção. Cada publicação abre um Pull Request no repositório do site.` |
| `App.tsx:1308-1322` | lista `WEBMASTER_AREAS` crua (`header`/`footer`/…) **depois** dos editores | remover **ou** transformar em `AreaSubnav` no topo (§7/U8) |

## 5. Acessibilidade — WCAG 2.2 AA

- **Foco:** ao entrar na seção, o foco vai para o `<h2>` da área (`tabIndex={-1}`) — sem “pular” para o
  primeiro input. Ordem de tabulação = ordem visual: manutenção → cabeçalho → rodapé → categorias → FAQ.
  Dentro de cada painel: título → ações de criação → campos → ações de linha → publicar.
- **Teclado:** `Esc` segue a hierarquia de [`../design-system/README.md`](../design-system/README.md) §6.1
  (do mais interno para o mais externo): `InlineConfirm` aberto → `Esc` cancela; sem confirmação aberta →
  `Esc` não faz nada (não há modal na área). `Ctrl/Cmd+Enter` **não** se aplica aqui (o save é imediato por
  campo) — **não** adicionar.
- **ARIA obrigatório:**
  - `aria-busy` no `<section>` do painel durante escrita/publicação (`*Panel.tsx`, todos).
  - `role="status"` na linha de carregamento, no badge de manutenção e no resultado do publish.
  - `role="alert"` em erro de carga, erro de escrita e `ValidationSummary` (`forms/ValidationSummary.tsx:48`).
  - `role="alertdialog"` + `aria-labelledby` na confirmação em banner (`forms/InlineConfirm.tsx:57-66`).
  - `role="switch"` + `aria-checked` + `aria-describedby` do rótulo de estado no toggle (`SidebarMaintenanceToggle.tsx:287-293`) e
    `aria-label="Modo manutenção"`.
  - `role="group"` + `aria-label` nos agrupamentos de ações e no seletor desktop/mobile.
  - `aria-pressed` nos botões de dispositivo do preview (é *toggle*, não aba).
  - Selo de status: texto visível; se usar ícone, `aria-hidden="true"` no ícone e o estado no texto.
- **Live regions:** o toast já anuncia em `aria-live="polite"` (`ToastProvider.tsx:138`). **Não** duplicar
  anúncio: quando o toast e o banner dizem a mesma coisa, o banner é `role="status"` (não `alert`) para não
  interromper duas vezes.
- **Contraste (pares em uso):** `--ink` 16,30:1 e `--ink-muted` 5,84:1 sobre `--bg-paper`;
  `--border-control` 3,77:1 sobre `--surface-pure` (SC 1.4.11) — medidos no DS §7.1.
  **Pendência:** os pares de status (`amber-50`+`amber-900`, `rose-50`+`rose-900`, `emerald-50`+`emerald-900`,
  `sky-50`+`sky-900`, `stone-100`+`stone-700`) **não** estão no DS (§1.5 “gap declarado”): medir antes de
  fechar o gate e registrar no DS (U6).
- **Movimento:** todo spinner usa `animate-spin motion-reduce:animate-none` (`WebmasterCategoriesPanel.tsx:158`,
  `:237`) — manter.
- **Critérios AA afetados:** `1.4.3` contraste, `1.4.11` contraste de não-texto (bordas de controle),
  `2.1.1` teclado, `2.4.3` ordem de foco, `2.4.7` foco visível, `3.3.1` identificação de erro,
  `3.3.3` sugestão de correção, `4.1.2` nome/função/valor (switch, badges), `4.1.3` mensagens de status.
  **WCAG 2.2 novo:** `2.5.8` alvo de toque ≥ 24 px (ver §6) e `3.3.7` entrada redundante (não há campo
  duplicado — declarado OK).
- **Gate automatizado — gap:** o axe do CMS roda com tags **WCAG 2.1** (`apps/web/tests/helpers/a11y.ts:16-20`)
  e **nenhum** teste cobre `Webmaster*Panel`. Requisito para fechar esta feature: e2e axe por painel
  (6 estados) com tags `wcag22aa` + os 3 temas, e contraste medido no browser (U6).

## 6. Responsividade

| Breakpoint | Comportamento | Alvo de toque |
| :--- | :--- | :--- |
| 320–639 px (reflow) | painéis em coluna única; editor e preview **empilhados** (`grid` sem `lg:grid-cols-2`); preview ocupa a largura toda; o seletor desktop/mobile continua visível (é o único modo de ver o cabeçalho “desktop”) | **≥ 44 px** de área tocável |
| 640–1023 px | campos de categoria quebram em 2 linhas (`flex-wrap`); botões de ação do item continuam inline | ≥ 44 px |
| ≥ 1024 px (`lg`) | `grid lg:grid-cols-2` — editor à esquerda, preview à direita (padrão dos 4 painéis) | ponteiro fino — visual de 32 px aceitável |
| Zoom 200 % / 320 px | sem rolagem horizontal; tabelas de preview quebram em coluna; o `ValidationSummary` continua legível | — |

- **Achado de toque (corrigir):** botões de ícone hoje são `h-7 w-7` (28 px) e `h-8 w-8` (32 px) —
  `WebmasterCategoriesPanel.tsx:345-355` (arquivar), `WebmasterNavigationPanel.tsx:235-253` (adicionar),
  `App.tsx:1702-1882` (ações de linha). Abaixo de 44 px e **no limite** do `2.5.8` (24 px) quando há
  espaçamento. Especificação: manter o ícone em 16 px e **garantir área de 44×44** via `padding` +
  `min-h-11 min-w-11` no mobile (`sm:` volta ao tamanho compacto).
- **Preview fiel:** o preview usa os tokens do site (D8) — em mobile ele mostra `max-w-[320px]` central
  (padrão já usado no FAQ, `WebmasterFaqPanel.tsx:324`); em desktop, largura cheia da coluna.

## 7. Riscos e decisões abertas (PO)

| # | Risco / decisão | Impacto | Proposta / dono |
| :-: | :--- | :--- | :--- |
| U1 | Texto do índice diz que os módulos são “planejados para a Fase 3” (`App.tsx:1285-1288`) e a lista `WEBMASTER_AREAS` aparece depois dos editores | **médio** — contradiz o entregue; confunde o webmaster novo | corrigir microcopy (§4.3) e remover a lista; `@dev`, junto do lote de empty states |
| U2 | **Sem reconciliação pós-merge** dos itens estruturais: eles ficam em `pr_open` para sempre (spec D1) e o site não “volta” o status | **alto** — o webmaster nunca vê “publicado”; pode republicar sem saber | decisão do PO: (a) endpoint `sync-structure` como o `sync-pr` dos conteúdos, ou (b) aceitar `pr_open` como estado final com texto honesto. `PO` → `@arq` |
| U3 | `workflowStatus` existe na API (`faq-editor.ts:20`, `navigation-editor.ts:27`) e **não é renderizado** | **alto** — o revisor/webmaster não vê o estado por linha (spec R do ADR-0012 fica invisível) | `WorkflowStatusBadge` (novo, §2) + coluna de status nos 4 painéis; `@dev` |
| U4 | Cabeçalho cai silenciosamente em `menus[0]` quando `header_main` não existe (`WebmasterNavigationPanel.tsx:50`) | **alto** — risco de editar o **menu errado** sem aviso | usar `HEADER_MENU_CODE` estrito e, se ausente, empty state + CTA de criação; `@dev` |
| U5 | Categorias sem caminho de recuperação no UI quando todas estão arquivadas (o seed é migração) | **médio** — portal não publica e o usuário fica sem ação | empty state com instrução + “Recarregar”; avaliar `POST /api/catalog/categories/seed`; `@arq`/`@dev` |
| U6 | Gate axe não cobre a área e roda em WCAG **2.1**; cores semânticas de status fora do DS | **alto** — AA “não verificável” nessas telas | e2e axe `wcag22aa` por painel + medir os 5 pares de status e registrar no DS; `@ui-ux` (spec) + `@dev` (gate) |
| U7 | Alvos de toque de 28–32 px nos botões de ícone | **médio** — `2.5.8` no limite; piora em telas pequenas | §6: área de 44 px no mobile; `@dev` |
| U8 | 5 painéis empilhados ≈ 2.500 px, sem navegação interna | **médio** — carga cognitiva e rolagem | `AreaSubnav` (âncoras) no topo — decisão de escopo no GATE 1 |
| U9 | Toggle de manutenção sem “desfazer” após confirmar (só nova confirmação) | **baixo** — ação é reversível por natureza | manter; o texto da confirmação já explica o efeito |
| U10 | Preview não cobre o **site dark/sépia** (só desktop/mobile do CMS) | **baixo** — fidelidade parcial | declarar no próprio preview: “prévia no tema claro do portal”; tema é decisão D8 |
