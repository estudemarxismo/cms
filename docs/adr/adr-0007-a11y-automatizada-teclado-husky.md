# ADR-0007 — Acessibilidade automatizada (axe-core no Vitest) + teclado (focus-trap e grafo) + gate de pré-commit (husky)

- **Status:** Aceito (20/12/2026)
- **Data:** 16/12/2026
- **Aprovação:** PO (Pedro) — ratificação em bloco do plano v2 (decisões D2–D11, 20/12/2026); card Kanban `t_81230f51`.
- **Evidência (implementado):** `apps/web/tests/a11y.test.tsx:1` (axe-core na suíte Vitest); gate `.husky/pre-commit:1`.
- **Card Kanban:** `t_eac99237` (tenant `estudemarxismo`)
- **Issues relacionadas:** CMS `#54` (Fase 4.4)
- **Autores:** squad FE (auditoria Fase 4)

---

## 1. Contexto

A auditoria da Fase 4 (issue CMS `#54`, milestone Etapa 0/fase-4) registrou duas lacunas:

1. **Nenhuma verificação de acessibilidade rodava de forma automatizada.** Existia
   `@axe-core/playwright` como dependência, mas só no caminho e2e — que não cobre os
   fluxos internos com mais complexidade do Estúdio (editor rico tiptap, preview MDX com
   os 3 temas, grafo de conexões) nem o **drawer de histórico**. Regressões de a11y de
   teclado/ARIA podiam entrar sem nenhum sinal no gate de PR.
2. **Não havia gate local de commit.** `npm run lint`/`typecheck`/`test` só rodavam se a
   pessoa lembrasse; o CI pegava depois, com custo de ida e volta.

Fatos verificados (`path:line` em 16/12/2026):

- `vitest.config.ts` — suíte Vitest 4 (`environment: 'node'` por padrão; os testes de
  componente declaram `// @vitest-environment jsdom`), timeout global 15s.
- `apps/web/src/components/DraftHistoryTimeline.tsx:151` — o drawer tratava `Esc` mas
  **não** prendia o foco nem devolvia ao gatilho ao fechar.
- `apps/web/src/components/ConnectionsGraph.tsx:193` — os nós do grafo eram `<g>` só com
  `onClick`/`onMouseEnter`: **inacessíveis por teclado**, sem `role`, sem nome acessível.
- `apps/web/src/components/MdxPreview.tsx:17` — os 3 temas do preview são `papel`,
  `escuro`, `sepia` (`data-preview-theme`).
- Não havia `husky`/`.husky/pre-commit` nem script `prepare`.

Restrição de política: o projeto usa **Vitest + Testing Library**, nunca jest; dependências
novas entram com **pin exato** e apenas estáveis (`save-exact=true`).

## 2. Decisão

1. **a11y automatizada na suíte Vitest via `axe-core` direto.** Novo helper
   `apps/web/tests/helpers/a11y.ts` (`auditA11y`) roda o axe com `runOnly` nas tags
   **WCAG 2.1 A/AA** e expõe `blocking` (apenas `impact: critical | serious`, o critério
   de aceite) e `all`. Dois arquivos de teste cobrem os fluxos de maior complexidade e os
   3 temas do preview:
   - `apps/web/tests/a11y.test.tsx` — preview MDX nos 3 temas, Estúdio (editor + preview +
     grafo), painel de rascunhos e drawer de histórico;
   - `apps/web/tests/a11y-keyboard.test.tsx` — teclado (focus-trap e grafo).
   **Exclusão justificada:** a regra `color-contrast` é desligada no jsdom (não há layout
   nem motor de pintura; o axe devolve `incomplete`, não violação) — o contraste real é
   coberto pelo e2e com `@axe-core/playwright` em navegador real e pelos tokens WCAG 2.2 AA
   do design system. Não usamos `vitest-axe` (depende dos matchers do jest, sem manutenção).
2. **Focus-trap padronizado** em `apps/web/src/lib/focus-trap.ts` (`useFocusTrap`): ao
   ativar, foca o primeiro elemento focável do container; `Tab`/`Shift+Tab` ciclam dentro
   (nunca escapam); ao desativar/desmontar, devolve o foco ao elemento que estava focado
   antes. `Esc` continua sendo responsabilidade de cada diálogo. O drawer de histórico
   (`DraftHistoryTimeline`) passa a usá-lo.
