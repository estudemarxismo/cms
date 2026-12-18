# Runbook — Modo Manutenção do portal (Cloudflare ↔ CMS)

**Escopo:** ligar/desligar a página [`/manutencao/`](https://estudemarxismo.com.br/manutencao/) do site
público **sem rebuild**, pelo painel do CMS (Área do Webmaster) — issue **#30**.
Complementa [`rotacao-segredos.md`](./rotacao-segredos.md) §6 (rotação do token) e o procedimento
manual do repo do site (`site/docs/DEPLOY_CLOUDFLARE.md` §3).

> **O que o toggle faz (e o que ele NÃO faz).** Ele alterna **apenas o campo `enabled`** da regra de
> *Single Redirect* que vive no *entrypoint* da fase `http_request_dynamic_redirect` da zona
> `estudemarxismo.com.br`, via **Cloudflare Rulesets API**. Como a CF **não faz patch parcial** — o
> `PATCH …/rules/{rule_id}` **substitui a definição inteira** da regra —, o corpo enviado é a
> definição **completa** lida do *entrypoint* (`expression`, `action`, `action_parameters`,
> `description`, `ref`…) com **apenas** `enabled` trocado; nada é normalizado nem reordenado.
> O efeito na borda é imediato (~1 s) e nada é publicado/reconstruído. O CMS **lê o estado real** da
> Cloudflare a cada leitura (não confia em espelho local) e a fonte de verdade é sempre a regra na
> Cloudflare.

> **Disponibilidade.** O toggle entra em produção com a entrega da issue **#30** (API `@be` +
> UI `@fe`). Enquanto ela não estiver no ar, `GET`/`POST /api/webmaster/maintenance*` respondem
> `404` e o caminho é o **manual** (§3.2). O modo manutenção em si **independe** do CMS: a regra já
> existe na Cloudflare e pode ser alternada pelo painel.

---

## 1. Como funciona (mapa)

