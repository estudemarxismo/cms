---
feature: publicacao-via-pr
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
adr: [adr-0014, adr-0010]
issue: "#42"
branch: docs/retro-specs-alto-lote1-t_ed1af117
data: 20/12/2026
---

# Spec — publicacao-via-pr (Publicação do CMS via Pull Request no repositório do site)

> **Retro-spec.** Documenta o mecanismo **já em produção** (issues `#42`, `#45`, `#38`, `#47A`), verificado em `estudemarxismo/cms@main`. As decisões estruturais estão em `adr-0014` (mecanismo de escrita via GitHub App) e `adr-0010` (concorrência: CAS + lease + mutex).

## 1. Objetivo e escopo

- **Problema / motivação:** o conteúdo publicado vive como arquivos (`mdx`/`json`) no repositório `estudemarxismo/site` — o portal é estático (ADR-0003), então "publicar" é **escrever em um repositório Git de outro repo**. É a operação de maior efeito externo do sistema: erra, e o site público erra. Antes desta spec o fluxo (worktree isolado, validação Zod, PR via GitHub App, webhook de merge, lease, 409s) existia apenas como código (`apps/api/src/routes/publish.ts`, `apps/api/src/git/site-repo.ts`, `apps/api/src/git/github-app.ts`, `apps/api/src/routes/webhooks.ts`), sem contrato formal para `@dev`/`@sec`.
- **Objetivo:** fixar o contrato ponta a ponta do publish — (a) nada é escrito na `main` do site sem PR; (b) o arquivo publicado é validado contra o schema compartilhado **antes** de virar commit; (c) o push usa **lease explícito** e o publish é **single-flight** por revisão; (d) conflitos e concorrência têm códigos de erro estáveis (`409`), não 5xx genéricos; (e) o estado `published` só é alcançado pelo webhook de merge autenticado.
- **Dentro do escopo:**
  - `POST /api/drafts/:id/publish` (coleções editoriais: `textos`, `analises`, `glossario`, `trilhas`, `timeline`) — `apps/api/src/routes/publish.ts:833`.
  - `POST /api/drafts/:id/sync-pr` (reconciliação manual do estado do PR) — `publish.ts:1104`.
  - Serialização + validação contra os schemas do `@estudemarxismo/shared` (`serializeContentEntry`, `validateSiteContentPayload`) e política de status do site — `apps/api/src/git/serializer.ts`; `publish.ts:545-600`.
  - Mídia publicada junto do conteúdo (materialização de assets + variantes no worktree) — `apps/api/src/services/media-publish.ts`; `publish.ts:579-593`.
  - Worktree temporário + `astro check` + commit + push com lease explícito — `apps/api/src/git/site-repo.ts:396-422,1042-1120`.
  - Cliente GitHub App (JWT RS256 → installation token com cache) e abertura/reuso de PR — `apps/api/src/git/github-app.ts:90-199`.
  - Webhook `POST /api/webhooks/github` (assinatura HMAC-SHA256, idempotência, transições de estado) — `apps/api/src/routes/webhooks.ts`.
  - Concorrência: CAS por `expectedVersion`, re-checagem dentro da transação, mutex in-process por revisão e mutex por clone do repo — `apps/api/src/services/publish-lock.ts`, `apps/api/src/git/site-repo.ts:518-535`, `publish.ts:660-694`.
  - Máquina de estados editorial (`draft` → `in_review` → `pr_open` → `published`, com `changes_requested`) — `apps/api/src/services/editorial-workflow.ts:129-140`.
- **Fora de escopo:**
  - Publicação das **estruturas do webmaster** (navegação, rodapé, categorias, FAQ, páginas). Elas reutilizam os mesmos primitivos (`siteRepo.commitAndPushBranch` + `githubClient.createPullRequest` — `apps/api/src/routes/webmaster-navigation.ts:161-196`), mas têm contrato próprio: ver a retro-spec `estrutura-webmaster-workflow`.
  - Deploy do site (GitHub Actions → Cloudflare Workers): `adr-0003`.
  - Revisão editorial no CMS (comentários/threads/diff): retro-spec `revisao-editorial-e-diff`.
  - Criação/configuração do GitHub App, permissões na instalação e rotação da chave privada — `docs/runbooks/github-app.md`, `docs/runbooks/rotacao-segredos.md`.
  - Retenção/poda de branches antigas no repo do site (há poda após merge; política ampla é de infra).
- **Usuários / papéis afetados:** `revisor` e `webmaster` (quem publica), `escritor` (não publica; vê o estado do PR), dono do repo do site (quem faz o merge no GitHub), público do site (efeito final).

## 2. Contratos (entrada, saída, erros)

### 2.1 Entrada

