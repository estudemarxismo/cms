---
feature: publicacao-via-pr
issue: "#42"
range: ceb25055e1a6f4cb9716280a378f723ea53c5c97..f9308963b1146b8ed40802f2f74cf5cd08471d62
reviewed_at: 2026-12-20T02:55:00-03:00
verdict: REPROVADO
rounds: 1
findings:
  bloqueante: 0
  alto: 1
  medio: 5
  sugestao: 3
checks:
  tests: PASS
  lint: PASS
  semgrep: N/A
  trivy: N/A
  gitleaks: N/A
fechados: []
---

# Review — publicacao-via-pr (GitHub App, worktree/PR, webhook)

- **Spec:** `docs/specs/publicacao-via-pr.md` (`risco_efetivo: alto`, ADR-0014/ADR-0010) — *a retro-spec entra em `main` pelo PR #90 (`t_ed1af117`); por isso a referência é textual, não link, até o merge*
- **Issue:** `#42` · **Mecanismo em produção desde:** `ceb2505` (15/12/2026)
- **Range congelado:** `ceb25055e1a6f4cb9716280a378f723ea53c5c97..f9308963b1146b8ed40802f2f74cf5cd08471d62`
- **Revisor:** @sec · **Rodada:** `1` · **Data:** `20/12/2026`
- **Tipo:** **retro-review** (código já em produção na adoção da v2; o veredito vale para o range acima, que é o `main` no instante do review).

> **Veredito: `REPROVADO`** por **1 achado `[ALTO]`** — `runGit` executa todo comando `git` **sem timeout**, e a fila por clone (`withRepoLock`) não tem escape: um `git push`/`fetch`/`ls-remote` pendurado congela o motor de publicação até restart. Os 5 `[MÉDIO]` e 3 `[SUGESTÃO]` entram como pendência com card. Nenhum segredo em claro foi encontrado (C1 da auditoria está fechado — ver §Segredos).

## Checks determinísticos

Executados no worktree isolado `t_90ed5f30`, branch `docs/reviews-onda2-t_90ed5f30`, cujo código é **byte-idêntico** ao `main@f930896` (`git diff f930896 HEAD -- apps/api/src scripts docs/runbooks` → vazio).

| Check | Comando · versão | Saída (exit · contagem) | SHA |
| :--- | :--- | :--- | :--- |
| Testes | `npm test` · vitest `4.0.15` | `exit 0 · 79 arquivos / 595 testes passed` | `f930896` |
| Lint | `npm run lint` · eslint `9.39.5` | `exit 0 · 0 erros / 35 warnings` | `f930896` |
| Markdown | `npx -y markdownlint-cli2@0.24.2` | `exit 0 · 51 arquivos · 0 issues` | `f930896` |
| Semgrep | — | `N/A — não instrumentado no repo (card t_f0e171f1)` | `f930896` |
| Trivy | — | `N/A — não instrumentado no repo (card t_f0e171f1)` | `f930896` |
| Gitleaks | — | `N/A — sem job no CI (card t_aa477665)` | `f930896` |

**Como a suíte foi executada:** `npm test` com `VITEST_MAX_WORKERS=4`. Com o paralelismo default (≈32 workers) existe um **flake conhecido** em `apps/web/tests/a11y.test.tsx` (`findByRole` com timeout de 1000 ms vs chunk lazy do editor rico) — reproduzido 4/4 após `lint`+`typecheck` e 0/4 com 4 workers. Card: `t_ee817419`. Nenhum teste foi pulado ou afrouxado; só a paralelização foi reduzida.

**Verificação manual adicional de segredos** (binário local, não instrumentado no repo):

```text
$ gitleaks git --redact --exit-code 1        # v8.30.1, 156 commits
exit 1 · 2 achados · ambos FALSE POSITIVE:
  apps/web/tests/trilha-editor.test.tsx:178 e :184
  (rule `generic-api-key` casando `fieldKey: 'etapas.0.quiz.explicacao'` — path de schema, sem valor secreto)
$ gitleaks detect --source . --no-git --redact --exit-code 1
exit 1 · os MESMOS 2 achados (nenhum outro)
```

