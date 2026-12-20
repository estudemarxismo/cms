# ADR-0014 — Publicação do CMS via Pull Request no repositório do site (GitHub App)

- **Status:** Proposto
- **Data:** 20/12/2026
- **Aprovação:** — (ADR retroativo: a decisão das issues `#42`/`#45` já está em produção; ratificação formal do texto pendente do PO — plano v2, Onda 1 item 7)
- **Card Kanban:** `t_81230f51` (tenant `estudemarxismo`)
- **Issues relacionadas:** CMS `#42` (Etapa 0.7 — publish end-to-end: branch/PR real), CMS `#45` (Etapa 0.10 — motor endurecido: `astro check` pré-PR, webhook merge→CMS, mutex, prune, token sem URL)
- **Relacionados:** `adr-0003-modelo-deploy-github-actions.md` (deploy do site), `adr-0005-hospedagem-de-midia.md` (assets no repo do site), `adr-0008-variantes-de-imagem-sharp.md`, `adr-0010-publicacao-concorrencia.md` (lease/CAS)
- **Autores:** `@arq` (retro-ADR), a partir do código em produção em `cms@f930896`
- **Supersedes:** —

---

## 1. Contexto

O CMS edita conteúdo que vive como arquivos (`mdx`/`json`) no repositório `estudemarxismo/site`, não em um banco lido em runtime pelo portal. Publicar significava, portanto, **escrever arquivo em um repositório Git** — uma operação com efeito externo, revisável e reversível, mas também a mais perigosa do sistema.

A decisão de **como** o CMS escreve no repo do site foi entregue em `#42` e endurecida em `#45`, sem ADR próprio (ADR-0003 trata do *deploy* do site; ADR-0010 trata da *concorrência* do publish; nenhum dos dois decide o mecanismo de escrita). Este ADR fecha a lacuna.

### 1.1. Fatos verificados (evidência `path:line`)

| Fato | Evidência |
| :--- | :--- |
| O publish **cria/atualiza uma branch editorial** e abre (ou reutiliza) um **Pull Request** contra a base do repo do site | `apps/api/src/routes/publish.ts:1032` (`githubClient.createPullRequest`) |
| O cliente GitHub é um **GitHub App**: JWT RS256 → *installation token* de curta duração (cacheados até perto de expirar); o token nunca é persistido | `apps/api/src/git/github-app.ts:1-30`, `:183` (`createPullRequest`), `:238` (`getPullRequest`), `:270` (`closePullRequest`) |
| O PR recebe um corpo com coleção, slug, arquivo, SHA do commit e **quem aprovou** (nome + e-mail) | `apps/api/src/routes/publish.ts:1032-1045` |
| O merge do PR é o gatilho do estado `published`: **webhook GitHub → CMS** valida `X-Hub-Signature-256` (HMAC-SHA256 do corpo cru, comparação em tempo constante) e transita pela máquina de estados | `apps/api/src/routes/webhooks.ts:62-77`, `:220` |
| `publish_requests` persiste `pr_number`, `pr_url`, `pr_status`, `ci_status`, `commit_sha`, `merged_at` | `apps/api/src/db/schema.ts:703-722` |
| Falhas de `git push` são classificadas e traduzidas em erros de API estáveis (`BRANCH_CONFLICT` 409, `PERMISSION_DENIED` 502, `LEASE_UNAVAILABLE` 502) com auditoria | `apps/api/src/routes/publish.ts:217-265` |
| O caminho exige pré-PR `astro check` no repo do site, mutex por repositório, prune de branches e token git sem URL (issue `#45`) | issue `#45` (título/escopo); `docs/runbooks/github-app.md` |
| Sem `GITHUB_WEBHOOK_SECRET` a rota de webhook responde `503` e fica inativa — nunca aceita payload sem verificação de origem | `apps/api/src/routes/webhooks.ts:20-24`, `:227` |

### 1.2. O que está em jogo

- **Proveniência e reversibilidade:** toda publicação vira um PR com diff, autor, CI e merge — auditável e revertível.
- **Credencial de escrita:** o CMS precisa de `Contents: Read and write` no repo do site e `Pull requests: Write`. É a credencial mais sensível do ecossistema (o achado C1 da auditoria é justamente a custódia da chave privada do App).
- **Site estático:** o portal é build-time (Cloudflare Workers Static Assets, ADR-0003), então o dado publicado precisa chegar por Git — não há API de conteúdo em runtime.

---

## 2. Decisão

1. **O publish nunca escreve na `main`.** Ele cria (ou reaproveita) uma branch editorial, commita o arquivo serializado e abre um Pull Request para a branch base do repositório do site. A `main` só recebe conteúdo por merge de PR.

2. **A autenticação com o GitHub é por GitHub App, não por PAT.** A aplicação assina um JWT RS256 com a chave do App, troca por *installation token* de curta duração e usa esse token nas chamadas. Nenhum token de longa duração é gravado no banco ou no repositório; a chave privada vive apenas no env do Coolify.

