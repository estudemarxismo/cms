---
feature: revisao-editorial-e-diff
status: implementado
area: backend
risco_provisorio: alto
risco_efetivo: alto
triagem:
  auth: true
  pii_menor: true
  contrato_cross_repo: true
  dinheiro: false
  migracao_destrutiva: false
contrato: 1.3.0
adr: [adr-0017, adr-0014, adr-0010]
issue: "#15"
branch: docs/retro-specs-alto-lote2-t_f751524f
data: 20/12/2026
---

# Spec — revisao-editorial-e-diff (Thread de revisão, diff rascunho × publicado e status de PR/CI)

> **Retro-spec.** Documenta o **backend da issue `#15` / Fase 3.4**, em produção desde `ae06b16` (`estudemarxismo/cms@f930896`): comentários internos com thread e resolução, diff determinístico rascunho × versão publicada e `prStatus`/`ciStatus` no rascunho. A **tela (FE)** da `#15` ainda está na fila. Decisão registrada em `adr-0017` (Proposto).

## 1. Objetivo e escopo

- **Problema / motivação:** a revisão editorial acontecia fora do CMS — o revisor comparava o rascunho "de memória" com o publicado, as observações viviam em canais externos (sem dono nem estado) e o editor não sabia se o PR estava aberto, se o CI passou ou se foi mesclado. A issue `#15` resolve os três: thread, diff e "PR intel" (`apps/api/src/services/draft-diff.ts:11-51`, `apps/api/src/routes/drafts.ts:1469`, `apps/api/src/services/content-repository.ts:1159`).
- **Objetivo:** (a) comentários são threads **por revisão** com estado de resolução preservado; (b) o diff rascunho × publicado é **calculado no servidor**, determinístico e somente leitura; (c) `prStatus`/`ciStatus` do último PR vêm persistidos no `Draft` hidratado; (d) o contrato vive no `@estudemarxismo/shared` e o CMS só mantém mirrors temporários até o pin da release.
- **Dentro do escopo:**
  - Thread: `POST /api/drafts/:id/comments`, listagem em `GET /api/drafts/:id` e `POST /api/drafts/:id/comments/:commentId/resolve` (`apps/api/src/routes/drafts.ts:1469`, `:1588`, `:621`).
  - Modelo `review_comments` com `parent_comment_id`, `field_path`, `resolved_at/by` e soft delete (`apps/api/src/db/schema.ts:666-683`).
  - Diff `GET /api/drafts/:id/diff` — campo-a-campo + linha-a-linha (LCS sobre o corpo MDX) (`apps/api/src/routes/drafts.ts:1663`; `apps/api/src/services/draft-diff.ts:138`, `:312`).
  - Base do diff = revisão **publicada** do mesmo item/página (`published_revision_id` ou a última `published` ≠ rascunho) (`apps/api/src/services/draft-diff.ts:232-284`).
  - `prStatus`/`ciStatus`/`prNumber`/`prUrl` no `Draft` hidratado, derivados da última `publish_requests` (`apps/api/src/services/content-repository.ts:1671-1710`, `:1834-1870`).
  - Contrato compartilhado: `ReviewCommentSchema`, `CreateReviewCommentInputSchema`, `DraftDiffSchema` (`estudemarxismo/schemas` `src/api-contracts.ts:91-115`, `:255-265`, `:271-332`).
  - Auditoria `review_comment.created` / `review_comment.resolved` e evento `commented` no histórico (`apps/api/src/routes/drafts.ts:1552`, `:1643`).
- **Fora de escopo:**
  - A **tela** de revisão (FE da `#15`): layout, "Comparação", "1 clique" — `docs/ux/` quando entrar.
  - Revisão no PR do GitHub (o PR é o gate de publicação, ADR-0014; a revisão de conteúdo é no CMS).
  - Ingestão **ao vivo** de check-runs do GitHub (webhooks de `check_run`): hoje `ciStatus` só reflete o que o CMS sabe (ADR-0017 §4).
  - Exclusão/expurgo de comentário pela API (as colunas `deleted_at/by` existem, mas não há rota).
  - Notificações (e-mail/push) de comentário ou resolução.
  - Diff entre **duas revisões de trabalho** (só rascunho × publicado).
- **Usuários / papéis afetados:** `escritor` (comenta no próprio rascunho, resolve os próprios), `revisor` e `webmaster` (comentam/resolvem qualquer rascunho), público do site (nunca vê a thread).

## 2. Contratos (entrada, saída, erros)

### 2.1 Entrada

