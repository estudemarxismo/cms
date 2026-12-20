# ADR-0017 — Revisão editorial dentro do CMS: thread de comentários com resolução, diff rascunho × publicado e status de PR/CI no rascunho

- **Status:** Proposto
- **Data:** 20/12/2026
- **Aprovação:** — (ADR de decisão **parcialmente** implementada: backend da issue `#15` em `main` desde `ae06b16`; frontend ainda na fila — decisão D7 do plano v2. Ratificação formal pendente do PO — Onda 1 item 7)
- **Card Kanban:** `t_81230f51` (tenant `estudemarxismo`)
- **Issues relacionadas:** CMS `#15` (Fase 3.4 — tela de revisão editorial com diff visual, notas internas e aprovação em 1 clique; **aberta**: BE entregue, FE pendente)
- **Relacionados:** `adr-0010-publicacao-concorrencia.md` (CAS/lease), `adr-0014-publicacao-via-pr.md` (PR/CI), `adr-0012-workflow-status-por-linha-itens-estruturais.md` (workflow), `adr-0013-autenticacao-jwks-rbac.md` (RBAC)
- **Autores:** `@arq` (retro-ADR parcial), a partir do código em `cms@f930896`
- **Supersedes:** —

---

## 1. Contexto

A revisão editorial acontecia fora do CMS: o revisor abria o rascunho, comparava mentalmente com a versão publicada e registrava observações em canais externos (issue, mensagem). Isso produzia três problemas:

1. **Sem diff:** não havia como ver o que mudou entre o rascunho e o que está publicado — o revisor dependia da memória.
2. **Sem thread:** observações não tinham dono, estado (aberta/resolvida) nem histórico.
3. **Sem visibilidade do PR/CI:** depois de publicar, o editor não sabia se o PR estava aberto, se o CI passou ou se foi mesclado sem sair do CMS.

A issue `#15` (Fase 3.4) resolve isso. O **backend foi entregue** no commit `ae06b16` (thread, diff, `prStatus`/`ciStatus`); o **frontend está na fila** (decisão D7 do plano v2 libera a FE depois do GATE 1). Este ADR registra as decisões já em produção e marca explicitamente o que ainda não existe.

### 1.1. Fatos verificados (evidência `path:line`)

| Fato | Evidência |
| :--- | :--- |
| O diff rascunho × versão publicada é **computado no servidor**, campo a campo e linha a linha (corpo MDX) | `apps/api/src/services/draft-diff.ts:12` (`DraftDiffField`), `:26` (`DraftDiffLine`), `:138` (`computeLineDiff`), `:312` (`buildDraftDiff`) |
| A rota do diff é `GET /api/drafts/:id/diff` | `apps/api/src/routes/drafts.ts:1663` |
| Comentários de revisão são uma **thread por revisão** (`content_revision_id` XOR `page_revision_id`), com soft delete e autor | `apps/api/src/routes/drafts.ts:128-141` (hidratação da thread) |
| O comentário pode ser **resolvido** (`resolvedBy`/`resolvedAt`), com o nome de quem resolveu resolvido em lote | `apps/api/src/routes/drafts.ts:144-161`; rotas em `:172` (`POST /:id/comments`, `POST /:id/comments/:commentId/resolve`) |
| `publish_requests` guarda `pr_status` e `ci_status` (default `pending`/`unknown`) | `apps/api/src/db/schema.ts:717-718` |
| O publish grava `prStatus: 'open'`/`ciStatus: 'queued'` ao abrir o PR; o webhook grava `merged`/`success` no merge e `closed` no fechamento sem merge | `apps/api/src/routes/publish.ts:731-732`; `apps/api/src/routes/webhooks.ts:174`, `:355` |
| O contrato da thread, do diff e do "PR intel" está no **`@estudemarxismo/shared`** (`ReviewCommentSchema`, `DraftDiffSchema`, `prStatus`/`ciStatus` no Draft) | `estudemarxismo/schemas` — `src/api-contracts.ts:91`, `:158-166`, `:312` |
| **Dívida de contrato:** o CMS ainda define tipos locais (`DraftDiffResult`, `ReviewCommentWithThread`, `DraftWithPrIntel`) porque o pin publicado não tem esses tipos | `apps/api/src/services/draft-diff.ts:12-48`; análise `t_f863a175` §1 (release `1.4.0` pendente) |
| A issue `#15` está **aberta** — a tela (FE) não está entregue | `gh issue view 15` (estado `OPEN`) |