| Origem | Contrato (tipo/schema) | Validação na fronteira | Autorização |
| :--- | :--- | :--- | :--- |
| `POST /api/drafts/:id/publish` | corpo `PublishDraftInputSchema` = `{ expectedVersion: number }` (inteiro > 0) — `@estudemarxismo/shared` `src/api-contracts.ts:243` | `safeParse` do schema compartilhado (fonte única, sem parse inline no consumidor); `:id` precisa existir como rascunho de conteúdo — `publish.ts:875-900` | `revisor` ou `webmaster` (`requireRole`) — `publish.ts:833` |
| `POST /api/drafts/:id/sync-pr` | sem corpo | rascunho precisa ter PR associado (senão `404 PR_NOT_FOUND`) | `revisor` ou `webmaster` — `publish.ts:1104` |
| `POST /api/webhooks/github` | corpo **cru** JSON do evento `pull_request` + header `X-Hub-Signature-256: sha256=<hmac>` + `X-GitHub-Event` | HMAC-SHA256 do corpo cru comparado em tempo constante; sem segredo configurado a rota responde `503` e fica inativa; evento ≠ `pull_request` ou ação ≠ `closed` ⇒ `202` ignorado — `webhooks.ts:236-270` | origem autenticada por assinatura (não por usuário) |
| Conteúdo a publicar | payload do rascunho + `bodyMdx` validados contra `SITE_CONTENT_SCHEMAS[type]` | `serializeContentEntry` lança `ContentValidationError` com `fieldErrors` ⇒ `400 CONTENT_VALIDATION_ERROR` — `publish.ts:550-577` | já autenticado (payload vem do banco, não do request) |
| Referências de mídia | `resolveRevisionMediaForPublish` (assets da revisão + variantes) | `MediaPublishError` ⇒ `400 MEDIA_VALIDATION_ERROR`; arquivo acima do limite por tipo ⇒ erro de validação de mídia (`apps/api/src/routes/media.ts:212`) | já autenticado |

### 2.2 Saída

| Saída | Contrato | Campos-chave | Observações |
| :--- | :--- | :--- | :--- |
| `200` do publish | `{ published: true, branchName, relativePath, commitSha, pr, media[], variants[] }` — `publish.ts:1076-1096` | `commitSha` (SHA do commit na branch editorial), `pr` = `PullRequestResult` (`number`, `url`, `state`, `merged?`) — `apps/api/src/git/github-app.ts:5-14` | não devolve token nem URL autenticada do Git |
| `publish_requests` (persistência) | linha por tentativa de publish — `apps/api/src/db/schema.ts:703-723` | `branch_name`, `commit_sha`, `pr_number`, `pr_url`, `pr_status`, `ci_status`, `merged_at`, `error_message` | `commit_sha` aceita 40 **ou** 64 chars (migração `0009`, repo do site em sha256) |
| `200` do `sync-pr` | estado do PR reconciliado (`prStatus`/`ciStatus`) | `prStatus`, `ciStatus` | rede (`getPullRequest`) roda **fora** da transação — `publish.ts:1141` |
| Webhook | `202 { handled: false, reason }` para evento/ação não tratados ou PR desconhecido | `reason` (`ignored_event`, `ignored_action`, `publish_request_not_found`, `revision_not_found`) | webhook nunca devolve 5xx por payload irrelevante |
| Eventos e auditoria | `revision_events` + `audit_logs` (append-only) | ator, ação (`draft.publish_*`), `branchName`, `relativePath` | `publish.ts:249-267`; `webhooks.ts:147,182,315,355` |

### 2.3 Erros padronizados

Formato do corpo: `{ "error": "<CODE>", "message": "<pt-BR amigável>", "details"?: {...} }`.

| HTTP | `error` | Quando ocorre | Mensagem (pt-BR) |
| :--- | :--- | :--- | :--- |
| 400 | `VALIDATION_ERROR` | corpo do publish fora do `PublishDraftInputSchema` — `publish.ts:877-881` | erros por campo (`fieldErrors`) |
| 400 | `UNSUPPORTED_PUBLISH_TARGET` | alvo não é coleção editorial (ex.: área do webmaster) — `publish.ts:891-900` | `Publicação automática via MDX/JSON disponível apenas para coleções editoriais nesta fase.` |
| 400 | `CONTENT_VALIDATION_ERROR` | conteúdo não passa no schema Zod do site — `publish.ts:562-576` | `Corrija os erros de validação antes de publicar.` |
| 400 | `MEDIA_VALIDATION_ERROR` | asset ausente/inválido/variante inválida — `publish.ts:582-592` | mensagem específica do erro de mídia |
| 401 | `INVALID_SIGNATURE` | webhook sem `X-Hub-Signature-256` ou HMAC divergente — `webhooks.ts:246-253` | `Assinatura do webhook inválida.` |
| 400 | `INVALID_PAYLOAD` | corpo do webhook não é JSON — `webhooks.ts:260-265` | `Corpo JSON inválido.` |
| 404 | `DRAFT_NOT_FOUND` | `:id` inexistente — `publish.ts:836-838` | `Rascunho não encontrado.` |
| 404 | `PR_NOT_FOUND` | `sync-pr` sem PR associado — `publish.ts:1114-1130` | `Rascunho sem Pull Request associado.` |
| 409 | `STALE_DRAFT` | `expectedVersion` ≠ versão atual (fora **ou** dentro da transação final) — `publish.ts:192-209,676-682` | cliente deve recarregar a versão |
| 409 | `PUBLISH_IN_PROGRESS` | já existe publish em voo para a **mesma** revisão — `publish.ts:846-860`; `apps/api/src/services/publish-lock.ts:79-83` | devolve `startedAt` do publish em voo |
| 409 | `INVALID_STATUS_TRANSITION` | status editorial não permite publicar (só `in_review` ou `pr_open`) — `publish.ts:908-910`; `editorial-workflow.ts:129-140` | explica o status atual |
| 409 | `GRAPH_INTEGRITY` | referências cruzadas do rascunho quebradas — `publish.ts:925-933` | issue de integridade do grafo |
| 409 | `PUBLISH_BRANCH_CONFLICT` | branch editorial divergente do remoto (subcódigo `BRANCH_CONFLICT` do push) — `publish.ts:230-270` | retry acionável (Republicar) |
| 502 | `PUBLISH_GIT_PUSH_DENIED` | App sem `Contents: Read and write` no repo do site (`PERMISSION_DENIED`) | ação de infra documentada no runbook |
| 502 | `PUBLISH_GIT_PUSH_FAILED` | não foi possível ler o SHA remoto para o lease (`LEASE_UNAVAILABLE`) — aborta sem sobrescrever | `publish.ts:230-240,1126` |
| 422 | `ASTRO_CHECK_FAILED` | `astro check` falhou no worktree (conteúdo/tipos inválidos para o site) — `publish.ts:360-370` | erro de conteúdo, não de servidor |
| 503 | `PUBLISHER_NOT_CONFIGURED` | GitHub App ausente na configuração — `publish.ts:945-952,1104-1108` | `GitHub App não configurado.` |
| 503 | `PUBLISH_REGISTRY_AUTH_MISSING` | `npm ci` do site sem credencial válida do registry (`#45`) — `publish.ts:330-340` | hint operacional |
| 503 | `WEBHOOK_NOT_CONFIGURED` | `GITHUB_WEBHOOK_SECRET` ausente — `webhooks.ts:236-243` | webhook inativo (nunca aceita payload não verificado) |