| Origem | Contrato (tipo/schema) | Validação na fronteira | Autorização |
| :--- | :--- | :--- | :--- |
| `POST /api/drafts/:id/comments` | `CreateReviewCommentInputSchema` = `{ body ≤ 4000, parentCommentId?, fieldPath? }` (`estudemarxismo/schemas` `src/api-contracts.ts:255-265`) | `body` válido pelo schema; `parentCommentId`/`fieldPath` validados **inline** enquanto o pin `1.3.0` não traz os campos (`apps/api/src/routes/drafts.ts:1491-1503`); `fieldPath` truncado em 200 | qualquer papel autenticado; `escritor` só no rascunho de que é autor (`:1478-1480`) |
| `POST /api/drafts/:id/comments/:commentId/resolve` | sem corpo | comentário deve existir **naquele** rascunho (`:1610-1628`) | `revisor`/`webmaster` (qualquer) ou **autor do rascunho** (`:1598-1608`) |
| `GET /api/drafts/:id/diff` | sem corpo/query | rascunho existente e não deletado (`:1666-1674`); `escritor` só no próprio (`:1672-1674`) | idem leitura de rascunho |
| `GET /api/drafts/:id` (thread + PR intel) | sem corpo | `includeDeleted` só para histórico; escopo de autor (`:621-642`) | leitura autenticada |

### 2.2 Saída

| Saída | Contrato | Campos-chave | Observações |
| :--- | :--- | :--- | :--- |
| `GET /api/drafts/:id` | `{ draft, comments[] }` | `draft.latestReviewComment`; comentários com `authorName`, `parentCommentId`, `fieldPath`, `resolvedAt/by/ByName` (`apps/api/src/routes/drafts.ts:635-641`) | thread ordenada por `createdAt` (`:126-142`) |
| `POST …/comments` | `201 { comment }` | id UUIDv7, `draftId`, autor, corpo, thread/anchor, resolução (nula) | evento `commented` + auditoria na mesma transação (`:1536-1575`) |
| `POST …/resolve` | `200 { comment }` | `resolvedAt`, `resolvedBy`, `resolvedByName` | idempotente: já resolvido devolve o estado atual sem nova auditoria (`:1630-1633`) |
| `GET /api/drafts/:id/diff` | `DraftDiffSchema` (`estudemarxismo/schemas` `src/api-contracts.ts:312-332`) | `draftId`, `baseRevisionId`, `hasBase`, `fields[]`, `lines[]`, `summary{fieldsChanged,linesAdded,linesRemoved}` | diff só de adições quando `hasBase=false` |
| `Draft.prStatus`/`ciStatus` | campos opcionais do `DraftSchema` (`src/api-contracts.ts:154-163`) | `prStatus ∈ {open,merged,closed}`; `ciStatus ∈ {unknown,queued,in_progress,success,failure}` | derivados da **última** `publish_requests` do rascunho (`apps/api/src/services/content-repository.ts:1708-1709`) |
| Auditoria | `audit_logs` append-only | `review_comment.created`, `review_comment.resolved` | `entityType: 'draft'`, `metadata.commentId` |

### 2.3 Erros padronizados

Formato do corpo: `{ "error": "<CODE>", "message": "<pt-BR amigável>", "details"?: {...} }`.

| HTTP | `error` | Quando ocorre | Mensagem (pt-BR) |
| :--- | :--- | :--- | :--- |
| 400 | `VALIDATION_ERROR` | corpo fora de `CreateReviewCommentInputSchema` (`apps/api/src/routes/drafts.ts:1482-1489`) | issues por campo |
| 400 | `INVALID_PARENT_COMMENT` | `parentCommentId` inexistente ou de outro rascunho (`:1524-1532`) | `O comentário-pai não existe neste rascunho.` |
| 403 | `FORBIDDEN_DRAFT` | `escritor` em rascunho de outro autor (`:1478-1480`, `:1672-1674`) | `Acesso negado a este rascunho.` |
| 403 | `FORBIDDEN_COMMENT_RESOLVE` | sem permissão de resolver (não é revisor/webmaster nem autor) (`:1598-1607`) | `Sem permissão para resolver comentários deste rascunho.` |
| 404 | `DRAFT_NOT_FOUND` | rascunho inexistente/deletado (`:1474-1476`) | `Rascunho não encontrado.` |
| 404 | `COMMENT_NOT_FOUND` | comentário inexistente ou de outro rascunho (`:1623-1628`) | `Comentário não encontrado neste rascunho.` |

