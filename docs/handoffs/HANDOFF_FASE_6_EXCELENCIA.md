# Handoff — Fase 6: Excelência (código enxuto, performance e documentação replicável)

- **Projeto:** `estudemarxismo/cms` — painel editorial (`central.estudemarxismo.com.br`)
- **Fase encerrada:** `Fase 6 — Excelência: código enxuto, performance e documentação replicável` —
  diretriz do dono (16/12/2026): *"não basta funcionar — código no melhor estado e documentação completa
  o bastante para replicar os projetos apenas lendo a doc"*.
- **Período:** 16/12/2026 (17:15) → 17/12/2026 (01:53)
- **Status:** **concluída**
- **Milestone (GitHub):** [`Fase 6 — Excelência`](https://github.com/estudemarxismo/cms/milestone/9)
  (`milestone/9` — fechado em 17/12/2026 01:57:54Z, 9 issues, 0 abertas)
- **SHA final do bloco:** `be62b68`
- **Issues concluídas:** `#57`, `#65`, `#66`, `#67`, `#68`, `#69`, `#70`, `#71`, `#72` (milestone) +
  `#73` (sem milestone; escopo `#66–#73`) + `#47` parte A (variantes de imagem)
- **Commits de referência:** `4d66b10`, `46327b0`, `344c5a0`, `dcc6645`, `d4949ea`, `b9d4e8a`,
  `065427c`, `5a43678`, `0e549c6`, `c63e369`, `fb56256`, `f7c83a2`, `be62b68`
- **Handoffs relacionados:** [Fase 4](HANDOFF_FASE_4_HARDENING_E_GOLIVE.md) ·
  [Onda de Produção 17/12](HANDOFF_ONDA_PRODUCAO_17_12.md)

---

## 1. Escopo entregue (issue → entrega → evidência)

| Issue | Título | SHA | CI run | Arquivos-chave |
| :--- | :--- | :--- | :--- | :--- |
| [`#73`](https://github.com/estudemarxismo/cms/issues/73) | [Docs] `CHANGELOG.md` curado + Releases com notas automáticas + workflow `cut-release` | `4d66b10` | [`49856683569`](https://github.com/estudemarxismo/cms/actions/runs/49856683569) + *Cut Release* [`49857397816`](https://github.com/estudemarxismo/cms/actions/runs/49857397816) | [`../../CHANGELOG.md`](../../CHANGELOG.md), `.github/workflows/cut-release.yml`, [`../README.md`](../README.md) |
| [`#65`](https://github.com/estudemarxismo/cms/issues/65) | [Docs] Guia de Reconstrução do CMS (zero → deploy) | `46327b0` (+`344c5a0`, `dcc6645`) | [`49861375844`](https://github.com/estudemarxismo/cms/actions/runs/49861375844) (+[`49864108289`](https://github.com/estudemarxismo/cms/actions/runs/49864108289)) | [`../RECONSTRUCAO.md`](../RECONSTRUCAO.md) |
| [`#57`](https://github.com/estudemarxismo/cms/issues/57) | [Perf] Bundle do CMS web: *lazy* dos editores + `manualChunks` + budget no CI | `d4949ea` | [`49865393651`](https://github.com/estudemarxismo/cms/actions/runs/49865393651) | `apps/web/src/**`, `scripts/check-bundle-budget.mjs`, [`../adr/adr-0006-code-splitting-bundle-budget.md`](../adr/adr-0006-code-splitting-bundle-budget.md) |
| [`#68`](https://github.com/estudemarxismo/cms/issues/68) | [Code] Remover código morto e detritos | `b9d4e8a` | [`49888047093`](https://github.com/estudemarxismo/cms/actions/runs/49888047093) | `apps/api/src/db/migrations/0007_drop_dead_users_last_login_at.ts`, `apps/api/src/services/media-publish.ts`, `apps/api/src/db/schema.ts`, [`../limpeza-fase6.md`](../limpeza-fase6.md) |
| [`#67`](https://github.com/estudemarxismo/cms/issues/67) | [Docs] Runbooks operacionais | `065427c` | [`49890513361`](https://github.com/estudemarxismo/cms/actions/runs/49890513361) | [`../runbooks/deploy-rollback.md`](../runbooks/deploy-rollback.md), [`../runbooks/backup-restore.md`](../runbooks/backup-restore.md), [`../runbooks/incidentes.md`](../runbooks/incidentes.md), [`../runbooks/github-app.md`](../runbooks/github-app.md), [`../runbooks/rotacao-segredos.md`](../runbooks/rotacao-segredos.md) |
| [`#66`](https://github.com/estudemarxismo/cms/issues/66) | [Docs] TSDoc/JSDoc em 100% dos exports públicos | `5a43678` | [`49897308917`](https://github.com/estudemarxismo/cms/actions/runs/49897308917) | `apps/api/src/**`, `apps/web/src/lib/**`, `scripts/check-exports-doc.mjs` |
| [`#71`](https://github.com/estudemarxismo/cms/issues/71) | [Quality] Gates de qualidade no CI | `0e549c6` | [`49901977655`](https://github.com/estudemarxismo/cms/actions/runs/49901977655) | `.github/workflows/ci.yml`, `.markdownlint-cli2.jsonc`, `eslint.config.mjs`, `tsconfig.base.json`, `scripts/loc-report.mjs`, [`../loc.md`](../loc.md), [`../padroes-componentes-e-decisoes.md`](../padroes-componentes-e-decisoes.md) §4 |
| [`#70`](https://github.com/estudemarxismo/cms/issues/70) | [Perf] API — queries e índices | `c63e369` (+`fb56256`) | [`49906816011`](https://github.com/estudemarxismo/cms/actions/runs/49906816011) (+[`49910021985`](https://github.com/estudemarxismo/cms/actions/runs/49910021985)) | `apps/api/src/db/migrations/0008_perf_indexes.ts`, `apps/api/src/http/pagination.ts`, [`../performance-queries.md`](../performance-queries.md) |
| [`#72`](https://github.com/estudemarxismo/cms/issues/72) | [Quality] Mutation testing *spot* | `f7c83a2` | [`49949915894`](https://github.com/estudemarxismo/cms/actions/runs/49949915894) | `stryker.conf.json`, `apps/api/tests/mutation-*.test.ts`, [`../mutation-testing.md`](../mutation-testing.md) |
| [`#69`](https://github.com/estudemarxismo/cms/issues/69) | [Perf] CMS web — *bundle audit* | **fechada como `NOT_PLANNED`** | — | absorvida pela `#57` (mesmo escopo, entregue com gate no CI) |
| [`#47`](https://github.com/estudemarxismo/cms/issues/47) *(parte A)* | Variantes de imagem `avif`/`webp` geradas com `sharp` no publish | `be62b68` | [`49954578717`](https://github.com/estudemarxismo/cms/actions/runs/49954578717) | `apps/api/src/services/media-publish.ts`, [`../adr/adr-0008-variantes-de-imagem-sharp.md`](../adr/adr-0008-variantes-de-imagem-sharp.md) |

**Notas de evidência:**

- **Release `v0.1.0` publicada nesta fase** (tag anotada + Release com notas geradas dos commits):
  `https://github.com/estudemarxismo/cms/releases/tag/v0.1.0`, criada pelo workflow
  `cut-release.yml` (run `49857397816`, 16/12/2026 17:18:47Z).
- **`344c5a0` (correção de `path:line` do guia) teve CI `cancelled`** (superseded pelo commit seguinte
  `dcc6645`, que fechou verde) — mesmo padrão já visto no repositório `site`.
- **`#47` é uma referência ambígua e vale registrar:** no repositório `cms`, a issue `#47` é
  *"Etapa 0.12 — Unificar modelo de deploy do site"* (fechada em 16/12/2026 14:21:08Z pelo commit
  `d7b3ad4`). O commit `be62b68` (17/12) traz `closes #47` para o trabalho de **variantes de imagem**,
  que o CHANGELOG e o ADR-0008 descrevem como **"Fase 6 / `#47` parte A"**. A issue correspondente ao
  lado do site é `estudemarxismo/site#47` (*"[Perf] Imagens otimizadas (webp/avif) + CWV budgets"*,
  milestone `Fase 6` do site). **Não** afirmamos qual issue o `closes` pretendia fechar — o fato
  verificável é: o código está em `be62b68` e o documento de decisão é o ADR-0008.
- **`#69` foi fechada como `NOT_PLANNED`** — o *bundle audit* do web foi absorvido pela `#57`, que
  entregou o mesmo escopo com gate de CI em vez de relatório.

---

## 2. Decisões consolidadas (ADRs tocados)

| ADR | Decisão | Status | Issue |
| :--- | :--- | :--- | :--- |
| [`adr-0008`](../adr/adr-0008-variantes-de-imagem-sharp.md) | Variantes `avif`/`webp` com `sharp` no publish (qualidade 60/80, teto de 1600px **sem upscale**, não-fatal, staging descartável) | Proposto | `#47` parte A |

Decisões de produto/infra (rastreáveis no código/docs):

- **D6-1 — Documentação é entregável, não subproduto.** Guia de reconstrução ([`../RECONSTRUCAO.md`](../RECONSTRUCAO.md)),
  5 runbooks operacionais e TSDoc em **100% dos exports públicos** de `apps/api/src/**` e
  `apps/web/src/lib/**` (268 exports), com gate `npm run check:exports-doc` que falha se um export
  novo nascer sem documentação. *Fonte:* `5a43678`, `scripts/check-exports-doc.mjs`.
- **D6-2 — Gates de qualidade são incrementais, não refatoração retroativa.** A regra de complexidade
  entra como `warn` (15) global e `error` (20) em `apps/api/src/routes|services`, com as funções legadas
  marcadas por `eslint-disable-next-line` referenciando a `#71`: o gate trava **novas** violações sem
  exigir refatoração imediata. `tsconfig.base.json` ganhou apenas *strict* de custo zero
  (`noImplicitOverride`, `noFallthroughCasesInSwitch`, `noImplicitReturns`, `noUnusedLocals`,
  `noUnusedParameters`, `allowUnreachableCode:false`); `noUncheckedIndexedAccess` e companhia ficaram em
  backlog (> 30 erros). *Fonte:* `0e549c6`, [`../padroes-componentes-e-decisoes.md`](../padroes-componentes-e-decisoes.md) §4.
- **D6-3 — Performance medida com `EXPLAIN QUERY PLAN` sobre fixtures realistas.** 7 índices aditivos
  (migração `0008_perf_indexes`) eliminaram os `SCAN TABLE` das listas; as listagens ficaram enxutas
  (`GET /api/drafts` deixou de devolver `bodyMdx` por item — tipo `DraftListItem`) e as 4 listas passaram
  a usar paginação `limit`/`offset` padronizada (`limit` default 100 em 1..500). *Fonte:* `c63e369`,
  `fb56256`, [`../performance-queries.md`](../performance-queries.md).
- **D6-4 — Mutation testing como medição pontual, não gate.** Stryker via `npx` pinado (sem
  devDependency), escopo nos fluxos críticos; score subiu de **36,08% → 52,14%** (coberto
  59,5% → 80,0%) com +56 casos. Thresholds `{high:60, low:50, break:45}` no baseline medido — mesma
  metodologia do gate de cobertura da `#55`. *Fonte:* `f7c83a2`, [`../mutation-testing.md`](../mutation-testing.md).
- **D6-5 — Variantes de imagem são não-fatais.** `sharp` pinado (`0.35.6`) é carregado por import
  dinâmico memoizado; sem o binding nativo a geração é desativada com `warn`
  (`media.sharp_unavailable`) e o publish segue com o original. O `package-lock.json` traz os prebuilds
  **musl**, então o `Dockerfile` (Alpine) não mudou. *Fonte:* `be62b68`, ADR-0008.
- **D6-6 — Markdown também é lintado.** `npm run lint:md` (`markdownlint-cli2` pinado por versão, sem
  dependência nova no `package.json`) entrou no job `quality`, com regras de estilo cosmético
  desligadas para não reflowar prosa/tabelas PT-BR. *Fonte:* `.markdownlint-cli2.jsonc`, `0e549c6`.

---

## 3. Operações

- **Release versionada (`#73`):** o corte é **manual** pelo workflow `cut-release.yml`
  (`gh workflow run cut-release.yml -f bump=minor|patch`); as notas são geradas dos commits
  (Conventional Commits) e o `CHANGELOG.md` é consolidado no mesmo commit da versão. A `v0.1.0` foi
  publicada nesta fase.
- **Guia de reconstrução (`#65`):** [`../RECONSTRUCAO.md`](../RECONSTRUCAO.md) cobre pré-requisitos,
  setup local, tabela de envs, estrutura, fluxo Git/PR, autenticação, deploy e *troubleshooting* — o
  objetivo declarado é reconstruir o CMS do zero lendo apenas a documentação.
- **Runbooks (`#67`):** deploy/rollback no Coolify, backup/restore do SQLite (com o cuidado de **WAL**),
  tabela sintoma → diagnóstico → ação para incidentes conhecidos, configuração completa do **GitHub App**
  e rotação de segredos.
- **Gates no CI (`#71`):** o job `quality` passou a rodar coverage gate, `check:exports-doc`,
  `lint:md` e o relatório informativo de LOC (`npm run loc:report` → [`../loc.md`](../loc.md), **sem**
  gate).
- **Higiene (`#68`):** migração `0007` removeu a coluna morta `users.last_login_at`; a tabela
  `backup_runs` foi **mantida** de propósito (reservada à Fase 4.1 / `#16`) com comentário explícito no
  `schema.ts`.

---

## 4. Pendências

- **Nenhuma pendência aberta no milestone** — 9 issues fechadas (`#69` como `NOT_PLANNED`).
- **ADRs pendentes de aprovação formal do dono** (status `Proposto`, não `Aprovado`):
  [`adr-0002`](../adr/adr-0002-transacoes-atomicas-escrita.md), [`adr-0006`](../adr/adr-0006-code-splitting-bundle-budget.md),
  [`adr-0007`](../adr/adr-0007-a11y-automatizada-teclado-husky.md),
  [`adr-0008`](../adr/adr-0008-variantes-de-imagem-sharp.md) e
  [`adr-0009`](../adr/adr-0009-feedback-visual-sync-acervo.md). O ADR-0005 recebeu nota de status no
  rodapé (§9, 16/12/2026) e **não** foi *superseded*.
- **`noUncheckedIndexedAccess` / `exactOptionalPropertyTypes` / `noPropertyAccessFromIndexSignature`**
  ficaram explicitamente em **backlog** (> 30 erros cada) — decisão registrada na §4 de
  [`../padroes-componentes-e-decisoes.md`](../padroes-componentes-e-decisoes.md).
- **Ações do dono herdadas** (não são falhas desta fase): credenciais do backup R2/Healthchecks
  ([`#16`](https://github.com/estudemarxismo/cms/issues/16)), `NODE_AUTH_TOKEN` (**PAT classic com
  `read:packages`** — o App não serve para o registry npm) para o
  publish em produção e merge do PR [`#74`](https://github.com/estudemarxismo/cms/pull/74) — todas em
  [Onda de Produção 17/12](HANDOFF_ONDA_PRODUCAO_17_12.md) §6.

---

## 5. Como verificar (reprodutível)

```bash
npm install
npm run lint
npm run typecheck
npm test
npm run build
npm run lint:md              # markdownlint (npx pinado)
npm run check:exports-doc    # falha se um export público ficar sem TSDoc
npm run check:bundle         # orçamento de bundle
npm run test:coverage        # thresholds do baseline
npm run loc:report           # gera docs/loc.md (informativo, sem gate)
npm run test:mutation        # Stryker (npx pinado; longo — spot nos fluxos críticos)
```

Pontos específicos desta fase:

- **Reconstrução:** siga [`../RECONSTRUCAO.md`](../RECONSTRUCAO.md) do zero e confira que o ambiente
  sobe só com o que está documentado (envs, Docker, CI).
- **Runbooks:** execute o procedimento de [`../runbooks/deploy-rollback.md`](../runbooks/deploy-rollback.md)
  §verificação (`/api/health` + `/api/version`).
- **Imagens (`#47` parte A):** `npm test -- apps/api/tests/media-variants.test.ts
  apps/api/tests/media-variants-sharp-unavailable.test.ts` — cobre nomes/URLs, sem *upscale*
  (2000×1000 → 1600×800), GIF/documento pulados e *fallback* quando `sharp` não carrega.
- **Perf (`#70`):** [`../performance-queries.md`](../performance-queries.md) descreve o método
  (`EXPLAIN QUERY PLAN` com fixtures); a migração `0008` deve eliminar os `SCAN TABLE` das listas.
- **Mutation (`#72`):** [`../mutation-testing.md`](../mutation-testing.md) traz os scores por arquivo e
  a triagem dos 158 sobreviventes.
- **Changelog/release (`#73`):** [`../../CHANGELOG.md`](../../CHANGELOG.md) (formato Keep a Changelog,
  `v0.y.z` em beta) e `gh release list -R estudemarxismo/cms` → `v0.1.0`.

---

## 6. Estado da suíte no encerramento

O bloco tem 13 commits ao longo de ~8 h e cruza com a Fase 4 no mesmo dia; os números por momento estão
nos próprios cards e no CI. O fechamento consolidado (319 testes, 44 arquivos, lint 0 erros) está no
[handoff da Onda de Produção 17/12](HANDOFF_ONDA_PRODUCAO_17_12.md) §5 — que é o `HEAD` do repositório
no encerramento desta fase.
