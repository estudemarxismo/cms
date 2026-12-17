# Handoff — Fase 2.5: Análise e Modelagem de Dados

- **Projeto:** `estudemarxismo/cms` — painel editorial (`central.estudemarxismo.com.br`)
- **Fase encerrada:** `Fase 2.5 — Análise e Modelagem de Dados` — análise completa de requisitos,
  escolha de tipos/estruturas, normalização (3FN e avaliação de BCNF/4FN/5FN), **aprovação do DER** e
  migração estrutural do SQLite/Drizzle **antes** dos editores estruturados (`#10`) e da Fase 3.
- **Período:** 15/12/2026 (20:10 → 21:56; issues fechadas) — milestone formalmente fechado em
  17/12/2026 01:57:55Z
- **Status:** **concluída**
- **Milestone (GitHub):** [`Fase 2.5 — Análise e Modelagem de Dados`](https://github.com/estudemarxismo/cms/milestone/6)
  (`milestone/6` — fechado, 2 issues, 0 abertas)
- **SHA final do bloco:** `b0c842e`
- **Issues concluídas:** `#28`, `#29`
- **Commits de referência:** `b0c842e` (implementação) · `b826c57` (persistência do DER em `docs/`)
- **Handoffs relacionados:** [Fase 2.6](HANDOFF_FASE_2_6_UX_DE_FORMULARIOS.md) ·
  [Etapa 0](HANDOFF_ETAPA_0_CONTRATOS_E_FUNDACAO.md) · [Fase 4](HANDOFF_FASE_4_HARDENING_E_GOLIVE.md)

---

## 1. Escopo entregue (issue → entrega → evidência)

| Issue | Título | Entrega | CI run | Evidência |
| :--- | :--- | :--- | :--- | :--- |
| [`#28`](https://github.com/estudemarxismo/cms/issues/28) | Fase 2.5.1 — Análise de domínio, normalização (3FN+) e **proposta de DER** para aprovação | **sem commit próprio** — artefato consolidado em [`../modelagem-dados-der.md`](../modelagem-dados-der.md) | — | Documento versionado em `b826c57` (`git log --diff-filter=A -- docs/modelagem-dados-der.md`) |
| [`#29`](https://github.com/estudemarxismo/cms/issues/29) | Fase 2.5.2 — Implementação da modelagem relacional aprovada, **migrações versionadas** e adaptação da API | `b0c842e` | **não rastreado** | `apps/api/src/db/migrations/`, `apps/api/src/db/schema.ts`, [`../modelagem-dados-der.md`](../modelagem-dados-der.md) |

**Notas de evidência:**

- **`#28` (pesquisa/proposta) não tem commit de código.** O produto da análise é o documento
  [`../modelagem-dados-der.md`](../modelagem-dados-der.md), que entrou no repositório no commit
  `b826c57` (persistência das definições globais, issue `#34`) — o commit de `#34` é o veículo, não a
  autoria da decisão.
- **CI de `b0c842e`: não rastreado.** O run correspondente ao SHA não aparece em
  `gh run list --commit b0c842e` (nem na listagem geral) — não há evidência de CI para este commit, e
  não inventamos uma.
- O commit `b0c842e` (`feat(db,api): implementa modelagem relacional normalizada e migracoes`) é a
  **fronteira prática** entre a Fase 2 e a Fase 2.5: substitui as migrações ad-hoc
  (`ensureColumnExists`) por migrações SQL **versionadas** com tabela de controle.

---

## 2. Decisões consolidadas

- **D25-1 — Normalizar antes de crescer.** O banco foi levado a 3FN (com avaliação explícita de
  BCNF/4FN/5FN) **antes** dos editores de Glossário/Trilhas/Timeline e do painel do Webmaster — a
  alternativa (adicionar tabelas conforme a necessidade) foi rejeitada por custo evolutivo.
  *Fonte:* [`../modelagem-dados-der.md`](../modelagem-dados-der.md), issue `#28`.
- **D25-2 — Migrações SQL versionadas com checksum.** Substituição de `ensureColumnExists` por
  migrações numeradas com tabela de controle; o checksum **por conteúdo** e o *auto-heal* vieram depois
  na Fase 4.8 / `#58` (`47bae54`). *Fonte:* `b0c842e`, `47bae54`,
  [Fase 4](HANDOFF_FASE_4_HARDENING_E_GOLIVE.md).
- **D25-3 — Soft delete universal no nível do schema.** Índices parciais e `UNIQUE` compostos
  convivem com `deleted_at`, preservando a regra "nunca exclusão física" (`#25`). *Fonte:*
  [`../modelagem-dados-der.md`](../modelagem-dados-der.md), [`../../AGENTS.md`](../../AGENTS.md).
- **D25-4 — A fronteira SQLite ↔ Git/MDX é explícita.** O SQLite guarda o **estado editorial**; o
  conteúdo publicável é serializado para o `site` (MDX/JSON). Nada de conteúdo canônico só no banco.
  *Fonte:* [`../modelagem-dados-der.md`](../modelagem-dados-der.md),
  [`../arquitetura-cms.md`](../arquitetura-cms.md).

---

## 3. Operações

- **Sem mudança de produção nesta fase.** O banco de produção (VPS/Coolify) recebeu as migrações
  versionadas no deploy seguinte; o procedimento de migração/rollback está em
  [`../runbooks/deploy-rollback.md`](../runbooks/deploy-rollback.md) e o cuidado com **WAL** em
  [`../runbooks/backup-restore.md`](../runbooks/backup-restore.md).
- **Backfill:** a migração foi desenhada para **não perder dados** existentes (`drafts.payload_json`,
  `audit_logs`, `review_comments`, `media_assets`), conforme o escopo da `#29`.

---

## 4. Pendências

- **Nenhuma pendência aberta nesta fase** — as duas issues foram concluídas e o milestone está fechado.
- Herdadas (não são dívida da Fase 2.5, são evolução natural do schema):
  - **Higiene de schema** (`#58`, Fase 4.8): checksum por conteúdo, `UNIQUE(revision_id, step_order)`,
    remoção da tabela `role_permissions` → ver [Fase 4](HANDOFF_FASE_4_HARDENING_E_GOLIVE.md).
  - **Índices de performance** (`#70`, Fase 6): migração `0008_perf_indexes` → ver
    [Fase 6](HANDOFF_FASE_6_EXCELENCIA.md).
  - **Coluna morta** `users.last_login_at` removida depois pela migração `0007` (`#68`, Fase 6).

---

## 5. Como verificar (reprodutível)

```bash
npm install
npm run lint
npm run typecheck
npm test        # inclui os testes de integração do banco/migrações
npm run build
```

Pontos específicos desta fase:

- **DER:** leia [`../modelagem-dados-der.md`](../modelagem-dados-der.md) e confira cada entidade no
  `apps/api/src/db/schema.ts` — FKs, `CHECK`, índices parciais e unicidade composta.
- **Migrações versionadas:** inspecione `apps/api/src/db/migrations/` (numeradas, com checksum) e a
  tabela de controle de migrações; um banco novo deve subir do zero aplicando todas em ordem.
- **Soft delete:** nenhuma consulta de listagem deve retornar linhas com `deleted_at` preenchido, exceto
  nas visões explícitas (`onlyDeleted`/`includeDeleted`).
- **Sem perda de dados:** rode a suíte de integração que cria um banco legado e aplica o backfill.