## 3. Regras de negócio e requisitos de performance

### 3.1 Regras de negócio

| # | Regra (testável) | Justificativa | Evidência / teste |
| :--- | :--- | :--- | :--- |
| R1 | Todo comentário pertence a **uma revisão** (`content_revision_id` XOR `page_revision_id`), nunca ao conteúdo "genérico". | o histórico é por versão; a discussão não vaza entre revisões (ADR-0017 §2.2). | `apps/api/src/db/schema.ts:666-683`; teste `apps/api/tests/editorial-review.test.ts:80` |
| R2 | Resposta só é aceita se o pai existe **no mesmo rascunho**. | thread intra-rascunho; impede referência cruzada/IDOR de comentário. | `apps/api/src/routes/drafts.ts:1508-1533` |
| R3 | `fieldPath` é limitado a 200 caracteres e serve de âncora de campo. | evita payload livre e mantém o "por campo". | `apps/api/src/routes/drafts.ts:1500-1503` |
| R4 | Resolver não apaga: grava `resolvedAt`/`resolvedBy` e preserva o comentário. | trilha de revisão preservada. | `apps/api/src/routes/drafts.ts:1635-1651` |
| R5 | Resolver é **idempotente**: já resolvido ⇒ devolve o estado atual e não audita de novo. | reenvio/duplo clique não infla a trilha. | `apps/api/src/routes/drafts.ts:1630-1633` |
| R6 | Quem resolve: `revisor`/`webmaster` qualquer comentário; autor apenas os do próprio rascunho. | menor privilégio, autonomia do autor. | `apps/api/src/routes/drafts.ts:1598-1608`; teste `apps/api/tests/editorial-review.test.ts:80` |
| R7 | Criar comentário grava `revision_events` (`commented`) e `audit_logs` na mesma transação; resolver grava auditoria. | responsabilização e histórico editorial. | `apps/api/src/routes/drafts.ts:1536-1575`, `:1636-1651` |
| R8 | O diff é **server-side e determinístico**: o cliente não recalcula. | dois revisores não podem ver coisas diferentes (ADR-0017 §2.3). | `apps/api/src/services/draft-diff.ts:312-348` |
| R9 | A base do diff é a revisão publicada do mesmo alvo (`published_revision_id`, ou a última `published` ≠ rascunho); **não** se lê o clone do site. | determinismo e independência de rede. | `apps/api/src/services/draft-diff.ts:232-284` |
| R10 | Com base, `fields` mostra os campos alterados + `title`/`summary` + `bodyMdx`; sem base, `hasBase=false` e tudo é adição. | diff útil e previsível mesmo em obra nova. | `apps/api/src/services/draft-diff.ts:179-230`, `:337-348` |
| R11 | O diff de texto é um LCS sobre linhas, com `added`/`removed`/`unchanged` e número de linha em cada lado. | mostrar exatamente onde a prosa mudou. | `apps/api/src/services/draft-diff.ts:138-177` |
| R12 | O diff é **somente leitura**: não altera rascunho, não faz merge, não decide concorrência. | concorrência é do publish (ADR-0010). | `apps/api/src/routes/drafts.ts:1661-1682` |
| R13 | `prStatus`/`ciStatus` vêm da última `publish_requests` do rascunho; abertura grava `open`/`queued`, merge grava `merged`/`success`, fechamento sem merge grava `closed`. | o editor vê a esteira sem sair do CMS. | `apps/api/src/routes/publish.ts:731-732`; `apps/api/src/routes/webhooks.ts:174`, `:355` |
| R14 | `ciStatus` reflete apenas o que o CMS sabe; não há leitura de check-runs ao vivo. | evita rate limit/latência; dívida explícita. | `apps/api/src/db/schema.ts:717-718`; ADR-0017 §4 |
| R15 | A thread nunca é serializada para o site. | comentário interno é dado pessoal/editorial. | `apps/api/src/services/draft-diff.ts:299-307`; ADR-0017 §5 R3 |

### 3.2 Performance

| Métrica | Alvo | Como medir |
| :--- | :--- | :--- |
| `GET /:id/diff` | N/A — sem SLO; LCS é `O(n·m)` sobre linhas do corpo, executado na request | `apps/api/src/services/draft-diff.ts:138-177` |
| Thread | N/A — 1 query de comentários + 1 query em lote para nomes de resolvedores (sem N+1) | `apps/api/src/routes/drafts.ts:121-164` |
| PR intel | N/A — hidratação em lote; `latestPrByRev` monta o mapa numa passada | `apps/api/src/services/content-repository.ts:1501-1518` |
| Custo de payload | comentário ≤ 4 000 chars; `fieldPath` ≤ 200 | `estudemarxismo/schemas` `src/api-contracts.ts:255-265`, `:263` |
| Corpo do rascunho | N/A — `bodyMdx` **não tem limite** no schema; é o principal vetor de custo do LCS (decisão D2) | `estudemarxismo/schemas` `src/api-contracts.ts:209` |

