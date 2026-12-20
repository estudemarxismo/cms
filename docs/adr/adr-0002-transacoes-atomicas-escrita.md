# ADR-0002 — Transações atômicas (`withTransaction`) nos fluxos multi-escrita da API

- **Status:** Aceito (20/12/2026)
- **Data:** 16/12/2026
- **Aprovação:** PO (Pedro) — ratificação em bloco do plano v2 (decisões D2–D11, 20/12/2026); card Kanban `t_81230f51`.
- **Evidência (implementado):** `apps/api/src/db/client.ts:180` (helper `withTransaction`), consumido por `apps/api/src/routes/drafts.ts:344`.
- **Card Kanban:** `t_da6325df` (tenant `estudemarxismo`)
- **Issues relacionadas:** CMS `#38` (Etapa 0.3 — este ADR), CMS `#40` (Etapa 0.5 — transação puntual de `revision_number`, generalizada aqui), CMS `#39` (Etapa 0.4 — máquina de estados)
- **Autores:** `@be` (Backend) — a partir da Auditoria Squad Tech (15/12/2026)

---

## 1. Contexto

A auditoria de backend do CMS (relatório `@be`, 15/12/2026) registrou um achado **P0**: **nenhuma operação de escrita era transacional** — fora do *migration runner* (`apps/api/src/db/migrations/runner.ts:70`), não existia um único `BEGIN/COMMIT` no código da aplicação.

Fatos verificados:

| Fato | Evidência |
| :--- | :--- |
| O drizzle é instanciado sobre `drizzle-orm/sqlite-proxy` sobre uma **única** conexão `node:sqlite` (`DatabaseSync`, síncrona) | `apps/api/src/db/client.ts:36-56` |
| O `sqlite-proxy` **não expõe** `db.transaction()` nativo (diferente do driver `better-sqlite3`) | API do `drizzle-orm/sqlite-proxy` |
| `PRAGMA busy_timeout = 5000` e `PRAGMA foreign_keys = ON` já estavam ativos | `apps/api/src/db/client.ts:31-32` |
| Dois `BEGIN IMMEDIATE` simultâneos na mesma conexão disparam `cannot start a transaction within a transaction` | verificado empiricamente na Etapa 0.5 (`#40`) |
| Fluxos escrevem em 4–12 tabelas sequencialmente, sem fronteira transacional | `routes/drafts.ts`, `routes/pages.ts`, `routes/publish.ts`, `services/content-repository.ts`, `services/catalog-sync.ts` |

Consequência: uma falha no meio de um fluxo (constraint, exceção de validação, queda de processo) deixava **estado parcial** — p.ex. `content_revisions` criada sem os filhos 4FN, `editorial_reviews` aprovada sem o `publish_requests` correspondente, `revision_events` sem o `audit_logs`.

A Etapa 0.5 (`#40`) já havia introduzido uma transação **puntual** (`withImmediateTransaction`, local a `routes/drafts.ts`) apenas para serializar `MAX(revision_number)` + `INSERT` e eliminar a race de `UNIQUE constraint failed`. Este ADR **generaliza o padrão** para todos os fluxos multi-escrita.

Restrições que condicionam a decisão:

1. **Uma única conexão compartilhada** por processo (o pool do SQLite é o próprio arquivo; `node:sqlite` é síncrono). Não há como abrir uma transação por request em conexões distintas sem um refactor maior de infraestrutura.
2. **Nunca segurar `BEGIN` durante I/O de rede** (Git/GitHub): o `publish` faz `commitAndPushBranch` + `createPullRequest`; travar o banco durante essas chamadas serializaria toda a API atrás de uma rede lenta.
3. O `site` é a **fonte da verdade** do conteúdo publicado; o SQLite guarda rascunhos/fila/auditoria. O estado parcial corrompia justamente a rastreabilidade editorial.

---

## 2. Decisão

**Adotar um helper único e obrigatório — `withTransaction(db, task)` em `apps/api/src/db/client.ts` — aplicado no limite mais externo de cada fluxo multi-escrita, com exatamente um `BEGIN IMMEDIATE … COMMIT` por request.**

1. **Helper** (`apps/api/src/db/client.ts:162`): `BEGIN IMMEDIATE` → executa `task` → `COMMIT`; em erro → `ROLLBACK` + *rethrow*. Usa `db.run(sql\`…\`)`, equivalente pelo proxy do drizzle a `sqlite.exec('BEGIN IMMEDIATE')` na conexão compartilhada. `isTransactionActive()` é exportado para consultas de contexto.

