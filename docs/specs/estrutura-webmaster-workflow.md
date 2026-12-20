---
feature: estrutura-webmaster-workflow
status: implementado
area: backend
risco_provisorio: alto
risco_efetivo: alto
triagem:
  auth: true
  pii_menor: true
  contrato_cross_repo: true
  dinheiro: false
  migracao_destrutiva: true
contrato: 1.3.0
adr: [adr-0012, adr-0004, adr-0002]
issue: "#51"
branch: docs/retro-specs-alto-lote2-t_f751524f
data: 20/12/2026
---

# Spec — estrutura-webmaster-workflow (Workflow por linha e publicação estrutural do site)

> **Retro-spec.** Documenta o que **já está em produção** (`estudemarxismo/cms@f930896`): CRUD + `workflow_status` por linha das tabelas estruturais (`#51`, ADR-0012, migração `0010`) e a publicação estrutural via Pull Request de navegação (`#12`), rodapé (`#13`), FAQ (`#14`) e categorias (`#14`). A publicação de **conteúdo** tem spec própria: `publicacao-via-pr`.

## 1. Objetivo e escopo

- **Problema / motivação:** as tabelas normalizadas do Webmaster (`navigation_menus`, `navigation_items`, `faq_groups`, `faq_items`, `site_settings`) não tinham ciclo de vida editorial — `faq_items` só tinha o booleano `is_published` e o resto apenas soft-delete (`apps/api/src/db/schema.ts:787`). O CRUD existia como código sem contrato formal, e o `workflow_status` foi decidido por ADR (`adr-0012`) com migração `0010`, incluindo **rebuild** de `faq_items` para remover a fonte duplicada de verdade (`apps/api/src/db/migrations/0010_structure_workflow_status.ts:29-54`).
- **Objetivo:** fixar (a) o contrato do CRUD estrutural (`/api/webmaster/*`), (b) a máquina de estados **por linha** com os estados `pr_open`/`published` reservados ao fluxo de publicação, (c) a trilha de auditoria obrigatória em cada mutação/transição, e (d) o contrato de publicação estrutural por PR — arquivo gerado, validação, branch, `publish_requests` e erros estáveis.
- **Dentro do escopo:**
  - CRUD e workflow de navegação: menus e itens (`apps/api/src/routes/webmaster-structure.ts:345`, `:509`, `:688`).
  - CRUD e workflow de FAQ: grupos e perguntas (`apps/api/src/routes/webmaster-structure.ts:717`, `:885`, `:860`, `:1025`).
  - Configurações institucionais `site_settings` (upsert, leitura, arquivamento como estado terminal e transições) (`apps/api/src/routes/webmaster-structure.ts:1049`, `:1178`).
  - Regras de workflow por linha, enum canônico e auditoria (`apps/api/src/services/structure-workflow.ts:16`, `:68`, `:138`).
  - Migração `0010` — `workflow_status` nas 4 tabelas, remoção de `faq_items.is_published`, índices de consulta (`apps/api/src/db/migrations/0010_structure_workflow_status.ts:22-100`).
  - Publicação estrutural via GitHub App: navegação (`apps/api/src/routes/webmaster-navigation.ts:124`), rodapé (`apps/api/src/routes/webmaster-footer.ts:113`), FAQ (`apps/api/src/routes/webmaster-faq.ts:120`) e metadados de categorias (`apps/api/src/routes/webmaster-categories.ts:110`).
  - Serializers determinísticos para os arquivos do site (`apps/api/src/services/navigation-serializer.ts:231`, `apps/api/src/services/faq-serializer.ts:275`, `apps/api/src/services/footer-serializer.ts:116`, `apps/api/src/services/category-meta-serializer.ts:250`).
  - Toggle do modo manutenção (espelho em `site_settings` + auditoria) (`apps/api/src/routes/webmaster.ts:141`).
- **Fora de escopo:**
  - Publicação de conteúdo editorial (`/api/drafts/:id/publish`) — spec `publicacao-via-pr`.
  - CRUD de **categorias**: vive em `/api/catalog/categories` (`apps/api/src/routes/catalog.ts:104`), embora a publicação dos metadados seja `/api/webmaster/categories/publish`.
  - Reconciliação pós-merge dos itens estruturais (o webhook só trata revisões de conteúdo) — decisão aberta D1.
  - `navigation_menus` **não** tem `workflow_status` (é o container do menu; ADR-0012 §4).
  - Versionamento/histórico de estrutura além de `audit_logs` (não há `structure_revisions`).
  - UI dos editores do Webmaster (FE das issues `#12`–`#14`) e o formato visual dos previews.
- **Usuários / papéis afetados:** `webmaster` (único que escreve e publica), `revisor` e `escritor` (leitura autenticada), público do site (consumidor dos módulos gerados).

## 2. Contratos (entrada, saída, erros)

### 2.1 Entrada

