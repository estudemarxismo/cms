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
3. **Permissions** (mínimo usado pelo código):

   | Permissão | Acesso | Para quê |
   | :--- | :--- | :--- |
   | **Contents** | Read & write | clonar, criar a branch `editorial/*`, push e **deletar** a branch após merge (`apps/api/src/git/site-repo.ts:303`, `:379`). |
   | **Pull requests** | Read & write | abrir/atualizar e consultar o PR (`apps/api/src/git/github-app.ts:92`, `:147`). |
   | **Metadata** | Read (auto) | obrigatório implícito. |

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
| `SITE_REPO_PATH` | ex.: `/workspace/site` | clone local do site (`apps/api/src/index.ts:41`) |
| `SITE_REPO_REMOTE` | `https://github.com/estudemarxismo/site.git` | default (`apps/api/src/index.ts:45`) |

Gerar o base64 da chave (sem quebras de linha):

```bash
base64 -w0 < ~/Downloads/estude-marxismo-cms.<data>.private-key.pem
# copie a saída inteira para GITHUB_APP_PRIVATE_KEY_BASE64
```

> **Nunca** comite a chave nem o secret. No build Docker, o token do registry é montado como
> *secret* BuildKit e **não** entra na imagem (`Dockerfile:13`).

Depois de gravar, **redeploy/restart** para o runtime recriar o container.

---

## 3. Como saber que deu certo

```bash
# 1) O publicador está configurado? (sem 503 PUBLISHER_NOT_CONFIGURED no publish)
curl -fsS https://central.estudemarxismo.com.br/api/health | jq '.checks.repo'
#    → configured: true, e (após 1º sync/publish) cloneExists: true

# 2) O webhook está ativo? (assinatura válida ⇒ 202, não 503/401)
#    veja o teste de assinatura em §4
```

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

---

## 6. Rollback / reversão da configuração

- **App comprometido** (chave/secret vazados): **regenerar a private key** no App (invalida a
  antiga) e/ou **rotacionar o webhook secret** — siga [`rotacao-segredos.md`](./rotacao-segredos.md).
- **App revogado por engano:** reinstale na org e reconfira o **Installation ID** (muda a cada
  instalação) em `GITHUB_APP_INSTALLATION_ID`.
- **Webhook quebrado na janela:** o `sync-pr` manual mantém o fluxo funcionando enquanto se
  conserta o secret/URL.

---

## Quem chamar

| Situação | Acionar |
| :--- | :--- |
| Criar/editar/instalar o App, regenerar chave | **Dono (Pedro)** (Owner da org). |
| Variáveis no CMS, redeploy | **@infra**. |
| Publish/PR/webhook com erro de código | **@be**. |
| Secret vazado | **@infra** + [`rotacao-segredos.md`](./rotacao-segredos.md). |

**Refs deste runbook (verificadas):** `apps/api/src/git/github-app.ts:32`, `:43`, `:48`, `:61`,
`:92`, `:147`, `apps/api/src/index.ts:41`, `:45`, `:78`, `apps/api/src/app.ts:282`,
`apps/api/src/routes/webhooks.ts:45`, `:75`, `:76`, `:93`, `:113`, `:141`, `:205`,
`apps/api/src/routes/publish.ts:220`, `apps/api/src/git/site-repo.ts:303`, `:379`,
`Dockerfile:13`.
