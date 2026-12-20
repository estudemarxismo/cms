---
feature: copyright-mia
status: implementado
area: backend
risco_provisorio: alto
risco_efetivo: alto
triagem:
  auth: false
  pii_menor: true
  contrato_cross_repo: true
  dinheiro: false
  migracao_destrutiva: false
contrato: 1.3.0
adr: [adr-0016, adr-0001, adr-0002]
issue: "#52"
branch: docs/retro-specs-alto-lote2-t_f751524f
data: 20/12/2026
---

# Spec — copyright-mia (Proveniência canônica, obra de terceiros e revisão de direitos autorais)

> **Retro-spec.** Documenta a **issue `#52` / Fase 3.6**, já em produção (`estudemarxismo/cms@f930896`, `@estudemarxismo/shared 1.3.0`): fecha o achado **C11** da auditoria Squad Tech (revisão de direitos autorais como booleano anônimo e detecção de MIA por regex sobre texto livre). Decisão registrada em `adr-0016` (Proposto, retroativo).

## 1. Objetivo e escopo

- **Problema / motivação:** o CMS publica material do **Marxists Internet Archive (MIA)** e conteúdo autoral; antes da `#52`, `revisao_direitos_autorais` era um booleano sem **quem** revisou nem **quando** (`apps/api/src/db/migrations/0001_normalized_schema.ts:283`), e a origem MIA era inferida por uma **regex sobre `fonte_nome`** — contornável e com falso-positivo (`estudemarxismo/schemas` `src/content-schemas.ts:60`). Publicar obra de terceiros sem crédito é risco jurídico/reputacional (Lei 9.610/1998; política de versões §9).
- **Objetivo:** (a) proveniência é **dado estruturado** (`fonte_origem ∈ {mia, autoral, outro}`), não heurística; (b) `obra_terceiros` é campo explícito que força `tipo: 'guia'`; (c) a revisão de direitos grava **responsável + data**, preservados em reconfirmações e limpos ao desmarcar; (d) as regras vivem **uma vez** no `@estudemarxismo/shared` e são aplicadas no **servidor de publish**; (e) o acervo legado continua legível sem reclassificação em massa.
- **Dentro do escopo:**
  - Colunas novas em `content_revisions`: `fonte_origem`, `obra_terceiros`, `copyright_reviewed_by`, `copyright_reviewed_at` (`apps/api/src/db/schema.ts:280`, `:282`, `:284`, `:286`).
  - Migração `0011` aditiva e idempotente (`apps/api/src/db/migrations/0011_copyright_audit.ts:21-61`).
  - Persistência na criação e no patch do rascunho (`apps/api/src/routes/drafts.ts:380-427`, `:939-980`).
  - Cálculo do carimbo de revisão (`resolveCopyrightAuditFields`) e auditoria `draft.copyright_reviewed` (`apps/api/src/routes/drafts.ts:56-106`, `:1019-1035`).
  - Regras do schema compartilhado: enum `FONTES_ORIGEM`, `fonte_url` obrigatória para MIA, créditos para **MIA + CC BY-SA 4.0**, `obra_terceiros → tipo: 'guia'` e `revisao_direitos_autorais: true` para `status: publicado` (`estudemarxismo/schemas` `src/content-schemas.ts:142-214`, `:381-387`).
  - Gate de publish server-side via `serializeContentEntry` → `validateSiteContentPayload` (`apps/api/src/git/serializer.ts:124-160`).
  - Resolução canônica de fonte (`resolveOrCreateSourceId` + `normalizeFonteOrigemCms`) (`apps/api/src/services/content-repository.ts:56-70`, `:142`).
  - Exposição no `Draft` hidratado: `copyrightReviewedBy`, `copyrightReviewedByName`, `copyrightReviewedAt` (`apps/api/src/services/content-repository.ts:1141-1210`, `:1701`).
  - UI de proveniência no editor de análise (`apps/web/src/components/TextAnalysisEditor.tsx:300-330`, `:2322-2350`).