## 3. Regras de negócio e requisitos de performance

### 3.1 Regras de negócio

| # | Regra (testável) | Justificativa | Evidência / teste |
| :--- | :--- | :--- | :--- |
| R1 | O publish **nunca** escreve na `main` do site: cria/reaproveita branch editorial, commita e abre (ou reusa) PR contra a base. | a `main` só recebe por merge revisado (gate humano). | `apps/api/src/git/site-repo.ts:1053,1105`; `apps/api/src/routes/publish.ts:1031-1046` |
| R2 | Autenticação no GitHub é por **GitHub App**: JWT RS256 → *installation token* de curta duração, cacheado em memória e **nunca persistido**. | credencial de longa duração no banco/repo é o risco C1 da auditoria. | `apps/api/src/git/github-app.ts:90-156,160` |
| R3 | O token nunca entra na URL do remoto nem em `.git/config`: vai como `http.extraHeader` por invocação do processo git. | evita vazamento por log de erro do git e por config persistida. | `apps/api/src/git/site-repo.ts:494-508` |
| R4 | O conteúdo é validado contra o schema compartilhado **antes** do commit; falha ⇒ `400` e nenhum PR é aberto. | não gastar PR/CI com conteúdo inválido. | `apps/api/src/routes/publish.ts:550-577`; `apps/api/src/git/serializer.ts:124-160` |
| R5 | O caminho do arquivo no site é derivado do tipo + idioma + slug, e o slug é restrito a `[a-z0-9-]`. | impede path traversal e arquivo em coleção errada. | `@estudemarxismo/shared` — `src/content-schemas.ts:510-517`; `src/api-contracts.ts:89` |
| R6 | O commit é feito em worktree temporário isolado, com `astro check` antes do push e limpeza garantida (`finally`). | não sujar o clone base; barrar quebra de build no site. | `apps/api/src/git/site-repo.ts:1050-1058,1079-1083,1098-1117` |
| R7 | O push usa `--force-with-lease` **explícito** (SHA remoto lido por `ls-remote`); sem SHA, aborta em vez de usar lease implícito. | lease implícito causava `stale info` em retry (bug de 17/12). | `apps/api/src/git/site-repo.ts:396-422,1126` |
| R8 | Publish é **single-flight por revisão**: a segunda requisição concorrente recebe `409 PUBLISH_IN_PROGRESS` imediatamente (não enfileira). | double-click e duas abas com a **mesma** versão passariam do CAS. | `apps/api/src/services/publish-lock.ts:79-99`; `publish.ts:846-860` |
| R9 | `expectedVersion` é conferido duas vezes: antes do trabalho pesado (CAS barato e acionável) e novamente como **primeira instrução** da transação final. | o push pode demorar; a revisão não pode avançar no meio. | `apps/api/src/routes/publish.ts:192-209,676-682` |
| R10 | Operações Git no mesmo clone são serializadas por fila (mutex por `repoPath`); repos distintos seguem concorrentes. | `worktree add`/índice/`fetch` não são seguros em paralelo. | `apps/api/src/git/site-repo.ts:510-535` |
| R11 | Só `in_review` (ou `pr_open`, para atualizar o mesmo PR) pode publicar; `published` é somente-leitura. | máquina de estados editorial. | `apps/api/src/services/editorial-workflow.ts:129-154` |
| R12 | `published` só é alcançado pelo **webhook de merge**; o CMS nunca mescla PR. | o merge é ato humano no GitHub. | `apps/api/src/routes/webhooks.ts:268-272,340-370` |
| R13 | Webhook exige assinatura HMAC-SHA256 do corpo cru em tempo constante e é **idempotente** (reentrega não duplica eventos). | URL não é segredo; reentrega do GitHub é normal. | `apps/api/src/routes/webhooks.ts:62-77,315` |
| R14 | PR fechado **sem** merge devolve o rascunho para ajustes (`changes_requested`), não deixa preso em `pr_open`. | evita rascunho órfão. | `apps/api/src/routes/webhooks.ts:298-320` |
| R15 | Toda falha de push é classificada e **auditada** (`draft.publish_branch_conflict`, `draft.publish_push_denied`, `draft.publish_push_failed`, `draft.publish_push_timeout`). | responsabilização e diagnóstico. | `apps/api/src/routes/publish.ts:249-267` |
| R16 | O PR carrega rastreabilidade: coleção, slug, arquivo, SHA curto e a **atribuição** — constante `PUBLISH_ATTRIBUTION_LINE`, sem nome nem e-mail (`adr-0014` §8/D2). | origem e responsabilidade da publicação, sem PII em superfície imutável. | `apps/api/src/routes/publish.ts:1036-1044`; `apps/api/src/git/publish-attribution.ts:30` |
| R17 | **Todo** comando Git do motor roda com `timeout` por comando (`GIT_TIMEOUT_MS`, default 120 s, validado como `ASTRO_CHECK_TIMEOUT_MS` — valor inválido cai no default) e `maxBuffer` de 10 MB; estouro → `GitPushError('TIMEOUT')` (502 acionável + auditoria) e a fila do clone é liberada. | um `git` pendurado não pode congelar `withRepoLock` (nem o publish) até o restart do container. | `apps/api/src/git/site-repo.ts:40,48,84,642,850-873`; teste `apps/api/tests/publish-git-timeout.test.ts` |