3. **O PR é o gate humano da publicação.** O merge é ato do dono/revisor no GitHub. O CMS não mescla PR: ele observa. O estado `published` só é alcançado pelo webhook de merge (via máquina de estados, ADR-0010/#39).

4. **O webhook é autenticado e idempotente.** `GITHUB_WEBHOOK_SECRET` é obrigatório (ausente → `503`, rota inativa); a assinatura HMAC-SHA256 é conferida em tempo constante sobre o corpo cru; reentrega de PR já processado é no-op.

5. **O resultado do PR é dado de primeira classe.** `prStatus`, `ciStatus`, `prUrl`, `prNumber` e `commitSha` ficam em `publish_requests` e são expostos no Draft, para o editor ver o andamento sem sair do CMS (ADR-0017).

6. **Falhas são tipadas e auditadas.** Conflito de branch, permissão negada e lease indisponível têm código de erro e ação de UI próprios; toda falha grava `audit_logs` com o subcódigo.

7. **O conteúdo é validado antes do PR.** A serialização usa os schemas do `@estudemarxismo/shared` e o motor faz `astro check` no repo do site antes de abrir o PR (`#45`), de modo que um conteúdo inválido não gasta um PR.

---

## 3. Alternativas consideradas

| Alternativa | Por que foi descartada |
| :--- | :--- |
| **Commit direto na `main`** (API de Contents ou push local) | Elimina o gate humano e o CI de PR; um erro de conteúdo vai ao ar sem diff nem revisão. Contraria o GATE 2 da metodologia v2. |
| **Personal Access Token (PAT) em vez de GitHub App** | Credencial de longa duração, escopo amplo e rotação manual; o App emite token curto por instalação e tem permissões granulares. |
| **Banco do CMS como fonte de verdade (site lê API em runtime)** | Muda a arquitetura do portal (build estático → runtime), piora latência/custo e contradiz ADR-0003. |
| **Editor copia o arquivo manualmente para o repo** | Erro humano, sem auditoria de origem nem vínculo com o rascunho aprovado. |
| **CMS mesclar o PR automaticamente após o CI** | Remove o gate humano; o dono perde o controle editorial e a revisão vira formalidade. |
| **Webhook sem verificação de assinatura (confiar na URL secreta)** | URL não é segredo confiável; qualquer um poderia forjar `merged` e publicar conteúdo. |

---

## 4. Consequências

- **Positivas:**
  - Toda publicação é um PR: diff, CI, autor, aprovador e rollback (`git revert`) naturais.
  - Nenhuma credencial de longa duração no CMS; o token é derivado da chave do App a cada operação.
  - O estado do Draft reflete a realidade do PR/CI (sem "publicado" mentiroso).
  - Conteúdo inválido é barrado antes de virar PR (`astro check` + schemas do shared).

- **Negativas / custos:**
  - Latência de publicação (commit + push + PR + CI + merge), incompatível com publicação instantânea.
  - O GitHub é dependência dura do ato de publicar; indisponibilidade bloqueia o fluxo (o restore manual pelo repo continua possível).
  - Custódia da chave do App é crítica: vazamento permite escrever no repo do site (mitigado por env-only e runbook de rotação).
  - Webhook exige Bypass no Cloudflare Access e secret correto; erro de configuração falha silenciosamente.

- **Neutras / a observar:**
  - O corpo do PR carrega nome/e-mail de quem aprovou (dado pessoal interno; visível a quem tem acesso ao repo).
  - Mídia continua commitada no repo do site (ADR-0005), com variantes geradas no publish (ADR-0008).
  - Concorrência é resolvida por CAS/lease (ADR-0010) — este ADR não redefine aquela mecânica.

---

## 5. Riscos e mitigações

| # | Risco | Prob. | Impacto | Mitigação |
| :--- | :--- | :--- | :--- | :--- |
| R1 | Vazamento da chave privada do GitHub App | baixa | crítico | Chave só no env do Coolify (nunca no git); rotação no runbook `rotacao-segredos.md`; App com permissões mínimas (Contents RW apenas no repo do site). |
| R2 | Webhook forjado publicando conteúdo | baixa | alto | HMAC-SHA256 obrigatório, comparação em tempo constante, `503` sem secret; validade de payload e idempotência. |
| R3 | Branch editorial divergente / conflito | média | médio | `BRANCH_CONFLICT` 409 com banner acionável; prune de branches (`#45`); lease por repo (ADR-0010). |
| R4 | Publicação dupla (dois editores) | média | médio | CAS por `expectedVersion` (`STALE_DRAFT` 409) + lease de publish (ADR-0010). |
| R5 | GitHub fora do ar durante o publish | baixa | médio | Erro classificado e auditado; nova tentativa idempotente; caminho manual documentado no runbook. |
| R6 | CI do site reprova o PR e o editor não entende | média | baixo | `ciStatus` no Draft (ADR-0017) + link do PR; `astro check` pré-PR reduz a incidência. |

---

## 6. Plano de execução

**Este ADR é docs-only** — a decisão já está implementada. Não altera código.

1. **Este card (`t_81230f51`):** persistir o ADR como `Proposto` + linha no índice.
2. **Ratificação (PO):** promover para `Aceito (DD/MM/AAAA)` no GATE do plano v2.
3. **Onda 2 (@arq):** retro-spec `docs/specs/publicacao-via-pr.md` (risco ALTO) cobrindo concorrência, webhook, retries e taxonomia de erro.
4. **Onda 2 (@sec):** retro-review do Publisher (GitHub App) usando este ADR como fonte.

---

## 7. Decisões do dono

- **Ratificar este ADR retroativo** (decisão vigente desde `#42`/`#45`) — pendente.
- **Confirmar que o CMS nunca mescla PR** — o merge é sempre ato humano no GitHub; pendente de confirmação formal.
- **Custódia da chave do App:** env do Coolify como única cópia operacional; sem cópia no laptop (decisão D1, 20/12/2026).
