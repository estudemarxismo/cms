# ADR-0004 — Domínio Webmaster no workflow editorial: fluxo de 2 alvos + autopublicação auditada

- **Status:** Aprovado (16/12/2026 — decisão do dono)
- **Data:** 16/12/2026
- **Aprovação:** o dono (Pedro) aprovou a direção em 16/12/2026, registrada no `clarify` do card Kanban `t_a9ffc7c5`: *"mesmo fluxo de revisão; o Webmaster submete via PR como os outros papéis, mas com autopublicação permitida após revisão própria registrada no `audit_log` (4-olhos documentado, governance)"*.
- **Card Kanban:** `t_a9ffc7c5` (tenant `estudemarxismo`)
- **Issues relacionadas:** CMS `#37` (Etapa 0.2 — esta decisão), CMS `#12`/`#13`/`#14` (Etapa 3 — editores do Webmaster: Cabeçalho, Rodapé, Categorias/FAQ/Páginas), CMS `#39` (Etapa 0.4 — máquina de estados inviolável), CMS `#29` (RtDv v2 — modelagem relacional)
- **Autores:** `@tl` (Tech Lead) — a partir da Auditoria Squad Tech (15/12/2026) e da decisão do dono (16/12/2026)
- **Modelo de referência:** `adr-0001-extracao-shared.md` (convenção do `docs/adr/README.md`)

---

## 1. Contexto

A auditoria técnica do Squad Tech (15/12/2026) registrou uma **ambiguidade no workflow editorial**: o papel **Webmaster** administra conteúdo **estruturado** (páginas institucionais, cabeçalho/rodapé, categorias, FAQ) e, na Fase 3 (`#12`–`#14`), ganharia editores próprios. Ficou em aberto **como o Webmaster se submete ao fluxo de revisão**:

- **Revisões próprias?** O Webmaster revisa o próprio trabalho? Isso quebraria o princípio de *4 olhos*?
- **Scope solto?** O Webmaster ignora a revisão e publica direto? Isso **perde a trilha** de auditoria e viola o *governance*.

Fatos verificados na auditoria:

| Fato | Evidência |
| :--- | :--- |
| O modelo relacional já separa `editorial_reviews` / `review_comments` / `revision_events` / `publish_requests` por *Arc FK* (`content_revision_id` **XOR** `page_revision_id`) | `docs/modelagem-dados-der.md` §3.3, §6.6 |
| A trilha de auditoria de segurança já existe e é append-only | `audit_logs` (DER 1, `docs/modelagem-dados-der.md` §6.2) |
| O motor de PR (motor Git/ZOD + GitHub App) já é **idêntico para todos os papéis** — o Webmaster já abre PR de `webmaster/...` | `publish_requests.branch_name`: `editorial/... \| webmaster/...` |
| A **máquina de estados** (Etapa 0.4, `#39`) bloqueia publicar sem a revisão registrada — é inviolável por design | card `#39`, ADR-0002 (contexto) e regra de transição |

Autenticação e autorização já distinguem o papel — `roles.code` ∈ `escritor | revisor | webmaster` (`docs/modelagem-dados-der.md` §6.2).

Restrições que condicionam a decisão:

1. **Organização de 1 pessoa (Pedro).** Exigir revisão obrigatória por um **terceiro** para o Webmaster é operacionalmente inviável hoje — não há um segundo humano com o papel `revisor`.
2. **Governança e rastreabilidade são inegociáveis.** Toda publicação precisa deixar **trilha auditável** (guardrails do `AGENTS.md`; `#37`).
3. **O fluxo de 2 alvos vale para todos.** Conteúdo do acervo **e** conteúdo estruturado passam pelo mesmo ciclo `submissão → revisão → PR → deploy`.

**O que já está decidido fora deste ADR:** o fluxo de 2 alvos em si, o motor de PR único por papel e a máquina de estados inviolável (`#39`). Este ADR **apenas resolve a exceção do Webmaster** dentro desse fluxo.

---

## 2. Decisão

**Adotar o fluxo editorial de 2 alvos para TODOS os papéis — inclusive o Webmaster —, com uma única exceção explícita e auditável: o Webmaster pode autopublicar (revisão própria) desde que o *self-review* e a publicação sejam obrigatoriamente registrados no `audit_log`.**

1. **Fluxo geral (todos os papéis, inclusive Webmaster):** `rascunho → submetido → em revisão → PR (GitHub App) → merge → deploy`. O Webmaster **submete via PR como qualquer outro papel**; não há atalho que evite a submissão e o PR.