2. **Aninhamento — `AsyncLocalStorage` + fila in-process (mutex)**:
   - A **fila** serializa apenas as transações de *limite mais externo* (evita o `cannot start a transaction within a transaction`).
   - O **`AsyncLocalStorage`** carrega o contexto transacional ao longo da cadeia assíncrona do request. Uma chamada **aninhada** (mesmo request) detecta a transação ambiente e **participa dela** — não abre novo `BEGIN` nem `SAVEPOINT`.
   - Isso é o que permite `syncContentRevisionChildren` (`services/content-repository.ts:371`) e `persistPageBlocks` (`routes/pages.ts:70`) serem transacionais **por conta própria** quando chamados isoladamente e, ao mesmo tempo, **não aninharem** quando já existe transação do request.

3. **Semântica de erro: tudo-ou-nada.** Um erro em qualquer ponto (inclusive em chamada aninhada) propaga até o limite mais externo, que faz `ROLLBACK` de tudo. Não há rollback parcial; callers aninhados **não devem engolir o erro**.

4. **Rede fora do `BEGIN`.** Em `routes/publish.ts` a transação cobre **apenas** a gravação no banco; `commitAndPushBranch`/`createPullRequest`/`getPullRequest` rodam antes, fora da transação.

5. **Granularidade em `catalog-sync`:** **por lote** (uma transação para toda a sincronização), porque o Passo 2 depende de todos os `content_items` do Passo 1 existirem; a operação é idempotente e re-executável. Toda a leitura do repositório (`listContent`/`getContent`, disco) acontece **antes** do `BEGIN`.

6. **Validações que retornam 4xx ficam fora do `BEGIN`** (somente-leitura), para que uma resposta de erro não abra/feche transação. Em `PATCH /api/drafts/:id` isso exigiu **hoistar** a validação de template para antes do `UPDATE` de slug (antes, um template inválido deixava o slug já alterado — escrita parcial).

### Fronteiras transacionais por fluxo (um único `BEGIN` por request)

| Fluxo | Local |
| :--- | :--- |
| `POST /api/drafts` (conteúdo) | `routes/drafts.ts:238` |
| `POST /api/drafts` (alvo webmaster) | `routes/drafts.ts:407` |
| `PATCH /api/drafts/:id` (conteúdo) | `routes/drafts.ts:692` |
| `PATCH /api/drafts/:id` (página webmaster) | `routes/drafts.ts:800` |
| `POST /api/drafts/:id/status` | `routes/drafts.ts:924` |
| `DELETE /api/drafts/:id` (soft delete) | `routes/drafts.ts:1109` |
| `POST /api/drafts/:id/restore` | `routes/drafts.ts:1181` |
| `POST /api/drafts/:id/comments` | `routes/drafts.ts:1251` |
| `POST /api/drafts/:id/publish` (só o bloco de BD) | `routes/publish.ts:125` |
| `POST /api/drafts/:id/sync-pr` (só o bloco de BD) | `routes/publish.ts:244` |
| `syncContentRevisionChildren` | `services/content-repository.ts:371` |
| `persistPageBlocks` | `routes/pages.ts:70` |
| `POST /api/pages` | `routes/pages.ts:289` |
| `PATCH /api/pages/:id` | `routes/pages.ts:443` |
| `POST /api/pages/:id/status` | `routes/pages.ts:565` |
| `DELETE /api/pages/:id` | `routes/pages.ts:696` |
| `POST /api/pages/:id/restore` | `routes/pages.ts:736` |
| `syncSiteCatalogToDatabase` (por lote) | `services/catalog-sync.ts:77` |

---

## 3. Alternativas consideradas

| Alternativa | Por que foi descartada |
| :--- | :--- |
| **Contador de profundidade global** (sem `AsyncLocalStorage`) para detectar aninhamento | Um contador global **não distingue** aninhamento (mesma cadeia assíncrona) de concorrência (requests distintos): um request concorrente veria "profundidade ≥ 1" e **entraria** na transação do outro, sofrendo o `ROLLBACK` alheio. Bug silencioso e grave. |
| **`SAVEPOINT` para rollback parcial** por chamada aninhada | Nenhum fluxo atual precisa de rollback parcial — todos exigem tudo-ou-nada. Adicionaria complexidade (nomes únicos de savepoint, semântica de erro em dois níveis) sem ganho. |
| **`db.transaction()` nativo do drizzle** | Não existe no driver `sqlite-proxy` usado pelo projeto. |
| **Uma conexão `node:sqlite` por request** (pool) | Resolveria o isolamento na raiz, mas é um refactor amplo de infraestrutura (gestão de pool, WAL/locks, ciclo de vida) desproporcional ao escopo da Etapa 0.3. Fica como possível evolução se o CMS ganhar concorrência real. |
| **Transação por item em `catalog-sync`** | Deixaria stubs/estado intermediário visível entre itens e quebraria a resolução de arestas do Grafo do Passo 2. |
| **Deixar as validações 4xx dentro da transação** | Um `return c.json(…, 4xx)` dentro do `BEGIN` faria `COMMIT` de escritas já realizadas (estado parcial) ou exigiria rollback explícito em cada caminho de erro. Hoistar as leituras é mais simples e correto. |