| Origem | Contrato (tipo/schema) | Validação na fronteira | Autorização |
| :--- | :--- | :--- | :--- |
| `POST/PATCH/DELETE /api/webmaster/navigation/menus[/:id]` | `CreateNavigationMenuInputSchema` = `{ code, title, description? }` (`apps/api/src/routes/webmaster-structure.ts:48-52`); update é `partial` (`:55`) | Zod inline (trim, `code` ≤ 64, `title` ≤ 160, `description` ≤ 1000); código único entre menus ativos (`:370`) | `requireRole('webmaster')` (`:340`) |
| `POST/PATCH/DELETE /api/webmaster/navigation/items[/:id]` | `CreateNavigationItemInputSchema` = `{ menuId, parentId?, itemKind, label, href?, targetPageId?, targetContentItemId?, isExternal?, openInNewTab?, position?, isVisible? }` (`apps/api/src/routes/webmaster-structure.ts:58-70`) | Zod inline; `targetPageId` XOR `targetContentItemId` (`:532`); menu/pai existentes e do mesmo menu (`:542`, `:551`) | `requireRole('webmaster')` (`:340`) |
| `POST/PATCH/DELETE /api/webmaster/faq/groups[/:id]` | `CreateFaqGroupInputSchema` = `{ slug, eyebrow, title, position? }` (`apps/api/src/routes/webmaster-structure.ts:76-81`) | Zod inline; slug único entre grupos ativos (`:742`) | `requireRole('webmaster')` (`:340`) |
| `POST/PATCH/DELETE /api/webmaster/faq/items[/:id]` | `CreateFaqItemInputSchema` = `{ groupId, question, answer, linkLabel?, linkHref?, position? }` (`apps/api/src/routes/webmaster-structure.ts:87-94`) | Zod inline (`question` ≤ 300, `answer` ≤ 4000); grupo existente (`:912`) | `requireRole('webmaster')` (`:340`) |
| `POST /api/webmaster/{navigation,faq,footer,categories}/publish` | navegação: `{ menuCode? }` com default `header_main` (`apps/api/src/routes/webmaster-navigation.ts:45-49`); FAQ/rodapé/categorias: corpo vazio | Não há Zod de body: o corpo é lido de forma tolerante (`catch(() => ({}))`); a validação real é do **conteúdo montado** (serializer) | `requireRole('webmaster')` em cada router (`webmaster-navigation.ts:124`) |
| `POST /api/webmaster/{navigation/items,faq/groups,faq/items}/:id/status` e `/settings/:key/status` | `StructureStatusInputSchema` = `{ status: EditorialStatus, comment? }` (`apps/api/src/routes/webmaster-structure.ts:100-103`) | `EditorialStatusSchema` do `@estudemarxismo/shared`; transição conferida contra `isStructureTransitionAllowed` (`apps/api/src/services/structure-workflow.ts:138-145`) | `requireRole('webmaster')` (`:340`) |
| `PUT /api/webmaster/settings/:key` | `UpsertSiteSettingInputSchema` = `{ groupCode, valueType, valueText, description? }` (`apps/api/src/routes/webmaster-structure.ts:106-111`) | chave `^[a-z0-9][a-z0-9._-]{0,63}$` (`:114`); coerência `valueText`×`valueType` (`apps/api/src/services/structure-workflow.ts:87-115`); grupo `maintenance` bloqueado (`:1083`) | `requireRole('webmaster')` (`:340`) |
| `POST /api/webmaster/maintenance/toggle` | `{ enabled: boolean, confirm: true }` (`apps/api/src/routes/webmaster.ts:38-51`) | parser inline; `confirm: true` obrigatório | `requireRole('webmaster')` (`apps/api/src/routes/webmaster.ts:141`) |

**Edição depois de publicar (`pr_open`/`published`) — achado W2 do review.** As rotas de
mutação acima só valem para estados editorialmente abertos. Com a linha em `pr_open` (PR
aberto) ou `published` (merge feito), `PATCH`/`DELETE` de `navigation_items`/`faq_groups`/
`faq_items` e `PUT /settings/:key` respondem **`409 REVISION_LOCKED_STRUCTURE`** sem escrever
(nem auditar update): editar o banco ali faria o CMS divergir do arquivo já enviado e o PR
seguiria com o valor antigo até o merge. O estado é revalidado **dentro** da transação de
escrita (ADR-0010 Errata 2), fechando a corrida publish→save. Caminho de reabertura: rota de
status (`pr_open → changes_requested`; de `published`, `archived → draft`) e **nova
publicação** — o publish reusa a mesma branch editorial e atualiza o PR. `DELETE
/settings/:key` é a exceção: é a transição para `archived`, não uma edição de conteúdo.

### 2.2 Saída

| Saída | Contrato | Campos-chave | Observações |
| :--- | :--- | :--- | :--- |
| Linhas de estrutura | `{ menus[] }`, `{ items[] }`, `{ groups[] }`, `{ items[] }`, `{ settings[] }`, `{ setting }` | `id`, `slug`/`code`/`key`, `position`, `workflowStatus`, `updatedAt` (`apps/api/src/routes/webmaster-structure.ts:134`, `:156`, `:171`, `:188`) | leitura inclui soft-deleted só com `includeDeleted=true`; settings com `includeArchived=true` |
| Transição de status | `{ item \| group \| setting: { …, workflowStatus } }` | entidade recarregada após a transição (`:311`) | 403 quando a transição não é permitida |
| Publicação estrutural | `{ published: true, branchName, relativePath, commitSha, pr }` | `pr` = `{ number, url, state, … }`; `scope` em `publish_requests` = `navigation`/`footer`/`faq`/`categories` (`webmaster-navigation.ts:211`) | `prStatus: 'open'`, `ciStatus: 'queued'` no registro |
| Itens após publicar | linhas do escopo passam a `workflow_status = 'pr_open'` | navegação/rodapé: todos os itens ativos do menu; FAQ: **todos** os grupos e perguntas ativas | transição aplicada **na mesma transação** do `publish_requests` e da auditoria (`webmaster-faq.ts:221`) |
| Auditoria | `audit_logs` append-only | ação `webmaster.<entity>.<created\|updated\|deleted\|workflow_status_changed>` (`apps/api/src/services/structure-workflow.ts:125-127`) e `webmaster.<scope>.pr_opened` | imutável por trigger (migração `0006`) |
| Toggle de manutenção | `{ enabled, ruleId, updatedAt, configured }` | espelho em `site_settings` (`maintenance.enabled`) | fonte de verdade é a regra na Cloudflare; CF ausente ⇒ `503` |

