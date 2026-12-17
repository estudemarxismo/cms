# Handoff — Fase 4: Hardening, Backups & Go-Live (parte concluída)

- **Projeto:** `estudemarxismo/cms` — painel editorial (`central.estudemarxismo.com.br`)
- **Fase encerrada (parcial):** `Fase 4 — Hardening, Backups & Go-Live` — CI no padrão do site + E2E,
  acessibilidade automatizada, cobertura com thresholds, observabilidade, performance do web, higiene
  de schema, monitoramento/alertas e versão em produção.
- **Período:** 16/12/2026 (15:20 → 19:21) — o monitoramento (`#59`) só foi fechado em 17/12/2026 04:31
  após as ações do dono (ver [Onda de Produção 17/12](HANDOFF_ONDA_PRODUCAO_17_12.md))
- **Status:** **parte concluída** — 6 das 8 issues do milestone fechadas; `#16` e `#17` permanecem
  abertas (pendências do dono / escopo restante)
- **Milestone (GitHub):** [`Fase 4 — Hardening, Backups & Go-Live`](https://github.com/estudemarxismo/cms/milestone/5)
  (`milestone/5` — **aberto**: 6 fechadas / 2 abertas)
- **SHA final do bloco:** `c03cd95`
- **Issues concluídas:** `#53`, `#54`, `#55`, `#56`, `#58`, `#59` (milestone) + `#57` e `#64`
  (mesma janela, movidas para outros milestones / sem milestone) · **abertas:** `#16`, `#17`
- **Commits de referência:** `47bae54`, `9e79334`, `8379259`, `0b86b4a`, `4dd4c2d`, `76aa84a`,
  `d4949ea`, `1577e3d`, `ea13bee`, `d1b0b07`, `c03cd95`, `5d5a9eb`
- **Handoffs relacionados:** [Etapa 0](HANDOFF_ETAPA_0_CONTRATOS_E_FUNDACAO.md) ·
  [Fase 6](HANDOFF_FASE_6_EXCELENCIA.md) · [Onda de Produção 17/12](HANDOFF_ONDA_PRODUCAO_17_12.md)

---

## 1. Escopo entregue (issue → entrega → evidência)

| Issue | Título | SHA | CI run | Arquivos-chave |
| :--- | :--- | :--- | :--- | :--- |
| [`#58`](https://github.com/estudemarxismo/cms/issues/58) | Fase 4.8 — Higiene técnica: checksum de migração por conteúdo, `UNIQUE(revision_id, step_order)`, `normalizeContentSlug` multi-locale, remoção de `role_permissions` | `47bae54` (+`97120dd`, `790d453`) | [`49831318547`](https://github.com/estudemarxismo/cms/actions/runs/49831318547) | `apps/api/src/db/migrations/0004_*`, `0005_drop_role_permissions.ts`, `apps/api/src/db/migrations/runner.ts` |
| [`#53`](https://github.com/estudemarxismo/cms/issues/53) | Fase 4.3 — CI do CMS no padrão do site (`npm audit`, actions pinadas por SHA, `concurrency`) + **E2E Playwright** do fluxo editorial | `9e79334` (+`8379259`) | [`49838502977`](https://github.com/estudemarxismo/cms/actions/runs/49838502977) (+[`49840796689`](https://github.com/estudemarxismo/cms/actions/runs/49840796689)) | `.github/workflows/ci.yml`, `e2e/editorial-flow.spec.ts`, `playwright.config.ts` |
| [`#56`](https://github.com/estudemarxismo/cms/issues/56) | Fase 4.6 — Observabilidade: logs estruturados com `request-id`, error boundary Hono, `/api/health` profundo e triggers imutáveis em `audit_logs`/`revision_events` | `0b86b4a` + `4dd4c2d` | [`49849353906`](https://github.com/estudemarxismo/cms/actions/runs/49849353906) | `apps/api/src/observability/*`, `apps/api/src/db/migrations/0006_immutable_audit_tables.ts`, `apps/api/tests/health-deep.test.ts`, `apps/api/tests/immutability-triggers.test.ts` |
| [`#55`](https://github.com/estudemarxismo/cms/issues/55) | Fase 4.5 — Cobertura de testes com thresholds (v8) + factories determinísticas + higiene LGPD das fixtures | `76aa84a` | [`49853412584`](https://github.com/estudemarxismo/cms/actions/runs/49853412584) | `vitest.config.ts`, `apps/api/tests/factories/*` |
| [`#57`](https://github.com/estudemarxismo/cms/issues/57) | Fase 4.7 — Performance do CMS web: *code splitting*, *lazy* dos editores e budget de bundle | `d4949ea` | [`49865393651`](https://github.com/estudemarxismo/cms/actions/runs/49865393651) | `apps/web/src/**` (`React.lazy` + `DeferredBoundary`), `scripts/check-bundle-budget.mjs`, [`../adr/adr-0006-code-splitting-bundle-budget.md`](../adr/adr-0006-code-splitting-bundle-budget.md) |
| [`#54`](https://github.com/estudemarxismo/cms/issues/54) | Fase 4.4 — Acessibilidade automatizada (axe, 3 temas) + *focus-trap* no histórico + teclado no grafo + **husky pre-commit** | `1577e3d` | [`49871110071`](https://github.com/estudemarxismo/cms/actions/runs/49871110071) | `apps/web/tests/helpers/a11y.ts`, `apps/web/src/components/DraftHistoryTimeline.tsx`, `apps/web/src/components/ConnectionsGraph.tsx`, `.husky/pre-commit`, [`../adr/adr-0007-a11y-automatizada-teclado-husky.md`](../adr/adr-0007-a11y-automatizada-teclado-husky.md) |
| [`#59`](https://github.com/estudemarxismo/cms/issues/59) | Fase 4.9 — Monitoramento e alertas operacionais (uptime do painel, falha de publish/backup) | `ea13bee` (código) + ações do dono em 17/12 | [`49875243153`](https://github.com/estudemarxismo/cms/actions/runs/49875243153) | `apps/api/src/observability/alert.ts`, [`../runbook-observabilidade.md`](../runbook-observabilidade.md), `apps/api/tests/alerts.test.ts` |
| [`#64`](https://github.com/estudemarxismo/cms/issues/64) | [Feature] Exibir a versão em produção na UI do CMS e do site | `d1b0b07` (+`c03cd95`) | [`49879543747`](https://github.com/estudemarxismo/cms/actions/runs/49879543747) (+[`49883374859`](https://github.com/estudemarxismo/cms/actions/runs/49883374859)) | [`apps/api/src/version.ts`](../../apps/api/src/version.ts), `apps/web/src/components/AppVersionFooter.tsx`, `Dockerfile`, `docker-compose.yml` |
| — | *(sem issue)* `@hono/node-server` 1.19.19 → **1.19.20** — *Host header spoofing* (GHSA-9p9w-j23h-x3px) e *dot-segments* atrás de proxy | `5d5a9eb` | [`49859055313`](https://github.com/estudemarxismo/cms/actions/runs/49859055313) | `apps/api/package.json`, `package-lock.json` |

**Notas de evidência:**

- **`0b86b4a` (estabilização de timeouts da suíte) não tem run associado** em
  `gh run list --commit 0b86b4a` — **não rastreado**. O commit seguinte do mesmo escopo (`4dd4c2d`) está
  verde.
- **`#57` foi movida para o milestone `Fase 6`** no GitHub (labels `fase-4` **e** `fase-6`), mas o
  trabalho é claramente de hardening/performance da Fase 4 — aparece aqui **e** no
  [handoff da Fase 6](HANDOFF_FASE_6_EXCELENCIA.md), onde é o `#57` do milestone 9.
- **`#64` não tem milestone** (nem `Fase 4` nem `Fase 6`); o card desta documentação a inclui no bloco
  de hardening/go-live (`#53–#64`) e é aqui que ela é rastreada. A parte *site* da `#64` (rodapé do
  portal) foi entregue no repositório `estudemarxismo/site`.
- **`#59`**: o **código** (`ea13bee`) fechou em 16/12; a issue só foi fechada em **17/12/2026 04:31:54Z**
  porque dependia de ações do dono (monitor de uptime + bot de Telegram + *bypass* de `/api/health` no
  Access). A evidência de produção está no [handoff da Onda 17/12](HANDOFF_ONDA_PRODUCAO_17_12.md) §3.

---

## 2. Decisões consolidadas (ADRs tocados)

| ADR | Decisão | Status | Issue |
| :--- | :--- | :--- | :--- |
| [`adr-0006`](../adr/adr-0006-code-splitting-bundle-budget.md) | Code-splitting e orçamento de bundle do CMS web (`React.lazy` + boundary único + grupos de vendor + gate `npm run check:bundle`) | Proposto | `#57` |
| [`adr-0007`](../adr/adr-0007-a11y-automatizada-teclado-husky.md) | Acessibilidade automatizada (axe-core no Vitest) + teclado (*focus-trap* e grafo) + gate de pré-commit (husky) | Proposto | `#54` |

Decisões de produto/infra (rastreáveis no código):

- **D4-1 — Piso de regressão ≠ budget de produto.** O gate de bundle falha em **450 kB brutos / 140 kB
  gzip** — um piso de regressão com margem, não a meta de produto. O payload inicial caiu de
  **995,77 kB → 411,91 kB** (gzip 292,10 → 121,41 kB) com `#57`. *Fonte:*
  `scripts/check-bundle-budget.mjs`, CHANGELOG `[Changed]`.
- **D4-2 — O gate local é o mesmo do CI.** `.husky/pre-commit` roda `lint → typecheck → test`; o hook
  limpa variáveis `GIT_*` herdadas (necessário porque a suíte cria `git worktree` em repositórios
  temporários). *Fonte:* [`.husky/pre-commit`](../../.husky/pre-commit).
- **D4-3 — Audit log é *append-only*.** Triggers imutáveis em `audit_logs`/`revision_events`
  (migração `0006`) impedem `UPDATE`/`DELETE` no banco. *Fonte:* `4dd4c2d`,
  `apps/api/tests/immutability-triggers.test.ts`.
- **D4-4 — `/api/health` é profundo, não um "ok" cego.** O endpoint checa `db`, `wal`, `migrations` e o
  clone do repositório, devolvendo **503** quando um crítico falha. *Fonte:* `4dd4c2d`,
  `apps/api/tests/health-deep.test.ts`.
- **D4-5 — Alertas são *best-effort* e com *dedupe*.** O *sink* (`createAlertSink`,
  `apps/api/src/observability/alert.ts`) nunca bloqueia a request, faz 1 retry e suprime repetições do
  mesmo `code`+`entityId` por 10 min (`ALERT_MIN_INTERVAL_MS`). Sem `ALERT_WEBHOOK_URL` é **no-op
  silencioso**. *Fonte:* `ea13bee`, [`../runbook-observabilidade.md`](../runbook-observabilidade.md).
- **D4-6 — Cobertura com thresholds do baseline, não com número inventado.** Thresholds medidos
  (`72/61/66/75`) viraram gate; *factories* determinísticas substituíram fixtures ad-hoc (com higiene
  LGPD — nada de dado pessoal real). *Fonte:* `76aa84a`, `vitest.config.ts`.
- **D4-7 — Não alertamos ruído.** Erros 4xx de validação, falha não-fatal de *prune* de branch e o
  próprio probe de health **não** geram alerta — alertar demais faz o dono desligar os alertas.
  *Fonte:* [`../runbook-observabilidade.md`](../runbook-observabilidade.md) §1.

---

## 3. Operações

- **CI (`#53`):** o pipeline do CMS passou ao padrão do `site` — `npm audit`, *actions* pinadas por
  SHA e `concurrency` (cancela runs superseded). O E2E Playwright do fluxo editorial roda com **GitHub
  mockado** (nenhuma chamada real à API do GitHub no CI).
- **Gate local (`#54`):** `husky` instalado pelo script `prepare` — todo commit roda lint/typecheck/test.
- **Observabilidade (`#56`, `#59`):** logs JSON com `X-Request-Id`, boundary de erro que audita 5xx em
  `audit_logs.action = 'system.unhandled_error'` e o *sink* de alertas ligado a 5xx,
  `astro_check_failed`, `PUBLISHER_NOT_CONFIGURED` e a um step `if: failure()` do CI.
- **Versão em produção (`#64`):** `GET /api/version` devolve `{version, commit, builtAt, env}`;
  `commit`/`builtAt` são injetados no build Docker (`APP_COMMIT_SHA`/`APP_BUILT_AT`) — quando ausentes
  viram `null`, **nunca inventados**. O rodapé do painel exibe a versão uma única vez no boot.
- **Segurança:** *bump* de `@hono/node-server` para 1.19.20 (`5d5a9eb`) — corrige *Host header
  spoofing* percent-encoded sob proxy, relevante atrás do `cloudflared`.
- **Runbooks aplicáveis:** [`../runbooks/deploy-rollback.md`](../runbooks/deploy-rollback.md),
  [`../runbooks/incidentes.md`](../runbooks/incidentes.md),
  [`../runbook-observabilidade.md`](../runbook-observabilidade.md),
  [`../runbooks/backup-restore.md`](../runbooks/backup-restore.md).

---

## 4. Pendências

### 4.1 Issues do milestone ainda abertas

- **`#16` — [Fase 4.1] Backup automático diário do SQLite (snapshot local + R2 criptografado)**
  — **código entregue** (`187daf0`, ver [Onda 17/12](HANDOFF_ONDA_PRODUCAO_17_12.md) §2), mas a issue
  permanece **aberta** aguardando **ações do dono**: bucket **R2** + credenciais no Coolify, chave
  `BACKUP_ENCRYPTION_KEY` guardada em cofre e check do **Healthchecks.io**.
- **`#17` — [Fase 4.2] Hardening de segurança, testes E2E (Playwright) e Go-Live em
  `admin.estudemarxismo.com.br`** — escopo restante: auditoria de segurança final e a entrada no host
  canônico `admin.` (hoje o painel é servido em `central.estudemarxismo.com.br`).

### 4.2 Herdadas de blocos anteriores

- **`#41`** — dispatcher por `targetType` + `StructureEditor` ([Etapa 0](HANDOFF_ETAPA_0_CONTRATOS_E_FUNDACAO.md) §4):
  fundação dos editores da Fase 2.4.
- **Fase 2.4** — `#10`, `#48`, `#49`, `#50` (editores de Glossário/Trilhas/Timeline).
- **Fase 3** — `#12`–`#15`, `#30`, `#51`, `#52` (painel do Webmaster, diff visual, modo manutenção).

### 4.3 Ações do dono / infra abertas

- **PR [`#74`](https://github.com/estudemarxismo/cms/pull/74)** — runbook de auto-deploy no Coolify;
  fix aplicado, falta o merge (card `t_0d7c6a0d`).
- **`t_834f16b9`** — decisão sobre o aviso *"Weak key"* do Coolify (App key RSA 2048 do GitHub App).
- **P0b do publish** — `NODE_AUTH_TOKEN` = **PAT (classic) com `read:packages`** no Coolify
  (`packages: read` no App **não** substitui: o npm não aceita installation tokens)
  ([Onda 17/12](HANDOFF_ONDA_PRODUCAO_17_12.md) §6).

---

## 5. Como verificar (reprodutível)

Pré-requisitos: Node `.node-version` (26.x) e `npm install` na raiz.

```bash
npm run lint
npm run typecheck
npm test
npm run build
npm run test:e2e      # Playwright (fluxo editorial com GitHub mockado)
npm run lint:md       # markdownlint (npx pinado, sem dependência nova)
npm run check:bundle  # orçamento de bundle (450 kB brutos / 140 kB gzip)
```

Pontos específicos desta fase:

- **Observabilidade (`#56`):** `npm test -- apps/api/tests/health-deep.test.ts apps/api/tests/observability.test.ts
  apps/api/tests/immutability-triggers.test.ts`; em produção,
  `curl -s https://central.estudemarxismo.com.br/api/health | jq .` deve devolver `status: "ok"` com os
  blocos `db`/`wal`/`migrations`/`repo`.
- **Alertas (`#59`):** `npm test -- apps/api/tests/alerts.test.ts`; manualmente, siga
  [`../runbook-observabilidade.md`](../runbook-observabilidade.md) §3 (egress direto no
  `ALERT_WEBHOOK_URL`).
- **A11y (`#54`):** `npm test -- apps/web/tests/a11y.test.tsx` (axe-core sobre os 3 temas) e
  `git commit` de teste — o hook deve rodar lint/typecheck/test.
- **Bundle (`#57`):** `npm run build && npm run check:bundle` — deve passar dentro do orçamento.
- **Versão (`#64`):** `curl -s -o /dev/null -w '%{http_code}\n' https://central.estudemarxismo.com.br/api/version`
  → `302` (protegido pelo Access). A prova de versão **sem** sessão vem da **tag da imagem do container**
  na VPS (`docker ps --format '{{.Image}}'`) e do rodapé do painel com sessão.
- **Cobertura (`#55`):** `npm run test:coverage` — falha se cair abaixo dos thresholds do baseline.

---

## 6. Estado da suíte no encerramento

Números capturados durante o bloco (todos reproduzidos pelos revisores dos respectivos cards):

| Momento | Evidência |
| :--- | :--- |
| `#53` (E2E + CI) | E2E editorial **3 passed** (GitHub mockado) |
| `#54` (a11y + husky) | a11y sem violações críticas/sérias nos 3 temas |
| `#55` (cobertura) | *coverage gate* v8 com thresholds `72/61/66/75` |
| `#59` (alertas) | `alerts.test.ts` cobre 5xx/`astro_check`, *dedupe* e falha de POST |
| `#64` (versão) | `version.test.ts` (contrato do `/api/version`) |

O fechamento **consolidado** com números de suíte do repositório aparece no
[handoff da Onda de Produção 17/12](HANDOFF_ONDA_PRODUCAO_17_12.md) §5 (303–319 testes, conforme o commit).