## 4. Casos de borda

| # | Cenário | Comportamento esperado | Coberto por |
| :--- | :--- | :--- | :--- |
| B1 | Comentário vazio ou > 4 000 chars | `400 VALIDATION_ERROR`, sem escrita | `apps/api/src/routes/drafts.ts:1482-1489` |
| B2 | `parentCommentId` de outro rascunho | `400 INVALID_PARENT_COMMENT` | `apps/api/src/routes/drafts.ts:1524-1532` |
| B3 | Escritor resolve comentário de rascunho alheio | `403 FORBIDDEN_COMMENT_RESOLVE` | `apps/api/src/routes/drafts.ts:1598-1607` |
| B4 | Resolver duas vezes | 200 idempotente, sem auditoria duplicada | `apps/api/src/routes/drafts.ts:1630-1633` |
| B5 | Resolver comentário que não existe no rascunho | `404 COMMENT_NOT_FOUND` | `apps/api/src/routes/drafts.ts:1623-1628` |
| B6 | Diff de obra nunca publicada | `hasBase=false`, `baseRevisionId=null`, todas as linhas `added` | teste `apps/api/tests/editorial-review.test.ts:186` |
| B7 | `published_revision_id` aponta para o próprio rascunho | base cai na última revisão `published` diferente do rascunho | `apps/api/src/services/draft-diff.ts:252-283` |
| B8 | Diff de rascunho de **página** (Webmaster) | mesma implementação via `pageRevisions` | `apps/api/src/services/draft-diff.ts:255-283` |
| B9 | Rascunho excluído | `404 DRAFT_NOT_FOUND` no diff e nas rotas de comentário | `apps/api/src/routes/drafts.ts:1668-1670` |
| B10 | Reenvio do webhook de merge | idempotente; `prStatus` já `merged` não duplica eventos | `apps/api/src/routes/webhooks.ts:310-320` |
| B11 | Webhook perdido | `prStatus` fica no último estado conhecido (`open`); não há reconciliação automática | decisão D3 |
| B12 | Corpo MDX muito grande | diff continua correto, mas custa CPU/memória `O(n·m)`; sem cache/limite | decisão D2 |
| B13 | Comentário com Markdown/HTML | corpo é texto; renderização deve escapar (ADR-0017 R2) | `apps/api/src/routes/drafts.ts:1582` |

## 5. Modelagem de ameaças (STRIDE)

`risco_provisorio: alto` (triagem `auth`, `pii_menor` e `contrato_cross_repo` = true).

| Categoria | Ameaça (como o ataque ou erro explora) | Mitigação obrigatória | Evidência (`path:line`) ou teste |
| :--- | :--- | :--- | :--- |
| **S** — Falsificação (Spoofing) | Comentar/resolver sem sessão válida, ou se passar por outro autor na thread. | `/api/drafts` e `/api/drafts/*` exigem o middleware de auth; o autor do comentário é a identidade autenticada, nunca um campo do body. | `apps/api/src/app.ts:275-276`; `apps/api/src/routes/drafts.ts:1545-1546` |
| **T** — Adulteração (Tampering) | Editar comentário alheio/resolvido, forjar `parentCommentId` ou injetar corpo fora do contrato; falsificar o diff no cliente. | Zod no corpo; pai validado no mesmo rascunho; resolução é transição no servidor (não há campo `resolved` no input); diff é recalculado do banco a cada request. | `apps/api/src/routes/drafts.ts:1482-1533`, `:1610-1641`; `apps/api/src/services/draft-diff.ts:312-348` |
| **R** — Repúdio (Repudiation) | Revisor nega que pediu ajuste ou que resolveu um comentário. | `revision_events` (`commented`) + `audit_logs` (`review_comment.created`/`resolved`) na mesma transação; `resolvedBy`/`resolvedAt` persistidos. | `apps/api/src/routes/drafts.ts:1536-1575`, `:1636-1651`; `apps/api/src/db/schema.ts:666-683` |
| **I** — Vazamento de dados (Information disclosure) | Thread interna (nomes, crítica editorial) vazar para o site público, ou log carregar corpo de comentário. | Comentários só existem em rotas autenticadas e **nunca** entram no serializer do site; `escritor` só vê o próprio rascunho; logger recebe ação/`reqId`, não o corpo. | `apps/api/src/routes/drafts.ts:1478-1480`; `apps/api/src/services/draft-diff.ts:299-307`; `apps/api/src/observability/logger.ts:15-20` |
| **D** — Negação de serviço (Denial of service) | Inflar comentários (thread gigante) ou corpo MDX enorme para custar LCS `O(n·m)` na rota de diff; abusar de `GET /api/drafts/:id` em laço. | `body` ≤ 4 000 e `fieldPath` ≤ 200; diff sem escrita e com algoritmo determinístico; auth obrigatória. **Residual:** `bodyMdx` não tem limite no schema e não há cache/limite de diff (D2). | `estudemarxismo/schemas` `src/api-contracts.ts:255-265`; `apps/api/src/services/draft-diff.ts:138-177`; decisão D2 |
| **E** — Elevação de privilégio (Elevation of privilege) | `escritor` resolver comentários de rascunho de outro autor, ou um papel sem acesso ao rascunho ler a thread. | `canResolve` no servidor = revisor/webmaster **ou** autor do rascunho; toda leitura/escrita de thread passa por `findDraftRecordById` + escopo do escritor. | `apps/api/src/routes/drafts.ts:1598-1608`, `:631-633`; teste `apps/api/tests/editorial-review.test.ts:80` |

