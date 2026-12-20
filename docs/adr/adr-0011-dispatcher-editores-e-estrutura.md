# ADR-0011 — Dispatcher de editores por `targetType` e editor JSON estruturado

- **Status:** Aceito (20/12/2026)
- **Data:** 19/12/2026
- **Aprovação:** PO (Pedro) — ratificação em bloco do plano v2 (decisões D2–D11, 20/12/2026); card Kanban `t_81230f51`.
- **Evidência (implementado):** `apps/web/src/lib/draft-editor-routing.ts:42` (`resolveDraftEditorKind`), consumido por `apps/web/src/components/DraftEditor.tsx:41`.
- **Card Kanban:** `t_08e8adc2` (tenant `estudemarxismo`)
- **Issues relacionadas:** CMS `#41` (Etapa 0.6 — fundação da Fase 2.4), `#48` (§ 8 — glossário), `#49` (§ 9 — trilhas), `#50` (§ 10 — linha do tempo + ISOTYPE)
- **Autores:** Squad FE (perfil `fe`)
- **Supersedes:** —

---

## 1. Contexto

A auditoria Squad Tech (15/12/2026) apontou que `apps/web/src/components/TextAnalysisEditor.tsx`
é o **único** editor montado por `App.tsx` (`App.tsx:1161`), qualquer que seja o
`targetType` do rascunho. Ele só conhece o payload de `textos`/`analises`: montar um
rascunho de `glossario`, `trilhas` ou `timeline` nesse editor faz o *save* reescrever o
payload apenas com os campos que ele conhece (`assemblePayload`, `TextAnalysisEditor.tsx:557`),
**descartando** `etapas`, `conceitos_chave`, `explorador_isotype` etc. O acervo
publicado lista os cinco tipos (`SiteCatalogView.tsx:26-28`) e permite abri-los, então o
risco de corrupção é real.

Ao mesmo tempo, os schemas de `trilhas` e `timeline` já existem no pacote compartilhado
(`@estudemarxismo/shared` — `SITE_CONTENT_SCHEMAS`, `content-schemas.js`), com listas de
itens tipados (`etapas[]` com `ordem`, `titulo`, `ref`, `tempo_min`, `objetivo`,
`pergunta_reflexao`, `quiz`). Falta a camada de edição.

Restrições do projeto que pesam na decisão: React 19 + Tailwind 4 nos tokens do
*Estúdio Modular*, reuso obrigatório dos primitivos de `components/forms/`
(AGENTS.md § 3.2), acessibilidade com `aria-invalid`/`aria-describedby`
(AGENTS.md § 4), validação **pelo schema do shared** — nunca duplicada na UI — e
code-splitting dos editores pesados (ADR-0006).

## 2. Decisão