- **Fora de escopo:**
  - Licença por **mídia/asset** (o direito do texto é do conteúdo; ativo tem fluxo próprio de mídia).
  - Reclassificação em massa do acervo legado (dívida declarada; classificação ao editar).
  - Fluxo de expurgo/LGPD de autores e revisores (spec de privacidade/política própria).
  - Renderização/atribuição no site — o site consome o frontmatter e aplica sua própria política.
  - Direito autoral de conteúdo de terceiros **não-MIA** que não seja reprodução integral (entra como `outro`, sem regra adicional).
- **Usuários / papéis afetados:** `escritor` (declara origem/créditos), `revisor` e `webmaster` (revisam direitos), público do site (recebe atribuição), jurídico/PO (conformidade).

## 2. Contratos (entrada, saída, erros)

### 2.1 Entrada

| Origem | Contrato (tipo/schema) | Validação na fronteira | Autorização |
| :--- | :--- | :--- | :--- |
| `POST /api/drafts` (coleções editoriais) | `CreateDraftInputSchema` = `{ targetType, slug, title, payload, bodyMdx?, templateCode? }` (`estudemarxismo/schemas` `src/api-contracts.ts:204-212`); os campos de proveniência vivem em `payload` | `SlugSchema` + limites de título; o payload é `record` livre no save — as regras de proveniência são aplicadas no **publish** (ver R8) | qualquer papel autenticado com permissão de criação (`apps/api/src/routes/drafts.ts:243`) |
| `PATCH /api/drafts/:id` | `UpdateDraftInputSchema` (`estudemarxismo/schemas` `src/api-contracts.ts:214-226`) com `payload` parcial | merge do payload no servidor; `fonte_origem` normalizado pelo enum (`apps/api/src/services/content-repository.ts:64-70`); `obra_terceiros` só `true` literal | `canEditRevision` + régua de autoria; alvos Webmaster exigem `webmaster` (`apps/api/src/routes/drafts.ts:734-742`, `:747`) |
| Campos de proveniência (`payload`) | `fonte_origem?: 'mia' \| 'autoral' \| 'outro'`; `fonte_nome` (2+); `fonte_url?` URL; `licenca ∈ {Dominio Publico, CC BY-SA 4.0}`; `tradutores[]`; `transcritores_mia[]`; `obra_terceiros?` boolean; `revisao_direitos_autorais` boolean (`estudemarxismo/schemas` `src/content-schemas.ts:142-163`) | no **publish**: `validateSiteContentPayload` do pacote, via `serializeContentEntry` (`apps/api/src/git/serializer.ts:124-160`) | já autenticado (payload do banco) |
| `fonte_nome` → fonte canônica | `resolveOrCreateSourceId(db, name, now, fonte_origem)` | origem declarada manda; regex só quando `NULL` (legado); `onConflictDoNothing` + releitura | internamente autenticado |

### 2.2 Saída

| Saída | Contrato | Campos-chave | Observações |
| :--- | :--- | :--- | :--- |
| `content_revisions` | colunas novas | `fonte_origem` (`NULL` = legado), `obra_terceiros` (`0/1`), `copyright_reviewed_by` (FK `users`), `copyright_reviewed_at` (ISO) | `CHECK` do enum no SQLite (`apps/api/src/db/migrations/0011_copyright_audit.ts:23-25`) |
| `Draft` hidratado | `DraftSchema` do shared (`src/api-contracts.ts:141-166`) + mirror local | `copyrightReviewedBy`, `copyrightReviewedByName`, `copyrightReviewedAt`; o `payload` espelha `fonte_origem`/`obra_terceiros` | nome resolvido do `users` em lote (`apps/api/src/services/content-repository.ts:1701`) |
| `audit_logs` | append-only | ação `draft.copyright_reviewed`, `metadata.reviewedBy`, `reviewedAt` | só na transição `false → true` |
| Fonte (`sources`) | linha normalizada | `slug = 'mia'` quando MIA; `baseUrl` e `requiresEntryUrl` derivados | idempotente por slug |

### 2.3 Erros padronizados

Formato do corpo: `{ "error": "<CODE>", "message": "<pt-BR amigável>", "details"?: {...} }`.

