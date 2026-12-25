# Performance de Queries & Índices (`estudemarxismo/cms`)

**Issue #70 (Fase 6).** Este documento registra o **antes/depois** das consultas das
listas do CMS: o método de medição (`EXPLAIN QUERY PLAN` sobre dados ~realistas), os
índices adicionados pela migração **`0008_perf_indexes`**, o **payload enxuto** das
listagens e a **paginação `limit`/`offset`** padronizada.

> Reprodutibilidade: `npx tsx scripts/perf-profile-queries.ts` cria um SQLite
> temporário, aplica as migrações, semeia as fixtures e imprime o plano + tempo de
> cada consulta. `PERF_MODE=before` derruba os índices da 0008 para reproduzir o
> plano original. O script **nunca** toca o banco de dev/produção.

## 1. Método

- **Fixtures** (~realistas, descartáveis): **500** rascunhos de conteúdo
  (`content_revisions` com 4 tipos: `textos`/`analises`/`glossario`/`trilhas`),
  **2.000** `audit_logs`, **300** páginas do portal + **60** páginas estruturais do
  webmaster, catálogos semeados pela 0002 (6 categorias, 2 fontes, templates).
- **Medição**: `EXPLAIN QUERY PLAN <query>` para o plano; execução repetida (média)
  de `stmt.all()` para o tempo (ruído de wall-clock é alto em escala de μs — o plano
  é a métrica determinística relevante).
- **Alvo**: as quatro listas quentes — rascunhos (`GET /api/drafts`), auditoria
  (`GET /api/audit-logs`), páginas (`GET /api/pages`) e catálogos (`/api/catalog/*`).

## 2. Índices adicionados (migração `0008_perf_indexes`)

Aditivos, idempotentes (`IF NOT EXISTS`), nomes explícitos `idx_...`:

| Índice | Tabela(colunas) | Consulta que passou a usá-lo |
| :--- | :--- | :--- |
| `idx_content_revisions_updated_at` | `content_revisions(updated_at DESC)` | Lista de rascunhos (ordenação) |
| `idx_page_revisions_template_updated_at` | `page_revisions(page_template_id, updated_at DESC)` | Rascunhos estruturais do webmaster |
| `idx_pages_route_path` | `pages(route_path)` | Lista de páginas do portal |
| `idx_pages_updated_at` | `pages(updated_at DESC)` | Lista de páginas (lixeira) |
| `idx_categories_position` | `categories(position, code)` | Catálogo de categorias |
| `idx_authors_name` | `authors(name)` | Catálogo de autores |
| `idx_content_templates_type_name` | `content_templates(content_type, name)` | Catálogo de templates |

Os índices parciais da 0001 (`idx_content_revisions_workflow`,
`idx_content_items_type_status`, `idx_audit_logs_created`, `idx_audit_logs_entity`)
**permanecem** e já cobriam as consultas filtradas.

## 3. Antes × Depois (por consulta)

Legenda: **SCAN** = varredura completa sem índice (ruim); **SEARCH … USING INDEX** =
busca indexada (bom); **TEMP B-TREE** = ordenação em memória (aceitável em conjuntos
pequenos).

### 3.1 Lista de rascunhos — `GET /api/drafts` (`listDraftsFiltered`)

| Cenário | ANTES | DEPOIS |
| :--- | :--- | :--- |
| Sem filtros | `SCAN content_revisions` + `TEMP B-TREE` | `SCAN content_revisions USING INDEX idx_content_revisions_updated_at` |
| Filtrando por `content_type` | `SEARCH content_items USING INDEX idx_content_items_type_status` + `TEMP B-TREE` | idem (já indexado; `TEMP B-TREE` para `ORDER BY updated_at` persiste — conjunto por tipo é pequeno) |
| Autor + status | `SEARCH … USING INDEX idx_content_revisions_workflow` | idem (sem mudança) |
| Lixeira (`onlyDeleted`) | `SCAN content_revisions` + `TEMP B-TREE` | `SCAN content_revisions USING INDEX idx_content_revisions_updated_at` |

