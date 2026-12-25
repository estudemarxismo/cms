# UX — Documentos de experiência (`estudemarxismo/cms`)

`docs/ux/` guarda o **documento de UX por feature** — fluxo, Design System, estados, microcopy e acessibilidade — escrito pelo **@ui-ux** quando a spec tem `area: frontend` e aprovado no **GATE 1** junto com a spec. Também recebe os **retro-UX** por fluxo previstos na Onda 2 da adequação v2.

> **Regra v2:** toda feature com `area: frontend` em `docs/specs/<feature>.md` precisa de `docs/ux/<feature>.md` com `status: aprovado` antes do `@dev` começar a codificar UI.

## Pipeline

```text
@arq (docs/specs/<feature>.md) -> @ui-ux (docs/ux/<feature>.md) -> GATE 1 (PO aprova spec + UX)
  -> @dev (TDD) -> @sec (docs/reviews) -> @documentador -> GATE 2 (merge squash)
```

## Convenção

- **Arquivo:** `docs/ux/<feature>.md` — mesmo `<feature>` (kebab-case) da spec em `docs/specs/<feature>.md`.
- **Template:** [`TEMPLATE.md`](./TEMPLATE.md) — 7 seções obrigatórias (§0–§7).
- **Frontmatter:** `feature`, `status` (`draft` · `aprovado` · `implementado`), `issue`, `spec` (caminho da spec), `telas` (lista), `data`.
- **Sem seção vazia:** onde não se aplica, escreva `N/A — <motivo>`; não apague a seção.
- **Microcopy é texto final:** títulos, labels, botões, validações e erros saem prontos do doc — o `@dev` não inventa texto.
- **Reusar antes de criar:** componente novo só com justificativa explícita na §2.

## Regras por seção (o que o review rejeita)

| Seção | Mínimo aceitável |
| :--- | :--- |
| §0 Contexto | Issue, spec e telas afetadas nomeadas (`path:line` de rota/componente) |
| §1 Fluxo | Mermaid com caminho feliz **e** caminhos de erro; diagrama só do feliz é rejeitado |
| §2 Componentes/DS | Componente reutilizado citado (`components/forms/*`, `DeferredBoundary`…) e token do CSS real |
| §3 Matriz de estados | Toda tela/bloco × Loading · Empty · Error · Success preenchida (nenhuma célula em branco) |
| §4 Microcopy | Texto final em pt-BR: título, label, placeholder, botão, validação, erro |
| §5 A11y | WCAG 2.2 AA: foco, teclado/`Esc` (hierarquia documentada), `aria-*`, contraste ≥ 4.5:1, `reduced-motion` |
| §6 Responsividade | Mobile/desktop, alvo de toque ≥ 44px, reflow 320px / zoom 200% |
| §7 Riscos | Decisões abertas com dono (PO) e impacto |

## Referências vivas do Design System

- [`docs/design-system/README.md`](../design-system/README.md) — **Design System consolidado**: tokens ↔ CSS (hex + contraste), tipografia, espaçamento, movimento, inventário de componentes com matriz de estados, a11y WCAG 2.2 AA e a decisão D8 (paleta v2.3.0). É a referência principal da §2.
- [`docs/padroes-componentes-e-decisoes.md`](../padroes-componentes-e-decisoes.md) — inventário de `components/forms/*` e regras de fluxo, salvamento e teclado (`Esc`).
- [`docs/auditoria-ux-formularios.md`](../auditoria-ux-formularios.md) — achados e lotes P0/P1/P2 de formulários.
- [`docs/identidade-visual-estudio-modular.md`](../identidade-visual-estudio-modular.md) — identidade visual (*Estúdio Modular*).
- `apps/web/src/index.css` — tokens reais (`:root` / `@theme`): fonte única do que está no CSS hoje.
- ADRs de UI: [ADR-0007](../adr/adr-0007-a11y-automatizada-teclado-husky.md) (a11y automatizada e teclado), [ADR-0009](../adr/adr-0009-feedback-visual-sync-acervo.md) (feedback visual), [ADR-0011](../adr/adr-0011-dispatcher-editores-e-estrutura.md) (editores).

> O [Design System consolidado](../design-system/README.md) (tokens ↔ CSS, inventário com matriz de estados) é a referência principal da §2 de todo documento de UX.

## Índice de documentos de UX

| Feature | Issue | Status | Spec | Telas |
| :--- | :--- | :--- | :--- | :--- |
| [`fluxo-editorial.md`](./fluxo-editorial.md) | `#34`, `#35`, `#42`, `#54`, `#70` (retro) | `draft` | `N/A` — retro-UX | 10 (login → rascunhos → editor → revisão → publish) |
| [`area-webmaster.md`](./area-webmaster.md) | `#12`, `#13`, `#14`, `#30` (retro) | `draft` | `docs/specs/estrutura-webmaster-workflow.md` (PR dos retro-specs) | 7 (área · cabeçalho · rodapé · categorias · FAQ · manutenção · publicação via PR) |
| [`revisao-editorial.md`](./revisao-editorial.md) | `#15` (FE pendente) | `draft` | `docs/specs/revisao-editorial-e-diff.md` (PR dos retro-specs) | 8 (fila · workspace · prévia · comparação · checklist · thread · status PR/CI · aprovação) |
| [`webmaster-reorganizacao.md`](./webmaster-reorganizacao.md) | `#153` | `aprovado` | `docs/specs/webmaster-reorganizacao.md` (PR #154) | 6 (shell-abas · manutenção · cabeçalho/menus · rodapé · categorias · FAQ) |
| [`redesign-shell-dashboard.md`](./redesign-shell-dashboard.md) | `#198` | `implementado` | `docs/specs/redesign-shell-dashboard.md` (PR #199) | 11 (01 Home expandida · 02 Home colapsada · 03 Home drawer · 04 Rascunhos · 05 Editor MDX · 06 Acervo · 07 Arquivos · 08 Revisão · 09 Webmaster · 10 Equipe · 11 Login) |

Ao criar um documento, adicione a linha acima e mantenha `Status` igual ao frontmatter.