### 3.2 Performance

| Métrica | Alvo | Como medir |
| :--- | :--- | :--- |
| Duração total do publish | N/A — sem alvo formal; o caminho é dominado por `npm ci` + `astro check` no worktree (segundos a minutos). Baseline observável por estágio. | `publish_total`, `worktree_add`, `pr_create` e `bookkeeping` via `logStage`/`measureStage` — `publish.ts:864,1052,1100`; `apps/api/src/observability/timing.ts` |
| Execução de comando Git | **timeout por comando** (`GIT_TIMEOUT_MS`, default 120 s; valor inválido cai no default) + `maxBuffer` 10 MB; `execFile` **sem shell** (sem interpolação). Estouro → `GitPushError('TIMEOUT')` (502 `PUBLISH_GIT_PUSH_FAILED`) e a fila do clone **volta a andar** | `apps/api/src/git/site-repo.ts:40,48,84,850-873`; teste `apps/api/tests/publish-git-timeout.test.ts` |
| Timeout de `astro check` / `npm ci` (toolchain) | configurável por env (`ASTRO_CHECK_TIMEOUT_MS` / `SITE_DEPS_INSTALL_TIMEOUT_MS`); valor inválido cai no default; `maxBuffer` 10 MB | `apps/api/src/git/site-repo.ts:42-56,215-223,819-838` |
| Concorrência | 1 publish por revisão; N revisões **distintas** concorrem (lock por chave) | `apps/api/src/services/publish-lock.ts:37`; teste `activePublishLockCount()` |

## 4. Casos de borda

| # | Cenário | Comportamento esperado | Coberto por |
| :--- | :--- | :--- | :--- |
| B1 | Duplo clique / duas abas com a **mesma** versão | 1 publish; a segunda recebe `409 PUBLISH_IN_PROGRESS` com `startedAt` | `publish-lock.ts:79-83`; `publish.ts:846-860` |
| B2 | Aba obsoleta (`expectedVersion` antigo) | `409 STALE_DRAFT` **antes** de qualquer trabalho de domínio | `publish.ts:192-209` |
| B3 | Revisão avança **durante** o push | transação final rejeita (`STALE_DRAFT`) e o PR já criado é compensado (fecha branch/PR) | `publish.ts:1048-1074`; `commitPublishBookkeeping` |
| B4 | Retry após falha de push | lease explícito relido do remoto ⇒ não cai em `stale info` | `site-repo.ts:396-422` |
| B5 | PR já aberto para a mesma branch | PR é **reutilizado**, não duplicado | `github-app.ts:183-235` (busca antes de criar) |
| B6 | Branch editorial existe no remoto com conteúdo divergente | `409 PUBLISH_BRANCH_CONFLICT` (acionável) | `publish.ts:230-270` |
| B7 | Reentrega do webhook (GitHub retry) | no-op idempotente; sem evento duplicado | `webhooks.ts:147,315` |
| B8 | Webhook de PR **fechado sem merge** | rascunho volta para `changes_requested` | `webhooks.ts:298-320` |
| B9 | Webhook de PR desconhecido / de outro repo | `202 publish_request_not_found` (não 500) | `webhooks.ts:283-296` |
| B10 | `astro check` falha no worktree | `422 ASTRO_CHECK_FAILED`, worktree removido, nenhum push | `apps/api/src/routes/publish.ts:360-370`; `apps/api/src/git/site-repo.ts:1079,1109-1115` |
| B11 | `npm ci` sem credencial do registry (401 mascarado como timeout) | `503 PUBLISH_REGISTRY_AUTH_MISSING` com hint (não "timeout" genérico) | `publish.ts:330-340`; `site-repo.ts:194-212` |
| B12 | GitHub App sem `Contents: RW` | `502 PUBLISH_GIT_PUSH_DENIED` + auditoria + alerta | `publish.ts:230-270` |
| B13 | GitHub API fora / 5xx na criação do PR | erro 502 tipado; lock liberado no `finally` | `publish.ts:1097-1099`; `github-app.ts:183-235` |
| B14 | Conteúdo com mídia referenciada mas ausente | `400 MEDIA_VALIDATION_ERROR` antes do PR | `publish.ts:579-593` |
| B15 | Slug com caracteres fora de `[a-z0-9-]` | rejeitado no schema do rascunho (nunca chega ao caminho de arquivo) | `@estudemarxismo/shared` `src/api-contracts.ts:89`; `src/content-schemas.ts:510-517` |
| B16 | `GITHUB_WEBHOOK_SECRET` ausente | webhook `503` (inativo), publish continua funcionando | `webhooks.ts:236-243` |
| B17 | Publish de alvo do webmaster pela rota de coleções | `400 UNSUPPORTED_PUBLISH_TARGET` (fluxo próprio) | `publish.ts:891-900` |
| B18 | Processo reinicia com publish em voo | lock in-process se perde; o rascunho fica em `in_review`/`pr_open` e o estado real vem do GitHub (`sync-pr`) | `publish-lock.ts:17-21`; `publish.ts:1104` |
| B19 | Comando Git **pendura** (rede/DNS/proxy/GitHub lento) no `fetch`/`ls-remote`/`push` | processo encerrado no `GIT_TIMEOUT_MS`; `GitPushError('TIMEOUT')` → `502 PUBLISH_GIT_PUSH_FAILED` (`subcode: 'TIMEOUT'`) + log `site.git.timeout` + auditoria `draft.publish_push_timeout`; a fila de `withRepoLock` **volta a andar** e a próxima operação do mesmo clone roda | `apps/api/src/git/site-repo.ts:850-873`; `publish.ts:249-267`; teste `apps/api/tests/publish-git-timeout.test.ts` |