| HTTP | `error` | Quando ocorre | Mensagem (pt-BR) |
| :--- | :--- | :--- | :--- |
| 400 | `VALIDATION_ERROR` | `POST`/`PATCH` fora dos schemas de rascunho | issues por campo |
| 400 | `CONTENT_VALIDATION_ERROR` | publish com payload fora do schema compartilhado — inclui MIA+CC sem crédito, `obra_terceiros` sem `tipo: 'guia'`, `fonte_url` MIA ausente | `Corrija os erros de validação antes de publicar.` com `fieldErrors` |
| 403 | `FORBIDDEN_DRAFT` | `escritor` tentando ler/editar rascunho de outro autor | `Acesso negado a este rascunho.` |
| 403 | `FORBIDDEN_WEBMASTER_TARGET` | rascunho de alvo estrutural editado por papel ≠ `webmaster` (`apps/api/src/routes/drafts.ts:734-742`) | `Apenas webmasters podem editar configurações estruturais do site.` |
| 403 | `FORBIDDEN_ROLE` | papel sem permissão de publicação no fluxo | mensagem da rota |
| 403 | `FORBIDDEN_COPYRIGHT_REVIEW` | `escritor` tentando levar `revisao_direitos_autorais` de `false` para `true` (`POST` ou `PATCH`) — decisão **D1** (ADR-0016 §8) | `A revisão de direitos autorais só pode ser confirmada por revisor ou webmaster. …` |
| 409 | `INVALID_STATUS_TRANSITION` | tentar publicar fora de `in_review`/`pr_open` | explica o status atual |
| 422 | `ASTRO_CHECK_FAILED` | tipos/atributos inválidos barram o build do site | nenhum PR aberto |

> O save do rascunho **aceita** payload ainda incoerente (não bloqueia o trabalho do autor); a autoridade é o publish. A UI antecipa o erro do schema (`apps/web/tests/copyright-provenance.test.tsx:127`).

## 3. Regras de negócio e requisitos de performance

### 3.1 Regras de negócio

| # | Regra (testável) | Justificativa | Evidência / teste |
| :--- | :--- | :--- | :--- |
| R1 | A origem **declarada** (`fonte_origem`) manda sobre a heurística de regex; a heurística só vale quando o campo é `NULL` (legado). | evita falso-positivo (autoral que cita MIA) e bypass por texto livre. | `apps/api/src/services/content-repository.ts:142`; teste `apps/api/tests/copyright-audit.test.ts:149` |
| R2 | `fonte_origem` aceita exatamente `mia \| autoral \| outro` (ou `NULL` para legado). | enum único do shared (ADR-0001). | `estudemarxismo/schemas` `src/content-schemas.ts:38`; `apps/api/src/db/migrations/0011_copyright_audit.ts:23-25` |
| R3 | **MIA + CC BY-SA 4.0** exige ao menos um crédito em `tradutores` ou `transcritores_mia`. | reuso do MIA sob CC BY-SA é obra de terceiros por tradução/transcrição. | `estudemarxismo/schemas` `src/content-schemas.ts:203-213`; teste `apps/api/tests/copyright-audit.test.ts:406` |
| R4 | `obra_terceiros: true` exige `tipo: 'guia'`. | obra de terceiros não vira dossiê/ensaio/biografia própria. | `estudemarxismo/schemas` `src/content-schemas.ts:381-387`; teste `apps/api/tests/copyright-audit.test.ts:437` |
| R5 | `status: publicado` exige `revisao_direitos_autorais: true`. | política de direitos (Seção 9). | `estudemarxismo/schemas` `src/content-schemas.ts:178-185` |
| R6 | Se a fonte é MIA (declarada ou por heurística de legado), `fonte_url` é obrigatória. | atribuição completa ao acervo. | `estudemarxismo/schemas` `src/content-schemas.ts:191-201` |
| R7 | Na transição `false → true`, o CMS grava o **responsável** (`users.id`) e a **data**; reconfirmações preservam; desmarcar limpa os dois. | auditoria imutável sem perder o primeiro responsável. | `apps/api/src/routes/drafts.ts:70-106`; teste `apps/api/tests/copyright-audit.test.ts:257`, `:348` |
| R8 | A transição `false → true` gera `audit_logs` `draft.copyright_reviewed` na mesma transação do save. | responsabilização. | `apps/api/src/routes/drafts.ts:1019-1035` |
| R9 | As regras de negócio rodam no **publish**, no schema do shared; a UI não reimplementa. | CMS e site não podem divergir. | `apps/api/src/git/serializer.ts:124-160`; teste `apps/api/tests/copyright-audit.test.ts:397` |
| R10 | A migração `0011` é aditiva e idempotente; `NULL` é estado válido de legado. | centenas de itens antigos não podem exigir mutirão. | `apps/api/src/db/migrations/0011_copyright_audit.ts:45-61`; teste `apps/api/tests/copyright-audit.test.ts:112` |
| R11 | A criação de rascunho já grava `fonte_origem`/`obra_terceiros` e, se `revisao_direitos_autorais: true`, carimba autor + data. | o estado nasce consistente. | `apps/api/src/routes/drafts.ts:386-427` |
| R12 | O `Draft` hidratado devolve o **nome** do responsável, não só o id. | a UI mostra quem revisou sem consulta extra. | `apps/api/src/services/content-repository.ts:1146-1170`, `:1701` |