2. **Exceção única — autopublicação do Webmaster (4-olhos documentado):** quando não há um revisor terceiro disponível, o **próprio Webmaster** pode assumir a revisão (`editorial_reviews.reviewer_id` = autor da revisão), **desde que**:
   - o parecer seja marcado como **self-review** (`editorial_reviews.is_self_review = 1`);
   - o parecer tenha **`summary_note` obrigatório** (o porquê/justificativa fica registrado, não é aprovação silenciosa);
   - **`audit_logs`** registre, no mínimo, dois eventos: `editorial.self_review` (com `metadata_json` contendo `review_id`, `revision_id`, `decision`) e `*.published` (com `publish_request_id`, `commit_sha`, `pr_number`).

3. **Sem revisão registrada = bloqueio.** A máquina de estados (`#39`) **bloqueia** a transição para `published` se não houver `editorial_reviews` com `decision = 'approved'` (de terceiro ou, no caso Webmaster, o self-review registrado). Isso é o *enforcement* de máquina — a exceção não abre uma porta sem trilha.

4. **Autopublicação restrita ao papel Webmaster.** A validação (`CHECK`/trigger na gravação) impede `is_self_review = 1` quando o papel do revisor **não** é `webmaster`. Qualquer outro papel que tente revisar o próprio material é rejeitado.

5. **`publisher == reviewer` é permitido — e explícito.** Em autopublicação, `publish_requests.requested_by` é o mesmo usuário que assinou o self-review; a igualdade é **marcada** (`is_self_published = 1`), nunca implícita. A igualdade de identidades deixa de ser um sinal de fraude oculta e passa a ser um **fato auditável**.

> **Resumo em uma frase:** o fluxo de 2 alvos vale para todos; a única exceção do dono é a **autopublicação do Webmaster**, sempre **registrada** (self-review + publish no `audit_log`) e **auditável**.

---

## 3. Alternativas consideradas

| Alternativa | Por que foi descartada |
| :--- | :--- |
| **Scope solto (Webmaster ignora a revisão e publica direto)** | **Rejeitada.** Perde a trilha de auditoria, quebra o *governance* e a rastreabilidade exigida pelo `AGENTS.md` e pela issue `#37`. Um "papel mágico" sem registro é exatamente o risco que a auditoria apontou. |
| **Revisão obrigatória sempre por um terceiro (revisor)** | **Inviável hoje.** A organização é de **1 pessoa**; não há segundo humano com o papel `revisor`. Tornaria o Webmaster um gargalo intransponível e bloquearia a Fase 3 (`#12`–`#14`). |
| **Autopublicação livre, sem registro no `audit_log`** | **Rejeitada.** É a "autoaprovação silenciosa" contra a qual a auditoria alertou. Sem registro, não há como distinguir uma decisão legítima do dono de uma fraude/erro. |
| **Criar um papel `webmaster_reviewer` dedicado** | **Rejeitada (YAGNI).** Adiciona RBAC e tabelas para um cenário que só faz sentido quando houver equipe. Pode ser reavaliado no futuro via novo ADR (supersede) se a org crescer. |
| **Campos booleanos implícitos na UI, sem coluna no banco** | **Rejeitada.** A trilha precisa viver no **banco** (auditável por SQL/backup), não na UI. Decisão de governance não pode depender de estado de frontend. |

---

## 4. Consequências

### 4.1. Consequências de modelo de dados (4 tabelas)

A decisão **não** cria tabelas novas; ela **qualifica** as 4 tabelas de workflow já existentes (`docs/modelagem-dados-der.md` §6.6). Consequências por tabela:

| Tabela | Consequência |
| :--- | :--- |
| **`editorial_reviews`** | Nova coluna **`is_self_review INTEGER NOT NULL DEFAULT 0 CHECK (is_self_review IN (0,1))`**. O `reviewer_id` **pode** ser igual ao autor da revisão **somente** quando o revisor tem `roles.code = 'webmaster'` (validação de gravação). Em `is_self_review = 1`, **`summary_note` passa a ser obrigatório** (parecer justificado — sem aprovação silenciosa). |
| **`review_comments`** | Sem mudança de coluna. **Regra de negócio:** comentários de self-review (`author_id` = autor da revisão sob `is_self_review = 1`) são **permitidos e esperados** — documentam a checagem da própria submissão. |
| **`revision_events`** | Novo valor no enum `event_type`: **`self_reviewed`** (evento explícito de self-review), além de `approved`/`published` já existentes. A linha do tempo passa a registrar, sem ambiguidade, o momento e o autor da autopublicação. |
| **`publish_requests`** | Nova coluna **`is_self_published INTEGER NOT NULL DEFAULT 0 CHECK (is_self_published IN (0,1))`**. Em autopublicação, `requested_by` é o **mesmo** usuário do self-review e `is_self_published = 1` **torna a igualdade explícita** (`publisher == reviewer`), em vez de deixá-la implícita e ambígua. |

