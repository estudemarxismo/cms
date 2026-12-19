# ADR-0011 — Dispatcher de editores por `targetType` e editor JSON estruturado

- **Status:** Proposto
- **Data:** 19/12/2026
- **Aprovação:** — (pendente; card Kanban `t_08e8adc2` → revisão do dono/@pm antes do merge)
- **Card Kanban:** `t_08e8adc2` (tenant `estudemarxismo`)
- **Issues relacionadas:** CMS `#41` (Etapa 0.6 — fundação da Fase 2.4)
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
