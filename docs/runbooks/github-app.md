# Runbook — GitHub App (CMS)

**Escopo:** o **GitHub App** que o CMS usa para clonar `estudemarxismo/site`, criar a branch
`editorial/<tipo>-<slug>`, empurrar o commit e abrir/consultar o **Pull Request** — e o
**webhook** que fecha o ciclo `pr_open → published`. Fase 6 / issue **#67**.

> O CMS fala com o GitHub **como App** (não como usuário): assina um **JWT RS256** com a chave
> privada e troca por um **installation token** de vida curta
> (`apps/api/src/git/github-app.ts:43`, `:48`, `:61`). O `owner`/`repo` são **fixos** em
> `estudemarxismo/site` (`apps/api/src/index.ts:78`).

---

## Pré-requisitos

| Item | Observação |
| :--- | :--- |
| Papel **Owner** na org `estudemarxismo` | Para criar/editar o App e instalá-lo. |
| Acesso ao painel do **Coolify** (ou SSH + `.env` na VPS) | Para gravar as variáveis do App no runtime. |
| `openssl` + `curl` + `base64` | Para gerar o base64 da chave e testar a assinatura do webhook. |
| `gh` (opcional) | Para inspecionar entregas do webhook / PRs. |

---

## 1. Criar/configurar o App

**No GitHub:** *Settings → Developer settings → GitHub Apps → New GitHub App* (na org
`estudemarxismo`).

1. **Nome e homepage:** qualquer nome interno (ex.: `estude-marxismo-cms`).
2. **Webhook:** marque **Active**.
   - **Webhook URL:** `https://central.estudemarxismo.com.br/api/webhooks/github`
     (a rota é `POST /api/webhooks/github` — `apps/api/src/app.ts:282`,
     `apps/api/src/routes/webhooks.ts:75`).
   - **Webhook secret:** uma string aleatória longa — **o mesmo valor** de
     `GITHUB_WEBHOOK_SECRET` no CMS. **Anote-o** (é o segredo do HMAC).
   - **Cloudflare Access — política de *Bypass* (obrigatória):** a rota é pública
     **na aplicação**, mas o host `central.estudemarxismo.com.br` está atrás do
     **Cloudflare Access**. Sem uma política de **Bypass** para
     `/api/webhooks/github` (como a que já existe para `/api/health`), o Access
     responde **`302`** para a tela de login e o GitHub **nunca alcança o handler**.
     Pior: a entrega aparece como **`200`** (a página de login, seguida pelo GitHub)
     — verde no painel — enquanto o CMS **não processa nada** e o rascunho fica preso
     em `pr_open` ("Em PR — aguardando merge"). Confirme com
     `curl -s -o /dev/null -w '%{http_code}\n' -X POST https://central.estudemarxismo.com.br/api/webhooks/github -d '{}'`:
     **`302` = falta o bypass**; **`401`/`503`/`202` = a rota está acessível** (o
     handler respondeu). Ver [`incidentes.md`](./incidentes.md) — "PR mesclado mas o
     CMS diz aguardando merge".
3. **Permissions** (mínimo usado pelo código):

   | Permissão | Acesso | Para quê |
   | :--- | :--- | :--- |
   | **Contents** | Read & write | clonar, criar a branch `editorial/*`, push e **deletar** a branch após merge (`apps/api/src/git/site-repo.ts:303`, `:379`). |
   | **Pull requests** | Read & write | abrir/atualizar e consultar o PR (`apps/api/src/git/github-app.ts:92`, `:147`). |
   | **Metadata** | Read (auto) | obrigatório implícito. |

   > **Menor privilégio no *mint* (achado A3):** o publicador chama
   > `POST /app/installations/:id/access_tokens` com
   > `permissions: { contents: write, pull_requests: write }`
   > (`PUBLISHER_TOKEN_PERMISSIONS` em `apps/api/src/git/github-app.ts`), então conceder
   > **mais** permissões ao App — hoje ou depois — **não** amplia o token do publish.
   > `permissions` ausente no *mint* herdaria tudo: não remova o campo.

   > **Não** é preciso conceder **Packages** ao App. O registry npm do GitHub Packages
   > (`npm.pkg.github.com`) **não autentica** *installation tokens* — o `Packages: Read-only`
   > no App **não** desbloqueia o `npm ci` do clone do site (o mint devolve 201, mas o npm
   > responde `403 Permission installation not allowed to Read organization package`). A
   > credencial do registry é um **PAT (classic) com `read:packages`** em `NODE_AUTH_TOKEN`
   > (§2). O token do App serve só à **API do GitHub** (clone/PR).

> **Sintoma de `Contents` sem *write*:** o `npm ci`/`astro check` passam, mas o **push** da
> `editorial/<slug>` falha com `remote: Write access to repository not granted.` /
> `The requested URL returned error: 403`. O publish responde **502 `PUBLISH_GIT_PUSH_DENIED`**
> com o hint (nunca um 500 genérico; contrato na §“Motor de publicação endurecido” do
> [`../arquitetura-cms.md`](../arquitetura-cms.md) e na tabela de
> [`incidentes.md`](./incidentes.md)). Ajuste **Contents = Read and write** e **aceite** a
> permissão na instalação — sem isso nenhum publish consegue abrir branch no `site`.

4. **Subscribe to events:** marque **Pull requests** (o CMS processa o evento
   `pull_request` `closed`+`merged` — `apps/api/src/routes/webhooks.ts:113`).
5. **Where can this GitHub App be installed?** → *Only on this account* (org).
6. **Create GitHub App**. Guarde o **App ID** (topo da página).
7. **Generate a private key** (`.pem`) e baixe-a. O CMS aceita a chave em **base64** — a
   conversão de PKCS#1 para PKCS#8 é feita no código (`apps/api/src/git/github-app.ts:32`).
8. **Instale** o App na org e dê acesso ao repositório **`estudemarxismo/site`**. Depois da
   instalação, copie o **Installation ID** (está na URL da página de instalação:
   `.../settings/installations/<ID>`, ou via `GET /orgs/estudemarxismo/installations`).

---

## 2. Variáveis no CMS

Grave no runtime do CMS (painel do Coolify → **Environment Variables**, ou `.env` na VPS):