---

## 4. Consequências

- **Positivas:**
  - Elimina o achado P0: nenhum fluxo multi-escrita pode mais deixar estado parcial.
  - Padrão único, tipado e reutilizável — a transação puntual da `#40` foi migrada para o helper sem mudança de comportamento.
  - `syncContentRevisionChildren`/`persistPageBlocks` ficam atômicos isoladamente **e** não aninham dentro de um fluxo já transacional.
  - Rede/Git permanece fora do `BEGIN`: nenhuma chamada externa lenta trava o banco.
- **Negativas / custos:**
  - Os `BEGIN IMMEDIATE` de limites distintos são **serializados** pela fila in-process. Com uma única conexão isso já era o comportamento de fato; a mudança apenas o torna explícito e correto. Ainda assim, um request com transação longa atrasa os demais.
  - `PATCH /api/drafts/:id` mudou a **ordem** das validações (template antes do slug) — correção necessária para evitar escrita parcial; um template inválido **não** altera mais o slug.
  - `catalog-sync` foi reestruturado (leitura do repositório pré-carregada antes do `BEGIN`).
  - A indentação dos blocos de escrita mudou (envolver em callback) → o diff bruto é ruidoso; revisar com `git diff -w`.
- **Neutras / a observar:**
  - `routes/media.ts`, `routes/users.ts` e `routes/catalog.ts` têm escritas mas **ficaram fora do escopo** declarado da `#38`; não foram avaliados quanto a multi-escrita atômica.
  - `busy_timeout = 5000` continua valendo e não foi alterado; status legado segue tolerado (nenhuma validação de status foi adicionada ou removida aqui).

---

## 5. Riscos e mitigações

| # | Risco | Prob. | Impacto | Mitigação |
| :--- | :--- | :--- | :--- | :--- |
| R1 | Request concorrente "entrar" na transação de outro e sofrer `ROLLBACK` alheio | baixa | alto | `AsyncLocalStorage` isola contextos; teste `(b)` em `apps/api/tests/transactions.test.ts` falha se o isolamento regredir |
| R2 | Deadlock/`cannot start a transaction within a transaction` por aninhamento | baixa | alto | Fila in-process + detecção de contexto ambiente; teste `(a)` cobre o uso aninhado |
| R3 | Transação longa segurando o banco durante I/O de rede | baixa | médio | Regra explícita: rede fora do `BEGIN` (`routes/publish.ts`); `catalog-sync` pré-carrega as leituras |
| R4 | Regressão silenciosa de atomicidade num fluxo novo | média | alto | Testes de rollback com falha injetada (`transactions.test.ts` (c) e (d)) — comprovadamente falham sem o helper |
| R5 | `ROLLBACK` falhar e deixar transação aberta | baixa | médio | `ROLLBACK` é best-effort; a fila garante que o próximo `BEGIN` parte de estado limpo |
| R6 | ADR numerado colidir com outro ADR criado em paralelo pela Etapa 0 | média | baixo | Renumerar/consolidar no PR do `@pm` se houver colisão |

---

## 6. Plano de execução

1. Helper `withTransaction` + `isTransactionActive` em `apps/api/src/db/client.ts`.
2. Aplicação no limite mais externo dos fluxos (tabela da §2) + migração da transação puntual da `#40`.
3. Testes de rollback/aninhamento/isolamento em `apps/api/tests/transactions.test.ts` (4 casos).
4. Gate na raiz: `npm run lint && npm run typecheck && npm test && npm run build` → lint 0, typecheck 0, **60/60 testes** (15 arquivos), build OK.
5. Commit/push e fechamento da Issue pelo card do `@pm` (guardrail: nada é commitado sem aval do dono).

---

## 7. Decisões do dono

- Aprovar (ou rejeitar) a estratégia de aninhamento **`AsyncLocalStorage` + fila in-process** em vez de `SAVEPOINT`.
- Confirmar a granularidade **por lote** em `catalog-sync`.
- Confirmar que `media.ts` / `users.ts` / `catalog.ts` podem ficar fora desta etapa (follow-up).
- Ajustar o `Status` deste ADR para `Aprovado (DD/MM/AAAA)` após o aval.