### 3.2 Performance

| Métrica | Alvo | Como medir |
| :--- | :--- | :--- |
| Resolução de fonte | N/A — 1 lookup + eventual insert idempotente por save | `apps/api/src/services/content-repository.ts:142` |
| Hidratação do `Draft` | N/A — joins já existentes; o nome do revisor entra no `userNameMap` em lote (sem N+1) | `apps/api/src/services/content-repository.ts:1701` |
| Validação no publish | N/A — custo local do Zod, dominado por `astro check`/`npm ci` | `apps/api/src/git/serializer.ts:124-160` |
| Migração `0011` | N/A — 4 `ADD COLUMN` + 1 índice, one-shot no boot | `apps/api/src/db/migrations/0011_copyright_audit.ts:34-59` |

## 4. Casos de borda

| # | Cenário | Comportamento esperado | Coberto por |
| :--- | :--- | :--- | :--- |
| B1 | Conteúdo legado sem `fonte_origem` (`NULL`) | continua legível; heurística por regex vale só aqui; ao editar, pode ser classificado | `apps/api/src/services/content-repository.ts:142`; teste `apps/api/tests/copyright-audit.test.ts:195` |
| B2 | `fonte_origem: 'autoral'` com "MIA" no nome | **não** resolve para a fonte MIA | teste `apps/api/tests/copyright-audit.test.ts:160` |
| B3 | `fonte_origem` inválida no payload | não persiste enum inválido; normaliza para `NULL` no save e o publish recusa o que for exigido | `apps/api/src/services/content-repository.ts:64-70`; teste `apps/api/tests/copyright-audit.test.ts:150` |
| B4 | MIA + CC BY-SA 4.0 sem tradutor/transcritor | `CONTENT_VALIDATION_ERROR` no publish, com erro nos dois campos | teste `apps/api/tests/copyright-audit.test.ts:406` |
| B5 | `obra_terceiros: true` com `tipo` ≠ `guia` | erro de schema no publish; a UI trava o campo em "Guia de leitura" | `estudemarxismo/schemas` `src/content-schemas.ts:381-387`; teste `apps/web/tests/copyright-provenance.test.tsx:217` |
| B6 | Desmarcar `revisao_direitos_autorais` após revisado | `copyright_reviewed_by/_at` são limpos; a trilha histórica permanece em `audit_logs` | `apps/api/src/routes/drafts.ts:90-96`; teste `apps/api/tests/copyright-audit.test.ts:257` |
| B7 | Reconfirmar revisão já marcada | responsável/data originais preservados, **sem** nova auditoria | `apps/api/src/routes/drafts.ts:99-104`; teste `apps/api/tests/copyright-audit.test.ts:348` |
| B8 | Criar rascunho com revisão já marcada | `revisor`/`webmaster` carimbam a si mesmos; `escritor` recebe **403 `FORBIDDEN_COPYRIGHT_REVIEW`** e nada é gravado (D1) | `apps/api/src/routes/drafts.ts:294`; teste `apps/api/tests/copyright-audit.test.ts` (bloco D1) |
| B9 | `fonte_nome` vazio ou < 2 chars | fallback `Redação Estude Marxismo` (não cria fonte com nome inválido) | `apps/api/src/services/content-repository.ts:148-151` |
| B10 | Duas requisições criando a mesma fonte | `onConflictDoNothing` + releitura; nunca duplica o slug | `apps/api/src/services/content-repository.ts:169-186` |
| B11 | Reexecutar `0011` | idempotente (`PRAGMA table_info`) | teste `apps/api/tests/copyright-audit.test.ts:112` |
| B12 | `revisao_direitos_autorais: true` enviado por `escritor` (autor) | **403 `FORBIDDEN_COPYRIGHT_REVIEW`** na transição `false → true`; rascunho **já atestado** por revisor/webmaster segue editável e preserva o carimbo (reconfirmação) | `apps/api/src/routes/drafts.ts:845`; testes do bloco D1 em `apps/api/tests/copyright-audit.test.ts` |

