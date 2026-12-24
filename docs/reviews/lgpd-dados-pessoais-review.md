---
feature: lgpd-dados-pessoais
issue: "#3"
range: 574ed7a63b403dbaf0cf14df207f534e14bfac41..f9308963b1146b8ed40802f2f74cf5cd08471d62
reviewed_at: 2026-12-20T04:05:00-03:00
verdict: APROVADO
rounds: 1
findings:
  bloqueante: 0
  alto: 0
  medio: 1
  sugestao: 2
checks:
  tests: PASS
  lint: PASS
  semgrep: N/A
  trivy: N/A
  gitleaks: N/A
fechados:
  - achado: L3
    commit: 5d37218
    teste: "N/A (docs-only) — prova documental: ADR-0013 §8.2/§8.5 + docs/runbooks/retencao-e-descarte-lgpd.md §2/§5, com dry-run real no §9 do runbook; markdownlint-cli2 0 issues"
---

# Review — lgpd-dados-pessoais (users, audit_logs, logs, fixtures e banco dev)

- **Spec:** não existe spec única para o domínio; este review cobre o dado pessoal já em produção na Fase 1 e as mudanças das issues `#52`/`#15` (PII em snapshot), `#55` (fixtures) e `#56` (logger). Referências textuais até os PRs mergearem: `docs/specs/autenticacao-e-rbac.md` (PR #90), `docs/adr/adr-0013-autenticacao-rbac.md` (PR #89) e `docs/specs/README.md:51` (lista `users`/`audit_logs.actor_email_snapshot` como PII).
- **Issue:** `#3` (origem de `users`/`audit_logs`; issues cobertas: `#3`, `#4`, `#52`, `#55`, `#56`)
- **Range congelado:** `574ed7a63b403dbaf0cf14df207f534e14bfac41..f9308963b1146b8ed40802f2f74cf5cd08471d62`
- **Revisor:** @sec · **Rodada:** `1` · **Data:** `20/12/2026`
- **Tipo:** **retro-review** de domínio transversal (o código já está em produção; o veredito vale para o `main@f930896`, que é o `head` do range).

> **Veredito: `APROVADO`** — 0 `[BLOQUEANTE]`, 0 `[ALTO]`, 1 `[MÉDIO]` e 2 `[SUGESTÃO]` com card. O tratamento de dado pessoal do CMS está **minimizado, mascarado nos logs e isolado em fixtures `.test`**; os desvios são de **menor privilégio na leitura da trilha** e de **política de retenção/descarte não escrita** (L3, **fechado** por política escrita — ver §Fechados), não de exposição pública. **Dado de menor: `N/A` — o ecossistema não coleta dado de criança/adolescente** (ver item 4; qualquer dúvida futura escala ao PO antes de liberar o gate).

## Checks determinísticos

Executados no worktree `t_eec2c625`, branch `docs/reviews-retro3-t_eec2c625`, cujo **código é byte-idêntico** ao `main@f930896` (`git diff f930896 HEAD -- apps/api/src apps/api/tests apps/web/src e2e scripts` → vazio). `node_modules` instalado com `npm ci` no próprio worktree.

| Check | Comando · versão | Saída (exit · contagem) | SHA |
| :--- | :--- | :--- | :--- |
| Testes | `VITEST_MAX_WORKERS=4 npm test` · vitest `4.1.12` | `exit 0 · 79 arquivos / 595 testes passed` | `f930896` |
| Lint | `npm run lint` · eslint `9.39.5` | `exit 0 · 0 erros / 35 warnings` | `f930896` |
| Typecheck | `npm run typecheck` · tsc `5.9.3` | `exit 0 · api + web` | `f930896` |
| Build | `npm run build` · vite/tsc | `exit 0 · api + web` | `f930896` |
| Markdown | `npx -y markdownlint-cli2@0.24.2` | `exit 0 · 55 arquivos · 0 issues` | `f930896` |
| Semgrep | — | `N/A — não instrumentado no repo (card t_f0e171f1)` | `f930896` |
| Trivy | — | `N/A — não instrumentado no repo (card t_f0e171f1)` | `f930896` |
| Gitleaks | `gitleaks git --redact --exit-code 1` · `v8.30.1` | `exit 1 · 169 commits · 3 achados = FALSE POSITIVE` (2 fixtures `trilha-editor.test.tsx:178,184`; 1 exemplo em `publicacao-via-pr-review.md:53`), **0 segredos** | `f930896` |

**Escopo do Gitleaks:** o binário local varre todas as refs do clone (por isso 169 commits, incluindo os branches de review); não há job no CI ainda. A allowlist estreita está em `t_aa477665`. Nenhum e-mail real, chave ou token foi encontrado no histórico.

## Rodadas

### Rodada 1 — 2026-12-20 — `APROVADO`

| # | Severidade | Local (`Arquivo:linha`) | Achado | Evidência |
| :--- | :--- | :--- | :--- | :--- |
| L1 | `[MÉDIO]` | `apps/api/src/routes/audit.ts:44` (+ mapeamento `:10-27`); `apps/api/src/routes/users.ts:77` | **`GET /api/audit-logs` entrega PII de colegas ao papel `revisor`.** A trilha completa é legível por `revisor` **e** `webmaster`; a resposta carrega `actor_email_snapshot` de todas as ações e `metadata` de mutações — inclusive o e-mail do usuário criado (`user.created`). `revisor` é papel de conteúdo e não precisa da trilha para revisar texto; `GET /api/users` está corretamente restrito a `webmaster` (`users.ts:25`). Também não há filtro obrigatório por entidade: com `limit` até 500 (`http/pagination.ts:25,54`), um `revisor` pagina a trilha inteira. | Código: `requireRole('revisor','webmaster')` na trilha completa (`audit.ts:44`) e `actorEmail` devolvido por `mapAuditRow` (`audit.ts:21`). Corroboração no mesmo SHA: o review de auth (`t_a6e611fd`, A3) rodou o probe com revisor autenticado → `200` com 14 logs e `actor_email`; `GET /api/users` → `403`. |
| L2 | `[SUGESTÃO]` | `apps/api/data/cms-dev.db` (gitignored); `docs/arquitetura-cms.md:522`; `.gitignore:8-11` | **Banco de desenvolvimento local contém e-mail real.** Consulta read-only: 2 colaboradores (domínios `estudemarxismo.com.br` e um provedor pessoal) e 135 eventos de auditoria. Não está versionado e não é o ambiente de teste (E2E usa DB próprio), mas a decisão D11 manda `dev DB → fixture .test` e a política do repo proíbe domínio real em fixture. | `sqlite3 -readonly apps/api/data/cms-dev.db "select count(*) from users"` → 2; `select count(*) from audit_logs` → 135; domínios agrupados por `substr(email, instr(email,'@')+1)`. Nenhum endereço completo foi transcrito neste parecer. |
| L3 | `[SUGESTÃO]` | `apps/api/src/db/migrations/0006_immutable_audit_tables.ts:28-49`; `apps/api/src/routes/users.ts:84-137`; `docs/` (busca) | **Retenção, descarte e direitos do titular não estão escritos para `users`/`audit_logs`.** A trilha é append-only por trigger (correto para responsabilização) e não tem prazo de retenção nem processo de eliminação/anonimização; `users` só desativa (`active:false`), nunca apaga, e `deleted_at` existe no schema mas nenhum fluxo o escreve. Não é exposição — é ausência de registro para os itens 5 e 6 do checklist LGPD. | Busca por `retenção`, `retencao` e `descarte` em `docs/` só encontra backup/compose; `rg "deletedAt" apps/api/src/routes/users.ts` → nenhum write; trigger `BEFORE UPDATE/DELETE` aborta (`0006:34-49`). Cards existentes: `t_259fafaa` (retenção) e `t_d4e07626` (leitura da trilha). |

**Antes → correção proposta** (retro-review sem fix nesta rodada):

| # | Antes | Correção proposta (card) |
| :--- | :--- | :--- |
| L1 | `requireRole('revisor','webmaster')` na trilha completa | Restringir `/api/audit-logs` a `webmaster` **ou** filtrar para `revisor` (sem `actorEmail`; só `draft.*`), com teste HTTP por papel (`t_d4e07626`) |
| L2 | `cms-dev.db` com e-mails reais | Resetar para fixtures `@estudemarxismo.test` preservando o `.bak` e documentar o comando (`t_c75451c5`) |
| L3 | Sem prazo/descarte escrito | Registrar finalidade, base legal, retenção, eliminação e responsável no ADR-0013 + runbook (`t_259fafaa`) |

**Minimização adicional (dentro do card `t_d4e07626`):** `GET /api/drafts/:id/history` devolve `actorEmail` (`apps/api/src/routes/drafts.ts:661-676`), mas a UI só renderiza `actorName` (`apps/web/src/components/DraftHistoryTimeline.tsx:296`). O e-mail é excedente nessa resposta; removê-lo reduz a superfície sem perder a funcionalidade.

## Fechados

**Um achado fechado** (`L3`), por **política escrita** — não havia código a corrigir. O mapa de contadores do frontmatter (`findings.sugestao: 2`) permanece como **histórico da rodada 1**; a situação atual do achado é a desta seção.

| Achado | Commit | Teste |
| :--- | :--- | :--- |
| `L3` (`[SUGESTÃO]`) — retenção, descarte e direitos do titular de `users`/`audit_logs` sem política escrita | `5d37218` (PR #187 — re-aterrissa na `main` o ADR-0013 §8 + runbook de retenção, com a tabela de finalidade/base legal da §8.2; o squash original do PR #125 era `edb5309`, nunca mergeado) | **N/A como teste** (docs-only). Prova: `docs/adr/adr-0013-autenticacao-jwks-rbac.md` §8.2 (finalidade, base legal art. 7º V/VI/IX, prazo de 3 anos, D5-b minimização, D5-c retenção indefinida só do evento pseudonimizado) e §8.5 (procedimento); `docs/runbooks/retencao-e-descarte-lgpd.md` §5 tem o SQL literal e o **§9 o dry-run real** (conta antiga anonimizada, conta recente intacta, 0 e-mail real antes do cutoff, `UPDATE`/`DELETE` ainda abortando, nenhuma linha apagada). Verificação: `markdownlint-cli2@0.24.2` → 0 issues |

## Pendências

| # | Severidade | Descrição | Card | Dono |
| :--- | :--- | :--- | :--- | :--- |
| P1 | `[MÉDIO]` | `audit-logs` entrega e-mail de ator e metadata de `user.created` a `revisor`; sem escopo obrigatório por entidade | `t_d4e07626` | @dev |
| P2 | `[SUGESTÃO]` | `apps/api/data/cms-dev.db` com e-mail real; decisão D11 pede fixture `.test` | `t_c75451c5` | @dev |

**P3 fechada** (L3 → política de retenção/descarte): ADR-0013 §8 + runbook `retencao-e-descarte-lgpd.md`, commit `5d37218` — ver §Fechados.

> Os três cards foram abertos pelo review de auth (`t_a6e611fd`, achados A3/A6/A7, mesmo range). Este review **reusa** os ids e não cria duplicata; o comentário de escopo adicional foi anexado a `t_d4e07626`.

## LGPD

| # | Item | Resultado | Evidência / motivo do N/A |
| :--- | :--- | :--- | :--- |
| 1 | Base legal e finalidade | `OK` | Finalidade documentável no código e na spec de auth/ADR-0013: identidade do colaborador para autenticação, RBAC e atribuição editorial. `users` = e-mail/nome/papel/estado; `audit_logs` = responsabilização por ação. **A base legal formal passou a estar escrita** no ADR-0013 §8.2 (art. 7º, V para o vínculo com o prestador; VI para o exercício regular de direitos na trilha; IX para a segurança do acervo), com a ressalva explícita de premissa de engenharia a ratificar pelo PO — L3/P3 fechados. |
| 2 | Minimização | `OK` | `users` guarda só `email`, `name`, `role_code`, `is_active` e timestamps (`db/schema.ts:36-48`); não há senha, telefone, CPF, endereço, foto ou data de nascimento. `audit_logs` guarda o e-mail como chave de identidade imutável (`:51-60`) — necessário para atribuição após desativação; o `metadata` de `draft.updated` grava só nomes de campo, não o conteúdo. O e-mail da trilha e o `metadata` de `user.*` agora têm prazo e minimização (ADR-0013 §8.2 D5-b). |
| 3 | PII em logs/URLs | `OK` | Logger mascara e-mail (`observability/logger.ts:57-61`), o erro de boundary loga `maskEmail` (`errors.ts:220`) e o `path` é sempre pathname, sem query (`observability/middleware.ts:71-72`). Teste HTTP prova que `?email=` e corpo com e-mail não entram na linha (`tests/observability.test.ts:169-190`). Em produção, `5xx` não devolve `detail`/`stack` (`errors.ts:245-248`). Nenhum endpoint usa e-mail em path/query. |
| 4 | Dado de menor | `N/A` | **Fora do mecanismo.** O ecossistema não coleta dado de criança/adolescente: `users` são colaboradores adultos sem campo de nascimento; o site público não tem cadastro/login e guarda progresso apenas no navegador (`src/pages/privacidade/index.astro:31-40`); `authors.birth_year` é metadado histórico de autores, não de usuário. Qualquer mudança que passe a coletar dado de menor exige consentimento de responsável registrado e nova triagem — **escalar ao PO antes de liberar**. |
| 5 | Retenção e descarte | `OK` | Backups têm retenção definida (14 diários + 4 semanais, `scripts/backup-sqlite.mjs:38-39`). `users`/`audit_logs`: **3 anos** com anonimização/pseudonimização, processo executável e auditoria da própria eliminação (`retention.*`) — ADR-0013 §8.2/§8.5 e `docs/runbooks/retencao-e-descarte-lgpd.md` §2/§5. O runbook §8 explicita a **janela real de erradicação** (até 4 semanas em snapshot) e a lacuna do bucket R2 (risco R7, ação do dono). L3/P3 fechados. |
| 6 | Direitos do titular | `OK` | Acesso/correção: `GET/PATCH /api/users` (webmaster). Eliminação: `PATCH active:false` corta o acesso na hora e a **anonimização** in loco é o processo de eliminação do dado — antecipável a pedido do titular (runbook §3, gatilho 2), com `deleted_at`/`deleted_by` preenchidos e registro na trilha. A trilha é imutável por design, mas a PII dela é minimizada em 3 anos. Não há hard delete — por escolha documentada (preserva a atribuição de conteúdo publicado). |
| 7 | Fixtures e ambientes não-produção | `PARCIAL` | Suite e E2E usam exclusivamente `@estudemarxismo.test` (210+ ocorrências; teste `factories.test.ts:63-70` impede o domínio real) e DB próprio (`e2e/paths.ts:15`). Desvio: banco **dev** local com e-mail real (L2/P2). |

**Acesso e terceiros (itens do gate @sec, complementares):** `users` é `webmaster`-only (`users.ts:25`); `audit-logs` é o desvio L1; `draft history` é escopado por autor para `escritor` (`drafts.ts:644-681`). O CMS de produção fica atrás de Cloudflare Access (JWT) e o boot recusa `DEV_AUTH_EMAIL`/`E2E_MOCK_GITHUB` em produção (`boot-guard.ts:54-71`). Dados de colaborador não são enviados ao site público: o serializer só publica o frontmatter do schema de conteúdo e o site não tem campo de usuário (`grep -rn copyrightReviewed site` → 0; ver review de copyright). Cloudflare Access e GitHub atuam como processadores/terceiros; o e-mail do colaborador aparece nos logs do Access (fora do controle do repositório) — registrar no contrato/DPA quando houver.

## STRIDE

`risco_efetivo: alto` (PII de colaboradores + trilha de auditoria) → STRIDE completo.

| Categoria | Ameaça | Mitigação verificada | Evidência (`path:line`) / teste | Situação |
| :--- | :--- | :--- | :--- | :--- |
| **S** — Falsificação (Spoofing) | Chamar a API fora do Cloudflare Access ou se passar por outro colaborador. | Só o JWT `cf-access-jwt-assertion` é aceito; login dev exige `NODE_ENV=development` **e** `DEV_AUTH_EMAIL`, e o boot recusa a variável em produção; o e-mail do token é casado com `users` ativo. | `auth/cloudflare-access.ts:76-95`; `auth/middleware.ts:93-151`; `boot-guard.ts:54-71`; review de auth A1 (fail-open de `NODE_ENV` ausente) em `t_32898625` | `OK` no caminho oficial; ressalva A1 do review de auth (card). |
| **T** — Adulteração (Tampering) | Alterar o ator de uma ação, o papel de um usuário ou apagar o rastro. | `audit_logs`/`revision_events` são append-only por trigger; o ator vem de `c.get('user')`, nunca do body; `users` só é alterado por `webmaster`. | `db/migrations/0006_immutable_audit_tables.ts:28-49`; `db/client.ts` `recordAuditLog`; `users.ts:25,84-137`; teste `immutability-triggers.test.ts` | `OK`. |
| **R** — Repúdio (Repudiation) | Negar que criou/alterou/desativou um registro. | Toda mutação relevante grava `actorId` + `actorEmailSnapshot` + ação + entidade + timestamp; a trilha é imutável. | `db/client.ts:227-251`; `users.ts:71-78,126-133`; `drafts.ts:1012-1035` | `OK`. |
| **I** — Vazamento (Information disclosure) | Ler e-mails de colegas sem necessidade; vazar e-mail em log/URL/erro; expor PII no site público. | Logs mascarados e sem query; erros de produção sem detalhe; site sem campo de usuário. **Ressalva:** revisor lê a trilha completa (L1) e o banco dev tem e-mail real (L2). | `observability/logger.ts:57-61`; `errors.ts:220,245-248`; `observability/middleware.ts:71-72`; `audit.ts:21,44` | **Achado L1**; L2 local. |
| **D** — Negação de serviço (Denial of service) | Inchar a trilha/banco com eventos ou impedir o acesso ao CMS. | `audit_logs` cresce por design, mas a PII é minimizada em **3 anos** (ADR-0013 §8.2/§8.5) e só o evento pseudonimizado fica sem prazo (**D5-c**, decisão explícita — L3 fechado); não há rate limit próprio do CMS, mas o Access e o edge filtram; o healthcheck é público e barato. | `0006` (append-only); `http/pagination.ts:25,54` (leitura limitada a 500); `docs/runbooks/retencao-e-descarte-lgpd.md` §2/§5 | `OK` operacional; retenção L3 fechada. |
| **E** — Elevação de privilégio (Elevation of privilege) | `escritor`/`revisor` obter gestão de usuários ou a trilha completa; webmaster se autodemitir em corrida. | `users` é `webmaster`-only; `escritor` só vê os próprios drafts; `CANNOT_DEMOTE_SELF` bloqueia a autodemissão simples. **Ressalvas:** L1 (revisor lê a trilha) e a corrida de autodemissão do review de auth (A2, `t_32898625`). | `users.ts:25,101-112`; `drafts.ts:632,654,699,747-755`; `audit.ts:44` | `OK` com ressalvas L1/A2. |

## Escopo verificado (o que foi lido)

`apps/api/src/db/schema.ts` (users `:36-48`, audit `:51-60`, `deletedAt` `:44-45`), `apps/api/src/db/client.ts` (`recordAuditLog` `:227-251`), `apps/api/src/db/migrations/0006_immutable_audit_tables.ts` (integral), `apps/api/src/routes/audit.ts` (integral), `apps/api/src/routes/users.ts` (integral), `apps/api/src/routes/drafts.ts` (history `:644-681`), `apps/api/src/auth/middleware.ts` (integral), `apps/api/src/auth/cloudflare-access.ts`, `apps/api/src/config/boot-guard.ts`, `apps/api/src/app.ts` (auth config/dev-login `:159-253`), `apps/api/src/observability/{logger,middleware,errors}.ts`, `apps/api/tests/observability.test.ts`, `apps/api/tests/factories.test.ts`, `apps/api/tests/drafts-and-audit.test.ts`, `e2e/paths.ts`, `docs/arquitetura-cms.md` (§fixtures `:519-527`), `docs/specs/README.md:51`, `docs/runbooks/backup-restore.md` (retenção), banco `apps/api/data/cms-dev.db` (read-only), `.gitignore`.
