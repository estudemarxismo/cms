# Fase 2.6 — Pesquisa de UX de Formulários, Auditoria do CMS e Plano de Ajustes

> **Escopo:** Issues [estudemarxismo/cms#32](https://github.com/estudemarxismo/cms/issues/32) (Pesquisa) e [estudemarxismo/cms#33](https://github.com/estudemarxismo/cms/issues/33) (Auditoria e Plano de Ajustes para aprovação prévia à implementação em [estudemarxismo/cms#34](https://github.com/estudemarxismo/cms/issues/34)).
>
> **Por que agora:** Antes de construir os formulários estruturados da Issue `#10` (Glossário, Trilhas/Quizzes e Linha do Tempo) e os painéis da **Fase 3** (Cabeçalho, Rodapé, Navegação, Categorias, FAQ e Modo Manutenção), padronizar a UX e a biblioteca interna de componentes de formulário evita duplicação, reduz atrito para escritores/revisores e garante acessibilidade desde a base.

---

## Parte I — Pesquisa de Boas Práticas de UX de Formulários (`#32`)

Síntese baseada em evidências de **Nielsen Norman Group (NN/g)**, **Baymard Institute**, **GOV.UK Design System**, **W3C WAI / WCAG 2.2** e **Modern Web Guidance**.

### 1. Arquitetura, Layout e *Progressive Disclosure*

- **Coluna única como padrão de varredura (NN/g, Baymard, Modern Web Guidance):** evita movimento ocular em zigue-zague e campos pulados. Duas colunas só se justificam para campos curtos fortemente pareados que formam uma unidade lógica (ex.: `Ano original` + `Tempo de leitura`, ou `Nome` + `Slug` dentro de uma mesma linha de autor).
- **Agrupamento semântico (`<fieldset>` + `<legend>`):** grupos de campos relacionados devem ter título claro e espaçamento entre grupos maior do que o espaçamento entre rótulo e input (**Lei da Proximidade de Gestalt**).
- ***Progressive disclosure*:** ocultar ou recolher configurações avançadas/secundárias (ex.: proveniência detalhada, código MDX bruto) mantendo campos essenciais imediatamente acessíveis; nunca deixar opções invisíveis quando há erro dentro de uma seção recolhida (seção com erro deve abrir automaticamente).

### 2. Rotulagem, Ajuda Contextual e Placeholders

- **Rótulo visível e persistente acima do campo (NN/g, GOV.UK):** nunca usar `placeholder` como substituto de `<label>` — placeholders somem ao digitar, geram sobrecarga de memória, confundem-se com texto preenchido e quase sempre falham contraste.
- **Texto de ajuda (*hint*) acima do input (GOV.UK, Modern Web Guidance):** instruções críticas (formato esperado, limite de caracteres, condicionalidade) devem ficar em texto persistente **logo abaixo do label e acima do input**, garantindo que popovers de autocomplete e teclados móveis não cubram a orientação, e vinculadas via `aria-describedby`.
- **Obrigatório vs. Opcional explícito:** manter uma convenção única em todo o sistema (ex.: marcar claramente campos obrigatórios com indicador visual + `required`/`aria-required`, ou marcar explicitamente todos os opcionais — nunca misturar os dois critérios sem padrão).
- **Linguagem humana, sem jargão técnico:** evitar expor nomes internos de schema ou banco (ex.: `revisao_direitos_autorais`, `pt-br`, `fonte_url`) diretamente no texto voltado ao escritor.

### 3. Matriz de Decisão de Controles de Seleção

| Qtd. de opções | Tipo de escolha | Controle recomendado | Lógica de UX & Acessibilidade |
| :--- | :--- | :--- | :--- |
| **1** | Binária (Sim/Não) | `<input type="checkbox">` | Estado reversível via teclado (`Space`), rótulo à direita. |
| **2 a 5** | Única (exclusiva) | **Radio buttons / Segmented control** (`<fieldset>` + `<input type="radio">`) | Varredura **zero-clique**: todas as opções ficam visíveis simultaneamente. |
| **6 a 12** | Única (exclusiva) | `<select>` | Economiza espaço vertical sem exigir busca. |
| **10+ / Dinâmicas** | Única ou múltipla | **Combobox / Autocomplete com chips** | Evita fadiga de rolagem; exige navegação por setas, `Enter` seguro para IME (`!isComposing`) e remoção clara. |

### 4. Validação: *Reward Early, Punish Late* & Resumo de Erros

| Momento | Ação recomendada | Base empírica |
| :--- | :--- | :--- |
| **Carregamento inicial** | Nenhum erro exibido; `aria-invalid="false"` explícito. | Evita anúncio prematuro em Firefox/Safari (Modern Web Guidance). |
| **Durante digitação (`input`)** | **Apenas limpar** erro já existente assim que o valor ficar válido (*reward early*). Nunca gritar erro enquanto o usuário ainda digita. | Baymard Institute + NN/g. |
| **Ao sair do campo (`blur` / `change`)** | Validar campo já editado (*touched*) e exibir erro inline acionável (*punish late*). | Baymard + CSS `:user-invalid`. |
| **Ao submeter (`submit`)** | Bloquear envio inválido, abrir seções recolhidas com erro, exibir **Resumo de Erros no topo** com links clicáveis para cada campo e **mover foco** para o resumo (ou 1º campo inválido). | GOV.UK Design System + WCAG 3.3.1 / 3.3.3. |

- **Não desabilitar silenciosamente botões de envio por validação:** preferir permitir o clique e explicar exatamente o que falta corrigir; desabilitar **somente** durante requisição em andamento (`submitting`) para evitar envio duplo (ou quando não há alteração a salvar em cópia virtual).
- **Mensagens acionáveis + vínculo programático:** cada erro deve dizer *o que falta* e *como corrigir*, aparecer junto ao campo com ícone + texto (nunca depender apenas de cor) e entrar em `aria-describedby` **apenas enquanto visível**, além de `aria-invalid="true"`.

### 5. Ergonomia de Inputs, Acessibilidade (WCAG 2.2) e Prevenção de Perda

- **Contraste não-textual ≥ 3:1 (WCAG 2.2 SC 1.4.11):** bordas de inputs, checkboxes e selects precisam atingir no mínimo **3:1** contra o fundo para serem distinguíveis por pessoas com baixa visão ou monitores de baixo contraste.
- **Evitar `type="number"` para anos/códigos/quantidades simples:** `type="number"` altera valores acidentalmente com o scroll do mouse e retorna `0` ao limpar campo em React (`Number("")`). Preferir `type="text" inputMode="numeric"` com sanitização controlada.
- **Atributos nativos de ergonomia:**
  - `autoComplete` adequado (`email`, `name`, `url`);
  - `autoCorrect="off" autoCapitalize="none" spellCheck={false}` em slugs, URLs, e-mails e buscas técnicas;
  - `font-size: max(1rem, 1em)` em mobile (evita auto-zoom no iOS) e alvos de toque ≥ 44–48px (`@media (pointer: coarse)`);
  - Verificar `!e.nativeEvent.isComposing` antes de interceptar `Enter` em inputs com IME/acentuação;
  - Usar `<search>` para áreas de busca/filtro.
- **Prevenção de perda de dados (CMS editorial):** autosave com status claro + botão manual de salvar + proteção contra saída com alterações não salvas (tanto na navegação interna do SPA quanto em `beforeunload` do navegador).

---

## Parte II — Auditoria Completa dos Formulários Atuais do CMS (`#33`)

Foram auditados **todos os 7 conjuntos de formulários** atualmente presentes no frontend:

1. [TextAnalysisEditor.tsx](file:///c:/Users/pspon/Desktop/20-Areas/Dev-Workspace/estudemarxismo-cms/apps/web/src/components/TextAnalysisEditor.tsx) — Ficha & Metadados, Conexões do Grafo, Painel de Recusa e Código MDX.
2. [AuthorsListField.tsx](file:///c:/Users/pspon/Desktop/20-Areas/Dev-Workspace/estudemarxismo-cms/apps/web/src/components/AuthorsListField.tsx) — Lista dinâmica de autores da obra.
3. [RichMdxEditor.tsx](file:///c:/Users/pspon/Desktop/20-Areas/Dev-Workspace/estudemarxismo-cms/apps/web/src/components/RichMdxEditor.tsx) — Título + 6 assistentes inline (`+ Link`, `+ Termo`, `+ Nota`, `+ Original`, `+ Arquivo`, `+ Embutir`) + edição inline do bloco `TextoParalelo`.
4. [UsersView.tsx](file:///c:/Users/pspon/Desktop/20-Areas/Dev-Workspace/estudemarxismo-cms/apps/web/src/components/UsersView.tsx) — Cadastro de colaboradores e edição inline de papéis.
5. [FilesView.tsx](file:///c:/Users/pspon/Desktop/20-Areas/Dev-Workspace/estudemarxismo-cms/apps/web/src/components/FilesView.tsx) — Upload/dropzone, busca e confirmação de exclusão.
6. [App.tsx](file:///c:/Users/pspon/Desktop/20-Areas/Dev-Workspace/estudemarxismo-cms/apps/web/src/App.tsx) — Login dev por e-mail, barra de filtros de rascunhos, recusa inline e exclusão inline.
7. [SiteCatalogView.tsx](file:///c:/Users/pspon/Desktop/20-Areas/Dev-Workspace/estudemarxismo-cms/apps/web/src/components/SiteCatalogView.tsx) e [index.css](file:///c:/Users/pspon/Desktop/20-Areas/Dev-Workspace/estudemarxismo-cms/apps/web/src/index.css) — Filtros do acervo e tokens base `.cms-input`.

### Matriz de Achados Priorizados

| ID | Sev. | Local no código | Problema identificado | Impacto na UX / Acessibilidade |
| :--- | :---: | :--- | :--- | :--- |
| **A-01** | **P0** | [TextAnalysisEditor.tsx](file:///c:/Users/pspon/Desktop/20-Areas/Dev-Workspace/estudemarxismo-cms/apps/web/src/components/TextAnalysisEditor.tsx#L1173-L1189) | Resumo de erros exibe chaves técnicas (`revisao_direitos_autorais`, `fonte_url`), não possui links para saltar aos campos e não move foco ao falhar envio. | Escritor não entende o nome do campo nem vai direto ao erro; leitores de tela não recebem foco no resumo (WCAG 3.3.1). |
| **A-02** | **P0** | [TextAnalysisEditor.tsx](file:///c:/Users/pspon/Desktop/20-Areas/Dev-Workspace/estudemarxismo-cms/apps/web/src/components/TextAnalysisEditor.tsx#L1273-L1600) | Campos `ed-slug`, `ed-ano`, `ed-tempo`, `ed-fonte-nome` **não exibem erro inline** nem `aria-invalid`; e nenhum campo de Metadados vincula erro/hint via `aria-describedby`. Além disso, validação só dispara no envio (sem *on-blur* + limpeza *on-input*). | Erros contabilizados na pílula Zod ficam invisíveis no campo correspondente; falha WCAG 3.3.1 / 3.3.3. |
| **A-03** | **P0** | [index.css](file:///c:/Users/pspon/Desktop/20-Areas/Dev-Workspace/estudemarxismo-cms/apps/web/src/index.css#L26-L27), [index.css](file:///c:/Users/pspon/Desktop/20-Areas/Dev-Workspace/estudemarxismo-cms/apps/web/src/index.css#L114-L124) | Borda de `.cms-input` usa `--border-hairline: #E6DFD5` sobre `#FFFFFF` (contraste **~1.3:1**, abaixo do mínimo WCAG 1.4.11 de **3:1**). | Inputs quase desaparecem sobre o fundo branco em telas claras ou para usuários com baixa visão. |
| **A-04** | **P0** | [RichMdxEditor.tsx](file:///c:/Users/pspon/Desktop/20-Areas/Dev-Workspace/estudemarxismo-cms/apps/web/src/components/RichMdxEditor.tsx#L287-L319), [RichMdxEditor.tsx](file:///c:/Users/pspon/Desktop/20-Areas/Dev-Workspace/estudemarxismo-cms/apps/web/src/components/RichMdxEditor.tsx#L1589-L1630) | Assistente `+ Original` e edição inline de `TextoParalelo` **não possuem `<label>` visível** (dependem só de `placeholder` + `aria-label`). | Placeholder some ao digitar; usuário perde referência de qual campo é idioma, código ISO ou referência. |
| **A-05** | **P0** | [RichMdxEditor.tsx](file:///c:/Users/pspon/Desktop/20-Areas/Dev-Workspace/estudemarxismo-cms/apps/web/src/components/RichMdxEditor.tsx#L1015-L1025), [RichMdxEditor.tsx](file:///c:/Users/pspon/Desktop/20-Areas/Dev-Workspace/estudemarxismo-cms/apps/web/src/components/RichMdxEditor.tsx#L1035-L1039), [RichMdxEditor.tsx](file:///c:/Users/pspon/Desktop/20-Areas/Dev-Workspace/estudemarxismo-cms/apps/web/src/components/RichMdxEditor.tsx#L1134-L1136) | **Falhas silenciosas:** clicar em `Inserir termo` / `Inserir no texto` com campo vazio não faz nada nem avisa; `+ Link` com URL inválida fecha o painel sem feedback. | Usuário acha que o botão quebrou ou que o link foi aplicado. |
| **A-06** | **P0** | [TextAnalysisEditor.tsx](file:///c:/Users/pspon/Desktop/20-Areas/Dev-Workspace/estudemarxismo-cms/apps/web/src/components/TextAnalysisEditor.tsx#L1367-L1388) | `Ano original` e `Tempo de leitura` usam `type="number"` com `Number(e.target.value)`: apagar o valor converte instantaneamente para `0` e scroll altera o número sem querer. | Bug irritante ao digitar ano/tempo; risco de gravar `0` por descuido. |
| **A-07** | **P1** | [App.tsx](file:///c:/Users/pspon/Desktop/20-Areas/Dev-Workspace/estudemarxismo-cms/apps/web/src/App.tsx#L658-L700), [App.tsx](file:///c:/Users/pspon/Desktop/20-Areas/Dev-Workspace/estudemarxismo-cms/apps/web/src/App.tsx#L789-L796), [TextAnalysisEditor.tsx](file:///c:/Users/pspon/Desktop/20-Areas/Dev-Workspace/estudemarxismo-cms/apps/web/src/components/TextAnalysisEditor.tsx#L404-L413) | Sair do editor clicando no menu superior (`Rascunhos`, `Acervo`, etc.) ou fechando/recarregando a aba do navegador **descarta alterações sem aviso** (o aviso só dispara em `Fechar`/`Voltar`). | Risco real de perda de trabalho em cópia virtual ou alterações antes do autosave. |
| **A-08** | **P1** | [TextAnalysisEditor.tsx](file:///c:/Users/pspon/Desktop/20-Areas/Dev-Workspace/estudemarxismo-cms/apps/web/src/components/TextAnalysisEditor.tsx#L1273-L1600) | Falta marcação consistente de campos obrigatórios (`*` + legenda + `required`), jargão técnico na UI (`revisao_direitos_autorais`, `pt-br`), `<label>` do Resumo usado como texto de ajuda e URL da fonte sem indicação dinâmica quando fonte é MIA/Marxists.org. | Dúvida sobre o que é obrigatório para liberar o envio para revisão. |
| **A-09** | **P1** | [TextAnalysisEditor.tsx](file:///c:/Users/pspon/Desktop/20-Areas/Dev-Workspace/estudemarxismo-cms/apps/web/src/components/TextAnalysisEditor.tsx#L1328-L1444), [UsersView.tsx](file:///c:/Users/pspon/Desktop/20-Areas/Dev-Workspace/estudemarxismo-cms/apps/web/src/components/UsersView.tsx#L216-L227) | Campos com apenas 3–4 opções fixas (`Nível`, `Idioma`, `Formato da Análise`, `Papel` no cadastro) usam `<select>` em vez de controle segmentado/radio visível. | Cliques extras para descobrir opções curtas e frequentes. |
| **A-10** | **P1** | [TextAnalysisEditor.tsx](file:///c:/Users/pspon/Desktop/20-Areas/Dev-Workspace/estudemarxismo-cms/apps/web/src/components/TextAnalysisEditor.tsx#L1554-L1578) | `Tradutores` e `Transcritores MIA` usam texto livre separado por vírgula enquanto `Autores` já usa lista estruturada — desalinhado com `people`/`revision_contributors` da Fase 2.5. | Inconsistência visual/comportamental e maior chance de nomes mal formatados. |
| **A-11** | **P1** | [App.tsx](file:///c:/Users/pspon/Desktop/20-Areas/Dev-Workspace/estudemarxismo-cms/apps/web/src/App.tsx#L1210-L1228), [SiteCatalogView.tsx](file:///c:/Users/pspon/Desktop/20-Areas/Dev-Workspace/estudemarxismo-cms/apps/web/src/components/SiteCatalogView.tsx#L390-L420), [TextAnalysisEditor.tsx](file:///c:/Users/pspon/Desktop/20-Areas/Dev-Workspace/estudemarxismo-cms/apps/web/src/components/TextAnalysisEditor.tsx#L920-L950), [FilesView.tsx](file:///c:/Users/pspon/Desktop/20-Areas/Dev-Workspace/estudemarxismo-cms/apps/web/src/components/FilesView.tsx#L397-L415) | **Duplicação de padrões de formulário:** confirmação inline de exclusão duplicada em 4 telas; painel de recusa duplicado em 2 telas; autocomplete de chips duplicado em 2 seções do Grafo; formulários de filtro duplicados em 3 telas. | Alto custo de manutenção e divergência gradual entre telas (quebra a regra de padronização). |
| **A-12** | **P1** | [RichMdxEditor.tsx](file:///c:/Users/pspon/Desktop/20-Areas/Dev-Workspace/estudemarxismo-cms/apps/web/src/components/RichMdxEditor.tsx#L1830-L1836), [TextAnalysisEditor.tsx](file:///c:/Users/pspon/Desktop/20-Areas/Dev-Workspace/estudemarxismo-cms/apps/web/src/components/TextAnalysisEditor.tsx#L1647-L1656), [AuthorsListField.tsx](file:///c:/Users/pspon/Desktop/20-Areas/Dev-Workspace/estudemarxismo-cms/apps/web/src/components/AuthorsListField.tsx#L149-L155) | `+ Embutir` mostra erro imediatamente ao digitar o 1º caractere; handlers de `Enter` não checam `e.nativeEvent.isComposing`; campos técnicos (`slug`, `email`, `url`) sem `autoCorrect="off" autoCapitalize="none" spellCheck={false}` / `autoComplete`. | Micro-atrito constante ao digitar URLs, slugs e acentos em português. |
| **A-13** | **P2** | [App.tsx](file:///c:/Users/pspon/Desktop/20-Areas/Dev-Workspace/estudemarxismo-cms/apps/web/src/App.tsx#L973-L1053), [SiteCatalogView.tsx](file:///c:/Users/pspon/Desktop/20-Areas/Dev-Workspace/estudemarxismo-cms/apps/web/src/components/SiteCatalogView.tsx#L272-L323), [FilesView.tsx](file:///c:/Users/pspon/Desktop/20-Areas/Dev-Workspace/estudemarxismo-cms/apps/web/src/components/FilesView.tsx#L263-L281) | Barras de filtros sem landmark `<search>`, sem contador *"Exibindo X de Y"* e sem botão *"Limpar filtros"* quando algum filtro está ativo. | Usuário filtra, esquece um filtro ativo e acha que itens sumiram. |
| **A-14** | **P2** | [TextAnalysisEditor.tsx](file:///c:/Users/pspon/Desktop/20-Areas/Dev-Workspace/estudemarxismo-cms/apps/web/src/components/TextAnalysisEditor.tsx#L1470-L1480), [TextAnalysisEditor.tsx](file:///c:/Users/pspon/Desktop/20-Areas/Dev-Workspace/estudemarxismo-cms/apps/web/src/components/TextAnalysisEditor.tsx#L1376-L1388), [FilesView.tsx](file:///c:/Users/pspon/Desktop/20-Areas/Dev-Workspace/estudemarxismo-cms/apps/web/src/components/FilesView.tsx#L184-L221) | `Resumo` sem contador de caracteres (mín. 20 / recomendado 120–160 para SEO); `Tempo de leitura` sem botão rápido *"Estimar pelo texto"*; `FilesView` sem campo opcional de legenda/alt-text no envio. | Menor produtividade editorial e menor qualidade de SEO/acessibilidade das imagens. |
| **A-15** | **P2** | [index.css](file:///c:/Users/pspon/Desktop/20-Areas/Dev-Workspace/estudemarxismo-cms/apps/web/src/index.css#L114-L139) | `.cms-input` com `0.875rem` (14px) em dispositivos touch pode causar auto-zoom no iOS; alvos de toque abaixo de 44px em mobile (`@media (pointer: coarse)`). | Experiência degradada em tablets/celulares durante revisão rápida. |

---

## Parte III — Arquitetura do Kit Compartilhado de Formulários

Para resolver a duplicação atual (`A-11`) e já deixar a base pronta para a Issue `#10` (Glossário, Trilhas/Quizzes, Linha do Tempo) e para a **Fase 3** (Webmaster), propomos extrair um conjunto enxuto e coeso em `apps/web/src/components/forms/`:

```mermaid
flowchart TD
    Tokens["Design Tokens CSS (index.css)\n--border-control >= 3:1 · :user-invalid · pointer: coarse"]

    subgraph Kit["Kit Compartilhado (apps/web/src/components/forms/)"]
        FF["FormField\nLabel + obrigatório/opcional + hint acima\n+ aria-describedby + erro inline com ícone"]
        VS["ValidationSummary\nResumo GOV.UK no topo com foco\n+ links âncora para cada campo"]
        SRG["SegmentedRadioGroup\nRadios acessíveis (2 a 5 opções)\ncom fieldset/legend"]
        TAF["TagAutocompleteField\nChips + autocomplete + teclado\n(Conceitos, Obras, Tradutores, Transcritores)"]
        IC["InlineConfirm\nConfirmação inline padronizada\n(Excluir / Descartar)"]
        RP["RejectReasonPanel\nPainel de recusa com Ctrl+Enter\n(Lista + Editor)"]
        FB["FilterBar\nLandmark search + contador\n+ botão Limpar filtros"]
    end

    Tokens --> Kit
    Kit --> Atual["Formulários Atuais\nTextAnalysisEditor · RichMdxEditor\nUsersView · FilesView · App · Catalog"]
    Kit --> Futuro["Próximas Fases (Zero Retrabalho)\n#10 Glossário/Trilhas/Timeline\nFase 3 Webmaster (Header/Footer/FAQ/Categorias)"]
```

### Detalhe dos 7 Componentes Compartilhados

1. **`FormField`**: encapsula `label`, marcação clara de obrigatório/opcional, texto de ajuda (`hint`) posicionado **acima do controle**, contador opcional (ex.: `142 / 160 caracteres`) e mensagem de erro com ícone (`AlertCircle`) conectada via `aria-describedby` somente quando presente.
2. **`ValidationSummary`**: componente no padrão GOV.UK exibido ao falhar submissão; recebe mapa de erros com rótulos humanos + `fieldId`, recebe foco programático (`tabIndex={-1}`), abre automaticamente o `<details>` pai caso o campo esteja recolhido e leva o foco direto ao input ao clicar no link do erro.
3. **`SegmentedRadioGroup`**: renderiza `<fieldset>` + `<legend>` com `<input type="radio">` estilizados como opções claras de varredura zero-clique (usado em `Nível`, `Idioma`, `Formato da Análise`, `Papel` no cadastro de usuário, e futuramente em status/tipos da `#10` e Fase 3).
4. **`TagAutocompleteField`**: substitui os dois blocos duplicados do Grafo (`Conceitos-chave` e `Obras relacionadas`) e moderniza `Tradutores` e `Transcritores MIA` como chips editáveis com autocomplete (alinhado ao modelo relacional da Fase 2.5), suporte a `Backspace`, `ArrowDown/Up` e proteção IME (`!isComposing`).
5. **`InlineConfirm`**: unifica as 4 implementações distintas de confirmação inline de exclusão/descarte (`App`, `SiteCatalogView`, `TextAnalysisEditor`, `FilesView`) com suporte a `Escape` e variantes semânticas (`danger` / `warning`).
6. **`RejectReasonPanel`**: unifica o formulário de recusa/orientações ao escritor entre a fila (`App.tsx`) e o editor (`TextAnalysisEditor.tsx`).
7. **`FilterBar`**: envolve as barras de busca/filtro em `<search>`, exibe contagem de itens filtrados e oferece ação única *"Limpar filtros"* quando qualquer filtro estiver ativo.

---

## Parte IV — Plano de Ajustes Priorizado para Aprovação (`#34`)

### Lote P0 — Fundação, Validação Acessível, Contraste e Bugs Silenciosos (Obrigatório)

1. **Tokens de controle em [index.css](file:///c:/Users/pspon/Desktop/20-Areas/Dev-Workspace/estudemarxismo-cms/apps/web/src/index.css):** criar `--border-control` com contraste ≥ 3:1 sobre `#FFFFFF` (ex.: `#8C8275`, mantendo a paleta quente de papel), ajustar `font-size: max(1rem, 1em)` e alvos ≥ 44px em `@media (pointer: coarse)`, e estilizar `:user-invalid` em harmonia com `aria-invalid="true"`.
2. **Extrair `FormField` e `ValidationSummary`:**
   - Aplicar em toda a aba **Ficha & Metadados** do [TextAnalysisEditor.tsx](file:///c:/Users/pspon/Desktop/20-Areas/Dev-Workspace/estudemarxismo-cms/apps/web/src/components/TextAnalysisEditor.tsx), incluindo erros inline que hoje faltam (`Slug`, `Ano original`, `Tempo de leitura`, `Nome da fonte`), validação *on-blur* + limpeza imediata *on-input*, abertura automática de acordeão com erro e foco no resumo/1º campo inválido.
   - Remover jargão técnico (`revisao_direitos_autorais` → texto claro em português; `pt-br`/`en`/`es` → `Português (BR)` / `Inglês` / `Espanhol`).
3. **Corrigir campos numéricos (`ed-ano` e `ed-tempo`):** trocar `type="number"` com coerção imediata `Number("") -> 0` por `type="text" inputMode="numeric"` com estado controlado e validação limpa.
4. **Corrigir assistentes inline do [RichMdxEditor.tsx](file:///c:/Users/pspon/Desktop/20-Areas/Dev-Workspace/estudemarxismo-cms/apps/web/src/components/RichMdxEditor.tsx):**
   - Adicionar `<label>` visíveis a todos os campos de `+ Original` e do bloco `TextoParaleloNodeView`.
   - Eliminar falhas silenciosas em `+ Link`, `+ Termo` e `+ Original` (exibir erro inline claro e focar o campo faltante).
   - Corrigir erro prematuro em `+ Embutir` (validar no `blur` ou após URL completa; limpar imediatamente quando válida).

### Lote P1 — Ergonomia Editorial, Reaproveitamento e Prevenção de Perda (Altamente Recomendado)

5. **Proteção completa contra perda de dados não salvos:**
   - Interceptar cliques na navegação superior ([App.tsx](file:///c:/Users/pspon/Desktop/20-Areas/Dev-Workspace/estudemarxismo-cms/apps/web/src/App.tsx)) quando o editor tiver alterações não salvas (reutilizando o mesmo aviso de descarte).
   - Registrar listener `beforeunload` enquanto `isDirty === true`.
6. **Extrair e aplicar `SegmentedRadioGroup`:** substituir `<select>` em `Nível de leitura` (3 opções), `Idioma` (3 opções), `Formato da Análise` (4 opções) e `Papel` no cadastro de colaborador ([UsersView.tsx](file:///c:/Users/pspon/Desktop/20-Areas/Dev-Workspace/estudemarxismo-cms/apps/web/src/components/UsersView.tsx)).
7. **Extrair e aplicar `TagAutocompleteField`:**
   - Unificar `Conceitos-chave` e `Obras relacionadas` na aba *Conexões do Grafo*.
   - Migrar `Tradutores` e `Transcritores MIA` de strings separadas por vírgula para chips editáveis (mantendo 100% de compatibilidade com `string[]` no payload/API).
8. **Extrair `InlineConfirm` e `RejectReasonPanel`:** eliminar duplicações em `App.tsx`, `SiteCatalogView.tsx`, `TextAnalysisEditor.tsx` e `FilesView.tsx`.
9. **Ergonomia nativa:** adicionar `autoCorrect="off" autoCapitalize="none" spellCheck={false}`, `autoComplete` adequado e guarda `!e.nativeEvent.isComposing` em todos os handlers de `Enter`.

### Lote P2 — Produtividade Editorial e Polimento (Opcional / Recomendado)

10. **Extrair `FilterBar` (`<search>`):** padronizar filtros em `App.tsx`, `SiteCatalogView.tsx` e `FilesView.tsx` com contador *"Exibindo X de Y"* e botão *"Limpar filtros"*.
11. **Assistentes de produtividade na Ficha:**
    - Contador de caracteres no `Resumo Editorial` (indicando faixa ideal 120–160 caracteres para SEO/card e mínimo exigido pelo Zod).
    - Botão discreto *"Estimar pelo texto"* ao lado de `Tempo de leitura (min)` (calculando `Math.max(1, Math.ceil(wordCount / 200))`).
    - Indicação dinâmica na `URL da fonte` quando `Nome da fonte` referenciar `MIA` / `Marxists.org`.
12. **Texto alternativo / legenda no upload da Biblioteca ([FilesView.tsx](file:///c:/Users/pspon/Desktop/20-Areas/Dev-Workspace/estudemarxismo-cms/apps/web/src/components/FilesView.tsx)):** permitir informar legenda/alt-text opcional antes de enviar arquivos, alinhando com o assistente `+ Arquivo` do editor.

---

## Pontos de Decisão para Sua Aprovação

Antes de iniciarmos a implementação na **[estudemarxismo/cms#34](https://github.com/estudemarxismo/cms/issues/34)**, confirme suas preferências:

1. **Escopo de implementação:** executamos **todos os lotes (P0 + P1 + P2)** na `#34`, ou prefere focar apenas em **P0 + P1** agora?
2. **Convenção visual de obrigatoriedade:** prefere marcar explicitamente **campos obrigatórios** (`*` com legenda `"* Obrigatório"` no topo do formulário) ou marcar **apenas os opcionais** (`(opcional)`, padrão GOV.UK/NNg quando a maioria dos campos é obrigatória)?
3. **`Tradutores` e `Transcritores MIA` como chips (`TagAutocompleteField`):** concorda em migrar esses dois campos de texto separado por vírgula para chips editáveis (mantendo compatibilidade total com o payload atual)?
4. **`SegmentedRadioGroup` para opções curtas (2–5 itens):** concorda em trocar os `<select>` de `Nível`, `Idioma`, `Formato da Análise` e `Papel` (no formulário de cadastro de colaborador) por opções visíveis tipo botões segmentados/radio?