### 3.2 Rascunhos estruturais do webmaster (mesma rota, `page_revisions`)

| ANTES | DEPOIS |
| :--- | :--- |
| `SCAN page_revisions` + `TEMP B-TREE` | `SEARCH page_revisions USING INDEX idx_page_revisions_template_updated_at (page_template_id=?)` |

### 3.3 Auditoria — `GET /api/audit-logs`

| Cenário | ANTES | DEPOIS |
| :--- | :--- | :--- |
| Sem filtros | `SCAN audit_logs USING INDEX idx_audit_logs_created` | idem (já ótimo) |
| Por entidade | `SEARCH … USING INDEX idx_audit_logs_entity` + `TEMP B-TREE` | idem |

Nenhum índice novo foi necessário para auditoria — os da 0001 já cobriam. A novidade
aqui é a **paginação** (`limit`/`offset`, ver §5).

### 3.4 Lista de páginas — `GET /api/pages`

| Cenário | ANTES | DEPOIS |
| :--- | :--- | :--- |
| Ativas | `SCAN pages` + `TEMP B-TREE` | `SCAN pages USING INDEX idx_pages_route_path` |
| Lixeira | `SCAN pages` + `TEMP B-TREE` | `SCAN pages USING INDEX idx_pages_updated_at` |

### 3.5 Catálogos — `GET /api/catalog/*`

| Consulta | ANTES | DEPOIS |
| :--- | :--- | :--- |
| Categorias | `SCAN categories` + `TEMP B-TREE` | `SCAN categories USING INDEX idx_categories_position` |
| Autores | `SCAN authors` + `TEMP B-TREE` | `SCAN authors USING INDEX idx_authors_name` |
| Contribuidores | `SCAN … USING INDEX uq_contributors_active_slug` | idem |
| Templates | `SCAN content_templates` + `TEMP B-TREE` | `SCAN content_templates USING INDEX idx_content_templates_type_name` |

### 3.6 Dashboard — `recentActivity` (`GET /api/dashboard/summary`, issue #198)

Achado A10 do parecer `docs/reviews/redesign-shell-dashboard-review.md`: a consulta dos
6 eventos mais recentes (`revision_events ORDER BY created_at DESC LIMIT 6`, montada em
`buildRecentActivityQuery`) não tinha índice por `created_at` — os índices da 0001 são
compostos por alvo (`(content_item_id|page_id|content_revision_id|page_revision_id,
created_at DESC)`). A migração **`0014_revision_events_created_at_index`** adiciona
`idx_revision_events_created_at` (aditivo, `IF NOT EXISTS`) em
`revision_events(created_at DESC)`:

| Escopo | ANTES | DEPOIS |
| :--- | :--- | :--- |
| revisor/webmaster | `SCAN revision_events` + `USE TEMP B-TREE FOR ORDER BY` | `SCAN revision_events USING INDEX idx_revision_events_created_at` |
| escritor (`created_by = ?`) | `SEARCH content_revisions USING INDEX idx_content_revisions_author` + `SEARCH revision_events USING INDEX idx_revision_events_content_rev` + `USE TEMP B-TREE FOR ORDER BY` | idem (o recorte é o conjunto do próprio autor; o índice novo não muda o plano) |

A regressão fica em `apps/api/tests/dashboard.test.ts` (`EXPLAIN QUERY PLAN` no SQL real
do drizzle): sem o índice, o teste do plano global falha. Medido na sonda do parecer
(50 requisições por papel; 1.000 revisões, 1.000 `content_items` [500 publicados],
3.000 `revision_events`), o `p95` do endpoint fica em ~1–2 ms — alvo `< 80 ms`
(spec §3.2).

## 4. Payload enxuto das listagens (Issue #70)