### 2.3 Erros padronizados

Formato do corpo: `{ "error": "<CODE>", "message": "<pt-BR amigável>", "details"?: {...} }`.

| HTTP | `error` | Quando ocorre | Mensagem (pt-BR) |
| :--- | :--- | :--- | :--- |
| 400 | `VALIDATION_ERROR` | corpo fora do schema Zod inline (`apps/api/src/routes/webmaster-structure.ts:208`) | issues por campo (`fieldErrors`) |
| 400 | `NAVIGATION_VALIDATION_ERROR` | árvore de navegação inválida (links internos, hierarquia) e filho ativo de item `archived` (`apps/api/src/routes/webmaster-navigation.ts:160`, `:174`) | `Corrija os problemas do cabeçalho antes de publicar.` |
| 400 | `FAQ_VALIDATION_ERROR` | grupos/perguntas/links inválidos e pergunta ativa em grupo `archived` (`apps/api/src/routes/webmaster-faq.ts:162`, `:180`) | `Corrija os problemas do FAQ antes de publicar.` |
| 400 | `FOOTER_VALIDATION_ERROR` | colunas/links do rodapé inválidos e link ativo em coluna `archived` (`apps/api/src/routes/webmaster-footer.ts:145`, `:193`) | `Corrija os problemas do rodapé antes de publicar.` |
| 400 | `FOOTER_SETTINGS_MISSING` | texto obrigatório do rodapé ausente/arquivado (`apps/api/src/routes/webmaster-footer.ts:179`) | `Há textos do rodapé sem configuração no CMS.` |
| 400 | `CATEGORY_META_VALIDATION_ERROR` | categoria canônica ausente ou slug referenciado que sumiria (`apps/api/src/routes/webmaster-categories.ts:131`) | `Corrija os problemas das categorias antes de publicar.` |
| 403 | `FORBIDDEN_TRANSITION` | transição fora da máquina ou estado reservado nesta fase (`apps/api/src/routes/webmaster-structure.ts:283-289`) | explica o estado atual (`structureTransitionReason`, `:154-171`) |
| 403 | `FORBIDDEN_ROLE` | papel ≠ `webmaster` em rota de escrita | `Apenas webmasters podem …` |
| 404 | `NAVIGATION_MENU_NOT_FOUND` · `NAVIGATION_ITEM_NOT_FOUND` · `FAQ_GROUP_NOT_FOUND` · `FAQ_ITEM_NOT_FOUND` · `SETTING_NOT_FOUND` | id/chave inexistente ou fora do escopo | mensagem específica (`notFound`, `:229`) |
| 409 | `NAVIGATION_MENU_ALREADY_EXISTS` | `code` de menu já ativo (`apps/api/src/routes/webmaster-structure.ts:370`) | `Já existe um menu ativo com este código.` |
| 409 | `REVISION_LOCKED_STRUCTURE` | mutação de linha estrutural em `pr_open`/`published` (`revisionLocked` em `apps/api/src/routes/webmaster-structure.ts`) | diz o estado e o caminho de reabertura (status + nova publicação) |
| 409 | `NAVIGATION_MENU_IN_USE` · `NAVIGATION_ITEM_HAS_CHILDREN` | exclusão com dependências ativas (`:478`, `:660`) | remover dependências antes |
| 409 | `FAQ_GROUP_ALREADY_EXISTS` · `FAQ_GROUP_IN_USE` | slug repetido / grupo com perguntas (`:742`, `:836`) | mensagem específica |
| 409 | `SETTING_MANAGED_ELSEWHERE` | `site_settings` do grupo `maintenance` (`:1083`, `:1145`, `:1183`) | use o toggle de manutenção |
| 409 | `SETTING_ALREADY_ARCHIVED` | `DELETE` de configuração já arquivada (`:1152`) | já está arquivada |
| 409 | `SETTING_ARCHIVED` | `PUT /settings/:key` de configuração arquivada (`:1269`) | restaure (status "draft") antes de alterar o valor |
| 409 | `PUBLISH_BRANCH_CONFLICT` | branch editorial divergente no remoto (`apps/api/src/routes/webmaster-navigation.ts:92`) | retry acionável |
| 422 | `ASTRO_CHECK_FAILED` | `astro check` falhou no worktree antes do push (`webmaster-navigation.ts:84`) | erro de conteúdo, não de servidor |
| 502 | `PUBLISH_GIT_PUSH_FAILED` | SHA remoto indisponível / push recusado (`webmaster-navigation.ts:92`) | aborta sem sobrescrever |
| 503 | `PUBLISHER_NOT_CONFIGURED` | `siteRepo`/`githubClient` ausentes (`webmaster-navigation.ts:163`) | `Motor Git ou GitHub App não configurado no servidor.` |
| 503 | `PUBLISH_REGISTRY_AUTH_MISSING` | `npm ci` do site sem credencial de registry (`webmaster-navigation.ts:78`) | hint operacional |
| 503 | `MAINTENANCE_NOT_CONFIGURED` | envs da Cloudflare ausentes (`apps/api/src/routes/webmaster.ts:86-94`) | toggle inativo |

## 3. Regras de negócio e requisitos de performance

### 3.1 Regras de negócio

