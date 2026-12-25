# Plano de Arquitetura e Roadmap — `estudemarxismo/cms`

> **Visão:** Painel editorial e administrativo sob medida para o **Estude Marxismo — Atlas Dialético**, mantendo o site público (`estudemarxismo/site`) 100% estático na Cloudflare e o **GitHub como fonte da verdade** do conteúdo publicado.

---

## 1. Decisões Definidas

| Eixo | Decisão |
| :--- | :--- |
| **Repositório** | `estudemarxismo/cms` (**privado** na organização `estudemarxismo`) |
| **Hospedagem do CMS** | **VPS Oracle** (Docker Compose) exposta via **Cloudflare Tunnel (`cloudflared`)** em `https://admin.estudemarxismo.com.br` — sem abrir portas públicas no firewall |
| **Autenticação & RBAC** | **Cloudflare Access (Zero Trust)** com login por e-mail/OTP (gratuito até 50 usuários) + validação do JWT `Cf-Access-Jwt-Assertion` no backend + papéis (`escritor`, `revisor`, `webmaster`) no **SQLite** |
| **Escopo do MVP** | **Fluxo Editorial Completo** (`textos`, `analises`, `glossario`, `trilhas`, `timeline`) **+** **Painel do Webmaster** (cabeçalho, rodapé, menus, categorias/seções, FAQ) |

---

## 2. Arquitetura do Sistema

```mermaid
flowchart LR
    U["Escritor / Revisor / Webmaster"] -->|HTTPS| CF["Cloudflare Access (OTP / Zero Trust)"]
    CF -->|Cloudflare Tunnel + JWT| API["VPS Oracle: Backend Hono + React 19"]
    API -->|Rascunhos, Usuários, Logs| DB[("SQLite (Drizzle ORM)")]
    API -->|Validação Zod + Preview MDX| CLONE["Clone Local: estudemarxismo/site"]
    API -->|Branch / Commit / PR via GitHub App| GH["GitHub: estudemarxismo/site"]
    GH -->|CI Verde -> Wrangler Deploy| PROD["Cloudflare Workers: estudemarxismo.com.br"]
```

### Stack Técnica