| Variável | Valor | Origem |
| :--- | :--- | :--- |
| `GITHUB_APP_ID` | o **App ID** | passo 1.6 |
| `GITHUB_APP_INSTALLATION_ID` | o **Installation ID** | passo 1.8 |
| `GITHUB_APP_PRIVATE_KEY_BASE64` | a chave `.pem` em **base64** | gerar com o comando abaixo |
| `GITHUB_WEBHOOK_SECRET` | o **webhook secret** | passo 1.2 |
| `NODE_AUTH_TOKEN` | **PAT (classic)** com escopo `read:packages` | registry npm privado — **único** caminho aceito pelo npm (ver nota abaixo) |
| `SITE_REPO_PATH` | ex.: `/workspace/site` | clone local do site (`apps/api/src/index.ts:41`) |
| `SITE_REPO_REMOTE` | `https://github.com/estudemarxismo/site.git` | default (`apps/api/src/index.ts:45`) |

> **Registry npm privado (`@estudemarxismo/shared` no GitHub Packages).** O `npm ci` do
> clone do site expande `${NODE_AUTH_TOKEN}` (`.npmrc` do site) e o GitHub Packages npm
> **só** aceita **PAT (classic)** com `read:packages` — *installation tokens* do App são
> recusados (`403 Permission installation not allowed`). Logo, `Packages: Read-only` no App
> **não** substitui o PAT. Sem `NODE_AUTH_TOKEN`, o publish falha com **`503
> PUBLISH_REGISTRY_AUTH_MISSING`** (acionável). Gere o token em *Settings → Developer
> settings → Personal access tokens (classic)* e rotacione conforme
> [`rotacao-segredos.md`](./rotacao-segredos.md) §5.

Gerar o base64 da chave (sem quebras de linha) — **a chave inteira numa linha só**:

```bash
# bash / Git Bash
base64 -w0 < ~/Downloads/estude-marxismo-cms.<data>.private-key.pem
```

```powershell
# PowerShell (não há `base64 -w0`; `ReadAllBytes` lê o .pem como um blob):
[Convert]::ToBase64String([IO.File]::ReadAllBytes("$HOME\Downloads\estude-marxismo-cms.<data>.private-key.pem"))
```

> O Base64 precisa ser de **uma linha** (sem `\n`). Cole a saída inteira em
> `GITHUB_APP_PRIVATE_KEY_BASE64`. A conversão PKCS#1→PKCS#8 é feita no código
> (`apps/api/src/git/github-app.ts:32`) — não é preciso converter antes.

> **Nunca** comite a chave nem o secret. No build Docker, o token do registry é montado como
> *secret* BuildKit e **não** entra na imagem (`Dockerfile:13`).

Depois de gravar, **redeploy/restart** para o runtime recriar o container. Num deploy novo a
**ordem** é: (1) o **Build Secret `npmrc`** do Coolify precisa estar OK (senão o `docker build`
falha ao instalar `@estudemarxismo/shared`); (2) deploy; (3) o **sync no boot** clona o site
(`SYNC_ON_BOOT`, ver §3.2); (4) o catálogo aparece no painel. Se o sync de boot falhar
(credenciais ainda ausentes), clique em **Sincronizar com GitHub** no painel.

---

## 3. Como saber que deu certo

```bash
# 1) O publicador está configurado? (sem 503 PUBLISHER_NOT_CONFIGURED no publish)
curl -fsS https://central.estudemarxismo.com.br/api/health | jq '.checks.repo'
#    → configured: true, e (após 1º sync/publish) cloneExists: true

# 2) O webhook está ativo? (assinatura válida ⇒ 202, não 503/401)
#    veja o teste de assinatura em §4
```

### 3.1 Sync do clone e catálogo (hardening do incidente de 16/12)

O clone de `estudemarxismo/site` é sincronizado **no boot** (best-effort, em background) e o
catálogo do painel abre já populado. Sinais no log do container:

- `site.sync.boot_ok` com `headSha` → o clone autenticou e o acervo está pronto.
- `site.sync.boot_failed` com `reason` → falhou (credenciais/remoto); o servidor **sobe mesmo
  assim** e o painel mostra "Catálogo ainda não sincronizado".
- `site.sync.boot_skipped` → `SYNC_ON_BOOT=false` ou `SITE_REPO_PATH`/`SITE_REPO_REMOTE` ausentes.
- `site.deps.warm_ok { installed: true, credentialExercised: true }` → o `npm ci` rodou no boot
  (credencial do registry exercida).
- `site.deps.warm_skipped { installed: true, credentialExercised: false }` → deps já estavam no
  clone: o `npm ci` foi **pulado** e a credencial **não** foi exercida (o publish seguinte é
  quem a exercita — um warm "ok" aqui não provava nada sobre o registry).
- `site.deps.warm_failed { reason }` / `site.deps.install_auth_failed` → credencial do registry
  ausente/recusada; o publish responde **503 `PUBLISH_REGISTRY_AUTH_MISSING`** (ver §2).

No painel (`central.estudemarxismo.com.br`): **Sincronizar com GitHub** → toast de sucesso com o
SHA; a lista "Acervo Publicado" popula. Pela API:

```bash
# POST /api/site/sync (revisor/webmaster) → 200 { "synced": true, "headSha": "…" }
# GET  /api/site/content/textos          → 200 { "items": [ … ], "synced": true }
```

| Sintoma | Causa provável | Ação |
| :--- | :--- | :--- |
| `502 SYNC_FAILED` (mensagem de credenciais) | Faltam `INSTALLATION_ID`/`PRIVATE_KEY_BASE64` no runtime, ou installation revogada | §2 — conferir as **três** envs do App |
| `502 SYNC_FAILED` (genérico) | Rede/DNS/disco na VPS, ou remoto inacessível | Ver o stack no log pelo `reqId` |
| `GET /api/site/content/:type` → `{ "items": [], "synced": false }` | Clone ainda não existe (`/workspace/site/.git` ausente) | Clicar **Sincronizar** (ou corrigir o boot-sync) |

> **Contrato de erro:** o `500` cego anterior deixou de existir — sync falho agora é `502` com
> `{ error, message }` acionável e a stack completa **só no log** (com `reqId`), nunca na resposta.

### 3.2 Volume do clone e `SYNC_ON_BOOT`

- O `docker-compose.yml` monta o **volume nomeado `site_repo`** em `/workspace/site`: o clone
  persiste entre deploys. Não remova esse volume para "limpar"; para forçar um re-clone, apague o
  conteúdo de `/workspace/site` no container e reinicie (o boot-sync clona de novo).