## 5. Modelagem de ameaças (STRIDE)

`risco_provisorio: alto` (triagem `pii_menor` e `contrato_cross_repo` = true).

| Categoria | Ameaça (como o ataque ou erro explora) | Mitigação obrigatória | Evidência (`path:line`) ou teste |
| :--- | :--- | :--- | :--- |
| **S** — Falsificação (Spoofing) | Publicar conteúdo de terceiros como se fosse autoral, ou se passar por revisor de direitos. | Origem é dado declarado e auditável; o publish roda o schema do shared no servidor (não confia na UI); o carimbo de revisão usa a identidade autenticada do ator (`c.get('user')`), nunca um id do body. | `apps/api/src/routes/drafts.ts:380-427`; `apps/api/src/git/serializer.ts:124-160` |
| **T** — Adulteração (Tampering) | Alterar `fonte_origem`/créditos/`obra_terceiros` depois da revisão, ou gravar enum fora do contrato. | `CHECK` no SQLite para `fonte_origem`; validação Zod no publish; campos de revisão calculados no servidor a partir do payload + estado anterior (não vêm cru do body). | `apps/api/src/db/migrations/0011_copyright_audit.ts:23-25`; `apps/api/src/routes/drafts.ts:70-106`; `estudemarxismo/schemas` `src/content-schemas.ts:165-214` |
| **R** — Repúdio (Repudiation) | Autor/revisor nega que declarou a origem ou que confirmou a revisão de direitos. | `copyright_reviewed_by` + `copyright_reviewed_at` persistidos, `audit_logs` append-only `draft.copyright_reviewed` na transição, e o PR no GitHub leva o aprovador. | `apps/api/src/routes/drafts.ts:1019-1035`; `apps/api/src/db/migrations/0006_immutable_audit_tables.ts` |
| **I** — Vazamento de dados (Information disclosure) | Expor nome/e-mail do revisor de direitos em resposta pública ou log; publicar dado interno no frontmatter do site. | `copyrightReviewedByName` só em rota autenticada do CMS e nunca é serializado para o site; `audit_logs` é interno; logger não recebe o payload editorial. | `apps/api/src/services/content-repository.ts:1146-1170`; `apps/api/src/observability/logger.ts:15-20` |
| **D** — Negação de serviço (Denial of service) | Inflar o payload de proveniência (listas de créditos, URLs repetidas) para degradar validação/hidratação; publicar em laço. | Limites de `title`/campos do schema; validação barata no publish; publish é single-flight e `astro check` tem timeout; sem laço de retry. | `estudemarxismo/schemas` `src/content-schemas.ts:142-163`; `apps/api/src/services/publish-lock.ts`; `apps/api/src/git/site-repo.ts:168-182` |
| **E** — Elevação de privilégio (Elevation of privilege) | `escritor` marcar a própria obra como "direitos revisados" e publicar sem segunda pessoa; ou editar proveniência de rascunho de outro autor. | Edição exige `canEditRevision`; o publish exige papel de publicação e estado editorial; **gate de papel na atestação (D1, ADR-0016 §8)**: `escritor` recebe 403 e o carimbo só nasce de `revisor`/`webmaster`. Residual: `revisor`/`webmaster` que também é autor atesta a si mesmo (regra de papel, não de pessoa). | `apps/api/src/routes/drafts.ts:73` (`canAttestCopyrightReview`), `:294`, `:845`; `apps/api/src/routes/publish.ts:833`; testes do bloco D1 em `apps/api/tests/copyright-audit.test.ts` |