## 5. Modelagem de ameaças (STRIDE)

`risco_provisorio: alto` (triagem `contrato_cross_repo: true`, `pii_menor: true`).

| Categoria | Ameaça (como o ataque ou erro explora) | Mitigação obrigatória | Evidência (`path:line`) ou teste |
| :--- | :--- | :--- | :--- |
| **S** — Falsificação (Spoofing) | Forjar um POST no `/api/webhooks/github` dizendo que um PR foi `merged`, publicando conteúdo sem revisão; ou se passar pelo GitHub App. | Assinatura `X-Hub-Signature-256` = HMAC-SHA256 do corpo **cru** com `GITHUB_WEBHOOK_SECRET`, comparada em tempo constante; sem segredo ⇒ `503` e rota inativa; só `pull_request`/`closed` é processado; segredo nunca aparece em log. | `apps/api/src/routes/webhooks.ts:62-77,246-258`; `:236-243` |
| **T** — Adulteração (Tampering) | Injetar/alterar o que vai para o repo do site: caminho com `../` (escrever fora da coleção), frontmatter inválido, MDX malicioso, commit diferente do aprovado. | Schema Zod compartilhado valida o payload antes de serializar; slug restrito a `[a-z0-9-]`; caminho derivado por template em `src/content/<tipo>/<idioma>/<slug>.<ext>`; `astro check` no worktree antes do push; `git add --` restrito aos caminhos calculados; commit é exatamente o arquivo serializado. | `apps/api/src/routes/publish.ts:550-577,968`; `@estudemarxismo/shared` `estudemarxismo/schemas` `src/api-contracts.ts:89`, `src/content-schemas.ts:510-517`; `apps/api/src/git/site-repo.ts:1079-1083` |
| **R** — Repúdio (Repudiation) | Editor nega que publicou (ou que publicou uma versão específica); ou alguém apaga o registro da publicação. | `publish_requests` grava `commit_sha`, `pr_number`, `pr_url`, `pr_status`, `merged_at`; `revision_events` e `audit_logs` são append-only por trigger; no GitHub, a prova externa é o **ator do merge** e o SHA — não o autor do commit (ADR-0014 §8: o commit é sempre do App, sem PII, e a autoria humana vive no `audit_logs`/`revision_events`). | `apps/api/src/db/schema.ts:703-723`; `apps/api/src/db/migrations/0006_immutable_audit_tables.ts:28-49`; `apps/api/src/routes/publish.ts:741-751`; `adr-0014` §8 |
| **I** — Vazamento de dados (Information disclosure) | Vazar o *installation token* / chave privada do App por URL de remoto, `.git/config` ou log de erro do git; vazar dado pessoal do aprovador em superfície imutável do repositório. | Token só em memória (cache com expiração) e injetado por `http.extraHeader` na invocação (URL do remoto limpa, nada em `.git/config`); `GITHUB_APP_PRIVATE_KEY_BASE64` só em env de runtime; **nenhum nome/e-mail humano em commit ou corpo de PR** — visualização e atribuição de autoria são do App (`estudemarxismo-cms[bot]`, `adr-0014` §8/D2) e a atribuição humana é referência (`audit_logs`, `publish_requests`), não dado; logger não recebe corpo de request nem payload editorial. | `apps/api/src/git/github-app.ts:90-156`; `apps/api/src/git/site-repo.ts:494-508`; `.env.example:39-41`; `apps/api/src/observability/logger.ts:15-20`; `adr-0014` §8 |
| **D** — Negação de serviço (Denial of service) | Disparar publishes repetidos para travar o processo (worktree + `npm ci` + `astro check` são caros), comando Git que pendura, payload gigante. | Single-flight por revisão (409 imediato, sem fila); fila por clone serializa Git; **todo** `execFile` sem shell com `timeout` (Git: `GIT_TIMEOUT_MS`, default 120 s) e `maxBuffer` 10 MB — um `git` pendurado é encerrado e a fila do clone volta a andar; worktree sempre removido no `finally`; falha de `astro check`/registry/timeout de Git tem código próprio (não retenta em laço). | `apps/api/src/services/publish-lock.ts:79-99`; `apps/api/src/git/site-repo.ts:40,48,215-223,642,850-873`; `apps/api/src/routes/publish.ts:249-267`; teste `apps/api/tests/publish-git-timeout.test.ts` |
| **E** — Elevação de privilégio (Elevation of privilege) | `escritor` publicando sem revisão; revisor publicando fora do estado permitido; publish pulando o gate humano e escrevendo direto na `main`. | `requireRole('revisor','webmaster')` no servidor; máquina de estados exige `in_review`/`pr_open`; escrita só em branch editorial + PR (nunca `main`); o merge é ato humano no GitHub. | `apps/api/src/routes/publish.ts:833,908-910`; `apps/api/src/services/editorial-workflow.ts:129-140`; `apps/api/src/git/site-repo.ts:1053` |