1. **Um dispatcher, um contrato.** `components/DraftEditor.tsx` resolve o editor pelo
   `draft.targetType` usando a função pura `resolveDraftEditorKind()`
   (`lib/draft-editor-routing.ts`) e repassa **a mesma interface**
   (`DraftEditorCommonProps`, `lib/draft-editor-props.ts`) a qualquer editor. Mapa atual:
   - `textos`, `analises` → `TextAnalysisEditor` (inalterado);
   - `trilhas` → `StructureDraftEditor` (shell de rascunho sobre o `StructureEditor`);
   - `glossario`, `timeline`, áreas do webmaster → **aviso explícito** ("editor dedicado
     em construção"), sem formulário parcial e sem salvar — abrir um form incompleto é
     pior que não abrir.
2. **`StructureEditor` genérico = descritor de campos (UX) + schema Zod (verdade).**
   O formulário é renderizado a partir de um `StructureSpec` (`lib/structure-editor.ts`)
   com rótulos, ordem e tipo de controle; a validação vem de
   `validateSiteContentPayload(type, payload)` do shared (Zod). Introspecção dos
   internals do Zod 4 foi descartada (ver § 3).
3. **Listas de itens tipados** (`kind: 'list'`) têm adicionar, remover (com
   `InlineConfirm` obrigatório) e reordenar (`↑`/`↓` acessíveis, com anúncio em
   `role="status" aria-live="polite"`).
4. **Sem perda de dados:** todo `onChange` mescla (`{...item, [key]: next}`) e devolve o
   objeto completo; campos do payload ausentes do descritor (`quiz`, `template`,
   `explorador_isotype`) são preservados intactos.
5. **O shell estruturado herda o contrato de edição já vigente**: *lazy draft* (nada é
   criado antes de "Salvar"), salvamento manual, bloqueio de save com schema inválido,
   `ValidationSummary` navegável, guarda de saída (`beforeunload` + `Esc` +
   `InlineConfirm` de descarte) e rascunhos `pr_open`/`published` somente leitura.

## 3. Alternativas consideradas

| Alternativa | Por que foi descartada |
| :--- | :--- |
| Introspecção automática do schema Zod (ler `_zod.def`/`.shape`) para gerar o formulário | Acopla a UI aos internals do Zod 4 (mudam entre minors), gera rótulos crus do schema (viola AGENTS.md § 4) e não permite ordenar/agrupar campos por decisão de UX. |
| Uma tela específica por tipo (`TrilhaEditor`, `TimelineEditor`, …) sem componente genérico | Duplica toda a mecânica de formulário/lista/validação e a guarda de saída; a issue pede explicitamente um editor reutilizável para trilhas **e** timeline. |
| Escolher o editor por `switch` inline no `App.tsx` | Espalha a regra de rota pela tela (difícil de testar sem React) e não força um contrato comum — cada editor novo tenderia a divergir de lazy draft/validação. |
| Manter `glossario`/`timeline` no `TextAnalysisEditor` até o editor deles existir | É exatamente o bug atual: o save descarta campos do payload do conteúdo publicado. |

## 4. Consequências

- **Positivas:** corrige o risco de perda de dados ao abrir tipos sem editor; ganha um
  componente de formulário JSON reutilizável com validação por schema e a11y; trilhas
  já ficam editáveis de ponta a ponta; adicionar um tipo novo passa a ser "descritor +
  entrada no mapa de rota".
- **Negativas / custos:** dois caminhos de UI de editor para manter (MDX e estruturado);
  `glossario` e `timeline` ficam sem edição até suas issues (antes "editáveis" de forma
  destrutiva) — dívida explícita, comunicada na UI.
- **Neutras / a observar:** o `StructureDraftEditor` hoje cobre **salvar** e **enviar
  para revisão**; a publicação via PR a partir do editor estruturado entra junto do
  editor definitivo de trilhas (mesmo endpoint, `POST /api/drafts/:id/publish`).

## 5. Riscos e mitigações

| # | Risco | Prob. | Impacto | Mitigação |
| :--- | :--- | :--- | :--- | :--- |
| R1 | Campo novo no schema de `trilhas` ficar fora do descritor e "invisível" na UI | média | médio | Campos fora do descritor são preservados no payload; a validação do shared acusa o que falta e o resumo aponta o caminho (`etapas.0.titulo`). Testes cobrem a preservação (`structure-editor.test.tsx`). |
| R2 | Divergência de mensagem entre UI e schema | baixa | baixo | `friendlyStructureMessage` só traduz padrões conhecidos; o resto passa como veio do schema. |
| R3 | Editor estruturado ficar no caminho crítico do bundle | baixa | médio | `DraftEditor` e os editores concretos são `React.lazy` (app + `StructureEditor` via `DeferredBoundary`); gate `npm run check:bundle` segue valendo. |
| R4 | Regressão do editor MDX ao mudar as props | baixa | alto | `TextAnalysisEditorProps extends DraftEditorCommonProps` (compatível), suíte de 414+ testes verde no gate. |

## 6. Plano de execução

1. `lib/draft-editor-routing.ts`, `lib/draft-editor-props.ts`, `lib/structure-editor.ts`,
   `lib/structure-specs.ts` (trilhas).
2. `components/StructureEditor.tsx` + `components/StructureDraftEditor.tsx` +
   `components/DraftEditor.tsx`; `App.tsx` passa a montar o dispatcher.
3. Testes RTL: `apps/web/tests/structure-editor.test.tsx`,
   `apps/web/tests/draft-editor-dispatcher.test.tsx`.
4. Gate local: lint, typecheck, test, build.
5. Próximos editores: `glossario` e `timeline` ganham descritor + shell numa issue
   própria (Fase 2.4), reutilizando este contrato.

## 7. Decisões do dono

- Aprovar o **aviso** para `glossario`/`timeline` (em vez de manter o editor MDX
  destrutivo) até os editores dedicados existirem.
- Aprovar o escopo desta entrega: fundação (dispatcher + `StructureEditor` + trilhas
  de ponta a ponta), com publicação via PR no editor estruturado ficando para a issue
  do editor definitivo.

---

## 8. Emenda — editores estruturados por coleção (19/12/2026, #48)

A issue #48 (Fase 2.4.1) trouxe o **glossário** para o caminho estruturado e revelou
duas coisas que a fundação não previa: coleções do site **não são só JSON** e o
descritor não sabia nada sobre o *nome* da coleção nem sobre o campo de título.

**Decisões:**

1. **`StructureSpec` ganhou metadados de coleção.** O shell deixou de ser "o editor de
   trilhas": `label` (nome humano no breadcrumb), `titleKey` (chave do título no
   payload — `titulo`/`termo`) e `ariaLabel` vêm do descritor. Nenhuma condicional por
   `targetType` no shell.
