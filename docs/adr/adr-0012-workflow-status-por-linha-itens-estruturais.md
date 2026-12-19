# ADR-0012 — `workflow_status` por linha nos itens estruturais (navigation_items, faq_groups, faq_items, site_settings)

- **Status:** Proposto
- **Data:** 19/12/2026
- **Aprovação:** — (pendente de ratificação final do **texto** deste ADR pelo dono; a **direção (a)** já foi ratificada pelo dono em 19/12/2026 — ver §7)
- **Card Kanban:** `t_3be3e5a9` (tenant `estudemarxismo`)
- **Issues relacionadas:** CMS `#51` (Fase 3.0 — CRUD + auditoria + workflow das tabelas normalizadas); CMS `#12`/`#13`/`#14` (Fase 3 — editores do Webmaster; serialização/publish via PR — **fora do escopo deste ADR**); CMS `#39` (máquina de estados inviolável); CMS `#37` (governance/auditoria)
- **Autores:** `@tl` (Tech Lead), a partir do recon de `@be` no card `t_d8d784a7` (evidências linha-a-linha) e da decisão do dono (19/12/2026)
- **Relacionados:** `adr-0004-dominio-webmaster-workflow-editorial.md` (**Aprovado** — **não** é superseded; ver §2.2), `adr-0002-transacoes-atomicas-escrita.md`, `adr-0010-publicacao-concorrencia.md`
- **Supersedes:** —

---

## 1. Contexto

A issue **#51** (Fase 3.0) pede CRUD + auditoria + *"workflow igual ao dos conteúdos (rascunho → revisão → publicado)"* para quatro tabelas normalizadas da Área do Webmaster: `navigation_items`, `faq_groups`, `faq_items` e `site_settings`. O pedido "travou" porque a palavra **workflow** colide aparentemente com uma decisão **já aprovada**.

### 1.1. Fatos verificados (evidência `path:line`)