A listagem `GET /api/drafts` **não** devolve mais o corpo MDX (`bodyMdx`) — que é o
campo mais pesado — em cada item. O corpo completo permanece disponível em
`GET /api/drafts/:id` (detalhe).

- **Tipo `DraftListItem`** (`= Omit<Draft, 'bodyMdx'>`): definido em
  `apps/api/src/services/content-repository.ts` e espelhado em
  `apps/web/src/lib/api.ts`. `listDraftsFiltered` retorna `DraftListItem[]`.
- **Contrato público preservado:** os demais campos (título, status, autor, `payload`,
  datas) continuam iguais; apenas `bodyMdx` deixa de vir na lista.
- **Front-end:** ao abrir um rascunho **vindo da lista**, o painel busca o detalhe por
  id (`cmsApi.getDraft`) para carregar o corpo. Rascunhos recém-criados/atualizados já
  trazem `bodyMdx` e abrem sem round-trip. Nenhuma ação do usuário muda.

> A hidratação ainda lê a coluna `body_mdx` no SQL (o `SELECT` do drizzle pega todas
> as colunas) e remove o campo na borda; o ganho imediato é de **payload de rede**.
> Não selecionar a coluna no `SELECT` da lista é uma otimização futura (refatorar
> `hydrateContentRevisionsAsDrafts` para um modo parcial), fora do escopo desta issue.

## 5. Paginação padronizada (`limit`/`offset`)

Helper único: `apps/api/src/http/pagination.ts` (`parsePagination`).

- **Parâmetros:** `?limit=<n>&offset=<n>` nas quatro listas.
- **Defaults/limites:** `limit` default **100**, em `1..500` (clamp); `offset` default
  **0**, mínimo 0. Valores inválidos caem no default.
- **Mudança de comportamento:** a auditoria antes aceitava só `limit` (default 50, max
  200); agora usa o mesmo contrato (default 100, max 500) **e** ganhou `offset`.
- **Aplicação antes da hidratação:** na lista de rascunhos, no máximo `offset + limit`
  ids são buscados por origem antes de hidratar — não se hidrata a base inteira.
- **Contrato preservado:** o formato da resposta não muda (`{ drafts: [...] }`,
  `{ logs: [...] }`, `{ pages: [...] }`, `{ categories: [...] }`, …). Consumidores que
  não enviam parâmetros continuam funcionando.

> **Nota de UX (follow-up):** o painel lista rascunhos sem paginar a UI — com o default
> de 100 itens, acervos maiores que isso são truncados na tela. Paginar a UI do painel
> é trabalho do front-end (`fe`), registrado como acompanhamento desta entrega.

## 6. Achados que ficaram de fora (transparência)

- **N+1 na lista de páginas:** `hydratePageDetail` roda por página (≈3 queries por
  item). Com 300 páginas, a listagem faz ~900 queries. Não foi refatorado aqui
  (fora do escopo); candidato a um `hydratePagesDetail` em lote numa próxima issue.
- **`USE TEMP B-TREE FOR ORDER BY` residual** em `drafts_list_type` (a ordenação é por
  `content_revisions.updated_at` enquanto o drive da consulta é `content_items`) e em
  `audit_entity`/`contributors` — conjuntos pequenos; custo desprezível.
- **Volumes pequenos de catálogo** (6 categorias, ~11 templates): os índices ali são
  baratos e eliminam o `TEMP B-TREE`, mas o impacto real é modesto por serem tabelas
  minúsculas.

## 7. Reproduzir

```bash
# Plano DEPOIS da 0008 (padrão)
npx tsx scripts/perf-profile-queries.ts

# Plano ANTES (derruba os índices da 0008 em memória)
PERF_MODE=before npx tsx scripts/perf-profile-queries.ts

# Salvar em arquivo
PERF_OUT=/tmp/perf-after.txt npx tsx scripts/perf-profile-queries.ts
```