- `SYNC_ON_BOOT` (`.env`): default **ligado** quando `SITE_REPO_PATH` e `SITE_REPO_REMOTE` estão
  definidos. Use `SYNC_ON_BOOT=false` para desligar (ex.: ambiente sem credenciais do App).

- No log do CMS, o boot não loga `PUBLISHER_NOT_CONFIGURED` no publish e o health `repo`
  mostra `configured: true`.
- **No GitHub:** *App → Advanced → Recent Deliveries* mostra as entregas do webhook com status.

---

## 4. Validação de assinatura (teste direto)

O CMS valida `X-Hub-Signature-256 = sha256=<hmac>` sobre o **corpo cru**, em tempo constante
(`apps/api/src/routes/webhooks.ts:45`, `:93`). Teste sem depender de um PR real:

```bash
SECRET='<GITHUB_WEBHOOK_SECRET>'
BODY='{"action":"closed","pull_request":{"number":123,"merged":true,"head":{"ref":"editorial/textos-x"}}}'

# HMAC-SHA256 do corpo cru, no formato sha256=<hex>
SIG="sha256=$(printf '%s' "$BODY" | openssl dgst -sha256 -hmac "$SECRET" | sed 's/^.* //')"

curl -s -o /dev/null -w '%{http_code}\n' -X POST \
  https://central.estudemarxismo.com.br/api/webhooks/github \
  -H 'Content-Type: application/json' \
  -H 'X-GitHub-Event: pull_request' \
  -H "X-Hub-Signature-256: $SIG" \
  --data "$BODY"
```

| Resposta | Significa |
| :--- | :--- |
| **`202`** | Assinatura **válida** e corpo aceito; o PR sintético não existe → `202 publish_request_not_found` (esperado). |
| **`503`** | `GITHUB_WEBHOOK_SECRET` **ausente** no CMS (`apps/api/src/routes/webhooks.ts:76`). |
| **`401`** | Secret **divergente** entre App e CMS (`:93`). |

---

## 5. Teste end-to-end (PR + webhook)

1. **Publish real (abre o PR):** com um `revisor`/`webmaster`, publique um rascunho —
   `POST /api/drafts/:id/publish` cria branch+commit e abre o PR
   (`apps/api/src/routes/publish.ts:220`). Alternativa pela UI, se disponível.
2. **Confirme o PR** em `estudemarxismo/site` (title `[CMS] …`) — isso prova **Contents** +
   **Pull requests** do App.
3. **Merge o PR.** O GitHub entrega o evento `pull_request` `closed`+`merged` → o CMS transita
   `pr_open → published` pela máquina de estados e **poda** a branch `editorial/*`
   (`apps/api/src/routes/webhooks.ts:141`, `:205`).
4. **Verifique:** o rascunho aparece como `published` no painel; em *Recent Deliveries* a
   entrega retorna `200`/`202`; a branch `editorial/*` foi removida.
5. **Fallback manual** (se o webhook não chegar): `POST /api/drafts/:id/sync-pr` faz a mesma
   transição consultando o PR (`apps/api/src/routes/publish.ts`).

Sinais no log: `draft.pr_merged` no `audit_log` (`source: github_webhook`); no boundary,
nada de `publisher_not_configured`.

### 5.1 Auto-merge (squash) do PR de conteúdo — site#107