### 1.2. O que está em jogo

- **Qualidade editorial:** o revisor precisa ver exatamente o que mudou, não confiar na memória.
- **Rastreabilidade da revisão:** quem pediu mudança, quem resolveu, quando — dentro do CMS, não em canal externo.
- **Fonte de verdade do diff:** se o cliente calcular o diff, dois editores podem ver coisas diferentes; o servidor é o lugar determinístico.
- **Contrato cross-repo:** thread/diff/prStatus atravessam o pacote `shared`; sem release, o CMS duplica tipo (dívida real hoje).

---

## 2. Decisão

1. **A revisão acontece no rascunho, antes do PR.** O CMS é a superfície de revisão editorial; o PR no GitHub continua sendo o gate de publicação (ADR-0014), mas **não** é onde a revisão de conteúdo acontece.

2. **Comentários são threads versionadas por revisão.** Cada comentário pertence a uma revisão (`content_revision_id` XOR `page_revision_id`) — o mesmo invariante Arc do histórico editorial. Comentário tem autor, corpo, `createdAt`, soft delete e estado de resolução (`resolvedBy` + `resolvedAt`). Resolver não apaga: preserva a trilha.

3. **O diff é server-side e determinístico.** `GET /api/drafts/:id/diff` compara o rascunho com a **versão publicada** (base `main`) e devolve dois níveis: campo a campo (`DraftDiffField`, com `before`/`after`/`changed`) e linha a linha do corpo MDX (`DraftDiffLine`, com `added`/`removed`/`unchanged`). A UI não recalcula o diff.

4. **O status do PR/CI é dado do rascunho.** `prStatus` e `ciStatus` vivem em `publish_requests` e são atualizados pelo publish (abertura) e pelo webhook (merge/fechamento). O editor vê o andamento sem sair do CMS.

5. **O contrato é do pacote compartilhado.** `ReviewCommentSchema`, `DraftDiffSchema` e os campos de PR no Draft pertencem ao `@estudemarxismo/shared`; a duplicação local no CMS é **provisória** e some com a release `1.4.0` (card de release).

6. **O diff é somente leitura.** Ele não altera rascunho, não faz merge e não decide conflito; conflito de concorrência é do publish (ADR-0010).

7. **A FE pode evoluir sem mudar este ADR.** Este documento fixa o contrato e as regras do backend; decisões de layout/UX da tela entram em `docs/ux/` quando a FE da `#15` for especificada.

---

## 3. Alternativas consideradas

| Alternativa | Por que foi descartada |
| :--- | :--- |
| **Revisar apenas no PR do GitHub** | Exigiria conta/permissão no GitHub para todo revisor, tira a revisão do contexto editorial e não cobre rascunho (antes do PR). |
| **Notas internas em texto livre, sem thread/resolve** | Sem dono, sem estado e sem histórico; a revisão vira caixa de recados. |
| **Diff calculado no cliente** | Duplica regra, permite divergência entre revisores e expõe a lógica a mudanças de UI. |
| **Somente diff de texto (linha)** | Conteúdo estruturado (`trilhas`, `glossario`, `timeline`) precisa de diff por campo; só linha perderia a mudança de metadado. |
| **Somente diff por campo** | O corpo MDX é texto; sem diff de linha o revisor não vê onde a prosa mudou. |
| **Consultar o GitHub a cada render para saber PR/CI** | Rate limit, latência e dependência de rede na UI; o webhook + persistência resolve. |
| **Comentário atrelado ao conteúdo (não à revisão)** | Perderia o histórico por versão; a discussão vazaria entre revisões diferentes. |