| # | Regra (testável) | Justificativa | Evidência / teste |
| :--- | :--- | :--- | :--- |
| R1 | Item estrutural nasce `draft` e só o `webmaster` altera seu `workflow_status`. | ADR-0012 §2.1.3; RBAC mínimo. | `apps/api/src/routes/webmaster-structure.ts:574`; teste `apps/api/tests/webmaster-structure.test.ts:123` |
| R2 | Transições permitidas são as de `ALLOWED_STATUS_TRANSITIONS`, sem exceção própria; `pr_open`/`published` são **reservados** à publicação. | status "mentiroso" sem serialização; reuso do motor `#39`. | `apps/api/src/services/structure-workflow.ts:138-145`; teste `apps/api/tests/webmaster-structure.test.ts:266` |
| R3 | `in_review → pr_open` (e depois `published`) só ocorre pelos endpoints de publicação estrutural, nunca pela rota de status. | o PR precisa existir para `pr_open` ser verdadeiro. | `apps/api/src/services/structure-workflow.ts:68`; `apps/api/src/routes/webmaster-navigation.ts:230-234` |
| R4 | Cada mutação/transição grava `audit_logs` na mesma transação, com ator, entidade e de/para. | responsabilização (ADR-0012 §2.1.4). | `apps/api/src/routes/webmaster-structure.ts:273-312`; `apps/api/src/db/migrations/0006_immutable_audit_tables.ts` |
| R5 | `site_settings` não tem soft-delete: `archived` é estado terminal e a linha permanece para auditoria. | ADR-0012 §2.1.5; PK é a `key`. | `apps/api/src/routes/webmaster-structure.ts:1140-1176` |
| R6 | O grupo `maintenance` de `site_settings` é gerido **só** pelo toggle; o CRUD genérico recusa. | evita divergir do espelho local e da regra na Cloudflare. | `apps/api/src/routes/webmaster-structure.ts:1083-1089`; `apps/api/src/services/structure-workflow.ts:57-62` |
| R7 | `valueText` é validado contra `valueType` (`boolean`, `json`, `url`). | evita lixo silencioso em configuração. | `apps/api/src/services/structure-workflow.ts:87-115`; teste `apps/api/tests/webmaster-structure.test.ts:507` |
| R8 | Navegação exige um único destino por item (página **ou** conteúdo) e pai pertencente ao mesmo menu. | consistência do grafo de navegação. | `apps/api/src/routes/webmaster-structure.ts:526-560`; teste `apps/api/tests/webmaster-structure.test.ts:197` |
| R9 | Exclusão é soft-delete para menus/itens/grupos/perguntas, mas bloqueada se houver dependentes ativos. | não deixar órfãos nem perder conteúdo. | `apps/api/src/routes/webmaster-structure.ts:651-686`; teste `apps/api/tests/webmaster-structure.test.ts:234` |
| R10 | Publicação estrutural só escreve em branch editorial + PR; nunca na `main` do site. | gate humano (ADR-0014). | `apps/api/src/routes/webmaster-navigation.ts:176-205`; teste `apps/api/tests/webmaster-navigation-publish.test.ts:115` |
| R11 | O conteúdo do arquivo do site é montado e validado por serializer (links internos contra o registro de rotas; limites de FAQ; textos obrigatórios). | barrar quebra no site antes do PR. | `apps/api/src/services/navigation-serializer.ts:153`; `apps/api/src/services/faq-serializer.ts:143`; `apps/api/src/services/footer-serializer.ts:116-122` |
| R12 | Toda publicação grava `publish_requests` (`scope`, branch, sha, PR, `pr_status`, `ci_status`) e marca as entidades do escopo como `pr_open`, **exceto as `archived`** (R17; categorias não têm `workflow_status`; nelas só o registro é gravado). | rastreabilidade e estado visível no CMS. | `apps/api/src/routes/webmaster-navigation.ts:207-244`; `apps/api/src/routes/webmaster-faq.ts:200-228` |
| R13 | `astro check` roda no worktree quando configurado; falha ⇒ `422` e **nenhum** PR. | não quebrar o build do site. | `apps/api/src/routes/webmaster-navigation.ts:176-189` |
| R14 | Leitura exige sessão autenticada (qualquer papel); escrita exige `webmaster`. | menor privilégio. | `apps/api/src/app.ts:287-288`; `apps/api/src/routes/webmaster-structure.ts:340` |
| R15 | O toggle de manutenção lê o estado **real** da Cloudflare e persiste apenas o espelho local + auditoria. | a fonte de verdade não é o CMS. | `apps/api/src/routes/webmaster.ts:127-139`, `:159-174` |
| R16 | Linha estrutural em `pr_open`/`published` é **somente-leitura**: `PATCH`/`DELETE` (navegação, FAQ) e `PUT` (`site_settings`, quando a chave já existe) recusam com `409 REVISION_LOCKED_STRUCTURE` sem escrever nem auditar, e o estado é revalidado **dentro** da transação de escrita. `DELETE /settings/:key` (arquivar) é a exceção — é a transição para `archived`. | impede CMS ≠ arquivo versionado (o PR ficaria com o valor antigo e o site o receberia no merge); mesmo princípio do `REVISION_LOCKED` dos drafts. | `apps/api/src/services/structure-workflow.ts` (`canEditStructureRow`); `apps/api/src/routes/webmaster-structure.ts` (`revisionLocked`); teste `apps/api/tests/structure-revision-lock.test.ts` |
| R17 | `archived` é **fora do acervo** (ADR-0012 §2.1.1; §2.1.5 para `site_settings`): a publicação estrutural **não serializa** a linha e **não sobrescreve** o `archived` com `pr_open` — o arquivado continua arquivado e o arquivo do site não o recebe. O publish recusa com `400` do escopo (`path: 'archivedParent'`) quando um filho **ativo** ficaria órfão de um pai arquivado, porque a árvore içaria o órfão para o topo (navegação) ou o descartaria em silêncio (rodapé/FAQ). | não publicar o que foi retirado do acervo nem mentir o status; nunca perder conteúdo sem intenção explícita. | política em `apps/api/src/services/structure-publication.ts` (`selectPublishableStructureRows`, `findArchivedParentViolations`); testes `apps/api/tests/webmaster-publish-archived.test.ts` |
| R18 | `PUT /settings/:key` em linha `archived` recusa com `409 SETTING_ARCHIVED` sem escrever nem auditar, com o estado relido **dentro** da transação de escrita; a volta é explícita (`archived → draft` por `POST /settings/:key/status`), simétrica ao `DELETE` (`SETTING_ALREADY_ARCHIVED`). | `archived` é o estado terminal de `site_settings` (R5; ADR-0012 §2.1.5): sobrescrever o valor mantendo o estado arquivado é editar por um caminho que o `DELETE` já proíbe e deixa o CMS inconsistente. | `apps/api/src/routes/webmaster-structure.ts:1269`; teste `apps/api/tests/setting-archived-put.test.ts` |