Nenhum segredo real no histórico nem na árvore. A allowlist estreita que zera esses 2 FP está em `ci/gitleaks-secret-scan-clean` (PR #86, card `t_aa477665`); enquanto não mergeada, o check continua `N/A`.

**Segredos (C1 da auditoria de 20/12) — verificado, fechado:**

```text
ls *.pem  (workspace raiz)                → vazio
git log --all --diff-filter=A -- '*.pem'  → vazio   (nenhum .pem jamais versionado)
```

## Rodadas

### Rodada 1 — 2026-12-20 — `REPROVADO`

| # | Severidade | Local (`Arquivo:linha`) | Achado | Evidência |
| :--- | :--- | :--- | :--- | :--- |
| A1 | `[ALTO]` | `apps/api/src/git/site-repo.ts:689-695` | `runGit` roda `git` com `{ cwd, env }` e **sem `timeout`/`maxBuffer`**. Todo caminho remoto (`clone`, `fetch`, `ls-remote`, `push`, `push --delete`) passa por `runGitRemote` (`:698-702`). `withRepoLock` (`:518-541`) serializa o clone **sem timeout** e o `publish-lock` (`services/publish-lock.ts:79-99`) não expira: um comando pendurado congela o publish até restart, sem watchdog. Contradiz a spec §3.2 ("timeout por comando + maxBuffer 10 MB"), cuja evidência `:168-182` é só o runner de `npm`/`astro`. | Probe importando o módulo real: `{"probe":"withRepoLock-sem-timeout","elapsedMs":1513,"secondTaskStarted":false,"conclusion":"fila BLOQUEADA pela tarefa travada"}`. `execFile` sem `timeout` roda até o fim (medido 4042 ms). |
| A2 | `[MÉDIO]` | `apps/api/src/git/site-repo.ts:502-508` (+ `:701`) | O *installation token* vai em **argv** (`-c http.extraHeader=… basic <base64>`). `/proc/<pid>/cmdline` é 0444 — qualquer usuário do host lê a credencial e a decodifica (base64 não é proteção). Token de ~1 h com `Contents: RW` no `site`. | Probe: `{"probe":"token-em-argv","tokenRecuperavelDoArgv":"x-access-token:<token>"}` — o argv devolve a credencial em claro. |
| A3 | `[MÉDIO]` | `apps/api/src/git/github-app.ts:138-142` + `:173-181` | O mint do publicador é feito **sem `permissions`**, então o token herda **todas** as permissões concedidas ao App (hoje `Contents:RW` + `Pull requests:RW` + `Metadata:R`; amanhã, o que mais for concedido). O próprio comentário do código documenta a herança. O provider do registry já pede o subconjunto (`:361`, `packages: read`). | Leitura: `...(options.permissions ? { body: JSON.stringify({ permissions }) } : {})`; o publicador não passa `permissions`. |
| A4 | `[MÉDIO]` | `apps/api/src/routes/webhooks.ts:267-289` (+ `:411-432`) | O webhook não confere `payload.repository.full_name`; o lookup casa só por `pr_number`/`branch_name`, **sem escopo de repositório**. Segundo o runbook (`github-app.md` §1, passo 8) a instalação é restrita ao repo `site`, então hoje é defesa em profundidade — mas ampliar a instalação passa a permitir que um PR de outro repo, com o mesmo número, transite o rascunho. A spec B9 afirma "de outro repo ⇒ 202", o que hoje é acidente do lookup. | `findPublishRequest` (`:411-432`): `where eq(publishRequests.prNumber, keys.prNumber)` — nenhuma cláusula de repositório. |
| A5 | `[MÉDIO]` | `apps/api/src/routes/publish.ts:1138` | `sync-pr` grava `published` quando `pr.merged && status !== 'published'`, **ignorando `ALLOWED_STATUS_TRANSITIONS`**: um rascunho `archived` ou `draft` com PR mergeado salta para `published`. O webhook faz certo (`webhooks.ts:325`); a spec §6 diz que nenhum caminho aceita salto arbitrário. | Comparar `publish.ts:1138` (sem guard) com `webhooks.ts:325` (`isWorkflowTransitionAllowed`). |
| A6 | `[MÉDIO]` | `apps/api/src/routes/publish.ts:1043` + `apps/api/src/git/site-repo.ts:1084-1095` | **PII do aprovador** (nome + e-mail) em duas superfícies **imutáveis**: corpo do PR e autor do commit. O repo `site` é **privado hoje** (verificado), então não há exposição pública — mas a decisão D2 está aberta e, se o repo virar público (o portal é CC BY-SA), o histórico já mergeado expõe e-mails **retroativamente**, sem caminho de exclusão. **Condição de escalada: vira `[BLOQUEANTE]` se a visibilidade mudar antes da correção.** | `gh repo view estudemarxismo/site` → `visibility: PRIVATE`; `publish.ts:1043` `` `- **Aprovado por:** ${actor.name} (\`${actor.email}\`)` ``. |
| A7 | `[SUGESTÃO]` | `apps/api/tests/publish-hardening.test.ts:361-364` | O webhook é testado **só na função pura** (`verifyGitHubSignature`). Não há teste de rota para `401 INVALID_SIGNATURE`, `503 WEBHOOK_NOT_CONFIGURED`, `202 ignored_event` nem para repositório de origem. | `grep -rn "INVALID_SIGNATURE\|WEBHOOK_NOT_CONFIGURED" apps/api/tests/` → só o import/uso da função pura. |
| A8 | `[SUGESTÃO]` | `apps/api/src/git/github-app.ts:201-223` | No fallback de 422, devolve `list[0]` sem validar `head.ref`/`base.ref` do PR retornado. Um 422 por outro motivo com PR aberto na mesma branch mascara o erro real. | Leitura: `if (list.length > 0) return { number: list[0].number, … }`. |
| A9 | `[SUGESTÃO]` | `apps/api/src/git/github-app.ts:151-155` | `Date.parse(data.expires_at)` sem validação: `NaN` ⇒ `NaN - now > margin` é sempre falso ⇒ o cache nunca acerta e cada publish mina um token novo (latência + rate limit). | Leitura do cache: `expiresAtMs: Date.parse(data.expires_at)`. |

**Antes → correção proposta** (não há "depois" nesta rodada: retro-review sem fix ainda):

| # | Antes | Correção proposta (card) |
| :--- | :--- | :--- |
| A1 | `execFileAsync('git', args, { cwd, env })` | `timeout` por comando (default 120 s, env) + `maxBuffer` 10 MB + `ETIMEDOUT` → `GitPushError('TIMEOUT')` → 502 auditado (`t_cc264810`) |
| A2 | `-c http.extraHeader=…` em argv | `GIT_CONFIG_COUNT`/`GIT_CONFIG_KEY_0`/`GIT_CONFIG_VALUE_0` no env do `execFile` (0400 do dono) (`t_59196bbd`) |
| A3 | mint sem `permissions` | `permissions: { contents: 'write', pull_requests: 'write' }` (`t_59196bbd`) |
| A4 | lookup só por `pr_number` | `payload.repository.full_name !== owner/repo` → `202 ignored_repository` (`t_48147e95`) |
| A5 | `if (pr.merged && status !== 'published')` | `isWorkflowTransitionAllowed(status,'published')`; senão `202 invalid_transition` (`t_48147e95`) |
| A6 | nome + e-mail no commit/PR | decisão D2: identidade do App no commit + `login` no corpo; nenhum e-mail (`t_2c87b011`) |
| A7 | só teste unitário do HMAC | testes de rota 401/503/202 (`t_48147e95`) |
| A8 | `list[0]` sem validar | conferir `head.ref === input.head` e `base.ref === input.base` (`t_59196bbd`) |
| A9 | `Date.parse` cru | validar o parse e cair em TTL default (`t_59196bbd`) |

## Fechados

**Vazio por construção.** Este é um retro-review: o código já está em produção e **nenhum** achado desta rodada foi corrigido ainda. O mapa passa a ser preenchido quando cada card fechar (commit + teste que prova). `A1` precisa entrar aqui com commit e teste **antes** de o gate desta feature reabrir; `A2`–`A6` entram à medida que os cards `t_59196bbd`, `t_48147e95`, `t_2c87b011` fecharem.

| Achado | Commit | Teste |
| :--- | :--- | :--- |
| — *(nenhum ainda; retro-review sem fix)* | | |

## Pendências

| # | Severidade | Descrição | Card | Dono |
| :--- | :--- | :--- | :--- | :--- |
| P1 | `[ALTO]` | `runGit` sem timeout/maxBuffer → fila do clone travada, publish indisponível até restart | `t_cc264810` | @dev |
| P2 | `[MÉDIO]` | Token do App em argv (legível em `/proc/<pid>/cmdline`) + mint herdando todas as permissões do App | `t_59196bbd` | @dev |
| P3 | `[MÉDIO]` | Webhook sem escopo de repositório + `sync-pr` ignorando a máquina de estados | `t_48147e95` | @dev |
| P4 | `[MÉDIO]` | PII do aprovador no commit e no corpo do PR (decisão D2 aberta) | `t_2c87b011` | @arq |
| P5 | `[SUGESTÃO]` | Testes de rota do webhook (401/503/202) ausentes | `t_48147e95` | @dev |
| P6 | `[SUGESTÃO]` | Fallback 422 sem validar o PR retornado; `expires_at` inválido desliga o cache | `t_59196bbd` | @dev |

## LGPD

| # | Item | Resultado | Evidência / motivo do N/A |
| :--- | :--- | :--- | :--- |
| 1 | Base legal e finalidade | `OK` | Finalidade declarada: rastrear **quem aprovou** a publicação (`publish.ts:1036-1044`); dado tratado = nome/e-mail do colaborador aprovador. |
| 2 | Minimização | `PARCIAL` | O nome basta para a rastreabilidade; o **e-mail é excedente** e vai para superfície imutável (achado A6). |
| 3 | PII em logs/URLs | `OK` | Logger não recebe corpo de request nem payload editorial; a URL do remoto é limpa e o token não entra nela (`site-repo.ts:494-508`). O e-mail aparece **só** no corpo do PR (repo privado). |
| 4 | Dado de menor | `N/A` | Sem dado de menor no ecossistema: usuários do CMS são colaboradores adultos; nenhuma coleção editorial coleta dado de criança/adolescente. |
| 5 | Retenção e descarte | `N/A` | O publish não cria base própria de PII: o PR/commit é registro de auditoria por design (retenção indefinida é intencional). O que precisa de decisão é a **superfície** (A6), não o prazo. |
| 6 | Direitos do titular | `PARCIAL` | Hoje privado, sem exposição. Se o repo virar público, o e-mail no histórico do GitHub não é eliminável sem reescrever histórico (motivo da condição de escalada de A6). |
| 7 | Fixtures e ambientes não-produção | `OK` | Testes usam e-mails sintéticos (`a@b.c`), DB próprio e remoto git em `tmp` (`estudemarxismo-*-fixture-*`); E2E com banco descartável. Nenhum e-mail real em fixture. |

## STRIDE

`risco_efetivo: alto` (cross-repo + PII) → STRIDE completo obrigatório.

| Categoria | Ameaça | Mitigação verificada | Evidência (`path:line`) / teste | Situação |
| :--- | :--- | :--- | :--- | :--- |
| **S** — Falsificação (Spoofing) | Forjar `POST /api/webhooks/github` dizendo que um PR foi mergeado, publicando sem revisão; ou se passar pelo GitHub App. | HMAC-SHA256 do corpo **cru** comparado em tempo constante, com checagem de tamanho; sem segredo ⇒ `503` (rota inativa); só `pull_request`/`closed` é processado. | `routes/webhooks.ts:63-78`, `:231-253`; teste `publish-hardening.test.ts:361-364` | `OK` (origem autenticada). Ressalva A4: sem escopo de repositório. |
| **T** — Adulteração (Tampering) | Escrever fora da coleção via `../` no slug/idioma, ou commitar conteúdo diferente do validado. | Slug `^[a-z0-9]+(?:-[a-z0-9]+)*$` e `idioma` como `z.enum(['pt-br','es','en'])` no contrato compartilhado; caminho derivado por template; `git add -- <caminhos calculados>`; `astro check` antes do push. | `shared/api-contracts:55`, `shared/content-schemas:206,422-425`; `publish.ts:968-969`; `site-repo.ts:1083` | `OK` — path traversal não é alcançável. |
| **R** — Repúdio (Repudiation) | Negar que publicou (ou qual versão). | `publish_requests` (branch, commit, PR, merged_at) + `revision_events`/`audit_logs` append-only + prova externa no GitHub (autor/SHA). | `db/schema.ts:703-723`; `db/migrations/0006_immutable_audit_tables.ts:28-49`; `publish.ts:249-267` | `OK`. |
| **I** — Vazamento (Information disclosure) | Expor o *installation token* por URL/`.git/config`/argv/log; expor PII do aprovador. | Token fora da URL e de `.git/config` (header por invocação) — **mas em argv** (A2); mint sem `permissions` (A3); PII no commit/PR (A6). | `site-repo.ts:502-508`; `github-app.ts:138-142`; `publish.ts:1043` | **Achado A2 / A3 / A6**. |
| **D** — Negação de serviço (Denial of service) | Travar o motor de publicação com um comando Git que não retorna; publishes repetidos. | Single-flight por revisão (409 imediato, sem fila) e fila por clone — **mas sem timeout** em nenhum comando `git` (A1). | `services/publish-lock.ts:79-99`; `site-repo.ts:518-541,689-695` | **Achado A1** (único `[ALTO]`). |
| **E** — Elevação de privilégio (Elevation of privilege) | `escritor` publicando; salto de estado até `published`. | `requireRole('revisor','webmaster')`; `canPublishViaPullRequest` exige `in_review`/`pr_open`; merge é ato humano. Ressalva: `sync-pr` ignora o mapa (A5). | `publish.ts:833,908-911`; `webhooks.ts:325`; `editorial-workflow.ts:129-140` | **Achado A5** (rota lateral). |

## Observações de contrato (spec × código)

1. **Spec §3.2 promete o que não existe**: "Execução de comando Git · timeout por comando + `maxBuffer` 10 MB" — a evidência citada (`site-repo.ts:168-182`) é o runner de `npm`/`astro`; `runGit` (`:689-695`) não tem nenhum dos dois. Corrigir código **e** a linha da spec (A1).
2. **Spec B9** ("PR de outro repo ⇒ `202 publish_request_not_found`") descreve um comportamento que o código não implementa explicitamente — acerta por acidente do lookup (A4).
3. **Spec R3** ("token nunca entra na URL nem em `.git/config`") está cumprida, mas o critério de aceite correspondente ("não aparece em `.git/config` **nem em mensagem de erro/log**") não cobre argv, que é o vetor real (A2).
4. `createPullRequest` nunca mescla e `closePullRequest` só compensa staleness — o CMS **não** tem caminho para `merge`: confere com ADR-0014/P3.

## Escopo verificado (o que foi lido linha a linha)

`apps/api/src/git/github-app.ts` (364 l.), `apps/api/src/git/site-repo.ts` (1185 l. — foco em 168-200, 360-560, 640-720, 1040-1185), `apps/api/src/routes/webhooks.ts` (433 l., integral), `apps/api/src/routes/publish.ts` (1202 l. — foco 820-1202), `apps/api/src/services/publish-lock.ts` (117 l., integral), `apps/api/src/services/media-publish.ts` (derivação de `relativePath`), callers de `commitAndPushBranch` (5: `publish.ts` + 4 rotas webmaster), `docs/runbooks/github-app.md` (permissões/instalação), `.env.example` (placeholders vazios), testes `publish-hardening`, `publish-branch-lease`, `webhook-pr-merged`, `publish-single-flight`, `publish-race-integration`.