---

## 4. Consequências

- **Positivas:**
  - Revisão com diff real e thread rastreável, dentro do CMS, com RBAC já existente.
  - Diff determinístico no servidor; a UI é apresentação.
  - Editor acompanha PR/CI sem sair do CMS.
  - Contrato reutilizável no pacote compartilhado (quando a `1.4.0` sair).

- **Negativas / custos:**
  - Duas superfícies de revisão (CMS e GitHub PR) — é preciso deixar claro que o CMS é a revisão de **conteúdo** e o PR é o gate de **publicação**.
  - Comentários internos são dado pessoal (nome/e-mail) e precisam de RBAC/expurgo.
  - Diff de corpos grandes custa CPU; precisa de limites.
  - **Dívida de contrato ativa:** tipos locais no CMS até a release `1.4.0` do `shared` (risco de drift).
  - **FE pendente:** a `#15` está aberta; o valor pleno da decisão só existe quando a tela for entregue.

- **Neutras / a observar:**
  - `resolvedBy`/`resolvedAt` são estado atual, não trilha completa; o histórico de eventos fica em `revision_events`/`audit_logs` conforme a ação.
  - A base do diff é a versão publicada (`main`); se a `main` mudar durante a revisão, o diff é recalculado na próxima requisição.
  - O webhook é a fonte dos estados `merged`/`closed`; sem webhook o `prStatus` fica desatualizado (runbook `github-app.md`).

---

## 5. Riscos e mitigações

| # | Risco | Prob. | Impacto | Mitigação |
| :--- | :--- | :--- | :--- | :--- |
| R1 | Diff desatualizado porque a `main` avançou | alta | médio | Diff calculado a cada requisição sobre a versão publicada atual; UI indica a base; publish revalida conflito (ADR-0010). |
| R2 | XSS em corpo de comentário | baixa | alto | Renderização por React (escape por padrão); proibido `dangerouslySetInnerHTML`; sanitização se houver Markdown. |
| R3 | Comentário interno vaza para o site/público | baixa | alto | Thread só em rota autenticada; nunca serializada para o repo do site; RBAC (ADR-0013). |
| R4 | Drift entre tipo local do CMS e contrato do `shared` | alta | médio | Release `1.4.0` com os tipos (#15) e remoção dos tipos locais; `check-shared-pin` no CI. |
| R5 | Diff de corpo muito grande degrada a API | média | médio | Limite de tamanho do corpo na validação; diff por linha com algoritmo linear; timeout. |
| R6 | Editor acha que o PR mergeado = conteúdo no ar | média | baixo | `prStatus`/`ciStatus` + link do PR; após merge, o deploy do site (ADR-0003) é o passo final. |

---

## 6. Plano de execução

**Este ADR é docs-only** — registra o backend já entregue e a decisão pendente de FE.

1. **Este card (`t_81230f51`):** persistir o ADR como `Proposto` + linha no índice.
2. **Ratificação (PO):** promover para `Aceito (DD/MM/AAAA)` no GATE do plano v2 — pode ocorrer junto com o GATE 1 da FE da `#15`.
3. **Release `1.4.0` do `shared` (card próprio):** publicar os tipos de thread/diff/PR e remover os tipos locais do CMS.
4. **Onda 2 (@arq):** retro-spec `docs/specs/revisao-editorial-e-diff.md` (risco ALTO) com STRIDE; **Onda 2 (@ui-ux):** doc de UX da tela quando a FE entrar.

---

## 7. Decisões do dono

- **Ratificar o backend da `#15`** (thread + diff + prStatus/ciStatus, em `main` desde `ae06b16`) — pendente.
- **Confirmar que a revisão de conteúdo é no CMS e o PR é só o gate de publicação** — evita expectativa de revisão no GitHub.
- **Liberar a FE da `#15`** no fluxo v2 (decisão D7 já aprovada em 20/12/2026) após o GATE 1 da spec.