## 6. Fluxos e máquina de estados

```mermaid
stateDiagram-v2
    [*] --> nao_revisado
    nao_revisado --> revisado: autor/revisor marca revisao_direitos_autorais
    revisado --> revisado: reconfirmação preserva responsável/data
    revisado --> nao_revisado: desmarcar limpa responsável/data
    revisado --> publicado: publish (schema exige true)
    note right of revisado
        Carimbo: copyright_reviewed_by + _at
        Audit: draft.copyright_reviewed (só na 1ª transição)
    end note
```

```mermaid
sequenceDiagram
    autonumber
    actor A as Autor/Revisor
    participant API as API drafts
    participant SH as @estudemarxismo/shared
    participant DB as SQLite
    participant GH as GitHub (site)
    A->>API: PATCH /api/drafts/:id { payload: { fonte_origem, obra_terceiros, revisao_direitos_autorais } }
    API->>API: resolveCopyrightAuditFields(payload, previous)
    API->>DB: update content_revisions + audit_logs (mesma transação)
    A->>API: POST /api/drafts/:id/publish
    API->>SH: serializeContentEntry → validateSiteContentPayload
    alt schema recusa (MIA sem crédito, obra sem guia…)
        SH-->>API: ContentValidationError
        API-->>A: 400 CONTENT_VALIDATION_ERROR com fieldErrors
    else válido
        API->>GH: branch + commit + PR
        API-->>A: 200 { published, pr }
    end
```

## 7. Especificação de integração

| Integração | Direção | Contrato / protocolo | Versão / pin | Permissões / segredo | Tratamento de falha |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `@estudemarxismo/shared` | consumidor | `FONTES_ORIGEM`, `RefineProvenance`, `content-schemas` (análise/texto), `DraftSchema` com `copyrightReviewed*` | `1.3.0` (pin exato em `apps/api/package.json:12`, `apps/web/package.json:12`) | nenhum | guard de pin no CI; schema é a fonte única |
| `estudemarxismo/site` | produtor | frontmatter/MDX com `fonte_origem`, `fonte_nome`, `fonte_url`, `licenca`, `tradutores`, `transcritores_mia`, `obra_terceiros`, `revisao_direitos_autorais` | `—` | GitHub App (`Contents: RW`) | `astro check` antes do push; validação do shared no publish |
| Editor de proveniência (CMS web) | consumidor | select `fonte_origem` alimentado por `FONTES_ORIGEM`; toggle `obra_terceiros` | pin `1.3.0` | sessão autenticada | exibe o erro do schema; não reimplementa regra |
| MIA (acervo externo) | referência | `fonte_nome`/`fonte_url` declarados pelo autor; `sources.slug = 'mia'` | `—` | nenhum | fallback de nome; `fonte_url` obrigatória quando MIA |

- **Envs novas:** nenhuma.
- **Migrações:** `apps/api/src/db/migrations/0011_copyright_audit.ts` — aditiva (4 colunas + índice), idempotente; ledger `schema_migrations` com `sha256`.
- **Contrato cross-repo:** `@estudemarxismo/shared@1.3.0` (tag anotada no SHA aprovado da main do repo `schemas`); pin exato nos dois apps do CMS. Observação: o tipo local `DraftWithCopyrightAudit` (`apps/api/src/services/content-repository.ts:1146`) ainda existe — com o pin `1.3.0` os campos já estão no `DraftSchema`; remover o mirror é follow-up de limpeza (sem drift de contrato).

## 8. Critérios de aceite (testes obrigatórios)