- **Frontend:** React 19 + Vite + Tailwind CSS v4 (design system **Atlas Dialético**).
- **Backend:** Node.js 24 LTS + **Hono** (ou Fastify) + **Zod** (reutilizando os contratos de `src/lib/content-schemas.ts` do `site`).
- **Banco local na VPS:** **SQLite** com **Drizzle ORM** (armazenando apenas rascunhos, fila de revisão, usuários/papéis, comentários de revisão e trilha de auditoria).
- **Motor Git & Preview:** clone local sincronizado de `estudemarxismo/site` na VPS para:
  - Validar frontmatter e integridade com `Zod` + `astro check` antes de abrir Pull Request;
  - Renderizar **Live Preview** de MDX (incluindo blocos customizados como `<TextoParalelo>`);
  - Otimizar imagens enviadas (`sharp` → `.webp`/`.avif`) antes do commit — **implementado** (issue #47 parte A; ver *Pipeline de mídia*, abaixo).

---

## 3. Papéis e Fluxo Editorial

| Papel | Permissões |
| :--- | :--- |
| **`escritor`** | Cria e edita rascunhos próprios no SQLite; envia conteúdo para revisão. |
| **`revisor`** | Revisa fila editorial, solicita ajustes com notas, aprova e publica (abre/faz merge do PR no GitHub). |
| **`webmaster`** | Tudo acima + edição da estrutura do site (cabeçalho, rodapé, menus, categorias, FAQ e páginas institucionais) + gestão de usuários/papéis + leitura da trilha de auditoria. |

A **trilha de auditoria** (`GET /api/audit-logs`) é **exclusiva do `webmaster`**: a resposta carrega
`actor_email_snapshot` e `metadata` de mutações administrativas (`user.created` inclusive), que são
PII de colegas e responsabilização administrativa — não insumo de revisão de texto. `revisor` e
`escritor` recebem `403 FORBIDDEN_ROLE`; para revisar, o `revisor` usa o rascunho, o diff e o
histórico do próprio rascunho. Nesse histórico (`/api/drafts/:id/history`, `/api/pages/:id/history`)
o `actorEmail` só é preenchido para o `webmaster` — os demais papéis recebem o campo vazio e a linha
do tempo intacta (`apps/api/src/auth/actor-visibility.ts`, `resolveHistoryActor`). Achado A3/L1 dos
reviews de auth e LGPD (card `t_d4e07626`).

### Ciclo de vida de um conteúdo

1. **Rascunho (`draft`)** — salvo apenas no SQLite da VPS (sem sujar o histórico do Git).
2. **Em revisão (`in_review`)** — revisor visualiza o *Live Preview* fiel e o diff contra `main`.
3. **Publicado via PR (`pr_open` → `published`)** — na tela (lista ou editor) o revisor/webmaster
   usa o botão **"Publicar via PR"** (`POST /api/drafts/:id/publish`): o backend cria a branch
   `editorial/<tipo>-<slug>`, gera os arquivos `.mdx`/`.json`, valida com Zod/`astro check` e abre o
   Pull Request em `estudemarxismo/site`. A UI passa a exibir o estado **`pr_open`** com o **link do
   PR** (e o botão vira "Atualizar PR" para republicar o mesmo branch). No merge do PR, o webhook
   (`POST /api/webhooks/github`) transita `pr_open → published` automaticamente — o conteúdo passa a
   ser somente leitura no CMS ("Publicado — crie nova revisão").
   Enquanto o status for `pr_open` ou `published`, a UI **bloqueia a edição** (o backend também
   recusa o `PATCH`) para não divergir do arquivo já enviado ao Git.

### Gate de integridade do Grafo de Conhecimento (Etapa 0.8 / issue #43)

Antes de criar branch/PR no `site`, o backend roda o validador referencial do grafo
(`apps/api/src/services/graph-integrity.ts`) sobre o catálogo do SQLite + a revisão em edição.
As mesmas 4 regras do build do site (`site/src/lib/content-graph.ts` → `assertValidKnowledgeGraph`)
são aplicadas no CMS: referência para slug inexistente, `conceitos_chave` que não aponta para
`glossario`, slug duplicado entre as 5 coleções e ciclo de pré-requisitos (DFS de 3 cores,
inclui auto-referência A→A). Falha → **HTTP 409 `GRAPH_INTEGRITY`** com a lista de problemas e
**nada é enviado ao Git**. O editor consulta o mesmo payload via `POST /api/drafts/:id/validate-graph`
(somente leitura). `content_items` sem nenhuma revisão (stubs criados ao referenciar um slug) ficam
fora do catálogo — é o que torna uma referência "quebrada" detectável.

### Motor de publicação endurecido (Etapa 0.10 / issue #45)

1. **`astro check` ligado por padrão.** Antes de abrir/atualizar o PR, o motor Git roda a
   verificação no worktree recém-populado (`apps/api/src/git/site-repo.ts`). Timeout
   configurável por `ASTRO_CHECK_TIMEOUT_MS` (default `120000` ms). Falha → **HTTP 422
   `ASTRO_CHECK_FAILED`** com `outputSummary` (**tail** da saída real do astro), sem abrir PR e
   sem alterar o status editorial (permanece `in_review`/`pr_open`) + registro
   `draft.astro_check_failed` no `audit_log`. Desligar apenas em ambientes sem a toolchain do
   site com `RUN_ASTRO_CHECK=false`.

   **Pré-requisitos da verificação (Fix P0 de 17/12; cache keyed pelo lock em 18/12).** O
   `git worktree add` não traz `node_modules` (é gitignored), então o check precisa das
   deps instaladas. O publish executa, sob o mesmo mutex do motor Git:

   1. **`npm ci` idempotente numa entrada de cache persistente FORA do clone**, keyed pelo
      **sha256 do `package-lock.json`** (`computeSiteDepsKey`, 16 hex). O diretório de
      cache é `SITE_DEPS_CACHE_DIR` (default: irmão do clone, `<dir do clone>/.site-deps-cache`;
      no container aponte para um volume, ex.: `/data/site-deps`). **Mesmo lock → cache hit**
      (skip do `npm ci`); **lock novo → chave nova → clean install** — nunca deps obsoletas
      de um `node_modules` antigo. O `npm ci` roda em `<cache>/<hash>` (com
      `package.json`/`package-lock.json`/`.npmrc` copiados para lá) e é pulado quando
      `node_modules/astro` **e** `node_modules/@astrojs/check` já existem na entrada. Flags
      `--no-audit --no-fund --ignore-scripts --include=dev --prefer-offline`; o
      `--include=dev` é **obrigatório** porque o container roda com `NODE_ENV=production` e o
      `@astrojs/check`/`typescript` são **devDependencies** do site. Timeout por
      `SITE_DEPS_INSTALL_TIMEOUT_MS` (default `600000` ms).
   2. **Link de `node_modules` para o worktree** (`symlink`/`junction`) — as deps do cache são
      reusadas, sem reinstalar a árvore a cada publish; o link é removido logo após o check
      (o cache nunca é afetado).
   3. **`npm run check`** (o script canônico `astro check`, **binário LOCAL** — nunca `npx`
      remoto) em ambiente **não-interativo**: `CI=1`, `ASTRO_TELEMETRY_DISABLED=1`, `NO_COLOR=1`
      e `npm_config_loglevel=silent`.
   4. **Credencial do registry privado (Fix P0b de 17/12 + follow-up de 17/12).** O `site`
      depende do pacote **privado** `@estudemarxismo/shared` (GitHub Packages), então o
      `npm ci` do clone **exige** `NODE_AUTH_TOKEN` (o `.npmrc` do site expande
      `${NODE_AUTH_TOKEN}`). **O único caminho aceito pelo npm é um Personal Access Token
      (classic) com escopo `read:packages` em `NODE_AUTH_TOKEN`** — o GitHub Packages npm
      **não** autentica *installation tokens* do GitHub App (`Packages: Read-only` no App
      **não** resolve: o mint devolve 201, mas o `npm ci` responde
      `403 ... Permission installation not allowed to Read organization package`). O token do
      App continua servindo à **API do GitHub** (clone/PR), nunca ao registry npm.
      **Classificação da falha:** ausência de credencial (`RegistryAuthError` direto) **ou**
      recusa do registry no `npm ci` (`E401`/`E403`/`401 Unauthorized`/`403 Forbidden`/
      `Permission installation not allowed`/`unauthenticated` em `npm.pkg.github.com`) →
      **HTTP 503 `PUBLISH_REGISTRY_AUTH_MISSING`** com mensagem **acionável** (aponta o PAT);
      erro de conteúdo/projeto do install (`E404` pacote inexistente, `ETARGET`, etc.)
      permanece **422 `ASTRO_CHECK_FAILED`** com `stage: 'install'`. O log separa os casos:
      `site.deps.install_auth_failed` (credencial) vs `site.deps.install_failed` (resto) vs
      `site.deps.check_failed`. **O `npm ci` roda com `npm_config_loglevel=error`** (o check
      segue em `silent`): com `silent` o npm não escreve **nada** no stderr — sem o
      `npm error code E401/E403` não há o que classificar, e era exatamente aí que o 403
      escapava como 422 de conteúdo. **Pré-requisito:** definir `NODE_AUTH_TOKEN` (PAT classic,
      `read:packages`) no ambiente da aplicação; sem ele, a (re)instalação do publish falha
      com 503 acionável.
   5. **Aquecimento no boot é honesto (Fix P0b-follow).** `warmSiteDeps` pré-instala as deps
      em background; quando a entrada de cache do lock já existe o `npm ci` é **pulado** e a
      credencial **não** é exercida — nesse caso o log emite
      `site.deps.warm_skipped { installed: true, credentialExercised: false }` (e **não** um
      `warm_ok` que sugeria sucesso do caminho de credencial). `site.deps.warm_ok` fica
      reservado a quando o `npm ci` de fato rodou.
   6. **Instrumentação por estágio (Opção A, 18/12).** Cada estágio do publish emite uma
      linha estruturada `publish.stage { stage, ms }` (`apps/api/src/observability/timing.ts`):
      `worktree_add`, `deps_install` (com `{ installed, cached }`), `astro_check`,
      `git_commit`, `git_push`, `repo_total` (preparo do commit), `pr_create`, `bookkeeping`
      e `publish_total`. É o que prova onde o tempo é gasto e o ganho do cache — sem
      instrumentação, "provavelmente minutos" não é evidência. O `ms` é inteiro; nada de
      payload editorial/PII no log.
   7. **Timeout e teto de saída em *todo* comando Git (achado A1, 20/12).** Cada invocação
      de `git` do motor (`clone`, `fetch`, `ls-remote`, `push`, `push --delete`, `worktree
      add`, `add`, `commit`, `rev-parse`) roda com `timeout` por comando — `GIT_TIMEOUT_MS`,
      default `120000` ms — e `maxBuffer` de **10 MB** (`execFile` sem shell). Sem isso, um
      `git fetch`/`push` pendurado (rede, DNS, GitHub lento, proxy) ficava em voo para
      sempre: `withRepoLock` serializa **todas** as operações do clone e o `publish-lock`
      não expira, então a fila congelava e o publish só voltava após restart do container.
      Estouro de tempo → `GitPushError('TIMEOUT')`, log `site.git.timeout`, **HTTP 502
      `PUBLISH_GIT_PUSH_FAILED`** com `subcode: 'TIMEOUT'` (nunca 500 genérico) e auditoria
      `draft.publish_push_timeout`; o processo é encerrado, a fila do clone **volta a
      andar** e a próxima operação do mesmo clone roda. O `detail` auditado é **redigido**
      (nenhum `-c <valor>`; desde o A2 a credencial vai pelo env, então o token não entra em
      `audit_logs`/alerta).
   8. **O que o publish valida vs. o que o PR valida.** O publish **não** roda o build
      completo do site: valida o que **muda** com `astro check` (schema/tipos do conteúdo) e
      abre o PR. O **build PURO do site inteiro + o deploy** são responsabilidade do **CI do
      PR** (decisão "Opção A"): rodar o build completo antes do push seria trabalho
      redundante que o CI refaz — o publish otimiza o *preparo do commit*, não substitui a
      validação final.

   O boot **aquece** as deps em background (`warmSiteDeps` após o `runBootSync`) para que o
   primeiro publish não pague o `npm ci` inteiro dentro da requisição HTTP (evita timeout de
   proxy). No **site repo**, `@astrojs/check` e `typescript` permanecem pinados em
   `devDependencies` e existe o script `check` ("astro check") — o gate é decisão de produto do
   #42; o bug era a **execução**, não a verificação.
2. **Webhook GitHub → CMS** (`POST /api/webhooks/github`, rota **pública na aplicação** —
   autenticada por assinatura; **precisa de política de *Bypass* no Cloudflare Access**, como
   `/api/health`, senão o Access responde `302` e o handler nunca roda). Valida
   `X-Hub-Signature-256` (HMAC-SHA256 do corpo cru com `GITHUB_WEBHOOK_SECRET`; secret ausente
   → **503** e rota inativa). Localiza o `publish_requests` por **`pr_number`** (fallback:
   `branch_name`) — **não** depende da branch remota (que é **deletada** no merge). Transita
   pela máquina de estados (`editorial-workflow`) e grava `revision_events` + `audit_log`.
   Idempotente: reenvio do GitHub é no-op (não duplica eventos).

   **Tabela evento → transição** (evento `pull_request`):

   | `action` | `merged` | Transição | Efeito |
   | :--- | :--- | :--- | :--- |
   | `closed` | `true` | `pr_open → published` | `content_revisions.workflow_status='published'`, `content_items.lifecycle_status='publicado'` + `published_revision_id`, `publish_requests.pr_status='merged'`/`ci_status='success'`/`merged_at`, evento `published`, auditoria `draft.pr_merged` (com `merge_commit_sha`), **poda** da branch `editorial/*`. |
   | `closed` | `false` | `pr_open → changes_requested` | `workflow_status='changes_requested'`, `publish_requests.pr_status='closed'`, evento `changes_requested`, auditoria `draft.pr_closed`. O rascunho **não** fica preso em `pr_open`. |
   | `opened` / `reopened` / `synchronize` / … | — | *(nenhuma)* | `202 ignored_action` (o PR aberto é tratado pelo `POST /api/drafts/:id/publish`). |
   | evento ≠ `pull_request` | — | *(nenhuma)* | `202 ignored_event`. |

   > **Armadilha (P0, 17/12):** com o host atrás do **Cloudflare Access** e **sem** o *Bypass*
   > da rota, o GitHub recebe `302` → segue para a tela de login → a entrega aparece como
   > **`200`** (verde), mas o CMS **não processa nada** e o rascunho fica "Em PR — aguardando
   > merge". Diagnóstico e correção em [`runbooks/github-app.md`](./runbooks/github-app.md) §1.2
   > e [`runbooks/incidentes.md`](./runbooks/incidentes.md).
3. **Mutex por `repoPath`** (`withRepoLock` em `site-repo.ts`): operações Git no mesmo clone
   (`sync`, `commitAndPushBranch`, `deleteRemoteBranch`) são serializadas por caminho, evitando
   corrida de `git worktree`/índice entre publishes concorrentes. Caminhos distintos seguem
   concorrentes.
4. **Prune de `editorial/*`**: após merge confirmado (webhook ou `POST /api/drafts/:id/sync-pr`),
   a branch remota `editorial/<slug>` é removida com `git push <remote> --delete`. Guarda de
   prefixo em `deleteRemoteBranch`; falha na limpeza é logada e não invalida o `published`.
5. **Token do GitHub fora da URL e fora do argv**: a autenticação Git vai por
   `GIT_CONFIG_COUNT`/`GIT_CONFIG_KEY_0`/`GIT_CONFIG_VALUE_0` no **env** do processo
   (`buildGitAuthEnv`), em vez de `-c http.extraHeader="AUTHORIZATION: basic <base64>"` no argv
   ou `https://x-access-token:…` na URL. O argv de um processo é legível por qualquer usuário
   do host (`/proc/<pid>/cmdline`, 0444) e base64 decodifica de volta na credencial; o env é
   0400 — só o dono lê (achado A2). O token nunca é persistido em `.git/config`, não aparece em
   logs de erro do git e a URL do remoto permanece limpa. Do lado do *mint* (achado A3): o
   publicador pede **permissões mínimas** (`permissions: { contents: write, pull_requests: write }`)
   e não herda o resto do App; `expires_at` num formato inesperado cai em TTL de reserva de
   50 min em vez de desligar o cache (A9); e o fallback de 422 do `createPullRequest` só reusa
   um PR cujo `head.ref`/`base.ref` confere com o pedido (A8). Testes:
   `apps/api/tests/git-auth-env.test.ts` (fronteira do `execFile`: argv sem credencial),
   `publish-hardening.test.ts` (bloco `#45 / A2`) e `github-app.test.ts` (A3/A8/A9).
6. **Push da `editorial/<slug>` com lease explícito (P0, 17/12).** A branch é **recriada a cada
   publish** (o worktree parte de `main`), então o commit novo **não** é descendente do que já
   está no remoto e o push exige `--force-with-lease`. O lease é **explícito**:
   `buildPushArgs` monta `--force-with-lease=refs/heads/<branch>:<sha>`, com o `<sha>` lido por
   `git ls-remote --heads <remote> <branch>` imediatamente antes (`readRemoteBranchSha`). Branch
   **ausente** → push simples (criação; um push comum já recusa `non-fast-forward` se ela
   aparecer na corrida). **Por que explícito:** `--force-with-lease` **sem** expectativa usa a ref
   de rastreio do remoto, e o push usa uma **URL** (não um remote nomeado) — o git não resolve a
   expectativa e rejeita o retry com `! [rejected] … (stale info)`, o que obrigava a limpeza manual
   da branch órfã. Com o lease explícito o retry funciona **sem** limpeza manual e continua sem
   sobrescrever trabalho alheio (se a branch mudar entre o `ls-remote` e o push, o git rejeita).
   **Falha do `ls-remote` aborta** (`LEASE_UNAVAILABLE`) em vez de degradar para lease implícito.
   **Contrato de erro do push** (nunca mais 500 genérico): `GitPushError` com subcódigo →
   `BRANCH_CONFLICT` = **409 `PUBLISH_BRANCH_CONFLICT`** (`stale info`/`rejected`/`fetch first`/
   `non-fast-forward`; nível `warn`, acionável por retry/limpeza); `PERMISSION_DENIED` = **502
   `PUBLISH_GIT_PUSH_DENIED`** (`Write access to repository not granted`/403 — App sem *Contents:
   Read and write*); `LEASE_UNAVAILABLE` = **502 `PUBLISH_GIT_PUSH_FAILED`**;
   `SECRET_SCANNING_BLOCKED` = **422 `PUBLISH_SECRET_SCANNING_BLOCKED`** — o **push protection**
   do GitHub (GH013, `GITHUB PUSH PROTECTION`/`Push cannot contain secrets`) bloqueia o push de
   conteúdo com cara de segredo e devolve a URL `…/security/secret-scanning/unblock-secret/<token>`,
   extraída para o campo `bypassUrl` da resposta (`null` quando ausente) com o `hint` acionável. A
   classificação (`isPushProtectionOutput`/`extractPushProtectionBypassUrl`/
   `extractPushProtectionLocations`, `apps/api/src/git/push-protection.ts`) roda **antes** de
   `rejected`/`BRANCH_CONFLICT` (a rejeição do GH013 termina com `[remote rejected] …`). O `hint`
   descreve o caminho real: o push do publish é feito pelo GitHub App (installation token, sem
   identidade de usuário) e a URL `unblock-secret` só abre para quem fez o push — em falso
   positivo, quem tem privilégio de bypass refaz o push com a própria identidade e abre a URL
   gerada para o push dele (review do PR #180, P1). A variante de **API**
   (`createGitHubAppClient.createPullRequest` com 409/422 e `secret_scanning` no corpo →
   `SecretScanningBlockedError`) cai no MESMO contrato com `stage: 'pr'`: a mensagem é própria do
   stage (a branch já foi empurrada — a mensagem não diz "nada foi enviado") e o publish compensa
   a branch (`deleteRemoteBranch`, best-effort; falha vira o alerta
   `publish.secret_scanning_compensation_failed`), com o `body.message` do 422 dizendo se ela foi
   removida. O log `site.publish.push_failed` e a auditoria `draft.publish_secret_scanning_blocked`
   ganharam `locations` (`arquivo:linha`, sem o token da URL — o `reason`/`detail` cortam em 500
   chars, antes da localização no GH013; review P2). `classifyGitPushFailure`
   em `apps/api/src/git/site-repo.ts`; contrato HTTP em
   `describeGitPushError`/`describeSecretScanningBlockedApiError`
   (`apps/api/src/observability/errors.ts`); na UI, `describePublishError` repassa a `message`
   do servidor no `PUBLISH_SECRET_SCANNING_BLOCKED` (o texto varia por `stage` — `push`, `pr`
   compensado e `pr` sem compensação — lida do corpo cru (`details.message`), porque o
   `requestJson` troca corpo sem `message` pelo placeholder `Erro HTTP <status>` — e a
   microcopy fixa da UI fica só como fallback quando o 422 não traz `message`) e a URL de
   bypass vai rotulada como só-válida-para-quem-empurrou; o
   rodapé do `PublishErrorBanner` é condicional ("Se o Pull Request já tiver sido aberto,
   confira-o no GitHub antes de tentar de novo") — não afirma que nenhum PR foi aberto, porque
   um 500 depois de `createPullRequest` deixa o PR aberto (follow-ups do review do PR #186:
   S1, issue #189, e S2, issue #191). Os painéis estruturais (navegação/rodapé/FAQ/categorias) usam
   `describePublishError` e renderizam os `details` (ex.: `bypassUrl`) no banner de outcome
   (review S2). Cobertura em `apps/api/tests/publish-branch-lease.test.ts` (retry contra remoto
   *bare* real + lease no argv + classificação do stderr do incidente),
   `publish-secret-scanning-blocked.test.ts` (GH013 real via hook `pre-receive`, corpo da API, rota
   422, não-regressão do 422 genérico) e `publish-hardening.test.ts` (409/502/500).
7. **Concorrência otimista por revisão no publish (ADR-0010a, 17/12).** O
   `POST /api/drafts/:id/publish` passou a **exigir corpo** com `{ "expectedVersion": <n> }` —
   a versão da revisão que a aba carregou (`Draft.version`), o **mesmo primitivo** do CAS do
   save (`PATCH /api/drafts/:id`, 409 `VERSION_CONFLICT`). A checagem roda **antes** de
   qualquer trabalho de domínio (status/grafo/serialização/Git) e é o único guard que detecta
   **staleness de negócio**: o lease explícito do item 6 compara **refs Git**, então uma aba
   com revisão obsoleta ainda conseguia publicar o **corpo velho** e sobrescrever a branch
   editorial (o incidente `stale info` de 17/12). Contrato de erro (nada é escrito no
   repositório/GitHub nem no banco em nenhum dos dois): corpo ausente/`expectedVersion`
   inválido → **400 `VALIDATION_ERROR`**; divergente de `content_revisions.version` →
   **409 `STALE_DRAFT`** com `{ currentVersion, lastEditedBy, lastEditedAt }` (quem/quando da
   edição concorrente, dados já no modelo) → a UI pede "recarregue a versão e publique
   novamente". O corpo é validado pelo **schema canônico do pacote compartilhado** —
   `PublishDraftInputSchema` (`@estudemarxismo/shared`, desde a `1.1.0`) via `safeParse` →
   **400 `VALIDATION_ERROR`** com `issues`/`fieldErrors` no padrão das demais rotas; a
   divergência de versão (o 409) é resolvida em `resolvePublishVersionGuard`
   (`apps/api/src/routes/publish.ts`). Cobertura em
   `apps/api/tests/publish-stale-draft.test.ts`
   (unit da rota + integração **save-durante-publish → 409**) e no contrato do pacote
   compartilhado (`PublishDraftInputSchema`, `tests/contracts.test.ts` do
   `estudemarxismo-schemas`). A UI envia o campo nas duas entradas do fluxo (`App.tsx`, lista
   editorial; `TextAnalysisEditor.tsx`, editor) via `resolvePublishExpectedVersion`
   (`apps/web/src/lib/api.ts`), que usa a versão já carregada e só lê no fetch quando ela não
   veio no payload.
   **Errata 2 (17/12) — revalidação DENTRO da transação.** O CAS acima é avaliado no
   **carregamento** do handler; sozinho, **não** cobre a edição que comita **durante** o
   publish (janela do `commitAndPushBranch`, segundos) — o publish publicaria o **corpo
   velho**. Fechado dos **dois** lados: **(i)** o publish reavalia a versão (SELECT fresco)
   como **1ª instrução** da sua `withTransaction` final; `BEGIN IMMEDIATE` serializa com o
   save → versão divergente = **409 `STALE_DRAFT`** (com `{ currentVersion, lastEditedBy,
   lastEditedAt }` frescos) **+ compensação** do push/PR já ocorridos (fecha o PR via
   `closePullRequest` e apaga a branch via `deleteRemoteBranch`, best-effort, **nunca**
   gravando `pr_open` com corpo velho; se o PR **já foi mesclado**, a compensação **não**
   fecha nem apaga — a branch fica como evidência — e emite o alerta
   `publish.stale_after_merge`); **(ii)** simetria no `PATCH /api/drafts/:id`, que
   passa a revalidar **versão** e **status** **dentro** da sua transação → **409
   `VERSION_CONFLICT`** / **409 `REVISION_LOCKED`** (fecha a ordem P→S, em que o publish
   comita `pr_open` antes do save). Com (i)+(ii) a garantia "save-durante-publish → 409"
   vale nas **duas** ordens de serialização. Cobertura em
   `apps/api/tests/publish-race-integration.test.ts` (casos S→P, P→S e S→P com merge vencido).

8. **Single-flight lock por rascunho no publish (ADR-0010b, 17/12).** O CAS do item 7
   detecta a aba **obsoleta** (conteúdo mais velho), mas **não** o double-click nem duas
   abas publicando a **mesma** versão: ambas passam o guard e disputam o mesmo trecho
   crítico (status → push → PR → transação) — a primeira só grava `pr_open` no fim, então a
   segunda ainda lê `in_review` e prossegue. Um **mutex in-process por `revisionId`**
   (`acquirePublishLock`, `apps/api/src/services/publish-lock.ts`) envolve o trecho crítico
   do `POST /api/drafts/:id/publish`: a segunda requisição concorrente para a **mesma**
   revisão recebe **409 `PUBLISH_IN_PROGRESS`** com `{ startedAt }` **na hora** (não entra
   em fila) e **nada** é escrito no repositório/GitHub nem no banco — é conflito acionável
   do cliente (double-click/multi-aba), sem auditoria nem alerta. O lock é liberado sempre
   no `finally` (sucesso/erro/timeout) e rascunhos diferentes têm chaves diferentes (não se
   bloqueiam). Cobertura em `apps/api/tests/publish-single-flight.test.ts` (2 publishers
   concorrentes → 1× 200 + 1× 409; falha no meio libera o lock e o retry funciona;
   rascunhos distintos concorrem). **Dívida rastreada (ADR-0010):** o lock é **in-process** —
   em deploy multi-réplica duas instâncias não se enxergam; a evolução é trocar o mapa por
   um **lock durável** (tabela `publish_locks` com TTL/heartbeat ou advisory lock do banco).
   Aceitável no deploy atual (single-instance).

   **UX dos conflitos (ADR-0010d, 17/12).** Os `409` de concorrência deixaram de cair no
   banner genérico de erro: o editor (`TextAnalysisEditor`) troca-os por um
   **`PublishConflictBanner`** acionável (`role="alert"`, tom âmbar — nada foi publicado),
   com o texto derivado de `describePublishConflict` (`apps/web/src/lib/api.ts`) +
   `describePublishConflictContent` (`apps/web/src/components/SiteCatalogFeedback.tsx`):
   `STALE_DRAFT` → "Recarregar rascunho" (refaz `GET /api/drafts/:id` e **re-monta** o editor
   via nova `key` em `App.tsx`, reidratando a versão atual — nunca publica corpo velho);
   `PUBLISH_IN_PROGRESS` → "Atualizar status" (mesmo refetch); `PUBLISH_BRANCH_CONFLICT` →
   "Republicar do zero" (CTA **desabilitado** com tooltip "em breve" enquanto o item 6/(c) não
   expuser o parâmetro de reset no contrato). Cobertura: `apps/web/tests/publish-conflict-banner.test.tsx`.

9. **Status de ciclo de vida no frontmatter = `publicado` no publish (P0, 17/12).** O
   `status` do **site** ≠ o `status` **editorial** do CMS. `content_revisions.workflow_status`
   (`draft`/`in_review`/`pr_open`/`published`) descreve a etapa do fluxo editorial interno; o
   `status` do frontmatter diz ao build do Astro se a página **gera rota** — o
   `content-store.ts` do site filtra `entry.data.status === 'publicado'` e ignora o resto
   (`rascunho`/`arquivado`/`excluido`). O publish **força** `status: 'publicado'` no payload
   **antes** de `serializeContentEntry` (`applySiteLifecycleStatus`,
   `apps/api/src/git/serializer.ts`), no **ponto único** do fluxo de PR
   (`preparePublishContent`). Sem isso o payload do rascunho — que carrega o `status` cru do
   editor (tipicamente `rascunho`) — era serializado verbatim e a página **sumia do portal**
   (404 após o merge do PR). A regra **só** adiciona o campo a tipos de coleção cujo schema do
   site **declara** `status` (conjunto derivado de `SITE_CONTENT_SCHEMAS`, não de lista à mão;
   tipos sem o campo — ex.: coleções só-dados futuras — passam intactos) e **não muta** o
   payload do rascunho (cópia rasa). Cobertura em `apps/api/tests/publish-site-status.test.ts`
   (golden do frontmatter com `status: publicado`; tipos sem `status` não ganham o campo;
   arquivo gerado passa em `validateSiteContentPayload` + rota real contra repo *bare*).

**Configuração no GitHub App (ação do dono):** em *Settings → Developer settings → GitHub Apps →
Webhook*, definir a **Webhook URL** `https://central.estudemarxismo.com.br/api/webhooks/github` e
um **Webhook secret** (o mesmo valor de `GITHUB_WEBHOOK_SECRET` no `.env` do CMS); habilitar os
eventos **Pull requests**. Enquanto o secret não existir, a rota responde 503 (com log claro) e o
`sync-pr` manual segue funcionando.

### Formato de objeto do repo `site` — commit SHA de 40 **ou** 64 (P0, 17/12)

O repositório `estudemarxismo/site` está em **formato de objeto `sha256`**
(`git rev-parse --show-object-format` = `sha256`), então o SHA de commit tem **64**
caracteres. O `CHECK` original de `publish_requests.commit_sha`
(`length(commit_sha) = 40`) rejeitava esse valor e o `INSERT` do *bookkeeping* do
publish falhava com `CHECK constraint failed` → **HTTP 500** (o push e a abertura
do PR funcionavam; só o registro morria). A **migração `0009`** faz o *rebuild* da
tabela (o SQLite não altera um `CHECK` existente), passando a aceitar
`length(commit_sha) IN (40, 64)` — 40 para repos `sha1`, 64 para `sha256`. Nenhuma
outra restrição mudou. Cobertura em
`apps/api/tests/publish-requests-commit-sha.test.ts` (rebuild com dado preservado,
rejeição de 41/63/39, idempotência e base nova) e o caso de integração do publish
com SHA de 64 em `apps/api/tests/publish-hardening.test.ts`.

### E2E do fluxo editorial e publicador mockado (Issue #53)

O fluxo `login → criar → editar → enviar para revisão → aprovar → publicar` é coberto por
Playwright em `e2e/` (`npm run test:e2e`), com asserções por role/label (nada de
`waitForTimeout`) e um smoke de acessibilidade com `@axe-core/playwright`.

**Como o publish é isolado do GitHub (sem tocá-lo):**

1. **GitHub App = stub** (`apps/api/src/git/e2e-mock-github.ts`). No boot, a variável
   `E2E_MOCK_GITHUB=1` troca o cliente real por um stub que devolve token fixo e números de PR
   sintéticos a partir de `9000` (URL `https://github.com/estudemarxismo/site/pull/...`). O
   `enforceProductionBoot` **recusa** essa variável com `NODE_ENV=production`, então o stub nunca é
   alcançável em produção.
2. **Git = real, mas local.** `SITE_REPO_PATH`/`SITE_REPO_REMOTE` apontam para um repositório
   *bare* descartável criado por `e2e/global-setup.ts`. O motor Git de verdade
   (`SiteRepoService`) cria worktree, commit e push de `editorial/<slug>` — exercitando o código
   de produção — sem rede e sem `github.com`.
3. **Merge do PR = webhook assinado.** O teste assina o payload `pull_request.closed/merged` com
   `GITHUB_WEBHOOK_SECRET` sintético e chama `POST /api/webhooks/github`, exercitando a transição
   `pr_open → published` e o prune da branch `editorial/*` (também contra o remoto local).
4. **Banco e mídia descartáveis** (`DATABASE_PATH`, `MEDIA_STORAGE_DIR` em `e2e/.artifacts/`) e
   `RUN_ASTRO_CHECK=false` (sem toolchain do Astro no ambiente de teste).
5. **Dados 100% sintéticos** (`e2e/paths.ts`): colaboradores fictícios `@estudemarxismo.test`.
   Nenhum dado pessoal real entra no ambiente de teste (regra LGPD do projeto).

**Publicação via PR pela UI (Etapa 0.7 / issue #42):** o passo (f) é disparado pelo
botão **"Publicar via PR"** da Fila de Revisão (mesmo caminho de produção; a lista e o
editor chamam `POST /api/drafts/:id/publish`). A UI exibe o link do PR no banner de
sucesso e o estado `pr_open`; o teste confirma o contrato via `GET /api/drafts/:id` e
segue para o webhook de merge. (Antes desta issue a Fila oferecia apenas "Aprovar", que
transitava direto para `published` sem abrir PR — o conteúdo não chegava ao site.)

### CI no padrão do repositório `site` (Issue #53)

`.github/workflows/ci.yml` passou a espelhar o `site`: `concurrency: ci-${{ github.ref }}` com
`cancel-in-progress`, actions **pinadas por SHA** (checkout `3d3c42e…`/v7.0.1, setup-node
`8fccf15…`/v7.2.0, upload-artifact `ea165f8…`/v4.6.2), step `npm audit --audit-level=high` e um job
`e2e` (`needs: quality`) com Chromium + `npm run test:e2e`. O guard de pin do `@estudemarxismo/shared`
e o `permissions.packages: read`/`NODE_AUTH_TOKEN` foram preservados.

### Pipeline de mídia no publish (Etapa 0.9 / issue #44)

Decisão do dono (Pedro, 16/12/2026 — ver `docs/adr/adr-0005-hospedagem-de-midia.md`): os assets
referenciados por uma revisão são **commitados no repositório do site**; R2/CDN fica como evolução
futura documentada.

1. **Resolução e validação antes do Git.** `resolveRevisionMediaForPublish`
   (`apps/api/src/services/media-publish.ts`) lê `revision_media` da revisão e valida, **antes de tocar o
   repositório**: (a) o arquivo existe no armazenamento do CMS (`existsSync(storage_key)`); (b)
   imagens/GIFs têm `widthPx`/`heightPx`. Falha → **HTTP 400 `MEDIA_VALIDATION_ERROR`** com `fieldErrors`,
   sem abrir PR.
2. **Cópia endereçada por conteúdo.** O asset é copiado para o worktree em
   **`public/media/<sha256-12-hex>.<ext>`** (a Astro serve `public/` na raiz). Dois uploads idênticos
   (mesmo `sha256`) → **mesmo arquivo**, copiado uma única vez (**dedupe idempotente**). O commit leva o
   arquivo de conteúdo e os assets juntos (`commitAndPushBranch({ assets })` em
   `apps/api/src/git/site-repo.ts`).
3. **URL pública resolvida.** No publish grava-se `media_assets.public_url = /media/<sha256-12>.<ext>` e
   `storage_provider = 'git_public'` (na transação `withTransaction`), e a rota expõe `publicUrl` na
   listagem de `/api/media`. Auditado como `media.published`.
4. **Reescrita das referências.** As referências internas `/api/media/files/<filename>` (frontmatter +
   corpo MDX) são reescritas para `/media/<sha256-12>.<ext>` antes do commit — o site é estático e não
   expõe a rota autenticada da API; sem a reescrita, o arquivo copiado ficaria órfão.
5. **Upload.** `POST /api/media` aceita `widthPx`/`heightPx` opcionais (validados quando informados); o
   **publish** é o gate autoritativo que os exige para imagens/GIFs.

**Otimização de imagens (`sharp` → `.webp`/`.avif`) — IMPLEMENTADA na issue #47 (parte A):** cada imagem
(JPEG/PNG) publicada gera **duas variantes ao lado do original** — `public/media/<sha256-12>.avif` e
`.webp` — num staging temporário copiado ao worktree no mesmo commit
(`generateImageVariants` em `apps/api/src/services/media-publish.ts`, chamado por `routes/publish.ts`).
O original **segue publicado** como fallback do `<picture>` do site (avif → webp → original). Qualidade
`avif` 60 / `webp` 80, teto de **1600px** de largura **sem upscale** (`withoutEnlargement`), apenas
`jpg/jpeg/png` (GIF fica de fora) e **não-fatal**: falha do encoder ou `sharp` indisponível vira `warn`
(`media.variant_skipped` / `media.variant_failed` / `media.sharp_unavailable`) e o publish segue com o
original. Dimensões/bytes das variantes são logados (`media.variants_generated`), auditados
(`media.published.variants`) e devolvidos na resposta do publish. Decisão em
`docs/adr/adr-0008-variantes-de-imagem-sharp.md`. Detalhes do ADR-0005 §6 permanecem como alternativa
avaliada (transformação no edge/build do site).

### Observabilidade, health profundo e auditoria imutável (Fase 4.6 / issue #56)

**1. Log estruturado em JSON** (`apps/api/src/observability/logger.ts`). Cada evento é
uma linha JSON (`{ts, level, msg, …}`); `debug`/`info` vão para `stdout` e
`warn`/`error` para `stderr` (12-factor, amigável a `docker logs` e a agregadores).
Nível por `LOG_LEVEL` (default `info`) — valor inválido cai no default em vez de
derrubar o boot. **Sem PII (inegociável):** nunca entra corpo de request/resposta nem
payload editorial, o `path` logado é sempre o *pathname* (query string fica fora,
porque filtros como `?email=` carregariam PII) e e-mail só aparece mascarado
(`maskEmail`: `pedro@dominio` → `p***@dominio`), apenas no handler de erro.

**2. `X-Request-Id`** (`observability/request-id.ts` + `observability/middleware.ts`).
O id entrante é aceito só se casar `[A-Za-z0-9][A-Za-z0-9._:-]{7,127}` — a validação
evita *log injection* (`\n` forjando linhas) e header smuggling; caso contrário a API
gera um **UUID v7**. O id volta no header da resposta e aparece em toda linha de log
do request, que segue o contrato
`{ts, level, reqId, method, path, status, durationMs, userId?, error?}`.
Classificação: 5xx → `error`, 4xx → `warn`, resto → `info`, e `GET /api/health` 2xx →
`debug` (o probe do compose roda a cada 30s: mantê-lo em `debug` tira ~2,9k linhas/dia
do stream default). Os assets estáticos servidos pelo mesmo container também geram uma
linha `info` por arquivo; onde esse ruído incomodar, `LOG_LEVEL=warn` em produção
mantém apenas 4xx/5xx (erros) e o health degradado.

**3. Error boundary central** (`observability/errors.ts`). Sem `app.onError`, o handler
default do Hono devolvia `500 Internal Server Error` em texto puro: nenhum `code` para o
cliente e **nenhum registro** — era o achado da auditoria (uma exceção fora de `try`,
como `ContentValidationError` na serialização do publish, sumia sem log e sem
`audit_log`). Agora toda exceção que chega ao boundary:

- emite linha JSON com o `reqId` (e a stack, em qualquer ambiente);
- é mapeada para o status correto **com `code`**: `ContentValidationError` → 400
  `CONTENT_VALIDATION_ERROR` (+ `fieldErrors`), `MediaPublishError` → 400
  `MEDIA_VALIDATION_ERROR` (+ `fieldErrors`), `AstroCheckError` → 422
  `ASTRO_CHECK_FAILED` (+ `outputSummary`);
- é gravada em `audit_logs` como **`system.unhandled_error`** (com o ator da sessão, ou
  `system` se a request era anônima). A gravação é *best-effort*: se o banco estiver
  indisponível — a causa mais provável de um 5xx — o log ainda sai e o cliente recebe
  JSON;
- responde 5xx **sem stack em produção** (a stack continua no log); fora de produção
  inclui `detail`/`stack` para depuração. `HTTPException` preserva a resposta nativa do
  Hono (404/405), sem mudar contratos já cobertos.

**4. `/api/health` profundo** (`apps/api/src/health.ts`). Devolve
`{status, service, version, timestamp, checks: {db, wal, migrations, repo}}` e responde
**503** quando um check crítico falha — o que marca o container como `unhealthy` e
impede o `cloudflared` de subir (`docker-compose.yml` #46 usa
`depends_on: cms: condition: service_healthy`). Um health raso que sempre dizia `ok`
deixaria o túnel subir com o SQLite inacessível.

| Check | Verificação | Peso |
| :--- | :--- | :--- |
| `db` | `SELECT 1` na conexão SQLite | **crítico** |
| `wal` | `PRAGMA journal_mode` = `wal` (`:memory:` é isento) | **crítico** |
| `migrations` | última versão aplicada + lista de pendentes | **crítico** |
| `repo` | clone local de `estudemarxismo/site` existe | informativo |

`repo` é **informativo** de propósito: o clone é criado sob demanda no primeiro
`sync`/publish, então exigi-lo no boot deixaria o container "doente" para sempre num
deploy limpo (impasse com o `depends_on`). O payload do health raso anterior
(`status`/`service`/`version`/`timestamp`) foi preservado, então o app web e o
`ApiHealthSchema` do `@estudemarxismo/shared` seguem válidos. O check `repo` expõe só
**estado** (`configured`/`cloneExists`), nunca o caminho do clone: a rota é pública e o
caminho absoluto é layout interno do container (achado A5 do review de autenticação/RBAC,
`t_6f88eba1`). Efeito observável na UI:
com a API degradada (503) o indicador do painel passa a "offline" — comportamento
desejado, já que o CMS está de fato indisponível.

**5. `/api/version`** (`apps/api/src/version.ts`, issue #64). Rota **pública na
aplicação** (sem auth própria, registrada ao lado de `/api/health`) que responde
*qual commit está no ar*: `{version, commit, builtAt, env}`. `version` vem de `APP_VERSION`
(fallback: `version` do `package.json`); `commit`/`builtAt` são injetados no **build
Docker** via `APP_COMMIT_SHA`/`APP_BUILT_AT` (`Dockerfile` `ARG`/`ENV` +
`docker-compose.yml` `build.args`) e viram **`null`** quando ausentes — **nunca
inventados**. O SHA é sanitizado (hex de 7–40 → 7 primeiros, senão `null`) e `env`
reflete `NODE_ENV` sanitizado (`production`/`development`). `Cache-Control: public,
max-age=60` evita polling. O painel (`AppVersionFooter`) consome o endpoint **uma
única vez no boot do shell** e esconde o rodapé em qualquer falha. Expor o SHA é
decisão consciente: é dado de rastreabilidade (não segredo, sem PII) e acelera o
diagnóstico pós-deploy. No **deploy**, porém, o endpoint continua atrás do
**Cloudflare Access** no hostname; como o consumidor é o painel já autenticado,
**não** requer política de **Bypass** — diferente de `/api/health`, que precisa
dela para um probe externo (ver
[`runbook-observabilidade.md`](./runbook-observabilidade.md)).

**6. Auditoria imutável** (migração **`0006`**). `audit_logs` e `revision_events` passam
a rejeitar `UPDATE`/`DELETE` por 4 triggers `BEFORE UPDATE`/`BEFORE DELETE` com
`RAISE(ABORT, …)`. O código já só fazia `INSERT`/`SELECT`, mas nada **impedia** que um
`UPDATE`/`DELETE` futuro (cascade, script de manutenção, endpoint novo) reescrevesse o
passado. Correção de um registro passa a ser a inserção de um novo; `INSERT` segue
livre. Um `DROP TRIGGER` explícito continua sendo a única saída para reescrever o
histórico — ato deliberado e auditável no DDL.

---

### Política de cobertura e higiene de fixtures (Fase 4.5 / issue #55)

**1. Coverage gate.** O script `npm run test:coverage` (`vitest run --coverage`) roda a
mesma suíte com o provider **v8** (`@vitest/coverage-v8`, **pinado** na mesma versão do
Vitest — `4.1.12`), gera `text-summary` no log e `lcov` em `coverage/` (gitignored), e
**falha o build** se a cobertura cair abaixo dos thresholds. A cobertura cobre apenas o
código de produção (`include: apps/*/src/**`); os testes (`apps/*/tests/**`) e `dist/`
ficam fora por construção, e o stub exclusivo de E2E
(`apps/api/src/git/e2e-mock-github.ts`) é o único mock explicitamente excluído.

**Metodologia (medir → arredondar para baixo):** os thresholds foram definidos **no
nível medido arredondado para baixo**, para o gate nascer verde e travar regressão a
partir do baseline real — em vez de um alvo arbitrário que já começa vermelho.

| Métrica | Medido (16/12/2026) | Threshold (floor) |
| :--- | :--- | :--- |
| Statements | 72,79% | **72** |
| Branches | 61,99% | **61** |
| Functions | 66,95% | **66** |
| Lines | 75,27% | **75** |

**2. CI.** O job `quality` do `.github/workflows/ci.yml` passou a rodar
`npm run test:coverage` (no lugar de `npm test`) e publica `coverage/lcov.info` como
artifact (`coverage-lcov`, `if: always()`), então o gate de cobertura e o código de teste
andam juntos no mesmo passo.

**3. Fixtures determinísticas** (`apps/api/tests/factories/`). Builders puros para
`user` (com papel/RBAC), `author`, `contributor`, `mediaAsset`, `contentItem`,
`contentRevision`, detalhes de revisão e o composto `makeRevisionWithChildren` (item +
revisão + filhos com FKs consistentes). Contrato **inegociável de determinismo:** nenhum
`Date.now()`/`new Date()`/`Math.random()` — timestamps fixos (`FIXED_NOW`) e IDs
sequenciais (`nextId`, reiniciáveis por `resetFactories`). O teste
`apps/api/tests/factories.test.ts` prova o determinismo e semeia as fixtures no schema
real (pega violação de FK/CHECK).

**4. Higiene de fixtures (LGPD — inegociável).** **Proibido e-mail/domínio real em
fixture ou dado de teste.** Todo dado sintético usa o TLD reservado (RFC 2606)
`estudemarxismo.test` — nunca o domínio real do projeto. O ambiente E2E já seguia essa
regra (`e2e/paths.ts`); a issue #55 estendeu-a a **toda** a suíte unit/componente
(API + web). O teste de factories ainda afirma que nenhum e-mail emitido contém o
domínio real.

### Política de bundle do CMS web — code-splitting e orçamento no CI (Fase 4.7 / issue #57)

**Problema.** O `apps/web` saía como **um único chunk** de `995,77 kB` (gzip
`292,10 kB`): shell, listagem, telas de seção **e** o editor rico (tiptap) iam juntos no
caminho crítico da primeira pintura, mesmo para quem só ia abrir a lista de rascunhos.

**Solução (medida, não estimada).**

1. **Carga sob demanda (`React.lazy` + `Suspense`)** para tudo que não é necessário na
   primeira pintura:
   - `App.tsx`: `TextAnalysisEditor`, `SiteCatalogView`, `FilesView`, `UsersView`,
     `DraftHistoryTimeline`;
   - `TextAnalysisEditor.tsx`: `RichMdxEditor` (tiptap), `MdxPreview`, `ConnectionsGraph`,
     `DraftHistoryTimeline` — o editor rico só chega à rede quando a aba é exibida.
   O boundary único é `components/DeferredBoundary.tsx` (`role="status"`,
   `aria-live="polite"`, fallback ocupando a mesma região do layout — sem salto visual).
   Nenhuma lógica de produto mudou: só o instante do download.
2. **Vendors isolados** por `build.rolldownOptions.output.codeSplitting.groups`
   (`apps/web/vite.config.ts`): `react-vendor` (react/react-dom/scheduler), `tiptap`
   (`@tiptap/*`) e `lucide-react`. Ganho de cache (bump de app não invalida o vendor e
   vice-versa); custo medido de ~8,3 kB no payload inicial.
3. **Gate no CI**: `npm run check:bundle` → `scripts/check-bundle-budget.mjs` falha se o
   **payload inicial** (entry + chunks importados estaticamente, somados recursivamente
   a partir do `<script type="module">` do `dist/index.html`) passar dos limites. É um
   passo próprio do job `quality`, depois do `Build`.

**Números reais (16/12/2026 — Node 24, Vite 8/Rolldown, `npm run build`).**

| Momento | Payload inicial (JS bruto) | gzip | Maior chunk lazy |
| :--- | :--- | :--- | :--- |
| Antes (#57) — chunk único | 995,77 kB | 292,10 kB | — |
| Após `React.lazy` das telas/editor (passo 1) | 403,64 kB | 119,37 kB | 554,67 kB (`TextAnalysisEditor`) |
| Após lazy interno + `codeSplitting` (passos 1+2) | **411,91 kB** | **121,41 kB** | 417,81 kB (`tiptap`) |
| Após a tela de Revisão Editorial (#15, 20/12) | 451,40 kB | 130,86 kB | 417,81 kB (`tiptap`) |
| Após a Área do Webmaster em abas (#153, 20/12) | 455,49 kB | 131,98 kB | 417,81 kB (`tiptap`) |
| Após os follow-ups R2-1/R2-3/N-1 da #153 (20/12) | 456,52 kB | 132,31 kB | 417,81 kB (`tiptap`) |

**Limites (contrato de time).** Definidos a partir do medido pós-split, arredondados
para cima com ~10% de margem (tolera ruído de minificador/dependência menor, mas pega
regressão estrutural — ex.: alguém voltar a importar o tiptap estaticamente):

| Métrica do payload inicial | Medido (20/12, follow-ups #153) | Limite |
| :--- | :--- | :--- |
| JS bruto | 456,52 kB | **460 kB** |
| JS gzip | 132,31 kB | **140 kB** |

A revisão de 20/12/2026 (issue #15) subiu o bruto de 448,01 kB para 451,40 kB porque a
**porta de entrada** da revisão — o botão "Revisar" e a linha de PR/CI de cada rascunho —
vive na listagem, que é o chunk inicial por desenho. O resto da tela (workspace, abas,
thread) vem por `React.lazy` (`ReviewWorkspace`, ≈35,5 kB). O gzip segue com folga.

Os follow-ups da #153 (R2-1/R2-3/N-1, 20/12) levaram o bruto de 455,49 kB a 456,52 kB
(+1,03 kB): o `TabErrorBoundary` — retry com foco, "Recarregar a página", mensagem de
erro de render e `componentDidCatch` — vive no chunk inicial por desenho, porque envolve
as abas lazy do `WebmasterTabs`. O limite bruto foi revisto de **456 → 460 kB** (folga
3,48 kB); o gzip ficou em 132,31 / 140 kB. **Plano de orçamento (N-5):** a folga é curta;
qualquer mudança nova no chunk inicial exige plano ANTES de consumi-la — mover código para
chunk lazy (`import()` + `DeferredBoundary`) ou rever o limite com justificativa neste
cabeçalho, nesta seção e no `CHANGELOG.md`.

Alterar os limites exige atualizar o cabeçalho de `scripts/check-bundle-budget.mjs`,
esta seção e a linha do `CHANGELOG.md`, com justificativa. O CSS (`60,56 kB`) é
reportado pelo script, mas não entra no gate (segue o pipeline do Tailwind).

### Política de acessibilidade automatizada (Fase 4.4 / issue #54)

**Ferramenta e escopo.** A a11y automatizada roda na **suíte Vitest** (jsdom) com o
`axe-core` (pin exato `4.14.1`, mesma versão do `@axe-core/playwright`), através do helper
`apps/web/tests/helpers/a11y.ts` (`auditA11y`). **Não** se usa `vitest-axe`/`jest-axe`
(dependentes de matchers do jest — o projeto é Vitest, nunca jest).

- **Regras:** `runOnly` nas tags **WCAG 2.1 A/AA + WCAG 2.2 AA** (`wcag2a`, `wcag2aa`,
  `wcag21a`, `wcag21aa`, `wcag22aa`; no axe-core 4.14.1 a tag `wcag22aa` mapeia só
  `target-size`/2.5.8). Nível AAA e regras de *best-practice* ficam fora.
- **Fora da automação (verificação manual/Playwright, registrada no review da feature):**
  2.4.11 (foco não obscurecido) e a medição real de 2.5.8 (tamanho do alvo depende de
  layout — no jsdom não há layout nem pintura, então o `target-size` ali não mede pixels:
  passa até para um alvo de 4 px).
- **WCAG 2.2 AA sem regra automatizada com poder de detecção (registro por critério, R2-2):**
  - **2.4.11 — Foco Não Obscurecido (Mínimo):** **manual/Playwright** — o axe-core 4.14.1
    não tem regra para o critério; o CSS mitiga com `scroll-mt-20` no `<h2>`, nos botões
    de aba e nos `tabpanel`s (compensa o header sticky de 56 px), conferido em navegador
    real na revisão de 20/12/2026.
  - **2.5.7 — Movimento por Arrasto:** **conforme (alternativa sem arrastar)** — o upload
    aceita arrastar-e-soltar (`FilesView.tsx:226-231`), mas a mesma ação é feita pelo botão
    `Enviar arquivo` (`input type=file`).
  - **2.5.8 — Tamanho do Alvo (Mínimo):** **manual + e2e em navegador real, mobile e
    desktop** — o e2e `e2e/editorial-flow.spec.ts` audita a Área do Webmaster (5 abas)
    com a tag `wcag22aa` em Chromium real, onde `target-size` mede pixels, **e também o
    estado de erro do `ValidationSummary` com ≥2 itens** (aba Categorias com o catálogo
    vazio → 7 itens; os links do summary têm alvo ≥ 24×24 px via `min-h-6 py-1` —
    achado O6 da rodada 3). O helper `expectNoBlockingViolations` asserta que
    `target-size` aparece em `results.passes` — prova de que a regra rodou; se o
    `axe-core` remapear a tag `wcag22aa`, o e2e falha em vez de virar auditoria vácua
    (achado N-7 da rodada 3). Mobile 320 px (alvos ≥ 44 px nas abas) e desktop 1280 px
    medidos na revisão. No jsdom o `target-size` não tem poder de detecção. Dívida
    registrada: botões internos `h-7 w-7` (28 px) dos editores (`U7` de
    `docs/ux/area-webmaster.md`).
  - **3.2.6 — Ajuda Consistente:** **N/A** — a única ajuda é o link estático do shell
    (`Sugerir melhoria / contribuir (GitHub)`), na mesma posição em todas as telas; não
    há conjunto de mecanismos de ajuda por página.
  - **3.3.7 — Entrada Redundante:** **manual** — o editor mantém título e demais campos
    da ficha num estado único (não pede o mesmo dado duas vezes) e o login é um clique
    (`dev-login`, só em desenvolvimento) ou vem do JWT do Cloudflare Access.
  - **3.3.8 — Autenticação Acessível (Mínimo):** **N/A** — não há formulário de senha,
    CAPTCHA nem teste de função cognitiva: a autenticação é o JWT do Cloudflare Access
    (IdP) ou o botão de `dev-login` (apenas com `NODE_ENV=development`).
- **Critério de aceite:** **zero violações `critical`/`serious`** (o helper expõe `blocking`;
  violações moderadas/leves aparecem no relatório mas não reprovam).
- **Cobertura:** os fluxos de maior complexidade — Estúdio 50/50 (editor rico + preview +
  grafo), painel de rascunhos e drawer de histórico — mais os **3 temas do preview**
  (`papel`, `escuro`, `sepia`; ver `apps/web/src/components/MdxPreview.tsx`) e os fluxos de
  **teclado** (focus-trap do histórico e navegação no `ConnectionsGraph`). Arquivos:
  `apps/web/tests/a11y.test.tsx` e `apps/web/tests/a11y-keyboard.test.tsx`.
- **Exclusões justificadas:** a regra `color-contrast` é **desligada** no jsdom — não há
  layout nem motor de pintura, então o contraste texto×fundo não é computável (o axe
  devolve `incomplete`, nunca violação). O contraste real é coberto no **e2e** (Playwright +
  `@axe-core/playwright`, navegador real) e está materializado nos tokens WCAG 2.2 AA do
  design system (`docs/identidade-visual-estudio-modular.md`).

**Navegação por teclado (decisão de componente).** O foco é preso por
`apps/web/src/lib/focus-trap.ts` (`useFocusTrap`): diálogos prendem `Tab`/`Shift+Tab` no
container enquanto abertos e **devolvem o foco ao gatilho** ao fechar; `Esc` segue no
componente. Detalhes de padrão em `docs/padroes-componentes-e-decisoes.md` (§ 2). Decisão
registrada no [ADR-0007](adr/adr-0007-a11y-automatizada-teclado-husky.md).

**Gate local de pré-commit (husky).** `prepare: husky` + `.husky/pre-commit` rodam
`npm run lint` → `npm run typecheck` → `npm test` a cada commit (mesmas verificações do CI).
Pular pontualmente com `git commit --no-verify` ou `HUSKY=0`. O hook gerado em `.husky/_/`
é ignorado pelo Git; só `.husky/pre-commit` é versionado.

**Esperas assíncronas de chunk lazy — teto de 5 s (flake de ambiente).** `findBy*` e
`waitFor` do Testing Library usam `asyncUtilTimeout` default de **1000 ms**. Como o shell
e o Estúdio carregam `DraftEditor`, `RichMdxEditor`, `MdxPreview` e `DraftHistoryTimeline`
por chunk lazy (#57), sob o paralelismo default (≈ nº de CPUs, hoje **32 workers**) o chunk
passa de 1 s e consultas desistem por **tempo**, não por regressão de código. O
`apps/web/tests/setup.ts` (habilitado em `test.setupFiles`, `vitest.config.ts`) eleva o teto
para **5000 ms** em jsdom; os casos historicamente flaky ainda declaram `{ timeout: 5000 }`
inline (#71 e o flake `t_ee817419`). É **teto, não retry**: um elemento que não renderiza
continua reprovando a mesma asserção, apenas após 5 s.

### Determinismo do gate de testes no CI e adoção do `min-release-age` (card `t_9fe1208b`)

Follow-up do review independente do PR #157 (card `t_5e1ebecf`): dois achados **fora do
range** do #153, que não bloqueavam aquele PR.

**1. `VITEST_MAX_WORKERS=4` no job `quality` (flake de timeout).** `npm run test:coverage`
sem a variável herdava o paralelismo default do Vitest (`availableParallelism() − 1`, ou seja
**31** workers neste host de 32 threads) e o worker que
executa `apps/web/tests/editor-and-preview.test.tsx:109` — um único caso que cobre o Estúdio
50/50, abas, componentes MDX, Desktop/Mobile, 3 temas, XSS e validação Zod — cruzava o
`testTimeout` de **15 s** (`vitest.config.ts`) por **escassez de CPU**, não por regressão: o
mesmo caso termina em **1,6 s** isolado. Evidência desta rodada (20/12/2026, node v26.14.0,
vitest 4.1.12, `main` em `579a4a5`):

| Cenário | Resultado |
| :--- | :--- |
| `npm run test:coverage` sem a variável (paralelismo default) | **1 falha** em 753 — `editor-and-preview.test.tsx:109` estourou 15 s |
| caso isolado (`vitest run apps/web/tests/editor-and-preview.test.tsx`) | **1,6 s** — sem regressão de código |
| `VITEST_MAX_WORKERS=4 npm run test:coverage` × 3 execuções consecutivas | **753/753** em 96 arquivos nas três |

Decisão: **fixar `VITEST_MAX_WORKERS: '4'`** no `env` do job `quality`
(`.github/workflows/ci.yml`), em vez de afrouxar o `testTimeout` global — o teto de 15 s
continua sendo o sinal de regressão real, e o paralelismo passa a ser o mesmo em qualquer
runner. O Vitest 4 lê a variável nativamente (`resolved.maxWorkers`, sem mudança de config) e o
valor funciona como **teto**: no runner de 4 vCPU do GitHub o default é `availableParallelism() − 1`
= **3**, então `4` **sobe** o paralelismo; no host de 32 threads ele **reduz** de 31 para 4 — foi
nesse cenário (alta contagem de núcleos) que o flake de 15 s apareceu. Localmente, use
`VITEST_MAX_WORKERS=4 npm test` para reproduzir o CI.

**2. `min-release-age` no `.npmrc`: adotado (`min-release-age=7` + exclusão da organização).**
O Semgrep 1.190.0 (`p/default`) aponta `npm-missing-minimum-release-age` (**MEDIUM**, CWE-829 /
OWASP A08:2021) em `.npmrc`. A avaliação inicial deste card (head `c943fbd`) partiu de uma
**premissa falsa** — "a chave não existe no npm 11" — e foi **reprovada no review do PR #160**
(card `t_17512a0f`, achado A1). Refazendo a decisão sobre fatos verificados, a chave passa a ser
**adotada**.

Fatos medidos contra o **npm do CI — 11.21.3** (Node 24.24.0 via `.node-version`; log do run
`50656865006`):

- `min-release-age` e `min-release-age-exclude` **existem** no npm 11.21.3 (`@npmcli/config`
  10.14.1, `definitions.js:1472`/`:1508`), introduzidas no npm **11.10.0** (2026-02-11,
  `npm/cli#8965`). `npm config list -l` lista as duas.
- Efeito funcional (`node npm-cli.js`, npm 11.21.3, contra o registry público em 20/12/2026):
  `npm install hono@4.13.27 --dry-run` (publicado 6,4 dias antes) com `min-release-age=7` →
  `exit 1` · `ETARGET … No matching version found for hono@4.13.27 with a date before
  13/12/2026`; com `min-release-age-exclude[]=hono` → `exit 0`.
- O `npm ci` **não é afetado**: `npm ci` com lockfile pinado em `hono@4.13.27` (6,4 dias) sob
  `min-release-age=7` → `exit 0` (o `npm ci` instala exatamente o lockfile). O fluxo de release
  do ecossistema — pin do `@estudemarxismo/shared` bumpado logo após a publicação — segue intacto.
- O **npm global antigo 11.6.2** deste host (anterior ao 11.10.0) é a origem, na avaliação
  inicial, do `npm warn Unknown project config "min-release-age"` e do `npm config list -l`
  vazio — **não** é o npm do CI:

```text
# npm local (global antigo) 11.6.2 — chave desconhecida (anterior ao 11.10.0)
$ npm config list -l | grep release-age
# (vazio)

# npm 11.21.3 — o do CI (Node 24); a chave existe
$ npm config list -l | grep release-age
min-release-age = null
min-release-age-exclude = []
```

Decisão: **adotar** `min-release-age=7` e `min-release-age-exclude[]=@estudemarxismo/*` no
`.npmrc` (justificativa também em comentário no próprio arquivo). A chave **satisfaz
legitimamente** a regra `npm-missing-minimum-release-age` (valor `7 ≥ 7`): `semgrep scan` no
`.npmrc` → **0 findings**. O gatilho de revisita anterior ("migrar para Node 26/npm 12") era
**errado** — o Node 26.15.1 também empacota npm **11.21.3**, que já suporta a chave; a revisita
agora é apenas se o npm mudar a semântica da chave ou se a carência de 7 dias atrapalhar um
`npm install` legítimo (override pontual: `--min-release-age=0` ou
`NPM_CONFIG_MIN_RELEASE_AGE=0`). Com o npm global 11.6.2 a chave é ignorada (apenas
`npm warn Unknown project config`); use o npm empacotado no Node (11.21.3) para reproduzir a
carência.

### Base da imagem de produção e CVEs de infraestrutura (card `t_7a1b3ad3`)

A imagem de produção é `FROM node:24-alpine` (buildada pelo Coolify, fora do CI). O
scan de imagem (`trivy image`, workflow `trivy-image.yml`, na `main` desde o PR #143)
**bloqueia em CRITICAL** e apenas **reporta** HIGH. Estado medido em 20/12/2026 na tag
vigente (`node:24-alpine`, publicada pelo upstream em 16/12/2026, digest
`sha256:deb5d667…`): **0 CRITICAL · 25 HIGH · 12 MEDIUM · 3 LOW** — reproduzido de forma
independente pelo dispatch do próprio gate (card `t_ff7aa920`, run `50630036549`).

| Grupo | Pacote (versão) | Correção | Ação |
| :--- | :--- | :--- | :--- |
| Base Alpine | `busybox`, `busybox-binsh`, `ssl_client` 1.38.0-r9 | `1.38.0-r13` já publicado no repositório v3.25 | **Corrigido no build**: `apk upgrade --no-cache` no estágio `runner` (3 HIGH + 6 MEDIUM + 3 LOW — 4 CVEs em 3 pacotes: `CVE-2026-124747` HIGH, `CVE-2026-38753`/`CVE-2026-38755` MEDIUM e `CVE-2025-60876` LOW) |
| Node/npm | `tar` 7.5.22 (npm embutido na base) | só em `tar` 8.x | **Não acionável no repositório** — justificativa abaixo |

Na imagem **buildada com esta configuração** (20/12/2026: `docker build` do repo + `trivy image`) o resultado medido é **0 CRITICAL · 22 HIGH · 7 MEDIUM · 0 LOW** — a família `busybox` sai da lista; os MEDIUM restantes são `tar`/`glob`/`minimatch` do npm e um `@hono/node-server` (dependência nossa, card `t_7cedacd1`).

**Por que o `tar` não é corrigido aqui.** As 22 CVEs HIGH de `tar` (20 com correção em
8.0.0, 1 em 8.0.2 e só 1 em 7.5.24) vivem no npm que a imagem do Node embute. Tanto o
npm **11.21.3** (o da imagem) quanto o **12.2.3** (último) declaram `tar: ^7.5.22`, então
o conserto depende de o npm adotar `tar` 8 — a única que cabe no range (7.5.24) volta
quando o npm republicar com a árvore de dependências atualizada. **Medido no card
`t_ff7aa920`: subir o npm não fecha nenhuma CVE** — `npm install -g npm@12.2.3` sobre a
base deixa o `tar` vendorizado em `7.5.22` e o scan em **22 HIGH** (o npm embute a
própria árvore — `bundledDependencies` — e não re-resolve o range; numa resolução fresca
`tar@^7.5.22` daria `7.5.24`). Forçar o `tar` para `7.5.24` dentro do npm fecharia apenas
`CVE-2026-140242` (22 → 21 HIGH) e **não se aplica**: mexe no interior do pacote
vendorizado e quebra a cada rebuild da base. **Remover o npm do runtime não é
opção**: o motor de publicação roda `npm ci` e `astro check` **dentro do container** no
cache de deps do site (`apps/api/src/git/site-repo.ts`). Risco residual limitado: o
`npm ci` instala a partir do `package-lock.json` do site (versões + `integrity`
fixados) e o processo roda como usuário não-root `node`.

**Quando reavaliar.** (a) Reconstrução upstream da `node:24-alpine`: o `apk upgrade`
vira no-op e pode ser removido. (b) npm adotando `tar` 8: os HIGH de imagem vão a 0.
(c) Gate noturno: o dispatch manual foi feito no card `t_ff7aa920` (run
[`50630036549`](https://github.com/estudemarxismo/cms/actions/runs/50630036549), verde,
Trivy 0.77.0) e reportou **0 CRITICAL · 25 HIGH · 12 MEDIUM · 3 LOW** no proxy
`node:24-alpine` — idêntico ao baseline acima, o que confirma o determinismo do scan e
que a base publicada em 16/12/2026 segue vigente (`docker pull` não traz versão nova; o
`apk upgrade` continua necessário). `node:26-alpine` foi medido como alternativa e tem o
mesmo perfil (0/25/12/3 cru; 0/22/6/0 após `apk upgrade` + `git`), então não vale trocar
de base por CVE. O gate (`cron 0 6 * * *`) segue **reportando** HIGH sem bloquear, por
decisão registrada neste parágrafo. Os dois follow-ups nasceram deste card: `t_ff7aa920`
(@infra — dispatch do workflow, rebuild no Coolify, monitorar `tar`/npm e
`node:26-alpine`) e `t_7cedacd1` (@dev — bump major do `@hono/node-server`).

**Estado em produção (20/12/2026).** A versão `0.12.0` (commit `43a1e23`, o mesmo que
traz o `apk upgrade`) está implantada e o `GET /api/health` responde `version: 0.12.0`
com todos os checks verdes. A leitura direta do `busybox` **dentro** do container de
produção exige acesso ao host/Coolify (pendência do PO, card `t_ff7aa920`): enquanto ela
não existir, o `apk upgrade` permanece como única garantia das correções r10–r13.

---

## 4. Módulos do MVP

### A. Área Editorial (Escritores e Editores)

1. **Textos Clássicos & Análises (`textos` / `analises`):**
   - Editor de frontmatter tipado (título, autor, ano, categoria, nível, leitura estimada, conceitos-chave, referências).
   - Editor MDX com barra de atalhos para componentes do projeto (ex.: `<TextoParalelo original="..." />` para o toggle *Exibir Original*) e seletor de termos do glossário.
   - Live Preview lado a lado nos temas *Papel*, *Escuro* e *Sépia*.
2. **Glossário (`glossario`):**
   - Formulário estruturado com definição curta, desenvolvimento, termos relacionados (alimentando o grafo) e referências.
3. **Trilhas de Estudo (`trilhas`):**
   - Construtor visual drag-and-drop para ordenar etapas e montar os **quizzes** (perguntas, alternativas, resposta correta e explicação) sem editar JSON/YAML manualmente.
4. **Linha do Tempo Dialética (`timeline`):**
   - Gestor de marcos históricos com ano/período, categoria, síntese visual e vínculos com obras/conceitos.

### B. Área do Webmaster (Estrutura do Site)

1. **Cabeçalho (`SiteHeader`) e Menus de Navegação:** editor visual conectado a `src/data/navigation.ts` e `src/components/SiteHeader.astro` (itens principais, submenus, ordem, rótulos e botão CTA inicial).
2. **Rodapé (`SiteFooter`):** editor das colunas/grupos de links (`Estudar`, `Explorar`, `Projeto`, etc.), textos institucionais, links de contribuição/licença e selo/descrição em `src/components/SiteFooter.astro` (eventualmente extraindo os grupos de links para um arquivo estruturado de dados para edição segura sem quebrar JSX/Astro).
3. **Categorias e Metadados:** gestão de `CATEGORY_META`, descrições e cores/tokens semânticos.
4. **FAQ e Páginas Institucionais:** editor estruturado para perguntas frequentes (`/estudantes/faq/`) e blocos editáveis de `/sobre/` e `/apoie/`.

#### Allowlist de esquema dos hrefs da estrutura (achado W3 do review `webmaster-endpoints-review`)

Cabeçalho, rodapé e FAQ publicam destinos que o portal renderiza **crus** em
`<a href={item.href}>` (`SiteHeader.astro`, `SiteFooter.astro` e
`pages/estudantes/faq/index.astro`). Um `javascript:`/`data:` publicado ali é
**XSS armazenado clicável**, então o destino passa por uma allowlist fechada —
`https://`, `http://`, `mailto:`, `tel:`, caminho interno (`/…`) e âncora (`#…`):

| Camada | Onde | Efeito |
| :--- | :--- | :--- |
| Política | `classifyHref`/`isAllowedHref` (`apps/api/src/services/site-routes.ts`) | Classifica em `internal`/`anchor`/`external` e devolve `null` fora da allowlist — inclui URL protocol-relative (`//host`) e o bypass por TAB/CR/LF (`java\tscript:`). |
| Borda | `HrefInputSchema` (`apps/api/src/routes/webmaster-structure.ts`) | `400 VALIDATION_ERROR` com `issues.href`/`issues.linkHref` no `POST`/`PATCH` (href ausente/`null`/`''` continua aceito: "tem destino" é regra do serializador). |
| Serializador | `validateNavigationTree`/`validateFooterStructure`/`validateFaqStructure` | Recusa no **publish** (`NAVIGATION_VALIDATION_ERROR`/`FOOTER_VALIDATION_ERROR`/`FAQ_VALIDATION_ERROR`) — cobre item **já gravado** antes desta correção. |
| Cliente | `classifyHref` em `apps/web/src/lib/navigation-editor.ts` (usado por `footer-editor.ts` e `faq-editor.ts`) | Mesmo veredito na pré-visualização/`ValidationSummary`, antes de salvar. |

`isExternal` continua **derivado** (`classifyHref(href) === 'external'`) — não é
mais uma decisão própria do registro de rotas, e um esquema proibido não conta
como "externo válido". A allowlist vale para a **estrutura**; os links do corpo
dos textos seguem a allowlist do editor rico (`https?://`, `/`, `#` —
`apps/web/src/lib/mdx-preview.ts`). O espelho `site/src/lib/site-routes.ts`
mantém a cópia permissiva de `isExternalHref`, usada só pelos testes do portal
para pular externos: o portal não revalida os destinos — a garantia é do CMS na
publicação.

#### Modo manutenção — toggle via Cloudflare Rulesets API (Issue #30)

O webmaster liga/desliga o **modo manutenção** do portal diretamente pelo CMS, sem
editar o painel da Cloudflare. A regra (*dynamic redirect*, fase
`http_request_dynamic_redirect`) vive na zona do site; o CMS só alterna o campo
`enabled` dela. Endpoints (`apps/api/src/routes/webmaster.ts`):

| Método | Rota | Papel | Resposta |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/webmaster/maintenance` | qualquer autenticado | `{ enabled, ruleId, updatedAt, configured: true }`; sem envs → `{ enabled: null, configured: false }` |
| `POST` | `/api/webmaster/maintenance/toggle` | **apenas `webmaster`** | body `{ enabled: boolean, confirm: true }` → estado novo; escritor/revisor `403`. |

- **Fonte de verdade = Cloudflare.** O `GET` lê o *entrypoint* real
  (`GET /zones/{zone_id}/rulesets/phases/http_request_dynamic_redirect/entrypoint`),
  localiza a regra por `CLOUDFLARE_MAINTENANCE_RULE_ID` e devolve o estado corrente —
  o espelho em `site_settings` (grupo `maintenance`) serve só para trilha/inspeção.
  O `POST` faz `PATCH /zones/{zone_id}/rulesets/{ruleset_id}/rules/{rule_id}` com a
  **definição completa** da regra lida do *entrypoint* — `expression`, `action`,
  `action_parameters`, `description`, `ref`… — e **apenas** `enabled` alterado. **A CF
  não faz patch parcial:** o `PATCH` de regra substitui a definição inteira, então um
  corpo só com `{ enabled }` apagava `expression`/`action`/`action_parameters` e a CF o
  recusava (`502`, P0 do #30). `buildRuleUpdatePayload`
  (`apps/api/src/services/cloudflare-maintenance.ts`) clona a regra fielmente (sem
  normalizar/reordenar), descarta só os campos read-only (`id`, `version`,
  `last_updated`) e `position` (o toggle nunca reordena) e **aborta** se a definição vier
  sem `expression`/`action`. `PUT` no ruleset inteiro segue proibido (reescreveria todas
  as regras da fase). O toggle é idempotente (repetir o estado atual não dispara `PATCH`).
- **Trilha:** cada alternância grava `site_settings` (`maintenance.enabled`) e uma
  linha em `audit_logs` (`maintenance.toggled`, metadados `{ruleId, from, to, changed}`).
- **Degradação graciosa:** as três envs (`CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ZONE_ID`,
  `CLOUDFLARE_MAINTENANCE_RULE_ID`) são lidas em **runtime**; ausentes → `GET`
  `configured:false` e `POST` `503 MAINTENANCE_NOT_CONFIGURED` (com `hint`) — **nunca**
  derruba o boot.
- **Segurança:** token só em header `Authorization`; timeout de 10s por chamada; falha
  da Cloudflare → `502 CLOUDFLARE_API_ERROR` com `cfCode` e mensagem **redigida**
  (`redactSecrets`) — o token nunca aparece em log nem em resposta
  (`apps/api/src/services/cloudflare-maintenance.ts`, testes em
  `apps/api/tests/webmaster-maintenance.test.ts`).

#### Modo manutenção — endpoint público de estado (Issue #30-follow)

A página [`/manutencao`](https://estudemarxismo.com.br/manutencao/) do portal é **estática**
(Cloudflare Workers Static Assets) e não sabe o estado da regra na Cloudflare: quem tivesse o
link salvo ficaria preso na tela mesmo **depois** de o site voltar ao ar. Para permitir o
redirect de volta à raiz, o CMS expõe **um booleano** num endpoint **público** (sem
autenticação), registrado ao lado de `/api/health` (`apps/api/src/routes/maintenance.ts`):

| Método | Rota | Papel | Resposta (sempre `200`) |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/maintenance/state` | **anônimo** | `{ enabled: true\|false, configured: true }` · `{ enabled: null, configured: false }` (sem envs) · `{ enabled: null, configured: true, error: "cf_unreachable" }` (CF falhou) |

- **Fonte de verdade = Cloudflare**, como no `GET` autenticado: reutiliza
  `CloudflareMaintenanceService.getState()` (lê o *entrypoint* e compara o `enabled` da regra de
  `CLOUDFLARE_MAINTENANCE_RULE_ID`). O espelho em `site_settings` **não** é consultado.
- **Fail-open:** se a Cloudflare não responder (rede/timeout/erro), a resposta é
  `enabled: null` + `error: "cf_unreachable"` com **`200`** — nunca `502`/`503`. O cliente decide
  ficar na página (a página `@fe` só redireciona com `enabled === false` estrito). Exceção
  **inesperada** (bug) **não** é mascarada: sobe para o error boundary central → `500`.
- **Só o booleano sai.** Token, `zone_id` e `rule_id` **nunca** aparecem na resposta (o
  `rule_id`/`updated_at` que o `GET` autenticado devolve ficam de fora de propósito).
- **Cache:** `Cache-Control: public, max-age=15` — absorve picos e mantém o redirect sensível ao
  toggle (não cachear mais).
- **CORS:** o consumidor é o portal público (`estudemarxismo.com.br`), **cross-origin** para o
  CMS (`central.estudemarxismo.com.br`) → a resposta traz `Access-Control-Allow-Origin: *`
  (GET anônimo, sem credenciais, dado público). É um *simple request* (`Accept`), sem preflight.
- **Log:** a falha da CF é **estado previsto** dessa rota cacheada, não incidente — sai como uma
  linha **`debug`** (`maintenance.state_unreachable`); sem spam em `warn`/`error`.
- **Infra (@infra):** a rota precisa de **public path** (`Bypass`) no **Cloudflare Access**, como
  `/api/health` e `/api/webhooks/github`. Sem o *Bypass*, o Access responde `302` para a tela de
  login, o `fetch` da página recebe a página HTML (não o JSON) e o redirect **nunca** acontece.
  Enquanto o host `central.estudemarxismo.com.br` exigir Access em `/api/*`, o gate fica inerte.

#### Modo manutenção — toggle na sidebar (`apps/web`)

O controle **"Modo manutenção do site"** vive no **pé da sidebar** (`SidebarMaintenanceToggle`,
`apps/web/src/components/shell/SidebarMaintenanceToggle.tsx:106`) — movido da **Área do Webmaster**
no redesign do shell (`#198`, ADR-0019), substituindo o antigo `WebmasterMaintenancePanel` (arquivo
removido). É montado por `React.lazy` (`App.tsx:92-96`) dentro de um `Suspense` no slot
`maintenanceSlot` da `AppSidebar` (`App.tsx:1026-1031`, `:1054-1059`) e só é renderizado para
`permissions.canManageWebmaster` (defesa em profundidade — o `POST` já é webmaster-only no
backend); com `canManage=false` nada é buscado nem renderizado (`SidebarMaintenanceToggle.tsx:152-157`). Ele:

- exibe o **estado real** lido de `GET /api/webmaster/maintenance`: **"Em manutenção"** (ponto
  âmbar) vs. **"Site no ar"** (ponto verde), **"Verificando…"** enquanto lê, e **"Indisponível"**
  quando o `GET` falha ou `configured:false` — com o `hint` das envs `CLOUDFLARE_*`, o
  `detalhe da Cloudflare` (`502`) e o botão **"Tentar de novo"**, sem travar a navegação;
- aplica a mudança **somente após confirmação inline** (`InlineConfirm` em `layout="banner"`),
  avisando que todo o portal público passará a redirecionar para `/manutencao`;
- **relê** o `GET` após o `POST` do toggle (nunca assume o estado otimista: a fonte de verdade é
  a regra na Cloudflare) e só então anuncia o sucesso por `Toast`; `503
  MAINTENANCE_NOT_CONFIGURED` (com o `hint`) e `502 CLOUDFLARE_API_ERROR` (com o detalhe
  redigido + `cfCode`) viram estado `Indisponível` persistente + toast de erro.
- O deep-link legado `?wm=maintenance` abre o Webmaster na aba `header` e foca o toggle (D2).

Métodos do cliente tipado: `cmsApi.getMaintenance()` / `cmsApi.toggleMaintenance(enabled)` em
`apps/web/src/lib/api.ts`. Testes RTL em
`apps/web/tests/sidebar-maintenance.test.tsx` (RBAC, confirmação obrigatória, estado real,
503/502 sem quebrar).

#### CRUD + workflow da estrutura do site (Issue #51 / ADR-0012)

As tabelas normalizadas de estrutura do site — `navigation_menus`/`navigation_items`,
`faq_groups`/`faq_items` e `site_settings` — deixam de ser órfãs e ganham **CRUD +
workflow por linha + auditoria** em `apps/api/src/routes/webmaster-structure.ts`
(montado em `/api/webmaster`, ao lado do router de manutenção). **Leitura:** qualquer
papel autenticado; **escrita e transições:** apenas `webmaster` (escritor/revisor → `403`,
anônimo → `401`).

| Método | Rota | Papel | Resumo |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/webmaster/navigation/menus` | autenticado | lista menus (`?includeDeleted=true`) |
| `POST` / `PATCH` / `DELETE` | `/api/webmaster/navigation/menus[/:id]` | `webmaster` | cria/atualiza/soft-deleta menu (409 se código duplicado ou com itens ativos; `code` restrito a `^[a-z0-9][a-z0-9_-]{0,63}$`) |
| `GET` | `/api/webmaster/navigation/items` | autenticado | lista itens (`?menuId=`, `?includeDeleted=true`) |
| `POST` / `PATCH` / `DELETE` | `/api/webmaster/navigation/items[/:id]` | `webmaster` | CRUD do item (400 se apontar para página **e** conteúdo; 409 se tiver subitens; `parentId` validado no `POST` **e** no `PATCH`) |
| `POST` | `/api/webmaster/navigation/items/:id/status` | `webmaster` | transição de `workflow_status` |
| `GET` | `/api/webmaster/faq/groups` · `/faq/items` | autenticado | listas (`?groupId=`, `?includeDeleted=true`) |
| `POST` / `PATCH` / `DELETE` | `/api/webmaster/faq/groups[/:id]` | `webmaster` | CRUD do grupo (409 se slug duplicado ou com perguntas) |
| `POST` / `PATCH` / `DELETE` | `/api/webmaster/faq/items[/:id]` | `webmaster` | CRUD da pergunta |
| `POST` | `/api/webmaster/faq/groups/:id/status` · `/faq/items/:id/status` | `webmaster` | transição de `workflow_status` |
| `GET` | `/api/webmaster/settings` | autenticado | lista (`?group=`, `?includeArchived=true`) |
| `GET` / `PUT` / `DELETE` | `/api/webmaster/settings/:key` | `GET` autenticado; `PUT`/`DELETE` `webmaster` | lê/upsert/arquiva configuração |
| `POST` | `/api/webmaster/settings/:key/status` | `webmaster` | transição de `workflow_status` |

- **Workflow por linha (ADR-0012).** Cada uma das 4 tabelas ganhou
  `workflow_status TEXT NOT NULL DEFAULT 'draft'` (migração `0010`), com o **enum
  canônico** de `EDITORIAL_STATUSES` (`draft`, `in_review`, `changes_requested`,
  `pr_open`, `published`, `archived`). As transições derivam da máquina de estados
  única (#39, `ALLOWED_STATUS_TRANSITIONS`), **exceto** que, enquanto a estrutura não
  for serializada para o site (#12–#14), alcançar `pr_open`/`published` é **bloqueado**
  (`403 FORBIDDEN_TRANSITION`) — evita status "mentiroso". Permitidas em #51:
  `draft ↔ in_review`, `in_review → changes_requested`, `in_review → archived`,
  `changes_requested → in_review`, `archived → draft`.
- **Auditoria.** Toda escrita grava `audit_logs` (imutável) com ação
  `webmaster.<entidade>.<created|updated|deleted|workflow_status_changed>` e metadados
  (`{ fromStatus, toStatus, note? }` na transição). **`revision_events` não é usada**
  (é a timeline de `content_revision`/`page_revision`, com o invariante Arc) — a timeline
  de um item estrutural é uma consulta a `audit_logs` por `(entity_type, entity_id)`.
- **`site_settings` (exceção de forma).** Sem soft-delete: `archived` é o **estado
  terminal** (o `DELETE` arquiva; a linha permanece para auditoria e some da listagem
  default). O grupo `maintenance` é **gerido pelo toggle** (`/api/webmaster/maintenance/toggle`)
  — tentar criá-lo/alterá-lo por aqui devolve `409 SETTING_MANAGED_ELSEWHERE`.
- **`faq_items.is_published` removida** pela migração `0010` (era fonte duplicada de
  verdade): `workflow_status` é a fonte única do ciclo de vida.
- **Hierarquia do item (`parentId`).** `POST` e `PATCH /navigation/items` compartilham
  `validateNavigationParent` (`routes/webmaster-structure.ts`): o pai precisa existir (fora
  do soft-delete), pertencer ao **mesmo menu** e não criar ciclo (auto-pai ou descendente).
  Pai ausente/de outro menu ⇒ `404 NAVIGATION_ITEM_NOT_FOUND`; ciclo ⇒ `400 VALIDATION_ERROR`
  (`issues.parentId`). A checagem lê os itens do menu numa única consulta (Map id →
  `parentId`, sem N+1). Sem ela o serializer promove o item cross-menu ao topo e **descarta**
  o auto-pai do `navigation.ts` publicado (review W1, `t_a44748cc`). Em profundidade, o
  **publish** roda `validateNavigationHierarchy` (linhas do menu, inclusive invisíveis)
  antes de montar a árvore e reprova com `400 NAVIGATION_VALIDATION_ERROR` + `errors[]`
  qualquer `parentId` fora do menu ou ciclo — nada é commitado nem enviado ao GitHub.
  Testes: `apps/api/tests/webmaster-navigation-hierarchy.test.ts`.
- **Hierarquia do rodapé (follow-up do W1).** `POST /api/webmaster/footer/publish` roda
  `validateStructureHierarchy` (`services/structure-hierarchy.ts` — o mesmo serviço do
  publish da navegação, agora compartilhado) sobre **todas** as linhas do menu
  `footer_columns`, com `parentMustBeTopLevel`: `parentId` fora do menu/soft-deletado,
  ciclo (auto-pai ou descendente) e link cujo pai é outro link — o rodapé é de dois
  níveis (`coluna → link`) — reprovam com `400 FOOTER_VALIDATION_ERROR` + `errors[]`
  antes de `buildFooterStructure`, sem commit/PR. Sem esse guard o serializador descarta
  o filho em silêncio (`if (!parent) continue`) e o `footer.ts` publicado fica diferente
  do CMS. **Semântica de coluna oculta:** coluna com `isVisible=false` oculta também os
  links dela no arquivo publicado (o filtro tira a coluna do conjunto de destinos); o
  link visível sob coluna oculta some de propósito e o publish **não** reprova — não é
  hierarquia corrompida. Testes: `apps/api/tests/webmaster-footer-publish-hierarchy.test.ts`.
- **`navigation_menus.code` é ref de branch.** O código vira sufixo do nome da branch
  editorial (`editorial/navigation-<code>`, `editorial/footer-<code>`), então o Zod exige
  `^[a-z0-9][a-z0-9_-]{0,63}$` (`NAVIGATION_MENU_CODE_PATTERN`) — espaço, `..`, `/`,
  maiúscula ou hífen inicial devolvem `400 VALIDATION_ERROR` em vez de estourar o `git`.
- **Serialização para o site / publish via PR** (escrever `navigation.ts`,
  `SiteFooter.astro`, FAQ…) é escopo das issues **#12–#14** — este card entrega só o
  estado editorial + auditoria. A estrutura hoje ainda é roteada como payload de
  `page_revision` por `/api/drafts`; a reconciliação dos dois caminhos é dívida
  declarada de #12–#14.
- **Edição depois de publicar (achado W2 do review `webmaster-endpoints-review.md`).** Em
  `pr_open`/`published` a linha já foi enviada ao repositório do site: `PATCH`/`PUT`/`DELETE`
  de `navigation_items`, `faq_groups`/`faq_items` e do valor de `site_settings` respondem
  **`409 REVISION_LOCKED_STRUCTURE`** — sem escrever nada e com o caminho de reabertura na
  mensagem. O estado é revalidado **dentro** da transação de escrita (ADR-0010 Errata 2),
  fechando a ordem publish→save. Para voltar a editar, reabra o item pela rota de status
  (`pr_open → changes_requested`; de `published`, `archived → draft`) e publique novamente —
  o publish reusa a branch editorial e atualiza o PR. O `DELETE /settings/:key` **não** entra
  no lock: ele é a transição para `archived`, a única saída de `published` na máquina.
- **Contrato de erro:** `400 VALIDATION_ERROR` (Zod inline, `{ issues }`), `403`
  (`FORBIDDEN_ROLE` / `FORBIDDEN_TRANSITION`), `404` (`*_NOT_FOUND`), `409`
  (`*_ALREADY_EXISTS` / `*_IN_USE` / `SETTING_MANAGED_ELSEWHERE` / `SETTING_ALREADY_ARCHIVED`).
- **Testes:** `apps/api/tests/webmaster-structure.test.ts` (migração, RBAC, CRUD,
  workflow + audit, validação de `site_settings`).

---

#### Copyright auditável (Fase 3.6 / issue #52)

Fecha o achado **C11** da auditoria Squad Tech: `revisao_direitos_autorais` era um
**booleano anônimo** e a detecção de MIA era uma **regex sobre texto livre**
(`isMiaSource("…MIA")`), contornável e com falso-positivo (um conteúdo autoral que
apenas *cita* o MIA era classificável como acervo MIA).

- **Migração `0011` (`copyright_audit`)** — aditiva e idempotente — acrescenta ao
  `content_revisions`:
  - `fonte_origem TEXT CHECK (fonte_origem IN ('mia','autoral','outro'))` — origem
    canônica (`NULL` = legado ainda não classificado);
  - `obra_terceiros INTEGER NOT NULL DEFAULT 0`;
  - `copyright_reviewed_by TEXT REFERENCES users(id)` e `copyright_reviewed_at TEXT`
    — **responsável** e **data** da revisão de direitos autorais.
- **Origem declarada manda; regex só para o legado.** `resolveOrCreateSourceId`
  (`services/content-repository.ts`) usa o `fonte_origem` explícito; a heurística
  por regex permanece **apenas** quando o campo está ausente (compatibilidade de
  leitura do acervo — inclusive dos `.mdx` reais de `estudemarxismo/site`).
- **Persistência + auditoria.** O `POST`/`PATCH /api/drafts` grava `fonte_origem`,
  `obra_terceiros` e, na transição `false → true` da revisão de direitos, o
  **responsável + data** (preservados em reconfirmações; limpos ao desmarcar), com
  `audit_logs` na ação `draft.copyright_reviewed`. Helpers puros:
  `resolveCopyrightAuditFields` e `normalizeFonteOrigemCms`.
- **Atestação por papel (decisão D1 — `adr-0016` §8).** O carimbo
  `copyright_reviewed_by` é ato do **papel de publicação**: `POST`/`PATCH /api/drafts`
  respondem **`403 FORBIDDEN_COPYRIGHT_REVIEW`** quando um `escritor` tenta levar
  `revisao_direitos_autorais` de `false` para `true` (`canAttestCopyrightReview` em
  `routes/drafts.ts`). O `escritor` continua declarando origem/créditos e salvando o
  rascunho; um rascunho **já atestado** por revisor/webmaster segue editável sem
  sobrescrever o carimbo (B12). Na UI, o checkbox fica somente leitura para o autor,
  com o aviso de que a confirmação é de revisor/webmaster. Testes:
  `apps/api/tests/copyright-audit.test.ts` (matriz por papel).
- **Regras de schema (pacote `@estudemarxismo/shared`).** O enum `FONTES_ORIGEM`, o
  campo `fonte_origem`, a exigência de créditos (tradutores/transcritores) quando
  **MIA + CC BY-SA 4.0** e a regra **`obra_terceiros: true → tipo: 'guia'`** vivem no
  repositório `estudemarxismo/schemas` (**fonte única**). O CMS importa o enum
  diretamente do pacote — `apps/api/src/services/content-repository.ts` consome
  `FONTES_ORIGEM`/`FonteOrigem` de `@estudemarxismo/shared`, e `normalizeFonteOrigemCms`
  é apenas um helper fino sobre esse enum (**sem enum duplicado**). A validação de regra
  de negócio roda no servidor de publish (`validateSiteContentPayload` do pacote, via
  `serializeContentEntry`), de modo que as duas regras acima bloqueiam o PR
  automaticamente.
- **Editor de proveniência (`apps/web`).** `apps/web/src/components/TextAnalysisEditor.tsx`
  declara a origem num **select `fonte_origem`** alimentado pelo enum `FONTES_ORIGEM`;
  a heurística de MIA deixou de governar a UI — a obrigatoriedade da `fonte_url` passa
  a ser dirigida pela origem declarada (o legado sem o campo é semeado **uma vez** a
  partir da heurística, para não perder a classificação existente). Com **MIA + CC
  BY-SA 4.0**, `tradutores`/`transcritores_mia` são destacados como obrigatórios e o
  erro exibido vem do schema do shared — **nenhuma regra é reimplementada na UI**. No
  editor de **análises**, o toggle **`obra_terceiros`** trava o `tipo` em `guia`
  (o schema rejeita outro valor). Testes:
  `apps/web/tests/copyright-provenance.test.tsx`.
- **Exposição no `Draft` hidratado (backend).** `hydrateContentRevisionsAsDrafts`
  (`services/content-repository.ts`) passou a devolver, além de
  `revisao_direitos_autorais` no payload, os campos `copyrightReviewedBy` (id em
  `users`), `copyrightReviewedByName` (resolvido no `userNameMap` já montado, que
  passou a somar os ids de `copyrightReviewedBy`) e `copyrightReviewedAt` (ISO) —
  todos `null` quando o conteúdo não foi revisado. É o contrato que o editor em
  **modo leitura** consome para exibir **responsável + data**. O trio é tipado pelo
  **`DraftSchema` do pacote** (`@estudemarxismo/shared@1.4.0`) e o CMS **não mantém
  tipo local espelhando esse contrato** — `copyright-audit.test.ts` falha se um tipo
  local voltar a redeclarar campo já tipado pelo schema publicado.
- **Modo leitura (`apps/web`).** Com o contrato do `Draft` disponível,
  `TextAnalysisEditor` exibe, no bloco **Revisão de direitos autorais** da aba de
  metadados, **responsável + data** quando o rascunho está em **somente leitura**
  (`pr_open`/`published`) — `Revisado por <nome> em <data>`, reusando
  `formatReviewDate`. A renderização é **defensiva**: sem nome e sem data, ou em
  rascunho virtual (nunca persistido), o bloco não aparece; só nome ou só data
  rendem a frase parcial correspondente. Nenhuma regra de negócio na UI.
  Cobertura: `apps/web/tests/copyright-provenance.test.tsx` (presença e ausência).
- **Testes (backend/shared):** `apps/api/tests/copyright-audit.test.ts` (migração +
  CHECK, resolução de fonte dirigida pela origem, persistência do revisor/data,
  auditoria e as regras de contrato do publish via `serializeContentEntry`: MIA+CC
  BY-SA exige crédito e `obra_terceiros: true → tipo: 'guia'`) e, no pacote shared,
  `tests/content-schemas.test.ts` (regras de schema).

### Revisão Editorial (Issue #15 — Fase 3.4)

- **Thread de comentários internos do rascunho.** `review_comments` (já existente)
  sustenta a thread: `POST /api/drafts/:id/comments` cria um comentário (agora
  aceitando `parentCommentId` — respostas na thread, validado como pertencente ao
  MESMO rascunho — e `fieldPath` — ancoragem a um campo); `GET /api/drafts/:id` lista
  a thread (autor, timestamp, thread e estado de **resolução**) e
  `POST /api/drafts/:id/comments/:commentId/resolve` fecha o comentário
  (`resolvedAt`/`resolvedBy`, com auditoria `review_comment.resolved`; idempotente).
  Permissões: **leitura** para todos os papéis com acesso ao rascunho; **resolver** é
  de `revisor`/`webmaster` (qualquer comentário) ou do **autor** (os do próprio
  rascunho). A ação **"Solicitar ajustes"** reusa a máquina de estados única —
  `POST /api/drafts/:id/status` com `status: changes_requested` (+ `comment`) —,
  **sem** transição nova (ver `services/editorial-workflow.ts`, #39).
- **Diff rascunho × versão publicada (`main`).** `GET /api/drafts/:id/diff` devolve o
  diff **campo-a-campo** (`title`/`summary`/`payload.*`/`bodyMdx`) + **texto por linha**
  (LCS sobre o corpo MDX: `added`/`removed`/`unchanged`) para a aba "Comparação". A
  "versão publicada" é o **espelho local de `main`** mantido por
  `syncSiteCatalogToDatabase`: a base é o `published_revision_id` do item/página (ou,
  na ausência, a última revisão com `workflow_status = 'published'` do mesmo alvo,
  sempre ≠ do rascunho) — **não há leitura do clone do site** aqui. Sem versão
  publicada, `hasBase=false` e o diff é só de adições. Serviço puro/testável:
  `services/draft-diff.ts` (`computeLineDiff`, `buildDraftDiff`).
- **Status do PR/CI.** `hydrateContentRevisionsAsDrafts`/`hydrateWebmasterPageRevisionsAsDrafts`
  passam a devolver **`prStatus`** (`open`/`merged`/`closed`) e **`ciStatus`**
  (`unknown`/`queued`/`in_progress`/`success`/`failure`) da última `publish_requests`
  do rascunho — o card do editor exibe o estado da esteira de CI do PR. Hoje o
  `ciStatus` reflete o estado conhecido pelo CMS (`queued` ao abrir o PR → `success`
  no merge, webhook `pull_request`); ingestão ao vivo de check-runs é follow-up de
  infra (evento/permissão do GitHub App).
- **Contrato publicado (`@estudemarxismo/shared@1.4.0`).** Os campos de `ReviewComment`
  (`parentCommentId`, `fieldPath`, `resolvedAt`/`resolvedBy`/`resolvedByName`), os de
  `Draft` (`prStatus`/`ciStatus`), o par `parentCommentId`/`fieldPath` de
  `CreateReviewCommentInputSchema` e o `DraftDiffSchema` vêm do pacote **pinado em
  `apps/api`/`apps/web`** — o backend **não** declara tipo local nem valida campo
  inline: `mapReviewCommentRow` devolve `ReviewComment`, `buildDraftDiff` devolve
  `DraftDiff` e o `POST /api/drafts/:id/comments` valida thread/âncora pelo
  `CreateReviewCommentInputSchema` (só normaliza: `trim`, vazio ⇒ sem âncora,
  `fieldPath` ≤ 200). O guard `apps/api/tests/shared-contract-adoption.test.ts` falha
  se um tipo local voltar a espelhar esses contratos.
- **Testes (backend):** `apps/api/tests/editorial-review.test.ts` (thread + resolução
  com auditoria, diff campo/linha contra a base publicada e exposição de
  `prStatus`/`ciStatus`).

---

## 5. Roadmap de Execução em Fases

1. **Fase 0 — Fundação & Infraestrutura (`estudemarxismo/cms`):**
   - Criar repositório privado `estudemarxismo/cms`, setup Monorepo/App (`web` + `api` + `shared`), ESLint, Vitest, Playwright.
   - Configurar `Dockerfile` + `docker-compose.yml` + serviço `cloudflared` + política do Cloudflare Access (`admin.estudemarxismo.com.br`).
   - Configurar GitHub App da organização `estudemarxismo` com permissão de leitura/escrita apenas em `estudemarxismo/site`.
2. **Fase 1 — Auth, SQLite & Motor Git/Zod:**
   - Middleware de verificação do JWT do Cloudflare Access + tabela de usuários/papéis (`escritor`, `revisor`, `webmaster`).
   - Clone local gerenciado de `estudemarxismo/site`, leitor de coleções atuais e sincronização automática dos schemas Zod.
   - Pipeline de publicação: geração de arquivo, validação (`Zod` + `astro check`), branch, commit e abertura de PR.
3. **Fase 2 — Editores de Conteúdo & Live Preview:**
   - Dashboard editorial (meus rascunhos, fila de revisão, publicados).
   - Editores completos para `textos`, `analises`, `glossario`, `trilhas` (com construtor de quiz) e `timeline`, mais upload/compressão de imagens.
4. **Fase 3 — Painel do Webmaster & Fluxo de Revisão:**
   - Editores estruturados de **cabeçalho** (`navigation.ts` / `SiteHeader`), **rodapé** (`SiteFooter`), categorias e FAQ.
   - Tela de revisão com diff visual, comentários internos no rascunho e aprovação com 1 clique.
5. **Fase 4 — Hardening, Backups & Go-Live:**
   - Backup automático diário do SQLite na VPS (**implementado — Fase 4.1 / #16**): serviço `backup` no `docker-compose.yml` roda `scripts/backup-sqlite.mjs` (snapshot consistente via `node:sqlite`, integridade, retenção 14 diários + 4 semanais, cifra AES-256-GCM e envio S3/R2 opcionais, ping Healthchecks) no volume `cms_backups`; restore pelo `scripts/restore-sqlite.mjs`. Procedimento completo em [`docs/runbooks/backup-restore.md`](./runbooks/backup-restore.md).
   - Auditoria de segurança, testes E2E completos e treinamento com os guias já criados.

---

## 6. Pré-requisitos na VPS Oracle (para quando formos subir)

- Docker + Docker Compose instalados na VPS.
- Token do **Cloudflare Tunnel** criado em Zero Trust → Networks → Tunnels.
- **GitHub App** criado na organização `estudemarxismo` (ou Fine-grained PAT) para `estudemarxismo/site`.
