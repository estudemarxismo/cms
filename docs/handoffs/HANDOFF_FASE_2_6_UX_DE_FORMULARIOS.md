# Handoff — Fase 2.6: UX de Formulários

- **Projeto:** `estudemarxismo/cms` — painel editorial (`central.estudemarxismo.com.br`)
- **Fase encerrada:** `Fase 2.6 — UX de Formulários: Pesquisa, Análise e Plano de Ajustes` — pesquisa
  de boas práticas, auditoria dos formulários existentes, plano priorizado de ajustes e **padronização
  de componentes reutilizáveis** de formulário.
- **Período:** 15/12/2026 (21:53 → 23:50) — milestone formalmente fechado em 17/12/2026 01:57:55Z
- **Status:** **concluída**
- **Milestone (GitHub):** [`Fase 2.6 — UX de Formulários`](https://github.com/estudemarxismo/cms/milestone/7)
  (`milestone/7` — fechado, 3 issues, 0 abertas)
- **SHA final do bloco:** `b826c57`
- **Issues concluídas:** `#32`, `#33`, `#34` (+ `#35`, entregue no mesmo commit, sem milestone)
- **Commits de referência:** `b110067` (implementação + padronização + auth gate) · `b826c57`
  (persistência das decisões globais em `docs/`)
- **Handoffs relacionados:** [Fase 2.5](HANDOFF_FASE_2_5_MODELAGEM_DE_DADOS.md) ·
  [Etapa 0](HANDOFF_ETAPA_0_CONTRATOS_E_FUNDACAO.md) · [Fase 4](HANDOFF_FASE_4_HARDENING_E_GOLIVE.md)

---

## 1. Escopo entregue (issue → entrega → evidência)

| Issue | Título | Entrega | CI run | Evidência |
| :--- | :--- | :--- | :--- | :--- |
| [`#32`](https://github.com/estudemarxismo/cms/issues/32) | Fase 2.6.1 — Pesquisa de boas práticas e referências de UX de formulários | **sem commit próprio** — artefato em [`../auditoria-ux-formularios.md`](../auditoria-ux-formularios.md) | — | Documento versionado em `b826c57` |
| [`#33`](https://github.com/estudemarxismo/cms/issues/33) | Fase 2.6.2 — Auditoria dos formulários atuais + **Plano de Ajustes** para aprovação | **sem commit próprio** — lotes P0/P1/P2 em [`../auditoria-ux-formularios.md`](../auditoria-ux-formularios.md) | — | Documento versionado em `b826c57` |
| [`#34`](https://github.com/estudemarxismo/cms/issues/34) | Fase 2.6.3 — Implementação dos ajustes aprovados e **padronização de componentes de formulário** | `b110067` (+ docs em `b826c57`) | [`49676228288`](https://github.com/estudemarxismo/cms/actions/runs/49676228288) (+[`49677697571`](https://github.com/estudemarxismo/cms/actions/runs/49677697571)) | `apps/web/src/components/forms/*`, [`../padroes-componentes-e-decisoes.md`](../padroes-componentes-e-decisoes.md), [`../auditoria-ux-formularios.md`](../auditoria-ux-formularios.md) |
| [`#35`](https://github.com/estudemarxismo/cms/issues/35) | [Segurança/Auth] Bloquear qualquer conteúdo sem autenticação e redirecionar para `/login` | `b110067` (`closes #34, closes #35`) | [`49676228288`](https://github.com/estudemarxismo/cms/actions/runs/49676228288) | `apps/web/src/lib/api.ts` (`onAuthFailure`), rotas do shell |
| [`#31`](https://github.com/estudemarxismo/cms/issues/31) | [UX/Editor] *Lazy draft* ao alterar conteúdo + botão Fechar com aviso de descarte | `c4c7726` | [`49657375022`](https://github.com/estudemarxismo/cms/actions/runs/49657375022) | `apps/web/src/App.tsx` |

**Notas de evidência:**

- **`#32` e `#33` são issues de pesquisa/auditoria — não têm commit próprio.** O produto (pesquisa +
  plano priorizado) foi consolidado no documento [`../auditoria-ux-formularios.md`](../auditoria-ux-formularios.md),
  versionado no commit `b826c57`. Isso é explícito: não há SHA de código atribuível a elas.
- **`#35` (auth gate) entrou no mesmo commit da `#34`** (`b110067`, mensagem com dois `closes`), embora
  não pertença ao milestone `Fase 2.6`. A `#31` (lazy draft) é a vizinha imediata desse trabalho e está
  registrada aqui por completude do fluxo de formulário/editor.
- **`#34` fechou em 15/12/2026 23:41:28Z**, o mesmo minuto do CI `49676228288` — a `b826c57` (23:50)
  persistiu as definições em `docs/`.

---

## 2. Decisões consolidadas

Esta fase é a origem do **padrão de formulários do CMS** (regras que hoje estão no `AGENTS.md` e em
[`../padroes-componentes-e-decisoes.md`](../padroes-componentes-e-decisoes.md)):

- **D26-1 — Componentes de formulário são primitivos obrigatórios.** Toda tela reutiliza
  `FormField`, `RequiredFieldsLegend`, `ValidationSummary`, `SegmentedRadioGroup`, `AutocompleteInput`,
  `TagAutocompleteField`, `InlineConfirm`, `RejectReasonPanel` e `FilterBar`
  (`apps/web/src/components/forms/`). Padrão que apareça em 2+ lugares deve ser extraído, nunca copiado.
- **D26-2 — Botão único de criação (`+ Novo Conteúdo`).** A escolha de *Tipo de conteúdo* e *Formato da
  Análise* acontece **dentro** da tela de criação — não há botões separados por tipo no cabeçalho.
- **D26-3 — Criação preguiçosa (*lazy draft*).** Abrir "novo" ou editar um item cria um rascunho
  **virtual em memória** (`virtual:…`); `POST /api/drafts` só é chamado quando o usuário salva
  (`#31`, `c4c7726`).
- **D26-4 — Salvamento estritamente manual (sem autosave).** Sem debounce e sem salvar ao trocar de
  menu; salvar é bloqueado com campos obrigatórios vazios ou `revisao_direitos_autorais` desmarcado.
  Sair com alterações pendentes abre confirmação inline de descarte.
- **D26-5 — Hierarquia da tecla `Escape`.** `Esc` fecha primeiro o overlay mais interno
  (`RichMdxEditor`, popover do `MdxPreview`, `InlineConfirm`, `RejectReasonPanel`, histórico); sem
  overlays, fecha o editor e volta à listagem (ou abre confirmação de descarte).
- **D26-6 — Autocomplete sem remoção acidental.** Em `TagAutocompleteField`, `Backspace` no campo vazio
  **não** remove chips; a remoção é só pelo botão `×`. Buscas ignoram acentos e caixa.
- **D26-7 — Rótulos amigáveis na UI, contratos crus no schema.** A UI nunca exibe nome cru de campo
  (ex.: `fonte_url` → "URL da Fonte"); o mapeamento é feito na camada de UI, **sem** alterar as strings
  de `@estudemarxismo/shared` (o pacote tem testes de contrato próprios).

*Fonte de todas:* [`../padroes-componentes-e-decisoes.md`](../padroes-componentes-e-decisoes.md),
[`../auditoria-ux-formularios.md`](../auditoria-ux-formularios.md), `b110067`, `c4c7726`, `b826c57`,
[`../../AGENTS.md`](../../AGENTS.md) §3–§4.

---

## 3. Operações

- **Sem mudança de produção nesta fase** (frontend + docs). O auth gate da `#35` passou a valer no
  deploy seguinte: respostas `401`/`403` (`USER_INACTIVE` / `USER_NOT_PROVISIONED`) limpam a sessão via
  `onAuthFailure` e redirecionam para `/login`.
- Runbook de incidentes (inclui o caso de auth) em [`../runbooks/incidentes.md`](../runbooks/incidentes.md).

---

## 4. Pendências

- **Nenhuma pendência aberta nesta fase** — as três issues foram concluídas e o milestone está fechado.
- Herdadas (consumidores deste padrão, ainda abertos):
  - **Fase 2.4** — editores estruturados (`#10`, `#48`, `#49`, `#50`): dependem da fundação `#41`
    ([Etapa 0](HANDOFF_ETAPA_0_CONTRATOS_E_FUNDACAO.md)).
  - **Fase 3** — formulários do Webmaster (`#12`–`#15`, `#51`, `#52`): devem reutilizar os primitivos
    de `components/forms/*`.
  - **Acessibilidade automatizada** sobre esses fluxos veio depois (`#54`, ADR-0007) → ver
    [Fase 4](HANDOFF_FASE_4_HARDENING_E_GOLIVE.md).

---

## 5. Como verificar (reprodutível)

```bash
npm install
npm run lint
npm run typecheck
npm test
npm run build
```

Pontos específicos desta fase:

- **Primitivos reutilizados:** `ls apps/web/src/components/forms/` — 8 arquivos + `index.ts`
  (`FormField`, `ValidationSummary`, `SegmentedRadioGroup`, `TagAutocompleteField`, `InlineConfirm`,
  `RejectReasonPanel`, `AutocompleteInput`, `FilterBar`); `RequiredFieldsLegend` é co-localizado em
  `FormField.tsx` e exportado pelo `index.ts` — os **9 primitivos** saem do mesmo barrel.
- **Fluxo de criação/salvamento:** na UI autenticada, abra `+ Novo Conteúdo` — nenhum `POST /api/drafts`
  deve sair até o clique em salvar (verifique a aba Network); salvar com campo obrigatório vazio deve ser
  bloqueado com resumo de validação.
- **`Esc`:** abra o editor rico, abra o popover do preview, pressione `Esc` duas vezes — deve fechar
  primeiro o popover e depois o editor.
- **Autocomplete:** digite e apague um termo com `Backspace` até esvaziar — nenhum chip deve ser
  removido.
- **Auth gate (`#35`):** com sessão expirada, qualquer rota interna deve redirecionar para `/login` sem
  renderizar conteúdo.
