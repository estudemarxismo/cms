# ADR-0016 — Copyright auditável: proveniência canônica (`fonte_origem`), obra de terceiros e registro nominal da revisão de direitos

- **Status:** Proposto
- **Data:** 20/12/2026
- **Aprovação:** — (ADR retroativo: a decisão da issue `#52` já está em produção; ratificação formal do texto pendente do PO — plano v2, Onda 1 item 7)
- **Card Kanban:** `t_81230f51` (tenant `estudemarxismo`)
- **Issues relacionadas:** CMS `#52` (Fase 3.6 — copyright auditável: `fonte_origem` canônica, créditos obrigatórios e registro de revisão de direitos autorais)
- **Relacionados:** `adr-0001-extracao-shared.md` (schemas como fonte única), `adr-0002-transacoes-atomicas-escrita.md` (gravação em transação)
- **Autores:** `@arq` (retro-ADR), a partir do código em produção em `cms@f930896`
- **Supersedes:** —
- **Emendas:** `§8 — Emenda D1: atestação da revisão de direitos por papel` (20/12/2026, card `t_81574db9`; **implementada** no PR #118 — pendente de ratificação do PO junto com o ADR)

---

## 1. Contexto

O acervo do Estude Marxismo reproduz e traduz material do **MIA (Marxists Internet Archive)** e publica conteúdo autoral. A auditoria Squad Tech (achado **C11**) apontou dois problemas no controle de direitos:

1. `revisao_direitos_autorais` era um **booleano anônimo** — dizia "revisado", mas não **quem** revisou nem **quando**.
2. A detecção de origem MIA era uma **regex sobre texto livre** (`isMiaSource("…MIA")`): contornável (basta escrever "MIA" no nome da fonte) e sujeita a falso-positivo (conteúdo autoral que apenas *cita* o MIA era classificado como acervo MIA).

A `#52` fechou o achado. Este ADR registra a decisão — que hoje existe apenas no código e nos documentos vivos.

### 1.1. Fatos verificados (evidência `path:line`)

| Fato | Evidência |
| :--- | :--- |
| A migração `0011` acrescenta a `content_revisions`: `fonte_origem` com `CHECK IN ('mia','autoral','outro')`, `obra_terceiros` (`NOT NULL DEFAULT 0`), `copyright_reviewed_by` (FK `users`) e `copyright_reviewed_at` | `apps/api/src/db/migrations/0011_copyright_audit.ts:21-32` |
| O schema Drizzle declara as mesmas colunas (origem, obra de terceiros, responsável e data da revisão) | `apps/api/src/db/schema.ts:279-286` |
| O `POST`/`PATCH /api/drafts` grava `fonte_origem`, `obra_terceiros` e, na transição `false → true` da revisão, o **responsável + data** (preservados em reconfirmações, limpos ao desmarcar) | `apps/api/src/routes/drafts.ts:82` (`resolveCopyrightAuditFields`); carimbo em `:126`; guarda de papel da Emenda D1 em `:294` e `:845` |
| A transição de revisão gera auditoria `draft.copyright_reviewed` em `audit_logs` | `docs/arquitetura-cms.md:801-805` |
| O enum `FONTES_ORIGEM` e as regras (`MIA + CC BY-SA 4.0` exige tradutores/transcritores; `obra_terceiros: true → tipo: 'guia'`) vivem no `@estudemarxismo/shared` | `estudemarxismo/schemas` — `src/content-schemas.ts`; `docs/arquitetura-cms.md:806-815` |
| A validação de negócio roda **no servidor de publish** (`validateSiteContentPayload`, via `serializeContentEntry`) — um conteúdo em desacordo bloqueia o PR | `docs/arquitetura-cms.md:812-815`; `apps/api/src/git/serializer.ts` |
| O editor (`TextAnalysisEditor`) dirige a UI pelo enum; a obrigatoriedade de `fonte_url` segue a origem declarada; nenhuma regra é reimplementada na UI | `apps/web/src/components/TextAnalysisEditor.tsx`; `apps/web/tests/copyright-provenance.test.tsx` |
| O legado sem `fonte_origem` (`NULL`) continua legível e é semeado **uma vez** pela heurística antiga | `docs/arquitetura-cms.md:818-820`; migração `0011` |

### 1.2. O que está em jogo

- **Direito autoral e LGPD:** publicar obra de terceiros sem crédito é risco jurídico e reputacional; o CMS precisa registrar a declaração de origem e a revisão por uma pessoa identificada.
- **Fonte única de regra:** a mesma regra precisa valer no editor (UX) e no publish (gate do PR) — se divergirem, o conteúdo passa na tela e falha no PR (ou pior, passa nos dois).
- **Compatibilidade:** o acervo legado tem centenas de itens sem o campo; a migração não pode exigir reclassificação em massa.

---

## 2. Decisão

1. **Proveniência é dado estruturado, não heurística.** `content_revisions.fonte_origem` aceita exatamente `mia | autoral | outro` (ou `NULL` para legado não classificado). A regex sobre texto livre deixa de ser a fonte de verdade; permanece apenas como semeação única de compatibilidade para itens antigos.

2. **Obra de terceiros é um campo explícito.** `obra_terceiros` (booleano, default `false`) marca conteúdo que reproduz integralmente obra de terceiros e **força** `tipo: 'guia'` no schema de análise.

3. **A revisão de direitos tem responsável e data.** `copyright_reviewed_by` (FK `users`) e `copyright_reviewed_at` são gravados na transição `false → true` do aceite, no mesmo `POST/PATCH` do rascunho; reconfirmações preservam os valores, desmarcar limpa. A operação é auditada (`draft.copyright_reviewed`).

4. **As regras de negócio vivem no `@estudemarxismo/shared`.** `FONTES_ORIGEM`, a exigência de créditos (`tradutores`/`transcritores_mia`) para **MIA + CC BY-SA 4.0** e a regra `obra_terceiros → guia` são definidas uma única vez no pacote e consumidas pelo CMS — sem enum duplicado, sem regra paralela na UI.

5. **O gate é no servidor.** `validateSiteContentPayload` roda na serialização do publish e bloqueia o PR quando a regra não é atendida. A UI antecipa a mensagem (mesma fonte), mas não é a autoridade.

6. **Migração aditiva e idempotente.** `0011` só adiciona colunas (nada de reescrever dados), com guarda por `PRAGMA table_info`; o acervo legado continua válido com `fonte_origem = NULL`.

7. **A UI não reimplementa regra.** O select de origem é alimentado pelo enum do shared; a obrigatoriedade de `fonte_url` e dos créditos vem do schema, e o erro exibido é o do schema.

8. **A atestação da revisão é do papel de publicação (Emenda D1, `§8`).** `copyright_reviewed_by` só pode ser carimbado por `revisor`/`webmaster` — os papéis que publicam via PR. O `escritor` declara proveniência e créditos, mas não atesta os direitos da própria obra: `POST`/`PATCH /api/drafts` respondem `403 FORBIDDEN_COPYRIGHT_REVIEW` na tentativa de levar `revisao_direitos_autorais` de `false` para `true`.

---

## 3. Alternativas consideradas

| Alternativa | Por que foi descartada |
| :--- | :--- |
| **Manter a heurística de regex sobre `fonte_nome`** | Contornável e com falso-positivo; o próprio nome do arquivo/URL decidia a classificação. Não serve como registro de conformidade. |
| **Guardar origem como texto livre** | Sem consultabilidade (`WHERE fonte_origem = 'mia'`), sem validação e sem base para relatório. |
| **Manter só o booleano de revisão** | "Revisado" sem responsável nem data não é auditável; não responde "quem aprovou este crédito?". |
| **Validar apenas no editor (cliente)** | Bypass pela API; o conteúdo chegaria ao PR sem crédito. O gate precisa ser server-side. |
| **Criar um enum local no CMS** | Duplicaria o contrato; CMS e site divergiriam na primeira mudança. O shared é a fonte única (ADR-0001). |
| **Reclassificar todo o legado na migração** | Impossível sem revisão humana; a migração aditiva + semeadura única preserva o acervo e não exige mutirão. |
| **Licença por mídia em vez de por conteúdo** | Resolve um problema diferente (licença do asset). O direito do **texto** é do conteúdo; ambos podem coexistir. |
| **Manter a auto-declaração e compensar só com amostragem editorial** | A amostragem é um controle **a posteriori** e dependente de disciplina manual; não impede a publicação — só a detecta depois. Com o gate de papel custando uma guarda no servidor, aceitar o risco sem o gate seria pagar auditoria para não ter controle (Emenda D1, `§8`). |
| **Gate condicional: exigir segundo papel só para `mia`/`obra_terceiros`** | Contornável por construção: quem edita o rascunho também controla `fonte_origem` e `obra_terceiros`. Bastaria declarar `autoral` para se auto-atestar — falsa sensação de controle, com o dobro de regra (Emenda D1, `§8`). |
| **Separar "declaração do autor" e "atestação do revisor" em dois campos** | Exigiria novo contrato no `@estudemarxismo/shared` (release + bump de pin nos dois repositórios) para ganhar o mesmo efeito do gate por papel. Custo cross-repo sem ganho de segurança (Emenda D1, `§8`). |

---

## 4. Consequências

- **Positivas:**
  - Registro de conformidade: origem declarada, créditos exigidos por regra, revisor nominal e data, tudo auditado.
  - A regra é a mesma na UI e no publish; divergência deixa de ser possível por construção.
  - Consultável: dá para listar acervo MIA, obra de terceiros e revisões por responsável.
  - Legado preservado sem reclassificação em massa.

- **Negativas / custos:**
  - Mais campos no formulário e uma decisão editorial a mais para o autor (origem, créditos, obra de terceiros).
  - Itens legados com `fonte_origem = NULL` ficam "não classificados" até serem tocados — dívida explícita e visível.
  - Toda mudança de regra exige release do pacote `shared` e bump de pin nos consumidores.
  - O autor não fecha mais o próprio checklist de direitos: a confirmação passa a ser um ato de `revisor`/`webmaster` no fluxo de revisão (Emenda D1, `§8`). Custo de um clique para quem revisa; o autor segue salvando normalmente com o campo desmarcado.

- **Neutras / a observar:**
  - A heurística antiga ainda existe para semeadura de legado; não é fonte de verdade.
  - `copyright_reviewed_by`/`_at` são metadados de revisão, não uma trilha histórica completa — a trilha é `audit_logs`.
  - O gate roda no publish, então o bloqueio aparece como erro de PR/CI, não como erro de rascunho.
  - `copyright_reviewed_by` passa a ser, **por construção**, um papel de publicação (`revisor`/`webmaster`) — a UI de leitura ("Revisado por X em …") deixa de poder exibir um autor falando de si mesmo. Linhas legadas com carimbo de `escritor` **não** são reescritas (histórico preservado; `audit_logs` é a trilha).

---

## 5. Riscos e mitigações

| # | Risco | Prob. | Impacto | Mitigação |
| :--- | :--- | :--- | :--- | :--- |
| R1 | Autor declara origem errada (ex.: `autoral` para obra do MIA) | média | alto | Revisão nominal obrigatória (`copyright_reviewed_by`) + auditoria — **agora atestada por `revisor`/`webmaster`** (Emenda D1, `§8`); amostragem editorial; schema exige créditos no caso MIA + CC BY-SA. |
| R2 | Divergência de enum/regra entre CMS e site | baixa | alto | Enum e regras no `@estudemarxismo/shared`; guard de pin (`scripts/check-shared-pin.mjs`); validação no publish. |
| R3 | Legado nunca classificado (`NULL` permanente) | alta | médio | Semeadura única pela heurística + relatório de pendentes; classificação ao editar; dívida declarada. |
| R4 | `obra_terceiros` marcado por engano trava o tipo em `guia` | média | baixo | Regra no schema com mensagem clara; reversível no rascunho antes do publish. |
| R5 | Perda do vínculo de autoria da revisão ao desmarcar | baixa | médio | Limpeza intencional ao desmarcar + `audit_logs` preserva o evento histórico. |
| R6 | **Atestação de fachada**: o autor carimba a própria obra como "direitos revisados" (antes da Emenda D1) | alta → **baixa** | alto | Gate de papel: `POST`/`PATCH /api/drafts` respondem `403 FORBIDDEN_COPYRIGHT_REVIEW` para `escritor` na transição `false → true`; matriz HTTP por papel em `apps/api/tests/copyright-audit.test.ts` (`§8`). |

---

## 6. Plano de execução

**O ADR retroativo é docs-only** — a decisão da `#52` já está implementada. A **Emenda D1 (`§8`)** é a única parte que altera código, e está implementada no PR #118 (gate de papel no `POST`/`PATCH` + UI somente leitura para o autor).

1. **Este card (`t_81230f51`):** persistir o ADR como `Proposto` + linha no índice.
2. **Ratificação (PO):** promover para `Aceito (DD/MM/AAAA)` no GATE do plano v2.
3. **Onda 2 (@arq):** retro-spec `docs/specs/copyright-mia.md` (risco ALTO — contrato cross-repo + dados de terceiros) com STRIDE.
4. **Onda 2 (@sec):** retro-review da `#52` usando este ADR como fonte.
5. **Emenda D1 (`§8`, card `t_81574db9`):** gate de papel na atestação de direitos + UI somente leitura para o autor — implementado no PR #118 (`7f5bbca`).

---

## 7. Decisões do dono

- **Ratificar este ADR retroativo** (decisão da `#52`) — pendente.
- **Confirmar o enum `mia | autoral | outro`** como vocabulário editorial definitivo (novas origens exigem novo ADR/release do shared).
- **Aceitar a dívida do legado `NULL`** (classificação sob demanda ao editar) em vez de mutirão de reclassificação.
- **Ratificar a Emenda D1 (`§8`)**: a revisão de direitos é atestada por `revisor`/`webmaster`, não pelo autor — pendente (implementação já no PR #118).
- **Definir o gatilho de "quatro olhos"** (`§8.7`): exigir atestador ≠ autor só quando houver mais de uma pessoa publicando (hoje o time é pequeno e a regra seria teatro).

---

## 8. Emenda D1 — atestação da revisão de direitos por papel (20/12/2026)

- **Status da emenda:** **implementada** (`@arq`, card `t_81574db9`; PR #118, commit `7f5bbca`) — pendente de ratificação do PO junto com o ADR.
- **Origem:** achado **C1** do review `docs/reviews/copyright-mia-review.md` (retro-review `t_eec2c625`) e item **D1** da spec `docs/specs/copyright-mia.md` §9, que estavam abertos. O código cumpria o que estava escrito (B12 da spec); o risco era de **governança**, não de contrato.
- **Escopo:** `POST /api/drafts`, `PATCH /api/drafts/:id` (caminho de conteúdo) e o checkbox de direitos do editor de texto (`apps/web`).
- **Fora do escopo:** reescrever carimbos históricos; exigir que o atestador seja **pessoa diferente** do autor (`§8.7`).

### 8.1. O que foi medido (antes da emenda, `origin/main@f930896`)

| Fato | Evidência |
| :--- | :--- |
| `resolveCopyrightAuditFields` carimbava o **próprio ator** na transição `false → true` | `apps/api/src/routes/drafts.ts:102` → `copyrightReviewedBy: previous.copyrightReviewedBy ?? actorId` |
| O `POST` gravava o carimbo direto, sem passar pelo helper | `apps/api/src/routes/drafts.ts:426` → `copyrightReviewedBy: payload.revisao_direitos_autorais === true ? user.id : null` |
| A edição só olhava o **status** da revisão, não o papel | `apps/api/src/services/editorial-workflow.ts:143-153` (`canEditRevision`); `apps/api/src/routes/drafts.ts:747` |
| `escritor` edita o **próprio** rascunho em `draft`/`changes_requested` | `apps/api/src/routes/drafts.ts:753-755` |
| Quem **publica** é `revisor`/`webmaster` | `apps/api/src/routes/publish.ts:833` (`requireRole('revisor','webmaster')`) |
| A UI exigia o aceite de direitos de **todo** papel para o formulário ficar válido | `apps/web/src/components/TextAnalysisEditor.tsx:710` (`if (!revisaoDireitos)`) |

**Leitura:** o autor podia marcar "direitos revisados" na própria obra e o campo `copyright_reviewed_by` — exibido como "Revisado por X em …" — atestava a si mesmo. O portão de publicação era de papel (só `revisor`/`webmaster` publica), mas o **carimbo** não era.

### 8.2. Decisão

- **D1-a — a atestação é do papel de publicação.** `revisao_direitos_autorais` só pode transicionar `false → true` por `revisor` ou `webmaster`. Tentativa de `escritor` no `POST` ou no `PATCH` responde **`403 FORBIDDEN_COPYRIGHT_REVIEW`** e **nada é persistido** (sem carimbo, sem evento de auditoria).
- **D1-b — o autor não perde o fluxo.** `escritor` continua declarando `fonte_origem`, `fonte_url`, créditos e `obra_terceiros`, e continua salvando o rascunho com o campo desmarcado. A confirmação entra no ato de quem revisa/publica — o mesmo papel que já abre o PR.
- **D1-c — reconfirmação não sobrescreve (B12 preservado).** Um rascunho **já atestado** segue editável pelo autor; o `PATCH` dele mantém o carimbo de quem atestou. A guarda olha a **transição**, não o valor.
- **D1-d — sem migração, sem mudança de contrato.** Nenhuma coluna nova, nenhum campo novo no `Draft`; linhas antigas (inclusive carimbadas por `escritor`) ficam como estão.
- **D1-e — a UI não pode prometer o que a API nega.** O checkbox fica somente leitura para `escritor`, com aviso do papel que atesta; a validação do formulário do autor deixa de exigir o aceite.

### 8.3. Alternativas consideradas

Detalhe em `§3` (três linhas da Emenda D1). Em resumo: aceitar o residual com amostragem (controle só *a posteriori*), gate condicional por `mia`/`obra_terceiros` (contornável, porque o autor controla os dois campos) e dois campos separados (custo cross-repo de contrato sem ganho).

### 8.4. Consequências e trade-offs

- **Positivas:** o campo passa a significar o que o nome diz; o "checkbox pré-marcado" deixa de contaminar a decisão de quem publica; o PR #118 leva a matriz de testes por papel.
- **Negativas:** o escritor não fecha mais o próprio checklist; se ninguém revisar, o rascunho não fica "pronto" — o que é justamente o comportamento desejado para um portão de direitos.
- **Neutras:** `audit_logs` continua registrando `draft.copyright_reviewed` com `reviewedBy`/`reviewedAt` (agora sempre um papel de publicação).

### 8.5. Contrato de implementação (implementado)

| Item | Implementação |
| :--- | :--- |
| Predicado de papel | `canAttestCopyrightReview(role)` — `apps/api/src/routes/drafts.ts:73` |
| Guarda no `POST` | `apps/api/src/routes/drafts.ts:294` |
| Guarda no `PATCH` (transição) | `apps/api/src/routes/drafts.ts:845` |
| Erro | `403` `{ "error": "FORBIDDEN_COPYRIGHT_REVIEW", "message": "…" }` |
| UI | `canAttestCopyright` em `apps/web/src/components/TextAnalysisEditor.tsx` (checkbox `disabled` + aviso) |
| Documentação viva | `docs/arquitetura-cms.md` §"Copyright auditável" |

### 8.6. Critérios de aceite (testes obrigatórios)

`apps/api/tests/copyright-audit.test.ts`, bloco "Issue #52 / D1":

| # | Teste | Prova |
| :--- | :--- | :--- |
| 1 | `escritor` não cria rascunho já atestado (403) e nada é persistido | `POST` bloqueado **antes** de qualquer escrita |
| 2 | `escritor` não transiciona `false → true` (403) e o carimbo fica nulo | `PATCH` bloqueado; sem evento `draft.copyright_reviewed` |
| 3 | `escritor` continua salvando com o campo desmarcado | fluxo do autor intacto |
| 4 | `revisor` atesta e o carimbo é o dele | happy path do papel de publicação |
| 5 | `escritor` salva rascunho já atestado sem sobrescrever o carimbo | B12 preservado (D1-c) |

### 8.7. O que esta emenda **não** resolve

- **Revisor-autor atestando a si mesmo.** A regra é de **papel**, não de pessoa: um `revisor` que também escreveu pode atestar a própria obra. Com um time de uma pessoa que publica, exigir "atestador ≠ autor" seria teatro; o gatilho para endurecer é **≥ 2 pessoas publicando** (decisão do dono, `§7`).
- **Carimbos históricos.** Linhas anteriores à emenda mantêm o carimbo que tinham (a trilha é `audit_logs`); não há reescrita de dados.
- **Relatório de atestações por papel.** A consulta existe (`WHERE copyright_reviewed_by IN (…revisores…)`), mas não há tela/relatório — é dívida de observabilidade, não de controle.