Como **corolário** (fora das 4 tabelas, mas exigido pela decisão): **`audit_logs`** ganha os `action` values **`editorial.self_review`** e o já previsto **`<entity>.published`**, com `metadata_json` carregando `review_id`, `revision_id`, `decision`, `publish_request_id`, `commit_sha`, `pr_number`.

### 4.2. Consequências gerais

- **Positivas:**
  - Fecha a ambiguidade da auditoria: um único fluxo (2 alvos) para todos, com uma exceção **explícita**.
  - A autopublicação do Webmaster deixa de ser um risco de "aprovação silenciosa" e passa a ser um **fato auditável** (self-review + publish em `audit_log`).
  - Rastreabilidade completa: por SQL é possível responder *"quem revisou, quem publicou e foi self-review?"* de qualquer item.
  - Zero custo para os outros papéis (`escritor`/`revisor`): `is_self_review`/`is_self_published` ficam `0` por padrão.
- **Negativas / custos:**
  - Duas colunas booleanas novas + uma validação de papel na gravação + dois `action` values de auditoria a implementar (Fase 3).
  - A tela de revisão (`#15`) precisará **marcar visualmente** o self-review para que a equipe veja que aquela aprovação não teve um segundo par.
- **Neutras / a observar:**
  - A exceção é **restrita ao papel Webmaster**; se a org crescer, o cenário "revisor terceiro para o Webmaster" pode ser reavaliado (novo ADR).
  - O `summary_note` obrigatório em self-review aumenta levemente o atrito — deliberado (o atrito é a garantia de governance).

---

## 5. Riscos e mitigações

| # | Risco | Prob. | Impacto | Mitigação |
| :--- | :--- | :--- | :--- | :--- |
| R1 | Autopublicação virar aprovação silenciosa por falta de registro | baixa | alto | Registro obrigatório no `audit_log` + `summary_note` obrigatório + máquina de estados (`#39`) bloqueia publicar sem revisão registrada |
| R2 | Outro papel forjar `is_self_review = 1` | baixa | alto | Validação de papel na gravação: `is_self_review = 1` só é aceito quando `roles.code = 'webmaster'` |
| R3 | `publisher == reviewer` passar despercebido na revisão humana | média | médio | Coluna `is_self_published` explícita + marcação visual na tela de revisão (`#15`) |
| R4 | Divergência entre a coluna `is_self_review` e o `audit_log` | baixa | médio | Ambas as escritas ocorrem no **mesmo fluxo transacional** (ADR-0002, `withTransaction`) — sem estado parcial |
| R5 | Futuro cenário de equipe exigir revisor terceiro para o Webmaster | baixa | baixo | Reavaliar em novo ADR (supersede) quando houver mais de um humano com papel `revisor` |

---

## 6. Plano de execução

Decisão de **documentação/governance** (Etapa 0.2). **Nenhum código de aplicação** é alterado por este ADR.

1. **Agora (Etapa 0.2):** persistir esta ADR + nota de decisão no `docs/modelagem-dados-der.md` (§9) e no índice de ADRs. *(este card)*
2. **Fase 3 (`#12`–`#14`):** implementar as colunas `editorial_reviews.is_self_review` e `publish_requests.is_self_published`, o valor `self_reviewed` em `revision_events.event_type`, a validação de papel do self-review e os `action` values de `audit_log` — tudo dentro do fluxo transacional (`#38`).
3. **Fase 3 (`#15`):** marcar visualmente o self-review na tela de revisão editorial.
4. **Gate:** docs-only → `npm run lint` na raiz como *sanity* (`typecheck`/`test`/`build` não afetados).

---

## 7. Decisões do dono

- **Decisão tomada (Pedro, 16/12/2026, registro no `clarify` do card `t_a9ffc7c5`):** mesmo fluxo de revisão para todos os papéis; exceção única = **autopublicação do Webmaster após revisão própria registrada no `audit_log`** ("4-olhos documentado, governance").
- **Status deste ADR ajustado para `Aprovado (16/12/2026 — decisão do dono)`** com base nessa decisão.
- **Commit/push:** a ser feito no card do `@pm` (guardrail: nada é commitado sem aval/etapa do dono).