3. **Grafo navegável por teclado.** Em `ConnectionsGraph`, cada nó (`<g>`) ganha
   `role="button"`, `tabIndex=0`, `aria-label` (tipo + rótulo + slug), `aria-pressed`,
   ativação por **Enter/Espaço** (com `preventDefault` no Espaço), indicador visual de foco
   e anúncio de seleção em `role="status" aria-live="polite"` (live region). O `<svg>`
   passa de `role="img"` para `role="group"` (um `role="img"` esconderia os nós
   interativos da árvore de acessibilidade).
4. **Gate local de pré-commit com husky** (`prepare: husky`, `.husky/pre-commit`), rodando
   `npm run lint` + `npm run typecheck` + `npm test` — as mesmas verificações do CI. Pular
   pontualmente: `git commit --no-verify` ou `HUSKY=0`.

## 3. Alternativas consideradas

| Alternativa | Por que foi descartada |
| :--- | :--- |
| `vitest-axe` (matcher `toHaveNoViolations`) | Depende dos matchers do jest, sem manutenção recente; o helper com `axe-core` direto dá controle das regras/tags e do critério de aceite. |
| Rodar só o axe no e2e (`@axe-core/playwright`) | Já existe e cobre o app real, mas o e2e é caro/lento e não entra no gate rápido de PR; os fluxos internos (editor, preview por tema, grafo) precisam de cobertura barata no unitário. |
| `jest-axe` | Projeto usa Vitest, não jest (proibido pela issue). |
| Medir `color-contrast` no jsdom | Impossível sem layout/pintura — produz só `incomplete`. |
| Hook de pré-commit só com `lint` | O mínimo da issue inclui `typecheck`; os testes (15s para a suíte completa) garantem que a regressão quebra no commit, não no CI. |
| Lib de focus-trap de terceiros (ex.: `focus-trap-react`) | Um hook de ~60 linhas cobre o caso (Tab ciclado + devolução de foco) sem dependência nova estável; menos superfície. |

## 4. Consequências

- **Positivas:** a11y de teclado/ARIA passa a ter sinal automático no gate; os 3 temas do
  preview são auditados a cada PR; o drawer de histórico e o grafo ficam operáveis por
  teclado e anunciados por leitor de tela; commits não passam mais quebrados (lint/type/test
  no hook).
- **Negativas / custos:** o pré-commit adiciona ~40s por commit (lint + typecheck + test);
  o helper exige a exclusão justificada de `color-contrast` no jsdom (documentada).
- **Neutras / a observar:** o axe no jsdom não cobre layout (sobreposição, contraste,
  reflow) — esses seguem responsabilidade do e2e/Playwright. `aria-pressed` no `<g>`
  transforma cada nó em botão de alternância; é o modelo correto para "selecionar/desmarcar".

## 5. Riscos e mitigações

| # | Risco | Prob. | Impacto | Mitigação |
| :--- | :--- | :--- | :--- | :--- |
| R1 | Adoção futura de `role="img"` no SVG reintroduzir a regressão de teclado | baixa | médio | Teste de teclado em `a11y-keyboard.test.tsx` falha se os nós deixarem de ser botões focáveis |
| R2 | Pré-commit lento desestimular commits atômicos | média | baixo | Hook roda as mesmas verificações do CI (evita ida e volta); `--no-verify`/`HUSKY=0` documentados no README |
| R3 | Regra de a11y do axe mudar de impacto entre versões | baixa | baixo | `axe-core` pinado exato (4.14.1, mesma versão do `@axe-core/playwright`) |
| R4 | Falso-positivo do axe no jsdom por ruído de harness | baixa | baixo | Auditoria no `document.body` do render real; exclusões só com justificativa documentada |

## 6. Plano de execução (opcional)

1. Helper `auditA11y` + `a11y.test.tsx` (3 temas + fluxos) e `a11y-keyboard.test.tsx`.
2. `useFocusTrap` + uso em `DraftHistoryTimeline`.
3. Teclado/ARIA/live region em `ConnectionsGraph`.
4. husky (`prepare` + `.husky/pre-commit`) + README + `.gitignore`.
5. Gate: `lint && typecheck && typecheck:e2e && test && build`.

## 7. Decisões do dono

- Aprovação formal do ADR (mudança de `Status` para `Aprovado (DD/MM/AAAA)`).
- Confirmação de que o escopo do hook de pré-commit (lint + typecheck + test) é o desejado,
  ou redução para lint + typecheck caso o custo por commit incomode.