## 6. Fluxos e máquina de estados

Transições permitidas são exatamente as de `ALLOWED_STATUS_TRANSITIONS` (`apps/api/src/services/editorial-workflow.ts:28-35`) — nenhum caminho aceita salto arbitrário (`#39`/ADR-0010).

```mermaid
stateDiagram-v2
    [*] --> draft
    draft --> in_review: autor envia para revisão
    draft --> archived: descartar
    changes_requested --> in_review: autor corrige e reenvia
    changes_requested --> archived: descartar
    in_review --> changes_requested: revisor pede ajustes
    in_review --> pr_open: publish via PR<br/>(worktree + astro check + push + PR)
    in_review --> published: publicação sem PR (caminho legado permitido pelo mapa)
    in_review --> archived: descartar
    pr_open --> published: webhook pull_request closed + merged
    pr_open --> changes_requested: webhook closed SEM merge
    pr_open --> archived: descartar
    published --> archived: retirar do acervo
    archived --> draft: reabrir
    note right of pr_open
        Read-only no CMS: editar exigiria
        divergir do arquivo no Git
        (READ_ONLY_WORKFLOW_STATUSES)
    end note
```

`published` só deixa o fluxo por `archived`; alterar conteúdo publicado exige **nova revisão** (`editorial-workflow.ts:37-42`).

```mermaid
sequenceDiagram
    autonumber
    actor R as Revisor/Webmaster
    participant API as API publish.ts
    participant LK as publish-lock (in-process)
    participant DB as SQLite
    participant WT as worktree (tmp)
    participant GH as GitHub (site repo)
    R->>API: POST /api/drafts/:id/publish { expectedVersion }
    API->>API: requireRole(revisor|webmaster)
    API->>LK: acquirePublishLock(revisionId)
    alt já em voo
        LK-->>API: acquired=false
        API-->>R: 409 PUBLISH_IN_PROGRESS { startedAt }
    end
    API->>DB: CAS expectedVersion (fora de tx)
    alt versão divergente
        API-->>R: 409 STALE_DRAFT
    end
    API->>API: estado permite? (in_review|pr_open) + integridade do grafo
    API->>API: serializeContentEntry + Zod (shared)
    API->>WT: worktree add -B editorial/* + node_modules cache
    API->>WT: astro check (falha ⇒ 422, sem push)
    API->>WT: git add -- <caminho calculado> + commit
    API->>GH: push --force-with-lease=<ref>:<sha remoto lido>
    alt push falha
        API-->>R: 409 PUBLISH_BRANCH_CONFLICT | 502 PUBLISH_GIT_PUSH_DENIED/FAILED (auditado)
    end
    API->>GH: createPullRequest (reusa PR se a branch já tem um)
    API->>DB: transação: revalida versão, grava pr_open + publish_requests + auditoria
    API-->>R: 200 { commitSha, pr, media, variants }
    Note over GH,API: merge no GitHub ⇒ webhook (HMAC) ⇒ published<br/>fechado sem merge ⇒ changes_requested
```

## 7. Especificação de integração

