---
feature: <slug-da-feature>
status: draft
issue: "#N"
spec: docs/specs/<feature>.md
telas: []
data: DD/MM/AAAA
---

<!--
  TEMPLATE de UX do Estude Marxismo (CMS) — metodologia v2.
  Copie para docs/ux/<feature>.md, preencha e remova estes comentários.
  Obrigatório quando a spec tem area: frontend (ver docs/ux/README.md).
  Seções 0–7 são obrigatórias; onde não se aplica, escreva "N/A — <motivo>".
-->

# UX — <feature>

## 0. Contexto · Issue · spec (docs/specs/…) · telas afetadas

- **Issue:** `<#N>`
- **Spec:** `docs/specs/<feature>.md` — `risco_provisorio` / `risco_efetivo`
- **Telas / componentes afetados:**
  - `<rota ou tela>` — `apps/web/src/<caminho>` (`path:linha`)
- **Papel / persona:** `<escritor · revisor · webmaster · público do site>`

## 1. Fluxo do usuário (Mermaid; caminhos de erro)

```mermaid
flowchart TD
    A[Entrada] --> B{Validação}
    B -- ok --> C[Sucesso]
    B -- erro --> D[Estado de erro: mensagem + ação de recuperação]
```

- **Caminho feliz:** `<passos em ordem>`
- **Caminhos de erro:** `<cada erro: o que o usuário vê e como sai do estado>`

## 2. Componentes e Design System (reusar X; novo só justificado; tokens)

| Elemento | Componente reutilizado | Tokens / variáveis CSS | Observação |
| :--- | :--- | :--- | :--- |
| `<botão primário>` | `<components/forms/...>` | `--accent`, `--bg-paper` | `<—>` |

- **Componente novo:** `<nome — justificativa>` ou `nenhum`

## 3. Matriz de estados (tela/bloco × Loading · Empty · Error · Success)

| Tela / bloco | Loading | Empty | Error | Success |
| :--- | :--- | :--- | :--- | :--- |
| `<editar rascunho>` | `<skeleton/spinner + aria-busy>` | `<texto + CTA>` | `<mensagem + recuperação>` | `<feedback>` |

## 4. Microcopy (títulos, labels, placeholders, botões, validações, erros)

| Elemento | Texto (pt-BR) | Observação (tom, aria) |
| :--- | :--- | :--- |
| Título | `<...>` | |
| Label | `<...>` | |
| Placeholder | `<...>` | |
| Botão primário | `<...>` | |
| Validação | `<campo traduzido — nunca snake_case>` | |
| Erro de rede | `<... com ação "Tentar de novo">` | |

## 5. Acessibilidade WCAG 2.2 AA (foco, teclado/Esc, aria-*, contraste, reduced-motion)

- **Foco:** `<onde entra, ordem, focus-trap se overlay>`
- **Teclado:** `<atalhos; posição do Esc na hierarquia de docs/padroes-componentes-e-decisoes.md>`
- **ARIA:** `<aria-busy, aria-live, aria-describedby, role...>`
- **Contraste:** `<pares de cor usados ≥ 4.5:1 (texto) / ≥ 3:1 (UI)>`
- **Movimento:** `<respeita prefers-reduced-motion? sim/não — como>`
- **Critérios AA afetados:** `<ex.: 2.4.3 focus order, 1.4.3 contrast, 2.1.1 keyboard, 4.1.2 name/role/value>`

## 6. Responsividade (mobile/desktop, toque ≥44px, reflow 320px/200%)

| Breakpoint | Comportamento | Alvo de toque |
| :--- | :--- | :--- |
| 320–639px | `<...>` | ≥ 44px |
| ≥ 1024px | `<...>` | `—` |

## 7. Riscos e decisões abertas (PO)

| # | Risco / decisão | Impacto | Proposta / dono |
| :--- | :--- | :--- | :--- |
| U1 | `<...>` | `<alto/médio/baixo>` | `PO decide no GATE 1` |