O publish de **conteúdo** (`POST /api/drafts/:id/publish`, `apps/api/src/routes/publish.ts`) chama
`enableAutoMerge(pr.number, 'SQUASH')` **depois de o bookkeeping do publish estar persistido**
(`commitPublishBookkeeping` devolve `null`) e **antes do `200`** — o PR novo ou reutilizado já foi
aberto por `createPullRequest`; o cliente (`apps/api/src/git/github-app.ts`) lê o `node_id` do PR
via REST (`GET /repos/{owner}/{repo}/pulls/{n}`) e dispara a mutation GraphQL
`enablePullRequestAutoMerge(input: {pullRequestId, mergeMethod: SQUASH})` (spec
`pipeline-conteudo` §7.2, ADR-0020 §2.6 + Errata). **Ordem importa (achado M1 do parecer do
PR #232):** num 500 não-stale na transação de bookkeeping ou num 409 `STALE_DRAFT` o handler
retorna antes desse ponto — o PR fica aberto **sem** auto-merge (merge humano), nunca armado sem
linha em `publish_requests`.

- **Não-fatal por contrato.** Qualquer falha (HTTP ≠ 2xx, `errors[]` do GraphQL, PR sem `node_id`,
  erro de rede) vira `{ enabled: false, reason }`; o publish registra `publish.auto_merge_failed`
  (`warn`, com o `reason` truncado e sem token/segredo) e **segue**: resposta `200`
  (`published: true`), `prStatus: open` e o PR aberto para merge manual. Sucesso registra
  `publish.auto_merge_armed` (`info`). A resposta do publish não muda. O armamento só é
  tentado no caminho que vai responder `200` (bookkeeping já persistido).
- **Pré-requisito de implantação:** `allow_auto_merge = true` nas settings do repositório
  **`estudemarxismo/site`** (Settings → General → Pull requests → *Allow auto-merge*; conferir com
  `gh api repos/estudemarxismo/site --jq .allow_auto_merge`). Sem isso a mutation é recusada pelo
  GitHub: o publish **não** quebra, o PR apenas não arma o auto-merge (degradação graciosa, B15 da
  spec `pipeline-conteudo`).
- **Só o publish de conteúdo arma auto-merge.** As rotas `webmaster-*.ts` (PR de `src/data/*.ts` =
  código: navegação, rodapé, FAQ, categorias) **não** chamam `enableAutoMerge` — o PR de código
  continua exigindo parecer `@sec` e merge manual (R11 da spec). Guard estático + teste de rota em
  `apps/api/tests/publish-automerge.test.ts`; `createPullRequest` sozinho não chama o `/graphql`
  (`apps/api/tests/github-app.test.ts`).
- **Como desligar (rollback):**
  - **imediato, sem deploy:** desmarcar *Allow auto-merge* no repo `estudemarxismo/site`
    (`allow_auto_merge=false`) — a mutation passa a falhar (não-fatal) e os PRs novos seguem para
    merge manual; um PR já armado sai pelo *Disable auto-merge* no próprio PR (ou fechando-o);
  - **no código:** `git revert` do PR do `cms` que introduziu a chamada — o publish volta a não
    armar auto-merge.
- **Diagnóstico:** `publish.auto_merge_failed` no log (`reason` traz o HTTP e/ou o
  `errors[].message` do GraphQL); no PR do site, `autoMergeRequest.enabledAt` presente = auto-merge
  armado. O webhook de merge (`pull_request.closed`/`merged`) segue marcando `published` venha o
  merge de quem vier. Um publish que respondeu 500/409 **não** traz `publish.auto_merge_armed` nem
  `publish.auto_merge_failed` — esperado: o armamento só ocorre depois do bookkeeping.

---

## 6. Rollback / reversão da configuração

- **App comprometido** (chave/secret vazados): **regenerar a private key** no App (invalida a
  antiga) e/ou **rotacionar o webhook secret** — siga [`rotacao-segredos.md`](./rotacao-segredos.md).
- **App revogado por engano:** reinstale na org e reconfira o **Installation ID** (muda a cada
  instalação) em `GITHUB_APP_INSTALLATION_ID`.
- **Webhook quebrado na janela:** o `sync-pr` manual mantém o fluxo funcionando enquanto se
  conserta o secret/URL.
- **Auto-merge do PR de conteúdo (site#107):** desmarcar *Allow auto-merge* no `estudemarxismo/site`
  (§5.1) e/ou `git revert` do PR do `cms` que o introduziu.

---

## 7. Chave RSA 2048 e o aviso "Weak key" do Coolify — risco aceito

> **Decisão do dono (17/12/2026, card `t_834f16b9`): Opção A — aceitar e documentar.** Este
> registo existe para que o aviso não seja "corrigido" por engano numa próxima manutenção.

A chave `github-app-estudemarxismo-cms` que o Coolify marca como *Weak key — RSA 2048 bits*
**não é uma deploy key SSH**: é a **private key RSA do GitHub App** (`app_id 6224911`,
installation `193061935`) usada pelo Coolify como **fonte de clone** da aplicação do CMS e para
assinar o **JWT RS256** trocado por *installation token* (§1). A **mesma** chave vive no runtime
do CMS como `GITHUB_APP_PRIVATE_KEY_BASE64` (§2).

**Por que o aviso não é acionável (não some rotacionando):**

1. Um GitHub App exige JWT **RS256** → assinatura **RSA**; **Ed25519 não assina RS256**.
2. O Coolify **rejeita** chave de GitHub App em formato OpenSSH/Ed25519 — exige PEM
   `-----BEGIN RSA PRIVATE KEY-----`.
3. O GitHub **só emite chaves de App em RSA 2048** (geradas pelo GitHub; não há opção de 4096).

O `Rotate key` do Coolify move apenas **servidores SSH** (esta chave tem **0 servidores**) — a
própria UI diz: *"Replace the key in Git apps and applications by hand."* Para *esta* chave, o
aviso é um **falso positivo estrutural**.

**Escopo do risco (por que é aceitável):**

- A chave só assina **JWT de curta duração** (o *installation token* dura ~1 h); **não dá acesso
  SSH** nem é uma credencial de longa duração.
- Permissões mínimas, limitadas aos repositórios onde o App está instalado: **Contents** e
  **Pull requests** (Read & write) + **Metadata** (read) (§1.3).
- O único vetor é o vazamento da chave no **banco do Coolify / container da VPS / env do runtime** —
  não há exposição ao cliente final nem a terceiros.

**Rotina de higiene (obrigatória):**

- **Revisar anualmente** (ou em cada ciclo de auditoria de segredos) a chave do App em uso e sua
  exposição no Coolify/VPS.
- **Rotacionar imediatamente se houver suspeita de vazamento.** O GitHub aceita **várias chaves por
  App** → rotação **sem downtime**: App → *Credentials → Key pairs → New key*; atualizar a source
  do App no Coolify **e** `GITHUB_APP_PRIVATE_KEY_BASE64` (§2); **redeploy**; validar
  (`/api/health` → `checks.repo.configured: true` + um publish de teste que abre PR); por fim
  **remover a chave antiga**. Detalhe em [`rotacao-segredos.md`](./rotacao-segredos.md).
- ⚠️ A rotação **não elimina** o aviso "Weak key" — a nova chave também é **RSA 2048**. Só a
  migração para **deploy key SSH Ed25519** (com remoção do GitHub App do Coolify) o faria, ao custo
  do *GitHub Deployments sync* — **não escolhida** (Opção B descartada).
- **Não fazer:** trocar a chave por Ed25519 esperando eliminar o aviso — quebraria o deploy (o
  Coolify e o JWT RS256 não a aceitam).

---

## Quem chamar

| Situação | Acionar |
| :--- | :--- |
| Criar/editar/instalar o App, regenerar chave | **Dono (Pedro)** (Owner da org). |
| Variáveis no CMS, redeploy | **@infra**. |
| Publish/PR/webhook com erro de código | **@be**. |
| Secret vazado | **@infra** + [`rotacao-segredos.md`](./rotacao-segredos.md). |

**Refs deste runbook (verificadas):** `apps/api/src/git/github-app.ts:32`, `:43`, `:48`, `:61`,
`:92`, `:147`, `apps/api/src/index.ts:42`, `:45`, `:75`, `:103`, `apps/api/src/app.ts:282`,
`apps/api/src/routes/webhooks.ts:45`, `:75`, `:76`, `:93`, `:113`, `:141`, `:205`,
`apps/api/src/routes/publish.ts:220`, `apps/api/src/git/site-repo.ts:278`,
`apps/api/src/routes/site-content.ts:28`, `:107`, `:139`,
`apps/api/src/boot/sync-on-boot.ts:38`, `:66`, `docker-compose.yml:32`, `Dockerfile:13`.

---

## 8. Auto-deploy no Coolify (webhook do *App de deploy*)

> **Escopo diferente do resto deste runbook.** As seções 1–6 tratam do App que o **CMS** usa
> (`estude-marxismo-cms`, repo `estudemarxismo/site`, webhook no CMS). Esta seção trata do App
> que o **Coolify** usa, criado pelo próprio Coolify, cujo webhook aponta para o **painel
> Coolify** e cujo único trabalho é disparar o **deploy automático** do repo
> `estudemarxismo/cms` a cada push em `main`.

| Item | Valor |
| :--- | :--- |
| App do GitHub | nome `estudemarxismo-cms`, **app_id `6224911`**, installation_id `193061935` (org `estudemarxismo`) |
| Webhook URL | `https://projetos.pedropontes.com.br/webhooks/source/github/events` (painel Coolify) |
| Eventos assinados | `push`, `pull_request`, `workflow_job` |
| Permissões (não incluem Contents:write) | `contents:read`, `pull_requests:write`, `deployments:write`, `administration:read`, `actions:write`, `metadata:read` |
| Aplicação no Coolify | `estudemarxismo-cms`, uuid `gi420cyg12gm6d82vlp3fpqa`, repo `estudemarxismo/cms`, branch `main` |
| **Secret de validação** | `github_apps.webhook_secret` no banco do Coolify — **esta é a fonte de verdade** |

### 8.1 Como funciona

`POST /webhooks/source/github/events` (`app/Http/Controllers/Webhook/Github.php:394`) valida
`X-Hub-Signature-256 = sha256=<HMAC-SHA256(corpo cru, webhook_secret)>`
(`:431`–`:432`). Três detalhes que enganam o diagnóstico:

- **Assinatura inválida ⇒ HTTP `200` com corpo `Invalid signature.`** — não é `401`. O GitHub
  registra a entrega como **OK** em *Recent Deliveries* e o push **some** sem erro em lugar nenhum.
- O `webhook_secret` usado é o do **App** (`github_apps.webhook_secret`), não o do repositório.
- O secret do hook **não é legível pela API** (`GET /app/hook/config` devolve-o mascarado como
  `********`), então alinhe-o pelo valor do lado Coolify.

Evento `push` em `main` que passa na assinatura → linha em `application_deployment_queues` e
container recriado (log `webhook.deployment.queued` em `audit_events`).

### 8.2 Sintoma: "push não dispara deploy"

```bash
# (a) Coolify: saber o motivo exato da rejeição
sudo docker exec coolify-db psql -U coolify -d coolify -c \
  "select id, event, metadata->>'reason', created_at from audit_events
   where event like 'webhook.%' order by id desc limit 10;"
#    reason = invalid_signature  -> secret divergente (causa da falha de 17/12)
#    reason = github_app_not_found -> instalação/App_id não bate (header/instalação errada)

# (b) Coolify: a fila não recebe linhas em push?
sudo docker exec coolify-db psql -U coolify -d coolify -c \
  "select id, status, left(commit,10), created_at from application_deployment_queues order by id desc limit 5;"

# (c) A rota está viva? (esperado 200; 404/timeout = proxy/URL errada)
curl -s -o /dev/null -w '%{http_code}\n' -X POST \
  https://projetos.pedropontes.com.br/webhooks/source/github/events

# (d) GitHub: o *response body* das entregas (Recent Deliveries → *Response*, ou pela API do App)
#     body '[{"status":"queued","message":"Deployment queued.", ...}]' -> OK
#     body 'Invalid signature.'                                     -> secret divergente
```

### 8.3 Correção — alinhar o webhook secret

**Caminho A (recomendado, dono / UI do GitHub).** Leia o secret que o Coolify guarda e cole-o
no App no GitHub:

```bash
# 1) imprimir o secret do lado Coolify (dentro do container do Coolify)
sudo docker exec coolify php artisan tinker \
  --execute="echo App\Models\GithubApp::find(1)->webhook_secret;"
```

2) GitHub → org `estudemarxismo` → *Settings → Developer settings → GitHub Apps →
`estudemarxismo-cms` → Webhook → Secret* → cole o valor → **Save**.
3) Valide conforme §8.4.