### 3.2 Performance

| Métrica | Alvo | Como medir |
| :--- | :--- | :--- |
| Listagens (`menus`, `items`, `groups`, `items`, `settings`) | N/A — sem SLO formal; `limit` default 100, teto rígido 500 e `offset` ≥ 0 para todas | `apps/api/src/http/pagination.ts:31-33`, `:66-72` |
| Migração `0010` | N/A — one-shot no boot; guarda `PRAGMA table_info` (idempotente); rebuild copia a tabela `faq_items` uma vez | `apps/api/src/db/migrations/0010_structure_workflow_status.ts:74-100`; teste `apps/api/tests/webmaster-structure.test.ts:82` |
| Publicação estrutural | N/A — dominada por `npm ci` + `astro check` no worktree (segundos a minutos); corre no `publish-lock` por repo | `apps/api/src/routes/webmaster-navigation.ts:176-189`; `apps/api/src/services/publish-lock.ts` |
| Escrita | 1 transação `BEGIN IMMEDIATE` por mutação, com auditoria na mesma transação | `apps/api/src/routes/webmaster-structure.ts:294-309` |

## 4. Casos de borda

| # | Cenário | Comportamento esperado | Coberto por |
| :--- | :--- | :--- | :--- |
| B1 | Escritor tenta criar/editar item estrutural | `403 FORBIDDEN_ROLE`, sem escrita | `apps/api/tests/webmaster-structure.test.ts:136` |
| B2 | Tentar `pr_open`/`published` pela rota de status | `403 FORBIDDEN_TRANSITION` com motivo ("reservado à publicação via Pull Request") | `apps/api/src/services/structure-workflow.ts:154-171` |
| B3 | Transição para o mesmo estado | `403` com "O item já está em …" (não grava auditoria) | `:157-159` |
| B4 | Reexecutar a migração `0010` | idempotente (colunas checadas por `PRAGMA`) | `apps/api/src/db/migrations/0010_structure_workflow_status.ts:74-100` |
| B5 | `faq_items` legado com `is_published` | rebuild remove a coluna e preserva linhas, agora `draft` | `apps/api/src/db/migrations/0010_structure_workflow_status.ts:29-54`; teste `apps/api/tests/webmaster-structure.test.ts:99` |
| B6 | Excluir menu com itens ativos / item com filhos | `409 NAVIGATION_MENU_IN_USE` / `409 NAVIGATION_ITEM_HAS_CHILDREN` | `apps/api/src/routes/webmaster-structure.ts:478`, `:660` |
| B7 | Criar dois menus com o mesmo `code` | `409 NAVIGATION_MENU_ALREADY_EXISTS` | `apps/api/src/routes/webmaster-structure.ts:370` |
| B8 | Item apontando para página e conteúdo | `400 VALIDATION_ERROR` em `targetContentItemId` | `apps/api/src/routes/webmaster-structure.ts:531-535` |
| B9 | `valueText` incoerente com `valueType` (JSON inválido, URL relativa) | `400 VALIDATION_ERROR` com o motivo | `apps/api/src/routes/webmaster-structure.ts:1091-1092` |
| B10 | Upsert de `maintenance.*` pelo CRUD | `409 SETTING_MANAGED_ELSEWHERE` | `apps/api/src/routes/webmaster-structure.ts:1083-1089` |
| B11 | `DELETE /settings/:key` | arquiva (`archived`), não remove; segunda vez ⇒ `409 SETTING_ALREADY_ARCHIVED` | `:1140-1176`; teste `apps/api/tests/webmaster-structure.test.ts:451` |
| B12 | Publicar navegação com menu inexistente | `404 NAVIGATION_MENU_NOT_FOUND`, sem tocar no Git | `apps/api/src/routes/webmaster-navigation.ts:134-139` |
| B13 | Publicar FAQ com link interno inválido | `400 FAQ_VALIDATION_ERROR`, sem push/PR | `apps/api/tests/webmaster-faq-publish.test.ts:158` |
| B14 | Publicar rodapé sem texto configurado | `400 FOOTER_SETTINGS_MISSING` com a lista `missing` | `apps/api/src/routes/webmaster-footer.ts:156-165` |
| B15 | Categoria em uso que sumiria do módulo | `400 CATEGORY_META_VALIDATION_ERROR` | `apps/api/src/routes/webmaster-categories.ts:128-137`; teste `apps/api/tests/webmaster-categories-publish.test.ts:138` |
| B16 | GitHub App / clone ausente | `503 PUBLISHER_NOT_CONFIGURED`, nenhuma escrita | `apps/api/src/routes/webmaster-navigation.ts:161-166` |
| B17 | `astro check` falha | `422 ASTRO_CHECK_FAILED`, worktree limpo e sem push | `apps/api/src/routes/webmaster-navigation.ts:82-90` |
| B18 | PR mesclado depois da publicação estrutural | `publish_requests.pr_status` permanece `open`: o webhook só reconhece revisões de conteúdo (202 `publish_request_not_found`) | `apps/api/src/routes/webhooks.ts:283-296`; decisão D1 |
| B19 | Publicar navegação/rodapé/FAQ com itens `archived` | itens `archived` ficam **fora** do arquivo (`navigation.ts`/`footer.ts`/`faq.ts`) e **mantêm** `workflow_status = 'archived'`; só os publicáveis viram `pr_open` (o publish anterior marcava **todos** os não deletados, levando o arquivado ao site e apagando o `archived`) | R17; `apps/api/src/services/structure-publication.ts`; `apps/api/tests/webmaster-publish-archived.test.ts` |
| B20 | Editar/remover linha estrutural em `pr_open`/`published` | `409 REVISION_LOCKED_STRUCTURE` (sem escrita nem auditoria); reabrir pela rota de status (`changes_requested`/`archived → draft`) e republicar atualiza o PR | `apps/api/tests/structure-revision-lock.test.ts`; R16 |
| B21 | Filho ativo de linha `archived` (item de navegação, link de coluna, pergunta de grupo) | `400` do escopo com `path: 'archivedParent'` nomeando filho e pai ("restaure X ou arquive Y"), **sem** push/PR e sem escrita de status | R17; teste `apps/api/tests/webmaster-publish-archived.test.ts` |
| B22 | `PUT /settings/:key` em configuração `archived` | `409 SETTING_ARCHIVED` (sem escrita nem auditoria; valor e estado intactos); `archived → draft` pela rota de status libera o `PUT` (200) | R18; teste `apps/api/tests/setting-archived-put.test.ts` |

