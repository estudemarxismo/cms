# Runbook — Rotação de Segredos (CMS)

**Escopo:** os segredos que o CMS lê em runtime e os que vivem no GitHub (Actions / GitHub
App). Fase 6 / issue **#67**. Complementa [`github-app.md`](./github-app.md) (App) e
[`runbook-observabilidade.md`](../runbook-observabilidade.md) §4 (canal de alerta).

> **Onde cada segredo vive.** Runtime do container = **Environment Variables no painel do
> Coolify** (ou `.env` na VPS, lido por `env_file: .env` — `docker-compose.yml:24`). Segredos
> de CI = **GitHub → Settings → Secrets and variables → Actions** do repo `cms`.
> **Nunca** comite segredos; `.env*` é gitignored.

> **Não existe "COOKIE/SESSION secret" neste CMS.** Não há segredo de sessão assinado: a
> sessão é o **JWT do Cloudflare Access** validado por JWKS no servidor
> (`apps/api/src/auth/cloudflare-access.ts:24`), e o cookie de dev (`cms_dev_email`) carrega
> só o e-mail e existe **apenas em desenvolvimento** (`apps/api/src/auth/middleware.ts:21`).
> Não há, portanto, segredo a rotacionar nessa categoria.

---

## Pré-requisitos

| Item | Observação |
| :--- | :--- |
| Acesso ao painel do **Coolify** e ao **GitHub** (org/App/Secrets) | Para gravar os valores. |
| Acesso ao painel **Cloudflare Zero Trust** | Só para o `CLOUDFLARE_TUNNEL_TOKEN`. |
| Janela combinada | Alguns segredos valem em **dois lados ao mesmo tempo** — rotacione em janela de baixo uso. |
| `openssl` + `curl` | Para testar o webhook após rotacionar (`github-app.md` §4). |

---

## Matriz de segredos