**Caminho B (agente / sem acesso à UI).** O próprio App pode reescrever o seu hook com o JWT
RS256 (chave privada), sem UI — usado no incidente de 17/12:

```bash
# dentro do container do Coolify, com o app autenticado (JWT RS256, iss = app_id)
# PATCH https://api.github.com/app/hook/config   body {"secret": "<webhook_secret do Coolify>"}
#   -> 200; e-mail de confirmação do GitHub é enviado ao dono da org.
```

Qualquer que seja o caminho: o secret do **Coolify** permanece a fonte de verdade; não rotacione
o secret do App no GitHub sem, na mesma janela, atualizar `github_apps.webhook_secret` no Coolify
(caso contrário o auto-deploy para de novo — foi exatamente o que aconteceu em 17/12 ~01:19Z).

### 8.4 Validação

```bash
# push de prova (sem código): cria um commit vazio e empurra
git commit --allow-empty -m "chore(infra): teste de gatilho de deploy"
git push origin main

# em <=60s deve aparecer a linha na fila, e terminar:
sudo docker exec coolify-db psql -U coolify -d coolify -c \
  "select id, status, left(commit,10) from application_deployment_queues order by id desc limit 1;"
#   status: queued -> running -> finished ; e o container recriado com o novo SHA:
sudo docker ps --format '{{.Names}}' | grep gi420cyg
```

