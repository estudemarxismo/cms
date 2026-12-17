# ADR-0010 — Concorrência na publicação (multi-publisher): concorrência otimista por revisão + single-flight lock + lease explícito

- **Status:** Aprovado (17/12/2026 — decisão do dono)
- **Data:** 17/12/2026
- **Aprovação:** o dono (Pedro) ratificou a decisão em 17/12/2026 (concorrência do publish = **a+b+c+d**), registrada no card Kanban `t_80633f28`.
- **Decisores:** Pedro (dono) · Tech Lead
- **Contexto relacionado:** incidente de publish 17/12/2026 18:49:27Z (reqId `01a28556-2a0e-791a-a5a5-d19ff5810a90`, `--force-with-lease` → `stale info`); card `t_dce9f58e` (lease explícito, em voo); Issue [#42](https://github.com/estudemarxismo/cms/issues/42) (publish via PR); ADR-0002 (transações atômicas); ADR-0004 (domínio Webmaster)

## Contexto

O publish do CMS (`POST /api/drafts/:id/publish`, `apps/api/src/routes/publish.ts:217`) hoje **não detecta staleness de negócio**: a única proteção contra sobrescrita é o `git push --force-with-lease` (`apps/api/src/git/site-repo.ts:840-843`), que compara **refs Git**, não a revisão de rascunho que a aba do operador carregou. Dois cenários de colisão:

- **Mesmo rascunho / mesma branch** — dois operadores (ou o mesmo, em duas abas) publicam a mesma revisão. A checagem de status (`canPublishViaPullRequest`, `apps/api/src/services/editorial-workflow.ts:129`; chamada em `apps/api/src/routes/publish.ts:241-244`) é lida **fora** de qualquer lock que cubra o fluxo inteiro: ambas as requisições leem `in_review` antes de qualquer escrita em `pr_open` e ambas prosseguem. O motor Git é serializado por um mutex **por caminho de clone** (`withRepoLock`, `apps/api/src/git/site-repo.ts:322`, uso em `:787`; teste em `apps/api/tests/publish-hardening.test.ts:253`), mas esse mutex só impede sobreposição de operações Git — a segunda requisição, ao adquerir a vez, **sobrescreve a branch** (force-with-lease) e grava uma nova linha em `publish_requests` + `editorial_reviews` + evento + auditoria (`apps/api/src/routes/publish.ts:417-521`). Se a aba carregou uma revisão **anterior** a uma edição concorrente, o corpo publicado é o **velho**.
- **Rascunhos diferentes, mesma área (nav/categorias) / PR aberto anterior do mesmo branch** — sem lock global de área. `createPullRequest` já é idempotente para o mesmo head (`apps/api/src/git/github-app.ts:192-214`: 422 → lista PRs abertos → devolve o existente), então a republicação no mesmo branch atualiza o PR existente — inclusive sobrescrevendo a branch com conteúdo mais velho.

### O que já existe de guarda (leitura do código atual)

| Guarda | Onde | Cobre staleness de negócio? |
| :--- | :--- | :--- |
| Revisão somente-leitura em `published`/`pr_open` | `editorial-workflow.ts:42` (`READ_ONLY_WORKFLOW_STATUSES`) + `drafts.ts:669-672` (`REVISION_LOCKED`) | Não (só bloqueia edição, não publish) |
| Máquina de estados do publish (`in_review`/`pr_open`) | `editorial-workflow.ts:45,129`; `publish.ts:241-244` | Parcial (status, não versão) |
| **CAS no SAVE do rascunho** (`expectedVersion`) | `drafts.ts:702-716` (409 `VERSION_CONFLICT`); contrato em `estudemarxismo-schemas/src/api-contracts.ts:182` | **Sim, no save** — **ausente no publish** |
| `content_revisions.version` (bump a cada save) | `db/schema.ts:264`; bump em `drafts.ts:838` | É o insumo do CAS (não usado no publish) |
| `lastEditedBy` / `lastEditedAt` + `updatedAt` | `db/schema.ts:282-287` | Dado de "quem/quando" já disponível |
| uma revisão aberta por conteúdo (`REVISION_ALREADY_OPEN`) | `drafts.ts:50,267-277` | Não (criação de revisão) |
| Mutex Git in-process (por clone) | `site-repo.ts:313-336,787` | Serializa Git, **não** o fluxo HTTP |
| Idempotência de PR no mesmo head | `github-app.ts:192-214` | Não (reaponta p/ PR, não compara conteúdo) |
| `publish_requests` (branch/commit/PR) | `db/schema.ts:695-715` | Não há `UNIQUE` em `branch_name` (índice não-único em `db/migrations/0001_normalized_schema.ts:718`) |

**Conclusão:** o primitivo de concorrência otimista **já existe** (`version` + `expectedVersion` no save), mas **não foi aplicado ao publish**. É a peça que falta para detectar o staleness que o dono apontou.

## Decisão

Adotar **concorrência otimista por revisão como mecanismo primário**, complementada por **single-flight lock por revisão** e pela **política de branch com lease explícito** (já em voo). Combinação mínima viável: **a + b + c**, com **d** como a UX dos `409`.

1. **a — Concorrência otimista (primária).** `POST /api/drafts/:id/publish` passa a aceitar `expectedVersion` (versão da revisão carregada no cliente). O servidor rejeita com **409 `STALE_DRAFT`** quando a revisão já tem versão mais nova, devolvendo `{ currentVersion, lastEditedBy, lastEditedAt }` (dados já existentes). O cliente oferece "recarregar e republicar".
2. **b — Single-flight lock por revisão.** Um mutex in-process (mapa `revisionId → Promise`) envolve o trecho crítico do publish (leitura de status → push → PR → transação), de modo que um double-click/multi-aba execute **uma** publicação; a segunda recebe **409 `PUBLISH_IN_PROGRESS`**. **Não** introduzir tabela `publish_locks` nesta fase (deploy é single-instance; tabela só se/quando houver multi-réplica).
3. **c — Política de branch.** Manter o **lease explícito** via `ls-remote` (card `t_dce9f58e`) e adicionar a regra: **branch existente com conteúdo diferente do que se vai empurrar → 409 `PUBLISH_BRANCH_CONFLICT`** com opção "republicar do zero". O erro de push hoje vira 500 genérico.
4. **d — UX do conflito.** Banner acionável para cada `409`, com "quem alterou / quando" e ação própria: **`STALE_DRAFT`** → "Recarregar rascunho" (refetch + re-monta o editor com a versão atual, sem publicar o corpo velho); **`PUBLISH_IN_PROGRESS`** → "Atualizar status" (refetch); **`PUBLISH_BRANCH_CONFLICT`** → "Republicar do zero" (CTA desabilitado com tooltip "em breve" enquanto (c) não expuser o parâmetro de reset no contrato). Implementado em `PublishConflictBanner` (`apps/web/src/components/SiteCatalogFeedback.tsx`) + `describePublishConflict` (`apps/web/src/lib/api.ts`) + `onReloadDraft` no editor (`TextAnalysisEditor`/`App.tsx`); coberto por `apps/web/tests/publish-conflict-banner.test.tsx`; sem animação nova (reduced-motion não se aplica).

### Custo estimado

| Item | Tamanho | Observação |
| :--- | :--- | :--- |
| a | **S** (~0,5–1 dia) | Reutiliza `version`/`expectedVersion`; schema compartilhado + 1 check + UI passar o campo |
| b | **S** (~0,5 dia) | Mutex in-process; sem tabela |
| c | **S** (~0,5 dia) | Lease já em `t_dce9f58e`; falta a regra de conteúdo divergente |
| d | **M** (~1 dia) | Frontend (banner + ações + a11y) |

## Alternativas consideradas

- **Só lock (b), sem CAS (a):** não detecta a edição concorrente que tornou a aba obsoleta — o lock evita duas gravações *simultâneas*, não publicar conteúdo *velho*. **Rejeitada como único mecanismo.**
- **Só CAS (a):** não evita o double-click do **mesmo** estado (duas requisições com a mesma `expectedVersion` passam ambas) nem a corrida de status lida fora do lock. **Insuficiente sozinho** → por isso (a)+(b).
- **Lock em tabela (`publish_locks`) com TTL/heartbeat desde já:** robusto para multi-instância, mas hoje é over-engineering (deploy single-instance) e adiciona ops de locks órfãos. **Adiada** até haver escala horizontal; registrada como evolução.
- **Lock global de "área" (nav/categorias):** acopla rascunhos independentes; o conflito real dessas áreas é resolvido no merge do PR do GitHub. **Não adotada** nesta fase.
- **Deixar só o lease explícito (c):** resolve o `stale info` de ref, mas **não** o staleness de negócio (exatamente o que motivou a demanda). **Não adotada sozinha.**

## Consequências

- **Positivas:** detecta o conflito que originou o incidente com um primitivo já existente e barato; erros `409` acionáveis em vez de 500; publicação idempotente e auditável; base pronta para multi-réplica (só trocar o mutex in-process por lock em banco/advisory lock).
- **Negativas / custos:** exige o cliente enviar `expectedVersion` (**obrigatório** — ver Errata abaixo); mais códigos `409` a documentar; o lock in-process não protege contra múltiplas réplicas (aceitável no deploy atual).
- **Follow-ups:** testes de corrida (2 publishers concorrentes com mutex artificial; edição durante publish), UX do `409`, atualização de `docs/arquitetura-cms.md` (§ motor de publicação) e do runbook de incidentes.

> **Errata (17/12/2026, ratificada pelo dono):** `expectedVersion` é **obrigatório** no publish — não há clientes legados (CMS é o único consumidor); publish sem versão → 400 VALIDATION_ERROR.

> **Errata 2 (17/12/2026) — janela residual do CAS: revalidação dentro da transação (ratificação do dono pendente).**
> O ADR-0010a especificou o CAS por revisão avaliado **uma vez**, no carregamento (`publish.ts:393` → guard em `:425`). Provou-se (card `t_090393d7`, execução real) que esta avaliação única **não cobre** a edição que comita **durante** o publish: entre o guard e a transação de bookkeeping (`:621`) corre o `commitAndPushBranch` (`:562`, segundos) — um `PATCH` concorrente (CAS ok, ainda permitido em `in_review`) comita v2 e o publish publica o **corpo velho (v1)**. Contraria a garantia `arquitetura-cms.md` item 7 ("save-durante-publish → 409"). Decisão (Opção 1): **(i)** o publish passa a reavaliar a versão — via SELECT fresco — como **1ª instrução** da `withTransaction` de `:621`; `BEGIN IMMEDIATE` serializa com o save, então qualquer save já comitado é visto → **409 `STALE_DRAFT`** com `{ currentVersion, lastEditedBy, lastEditedAt }` frescos; **(ii)** simetria no save: `PATCH /api/drafts/:id` passa a revalidar **versão** (`expectedVersion`) **e status** (`canEditRevision`) **dentro** da sua transação (`drafts.ts:775`) → **409 `VERSION_CONFLICT`** / **409 `REVISION_LOCKED`**; **(iii)** política de compensação no abort do publish: não gravar bookkeeping, fechar o PR (`closePullRequest`, novo em `GitHubPublisherClient`) e apagar a branch (`siteRepo.deleteRemoteBranch`), best-effort e não-fatal, **nunca** deixando `pr_open` com corpo velho — **exceto** quando o PR já foi **mesclado**: aí a compensação **não** fecha nem apaga (a branch é a evidência do conteúdo velho que pode ter entrado) e emite o alerta `publish.stale_after_merge` para revisão **manual**. Com (i)+(ii), a garantia "save-durante-publish → 409" passa a ser **literalmente verdadeira** em ambas as ordens de serialização (S→P e P→S). Cobertura em `apps/api/tests/publish-race-integration.test.ts` (casos 1, 2 e 3).