| Segredo | Onde vive | Lados a atualizar | Impacto se quebrar |
| :--- | :--- | :--- | :--- |
| `GITHUB_APP_PRIVATE_KEY_BASE64` | Runtime (Coolify env / `.env`) | CMS only | Publish → `503 PUBLISHER_NOT_CONFIGURED` / falha ao autenticar no GitHub. |
| `GITHUB_WEBHOOK_SECRET` | Runtime **+** GitHub App | **Dois lados** | Webhook `401 INVALID_SIGNATURE` (secret divergente) ou `503` (ausente). |
| `ALERT_WEBHOOK_URL` (+ `ALERT_TELEGRAM_CHAT_ID`) | Runtime **+** GitHub Actions secret | **Dois lados** | Alertas operacionais/CI param de chegar (best-effort; **não** derruba o CMS). |
| `CLOUDFLARE_TUNNEL_TOKEN` | Runtime (serviço `cloudflared`) | CMS only | O túnel não sobe → painel fora do ar. |
| `CLOUDFLARE_API_TOKEN` (toggle de manutenção, #30) | Runtime (Coolify env) | CMS only | O toggle de manutenção para de funcionar (`502 CLOUDFLARE_API_ERROR`); **o site não cai** — a regra na Cloudflare segue no estado em que está. |
| `CF_ACCESS_AUD` / `CF_ACCESS_TEAM_DOMAIN` | Runtime | CMS only | `503 AUTH_MISCONFIGURED` / login quebra. |
| `NODE_AUTH_TOKEN` (registry npm privado) | **Build** (CI/Docker) + GitHub Actions | **Dois lados** | `npm install`/build com `403` no `@estudemarxismo/shared`. |
| `SHARED_PIN_GUARD_TOKEN` | GitHub Actions secret | CI only | Step do guard de pin falha. |

---

## Ordem recomendada

1. **Segredos de build/CI** primeiro (`NODE_AUTH_TOKEN`), fora da janela crítica — não afetam
   o runtime.
2. **`ALERT_WEBHOOK_URL`** (baixo risco, best-effort) antes dos críticos — garante que os
   alertas das etapas seguintes chegam.
3. **`GITHUB_APP_PRIVATE_KEY_BASE64`** — o App aceita **várias chaves**; gere a nova, suba, e
   só depois remova a antiga (sem janela quebrada).
4. **`GITHUB_WEBHOOK_SECRET`** — troca em **dois lados** na mesma janela; deliveries no
   intervalo retornam `401` (aceitável, o `sync-pr` cobre).
5. **`CLOUDFLARE_TUNNEL_TOKEN`** — recria o `cloudflared` (janela com painel offline curta).
6. **`CLOUDFLARE_API_TOKEN`** (toggle de manutenção, #30) — sem janela quebrada: o token antigo
   continua válido até você revogá-lo; crie o novo, troque no Coolify, reinicie e só então revogue o
   antigo (§6). O site **não** cai se este token falhar.

---

## 1. Rotacionar `GITHUB_APP_PRIVATE_KEY_BASE64`

1. **No GitHub:** *App → Private keys → Generate a private key* (o App mantém a antiga até você
   removê-la — aproveite para rotação sem downtime, `github-app.md` §1.7).
2. Converta a `.pem` para base64 sem quebras:

   ```bash
   base64 -w0 < nova-chave.pem
   ```

3. Atualize `GITHUB_APP_PRIVATE_KEY_BASE64` (**Environment Variables no Coolify** / `.env`) e
   **redeploy/restart**.
4. **Verifique** (§ Verificação pós-rotação): publique um rascunho de teste ou force a
   geração do token — sem `503 PUBLISHER_NOT_CONFIGURED` e PR aberto = ok.
5. **No GitHub:** *Private keys* → remova a chave antiga.

> ⚠️ **O aviso "Weak key — RSA 2048 bits" do Coolify não some com esta rotação** — toda App key é
> RSA 2048 por design do GitHub. Risco aceito e documentado em
> [`github-app.md`](./github-app.md) §7 (revisar anualmente / rotacionar se vazar, não migrar para
> Ed25519).

## 2. Rotacionar `GITHUB_WEBHOOK_SECRET`

1. Gere uma string aleatória longa (ex.: `openssl rand -hex 32`).
2. **No GitHub:** *App → General → Webhook secret* → cole o novo valor.
3. **No CMS:** atualize `GITHUB_WEBHOOK_SECRET` (Coolify env / `.env`) e redeploy — **na mesma
   janela** do passo 2.
4. **Verifique:** rode o teste de assinatura de [`github-app.md`](./github-app.md) §4 — espera
   **`202`** (assinatura válida). Se `401`, os dois lados divergiram.

> **Rollback:** reaproveite o valor antigo nos dois lados e redeploy. Como o secret é
> *fail-safe* (sem ele a rota responde `503` em vez de aceitar payload sem verificação —
> `apps/api/src/routes/webhooks.ts:76`), uma troca malsucedida **não** abre brecha de segurança,
> só interrompe o webhook.

## 3. Rotacionar `ALERT_WEBHOOK_URL` (+ `ALERT_TELEGRAM_CHAT_ID`)

1. **Telegram:** @BotFather → `/token` (ou `/revoke`) → copie o novo token; monte
   `https://api.telegram.org/bot<TOKEN>/sendMessage`.
2. Atualize `ALERT_WEBHOOK_URL` nos **dois lugares**: **Coolify env** (runtime) **e** *GitHub
   Actions secret* `ALERT_WEBHOOK_URL` (usado pelo step de falha de CI —
   `.github/workflows/ci.yml:83`).
3. Redeploy do CMS.
4. **Verifique:** `runbook-observabilidade.md` §3.2 — egress direto no canal + egress pelo
   fluxo real. Sem `ALERT_WEBHOOK_URL` o sink é **no-op silencioso** (o CMS funciona normal —
   `apps/api/src/observability/alert.ts:141`).

## 4. Rotacionar `CLOUDFLARE_TUNNEL_TOKEN`

1. **No Cloudflare:** Zero Trust → Networks → Tunnels → seu túnel → regenerar/copiar o token.
2. Atualize `CLOUDFLARE_TUNNEL_TOKEN` (Coolify env / `.env`).
3. Recrie o `cloudflared` (o compose lê a env do serviço `cloudflared` —
   `docker-compose.yml:70`): redeploy/restart pelo Coolify, ou `docker compose up -d` no host.
4. **Verifique:** o painel volta a responder no hostname e `/api/health` retorna `200`.

## 5. Rotacionar `NODE_AUTH_TOKEN` (registry) e `SHARED_PIN_GUARD_TOKEN`

1. Gere um novo **PAT (classic)** com escopo **`read:packages`** — é o único tipo de token que o
   registry npm do GitHub Packages (`npm.pkg.github.com`) aceita; *installation tokens* do GitHub
   App **não** autenticam no npm (ver [`github-app.md`](./github-app.md) §2).
2. Atualize no **GitHub Actions** (secret do repo `cms`) **e** no ambiente de **build** do
   Docker/Coolify (o `NODE_AUTH_TOKEN` é lido pelo `.npmrc` no stage `deps` —
   `Dockerfile:13`). O `CI` usa `secrets.GITHUB_TOKEN` (`permissions.packages: read` —
   `.github/workflows/ci.yml:24`).
3. **Verifique:** `npm install`/build conclui **sem `403`** e o step *Guard* do CI passa
   (`.github/workflows/ci.yml:42`).

---

## 6. Rotacionar `CLOUDFLARE_API_TOKEN` (toggle de manutenção, #30)

O token do toggle de manutenção vive **em um único lugar** (Coolify env, runtime-only) e só é usado
para ler/alternar a regra de redirect da zona. Passo a passo completo, incluindo a criação do token
no painel da Cloudflare (permissão **Zone → Dynamic URL Redirects → Edit**, zona
`estudemarxismo.com.br`) e a descoberta de `CLOUDFLARE_ZONE_ID`/`CLOUDFLARE_MAINTENANCE_RULE_ID`:
[`manutencao-site.md`](./manutencao-site.md) §2 e §4.

1. **Cloudflare:** crie um token **novo** com a mesma política (o antigo continua valendo).
2. **Coolify:** atualize `CLOUDFLARE_API_TOKEN` (runtime-only; nunca build) → **Restart**/**Redeploy**.
3. **Verifique:** `printenv` mascarado + `GET /api/webmaster/maintenance` (não pode vir
   `503 MAINTENANCE_NOT_CONFIGURED`/`502 CLOUDFLARE_API_ERROR`) — `manutencao-site.md` §2.4.
4. **Revogue o antigo** na Cloudflare e registre a data da rotação (o token tem TTL — anote o
   vencimento no card da issue).

> **Rollback:** recole o token anterior no Coolify e reinicie — ele ainda existe até o passo 4.
> Uma falha de token **não** derruba o site: a regra de manutenção permanece no estado em que está;
> só o toggle para de responder.

---

## Verificação pós-rotação (checklist)

```bash
# 1) Ainda no ar e saudável
curl -fsS https://central.estudemarxismo.com.br/api/health  | jq '{status, checks}'
# 2) Versão (commit) inalterada pelo restart
curl -fsS https://central.estudemarxismo.com.br/api/version | jq .
# 3) Webhook aceita a assinatura nova (202, não 401/503) — ver github-app.md §4
# 4) Canal de alerta entrega — ver runbook-observabilidade.md §3.2
# 5) Publish de teste abre PR (prova a chave do App) — ver github-app.md §5
# 6) Toggle de manutenção responde o estado real (não 503/502) — ver manutencao-site.md §2.4
```

- `/api/health` → `status: "ok"`; `wal.journalMode == "wal"`; `migrations.pending == []`.
- Webhook `202`; alerta chega no canal; PR de teste aberto sem `PUBLISHER_NOT_CONFIGURED`.
- No log: nenhuma linha `publisher_not_configured`/`delivery_failed`/`WEBHOOK_NOT_CONFIGURED`
  após a troca.

---

## Rollback (rotação mal-sucedida)

- **Chave do App:** mantenha a chave **antiga** no App até validar — se a nova falhar, recoloque
  o `GITHUB_APP_PRIVATE_KEY_BASE64` anterior e redeploy; só então remova a chave nova do App.
- **Webhook secret:** restaure o valor anterior dos **dois lados** e redeploy.
- **`ALERT_WEBHOOK_URL`:** restore o valor anterior (runtime + Actions) — alertas voltam.
- **Túnel:** restore o token anterior e recrie o `cloudflared`.
- **Registro geral:** um restart do CMS **não** altera o banco nem o Git — o conteúdo publicado
  permanece; a rotação afeta só credenciais.

---

## Quem chamar

| Situação | Acionar |
| :--- | :--- |
| Trocar App key/secret, gerar chave | **Dono (Pedro)** (Owner da org). |
| Env do Coolify, redeploy, túnel, VPS | **@infra**. |
| Falha de publish/webhook após rotação | **@be**. |
| Suspeita de vazamento | **@infra** + **Dono** (avaliar revogar/rotacionar imediatamente). |

**Refs deste runbook (verificadas):** `docker-compose.yml:24`, `:70`,
`apps/api/src/auth/cloudflare-access.ts:24`, `apps/api/src/auth/middleware.ts:21`,
`apps/api/src/observability/alert.ts:141`, `apps/api/src/routes/webhooks.ts:76`,
`apps/api/src/index.ts:48`, `:50`, `:100`, `Dockerfile:13`, `.github/workflows/ci.yml:24`,
`:42`, `:83`, `docs/runbook-observabilidade.md`, `docs/runbooks/manutencao-site.md` (§6).