## 6. Fluxos e máquina de estados

```mermaid
stateDiagram-v2
    [*] --> open: publish abre PR (prStatus=open, ciStatus=queued)
    open --> merged: webhook pull_request closed + merged (ciStatus=success)
    open --> closed: webhook closed SEM merge
    closed --> open: republicar (novo publish_requests)
    merged --> [*]
    note right of open
        Sem webhook, o CMS não atualiza:
        sync-pr/reconciliação é manual (D3).
        ciStatus não recebe check-runs ao vivo (D4).
    end note
```

```mermaid
sequenceDiagram
    autonumber
    actor E as Escritor
    actor R as Revisor
    participant API as /api/drafts
    participant DB as SQLite
    E->>API: POST /api/drafts/:id (rascunho salvo)
    R->>API: GET /api/drafts/:id/diff
    API->>DB: resolve base publicada + revisão
    API-->>R: DraftDiffSchema (fields + lines + summary)
    R->>API: POST /api/drafts/:id/comments { body, fieldPath }
    API->>DB: review_comments + revision_events + audit_logs
    API-->>R: 201 { comment }
    E->>API: POST /api/drafts/:id/comments/:commentId/resolve
    API->>DB: resolved_at/by + audit_logs (idempotente)
    API-->>E: 200 { comment }
```

## 7. Especificação de integração

| Integração | Direção | Contrato / protocolo | Versão / pin | Permissões / segredo | Tratamento de falha |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `@estudemarxismo/shared` | consumidor | `ReviewCommentSchema`, `CreateReviewCommentInputSchema`, `DraftDiffSchema`, `prStatus`/`ciStatus` no `Draft` | `1.3.0` pinado (`apps/api/package.json:12`); contrato publicado na tag **`v1.4.0`** (`c64872d`) | nenhum | guard de pin no CI; tipos locais até o bump (D1) |
| `estudemarxismo/site` | nenhum | thread/diff **não** atravessam o repo do site | `—` | `—` | — |
| GitHub (PR/CI) | consumidor | `publish_requests.pr_number/pr_url/pr_status/ci_status` + webhook `pull_request` | `—` | GitHub App (leitura do PR) + HMAC do webhook | estados só mudam por publish/webhook; reconciliação manual |
| `publish.ts` (mesmo repo) | produtor | grava `open`/`queued` ao abrir PR e `merged`/`success` no `sync-pr` | `—` | — | `sync-pr` é manual (`apps/api/src/routes/publish.ts:1157`) |

- **Envs novas:** nenhuma.
- **Migrações:** nenhuma nesta feature — `review_comments` já existia (`apps/api/src/db/schema.ts:666`) e `publish_requests.pr_status/ci_status` já tinham defaults (`:717-718`).
- **Contrato cross-repo:** `@estudemarxismo/shared` — os campos de thread/diff/PR entraram no repo `schemas` (commit `033bf8c`) e foram **publicados na tag `v1.4.0`**, mas o pin do CMS continua `1.3.0`; por isso o backend mantém `ReviewCommentWithThread`, `DraftWithPrIntel` e `DraftDiffResult` locais (`apps/api/src/services/content-repository.ts:1159`, `:1170`; `apps/api/src/services/draft-diff.ts:38`). O bump + remoção dos mirrors é decisão D1.