## 5. Modelagem de ameaças (STRIDE)

`risco_provisorio: alto` (triagem `auth`, `pii_menor`, `contrato_cross_repo` e `migracao_destrutiva` = true).

| Categoria | Ameaça (como o ataque ou erro explora) | Mitigação obrigatória | Evidência (`path:line`) ou teste |
| :--- | :--- | :--- | :--- |
| **S** — Falsificação (Spoofing) | Chamar `/api/webmaster/*` sem sessão válida, ou forjar a identidade de webmaster para alterar estrutura. | Middleware de auth em `/api/webmaster` + `/api/webmaster/*` (JWT do Cloudflare Access) e `requireRole('webmaster')` em toda escrita; leitura também exige sessão. | `apps/api/src/app.ts:287-288`; `apps/api/src/routes/webmaster-structure.ts:340`; teste `apps/api/tests/webmaster-structure.test.ts:123` |
| **T** — Adulteração (Tampering) | Injetar payload fora do contrato, item apontando para dois destinos, chave de setting malformada, valor incoerente com o tipo; ou editar arquivo do site fora do serializer. | Zod inline estrito na fronteira, XOR de destino e pai do mesmo menu, chave com regex, validação de `valueType`; arquivo do site é gerado por serializer determinístico e validado antes do push. | `apps/api/src/routes/webmaster-structure.ts:58-70`, `:114`, `:526-536`; `apps/api/src/services/navigation-serializer.ts:153`; `apps/api/src/services/structure-workflow.ts:87-115` |
| **R** — Repúdio (Repudiation) | Webmaster nega que criou/alterou/arquivou um item ou que disparou uma publicação. | Toda mutação/transição grava `audit_logs` append-only com ator, entidade, de/para e nota; o PR no GitHub é prova externa com SHA e branch. | `apps/api/src/routes/webmaster-structure.ts:273-312`; `apps/api/src/services/structure-workflow.ts:125-127`; `apps/api/src/routes/webmaster-navigation.ts:236-243` |
| **I** — Vazamento de dados (Information disclosure) | Expor e-mail do ator em resposta/log, ou publicar texto/config interna no repo do site sem intenção. | Respostas devolvem apenas campos da entidade (sem e-mail); `audit_logs` é interno e imutável; os módulos serializados contêm só dados públicos selecionados (itens visíveis, textos do rodapé, metadados de categoria); logger recebe `reqId`/ação, não payload. | `apps/api/src/routes/webmaster-structure.ts:134-201`; `apps/api/src/services/footer-serializer.ts:76-122`; `apps/api/src/observability/logger.ts:15-20` |
| **D** — Negação de serviço (Denial of service) | Listagens ilimitadas, payloads gigantes de settings, ou publishes repetidos que gastam worktree + `npm ci` + `astro check`. | `limit` ≤ 500 e `offset` normalizado; `valueText` ≤ 20 000 e descrições limitadas; publish é serializado pelo lock por repo e falha tipada não retenta em laço. | `apps/api/src/http/pagination.ts:31-33`; `apps/api/src/routes/webmaster-structure.ts:106-111`; `apps/api/src/services/publish-lock.ts` |
| **E** — Elevação de privilégio (Elevation of privilege) | `escritor`/`revisor` publicando estrutura ou um webmaster pulando o gate humano e escrevendo na `main` do site. | `requireRole('webmaster')` no servidor para escrita e publish; publicação só em branch editorial + PR (merge é ato humano); transições `pr_open`/`published` reservadas aos endpoints de publish. | `apps/api/src/routes/webmaster-navigation.ts:124`; `apps/api/src/routes/webmaster-navigation.ts:176-205`; `apps/api/src/services/structure-workflow.ts:138-145` |

## 6. Fluxos e máquina de estados