Equivalentemente, para **não** poluir o `main`: reenvie a entrega real do GitHub
(*Recent Deliveries → Redeliver*, ou `POST /app/hook/deliveries/<id>/attempts` com JWT). O GitHub
assina de novo com o secret atual e o Coolify deve enfileirar o deploy — foi assim que a correção
de 17/12 foi comprovada (deploy #72 automático, `finished` em ~55s).

### 8.5 Merge de PR: o `push` chega — mas pode **expirar** (timeout) e o deploy se perde

> **Achado do card `t_c01bb1c3` (17/12 ~15:21Z).** A hipótese "o GitHub **não** emite push no merge"
> é **falsa**. O GitHub **emite** normalmente o `push` para `main` no merge de PR. O que houve em
> 17/12 foi uma **entrega malsucedida por *timeout*** — não ausência de evento. Quem olha só o banco
> do Coolify (`audit_events`/fila) **não vê** a entrega falha, porque ela nunca chegou ao app.

**Evidência** (`GET /app/hook/deliveries` com JWT RS256 do App `estudemarxismo-cms`):

| delivered_at (Z) | evento | ref | status_code | Resultado no Coolify |
| :--- | :--- | :--- | :--: | :--- |
| 15:21:24.908 | `pull_request` closed | PR #74 | 200 | `ProcessGithubPullRequestWebhook` DONE (74,9 ms) — **não** gera deploy |
| 15:21:25.203 | `push` | `refs/heads/infra/t_0d7c6a0d-runbook-auto-deploy`, `after=000…0` (branch **deletada**) | 200 | ignorado ("Nothing to do") |
| **15:21:33.379** | **`push`** | **`refs/heads/main`** (`e7f86d9` → `be8ee28`, squash do PR #74) | **500** | **timeout — nunca chegou ao app**: sem `webhook.deployment.queued`, sem `signature_failed`, sem job `push` no log; fila parou no **#75** |

O `status` da entrega que falhou é explícito:

```text
POST https://projetos.pedropontes.com.br/webhooks/source/github/events
  giving up after 1 attempt(s): context deadline exceeded
  (Client.Timeout exceeded while awaiting headers)   # duration = 10s
```

Ou seja, o HTTPS **chegou a ser tentado**, mas o **Coolify não devolveu os headers em 10 s** (limite
do Hookshot do GitHub) — provável pico transitório de carga no container do Coolify no instante
(havia um `workflow_job` `in_progress` no mesmo segundo). O `500` é a classificação do **GitHub**;
o Coolify não registrou nada. **O GitHub *não* re-entrega webhooks automaticamente** — a entrega
fica só em *Recent Deliveries* como **Failed** e o deploy some em silêncio.

**Conclusão (card `t_c01bb1c3`): caso (b)** — o GitHub **emitiu** o `push` do merge; o Coolify **não
o processou** por *timeout* na entrega. **Não** é regra do GitHub sobre merges (caso a), nem filtro
de branch/watch (caso c).

#### 8.5.1 Diagnosticar esse modo de falha

```bash
# DENTRO do container do Coolify: lista as entregas e olha o status_code/status dos push a main
# (cripto do JWT RS256: iss = app_id, iat/exp curtos; igual ao usado em §8.3)
# GET https://api.github.com/app/hook/deliveries   (Authorization: Bearer *** do App>)
#   event=push  ref=refs/heads/main  status_code=200 body [...queued...]   -> OK
#   event=push  ref=refs/heads/main  status_code=200 body Invalid signature. -> §8.3 (secret)
#   event=push  ref=refs/heads/main  status_code=500 context deadline...    -> TIMEOUT (este caso)
```

> Como o Coolify **não** vê a entrega que expirou, o banco (`audit_events`/fila) fica **vazio** e a
> falsa leitura "o push não foi emitido" é fácil de tirar. **A fonte de verdade quando não há linha
> no Coolify é a lista de entregas do GitHub**, não o banco.

#### 8.5.2 Procedimento após **mergear** um PR (evitar deploy perdido)

1. **Confirme o deploy em ≤2 min.** Cheque a fila **e** os eventos:

   ```bash
   sudo docker exec coolify-db psql -U coolify -d coolify -c \
     "select id, status, left(commit,10), created_at from application_deployment_queues order by id desc limit 3;"
   sudo docker exec coolify-db psql -U coolify -d coolify -c \
     "select event, created_at from audit_events where event='webhook.deployment.queued' order by id desc limit 3;"
   ```

   Não apareceu linha nova correspondente ao merge? Trate como entrega perdida (passo 2).
2. **Reenvie o deploy** (qualquer uma das opções; a 1ª não polui o `main`):
   - **Redeliver pela API do App** (preferida): `POST /app/hook/deliveries/<id>/attempts` (JWT do
     App) — o GitHub **re-assina** com o secret atual e o Coolify enfileira. Ache o `<id>` da
     entrega `push` a `main` com `status_code=500`. *(equivale a *Recent Deliveries → Redeliver* na UI.)*
   - **Deploy manual** no painel Coolify → aplicação `estudemarxismo-cms` → botão **Deploy**.
   - **ou** um commit vazio: `git commit --allow-empty -m "chore(infra): retrigger deploy" && git push origin main`.

#### 8.5.3 Fix proposto (não implementado — só registro)

- A causa (timeout de 10 s do Hookshot) é **do lado do endpoint do Coolify**, transitória e **não
  configurável** pelo usuário; o GitHub não faz retry. Mitigações possíveis, de menor para maior
  esforço:
  1. **Verificação pós-merge** (humana ou em CI): após mergear, conferir a fila (§8.5.2, passo 1) e
     redelivery se necessário — resolve 100% dos casos de *timeout* isolado com custo zero.
  2. **Watchdog**: script que consulta `GET /app/hook/deliveries` e faz `POST …/attempts` para todo
     `push` a `refs/heads/main` com `status_code >= 500` nas últimas N horas.
  3. **Gate `workflow_run`**: em vez de confiar no webhook de push, disparar o deploy do Coolify
     **explicitamente** ao fim do CI verde. **Implementado no card `t_0c6a590d`** — ver §9.

> **Nota (card `t_a1c70c6d`):** se qualquer um desses caminhos **manuais** (redeliver/deploy via API)
> devolver **403**, distinga a causa pelo corpo: **HTML "Just a moment..."** = desafio da **Cloudflare**
> (use origin pin `--resolve`, §9.5.2); **JSON de ability** = token sem a permission (§9.5.1).

> **Nota (card `t_ff0133e8`):** qualquer *escopo extra* acoplado a esse deploy (como a injeção de
> metadados de versão) é **best-effort** e **nunca** pode condicionar o deploy — ver §9.5.1.

### 8.6 Rollback

O secret do webhook só afeta a assinatura das entregas, não build/dados. Para reverter, basta
reapontar o secret para o valor anterior nos dois lados. Se o auto-deploy voltar a falhar, o deploy
continua disponível **manualmente** pelo painel Coolify (botão *Deploy* da aplicação).

### 8.7 — Não use mais o webhook de `push` para deploy

> A partir de **17/12/2026 (card `t_0c6a590d`)** o caminho de deploy do CMS **mudou**: o
> **auto-deploy por push do Coolify foi DESLIGADO** (`application_settings.is_auto_deploy_enabled
> = false`) e o deploy passa a ser disparado **só após CI verde** pelo workflow
> `.github/workflows/deploy-cms.yml` (`workflow_run` → `POST` no webhook de deploy da API do
> Coolify). O que resta deste §8 vale para **diagnóstico histórico** do webhook de push (que
> **não** dispara mais deploy) e para o App do GitHub em si. Ver §9 para o fluxo atual.

---

## 9. Deploy gateado por CI verde (`workflow_run` → Coolify) — card `t_0c6a590d`

> **Decisão do dono (17/12/2026): SIM.** O deploy deixa de ser disparado pelo webhook de *push*
> (frágil: pode expirar por timeout — §8.5) e passa a ser disparado **só quando o CI fica verde em
> `main`**. Isso fecha o risco "deploy não espera CI" e o caso "merge não deploya por push
> perdido/timeout".

### 9.1 Como funciona

| Peça | Onde | O que faz |
| :--- | :--- | :--- |
| Workflow de CI | `.github/workflows/ci.yml` (`name: CI — Estude Marxismo CMS`) | Roda em push/PR a `main`. É o **gate**. |
| Workflow de deploy | `.github/workflows/deploy-cms.yml` | `on: workflow_run` do CI; `if conclusion == 'success' && event == 'push'`; roda em `main`. Passos: (1) *best-effort* (com `continue-on-error` — **nunca** condiciona o deploy) injeta `APP_VERSION`/`APP_COMMIT_SHA`/`APP_BUILT_AT` via `PATCH /api/v1/applications/<uuid>/envs/bulk`; (2) `POST` no webhook de deploy do Coolify. |
| Coolify — auto-deploy | `application_settings.is_auto_deploy_enabled = false` | **Desligado**: o push **não** enfileira mais deploy (evita deploy duplo). O webhook do GitHub App continua ativo só para PR previews/integração. |
| Coolify — API | `instance_settings.is_api_enabled = true` | Habilita a API que o workflow usa (deploy + envs). |
| Token | Secret `COOLIFY_API_TOKEN` (repo) | Token da API do Coolify, abilities `deploy`+`write`+`read`. |
| Webhook | Secret `COOLIFY_DEPLOY_WEBHOOK` (repo) | `https://projetos.pedropontes.com.br/api/v1/deploy?uuid=<uuid>&force=false`. |
| App uuid | Secret `COOLIFY_APP_UUID` (repo) | `gi420cyg12gm6d82vlp3fpqa`. |
| Origin pin | Variable `COOLIFY_ORIGIN_IP` (repo) | IP do origin do Coolify (`163.176.60.211`). Os dois `curl` do workflow usam `--resolve <host>:443:<IP>` para **bypassar o desafio da Cloudflare** que bloqueia os IPs dos runners do GitHub (ver §9.5.2). Vazia/ausente ⇒ sem a flag (comportamento antigo). |

**Secrets (nunca no repositório):** `COOLIFY_DEPLOY_WEBHOOK`, `COOLIFY_API_TOKEN`,
`COOLIFY_APP_UUID` — em *Settings → Secrets and variables → Actions*.
**Variable (não é segredo):** `COOLIFY_ORIGIN_IP` — em *Settings → Secrets and variables → Actions →
**Variables*** (ver §9.5.2; sem ela, os runners do GitHub batem na Cloudflare e levam **403 HTML**).

### 9.2 Prova de que deploya só depois do CI (push de teste)

```bash
# 1) push que só muda nada (commit vazio) em main
git commit --allow-empty -m "chore(infra): teste do gate de deploy por CI"
git push origin main

# 2) o CI roda; ANOTE o horário de término do job
gh run list -R estudemarxismo/cms --workflow "CI — Estude Marxismo CMS" --branch main --limit 3

# 3) o workflow de deploy deve disparar SÓ depois (ver o horário de início)
gh run list -R estudemarxismo/cms --workflow "Deploy — Estude Marxismo CMS (pós-CI)" --limit 3

# 4) a fila do Coolify recebe o deploy depois do CI; e o container sobe com o SHA
sudo docker exec coolify-db psql -U coolify -d coolify -c \
  "select id, status, left(commit,10), created_at from application_deployment_queues order by id desc limit 3;"
curl -fsS https://central.estudemarxismo.com.br/api/version | jq .
```

Ordem esperada: **fim do CI ≤ início do deploy ≤ ~2 min**. O deploy **nunca** começa antes do CI
terminar verde.

### 9.3 Fallback (se o workflow não disparar — ex.: API do Coolify fora do ar)

1. Verifique a fila (§9.2, passo 4) e os runs do workflow de deploy no GitHub (*Actions*).
2. Se o workflow falhou por indisponibilidade da API do Coolify: **botão *Deploy* manual** no painel
   do Coolify → aplicação `estudemarxismo-cms`. É o caminho garantido.
3. Opcional (linha de comando):

   ```bash
   curl -fsS -X POST "https://projetos.pedropontes.com.br/api/v1/deploy?uuid=gi420cyg12gm6d82vlp3fpqa&force=false" \
     -H "Authorization: Bearer $COOLIFY_API_TOKEN"
   ```

4. **Não** reative o auto-deploy por push para "contornar": isso reintroduz o deploy duplo e o risco
   do §8.5 (deploy antes do CI / push perdido).

### 9.4 Reverter o gate (voltar ao webhook de push)

Reativar `is_auto_deploy_enabled` no painel (aplicação → *General* → *Automatic Deployment*) e/ou
remover/desabilitar `.github/workflows/deploy-cms.yml`. O token da API pode ser revogado em
*Keys & Tokens → API Tokens*. A `is_api_enabled` pode voltar a `false` se nenhum outro consumidor
usar a API.

### 9.5 Metadados de versão (`APP_VERSION`/`APP_COMMIT_SHA`/`APP_BUILT_AT`)

Antes: envs nunca existiam no Coolify → o rodapé (`/api/version`) mostrava `commit`/`builtAt` = `null`.
Agora o workflow as injeta (`is_buildtime=true`) antes do deploy, lendo a versão do `package.json`
e o SHA do `workflow_run`. Alternativa nativa do Coolify para o SHA (sem API): definir
`APP_COMMIT_SHA=$SOURCE_COMMIT` com *Build time = Available during build* e
`include_source_commit_in_build=true` — ver [`deploy-rollback.md`](./deploy-rollback.md) §1.2.

#### 9.5.1 Best-effort de verdade — o metadata **nunca** condiciona o deploy (card `t_ff0133e8`)

> **Incidente (17/12/2026 16:55Z, run `50107127423`).** O step "Injetar metadados de versão no app"
> respondeu `HTTP 403` no `PATCH /applications/<uuid>/envs/bulk`; como estava sob `set -euo pipefail`
> **sem** `continue-on-error`, o `curl -f` (exit 22) **derrubou o job** e o step seguinte
> ("Disparar deploy") ficou **`skipped`** — o deploy **não rodou**. A ordenação CI→deploy funcionou;
> o metadata, que é *acessório*, matou o gate na porta.

**Correção aplicada:** o step de metadados agora é **best-effort de verdade**:

- `continue-on-error: true` no step (cinto e suspensório — qualquer exceção inesperada não falha o job);
- o script **não** usa mais `curl -f` nem `set -e`: captura o código HTTP e o **corpo** da resposta e,
  em qualquer código ≠ `200/201`, emite `::warning::` e faz `exit 0` (o corpo é impresso, o que torna o
  403 auditável na próxima run);
- sem `COOLIFY_API_TOKEN`/`COOLIFY_APP_UUID`: `::warning::` e `exit 0` (o deploy segue).
- O step "Disparar deploy" **não depende** do resultado do metadata — é o que garante que o deploy
  nunca fica `skipped` por causa do rodapé.

**Diagnóstico do 403 — há DUAS causas distintas; distinga pelo corpo/`Content-Type` da resposta.**

| Sinal | Causa real | Correção |
| :--- | :--- | :--- |
| `<!DOCTYPE html>…<title>Just a moment...</title>` (`Content-Type: text/html`) | **Desafio da Cloudflare** na borda. `projetos.pedropontes.com.br` é *proxied* (IPs 104.21.41.79 / 172.67.162.126) e a Cloudflare desafia os **IPs dos runners do GitHub** (ranges Azure). A requisição **nunca chega** à API: o `last_used_at` do token **não avança**. O **User-Agent não importa** (`curl`, Chrome ou `GitHubActions` — todos são desafiados). | **Origin pin com `curl --resolve`** — ver §9.5.2 (implementado no workflow via `vars.COOLIFY_ORIGIN_IP`). TLS permanece válido. |
| JSON `{"message":"Missing required permissions: write"}` (ou `"Unauthenticated."` em versões mais antigas) com **HTTP 403** | Middleware `ApiAbility` do Coolify recusando uma **ability** ausente no token. | *Coolify → Keys & Tokens → API Tokens*: editar o **mesmo** token e marcar a ability **`write`** (não é preciso recriar o secret; editar permissões **não muda** o valor do token). |
| JSON `{"message":"Unauthenticated."}` / `"Invalid token."` com **HTTP 401** | Token **inválido/ausente**. | Corrigir o secret `COOLIFY_API_TOKEN`. |

> **Como distinguir de fora (reprodução):** um token *bogus* devolve **401 JSON `{"message":"Unauthenticated."}`** quando a requisição **passa** pela borda (ex.: IP residencial, ou o próprio `vps-oracle`) — isso prova que a API está viva. Se o **mesmo** request vindo de um runner do GitHub devolve **403 com HTML**, o bloqueio é a Cloudflare, **não** o token.

**Incidente que provou o diagnóstico (card `t_a1c70c6d`, 17/12/2026 17:17Z, run `50111795835`).** No run de deploy pós-CI do SHA `ea38149`, o step "Injetar metadados … best-effort" passou (success + `::warning::` — a correção do `t_ff0133e8` funcionou), mas o step **"Disparar deploy no Coolify"** — que nunca antes havia executado — falhou com `curl: (22) … error: 403`, e o corpo era o **HTML "Just a moment..."** da Cloudflare. Provas de que **não** era ability do token: o token `estudemarxismo-cms-ci-deploy` (id 7) já tinha `["deploy","write","read"]` e seu `last_used_at` **não avançou** (as chamadas de 17:17Z nunca chegaram à API).

**Origem no Coolify (caso *ability*):** `app/Http/Middleware/ApiAbility.php` → `403` com `"Missing required permissions: <abilities>"`; documentação: <https://coolify.io/docs/api/permissions>.

#### 9.5.2 Bypass da Cloudflare no caminho runner→API — origin pin com `--resolve` (card `t_a1c70c6d`)

Os IPs dos runners do GitHub são desafiados pela Cloudflare, então **não** há como o workflow alcançar a API pelo hostname público. A solução adotada (decisão do dono) é **não mexer no WAF** e sim **pinar o IP do origin** mantendo TLS:

- Repository **variable** `COOLIFY_ORIGIN_IP` = `163.176.60.211` (Settings → Secrets and variables → Actions → **Variables**; **não** é secret — é só um IP).
- Nos dois `curl` do `.github/workflows/deploy-cms.yml` o host é derivado da URL e a flag é adicionada **só** quando a variable existe:

  ```bash
  RESOLVE_ARGS=()
  if [ -n "${COOLIFY_ORIGIN_IP:-}" ]; then
    HOST="$(printf '%s' "$URL" | sed -E 's#^https?://([^/]+).*#\1#')"
    RESOLVE_ARGS=(--resolve "${HOST}:443:${COOLIFY_ORIGIN_IP}")
  fi
  curl -fsS "${RESOLVE_ARGS[@]}" ... "$URL"
  ```

  Variable **vazia/ausente** ⇒ nenhuma flag é adicionada ⇒ comportamento antigo (nada quebra).

- O TLS **continua verificado**: o `curl --resolve` só troca o IP de destino; o SNI/Host header seguem sendo `projetos.pedropontes.com.br`, e o Traefik do Coolify serve o painel com cert **Let's Encrypt** `CN=projetos.pedropontes.com.br`.
- Verificação manual (de qualquer host, inclusive com a Cloudflare bloqueando o UA/IP):

  ```bash
  curl -sS -o /dev/null -w 'code=%{http_code} ssl_verify=%{ssl_verify_result}\n' \
    --resolve projetos.pedropontes.com.br:443:163.176.60.211 \
    https://projetos.pedropontes.com.br/api/v1/applications \
    -H 'Authorization: Bearer <TOKEN>'
  # esperado: code=401 com token bogus (a API responde), ssl_verify=0 (TLS ok)
  ```

- **Alternativa** (não adotada): criar no WAF da Cloudflare uma regra *Skip* (managed challenge/bot) para `projetos.pedropontes.com.br/api/v1/*`. É ação manual do dono, no painel da Cloudflare — evitada por ser cara e frágil.

- Se o IP do origin mudar (ex.: recriação da VPS), **atualize a variable** `COOLIFY_ORIGIN_IP` (não há necessidade de commit).