| Integração | Direção | Contrato / protocolo | Versão / pin | Permissões / segredo | Tratamento de falha |
| :--- | :--- | :--- | :--- | :--- | :--- |
| GitHub App (repo `estudemarxismo/site`) | produtor | REST: `POST /app/installations/:id/access_tokens`, `POST /repos/:o/:r/pulls`, `GET /pulls?head=…`; JWT RS256 assinado com a chave do App | API v3 (`api.github.com`) | **Contents: Read & write** (branch/push/prune) e **Pull requests: Read & write** — `docs/runbooks/github-app.md` §1.3 | token 5xx/422 ⇒ erro tipado; 502 acionável; nenhum retry cego |
| Webhook GitHub | consumidor | `POST /api/webhooks/github`, `X-GitHub-Event: pull_request`, `X-Hub-Signature-256` | — | `GITHUB_WEBHOOK_SECRET` (runtime) | sem segredo ⇒ `503`; assinatura inválida ⇒ `401`; evento irrelevante ⇒ `202` |
| Git (clone local do site) | consumidor/produtor | `git worktree add -B`, `add`, `commit`, `push --force-with-lease=<ref>:<sha>`, `ls-remote`; autor/committer do commit = **identidade do App**, nunca o ator (`adr-0014` §8/D2) | binário `git` do container | token por `http.extraHeader` (nunca na URL) | `GitPushError` com subcódigo (`BRANCH_CONFLICT`, `PERMISSION_DENIED`, `LEASE_UNAVAILABLE`, `TIMEOUT`) |
| `@estudemarxismo/shared` | consumidor | `PublishDraftInputSchema`, `ContentTypeSchema`, `resolveContentRelativePath`, `SITE_CONTENT_SCHEMAS` | **1.3.0** (pin exato) | registry `npm.pkg.github.com` (token no build/`npm ci`) | guard `scripts/check-shared-pin.mjs` |
| Repo do site (contrato de conteúdo) | produtor | MDX/JSON em `src/content/<tipo>/<idioma>/<slug>.<ext>` + assets em `public/media/<sha256-12>.<ext>` | — | — | `astro check` pré-push + validação no build do site |
| npm registry (deps do site no worktree) | consumidor | `npm ci` no worktree com token do registry | lockfile do site | `NODE_AUTH_TOKEN`-equivalente (PAT classic, `#45`) | `503 PUBLISH_REGISTRY_AUTH_MISSING` |

- **Envs novas:** nenhuma. Contrato atual (todas runtime-only no Coolify): `SITE_REPO_PATH` / `SITE_REPO_REMOTE` (`.env.example:9-10`), `GITHUB_APP_ID` / `GITHUB_APP_INSTALLATION_ID` / `GITHUB_APP_PRIVATE_KEY_BASE64` (`:39-41`), `NODE_AUTH_TOKEN` do registry privado (`:43-52`), `GITHUB_WEBHOOK_SECRET` (`:60`). Branch base do site: `main` por default (`apps/api/src/git/site-repo.ts:677`).
- **Migrações:** nenhuma nesta spec (a `0009` já ajustou `publish_requests.commit_sha` para sha256).
- **Autoria e atribuição (`adr-0014` §8/D2):** nenhuma superfície do repositório do site carrega dado pessoal. Autor **e** committer de todo commit criado pelo CMS são a identidade do App — `estudemarxismo-cms[bot] <${GITHUB_APP_ID}+estudemarxismo-cms[bot]@users.noreply.github.com>` — e o corpo do PR não traz nome nem e-mail; a linha de atribuição é a constante `` - **Gerado por:** GitHub App `estudemarxismo-cms` · autoria humana em `audit_logs` (CMS) `` (sem interpolação). A atribuição nominal vive **fora** do repositório: `audit_logs`/`revision_events` (append-only), `publish_requests` e o ator do merge no GitHub.
- **Contrato cross-repo:** consome `@estudemarxismo/shared@1.3.0` e **produz** contrato de arquivo para `estudemarxismo/site` (MDX/frontmatter + `public/media/*`). Mudança de formato exige bump no shared e/ou review do site.

## 8. Critérios de aceite (testes obrigatórios)

- [ ] Publish com `escritor` ⇒ `403 FORBIDDEN_ROLE`; com `revisor` em `in_review` ⇒ sucesso; em `published` ⇒ `409 INVALID_STATUS_TRANSITION` (R6, R11).
- [ ] Duas requisições concorrentes para a mesma revisão ⇒ exatamente 1 sucesso e 1 `409 PUBLISH_IN_PROGRESS` (R8, B1).
- [ ] `expectedVersion` divergente ⇒ `409 STALE_DRAFT` sem tocar em Git/PR (R9, B2).
- [ ] Conteúdo fora do schema ⇒ `400 CONTENT_VALIDATION_ERROR` e **nenhum** push/PR (R4, B10).
- [ ] Webhook com assinatura inválida ⇒ `401 INVALID_SIGNATURE`; sem segredo ⇒ `503`; reentrega ⇒ no-op (R13, B7).
- [ ] Webhook `closed` + `merged` ⇒ `published`; `closed` sem merge ⇒ `changes_requested` (R12, R14, B8).
- [ ] Push que falha por lease ⇒ `502 PUBLISH_GIT_PUSH_FAILED` **sem** sobrescrever a branch remota (R7, B4).
- [ ] Falha de push grava `audit_logs` com o subcódigo (R15).
- [ ] Comando Git que estoura o `GIT_TIMEOUT_MS` ⇒ `502 PUBLISH_GIT_PUSH_FAILED` com `subcode: 'TIMEOUT'` + auditoria `draft.publish_push_timeout` + log `site.git.timeout`, e a operação seguinte enfileirada no mesmo clone roda (fila de `withRepoLock` liberada) — sem 500 genérico e sem restart (R17, B19).
- [ ] Worktree é removido após sucesso **e** após erro (sem lixo em `tmp`) (R6).
- [ ] Token do GitHub App não aparece em `.git/config` nem em mensagem de erro/log (S, I).
- [ ] `relativePath` gerado corresponde ao slug validado e nunca sai de `src/content/<tipo>/<idioma>/` (T, B15).
- [ ] O commit criado no repo do site tem `git log -1 --format='%an|%ae'` = `estudemarxismo-cms[bot]|<appId>+estudemarxismo-cms[bot]@users.noreply.github.com` — identidade do App, não do ator (I, `adr-0014` §8/D2).
- [ ] O corpo do PR criado não casa com `[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}` (nenhum e-mail), verificado sobre o argumento capturado no mock de `createPullRequest` (I).
- [ ] `CommitBranchOptions` não aceita `authorName`/`authorEmail` — a reintrodução de PII no commit falha na compilação (S/I, `adr-0014` §8/D2).