O enum é o canônico de `EDITORIAL_STATUSES` e as transições derivam de `ALLOWED_STATUS_TRANSITIONS`; nesta feature, `pr_open`/`published` só são alcançáveis pelo fluxo de publicação (ADR-0012 §2.1.2).

```mermaid
stateDiagram-v2
    [*] --> draft
    draft --> in_review
    draft --> archived
    changes_requested --> in_review
    changes_requested --> archived
    in_review --> changes_requested
    in_review --> archived
    in_review --> pr_open: publish estrutural (somente rota de publish)
    pr_open --> published: merge do PR no site (fora do CMS hoje)
    published --> archived
    archived --> draft
    note right of pr_open
        A rota /status recusa pr_open/published.
        Editar DADOS nesse estado: 409 REVISION_LOCKED_STRUCTURE (R16).
        Reabrir (changes_requested) e republicar atualiza o PR.
        Item archived não é publicado nem vira pr_open (R17).
        Após o merge, nada no CMS marca published
        (webhook só trata revisão de conteúdo, D1).
    end note
```

```mermaid
sequenceDiagram
    autonumber
    actor W as Webmaster
    participant API as webmaster-*/publish
    participant DB as SQLite
    participant SR as SiteRepoService (worktree)
    participant GH as GitHub (site)
    W->>API: POST /api/webmaster/faq/publish {}
    API->>DB: lê grupos/itens não deletados
    API->>API: exclui archived + buildFaqStructure + validateFaqStructure
    alt validação falha (ou filho de grupo archived)
        API-->>W: 400 FAQ_VALIDATION_ERROR (sem Git)
    else válida
        API->>SR: commitAndPushBranch (astro check)
        SR-->>API: commitSha
        API->>GH: createPullRequest
        API->>DB: publish_requests(scope=faq) + itens publicáveis pr_open + audit
        API-->>W: 200 { published, branchName, relativePath, commitSha, pr }
    end
```

## 7. Especificação de integração

| Integração | Direção | Contrato / protocolo | Versão / pin | Permissões / segredo | Tratamento de falha |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `@estudemarxismo/shared` | consumidor | `EditorialStatusSchema`, `EDITORIAL_STATUSES`, `ALLOWED_STATUS_TRANSITIONS`, `ROLE_PERMISSIONS` | `1.3.0` (pin exato em `apps/api/package.json:12`) | nenhum | guard de pin no CI (`scripts/check-shared-pin.mjs`) |
| `estudemarxismo/site` — navegação | produtor | módulo TS `navigation.ts` (`NAV_ITEMS`, `START_CTA`) | `—` | GitHub App (`Contents: RW` no site) | `astro check` antes do push; `422`/`502`/`409` tipados |
| `estudemarxismo/site` — rodapé | produtor | módulo TS `footer.ts` | `—` | idem | idem |
| `estudemarxismo/site` — FAQ | produtor | módulo TS `faq.ts` (máx. 12 grupos, 30 perguntas/grupo) | `—` | idem | idem |
| `estudemarxismo/site` — categorias | produtor | módulo TS `category-meta.ts` | `—` | idem | validação cruzada com o acervo antes do Git |
| GitHub App | produtor | branch `editorial/*`, commit, PR | `—` | installation token em memória | lease explícito; falha classificada |
| Cloudflare Rulesets API | consumidor | toggle do modo manutenção | `—` | token runtime-only | `503 MAINTENANCE_NOT_CONFIGURED` / `502 CLOUDFLARE_API_ERROR` |

- **Envs novas:** nenhuma. O toggle usa envs já existentes (`CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ZONE_ID`, `CLOUDFLARE_MAINTENANCE_RULE_ID`, runtime-only no Coolify); o restante usa o GitHub App/clone já configurados.
- **Migrações:** `apps/api/src/db/migrations/0010_structure_workflow_status.ts` — **destrutiva parcial** (rebuild de `faq_items` para remover `is_published`, com cópia de dados); ledger `schema_migrations` guarda o `sha256` do SQL executado.
- **Contrato cross-repo:** `nenhum` novo. O contrato com o site é o formato dos módulos TS acima, validado por `astro check` no PR (não há semver de pacote para ele).

## 8. Critérios de aceite (testes obrigatórios)

