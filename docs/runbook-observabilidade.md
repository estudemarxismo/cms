# Runbook — Observabilidade e Alertas (CMS)

**Escopo:** `estudemarxismo/cms` (API Hono + painel). Fase 4.9 / issue **#59**.
Complementa a observabilidade interna da Fase 4.6 (`#56`): log estruturado JSON,
`X-Request-Id` e boundary de erro (`apps/api/src/observability/`).

Este runbook responde: **o que é monitorado, onde chegam os alertas, como testar,
como girar credenciais, como diagnosticar e quando escalar.**

---

## 1. O que é monitorado

| Sinal | De onde vem | Como é detectado |
| :--- | :--- | :--- |
| **Queda / health ruim** | `GET /api/health` | Monitor externo (**UptimeRobot Free**, 5 min). O endpoint devolve **503** quando `db`/`wal`/`migrations` críticos falham. |
| **5xx no servidor** | boundary de erro (`observability/errors.ts`) | Ramo `isServerFault` dispara `notify({ event: 'request.error', … })`. |
| **`astro check` falhado** | rota de publicação (`routes/publish.ts`) | Após a auditoria `draft.astro_check_failed` dispara `publish.astro_check_failed`. |
| **Motor Git/GitHub fora de config** | rota de publicação | 503 `PUBLISHER_NOT_CONFIGURED` dispara `publish.publisher_not_configured` (indica env quebrado). |
| **Falha de CI** | GitHub Actions (`.github/workflows/ci.yml`) | Step final `if: failure()` faz `POST` no `ALERT_WEBHOOK_URL`. |

**Não** alertamos de propósito: erros **4xx** de validação (conteúdo/grafo), falha
ao podar branch após merge (não fatal) e o probe `/api/health` (só gera log em `debug`).
Alertar em ruído faz o dono desligar os alertas.

> **Backup** ainda não existe (Fase 4 / #16). Quando existir, monitore com
> **Healthchecks.io Free** (dead-man's switch do job), não com o poll de uptime.

---

## 2. Onde chegam os alertas

- **Canal primário:** bot de **Telegram** do dono (chat/grupo). O CMS faz `POST` em
  `https://api.telegram.org/bot<TOKEN>/sendMessage` (env `ALERT_WEBHOOK_URL`) com
  `{ chat_id, text, parse_mode: HTML, disable_web_page_preview: true }`.
- **Canal genérico:** qualquer webhook que aceite `POST` JSON — o payload estruturado
  (§ abaixo) vai no corpo junto de um campo `text` já renderizado.
- **Fallback em camadas:** (a) alertas de e-mail nativos do **UptimeRobot** (uptime) e
  do **GitHub Actions** (CI) — se o caminho do CMS quebrar, ainda chega e-mail;
  (b) o sink é *best-effort*: falha de entrega vira `logger.error('alert.delivery_failed')`
  e **nunca** bloqueia a request nem o publish.

**Payload (§2 do brief):**

```json
{
  "service": "estudemarxismo-cms",
  "level": "error",
  "event": "publish.astro_check_failed",
  "code": "ASTRO_CHECK_FAILED",
  "reqId": "…",
  "entityId": "…",
  "summary": "astro check falhou no rascunho <slug>",
  "url": "https://github.com/estudemarxismo/site/pull/<n>",
  "ts": "2026-12-16T…Z"
}
```

**Dedupe:** eventos com o mesmo `code`+`entityId` são suprimidos dentro de
`ALERT_MIN_INTERVAL_MS` (default **600000 ms = 10 min**) — evita enxurrada em loop
de erro. Sem `ALERT_WEBHOOK_URL` o sink é **no-op silencioso** (o CMS funciona normal).

---

## 3. Como testar

```bash
# 1) Health do painel (espera 200 + status "ok")
curl -fsS https://<host-do-painel>/api/health | jq .

# 2) Egress direto no canal (deve chegar mensagem no Telegram)
curl -fsS -X POST "$ALERT_WEBHOOK_URL" \
  -H 'Content-Type: application/json' \
  -d '{"text":"teste manual de alerta do CMS"}'

# 3) Egress pelo fluxo real (teste do sink, sem depender do Telegram):
#    suba a API com ALERT_WEBHOOK_URL apontando para um coletor local:
#    npx http-echo-server 8000   (ou `nc -l 8000`)
ALERT_WEBHOOK_URL=http://localhost:8000 npm run dev:api
#    force um 5xx (ex.: derrube o banco) e observe o POST no coletor + a linha
#    `alert.sent` / `alert.delivery_failed` no log JSON.
```

Testes automatizados cobrem o contrato: `apps/api/tests/alerts.test.ts` (dispara em
5xx e `astro_check`; não dispara em 4xx; dedupe suprime repetição; falha de POST não
propaga nem afeta a resposta).

---

## 4. Rotação de credenciais

1. **Token do bot (Telegram):** @BotFather → `/token` (ou `/revoke`) para o bot; copie o novo token.
2. **Atualize `ALERT_WEBHOOK_URL`** (`https://api.telegram.org/bot<TOKEN>/sendMessage`)
   no `.env` da VPS **e** em *GitHub Actions secrets* (`ALERT_WEBHOOK_URL`) do repo `cms`.
3. **`ALERT_TELEGRAM_CHAT_ID`** raramente muda; confirme em `…/getUpdates`.
4. Aplique na VPS: `docker compose up -d` (o compose lê `.env` via `env_file`).
5. Refaça o teste da §3.2 para confirmar.

---

## 5. Diagnóstico

```bash
# Log estruturado em JSON (uma linha por evento) — inclusive o componente de alerta
docker compose logs cms --since 30m | jq 'select(.component=="alert" or .msg|startswith("alert."))'

# Correlacionar uma resposta com o log pelo request id (header X-Request-Id)
docker compose logs cms | jq 'select(.reqId=="<id>")'

# Exceções não tratadas (5xx) ficam auditadas no SQLite
#   audit_logs.action = 'system.unhandled_error'  (entity_id = reqId)
```

Sinais úteis no log: `alert.sent` (entregue), `alert.suppressed` (dedupe),
`alert.delivery_failed` (não entregue após retry), `alert.channel` (boot: canal ativo).

> **Cuidado:** `/api/health` é rota pública na app, mas o **Cloudflare Access** atua
> **antes**, no hostname. Sem uma política de **Bypass** para `/api/health`, o probe
> recebe a tela de login (200/302) e o monitor reporta “up” sempre. Configure o Bypass.

---

## 6. Escalonamento e janela de manutenção

- **Fluxo:** alerta chega no Telegram do dono → dono aciona o **@infra** com o `reqId`/`event`.
- **Janela de manutenção:** antes de um deploy planejado, pause o monitor no
  **UptimeRobot** (Maintenance Window) para evitar alarme falso; o egress do CMS e o
  step de CI só alertam em falha real, então não precisam de pausa.
- **Antiflap:** o UptimeRobot já reverifica de outro datacenter antes de alertar;
  combine com o dedupe de 10 min do CMS para não receber repetição do mesmo sinal.