- [ ] Migração `0011` cria as 4 colunas, aplica o `CHECK` do enum e é idempotente (`apps/api/tests/copyright-audit.test.ts:79-126`).
- [ ] Origem declarada manda; `autoral` com "MIA" no nome **não** resolve para a fonte MIA; legado `NULL` mantém a heurística (`apps/api/tests/copyright-audit.test.ts:149-160`).
- [ ] `POST` grava `fonte_origem`, `obra_terceiros`, revisor e data; `audit_logs` `draft.copyright_reviewed` na 1ª transição (`apps/api/tests/copyright-audit.test.ts:212-255`).
- [ ] Desmarcar limpa revisor/data; reconfirmar preserva e não duplica auditoria (`apps/api/tests/copyright-audit.test.ts:257`).
- [ ] MIA + CC BY-SA 4.0 sem credenciais ⇒ publish bloqueado com `CONTENT_VALIDATION_ERROR` (`apps/api/tests/copyright-audit.test.ts:406`).
- [ ] `obra_terceiros: true` força `tipo: 'guia'` no publish (`apps/api/tests/copyright-audit.test.ts:437`).
- [ ] O enum do pacote é a fonte única (sem duplicação no CMS) (`apps/api/tests/copyright-audit.test.ts:398`).
- [ ] UI: select de origem envia `fonte_origem`, créditos obrigatórios para MIA+CC e toggle trava o formato em guia (`apps/web/tests/copyright-provenance.test.tsx:127`, `:162`, `:217`).
- [ ] `Draft` hidratado expõe `copyrightReviewedBy/ByName/At` (`apps/api/tests/copyright-audit.test.ts:212`).
- [ ] Regressão: conteúdo legado sem os campos continua listável e publicável quando atende às regras vigentes.

## 9. Premissas, ambiguidades e decisões abertas

| # | Tipo | Descrição | Decisão adotada / quem decide |
| :--- | :--- | :--- | :--- |
| P1 | Premissa | `revisao_direitos_autorais: true` é a **atestação** de quem revisa/publica (`revisor`/`webmaster`), não um parecer jurídico. O autor declara proveniência/créditos; não atesta os direitos da própria obra (D1). | `@arq` — comunicar no runbook editorial. |
| P2 | Premissa | O acervo do site é a referência para o frontmatter; o CMS não reescreve conteúdo legado. | ADR-0016 §2.6. |
| P3 | Premissa | O gate de negócio acontece no publish, então o erro aparece como falha de PR/CI, não no save. | ADR-0016 §2.5; UI antecipa via schema. |
| D1 | **Decidida** (20/12/2026) | **Auto-declaração sem segundo revisor:** qualquer papel que editava o rascunho marcava a revisão de direitos e ficava registrado como responsável. **Decisão: exigir `revisor`/`webmaster`** — `escritor` recebe `403 FORBIDDEN_COPYRIGHT_REVIEW` na transição `false → true` (POST e PATCH); rascunho já atestado segue editável e preserva o carimbo (B12); a UI deixa o checkbox somente leitura para o autor. Alternativas descartadas e residual em ADR-0016 §8. | `@arq` — implementada no PR #118 (`7f5bbca`); ADR-0016 §8; testes do bloco D1 em `apps/api/tests/copyright-audit.test.ts`; pendente só a ratificação do PO junto com o ADR. |
| D2 | Aberta | **Legado `NULL` permanente:** itens antigos só são classificados quando editados; não há relatório de pendentes no CMS. Criar listagem/relatório? | PO — dívida declarada em ADR-0016 R3. |
| D3 | Aberta | **Licença por mídia:** assets têm licença própria? Hoje a licença é do conteúdo. | PO — avaliar spec de mídia. |
| D4 | Aberta | **UI não bloqueia o save:** o rascunho pode ser salvo incoerente; só o publish barra. É o comportamento desejado? | `@arq` — documentado; sem mudança proposta. |
| O1 | Observação | `obra_terceiros` default `false` e `NULL` de `fonte_origem` são compatíveis com o acervo existente; não há migração de dados. | `@arq` |

## 10. Histórico

| Data | Status | Evento | Ref |
| :--- | :--- | :--- | :--- |
| 20/12/2026 | implementado | Retro-spec criada pelo `@arq` (Onda 2, lote 2) a partir do código em produção; `risco_efetivo: alto` (contrato cross-repo + PII de revisor + risco jurídico), ADR-0016 | `t_f751524f` |
| 20/12/2026 | implementado | **D1 fechada** (achado C1 do review): atestação da revisão de direitos por `revisor`/`webmaster` — B8/B12, STRIDE-E e tabela de erros atualizados; contrato e residual em ADR-0016 §8 | `t_81574db9`; PR #118 (`7f5bbca`) |