- [ ] `escritor`/`revisor` recebem `403` em toda escrita estrutural; anônimo recebe `401`; `webmaster` escreve (`apps/api/tests/webmaster-structure.test.ts:123`).
- [ ] Workflow percorre `draft → in_review → changes_requested → in_review → archived → draft` e grava 1 auditoria por transição (`apps/api/tests/webmaster-structure.test.ts:266`).
- [ ] Item `archived` não aparece em `navigation.ts`/`footer.ts`/`faq.ts` e mantém `archived` depois do publish; filho ativo de linha arquivada ⇒ `400` do escopo sem tocar no Git (`apps/api/tests/webmaster-publish-archived.test.ts`).
- [ ] `pr_open`/`published` pela rota de status ⇒ `403 FORBIDDEN_TRANSITION` com motivo (ADR-0012 §2.1.2).
- [ ] Linha estrutural em `pr_open`/`published` recusa `PATCH`/`DELETE`/`PUT` com `409 REVISION_LOCKED_STRUCTURE` (sem escrever); `draft`/`in_review`/`changes_requested` continuam editáveis e reabrir + republicar atualiza o PR (`apps/api/tests/structure-revision-lock.test.ts`).
- [ ] Migração `0010` adiciona `workflow_status` com default `draft`, remove `faq_items.is_published` e é idempotente (`apps/api/tests/webmaster-structure.test.ts:82-120`).
- [ ] Settings: upsert 201/200, validação por tipo, grupo `maintenance` bloqueado, `DELETE` arquiva e `PUT` em `archived` ⇒ `409 SETTING_ARCHIVED`, com `archived → draft` liberando a edição (`apps/api/tests/webmaster-structure.test.ts:390-505`, `apps/api/tests/setting-archived-put.test.ts`).
- [ ] Navegação: publica `navigation.ts`, abre PR, grava `publish_requests` e marca itens `pr_open` (`apps/api/tests/webmaster-navigation-publish.test.ts:115`).
- [ ] Rodapé: publica `footer.ts`, exige textos e ignora `isVisible=false` (`apps/api/tests/webmaster-footer-publish.test.ts:123`, `:305`).
- [ ] FAQ: publica `faq.ts`, recusa link interno inválido e exige `webmaster` (`apps/api/tests/webmaster-faq-publish.test.ts:108`, `:158`, `:179`).
- [ ] Categorias: publica `category-meta.ts` e bloqueia remover categoria referenciada (`apps/api/tests/webmaster-categories-publish.test.ts:95`, `:138`).
- [ ] Publish sem motor Git/GitHub ⇒ `503` sem escrever no banco como publicado (`apps/api/tests/webmaster-navigation-publish.test.ts:226`).
- [ ] `astro check` falha ⇒ `422` e nenhum PR (`apps/api/tests/astro-check-pipeline.test.ts`).
- [ ] Toggle de manutenção: RBAC, persistência do espelho e auditoria `maintenance.toggled` (`apps/api/tests/webmaster-maintenance.test.ts:160-380`).

## 9. Premissas, ambiguidades e decisões abertas

| # | Tipo | Descrição | Decisão adotada / quem decide |
| :--- | :--- | :--- | :--- |
| P1 | Premissa | `navigation_menus` não entra no workflow por linha; é o container do menu (ADR-0012 §4). | `@arq` — revisitar em ADR próprio se o editor de menus exigir. |
| P2 | Premissa | O merge do PR estrutural é feito pelo humano no GitHub; o CMS não mescla. | ADR-0014; consequência: `published` não é aplicado pelo CMS. |
| P3 | Premissa | O clone local do site está no host e o `astro check` roda no container da API. | `@infra` — premissa de deploy. |
| P4 | Premissa | Os módulos gerados são o contrato com o site; não há pacote/semver intermediário. | `@arq` — validado por `astro check` no PR. |
| D1 | Aberta | **Reconciliação pós-merge estrutural:** o webhook só reconhece `publish_requests` de revisão de conteúdo, então itens ficam `pr_open` mesmo após o merge (`apps/api/src/routes/webhooks.ts:283-296`). Implementar handler por `scope` + transição `pr_open → published` para estrutura? | PO — GATE 1 da próxima evolução (bloqueia a promessa de "status honesto"). |
| D2 | **Resolvida na parte `archived`** | **Publicação sobrescreve status:** a parte de segurança foi decidida pelo ADR-0012 §2.1.1/§2.1.5 (`archived` = fora do acervo): o publish **não** serializa nem promove item arquivado e recusa hierarquia com pai arquivado (R17/B19/B21). **Segue aberta** a pergunta de produto: o publish deve exigir status aprovado (`in_review`+) ou continua publicando `draft`/`in_review`/`changes_requested` como hoje? O statu quo (publica qualquer status não arquivado) foi mantido para não travar a UI do editor. | PO — fechar a parte restante antes da UI do editor. |
| D3 | Aberta | **Sem rate limiting de aplicação** nas rotas de escrita (contenção só no edge/Cloudflare). | `@infra` — decisão transversal (também em `autenticacao-e-rbac`). |
| D4 | Aberta | Navegação/FAQ/rodapé/categorias não usam `PublishDraftInputSchema`/`expectedVersion`: duas publicações concorrentes são serializadas pelo lock, mas não há CAS por versão. A **edição** concorrente está coberta pelo lock de estado (R16, revalidado dentro da transação); o CAS por versão da publicação segue aberto. | PO — avaliar necessidade de CAS estrutural. |
| O1 | Observação | `publish_requests.content_revision_id`/`page_revision_id` ficam `NULL` no fluxo estrutural; a tabela é compartilhada e o `scope` distingue. | `@arq` — documentado para o @sec não tratar como inconsistência. |

## 10. Histórico

| Data | Status | Evento | Ref |
| :--- | :--- | :--- | :--- |
| 20/12/2026 | implementado | Retro-spec criada pelo `@arq` (Onda 2, lote 2) a partir do código em produção; `risco_efetivo: alto` (auth + PII em auditoria + contrato com o site + rebuild de `faq_items`), ADRs 0012/0004/0002 | `t_f751524f` |
| 20/12/2026 | implementado | `archived` sai da publicação estrutural — não é serializado nem vira `pr_open`, e filho ativo de linha arquivada recusa com `400` (achado W4 do review `webmaster-endpoints-review.md`); R17, B19, B21, D2 e §6 | `t_3fb93341` |
| 20/12/2026 | implementado | Lock de edição estrutural em `pr_open`/`published` — `409 REVISION_LOCKED_STRUCTURE` com revalidação dentro da transação (achado W2 do review `webmaster-endpoints-review.md`); R16, B20, §2.1/§2.3/§6/§8 | `t_1177ad88` |
| 20/12/2026 | implementado | `PUT /settings/:key` não sobrescreve configuração `archived` — `409 SETTING_ARCHIVED` com revalidação dentro da transação e volta explícita `archived → draft` (achado W6 do review `webmaster-endpoints-review.md`); R18, B22, §2.3/§4/§8 | `t_b0a15fee` |