2. **Corpo MDX pelo descritor (`body`).** `glossario` é formato **`mdx`** no site
   (`SITE_CONTENT_FORMAT`): o *desenvolvimento* do verbete **não** é um campo do
   frontmatter, é o corpo do arquivo (`draft.bodyMdx`). O descritor declara rótulo,
   ajuda, obrigatoriedade (regra de UX), linhas e as chaves usadas na
   **pré-visualização** (`MdxPreview`, carregado por `lazy` + `DeferredBoundary`;
   nenhum player/renderizador paralelo). O corpo entra na *guarda de saída* (junto do
   payload) e é enviado em `POST/PATCH /api/drafts`.
3. **Serialização `.md` é a do fluxo existente** (`apps/api/src/git/serializer.ts`):
   `validateSiteContentPayload` → frontmatter YAML + corpo MDX → `status: publicado`
   (`applySiteLifecycleStatus`). Nada de serializador novo. Verificado ponta a ponta
   em `apps/api/tests/publish-site-status.test.ts`.
4. **Erros por item de `tags` passaram a ser visíveis.** `fieldMessages()` agrega
   `relacionados.0`, `conceitos_chave.1` etc. ao campo, no inline e no
   `ValidationSummary` — antes o save era bloqueado sem apontar onde estava o erro.
5. **`glossario` roteia para `structured`** (`resolveDraftEditorKind`); `timeline` e as
   áreas do webmaster seguem em `unsupported`.

**Pendência registrada (fora do escopo desta issue, pacote `shared`).** `glossario`
serializa como `.mdx` (`resolveContentRelativePath` + `SITE_CONTENT_FORMAT`), enquanto
os verbetes legados do site são `.md` (o loader aceita `**/*.{md,mdx}`). Criar um
verbete novo funciona; **atualizar** um verbete que já existe como `.md` grava um
`.mdx` irmão com o mesmo id canônico — o `astro check` barraria o PR. Corrigir exige
mudar `resolveContentRelativePath` no `@estudemarxismo/shared` (release próprio).

---

## 9. Emenda — editor de trilhas (etapas + quiz + preview) (19/12/2026, #49)

A issue #49 (Fase 2.4.2) fechou o editor de **trilhas** — o único tipo de conteúdo
estruturado com **objeto aninhado** no payload (`trilhas.etapas[].quiz`) e o único
formato **`json`** no site (`SITE_CONTENT_FORMAT.trilhas`). O que a fundação não
previa:

1. **`kind: 'quiz'` — objeto aninhado no descritor.** `quiz` (etapa) não é escalar
   nem lista de itens: é um objeto opcional (`pergunta`, `opcoes[2..4]`,
   `resposta_correta`, `explicacao`). O descritor ganhou o tipo de controle `quiz`
   (com `minOptions`/`maxOptions` como **guardas de UX** — a regra continua sendo a
   do schema) e o `StructureEditor` o renderiza com o primitivo
   **`QuizBuilderField`** (`components/forms/`). Troca de mensagem no `onChange`:
   o controle devolve sempre o **objeto completo**, e o editor segue mesclando
   (`{...item, quiz: next}`) — nada de regra duplicada.
2. **Erros aninhados navegáveis por parte.** `structureValidationItems` passou a
   entender os caminhos profundos (`etapas.0.quiz.opcoes.1`,
   `etapas.0.quiz.explicacao`, `etapas.0.quiz.resposta_correta`) e a apontar o
   **controle** certo com rótulo específico (`Etapa 1 — Alternativa 2`), em vez de
   repetir a linha do quiz inteiro. `QuizBuilderField` marca cada alternativa e a
   explicação com `aria-invalid`/`aria-describedby`.
3. **`ordem` é reescrita ao reordenar.** O site ordena o roteiro por `ordem`
   (`[...etapas].sort((a, b) => a.ordem - b.ordem)`), mas mover com `↑`/`↓` trocava
   só a posição no array — a trilha publicada sairia com ordem diferente da tela.
   O `StructureEditor` agora **renumera** o campo ordinal (`ordinalKeys`) a cada
   adicionar/remover/mover, de modo que a posição na lista **é** a ordem publicada.