## 8. Critérios de aceite (testes obrigatórios)

- [ ] Criar comentário, listar thread (autor + timestamp + anchor) e resolver com auditoria (`apps/api/tests/editorial-review.test.ts:80`).
- [ ] Resposta com `parentCommentId` válido entra na thread; pai de outro rascunho ⇒ `400 INVALID_PARENT_COMMENT` (`apps/api/tests/editorial-review.test.ts:80`).
- [ ] Escritor resolve os próprios; revisor/webmaster resolvem qualquer um; escritor em rascunho alheio ⇒ `403` (`apps/api/tests/editorial-review.test.ts:80`).
- [ ] Resolver duas vezes é idempotente (sem auditoria duplicada).
- [ ] Diff campo-a-campo + linha contra a versão publicada, com base correta e `summary` (`apps/api/tests/editorial-review.test.ts:186`).
- [ ] Sem versão publicada ⇒ `hasBase=false` e todas as linhas `added` (`apps/api/tests/editorial-review.test.ts:186`).
- [ ] `prStatus`/`ciStatus` do último PR aparecem no `Draft` hidratado, inclusive `failure` (`apps/api/tests/editorial-review.test.ts:269`).
- [ ] Webhook de merge grava `merged`/`success`; fechamento sem merge grava `closed` e devolve `changes_requested` (`apps/api/tests/webhook-pr-merged.test.ts`).
- [ ] A thread não aparece em nenhum payload serializado para o site (regressão de exposição).
- [ ] Comentário com HTML/Markdown é renderizado escapado no FE (critério da UI da `#15`).

## 9. Premissas, ambiguidades e decisões abertas

| # | Tipo | Descrição | Decisão adotada / quem decide |
| :--- | :--- | :--- | :--- |
| P1 | Premissa | O rascunho é a unidade de revisão; comentários de versões antigas não são migrados. | ADR-0017 §2.2. |
| P2 | Premissa | O CMS não faz merge; o PR é o gate de publicação (ADR-0014) e a revisão de conteúdo é no CMS. | ADR-0017 §7 (decisão do dono pendente de ratificação). |
| P3 | Premissa | `ciStatus` reflete apenas publish/webhook — não há check-runs ao vivo. | ADR-0017 §4; decisão D4. |
| D1 | Aberta | **Bump do pin para `1.4.0`** e remoção dos tipos locais (`ReviewCommentWithThread`, `DraftWithPrIntel`, `DraftDiffResult`); a tag existe, o pin não foi bumpado. | PO/@dev — card de release (ADR-0018). |
| D2 | Aberta | **`bodyMdx` sem limite + diff LCS `O(n·m)`:** um corpo de centenas de milhares de linhas pode degradar a API. Definir limite de tamanho do corpo e/ou cache/limite de diff? | PO — GATE 1 da FE da `#15`. |
| D3 | Aberta | **Reconciliação de PR:** webhook perdido deixa `prStatus` desatualizado; `sync-pr` é manual. Job periódico de reconciliação? | PO — mesma decisão D3 de `publicacao-via-pr`. |
| D4 | Aberta | **Ingestão de check-runs:** exibir CI ao vivo exige evento/permissão `Checks` no GitHub App. Vale o custo? | @infra/@dev — follow-up de infra. |
| D5 | Aberta | **Expurgo de comentário:** sem rota de delete; `deleted_at/by` existem no schema. LGPD/política de retenção de comentário interno. | PO — spec de privacidade. |
| D6 | Aberta | **Notificações:** nenhuma notificação de comentário/resolução; a FE deve sinalizar pendências? | `@ui-ux` — decisão de UX da FE. |
| O1 | Observação | `latestReviewComment` é o último comentário (ordem de criação), não necessariamente pendente; a UI deve cruzar com `resolvedAt`. | `@arq` — documentado para a FE. |

## 10. Histórico

| Data | Status | Evento | Ref |
| :--- | :--- | :--- | :--- |
| 20/12/2026 | implementado | Retro-spec criada pelo `@arq` (Onda 2, lote 2) a partir do backend em produção (`ae06b16`); `risco_efetivo: alto` (auth + PII em thread + contrato cross-repo), ADR-0017 | `t_f751524f` |