## 9. Premissas, ambiguidades e decisões abertas

| # | Tipo | Descrição | Decisão adotada / quem decide |
| :--- | :--- | :--- | :--- |
| P1 | Premissa | Deploy é **single-instance** (uma réplica da API). O single-flight lock é in-process e não é durável. | `@arq` — documentado em `publish-lock.ts:17-21`; multi-réplica exige lock durável (D1) |
| P2 | Premissa | O repo do site é um clone local no host (volume) e o `git`/`npm ci`/`astro` rodam dentro do container da API. | `@infra` — premissa de deploy |
| P3 | Premissa | O merge do PR é feito pelo dono no GitHub; o CMS não tem permissão nem código para mesclar. | ADR-0014 |
| P4 | Premissa (revista) | **Nenhuma superfície do repositório do site carrega dado pessoal.** O commit é do App (`estudemarxismo-cms[bot]`) e o corpo do PR usa uma linha constante de origem; a atribuição humana é referência (`audit_logs`, `publish_requests`, ator do merge). | `@arq` — `adr-0014` §8/D2 (Emenda de 20/12/2026). Antes desta emenda a premissa era "nome + e-mail em repo privado" |
| D1 | Aberta | **Lock não durável**: com 2 réplicas, dois publishes podem colidir no push (mitigado pelo lease explícito, não pelo lock). Migrar para tabela `publish_locks` com TTL/heartbeat? | PO — GATE 1 da próxima evolução; dívida registrada em ADR-0010 |
| D2 | **Fechada** | **PII nas superfícies do repo**: manter nome/e-mail do aprovador, trocar por `login` do GitHub ou remover? | `adr-0014` §8 (20/12/2026): **removida** — commit com identidade do App, corpo do PR sem nome/e-mail. `login` descartado: o CMS não tem login do GitHub (`users` sem `github_login`; auth por Cloudflare Access). Decisão do PO (ratificação em §7 do ADR) pendente, não a especificação |
| D3 | Aberta | **Reconciliação**: `sync-pr` é manual. Um job periódico que reconcilia `pr_open` órfão (PR merged mas webhook perdido) seria mais confiável? | PO — hoje o operador tem botão; webhook perdido deixa o rascunho em `pr_open` até alguém sincronizar |
| D4 | Aberta | **Poda de branches editoriais** no repo do site: hoje a poda ocorre após merge; branches órfãs (PR fechado sem merge) não são podadas automaticamente. | `@infra`/`@dev` |
| D5 | Aberta | **Histórico retroativo do repo do site** (o que a emenda D2 não alcança): já existem **3 PRs** com e-mail no corpo (`#51` fechado, `#52` e `#54` mergeados), `111` commits com `pspontes@gmail.com` na `main` (+ `35` em `refs/pull/*/head`) e `1 + 2` com `opedropontes@proton.me`. Tornar o repo público hoje expõe isso de forma permanente. | **PO** — 3 opções com custo em `adr-0014` §8.7: (i) republicar com histórico novo; (ii) `filter-repo`; (iii) aceitar (os e-mails são do próprio PO). Pré-requisito do lançamento público |
| O1 | Observação | O retry de `install.astro`/`npm ci` é por falha tipada, sem backoff exponencial; GitHub 5xx na criação do PR retorna erro ao usuário em vez de retentar. | `@dev` — aceitável (usuário reexecuta; lease torna o retry seguro) |

## 10. Histórico

| Data | Status | Evento | Ref |
| :--- | :--- | :--- | :--- |
| 20/12/2026 | implementado | Retro-spec criada pelo `@arq` (Onda 2, lote 1) a partir do código em produção; `risco_efetivo: alto` (cross-repo + PII), ADRs 0014/0010 | `t_ed1af117` |
| 20/12/2026 | implementado | **D2 fechada (Emenda `adr-0014` §8):** P4 revista, D2 fechada e D5 aberta (histórico retroativo); STRIDE R/I atualizado, §7 (autoria do App) e §8 (3 critérios de aceite novos) | `t_2c87b011` |
| 20/12/2026 | implementado | **A1:** §3.2 separa o timeout de **Git** (`GIT_TIMEOUT_MS`, default 120 s — antes a linha descrevia um timeout que só existia no runner de `npm`/`astro`) do timeout do toolchain; invariante R17, borda B19, STRIDE D, §7 (subcódigo `TIMEOUT`) e §8 (critério do 502 + fila liberada). R15 ganha `draft.publish_push_timeout` e R16 é corrigida para a atribuição sem PII do §8/D2 | `t_bcef80fc` |