4. **`preview` do payload no descritor.** `StructureSpec.preview`
   (`{ label, kind: 'trilha-player', note? }`) declara a pré-visualização do
   documento na forma do site; o componente é resolvido por
   `lib/structure-preview.ts` (registro `kind → lazy component`), mantendo o shell
   sem `if` por `targetType`. `TrilhaPlayerPreview` mostra o roteiro como o aluno o
   vê (ritmo, tempo, etapas e quiz com a alternativa correta destacada), **somente
   leitura** — o player interativo do aluno segue sendo o do repositório do site
   (`estudemarxismo-site`); o CMS **não** mantém um segundo player (sem estado,
   progresso ou persistência). Aderência visual exata dependeria de um pacote de UI
   compartilhado entre os dois repositórios — dívida registrada, fora deste escopo.
5. **Serialização `json` pelo fluxo existente.** Nenhum serializador novo:
   `serializeContentEntry` já emite JSON puro para `SITE_CONTENT_FORMAT[type] === 'json'`
   e o publish aplica `status: publicado`. Verificado ponta a ponta (arquivo
   `src/content/trilhas/<idioma>/<slug>.json` no bare repo do teste), com o gate de
   **Grafo de Conhecimento** exigindo que o `ref` de cada etapa exista no catálogo.

---

## 10. Emenda — editor da linha do tempo + ISOTYPE (19/12/2026, #50)

A issue #50 (Fase 2.4.3) trouxe o último tipo de conteúdo estruturado — a
**linha do tempo** (`timeline`) — e com ela o primeiro objeto do CMS cujo
**conjunto de campos depende de um discriminador**: o explorador ISOTYPE é uma
**união discriminada** (`variant: workday | polarity | sequence`). O que a
fundação não previa:

1. **`kind: 'isotype'` — objeto com discriminador no descritor.** Diferente do
   `quiz` (objeto de forma fixa), o `explorador_isotype` muda de forma conforme
   `variant`. O descritor ganhou o tipo de controle `isotype` (com
   `minItems`/`maxItems` como **guardas de UX** para a lista `etapas` da variante
   `sequence` — a regra continua sendo a do schema) e o `StructureEditor` o
   renderiza com o primitivo **`IsotypeBuilderField`** (`components/forms/`). A
   variante é escolhida em radios; **trocar a variante substitui o objeto** pelo
   modelo em branco da variante escolhida (manter campos da variante anterior
   seria inválido numa união discriminada). Toda edição devolve o objeto
   completo e o editor segue mesclando.
2. **Erros aninhados de um objeto **fora de lista** navegáveis por parte.**
   `structureValidationItems` já entendia os caminhos profundos **dentro de um
   item de lista** (`etapas.0.quiz.opcoes.1`); agora também resolve os de um
   objeto de topo (`explorador_isotype.polo_a.rotulo`,
   `explorador_isotype.etapas.0.nota`, `explorador_isotype.horas_necessarias`) e
   aponta o **controle** certo com rótulo específico (`Síntese visual (ISOTYPE) —
   Polo A — Rótulo`), em vez de repetir a linha do bloco inteiro.
   `IsotypeBuilderField` marca cada campo com `aria-invalid`/`aria-describedby`.
3. **`preview` do payload reaproveitado.** `StructureSpec.preview`
   (`{ label, kind: 'timeline-isotype', note? }`) declara a pré-visualização do
   marco na forma do portal; o componente é resolvido por
   `lib/structure-preview.ts` (registro `kind → lazy component`), mantendo o shell
   sem `if` por `targetType`. `TimelineIsotypePreview` mostra os metadados do
   marco e a síntese visual em **SVG estático** (as três variantes), **somente
   leitura** — o explorador **interativo** (`motion/react`, foco e seleção) segue
   sendo o do repositório do site (`estudemarxismo-site`); o CMS **não** mantém um
   explorador paralelo. Aderência visual exata dependeria de um pacote de UI
   compartilhado entre os dois repositórios — dívida registrada, fora deste
   escopo.
4. **Serialização `json` pelo fluxo existente.** Nenhum serializador novo:
   `serializeContentEntry` já emite JSON puro para `SITE_CONTENT_FORMAT[type] ===
   'json'` e o publish aplica `status: publicado`. Verificado ponta a ponta
   (arquivo `src/content/timeline/<idioma>/<slug>.json` no bare repo do teste).
5. **`timeline` roteia para `structured`** (`resolveDraftEditorKind`); as áreas
   do webmaster (`header`, `footer`, `navigation`, `categories`, `faq`) seguem em
   `unsupported` até as suas issues. Com #48, #49 e #50, os **cinco** tipos de
   conteúdo do site (`textos`, `analises`, `glossario`, `trilhas`, `timeline`)
   têm editor dedicado.