| Peça | Papel |
| :--- | :--- |
| Regra *Single Redirect* na Cloudflare (fase `http_request_dynamic_redirect`) | Redireciona `estudemarxismo.com.br` e `www.` para `/manutencao/` (`302`). Exclui os subdomínios administrativos (`central.`), `/fonts/`, `/_astro/`, `/brand/`, `/favicon.svg`. É a **única** fonte de verdade do estado. |
| `apps/api/src/services/cloudflare-maintenance.ts` | Cliente da Rulesets API: `GET …/phases/http_request_dynamic_redirect/entrypoint` (lê `enabled` real) + `PATCH …/rulesets/{ruleset_id}/rules/{rule_id}` com a **definição completa** da regra (`expression`/`action`/`action_parameters` intactos) e só `enabled` trocado — a CF **não** faz patch parcial. Timeout de 10 s; mensagens da Cloudflare passam por `redactSecrets` (o token **nunca** vai para log/resposta). |
| `GET /api/webmaster/maintenance` | `200 { enabled, ruleId, updatedAt, configured: true }` · `200 { enabled: null, configured: false }` sem as envs · `502 CLOUDFLARE_API_ERROR` em falha da CF. Qualquer papel autenticado pode ler. |
| `POST /api/webmaster/maintenance/toggle` | Corpo `{ "enabled": true \| false, "confirm": true }`. **Somente `webmaster`** (escritor/revisor → `403 FORBIDDEN_ROLE`; anônimo → `401`). Responde o estado novo. Idempotente: pedir o estado atual devolve `changed: false` sem chamar a CF. |
| `site_settings` (grupo `maintenance`) + `audit_logs` | Espelho local (`maintenance.enabled`) e trilha `maintenance.toggled` com `{ ruleId, from, to, changed }` (quem/quando). O espelho é **informativo** — quem manda é a Cloudflare. |
| Área do Webmaster (UI) | Toggle com confirmação explícita e indicador de "manutenção ativa". |
| `GET /api/maintenance/state` | Endpoint **público** (sem auth) que a página estática `/manutencao/` do portal consulta para saber se o site já voltou: `200 { enabled: true\|false, configured: true }`, `{ enabled: null, configured: false }` sem as envs, `{ enabled: null, configured: true, error: "cf_unreachable" }` em falha da CF (fail-open). `Cache-Control: 15 s` + CORS `*` (o portal é cross-origin). **Precisa de public path (*Bypass*) no Cloudflare Access**, como `/api/health` — sem ele o Access responde `302` e o redirect nunca acontece (issue #30-follow). |

### Variáveis de ambiente (runtime-only, app `estudemarxismo-cms` no Coolify)

| Variável | O que é | Quem preenche |
| :--- | :--- | :--- |
| `CLOUDFLARE_API_TOKEN` | Token de API da Cloudflare, escopo **Zone → Dynamic URL Redirects → Edit**, restrito à zona `estudemarxismo.com.br`. **Segredo.** | **Dono** (cria) → cola **direto no Coolify** |
| `CLOUDFLARE_ZONE_ID` | ID da zona `estudemarxismo.com.br` (32 hex). | `@infra` (§2.2) |
| `CLOUDFLARE_MAINTENANCE_RULE_ID` | ID da regra de manutenção dentro do *entrypoint* da fase. | `@infra` (§2.2) |

> As três são lidas **em runtime, a cada requisição** (não no boot): sem elas o CMS **não** quebra —
> o `GET` responde `configured: false` e o `POST` responde `503 MAINTENANCE_NOT_CONFIGURED` com um
> `hint` listando exatamente as variáveis que faltam. Ainda assim, elas só chegam ao container depois
> de um **restart/redeploy** (§2.3).

---

## 2. Configuração inicial (uma vez)

### 2.1 Criar o token na Cloudflare — **ação do dono**

> ⚠️ **Nunca** cole o token no chat, em issue, em card ou em documento. Ele vai **direto** para o
> campo de Environment Variables do Coolify (§2.3). Se ele aparecer em algum lugar indevido,
> **revogue** e crie outro.

1. Entre em <https://dash.cloudflare.com/> → clique no **ícone do perfil** (canto superior direito)
   → **My Profile** (Meu perfil) → **API Tokens** (Tokens de API).
   *(Caminho alternativo, se o menu tiver mudado: **Manage Account → Account API tokens**.)*
2. **Create Token** (Criar token) → **Create Custom Token** (Criar token personalizado) → **Get started**.
3. **Token name:** `estudemarxismo — toggle manutenção (CMS)`.
4. **Permissions** (política de **Zone** — "Start with a Zone policy"):
   - **Zone** → **Dynamic URL Redirects** → **Edit**.
     *(O mesmo permission group também aparece como **Single Redirect** em UIs/docs mais antigos; o
     rótulo do dropdown muda, a permissão é a mesma: escrita em *zone-level Single Redirects*.)*
   - Fallback aceito pela API: **Zone → Transform Rules → Edit** (`Zone Transform Rules Write`).
   - ⚠️ Tem de ser **Edit** (não **Read**): `Read` lê o estado, mas o `PATCH` do toggle falha com `403`.
5. **Zone Resources:** **Include** → **Specific zone** → `estudemarxismo.com.br`.
   *(Não use "All zones" — o token não deve alcançar outra zona.)*
6. **TTL:** recomendado **1 year** (anote a data de expiração em §4 e no card) — **No expiration**
   também funciona; o que não pode é ninguém saber quando ele expira.
   *Opcional (endurecimento):* **Client IP Address Filtering** com o IP da VPS
   (`163.176.60.211`) — só faça se aceitar que uma troca de IP da VPS derruba o toggle com `403`.
7. **Continue to summary** → **Create Token** → **copie o valor agora** (ele aparece **uma única
   vez**; o formato novo começa com `cfut_`).
8. Vá para §2.3 e cole o valor direto no Coolify. Não guarde o token em arquivo local.

### 2.2 Descobrir `CLOUDFLARE_ZONE_ID` e `CLOUDFLARE_MAINTENANCE_RULE_ID`

**Opção A — API (recomendada; nunca imprime o token).** Rode em qualquer máquina com `curl` + `jq`
(ex.: a própria VPS):

```bash
read -rsp 'Cole o CLOUDFLARE_API_TOKEN: ' CLOUDFLARE_API_TOKEN; echo

# ZONE_ID da zona
ZONE_ID=$(curl -s -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" \
  'https://api.cloudflare.com/client/v4/zones?name=estudemarxismo.com.br' | jq -r '.result[0].id')
echo "CLOUDFLARE_ZONE_ID=$ZONE_ID"

# Ruleset de entrada da fase + regras (identifique a que aponta para /manutencao/)
curl -s -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" \
  "https://api.cloudflare.com/client/v4/zones/$ZONE_ID/rulesets/phases/http_request_dynamic_redirect/entrypoint" \
  | jq '{ruleset_id: .result.id, rules: [.result.rules[] | {id, description, enabled,
      expression, target: .action_parameters.from_value.target_url}]}'

unset CLOUDFLARE_API_TOKEN   # não deixe o token na sessão do shell
```

A regra de manutenção é a que tem `target_url` = `https://estudemarxismo.com.br/manutencao/` e cuja
`expression` **exclui** `central.` (o subdomínio do CMS continua acessível durante a manutenção).
O valor do campo `id` dessa regra é o `CLOUDFLARE_MAINTENANCE_RULE_ID`. **Se houver mais de uma
regra que gera `302 /manutencao/`, pare e trate como incidente** (§6, primeira linha) antes de
configurar o toggle — o CMS alterna **uma só** e a outra continuaria redirecionando.

**Opção B — painel (sem API).**

- `CLOUDFLARE_ZONE_ID`: `estudemarxismo.com.br` → **Overview** → barra lateral direita → **Zone ID** (copiar).
- `CLOUDFLARE_MAINTENANCE_RULE_ID`: **Rules → Redirect Rules** (Regras → Regras de redirecionamento)
  → abra a regra `Modo Manutenção`; a URL de edição costuma trazer o ID no caminho
  (`…/rules/redirect-rules/<RULE_ID>/edit`). Se não aparecer, use a Opção A.

### 2.3 Gravar as três envs no Coolify

1. Coolify → projeto/ambiente do CMS → aplicação **`estudemarxismo-cms`** → **Environment Variables**.
2. **Add** e preencha, uma a uma:

   | Name | Value | Build time | Runtime |
   | :--- | :--- | :--- | :--- |
   | `CLOUDFLARE_API_TOKEN` | *(token criado em §2.1 — cole direto aqui)* | **Not available during build** | **Available in the container** |
   | `CLOUDFLARE_ZONE_ID` | *(§2.2)* | **Not available during build** | **Available in the container** |
   | `CLOUDFLARE_MAINTENANCE_RULE_ID` | *(§2.2)* | **Not available during build** | **Available in the container** |

   > **Por que runtime-only.** O token é segredo e o CMS só o lê depois do boot: marcá-lo como
   > *build* o embutiria nas camadas da imagem (vaza para qualquer um com acesso à imagem). Se a UI
   > oferecer marcar a variável como **secret** (cadeado), marque.
3. **Save** (Salvar). Salvar **não** basta: as variáveis só entram no container quando o Coolify o
   recria — clique em **Restart** (mudança só de runtime) ou **Redeploy** (app construído por
   Dockerfile pode exigir rebuild; qualquer um dos dois serve, o deploy de `main` é o caminho normal).
4. Valide por leitura, mascarado (§2.4).

### 2.4 Validar (por leitura; valores mascarados)

```bash
# No host (VPS): o container do CMS é o do app estudemarxismo-cms
C=$(sudo docker ps --format '{{.Names}}' | grep '^gi420cyg12gm6d82vlp3fpqa' | head -1)
sudo docker exec "$C" printenv | grep -E '^CLOUDFLARE_' \
  | awk -F= '{printf "%s=<masked:%d chars>\n", $1, length($2)}'
```

Esperado: as **três** chaves listadas, com valor **não vazio** (nunca imprima o valor). Depois:

```bash
curl -fsS https://central.estudemarxismo.com.br/api/health | jq '{status, checks}'
```

No painel (Área do Webmaster), o indicador de manutenção deve mostrar o **estado real** do site
(se estiver `503 MAINTENANCE_NOT_CONFIGURED`, alguma das três não chegou ao container — repita §2.3).

---

## 3. Operação diária

### 3.1 Pelo CMS (recomendado)

1. `central.estudemarxismo.com.br` → **Área do Webmaster** → controle **Modo Manutenção**.
2. Confirme a ação no diálogo (o toggle exige confirmação explícita; só `webmaster` pode acionar).
3. O indicador muda e o estado exibido é o lido da Cloudflare. A trilha fica em `audit_logs`
   (`maintenance.toggled`, com `from`/`to`).

### 3.2 Manual na Cloudflare (fallback — painel)

1. `estudemarxismo.com.br` → **Rules → Redirect Rules** → regra `Modo Manutenção` → **switch** da
   regra (efeito em ~1 s, sem rebuild).
2. Alternativa por API (mesmo efeito do toggle) — **o corpo tem de ser a regra inteira**:

   ```bash
   # 1) lê a regra do entrypoint e monta o corpo COMPLETO (sem os campos read-only)
   RULE=$(curl -s -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" \
     "https://api.cloudflare.com/client/v4/zones/$ZONE_ID/rulesets/phases/http_request_dynamic_redirect/entrypoint" \
     | jq -c --arg id "$RULE_ID" '.result.rules[] | select(.id == $id) | del(.id, .version, .last_updated, .position)')

   # 2) PATCH com a definição inteira, trocando SÓ enabled
   curl -s -X PATCH -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" \
     -H 'Content-Type: application/json' \
     "https://api.cloudflare.com/client/v4/zones/$ZONE_ID/rulesets/$RULESET_ID/rules/$RULE_ID" \
     --data "$(printf '%s' "$RULE" | jq -c '.enabled = true')" | jq '.result.enabled'
   ```

   ⚠️ **A CF não faz patch parcial:** `PATCH …/rules/{rule_id}` **substitui a definição
   inteira** — `--data '{"enabled": true}'` **apaga** `expression`/`action`/`action_parameters`
   (a CF recusa o corpo e a regra fica como estava; se passar, o site inteiro — inclusive
   `central.` — passa a redirecionar). Sempre mande a regra completa. E **nunca** use `PUT`
   no ruleset inteiro: ele reescreve **todas** as regras da fase.

### 3.3 Verificar que o estado é o esperado

```bash
# Site público: 302 → /manutencao/ (manutenção LIGADA) ou 200 (DESLIGADA)
curl -sI https://estudemarxismo.com.br/ | sed -n '1p;/^location/Ip'
# O painel NUNCA deve ser redirecionado (a expressão exclui central.)
curl -s -o /dev/null -w 'central: %{http_code}\n' https://central.estudemarxismo.com.br/api/health
```

- **Ligada:** `HTTP/2 302` + `location: https://estudemarxismo.com.br/manutencao/`.
- **Desligada:** `HTTP/2 200` e `central: 200` nos dois casos.
- Cache do navegador pode segurar o `302`: teste com `curl` (acima) ou aba anônima, não com o
  navegador já aberto.

---

## 4. Rotação do token (e expiração)

### 4.1 Token em uso (registro — atualize aqui a cada rotação)

| Campo | Valor |
| :--- | :--- |
| Nome no painel da Cloudflare | `cms-maintenance-toggle` |
| Escopo | **Zone** → *Dynamic URL Redirects* → **Edit**, zona `estudemarxismo.com.br` |
| Criado em | 18/12/2026 (pelo dono, §2.1) |
| **Expira em** | **18/12/2027** (TTL 1 ano) |
| Onde vive | Coolify env `CLOUDFLARE_API_TOKEN` (runtime-only) — em nenhum outro lugar |
| Rotação registrada | *(vazio — preencha data + quem no próximo giro)* |

Rotacione **antes** do vencimento anotado em §4.1 e imediatamente se houver suspeita de vazamento.
O token só existe em **um** lugar (Coolify env), o que torna a rotação de janela única:

1. **Cloudflare:** crie um token **novo** com exatamente a mesma política de §2.1 (o antigo continua
   valendo — não há janela quebrada). Só depois de validar, **Delete** o antigo em *API Tokens*.
2. **Coolify:** atualize `CLOUDFLARE_API_TOKEN` (mesmas flags runtime-only) → **Restart**/**Redeploy**.
3. **Valide:** §2.4 (printenv mascarado) + ligue/desligue o toggle uma vez, ou use §3.3 para conferir
   o efeito na borda.
4. **Revogue o antigo** na Cloudflare e registre a rotação (data + quem) no card da issue.
5. **Rollback:** se o token novo falhar, recole o antigo no Coolify e faça Restart (ele ainda existe
   até o passo 4). Falha de token **não** afeta o site: a regra permanece no estado em que está; só o
   toggle para de funcionar (`502 CLOUDFLARE_API_ERROR`).

> Detalhes de política de segredos do CMS (onde cada segredo vive, ordem de rotação, quem chamar):
> [`rotacao-segredos.md`](./rotacao-segredos.md) §6.

---

## 5. Se a API da Cloudflare mudar

O que pode mudar sem aviso: o **nome do permission group** no dropdown (já mudou de *Single Redirect*
para *Dynamic URL Redirects*), o **path/`phase`** do ruleset, e o formato de `enabled` na resposta.
Como diagnosticar e corrigir:

1. **Erro `403` / `cfCode 9109` (invalid token) ou mensagem de permissão** → o permission group do
   token não cobre mais a operação: crie um token novo com a permissão vigente e repita §4.
2. **`404` no `GET` do *entrypoint*** → a fase mudou de nome: confira a doc de *Single Redirects*
   (`https://developers.cloudflare.com/rules/url-forwarding/single-redirects/`) e atualize
   `fetchEntrypoint` em `apps/api/src/services/cloudflare-maintenance.ts`.
3. **Regra não encontrada** (`Regra de manutenção (<id>) não encontrada…`) → o `rule_id` mudou (a
   regra foi recriada no painel): redescubra em §2.2 e atualize `CLOUDFLARE_MAINTENANCE_RULE_ID`.
4. **Mensagem da Cloudflare no log** — o serviço emite `maintenance.cloudflare_api_error` com
   `status`/`cfCode`/`cfMessage` (e `maintenance.cloudflare_request_failed` em rede/timeout), sempre
   **sem** o token. Use o `cfCode` para achar a causa na doc oficial:
   - permissões: <https://developers.cloudflare.com/fundamentals/api/reference/permissions/>
   - criar token: <https://developers.cloudflare.com/fundamentals/api/get-started/create-token/>
   - redirects via API: <https://developers.cloudflare.com/rules/url-forwarding/single-redirects/create-api/>
   - atualizar uma regra: <https://developers.cloudflare.com/ruleset-engine/rulesets-api/update-rule/>
5. **Nunca** "conserte" migrando para `PUT /zones/{zone}/rulesets/{ruleset_id}` (sobrescreve
   **todas** as regras da fase) nem para **Page Rules** (legado) nem para um Worker. O contrato do
   CMS é ler o *entrypoint* e reenviar a regra **completa** com só `enabled` alterado — a CF **não**
   faz patch parcial (um `PATCH` só com `enabled` apaga `expression`/`action_parameters`; sintoma:
   `502 CLOUDFLARE_API_ERROR` e manutenção que não muda — foi o P0 do #30, corrigido em 18/12).

---

## 6. Sintomas → diagnóstico → ação

| Sintoma | Diagnóstico | Ação |
| :--- | :--- | :--- |
| **Site inteiro em `302 → /manutencao/` sem nenhum deploy** | A regra está `enabled: true`. Já aconteceu de a regra **reativar sozinha** (2× em 17/12, sem mudança de código — ver §7): ou o switch foi acionado, ou há uma **segunda** regra/duplicata gerando o mesmo redirect. | Confira o estado com §2.2 (opção A) e quantas regras geram `302 /manutencao/`. Se houver duplicata, **desabilite a redundante** e registre. Com o toggle configurado, desligue pelo CMS (§3.1). |
| **`503 MAINTENANCE_NOT_CONFIGURED`** no `GET`/`POST` | Falta uma (ou mais) das três envs **no container** (não no Coolify). O `hint` da resposta lista quais. | §2.3 (gravar) + **Restart**; valide com §2.4. |
| **`502 CLOUDFLARE_API_ERROR`** ao ler/alternar | A CF recusou: token sem permissão/revogado/expirado, `ZONE_ID` de outra zona, ou `RULE_ID` inexistente. O `cfCode`/`message` vêm na resposta e no log (`maintenance.cloudflare_api_error`). | §5 (passos 1–3). O site **não** é afetado. |
| **`403 FORBIDDEN_ROLE`** no toggle | O usuário não é `webmaster`. | Peça a um `webmaster` para acionar (RBAC por papel, não por tela). |
| **Estado no CMS ≠ estado do site** | Cache do navegador; ou o espelho `site_settings` está velho (o CMS lê a CF, o espelho é só informativo). | Recarregue a tela; confirme na borda com §3.3. Divergência real de leitura = §5. |
| **`central.` também redireciona para `/manutencao/`** | A `expression` da regra perdeu a exclusão do subdomínio (edição manual/`PUT`). | Corrija a `expression` no painel da Cloudflare (regra `Modo Manutenção`) — a expressão de referência está em `site/docs/DEPLOY_CLOUDFLARE.md` §3. Nunca use `PUT` do ruleset (§3.2). |

---

## 7. Histórico e armadilhas conhecidas

- **A regra já reativou sozinha 2× (17/12/2026)** — o dono desativou, o site voltou ao ar e, ~2 h
  depois, o site inteiro voltou a `302 /manutencao/` sem deploy que explicasse. A hipótese registrada
  é **regra duplicada/legada** (ou rearme por Snippet/Worker). Antes de confiar no toggle, confirme
  que existe **uma única** regra gerando o `302` (§2.2).
- **A CF não faz patch parcial (P0 do #30, 18/12/2026)** — o toggle enviava
  `PATCH …/rules/{rule_id}` com **só** `{"enabled": …}`; como a CF **substitui a definição
  inteira**, o corpo chegava sem `expression`/`action`/`action_parameters`, era recusado e o CMS
  devolvia `502 CLOUDFLARE_API_ERROR` — a manutenção **não ligava nem desligava** (e a regra na
  borda ficava intacta). Correção: `buildRuleUpdatePayload` reenvia a definição **completa** lida do
  *entrypoint* trocando só `enabled` (read-only `id`/`version`/`last_updated` e `position` ficam de
  fora; sem `expression`/`action` o serviço **aborta** em vez de reescrever). Se um `502` voltar com
  essa assinatura, confira o corpo enviado antes de qualquer coisa — **não** mexa na regra no painel
  pensando que ela foi corrompida: ela não foi escrita.
- **Regras da Cloudflare não têm agendamento** — não existe "manutenção das 2h às 4h": o estado só
  muda por ação humana (painel ou toggle).
- **O toggle não é um interruptor de build.** Ligar manutenção **não** impede o deploy do site: o
  conteúdo publicado continua sendo publicado; o que muda é o que o visitante vê na borda.

---

## 8. Quem chamar

| Situação | Acionar |
| :--- | :--- |
| Criar/revogar o token na Cloudflare, decidir TTL | **Dono (Pedro)** |
| Envs no Coolify, `zone_id`/`rule_id`, VPS, restart/redeploy | **@infra** |
| Toggle/rotas/RBAC/auditoria no CMS (`5xx`, `502`, `503`) | **@be** |
| UI do toggle na Área do Webmaster | **@fe** |
| Site público fora do ar / decisão de negócio | **Dono (Pedro)** via **@pm** |

---

**Refs deste runbook (verificadas):** `apps/api/src/services/cloudflare-maintenance.ts`
(`MAINTENANCE_ENV_KEYS`, `resolveMaintenanceConfig`, `CloudflareMaintenanceService.getState/setEnabled`,
`redactSecrets`, timeout 10 s), `apps/api/src/routes/webmaster.ts` (`GET /maintenance`,
`POST /maintenance/toggle` com `requireRole('webmaster')`, `site_settings` grupo `maintenance`,
`audit_logs` ação `maintenance.toggled`), `.env.example` (as três vars — issue #30),
`docker-compose.yml` (serviço `cms`), `site/docs/DEPLOY_CLOUDFLARE.md` §3 (expressão/regra manual),
`site/src/pages/manutencao.astro`, docs Cloudflare (create-token, permissions, single-redirects/create-api,
ruleset-engine/rulesets-api/update-rule) e docs Coolify (environment-variables: build × runtime).