| Fato | Evidência |
| :--- | :--- |
| As 4 tabelas **não têm** coluna de status editorial (`faq_items` só tem `is_published BOOLEAN`; o resto, apenas soft-delete) | `apps/api/src/db/schema.ts` L730–803 |
| O enum/máquina de estados editorial canônico vive em `content_revisions.workflow_status` e `page_revisions.workflow_status` | `apps/api/src/db/schema.ts` L263 (`content_revisions`), L563 (`page_revisions`) |
| O enum canônico é `draft → in_review → changes_requested → pr_open → published → archived` | `@estudemarxismo/shared` — `EDITORIAL_STATUSES` (repositório `estudemarxismo/schemas`, `src/roles.ts` L17–26) |
| A **máquina de transições** (fonte única de verdade, #39) é `ALLOWED_STATUS_TRANSITIONS` | `apps/api/src/services/editorial-workflow.ts` L27–35 — consumida por `drafts`, `publish` e `pages` |
| `revision_events` (histórico editorial) é keyed por **Arc FK**: `content_item_id` **XOR** `page_id` (`CHECK … = 1`); `editorial_reviews`/`review_comments`/`publish_requests` seguem o mesmo padrão | `apps/api/src/db/schema.ts` L678–692; `docs/modelagem-dados-der.md` §7.5 (L999–1003) |
| `audit_logs` é a trilha append-only **genérica** (qualquer entidade): `action` + `entity_type` + `entity_id` + `metadata_json` — **imutável** por trigger | `apps/api/src/db/schema.ts` L51–60; migração `0006_immutable_audit_tables.ts` |
| O `/api/drafts` **hoje** encaminha alvos Webmaster (`header\|footer\|navigation\|categories\|faq`) para `pages`+`page_revisions` (template `webmaster-config`, `templateOptionsJson={webmasterArea,payload}`) — a estrutura do site é guardada como **payload de revisão de página**, não nas tabelas normalizadas | `apps/api/src/routes/drafts.ts` L406–541 |
| `publish.ts` ainda rejeita `kind !== 'content'` — **não existe** caminho de serialização para o site a partir de página/Webmaster | `apps/api/src/routes/publish.ts` L892 |
| Já há **precedente** de auditoria de estrutura em `audit_logs`: o toggle de manutenção grava `site_settings` + `audit_logs` (`maintenance.toggled`) | `docs/arquitetura-cms.md` L660–661 |
| **ADR-0004 (Aprovado, 16/12)** ancora o workflow do Webmaster no **motor de 2 alvos** (`content_revisions`/`page_revisions`) + autopublicação auditada | `docs/adr/adr-0004-dominio-webmaster-workflow-editorial.md`; DER §9 (L1023–1033) |

### 1.2. A tensão

As tabelas normalizadas **não são revisões** — não passam pelo ciclo versionado `content_revisions`/`page_revisions` em que o enum canônico vive. Pedir "workflow igual ao dos conteúdos" só pode significar, materialmente, uma de duas coisas:

- **(a)** **adicionar** `workflow_status` (enum canônico) às 4 tabelas normalizadas, com transições por linha e auditoria — *additive*, autocontido, destrava os editores #12–#14. **É a direção ratificada pelo dono (19/12/2026).**
- **(b)** manter o workflow no motor existente (ADR-0004), tornando as tabelas normalizadas a *projeção publicada* e rodando revisão/PR via `pages`/`page_revisions` — exige definir primeiro o contrato de projeção e invade #12–#14.

**O que já está decidido fora deste ADR:** o motor de 2 alvos, o motor de PR único por papel, a máquina de estados inviolável (#39) e a autopublicação auditada do Webmaster (ADR-0004). Este ADR resolve **apenas** como a direção (a) convive com esse arcabouço.

---

## 2. Decisão

### 2.1. `workflow_status` canônico por linha nos itens estruturais

**Adotar uma coluna `workflow_status` — com o enum canônico editorial — nas quatro tabelas normalizadas da Área do Webmaster (`navigation_items`, `faq_groups`, `faq_items`, `site_settings`), com transições por linha e auditoria em `audit_logs`.** Item estrutural deixa de ter "status binário/ausente" e passa a ter um **ciclo de vida editorial explícito e auditável**, espelhando o enum já usado pelos conteúdos.

O contrato é:

1. **Enum espelhado (não reinventado).** `workflow_status TEXT NOT NULL DEFAULT 'draft'` em cada uma das 4 tabelas, aceitando **exatamente** os valores de `EDITORIAL_STATUSES` (`@estudemarxismo/shared`): `draft`, `in_review`, `changes_requested`, `pr_open`, `published`, `archived`. A validação de entrada (Zod) e o `CHECK`/guard de gravação **reutilizam** o `EditorialStatusSchema` do shared — nada de enum novo, nada de rótulo divergente.

2. **Transições reutilizam a máquina canônica (#39).** As transições permitidas são as de `ALLOWED_STATUS_TRANSITIONS` (`editorial-workflow.ts` L28–35), sem exceções:

   | De (linha) | Para (permitido) | Ativa em #51? |
   | :--- | :--- | :--- |
   | `draft` | `in_review`, `archived` | ✅ |
   | `changes_requested` | `in_review`, `archived` | ✅ |
   | `in_review` | `changes_requested`, `archived` | ✅ |
   | `in_review` | `pr_open`, `published` | ⛔ **reservado (#12–#14)** |
   | `pr_open` | `published`, `changes_requested`, `archived` | ⛔ **reservado (#12–#14)** |
   | `published` | `archived` | ⛔ **reservado (#12–#14)** |
   | `archived` | `draft` | ✅ |

   > **Regra de honestidade de status:** enquanto a serialização para o site **não existir**, alcançar `published` num item estrutural seria um status "mentiroso" (diria publicado sem o site refletir). Por isso, **em #51** o item estrutural **não** transita para `pr_open`/`published` — essas transições (pertencentes ao publish via PR, `publish.ts`) ficam **reservadas a #12–#14**. O `workflow_status` do item estrutural é a **fonte de verdade editorial**; sua **serialização** (escrever `src/data/navigation.ts`, `SiteFooter.astro`, faq, etc.) é escopo de #12–#14.

3. **Ownership por papel.** Só o papel **`webmaster`** altera o `workflow_status` de um item estrutural — exatamente a regra já codificada em `canTransitionStatus` para *webmaster targets* (`editorial-workflow.ts` L90–95: *"Apenas webmasters podem alterar o status de itens estruturais do site."*). Leitura exige apenas autenticação. RBAC permanece `escritor | revisor | webmaster`.

4. **Auditoria nas superfícies existentes.** Cada transição grava, **na mesma transação** (ADR-0002, `withTransaction`):
   - **`audit_logs`** (trilha canônica universal — append-only/imutável, migração `0006`): `action = webmaster.<entity>.workflow_status_changed`, com `entity_type` ∈ {`navigation_item`, `faq_group`, `faq_item`, `site_setting`}, `entity_id`, `actor_id`/`actor_email_snapshot` e `metadata_json = { fromStatus, toStatus, note? }`. O CRUD também audita `…created` / `…updated` / `…deleted` (e, no toggle de manutenção, mantém-se o já existente `maintenance.toggled`).
   - **`revision_events` NÃO é sobrecarregada com linhas estruturais.** Ela é a linha do tempo **editorial de conteúdo/página** e carrega o invariante Arc `content_item_id XOR page_id = 1` (`schema.ts` L678–692; DER §7.5). Itens estruturais **não são revisões**; forçá-los em `revision_events` quebraria o `CHECK` Arc e exigiria tocar tabelas imutáveis. A trilha de item estrutural é o `audit_logs` (que já é genérico e já registra estrutura — precedente `maintenance.toggled`). *Se e quando* for desejada uma **linha do tempo unificada** (por item) exibível como "histórico de versões", ela nasce de uma consulta a `audit_logs` por `(entity_type, entity_id)` — decisão de UI de #12–#14, não schema novo.

5. **`site_settings` (exceção de forma).** É a única das 4 sem soft-delete/`created_at` (PK = `key`, L795–803). Para ela, `archived` é o **estado terminal** da linha (substitui "remover"): a linha permanece para auditoria. A semântica do enum é a mesma das demais.

6. **`faq_items.is_published` vira legado.** A coluna booleana `is_published` (L787) passa a ser **fonte duplicada de verdade** com `workflow_status`. Decisão: `workflow_status` é a **fonte única** de ciclo de vida; a migração `0010` **remove** `is_published` (recomendado) — visibilidade da FAQ deriva de `workflow_status = 'published'`. Não podem coexistir dois estados de publicação.

### 2.2. Relação com o ADR-0004 — por que **ADR novo** (e **não** Errata)

**Decisão de @tl: criar este ADR-0012, não uma Errata no ADR-0004.** Justificativa:

- **A convenção proíbe a Errata para isto.** O `docs/adr/README.md` (L19–22) é explícito: *"Correções factuais/typos são permitidas; **a decisão não muda**"*. A direção (a) **adiciona uma decisão** (um modelo de workflow para uma classe de entidades que **não tinham** workflow) — não corrige um typo nem um fato do ADR-0004. Instrumento certo = **novo ADR**.
- **O ADR-0004 continua válido — não é superseded.** O ADR-0004 decide *quem revisa* dentro do **motor de 2 alvos** (Webmaster autopublica com self-review auditado). Ele **não** afirma que tabelas normalizadas têm/podem ter status; ele trata de **páginas de conteúdo e estrutura preservadas como payload de revisão de página**. A direção (a) **não contradiz** essa decisão — ela **estende** o modelo de workflow a entidades que não passam por revisões. Por isso o ADR-0004 **permanece Aprovado** e **não** recebe "Superseded by".
- **Rastreabilidade é o objetivo do padrão.** Um ADR-0012 dedicado dá o "por que isto é assim" para os itens estruturais, referenciando o ADR-0004 como **relacionado** (e vice-versa). Um comentário-errata dentro de um ADR aprovado esconderia a decisão nova dentro da imutável.

> Sincronização de status: **os dois convivem.** O **motor de 2 alvos (ADR-0004) continua para as páginas de conteúdo** (`content_revisions`/`page_revisions` — incluindo a estrutura ainda roteada como payload de `page_revision` por `drafts.ts`). Os **itens estruturais normalizados ganham o `workflow_status` por linha** (este ADR). #12–#14 reconciliam os dois caminhos ao implementarem a serialização para o site (é lá que se decide se a estrutura publicada vem da tabela normalizada ou da `page_revision`).

---

## 3. Alternativas consideradas

| Alternativa | Por que foi descartada |
| :--- | :--- |
| **Errata formal no ADR-0004** (em vez de ADR novo) | A decisão do ADR-0004 **não muda**; o que se acrescenta é uma decisão **nova** sobre uma classe de entidade distinta. A convenção restringe Errata a correções factuais/typos (`docs/adr/README.md` L19–22). Faria a nova decisão "sumir" dentro de um ADR imutável. |
| **Superseder (reescrever) o ADR-0004** | Rejeitada. O ADR-0004 permanece correto para páginas de conteúdo; superseder apagaria uma decisão ainda vigente. O correto é ADR **relacionado**, não supressão. |
| **Direção (b): manter tudo no motor de 2 alvos**, tabelas normalizadas = projeção publicada | Rejeitada pelo dono. Exige definir primeiro o contrato de projeção `normalizado ↔ payload de revisão` e invade #12–#14; não destrava o CRUD da #51. |
| **Guardar o status num `payload_json`/metadado solto (sem coluna)** | Rejeitada. Perde a consultabilidade (`WHERE workflow_status = …`), a auditoria por SQL e a simetria com `content_revisions`. O ADR-0004 já rejeitou "campos booleanos implícitos na UI, sem coluna no banco" pelo mesmo motivo. |
| **Reusar `revision_events` para a timeline do item estrutural** | Rejeitada. `revision_events` tem o invariante Arc (`content_item_id XOR page_id = 1`) e é imutável por trigger (`0006`); itens estruturais não são revisões. `audit_logs` já é genérico e já registra estrutura. |
| **Criar uma tabela de workflow dedicada (`structure_revisions` etc.)** | Rejeitada (YAGNI). O escopo da #51 é status **por linha**, não versionamento do item estrutural. Versionamento de estrutura, se necessário, será decisão própria (novo ADR) — provavelmente em conjunto com #12–#14. |
| **Manter o enum binário (`is_published`) e chamar de "workflow"** | Rejeitada. Um booleano não expressa `draft/in_review/changes_requested/archived` nem a auditoria de transições que a #51 exige. |

---

## 4. Consequências

- **Positivas:**
  - Destrava a #51: CRUD + workflow por linha + auditoria, **additive** e autocontido, sem tocar o fluxo de conteúdo.
  - **Um só enum** para todo o CMS (`content_revisions`, `page_revisions` e itens estruturais) — menos vocabulário, menos divergência de tela.
  - Reusa a máquina de estados (#39) e o RBAC existentes; nada de motor paralelo.
  - Item estrutural passa a ter **ciclo de vida e trilha** auditáveis em `audit_logs` (append-only), simétrico ao `maintenance.toggled` que já existe.
- **Negativas / custos:**
  - Migração `0010` (a cargo do card BE `t_d8d784a7`): `ADD COLUMN workflow_status` nas 4 tabelas + `CHECK` de enum + remoção de `faq_items.is_published` (rebuild dessa tabela no SQLite, como na `0009`).
  - Um pouco de bookkeeping por transição (1 linha em `audit_logs`) e uma decisão de UI para #12–#14 (histórico do item lido de `audit_logs`).
  - A estrutura publicada hoje continua como payload de `page_revision` (`drafts.ts`); a **fonte de verdade dupla** (normalizada × payload) só é resolvida em #12–#14 — dívida explícita e rastreada.
- **Neutras / a observar:**
  - **`navigation_menus` fica fora** deste ADR (é o *container* do menu, não o item editado); pode ganhar status próprio quando o editor de menus (#12) exigir — revisitar via ADR/errata própria.
  - **Concorrência (multi-usuário):** `content_revisions` tem `version` para CAS (ADR-0010). Recomenda-se — mas **não** é obrigatório neste ADR — que a migração `0010` inclua um `version INTEGER NOT NULL DEFAULT 1` nos itens estruturais, alinhando a proteção de edição concorrente. Decisão do card BE #51 em coordenação com #39/#12.
  - `published` num item estrutural só terá efeito real (serializar para o site) em #12–#14.

---

## 5. Riscos e mitigações

| # | Risco | Prob. | Impacto | Mitigação |
| :--- | :--- | :--- | :--- | :--- |
| R1 | Item estrutural marcado `published` sem o site refletir (status "mentiroso") | média | alto | Em #51, as transições para `pr_open`/`published` ficam **bloqueadas** (reservadas a #12–#14); a máquina só libera os estados pré-publish. |
| R2 | Enum divergir do canônico (novo valor só em item estrutural) | baixa | médio | Reuso de `EditorialStatusSchema`/`EDITORIAL_STATUSES` do `@estudemarxismo/shared` como **única** fonte; `CHECK`/guard espelham o mesmo conjunto; teste de contrato no card BE. |
| R3 | Dois "donos" de publicação (`is_published` × `workflow_status`) | média | médio | `workflow_status` é **fonte única**; a migração `0010` remove `is_published` de `faq_items`. |
| R4 | Sobrecarregar `revision_events` e quebrar o invariante Arc | baixa | alto | **Não** escrever itens estruturais em `revision_events`; usar `audit_logs`. A linha do tempo do item é uma consulta a `audit_logs`. |
| R5 | Perda de trilha ao "remover" `site_settings` (sem soft-delete) | baixa | médio | `archived` é o estado terminal; a linha nunca é apagada fisicamente; auditoria permanece em `audit_logs`. |
| R6 | Edição concorrente sobrescrever status alheio | média | médio | Alinhar `version`/CAS conforme ADR-0010 (recomendado em §4); transições em transação atômica (ADR-0002). |
| R7 | Divergência futura entre o status por linha e o payload de `page_revision` (fonte dupla) | média | médio | Dívida declarada; #12–#14 define a reconciliação (qual vence / como serializa). Registrar no `docs/arquitetura-cms.md` no ENTREGA. |

---

## 6. Plano de execução

**Este ADR é docs-only.** Nenhum código de aplicação é alterado por ele.

1. **Agora (este card `t_3be3e5a9`):** persistir este ADR-0012 (`Status: Proposto`) na working tree + linha no índice de `docs/adr/README.md`. **Não** tocar `docs/adr/adr-0004-*.md` (decisão vigente) nem arquivos em edição por cards paralelos.
2. **Paralelo (card BE `t_d8d784a7`, já em curso):** migração `0010` + schemas Zod inline + CRUD + auditoria + testes de contrato + `docs/arquitetura-cms.md`. Alinhar o enum ao canônico; se este ADR ratificar algum detalhe divergente, **ajustar antes de entregar** (o dono já instruiu o BE nesse sentido).
3. **ENTREGA (card do `@pm`):** referenciar o ADR-0012 no `docs/README.md` e nos docs afetados (`docs/arquitetura-cms.md`, `docs/modelagem-dados-der.md` §6.6/§9) **após** o dono ratificar este ADR; promover o `Status` para `Aprovado (DD/MM/AAAA)`; commit no repo `cms` referenciando `#51`.
4. **Gate:** docs-only → `npm run lint` na raiz como *sanity* (`typecheck`/`test`/`build` não afetados pelo markdown).

---

## 7. Decisões do dono

- **Direção (a) — RATIFICADA (Pedro, 19/12/2026, registro no card `t_d8d784a7`):** *"workflow_status por linha nas 4 tabelas; publish/PR (serializar p/ site) fica p/ #12–#14"*. Respostas objetivas do dono no mesmo card: migração `0010` + schemas Zod **inline** neste card BE (shared exige release); ADR do @tl corre **em paralelo** (card `t_3be3e5a9`); rotas `/api/webmaster/{navigation,faq,settings}` (escrita `webmaster`, leitura autenticada).
- **Pendente de ratificação final:** o **texto** deste ADR-0012 entra como **`Proposto`** e só passa a `Aprovado (DD/MM/AAAA)` após o aval explícito do dono (guardrail do `AGENTS.md`: nada de commit/publicação sem aprovação).
- **Commit/push:** a ser feito no card de ENTREGA do `@pm` (**não** neste card).
