# Fase 2.5 — Análise, Modelagem de Dados (3FN/BCNF/4FN) e DER do CMS *(v2 — Revisado)*

> **Escopo:** Banco de dados operacional (`SQLite 3.54+` + `Drizzle ORM`) do repositório **`estudemarxismo/cms`**, integrado ao portal estático **`estudemarxismo/site`**.  
> **Rastreabilidade:** Milestone **Fase 2.5 — Análise e Modelagem de Dados** · Issue [`estudemarxismo/cms#28`](https://github.com/estudemarxismo/cms/issues/28) (Análise e DER) → Issue [`estudemarxismo/cms#29`](https://github.com/estudemarxismo/cms/issues/29) (Implementação pós-aprovação).

> [!IMPORTANT]
> **Revisão v2 para aprovação final:** Esta versão incorpora todas as suas 4 decisões, incluindo a avaliação e modelagem completa da separação entre **Páginas (`pages`)** e **Conteúdo Editorial (`content_items`)**, além do sistema de **Page Templates** e **Content Templates**. Nenhuma tabela ou rota foi alterada ainda; após sua aprovação, executaremos a implementação na Issue `#29`.

---

## 1. Diagnóstico do Modelo Atual (*As-Is*)

Atualmente o banco SQLite do CMS possui **5 tabelas** (`users`, `drafts`, `review_comments`, `audit_logs`, `media_assets`). Embora tenha viabilizado o MVP inicial das Fases 1 e 2, ele acumulou **dívidas estruturais** que aumentariam o retrabalho ao avançarmos para os editores de Glossário, Trilhas/Quiz, Linha do Tempo (Fase 2.4), páginas institucionais/templates e Painel do Webmaster (Fase 3):

| Tabela / Estrutura Atual | Problema Estrutural & Violação | Impacto em Evoluções Futuras |
| :--- | :--- | :--- |
| `drafts.payload_json` | **Violação severa de 1FN**: armazena arrays (`autores[]`, `conceitos_chave[]`, `relacionados[]`, `pre_requisitos[]`, `tradutores[]`, `etapas[]` + `quiz.opcoes[]`) e atributos filtráveis em um único blob JSON. | Obriga filtros em memória na API; impede integridade referencial do Grafo do Conhecimento e de Categorias; causa anomalias de atualização ao renomear um autor ou categoria. |
| `drafts` (identidade + revisão + PR juntos) | **Violação de 2FN/3FN**: mistura identidade da obra (`target_type`, `slug`), versão em edição, cache de última edição/revisão (`last_edited_*`, `last_reviewed_at`) e dados de Pull Request (`pr_number`, `pr_url`). | Impede manter a versão publicada separada do novo rascunho; dificulta o **Diff visual** (Fase 3.4); sobrescreve histórico quando uma obra recebe 2º ou 3º PR; não há *optimistic locking* (`version`). |
| `drafts.target_type` | Mistura conteúdo editorial do acervo (`textos`, `analises`, `glossario`, `trilhas`, `timeline`), páginas avulsas e configurações globais do Webmaster (`header`, `footer`, `categories`, `faq`). | Força colunas nullable artificiais e payloads incompatíveis na mesma tabela. |
| `media_assets` | **Violação de 3FN**: `kind` e `extension` dependem transitivamente de `mime_type`. Não rastreia onde o arquivo é usado (`N:N`), nem `sha256` (deduplicação), nem destino público (local VPS vs Cloudflare R2 vs Git). | Risco de arquivar mídia ainda usada em textos ou páginas; ausência de vínculo automático para publicar arquivos junto ao PR. |
| `audit_logs` + histórico editorial | `audit_logs.actor_email` depende transitivamente de `actor_id`. Além disso, a linha do tempo do rascunho faz parsing heurístico de `metadata_json` de logs técnicos. | Acopla trilha de auditoria de segurança com eventos editoriais de negócio. |
| Ausência de cadastros canônicos | Sem tabelas `authors`, `contributors`, `categories`, `sources`, `licenses`, `languages`, `page_templates`, `content_templates`. | Duplicação de nomes/slugs; impossível bloquear exclusão de categoria ainda em uso (Issue `#14`) ou gerenciar templates por página/conteúdo. |
| `client.ts` (`ensureColumnExists`) | Evolução ad-hoc sem tabela de versões (`schema_migrations`), sem `STRICT` e sem índices únicos parciais compatíveis com Soft Delete. | Impossível evoluir constraints, renomear colunas com segurança ou garantir 1 rascunho ativo por obra/página. |

---

## 2. Fronteira Arquitetural: SQLite (CMS) vs. GitHub (`estudemarxismo/site`)

O **Estude Marxismo** segue uma arquitetura **Git-backed híbrida**:

```mermaid
flowchart LR
    UI["Painel Editorial & Webmaster (React 19)"] --> API["API Hono (Node.js 24)"]
    API <--> DB[("SQLite STRICT (Modelo BCNF + 4FN)\nAcervo Indexado + Páginas + Templates + Revisões + Mídia + Webmaster")]
    API <--> SYNC["Indexador / Serializador Zod"]
    SYNC <--> CLONE["Clone Local: estudemarxismo/site"]
    API --> GH["GitHub PR + CI (astro check / vitest)"]
    GH --> CF["Cloudflare Workers (Site Estático)"]
```

- **O GitHub (`estudemarxismo/site`)** permanece a **fonte da verdade pública** do portal estático (`.mdx`, `.json`, páginas e `src/data/*.ts`), garantindo build reproduzível, custo zero de runtime público e histórico Git auditável.
- **O SQLite (`estudemarxismo/cms`)** atua como o **banco relacional operacional completo** do CMS: catálogo sincronizado do acervo, gestão de páginas e templates, revisões isoladas para diff visual e rollback, mídia, RBAC, área do Webmaster, auditoria e backups R2.

---

## 3. Avaliação Arquitetural: Separação `Pages` vs. `Content` e Sistema de Templates

Sua proposta de separar **Páginas (`pages`)** de **Conteúdo Editorial (`content_items`)** e introduzir **`page_templates`** e **`content_templates`** é **altamente recomendada** — na verdade, ela **melhora a normalização (3FN/BCNF)** e elimina dívidas estruturais antes mesmo de existirem:

### 3.1. Por que separar `pages` de `content_items`?

| Dimensão | Conteúdo Editorial (`content_items`) | Páginas (`pages`) |
| :--- | :--- | :--- |
| **Natureza** | Obras e materiais de estudo do acervo (`textos`, `analises`, `glossario`, `trilhas`, `timeline`). | Páginas institucionais, de apoio ou landing pages (`/sobre/`, `/apoie/`, `/estudantes/`, `/privacidade/`, novas páginas sob demanda). |
| **Endereçamento** | Rota derivada deterministicamente de `(content_type, language_code, slug)`. | Rota livre e potencialmente hierárquica (`route_path`, `parent_page_id`), com flag `is_system_page` para proteger páginas obrigatórias. |
| **Domínio & Metadados** | Exige `category_id` (`NOT NULL`), autores canônicos, licença/fonte MIA, entra no **Grafo do Conhecimento**, RSS e busca do acervo. | Exige metadados de **SEO** (`meta_title`, `meta_description`, `og_image_media_id`, `noindex`) e **blocos por slot** do template — não tem categoria marxista nem autor clássico. |
| **Benefício na Normalização** | `content_revisions.category_id` deixa de ser `NULL` condicional e volta a ser `NOT NULL` estrito! | Nenhuma coluna de SEO/rota/hierarquia polui textos clássicos com `NULL`s esparsos. |

### 3.2. Como modelar `page_templates` e `content_templates` em BCNF?

Em vez de uma única tabela `templates` misturando dois domínios com regras incompatíveis, separamos em duas tabelas de domínio dedicadas:

1. **`page_templates` + `page_template_slots`:**
   - Cada template de página mapeia para um componente/layout no `estudemarxismo/site` (ex.: `astro_component_key = 'AboutInstitutionalPage'`, `'SupportCampaignPage'`, `'LandingPage'`).
   - `page_template_slots` define em **1FN/3FN** as regiões editáveis que aquele template aceita (ex.: `hero`, `main_body`, `pix_support_box`, `faq_callout`, `cta_banner`), o tipo de bloco permitido (`rich_text`, `cta`, `card_grid`, `media`, `embed`, `faq_embed`) e o limite de blocos.
   - `page_revisions` referencia obrigatoriamente `page_template_id` (FK → `page_templates.id`) e armazena seus blocos ordenados em `page_revision_blocks` (com `template_slot_id` FK → `page_template_slots.id`). Se uma página trocar de template no futuro, blocos cujo slot não existir no novo template ficam preservados com `template_slot_id = NULL` (órfãos para realocação sem perda de texto!).
2. **`content_templates`:**
   - Cada template de conteúdo vincula-se a um `content_type` específico (`'textos' | 'analises' | 'glossario' | 'trilhas' | 'timeline'`), ex.: um Clássico usando `classic-parallel` vs `classic-reading`, ou uma Trilha usando `track-guided-quiz` vs `track-compact`.
   - Possui índice único parcial `UNIQUE (content_type) WHERE is_default = 1 AND deleted_at IS NULL` garantindo exatamente 1 template padrão por coleção.
   - `content_revisions.content_template_id` (FK opcional → `content_templates.id`; `NULL` = usa o padrão da coleção) + **trigger SQLite** garantindo `content_templates.content_type = content_items.content_type` — **100% de integridade física sem duplicar `content_type` na tabela de revisões (preservando 3FN)!**
   - **Compatibilidade imediata com o `site` atual:** zero quebra! O campo `template` no frontmatter/JSON do `site` será opcional e só serializado quando diferente do padrão.

### 3.3. Como evitar duplicação no Workflow (Revisão, Comentários, Histórico e PRs)?

Comparamos duas opções para conectar `content_revisions` e `page_revisions` ao fluxo editorial:

- **Descartada (Herança multinível `documents → content_items → content_revisions → details`):** obrigaria 4 JOINs até para listar textos e deixaria o Drizzle ORM excessivamente verboso.
- **Adotada (Padrão *Arc* — FKs exclusivas com `CHECK`):** `editorial_reviews`, `review_comments`, `revision_events` e `publish_requests` mantêm duas FKs reais (`content_revision_id` e `page_revision_id`) com restrição `CHECK ((content_revision_id IS NOT NULL) + (page_revision_id IS NOT NULL) = 1)` (ou `<= 1` em `publish_requests` para suportar também PRs de menus/rodapé/categorias/FAQ). Isso garante **integridade referencial física (sem FKs polimórficas soltas)** com hierarquia rasa de no máximo 2 níveis!
- **Bônus nos Menus (`navigation_items`):** um item de cabeçalho ou rodapé pode apontar via FK opcional para `target_page_id` ou `target_content_item_id` (além de `href` livre/externo), permitindo alertar automaticamente o Webmaster caso uma página vinculada a um menu seja arquivada ou mude de rota!

---

## 4. Escolha de Tipos de Dados e Padrões Técnicos no SQLite

O runtime atual executa **SQLite 3.54.1** (e Node.js 24 LTS embarca SQLite 3.49+), oferecendo recursos modernos:

| Dado / Padrão | Tipo SQLite & Constraint | Justificativa Técnica |
| :--- | :--- | :--- |
| **Tabelas** | `STRICT` em todas as tabelas | Elimina a tipagem dinâmica permissiva do SQLite (impede gravar texto em coluna `INTEGER`). |
| **Integridade & Concorrência** | `PRAGMA foreign_keys = ON`, `WAL`, `busy_timeout = 5000`, `ON DELETE RESTRICT` | Reforça o **Soft Delete Universal**: o próprio banco impede `DELETE` físico acidental com referências ativas. |
| **PKs de Entidades** | `TEXT` (**UUID v7**, 36 chars) | Mantém compatibilidade com os IDs `TEXT` atuais, evita enumeração de URLs e, por ser *k-sortable*, reduz fragmentação de B-Tree. |
| **PKs de Domínios Fechados** | `TEXT` natural (`roles.code`, `languages.code`, `licenses.code`, `media_mime_types.mime_type`) | Elimina JOINs para ler códigos legíveis (`'webmaster'`, `'pt-br'`), mantendo integridade referencial total via FK. |
| **Datas / Timestamps** | `TEXT` (ISO 8601 UTC com ms: `YYYY-MM-DDTHH:MM:SS.sssZ`) | Ordenação lexicográfica idêntica à cronológica; compatível com `z.iso.datetime()` do `site`. |
| **Booleanos** | `INTEGER NOT NULL DEFAULT 0 CHECK (col IN (0, 1))` | Padrão nativo compatível com `STRICT` e `{ mode: 'boolean' }` do Drizzle ORM. |
| **Slugs e Rotas** | `TEXT` normalizado + **índice único parcial** `WHERE deleted_at IS NULL` | Garante unicidade estrita entre registros ativos sem conflitar com itens em Soft Delete. |
| **E-mails** | `TEXT COLLATE NOCASE` | Previne duplicidade por caixa no pareamento com Cloudflare Access. |
| **Concorrência de Edição** | `version INTEGER NOT NULL DEFAULT 1` (*Optimistic Locking*) | Evita *lost update* quando duas abas ou dois editores salvam a mesma revisão simultaneamente. |
| **Hashes / SHAs** | `TEXT` (`CHECK (length(sha256) = 64)`) | Deduplicação de uploads, integridade de backups e rastreio de commits Git. |
| **JSON Estruturado (Restrito)** | `TEXT CHECK (json_valid(...))` apenas em casos polimórficos | Restrito a dados de configuração/UI sem consulta relacional por subcampo: `isotype_config_json`, `options_schema_json` / `template_options_json` / `block.config_json`, `checklist_json` e `audit_logs.metadata_json`. |

---

## 5. Análise Formal de Normalização (1FN até 5FN / 6FN)

### 5.1. Até a 3FN (Obrigatória)

- **1FN (Atomicidade e eliminação de grupos repetitivos):** desmontagem integral do antigo `payload_json` em colunas atômicas e tabelas filhas (`revision_authors`, `revision_contributors`, `revision_relations`, `revision_media`, `revision_external_resources`, `revision_study_diagrams`, `revision_study_videos`, `revision_track_steps`, `track_step_quizzes`, `track_quiz_options`, `page_template_slots`, `page_revision_blocks`, `navigation_item_prefixes`, `faq_items`).
- **2FN (Eliminação de dependências parciais):** em todas as tabelas com chave composta (`revision_authors`, `revision_contributors`, `revision_relations`, `revision_media`, `page_revision_media`, `category_highlights`, `navigation_item_prefixes`), todos os atributos não-chave dependem da chave composta inteira.
- **3FN (Eliminação de dependências transitivas):**
  - `roles` (papéis normalizados; as permissões **derivam do papel** e são resolvidas em código por `ROLE_PERMISSIONS` do `@estudemarxismo/shared`, não em tabela);
  - `media_mime_types` (elimina `asset_id -> mime_type -> kind/extension`);
  - `categories`, `licenses`, `sources` (`requires_entry_url` substitui regex hardcoded `isMiaSource()`);
  - `page_template_slots` (o `slot_key` pertence ao template de página, referenciado via `template_slot_id` em `page_revision_blocks`);
  - `publish_requests` separa ciclos de PR/CI das revisões;
  - `historical_period` não é armazenado (derivado de `publication_year`);
  - `audit_logs.actor_email_snapshot` é preservado explicitamente como **fato histórico imutável** do evento (inclusive quando `actor_id IS NULL`).

### 5.2. Avaliação Acima da 3FN (BCNF, 4FN, 5FN e 6FN)

| Forma Normal | Regra Formal | Aplicação no CMS | Vale a pena? | Veredito |
| :--- | :--- | :--- | :--- | :--- |
| **BCNF** *(Boyce-Codd)* | Todo determinante de dependência funcional não trivial deve ser superchave. | Atendida pelas chaves candidatas (`content_items(content_type, language_code, slug)`, `pages(language_code, route_path)`, `authors(slug)`, `categories(slug)`). Em **Quizzes**, evitamos referência circular usando `track_quiz_options.is_correct` + `UNIQUE(quiz_id) WHERE is_correct = 1`. Em **Templates**, separamos `page_templates` e `content_templates` eliminando dependências condicionais. | **Sim — ganho alto, custo zero.** | **ADOTAR** |
| **4FN** *(Quarta Forma Normal)* | Elimina dependências multivaloradas independentes ($A \twoheadrightarrow B$ e $A \twoheadrightarrow C$ na mesma tabela). | Uma obra tem múltiplos `autores`, `tradutores/transcritores`, `conceitos_chave/relacionados`, `mídias` e `recursos` independentes; uma página tem múltiplos `blocos` e `mídias` independentes. Separá-los em tabelas associativas próprias elimina produto cartesiano ($N \times M$). | **Sim — ganho significativo.** | **ADOTAR** |
| **5FN** *(Quinta Forma Normal / PJNF)* | Elimina dependências de junção não triviais em relações N-árias simétricas. | Todas as associações do CMS são binárias (ou binárias com discriminador de tipo, como `relation_type` e `contribution_role`), sem relações ternárias cíclicas. Quebrar `revision_relations` em 4 tabelas físicas separadas apenas por tipo de aresta aumentaria JOINs sem ganho real. | **Não há ganho adicional** em decompor além da 4FN — o modelo já é naturalmente livre de anomalias de junção (5FN-compatível). | **MANTER EM 4FN** |
| **6FN** *(Temporal)* | Decompõe cada atributo mutável em tabela temporal própria `(id, valid_from, valid_to, valor)`. | Complexidade desproporcional para SQLite. O padrão `*_items / pages` + `*_revisions` já entrega versionamento, diff visual e rollback com simplicidade. | **Não — sobre-engenharia.** | **DESCARTAR** |

---

## 6. Diagrama Entidade-Relacionamento (DER — v2)

Para máxima clareza visual, o DER está organizado em uma **Visão Macro** seguida de **5 Visões Detalhadas** cobrindo todas as **47 tabelas** do modelo (5 de Identidade/Auditoria/Operações + 13 de Catálogos/Templates/Núcleo Editorial + 10 de Especializações de Conteúdo + 6 de Páginas & Templates de Página + 13 de Mídia/Revisão/Publicação/Webmaster).

> **Nota (#58):** a tabela `role_permissions` — nunca lida em runtime — foi removida pela migração `0005`; as permissões vivem em `ROLE_PERMISSIONS` (`@estudemarxismo/shared`).
>
> **Nota (#68):** a coluna `users.last_login_at` — nunca lida nem escrita em runtime — foi removida pela migração `0007`. A tabela `backup_runs` **permanece** (reservada à Fase 4.1 / Issue #16, backup do SQLite para o R2): faz parte deste modelo mas ainda não é usada em runtime.

### 6.1. Visão Macro — Mapa dos 7 Domínios

```mermaid
flowchart TB
    subgraph D1["1. Identidade, RBAC & Operações (5)"]
        roles["roles"] --> users["users"]
        users -.-> audit["audit_logs (append-only)"]
        users -.-> backups["backup_runs + schema_migrations"]
    end

    subgraph D2["2. Catálogos Canônicos (7)"]
        langs["languages"]
        cats["categories + highlights"]
        auths["authors / contributors"]
        lics["licenses / sources"]
    end

    subgraph D3["3. Conteúdo Editorial & Templates (16)"]
        ctpl["content_templates"] --> crevs["content_revisions"]
        citems["content_items"] --> crevs
        crevs --> cspecs["Subtipos 1:1 (text, glossary, track+steps+quiz, timeline)"]
        crevs --> crels["Associações 4FN (authors, contributors, relations, resources)"]
    end

    subgraph D4["4. Páginas & Page Templates (6)"]
        ptpl["page_templates / page_template_slots"] --> prevs["page_revisions"]
        pages["pages (route_path, hierarquia)"] --> prevs
        prevs --> pblocks["page_revision_blocks / page_revision_media"]
    end

    subgraph D5["5. Mídia (3)"]
        mimes["media_mime_types"] --> assets["media_assets"]
        crevs --> rmedia["revision_media"]
        assets --> rmedia
        assets --> pblocks
    end

    subgraph D6["6. Revisão, Histórico & Publicação Git (4)"]
        reviews["editorial_reviews / review_comments (Arc FK)"]
        events["revision_events (Linha do Tempo)"]
        pubs["publish_requests (PR + CI)"]
    end

    subgraph D7["7. Área do Webmaster (6)"]
        nav["navigation_menus / navigation_items / prefixes"]
        faq["faq_groups / faq_items"]
        settings["site_settings"]
    end

    users --> citems
    users --> pages
    langs --> citems
    langs --> pages
    cats --> crevs
    lics --> crevs
    auths --> crels
    crevs --> reviews
    prevs --> reviews
    citems --> events
    pages --> events
    crevs --> pubs
    prevs --> pubs
    pages -.-> nav
    citems -.-> nav
    nav -.-> pubs
    faq -.-> pubs
    cats -.-> pubs
```

---

### 6.2. DER 1 — Identidade, RBAC, Auditoria & Operações (5 tabelas)

```mermaid
erDiagram
    roles {
        TEXT code PK "escritor | revisor | webmaster"
        TEXT label "Nome legivel do papel"
        TEXT description "Descricao de escopo"
        INTEGER hierarchy_rank UK "10 | 20 | 30"
        TEXT created_at "ISO-8601 UTC"
    }

    users {
        TEXT id PK "UUIDv7"
        TEXT email UK "COLLATE NOCASE"
        TEXT name "Nome completo"
        TEXT role_code FK "-> roles.code"
        INTEGER is_active "0 | 1"
        TEXT deleted_at "Soft Delete"
        TEXT deleted_by FK "NULL -> users.id"
        TEXT created_at "ISO-8601 UTC"
        TEXT updated_at "ISO-8601 UTC"
    }

    audit_logs {
        TEXT id PK "UUIDv7"
        TEXT actor_id FK "NULL -> users.id"
        TEXT actor_email_snapshot "Email imutavel no evento"
        TEXT action "ex: user.created, page.published"
        TEXT entity_type "user | content_item | page | media | ..."
        TEXT entity_id "ID da entidade afetada"
        TEXT metadata_json "JSON validado"
        TEXT created_at "ISO-8601 UTC"
    }

    backup_runs {
        TEXT id PK "UUIDv7"
        TEXT trigger_type "scheduled | manual"
        TEXT status "running | success | failed"
        TEXT storage_target "local | cloudflare_r2"
        TEXT object_key "Caminho ou chave R2"
        INTEGER size_bytes "NULL | > 0"
        TEXT sha256 "NULL | 64 hex"
        INTEGER is_encrypted "0 | 1"
        TEXT triggered_by FK "NULL -> users.id"
        TEXT error_message "NULL"
        TEXT started_at "ISO-8601 UTC"
        TEXT finished_at "NULL | ISO-8601 UTC"
    }

    schema_migrations {
        TEXT version PK "ex: 0001"
        TEXT name "Descricao da migracao"
        TEXT checksum "SHA-256 do conteúdo da migração"
        TEXT applied_at "ISO-8601 UTC"
    }

    roles ||--o{ users : "classifica"
    users |o--o{ users : "soft_deletou"
    users |o--o{ audit_logs : "registra_evento"
    users |o--o{ backup_runs : "dispara"
```

---

### 6.3. DER 2 — Catálogos Canônicos, Content Templates & Núcleo Editorial (13 tabelas)

```mermaid
erDiagram
    languages {
        TEXT code PK "pt-br | es | en"
        TEXT name "Portugues (Brasil) | ..."
        INTEGER is_default "0 | 1"
        INTEGER is_active "0 | 1"
    }

    categories {
        TEXT id PK "UUIDv7"
        TEXT slug UK "Unico se ativo"
        TEXT code UK "01..06"
        TEXT title "Materialismo Historico"
        TEXT short_title "Materialismo"
        TEXT css_token UK "materialismo | economia | ..."
        TEXT color_hex "#8E1B2B"
        TEXT description "Resumo editorial"
        INTEGER position "Ordem exibicao"
        TEXT deleted_at "Soft Delete"
        TEXT deleted_by FK "NULL -> users.id"
        TEXT created_at "ISO-8601 UTC"
        TEXT updated_at "ISO-8601 UTC"
    }

    category_highlights {
        TEXT category_id PK,FK "-> categories.id"
        TEXT content_item_id PK,FK "-> content_items.id"
        TEXT highlight_kind PK "concept | entry"
        INTEGER position "Ordem na secao da Home"
    }

    authors {
        TEXT id PK "UUIDv7"
        TEXT slug UK "Unico se ativo (ex: karl-marx)"
        TEXT name "Nome canonico"
        TEXT bio_summary "NULL"
        INTEGER birth_year "NULL"
        INTEGER death_year "NULL"
        TEXT profile_content_item_id FK "NULL -> content_items.id"
        TEXT deleted_at "Soft Delete"
        TEXT deleted_by FK "NULL -> users.id"
        TEXT created_at "ISO-8601 UTC"
        TEXT updated_at "ISO-8601 UTC"
    }

    contributors {
        TEXT id PK "UUIDv7"
        TEXT slug UK "Unico se ativo"
        TEXT name "Tradutor / Transcritor / Narrador"
        TEXT notes "NULL"
        TEXT deleted_at "Soft Delete"
        TEXT deleted_by FK "NULL -> users.id"
        TEXT created_at "ISO-8601 UTC"
        TEXT updated_at "ISO-8601 UTC"
    }

    licenses {
        TEXT code PK "Dominio Publico | CC BY-SA 4.0"
        TEXT display_name "Nome completo"
        TEXT spdx_id "NULL | CC-BY-SA-4.0"
        TEXT url "NULL | Link da licenca"
        INTEGER is_active "0 | 1"
    }

    sources {
        TEXT id PK "UUIDv7"
        TEXT slug UK "ex: mia | boitempo | editorial-proprio"
        TEXT name "Marxists Internet Archive"
        TEXT base_url "NULL | https://marxists.org"
        INTEGER requires_entry_url "1 para MIA, 0 demais"
        TEXT deleted_at "Soft Delete"
        TEXT deleted_by FK "NULL -> users.id"
        TEXT created_at "ISO-8601 UTC"
        TEXT updated_at "ISO-8601 UTC"
    }

    content_templates {
        TEXT id PK "UUIDv7"
        TEXT code UK "ex: classic-parallel | track-guided"
        TEXT content_type "textos | analises | glossario | trilhas | timeline"
        TEXT name "Nome legivel do template"
        TEXT description "Quando usar este layout"
        TEXT astro_component_key "Layout/componente no site"
        TEXT preview_thumbnail_media_id FK "NULL -> media_assets.id"
        TEXT options_schema_json "NULL | JSON validado"
        INTEGER is_default "0 | 1 (UK parcial por content_type)"
        INTEGER is_active "0 | 1"
        TEXT deleted_at "Soft Delete"
        TEXT deleted_by FK "NULL -> users.id"
        TEXT created_at "ISO-8601 UTC"
        TEXT updated_at "ISO-8601 UTC"
    }

    content_items {
        TEXT id PK "UUIDv7"
        TEXT content_type "textos | analises | glossario | trilhas | timeline"
        TEXT language_code FK "-> languages.code"
        TEXT slug "Unico por (type,lang,slug) ativo"
        TEXT translation_group_id "NULL | UUID p/ parear idiomas"
        TEXT lifecycle_status "rascunho | publicado | arquivado | excluido"
        TEXT published_revision_id FK "NULL -> content_revisions.id"
        TEXT git_relative_path "NULL | caminho no repo site"
        TEXT created_by FK "-> users.id"
        TEXT deleted_at "Soft Delete"
        TEXT deleted_by FK "NULL -> users.id"
        TEXT created_at "ISO-8601 UTC"
        TEXT updated_at "ISO-8601 UTC"
    }

    content_revisions {
        TEXT id PK "UUIDv7"
        TEXT content_item_id FK "-> content_items.id"
        INTEGER revision_number "1, 2, 3... unico por item"
        TEXT base_revision_id FK "NULL -> content_revisions.id"
        TEXT content_template_id FK "NULL -> content_templates.id"
        TEXT template_options_json "NULL | opcoes do template"
        TEXT workflow_status "draft|in_review|changes_requested|pr_open|published|archived|superseded"
        INTEGER version "Optimistic locking >= 1"
        TEXT title "Titulo da revisao"
        TEXT summary "Resumo editorial"
        TEXT body_mdx "Corpo MDX"
        TEXT category_id FK "NOT NULL -> categories.id"
        TEXT license_code FK "NOT NULL -> licenses.code"
        TEXT source_id FK "NOT NULL -> sources.id"
        TEXT source_url "NULL | URL especifica na fonte"
        INTEGER copyright_reviewed "0 | 1"
        TEXT fonte_origem "NULL | mia | autoral | outro (#52)"
        INTEGER obra_terceiros "0 | 1 (#52; true -> tipo guia)"
        TEXT copyright_reviewed_by FK "NULL -> users.id (#52)"
        TEXT copyright_reviewed_at "NULL | ISO-8601 UTC (#52)"
        TEXT created_by FK "-> users.id"
        TEXT last_edited_by FK "NULL -> users.id"
        TEXT last_edited_at "NULL | ISO-8601 UTC"
        TEXT deleted_at "Soft Delete"
        TEXT deleted_by FK "NULL -> users.id"
        TEXT created_at "ISO-8601 UTC"
        TEXT updated_at "ISO-8601 UTC"
    }

    revision_authors {
        TEXT revision_id PK,FK "-> content_revisions.id"
        TEXT author_id PK,FK "-> authors.id"
        INTEGER position "Ordem de exibicao (0,1,2...)"
    }

    revision_contributors {
        TEXT revision_id PK,FK "-> content_revisions.id"
        TEXT contributor_id PK,FK "-> contributors.id"
        TEXT contribution_role PK "translator | mia_transcriber | narrator"
        INTEGER position "Ordem"
    }

    revision_relations {
        TEXT source_revision_id PK,FK "-> content_revisions.id"
        TEXT target_content_item_id PK,FK "-> content_items.id"
        TEXT relation_type PK "prerequisite | next_topic | key_concept | related"
        INTEGER position "Ordem"
    }

    languages ||--o{ content_items : "idioma_de"
    content_items ||--|{ content_revisions : "possui_revisoes"
    content_revisions |o--o{ content_revisions : "deriva_de"
    content_templates |o--o{ content_revisions : "define_layout"
    categories ||--o{ content_revisions : "categoriza"
    categories ||--o{ category_highlights : "destaca_na_home"
    content_items ||--o{ category_highlights : "destacado_em"
    licenses ||--o{ content_revisions : "licencia"
    sources ||--o{ content_revisions : "proveniencia_de"
    content_revisions ||--o{ revision_authors : "tem_autores"
    authors ||--o{ revision_authors : "assina"
    content_items |o--o| authors : "perfil_biografico"
    content_revisions ||--o{ revision_contributors : "tem_colaboradores"
    contributors ||--o{ revision_contributors : "colabora_em"
    content_revisions ||--o{ revision_relations : "origina_aresta"
    content_items ||--o{ revision_relations : "destino_no_grafo"
```

---

### 6.4. DER 3 — Especializações de Conteúdo Editorial (10 tabelas)

```mermaid
erDiagram
    content_revisions {
        TEXT id PK "UUIDv7"
        TEXT content_item_id FK
        TEXT title
    }

    content_items {
        TEXT id PK "UUIDv7"
        TEXT content_type
        TEXT slug
    }

    media_assets {
        TEXT id PK "UUIDv7"
        TEXT filename
    }

    revision_text_details {
        TEXT revision_id PK,FK "1:1 -> content_revisions.id"
        TEXT analysis_kind "NULL | guia | dossie | biografia | ensaio"
        TEXT short_title "NULL"
        INTEGER publication_year "1700..2100"
        TEXT reading_level "iniciante | intermediario | avancado"
        INTEGER reading_time_min "> 0"
        TEXT audio_media_id FK "NULL -> media_assets.id"
        TEXT audio_external_url "NULL"
        TEXT audio_duration_label "NULL"
        INTEGER highlight_in_timeline "0 | 1 (Issue site#28)"
    }

    revision_external_resources {
        TEXT id PK "UUIDv7"
        TEXT revision_id FK "-> revision_text_details.revision_id"
        TEXT resource_kind "Podcast | Aula | Acervo"
        TEXT title "Titulo do recurso"
        TEXT source_name "Veiculo ou instituicao"
        TEXT description "Descricao"
        TEXT href "URL http(s)"
        TEXT duration_label "NULL"
        INTEGER position "Ordem"
    }

    revision_study_diagrams {
        TEXT id PK "UUIDv7"
        TEXT revision_id FK "-> revision_text_details.revision_id"
        TEXT diagram_slug "Slug identificador"
        TEXT title "Titulo do diagrama"
        TEXT diagram_kind "dmd | jornada"
        INTEGER position "Ordem"
    }

    revision_study_videos {
        TEXT id PK "UUIDv7"
        TEXT revision_id FK "-> revision_text_details.revision_id"
        TEXT video_slug "Slug identificador"
        TEXT provider "youtube | vimeo"
        TEXT external_video_id "ID do video"
        TEXT title "Titulo"
        TEXT speaker_name "Palestrante"
        TEXT duration_label "Duracao"
        TEXT summary "Resumo"
        INTEGER position "Ordem"
    }

    revision_glossary_details {
        TEXT revision_id PK,FK "1:1 -> content_revisions.id"
        TEXT short_definition "Definicao curta (card/tooltip)"
        TEXT reading_level "iniciante | intermediario | avancado"
        INTEGER reading_time_min "> 0"
    }

    revision_track_details {
        TEXT revision_id PK,FK "1:1 -> content_revisions.id"
        TEXT profile_code "total-iniciante | pouco-tempo | intermediario | avancado"
        TEXT suggested_pace "ex: 15 min/dia"
        INTEGER total_time_min "> 0"
    }

    revision_track_steps {
        TEXT id PK "UUIDv7"
        TEXT revision_id FK "-> revision_track_details.revision_id"
        INTEGER step_order "1, 2, 3... unico na trilha"
        TEXT title "Titulo da etapa"
        TEXT target_content_item_id FK "-> content_items.id"
        INTEGER estimated_time_min "> 0"
        TEXT objective "Objetivo pedagogico"
        TEXT reflection_question "NULL | Pergunta aberta"
    }

    track_step_quizzes {
        TEXT id PK "UUIDv7"
        TEXT track_step_id FK "-> revision_track_steps.id"
        INTEGER position "Permite 1..N perguntas por etapa"
        TEXT question "Enunciado"
        TEXT explanation "Feedback explicativo"
    }

    track_quiz_options {
        TEXT id PK "UUIDv7"
        TEXT quiz_id FK "-> track_step_quizzes.id"
        INTEGER option_order "0, 1, 2, 3..."
        TEXT option_text "Texto da alternativa"
        INTEGER is_correct "0 | 1 (UK parcial = 1 por quiz)"
    }

    revision_timeline_details {
        TEXT revision_id PK,FK "1:1 -> content_revisions.id"
        INTEGER start_year "1700..2100"
        INTEGER end_year "NULL | >= start_year"
        TEXT short_title "NULL"
        TEXT subtitle "NULL"
        TEXT publication_place "NULL"
        TEXT featured_concept "NULL"
        TEXT impact_summary "NULL"
        TEXT temporal_track "teorico | historico"
        TEXT isotype_variant "NULL | workday | polarity | sequence"
        TEXT isotype_config_json "NULL | JSON validado"
    }

    content_revisions ||--o| revision_text_details : "detalha_texto_analise"
    media_assets |o--o{ revision_text_details : "audio_narracao"
    revision_text_details ||--o{ revision_external_resources : "indica_recursos"
    revision_text_details ||--o{ revision_study_diagrams : "anexa_diagramas"
    revision_text_details ||--o{ revision_study_videos : "anexa_videos"
    content_revisions ||--o| revision_glossary_details : "detalha_verbete"
    content_revisions ||--o| revision_track_details : "detalha_trilha"
    revision_track_details ||--|{ revision_track_steps : "composta_por"
    content_items ||--o{ revision_track_steps : "referenciado_na_etapa"
    revision_track_steps ||--o{ track_step_quizzes : "contem_quiz"
    track_step_quizzes ||--|{ track_quiz_options : "possui_opcoes"
    content_revisions ||--o| revision_timeline_details : "detalha_marco"
```

---

### 6.5. DER 4 — Páginas & Page Templates (6 tabelas)

```mermaid
erDiagram
    languages {
        TEXT code PK "pt-br | es | en"
    }

    users {
        TEXT id PK "UUIDv7"
    }

    media_assets {
        TEXT id PK "UUIDv7"
    }

    page_templates {
        TEXT id PK "UUIDv7"
        TEXT code UK "ex: institutional-prose | support-campaign | landing"
        TEXT name "Nome legivel do template"
        TEXT description "Finalidade e estrutura visual"
        TEXT astro_component_key "Layout/pagina Astro no site"
        TEXT preview_thumbnail_media_id FK "NULL -> media_assets.id"
        TEXT options_schema_json "NULL | JSON validado"
        INTEGER is_default "0 | 1 (UK parcial = 1)"
        INTEGER is_active "0 | 1"
        TEXT deleted_at "Soft Delete"
        TEXT deleted_by FK "NULL -> users.id"
        TEXT created_at "ISO-8601 UTC"
        TEXT updated_at "ISO-8601 UTC"
    }

    page_template_slots {
        TEXT id PK "UUIDv7"
        TEXT page_template_id FK "-> page_templates.id"
        TEXT slot_key "ex: hero | main_body | support_cards | cta_footer"
        TEXT label "Nome exibido no editor"
        TEXT allowed_block_kind "rich_text | cta | card_grid | media | embed | faq_embed"
        INTEGER is_required "0 | 1"
        INTEGER max_blocks "NULL (ilimitado) | > 0"
        INTEGER position "Ordem no editor"
    }

    pages {
        TEXT id PK "UUIDv7"
        TEXT language_code FK "-> languages.code"
        TEXT slug "ex: sobre, apoie, guia-do-estudante"
        TEXT route_path "Unico por (lang, route_path) ativo ex: /sobre/"
        TEXT parent_page_id FK "NULL -> pages.id (hierarquia)"
        TEXT translation_group_id "NULL | UUID p/ parear idiomas"
        INTEGER is_system_page "0 | 1 (protege paginas essenciais)"
        TEXT lifecycle_status "rascunho | publicado | arquivado | excluido"
        TEXT published_revision_id FK "NULL -> page_revisions.id"
        TEXT git_relative_path "NULL | caminho no repo site"
        TEXT created_by FK "-> users.id"
        TEXT deleted_at "Soft Delete"
        TEXT deleted_by FK "NULL -> users.id"
        TEXT created_at "ISO-8601 UTC"
        TEXT updated_at "ISO-8601 UTC"
    }

    page_revisions {
        TEXT id PK "UUIDv7"
        TEXT page_id FK "-> pages.id"
        INTEGER revision_number "1, 2, 3... unico por pagina"
        TEXT base_revision_id FK "NULL -> page_revisions.id"
        TEXT page_template_id FK "NOT NULL -> page_templates.id"
        TEXT template_options_json "NULL | opcoes do template"
        TEXT workflow_status "draft|in_review|changes_requested|pr_open|published|archived|superseded"
        INTEGER version "Optimistic locking >= 1"
        TEXT title "Titulo principal (H1)"
        TEXT subtitle "NULL | Subtitulo/lead"
        TEXT body_mdx "Corpo principal MDX"
        TEXT meta_title "NULL | SEO title"
        TEXT meta_description "NULL | SEO description"
        TEXT og_image_media_id FK "NULL -> media_assets.id"
        INTEGER noindex "0 | 1"
        TEXT created_by FK "-> users.id"
        TEXT last_edited_by FK "NULL -> users.id"
        TEXT last_edited_at "NULL | ISO-8601 UTC"
        TEXT deleted_at "Soft Delete"
        TEXT deleted_by FK "NULL -> users.id"
        TEXT created_at "ISO-8601 UTC"
        TEXT updated_at "ISO-8601 UTC"
    }

    page_revision_blocks {
        TEXT id PK "UUIDv7"
        TEXT page_revision_id FK "-> page_revisions.id"
        TEXT template_slot_id FK "NULL -> page_template_slots.id"
        TEXT block_kind "rich_text | cta | card_grid | media | embed | faq_embed"
        TEXT title "NULL | Titulo do bloco"
        TEXT body_mdx "Conteudo textual/MDX do bloco"
        TEXT media_asset_id FK "NULL -> media_assets.id"
        TEXT cta_label "NULL"
        TEXT cta_href "NULL"
        TEXT config_json "NULL | JSON validado"
        INTEGER position "Ordem dentro do slot"
        INTEGER is_visible "0 | 1"
    }

    page_revision_media {
        TEXT page_revision_id PK,FK "-> page_revisions.id"
        TEXT media_asset_id PK,FK "-> media_assets.id"
        TEXT usage_role PK "inline_mdx | hero | og_image | block_media"
        INTEGER position "Ordem"
        TEXT custom_alt_text "NULL"
    }

    languages ||--o{ pages : "idioma_de"
    users ||--o{ pages : "cria_pagina"
    pages |o--o{ pages : "pagina_pai"
    pages ||--|{ page_revisions : "possui_revisoes"
    page_revisions |o--o{ page_revisions : "deriva_de"
    page_templates ||--o{ page_template_slots : "define_slots"
    page_templates ||--o{ page_revisions : "aplica_template"
    media_assets |o--o{ page_templates : "miniatura"
    media_assets |o--o{ page_revisions : "imagem_og"
    page_revisions ||--o{ page_revision_blocks : "composta_por_blocos"
    page_template_slots |o--o{ page_revision_blocks : "aloca_no_slot"
    media_assets |o--o{ page_revision_blocks : "midia_do_bloco"
    page_revisions ||--o{ page_revision_media : "usa_midia"
    media_assets ||--o{ page_revision_media : "referenciada_em"
```

---

### 6.6. DER 5 — Mídia, Revisão, Linha do Tempo, Publicação Git & Área do Webmaster (13 tabelas)

```mermaid
erDiagram
    users {
        TEXT id PK "UUIDv7"
    }

    content_items {
        TEXT id PK "UUIDv7"
    }

    content_revisions {
        TEXT id PK "UUIDv7"
    }

    pages {
        TEXT id PK "UUIDv7"
    }

    page_revisions {
        TEXT id PK "UUIDv7"
    }

    media_mime_types {
        TEXT mime_type PK "ex: image/webp, application/pdf"
        TEXT kind "image | gif | audio | video | document"
        TEXT default_extension "webp | pdf | mp4 | ..."
        INTEGER max_size_bytes "> 0"
        INTEGER is_active "0 | 1"
    }

    media_assets {
        TEXT id PK "UUIDv7"
        TEXT sha256 "64 hex (deduplicacao)"
        TEXT filename UK "Unico se ativo"
        TEXT original_name "Nome original"
        TEXT mime_type FK "-> media_mime_types.mime_type"
        INTEGER size_bytes "> 0"
        INTEGER width_px "NULL"
        INTEGER height_px "NULL"
        INTEGER duration_sec "NULL"
        TEXT default_alt_text "Texto alternativo padrao"
        TEXT storage_provider "local | cloudflare_r2 | git_public"
        TEXT storage_key "Caminho/chave no storage"
        TEXT public_url "NULL | URL publica"
        TEXT uploaded_by FK "-> users.id"
        TEXT deleted_at "Soft Delete"
        TEXT deleted_by FK "NULL -> users.id"
        TEXT created_at "ISO-8601 UTC"
        TEXT updated_at "ISO-8601 UTC"
    }

    revision_media {
        TEXT revision_id PK,FK "-> content_revisions.id"
        TEXT media_asset_id PK,FK "-> media_assets.id"
        TEXT usage_role PK "inline_mdx | cover | audio_narration | attachment"
        INTEGER position "Ordem"
        TEXT custom_alt_text "NULL | sobrescreve alt padrao"
    }

    editorial_reviews {
        TEXT id PK "UUIDv7"
        TEXT content_revision_id FK "NULL -> content_revisions.id (XOR)"
        TEXT page_revision_id FK "NULL -> page_revisions.id (XOR)"
        TEXT reviewer_id FK "-> users.id (autor, so no papel webmaster se self-review)"
        TEXT decision "approved | changes_requested | commented"
        TEXT summary_note "Motivo da recusa ou parecer (obrigatorio se is_self_review)"
        TEXT is_self_review "0 | 1 | ADR-0004: revisor == autor, so webmaster"
        TEXT checklist_json "NULL | JSON validado"
        TEXT deleted_at "Soft Delete"
        TEXT deleted_by FK "NULL -> users.id"
        TEXT created_at "ISO-8601 UTC"
    }

    review_comments {
        TEXT id PK "UUIDv7"
        TEXT content_revision_id FK "NULL -> content_revisions.id (XOR)"
        TEXT page_revision_id FK "NULL -> page_revisions.id (XOR)"
        TEXT review_id FK "NULL -> editorial_reviews.id"
        TEXT parent_comment_id FK "NULL -> review_comments.id"
        TEXT author_id FK "-> users.id"
        TEXT field_path "NULL | campo no diff"
        TEXT body "Texto do comentario"
        TEXT resolved_at "NULL | ISO-8601 UTC"
        TEXT resolved_by FK "NULL -> users.id"
        TEXT deleted_at "Soft Delete"
        TEXT deleted_by FK "NULL -> users.id"
        TEXT created_at "ISO-8601 UTC"
        TEXT updated_at "ISO-8601 UTC"
    }

    revision_events {
        TEXT id PK "UUIDv7"
        TEXT content_item_id FK "NULL -> content_items.id (XOR)"
        TEXT page_id FK "NULL -> pages.id (XOR)"
        TEXT content_revision_id FK "NULL -> content_revisions.id"
        TEXT page_revision_id FK "NULL -> page_revisions.id"
        TEXT actor_id FK "-> users.id"
        TEXT event_type "created|edited|submitted|changes_requested|self_reviewed|approved|pr_opened|published|archived|soft_deleted|restored"
        TEXT from_status "NULL"
        TEXT to_status "NULL"
        TEXT note "NULL"
        TEXT created_at "ISO-8601 UTC"
    }

    publish_requests {
        TEXT id PK "UUIDv7"
        TEXT scope "content | page | navigation | footer | categories | faq"
        TEXT content_revision_id FK "NULL -> content_revisions.id"
        TEXT page_revision_id FK "NULL -> page_revisions.id"
        TEXT requested_by FK "-> users.id (== reviewer se autopublicacao)"
        TEXT is_self_published "0 | 1 | ADR-0004: publisher == reviewer"
        TEXT branch_name "editorial/... ou webmaster/..."
        TEXT commit_sha "NULL | 40 hex (sha1) ou 64 hex (sha256)"
        INTEGER pr_number "NULL"
        TEXT pr_url "NULL"
        TEXT pr_status "pending | open | merged | closed | failed"
        TEXT ci_status "unknown | queued | in_progress | success | failure"
        TEXT error_message "NULL"
        TEXT merged_at "NULL | ISO-8601 UTC"
        TEXT created_at "ISO-8601 UTC"
        TEXT updated_at "ISO-8601 UTC"
    }

    navigation_menus {
        TEXT id PK "UUIDv7"
        TEXT code UK "header_main | header_cta | footer_columns"
        TEXT title "Nome do menu"
        TEXT description "NULL"
        TEXT deleted_at "Soft Delete"
        TEXT deleted_by FK "NULL -> users.id"
        TEXT created_at "ISO-8601 UTC"
        TEXT updated_at "ISO-8601 UTC"
    }

    navigation_items {
        TEXT id PK "UUIDv7"
        TEXT menu_id FK "-> navigation_menus.id"
        TEXT parent_id FK "NULL -> navigation_items.id"
        TEXT item_kind "link | group | cta"
        TEXT label "Rotulo visivel"
        TEXT href "NULL se group ou derivado"
        TEXT target_page_id FK "NULL -> pages.id"
        TEXT target_content_item_id FK "NULL -> content_items.id"
        INTEGER is_external "0 | 1"
        INTEGER open_in_new_tab "0 | 1"
        INTEGER position "Ordem"
        INTEGER is_visible "0 | 1"
        TEXT deleted_at "Soft Delete"
        TEXT deleted_by FK "NULL -> users.id"
        TEXT created_at "ISO-8601 UTC"
        TEXT updated_at "ISO-8601 UTC"
    }

    navigation_item_prefixes {
        TEXT navigation_item_id PK,FK "-> navigation_items.id"
        TEXT path_prefix PK "ex: /textos/, /classicos/"
    }

    faq_groups {
        TEXT id PK "UUIDv7"
        TEXT slug UK "Unico se ativo"
        TEXT eyebrow "01 // Primeiros Passos"
        TEXT title "Titulo do grupo"
        INTEGER position "Ordem"
        TEXT deleted_at "Soft Delete"
        TEXT deleted_by FK "NULL -> users.id"
        TEXT created_at "ISO-8601 UTC"
        TEXT updated_at "ISO-8601 UTC"
    }

    faq_items {
        TEXT id PK "UUIDv7"
        TEXT group_id FK "-> faq_groups.id"
        TEXT question "Pergunta"
        TEXT answer "Resposta"
        TEXT link_label "NULL"
        TEXT link_href "NULL"
        INTEGER position "Ordem"
        INTEGER is_published "0 | 1"
        TEXT deleted_at "Soft Delete"
        TEXT deleted_by FK "NULL -> users.id"
        TEXT created_at "ISO-8601 UTC"
        TEXT updated_at "ISO-8601 UTC"
    }

    site_settings {
        TEXT key PK "ex: footer.brand_description"
        TEXT group_code "brand | footer_legal | seo | maintenance"
        TEXT value_type "string | text | url | boolean | json"
        TEXT value_text "Valor configurado"
        TEXT description "Ajuda no painel"
        TEXT updated_by FK "NULL -> users.id"
        TEXT updated_at "ISO-8601 UTC"
    }

    media_mime_types ||--o{ media_assets : "tipifica"
    users ||--o{ media_assets : "enviou"
    content_revisions ||--o{ revision_media : "usa_midia"
    media_assets ||--o{ revision_media : "referenciada_em"
    content_revisions |o--o{ editorial_reviews : "parecer_conteudo"
    page_revisions |o--o{ editorial_reviews : "parecer_pagina"
    users ||--o{ editorial_reviews : "revisa"
    content_revisions |o--o{ review_comments : "comenta_conteudo"
    page_revisions |o--o{ review_comments : "comenta_pagina"
    editorial_reviews |o--o{ review_comments : "agrupa"
    review_comments |o--o{ review_comments : "responde"
    users ||--o{ review_comments : "comenta"
    content_items |o--o{ revision_events : "historico_conteudo"
    pages |o--o{ revision_events : "historico_pagina"
    users ||--o{ revision_events : "executa"
    content_revisions |o--o{ publish_requests : "pr_conteudo"
    page_revisions |o--o{ publish_requests : "pr_pagina"
    users ||--o{ publish_requests : "publica"
    navigation_menus ||--o{ navigation_items : "contem"
    navigation_items |o--o{ navigation_items : "submenu_ou_coluna"
    pages |o--o{ navigation_items : "destino_pagina"
    content_items |o--o{ navigation_items : "destino_conteudo"
    navigation_items ||--o{ navigation_item_prefixes : "destaca_rota"
    faq_groups ||--o{ faq_items : "agrupa_perguntas"
    users |o--o{ site_settings : "atualiza"
```

> **Nota — ADR-0012 (`workflow_status` por linha nos itens estruturais, 19/12/2026, Aprovado):** as tabelas estruturais da Área do Webmaster (`navigation_items`, `faq_groups`, `faq_items`, `site_settings`) ganharam a coluna `workflow_status` (enum editorial canônico) com transições por linha + auditoria em `audit_logs` (migração `0010`; `faq_items.is_published` removida). Detalhamento completo em `docs/adr/adr-0012-workflow-status-por-linha-itens-estruturais.md`.

---

## 7. Índices Estratégicos, Triggers e Invariantes de Integridade

1. **Unicidade de conteúdo e páginas ativas por idioma (compatível com Soft Delete):**

   ```sql
   CREATE UNIQUE INDEX uq_content_items_active_slug
     ON content_items (content_type, language_code, slug)
     WHERE deleted_at IS NULL;

   CREATE UNIQUE INDEX uq_pages_active_route
     ON pages (language_code, route_path)
     WHERE deleted_at IS NULL;
   ```

2. **Exatamente 1 revisão ativa aberta por obra e por página (Decisão #1 aprovada):**

   ```sql
   CREATE UNIQUE INDEX uq_content_revisions_one_open
     ON content_revisions (content_item_id)
     WHERE workflow_status IN ('draft', 'in_review', 'changes_requested', 'pr_open')
       AND deleted_at IS NULL;

   CREATE UNIQUE INDEX uq_page_revisions_one_open
     ON page_revisions (page_id)
     WHERE workflow_status IN ('draft', 'in_review', 'changes_requested', 'pr_open')
       AND deleted_at IS NULL;
   ```

3. **Integridade de Templates (BCNF):**

   ```sql
   CREATE UNIQUE INDEX uq_content_templates_default_per_type
     ON content_templates (content_type)
     WHERE is_default = 1 AND deleted_at IS NULL;

   CREATE UNIQUE INDEX uq_page_templates_single_default
     ON page_templates (is_default)
     WHERE is_default = 1 AND deleted_at IS NULL;

   CREATE UNIQUE INDEX uq_page_template_slots_key
     ON page_template_slots (page_template_id, slot_key);
   ```

   - **Trigger `trg_content_revisions_template_match`:** bloqueia `INSERT`/`UPDATE` em `content_revisions` se `content_template_id` pertencer a um `content_type` diferente de `content_items.content_type`.
4. **Integridade de Quiz e Grafo (BCNF):**

   ```sql
   CREATE UNIQUE INDEX uq_quiz_one_correct_option
     ON track_quiz_options (quiz_id)
     WHERE is_correct = 1;

   CREATE UNIQUE INDEX uq_revision_single_next_topic
     ON revision_relations (source_revision_id)
     WHERE relation_type = 'next_topic';
   ```

5. **Padrão Arc (FKs exclusivas) no Workflow:**
   - Em `editorial_reviews` e `review_comments`: `CHECK ((content_revision_id IS NOT NULL) + (page_revision_id IS NOT NULL) = 1)`.
   - Em `revision_events`: `CHECK ((content_item_id IS NOT NULL) + (page_id IS NOT NULL) = 1)`.
   - Em `publish_requests`: `CHECK ((content_revision_id IS NOT NULL) + (page_revision_id IS NOT NULL) <= 1)`.
   - Em `navigation_items`: `CHECK ((target_page_id IS NOT NULL) + (target_content_item_id IS NOT NULL) <= 1)`.
6. **Índices de consulta de alta frequência:**
   - `idx_content_revisions_workflow` em `(workflow_status, updated_at DESC) WHERE deleted_at IS NULL`
   - `idx_page_revisions_workflow` em `(workflow_status, updated_at DESC) WHERE deleted_at IS NULL`
   - `idx_revision_events_content_timeline` em `(content_item_id, created_at DESC)` e `idx_revision_events_page_timeline` em `(page_id, created_at DESC)`
   - `idx_revision_relations_target` em `(target_content_item_id, relation_type)`
   - `idx_revision_media_asset` em `(media_asset_id)` e `idx_page_revision_media_asset` em `(media_asset_id)`

---

## 8. Estratégia de Migração Segura (Issue `#29`)

1. **Motor de Migrações Versionadas (`schema_migrations`):** substitui `ensureColumnExists` por migrações SQL versionadas com checksum e execução transacional.
2. **Seed de Catálogos e Templates Iniciais:** popula `roles`, `languages`, `licenses`, `sources`, `media_mime_types`, templates padrão em `content_templates` (1 padrão por coleção) e `page_templates` (`institutional-prose`, `support-campaign`, `landing-modular`).
3. **Backfill Automático de Bancos Legados (Zero Data Loss):** converte automaticamente registros existentes de `users`, `drafts`, `review_comments`, `audit_logs` e `media_assets` para o novo esquema sem perda de histórico.
4. **Indexador do Acervo Git (`SiteCatalogSync`):** popula `categories`, `authors`, `contributors`, `content_items`/`content_revisions` (`published`) e `pages`/`page_revisions` iniciais a partir do clone local de `estudemarxismo/site`.
5. **Compatibilidade da API:** na Issue `#29`, mantemos os contratos da UI atual funcionando perfeitamente enquanto expomos os novos recursos relacionais (catálogo de autores/categorias/templates, páginas, histórico estruturado e soft delete unificado).

---

## 9. Registro das Decisões Consolidadas

| # | Ponto de Decisão | Status |
| :---: | :--- | :--- |
| **1** | Limite de 1 rascunho/revisão ativa por conteúdo (e por página) | **Aprovado** (`uq_content_revisions_one_open` e `uq_page_revisions_one_open`) |
| **2** | Separar `Pages` de `Content` + introduzir `page_templates` (com slots/blocos) e `content_templates` | **Incorporado nesta v2** (DER 2 + DER 4 + Arc FK no DER 5) — *aguardando seu "OK" final no DER v2* |
| **3** | Área do Webmaster (Cabeçalho, Rodapé, Categorias, FAQ) com edição direta normalizada + PR | **Aprovado** |
| **4** | Suporte nativo multi-provedor em `media_assets` (`local`, `cloudflare_r2`, `git_public`, `sha256`) | **Aprovado** |
| **5** | Domínio do Webmaster no workflow editorial: fluxo de 2 alvos para **todos** os papéis + **autopublicação auditada** do Webmaster (self-review registrado no `audit_log`) | **Aprovado** (ver **ADR-0004**) |
| **6** | `workflow_status` por linha nos itens estruturais (`navigation_items`, `faq_groups`, `faq_items`, `site_settings`): enum editorial canônico espelhado, transições por linha + auditoria em `audit_logs` | **Aprovado** (ver **ADR-0012**) |

> **Nota de decisão — ADR-0004 (domínio Webmaster no workflow editorial, 16/12/2026):** o Webmaster **submete via PR como os demais papéis**; a única exceção é a **autopublicação após revisão própria registrada no `audit_log`** (*4-olhos documentado*). Reflexos nas 4 tabelas do workflow (§6.6): `editorial_reviews` ganha **`is_self_review`** (`CHECK IN (0,1)`; `reviewer_id` = autor **só** quando `roles.code = 'webmaster'`; `summary_note` obrigatório no self-review); `review_comments` admite comentários de self-review; `revision_events.event_type` ganha o valor **`self_reviewed`**; `publish_requests` ganha **`is_self_published`** (torna explícito `publisher == reviewer`). Corolário: `audit_logs` registra `editorial.self_review` e `<entity>.published`. A máquina de estados (`#39`) bloqueia publicar sem revisão registrada. **Detalhamento completo no `docs/adr/adr-0004-dominio-webmaster-workflow-editorial.md`.**
