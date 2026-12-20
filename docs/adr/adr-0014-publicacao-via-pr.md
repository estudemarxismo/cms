# ADR-0014 — Publicação do CMS via Pull Request no repositório do site (GitHub App)

- **Status:** Proposto
- **Data:** 20/12/2026
- **Aprovação:** — (ADR retroativo: a decisão das issues `#42`/`#45` já está em produção; ratificação formal do texto pendente do PO — plano v2, Onda 1 item 7)
- **Card Kanban:** `t_81230f51` (tenant `estudemarxismo`)
- **Issues relacionadas:** CMS `#42` (Etapa 0.7 — publish end-to-end: branch/PR real), CMS `#45` (Etapa 0.10 — motor endurecido: `astro check` pré-PR, webhook merge→CMS, mutex, prune, token sem URL)
- **Relacionados:** `adr-0003-modelo-deploy-github-actions.md` (deploy do site), `adr-0005-hospedagem-de-midia.md` (assets no repo do site), `adr-0008-variantes-de-imagem-sharp.md`, `adr-0010-publicacao-concorrencia.md` (lease/CAS)
- **Autores:** `@arq` (retro-ADR), a partir do código em produção em `cms@f930896`
- **Supersedes:** —
- **Emendas:** `§8 — Emenda D2: PII do aprovador nas superfícies do repositório` (20/12/2026, card `t_2c87b011`; proposta, pendente de ratificação do PO)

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
  - O corpo do PR carrega nome/e-mail de quem aprovou (dado pessoal interno; visível a quem tem acesso ao repo). **Revisto por `§8` (Emenda D2):** a partir da implementação de `§8`, nenhuma superfície do repositório carrega e-mail; a atribuição humana passa a ser referência, não dado.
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
- **Ratificar a Emenda D2 (`§8`)**: nenhum dado pessoal (nome/e-mail) em superfície do repositório do site; atribuição humana por referência — pendente.
- **Escolher a estratégia de exposição do histórico do site antes de torná-lo público** (`§8.7`) — pendente.

---

## 8. Emenda D2 — PII do aprovador nas superfícies do repositório (20/12/2026)

- **Status da emenda:** Proposto (`@arq`, card `t_2c87b011`). A imutabilidade do `docs/adr/README.md` vale para ADR **aprovado**; este ADR segue `Proposto`, então a emenda é o instrumento correto (não é reescrita de decisão vigente).
- **Origem:** achado **A6** do review `docs/reviews/publicacao-via-pr-review.md` (`t_90ed5f30`) + achado **W5** do review `docs/reviews/webmaster-endpoints-review.md` (`t_a6e611fd`); decisão **D2** da spec `docs/specs/publicacao-via-pr.md` §9, que estava aberta.
- **Escopo:** os **6 fluxos** que escrevem commit/PR no repositório do site — publish editorial + os 4 routers do webmaster + o helper de Git que os serve.
- **Fora do escopo:** reescrever o histórico **já existente** do repositório do site (`§8.7` — decisão do dono, com custo próprio).

### 8.1. O que foi medido (20/12/2026)

| Fato | Evidência |
| :--- | :--- |
| O repositório `estudemarxismo/site` é **privado** | `gh api repos/estudemarxismo/site` → `"private": true`, `"visibility": "private"`, `created_at: 2026-12-12T18:42:41Z` |
| **Seis** superfícies gravam nome + e-mail do ator humano | Corpo do PR: `apps/api/src/routes/publish.ts:1043`, `webmaster-categories.ts:182`, `webmaster-faq.ts:191`, `webmaster-footer.ts:224`, `webmaster-navigation.ts:201`. Autor do commit: `apps/api/src/git/site-repo.ts:1087` (`user.name=`) e `:1089` (`user.email=`), alimentados por 5 chamadas (`publish.ts:997-998`, `webmaster-categories.ts:162-163`, `webmaster-faq.ts:170-171`, `webmaster-footer.ts:203-204`, `webmaster-navigation.ts:181-182`) |
| A `main` do site tem **113 commits**: 111 de `Pedro Pontes <pspontes@gmail.com>`, 1 de `Webmaster Inicial <opedropontes@proton.me>` (`017a72a`) e 1 do App (`c1c772e`) | `gh api 'repos/estudemarxismo/site/commits?per_page=100' --paginate` (contagem por autor) |
| O commit do App já existe e **fixa o formato canônico** da identidade | `c1c772e` → autor `estudemarxismo-cms[bot] <369241951+estudemarxismo-cms[bot]@users.noreply.github.com>`; é o **squash** do PR #54 (committer `GitHub <noreply@github.com>`) ⇒ a autoria na `main` **já é** do App, nunca humana |
| **3 PRs** já têm e-mail no corpo e **2 estão mergeados** | `#51` (CLOSED, não mergeado), `#52` (MERGED 17/12) e `#54` (MERGED 18/12): ``- **Aprovado por:** Webmaster Inicial (`opedropontes@proton.me`)`` |
| O commit da branch sobrevive à poda da branch — fica em `refs/pull` | `f17ed12` (head do PR #54) tem autor `Webmaster Inicial <opedropontes@proton.me>`; `git fetch origin refs/pull/54/head` ainda o traz depois de a branch `editorial/…` ter sido podada |
| Commits alcançáveis **só** por `refs/pull/*/head` (fora da `main`): 35 de `pspontes@gmail.com`, 2 de `opedropontes@proton.me`, 1 de `infra@estudemarxismo.local` | `git fetch origin '+refs/pull/*/head:refs/remotes/prall/*'` + `git log … --not origin/main` |
| Nenhum e-mail aparece no **conteúdo publicado** | `git grep -n 'pspontes@gmail\|proton.me' origin/main` → vazio (a exposição é só de metadado: commit/PR) |
| O CMS **não tem** login do GitHub do usuário | `apps/api/src/db/schema.ts:36-48` (`users`: `id`, `email`, `name`, `role_code`…, sem `login`/`github_id`); a identidade vem do **Cloudflare Access** e é resolvida por e-mail (`apps/api/src/auth/middleware.ts:100-165`) |
| `git` aceita a identidade do bot (com `+` e `[bot]`) | probe real num repo temporário: `git -c user.name='estudemarxismo-cms[bot]' -c user.email='369241951+estudemarxismo-cms[bot]@users.noreply.github.com' commit` → `exit 0`; `%an <%ae>` e `%cn <%ce>` idênticos ao esperado |
| `GITHUB_APP_ID` já é env obrigatória — **nenhuma env nova** | `.env.example:39`; `apps/api/src/index.ts:49` |

**Leitura:** o risco hoje é de **metadado imutável**, não de conteúdo. E o custo de corrigir cresce de forma irreversível: remover depois é impossível sem reescrever histórico.

### 8.2. Decisão

**D2-a — Autor do commit: identidade do GitHub App, zero PII.** Todo commit que o CMS cria no repositório do site é autorado **e** commitado como:

- `name` = `estudemarxismo-cms[bot]`
- `email` = `${GITHUB_APP_ID}+estudemarxismo-cms[bot]@users.noreply.github.com` (com `GITHUB_APP_ID` já configurado: `369241951+estudemarxismo-cms[bot]@users.noreply.github.com`)

Nenhum nome ou e-mail humano entra em `git commit`, em nenhum dos 6 fluxos. O slug do App é público (`github.com/apps/estudemarxismo-cms`) — constante de código, não segredo.

**D2-b — Corpo do PR: a linha de PII sai; entra uma linha constante, sem dado pessoal.** Nos 6 corpos, ``- **Aprovado por:** <nome> (`<e-mail>`)`` é substituída por:

```text
- **Gerado por:** GitHub App `estudemarxismo-cms` · autoria humana em `audit_logs` (CMS)
```

**D2-c — Correção na fonte, não no call site.** A identidade do commit é resolvida **dentro** do `SiteRepoService`; as opções `authorName`/`authorEmail` saem do contrato de `commitAndPushBranch`. Um parâmetro que aceita identidade humana é o próprio defeito — removê-lo impede a regressão por construção (o compilador passa a barrar qualquer call site que tente reintroduzir PII).

**D2-d — Pré-requisito para o repo do site virar público.** Antes de mudar a visibilidade para pública, `§8.7` precisa de decisão do PO. Enquanto não houver, o achado A6/W5 permanece `[MÉDIO]` e vira `[BLOQUEANTE]` no instante da mudança.

### 8.3. Alternativas consideradas

| Alternativa | Custo / consequência | Por que foi descartada |
| :--- | :--- | :--- |
| **Atribuir pelo `login` do GitHub** (recomendação original do review) | Migração nova (`users.github_login`), provisionamento manual de cada colaborador, campo novo na UI de usuários, e ainda assim um identificador pessoal em superfície imutável | O CMS **não tem** login do GitHub: a autenticação é Cloudflare Access ↔ e-mail. Seria a maior mudança do lote para resolver o menor item, e trocaria um dado pessoal por outro |
| **Manter só o nome (sem e-mail) no corpo do PR** | 1 linha alterada | Nome também é dado pessoal; não elimina o risco de exposição retroativa, só o reduz. E o nome não é necessário: a atribuição humana já existe em três lugares consultáveis (merge no GitHub, `audit_logs`, `publish_requests`) |
| **E-mail noreply do usuário** (`<id>+<login>@users.noreply.github.com`) | Depende de ter `id`/`login` do GitHub do usuário | Mesma lacuna do `login`; o dado não existe no CMS |
| **Deixar como está e confiar no repositório privado** | Zero | Não é decisão, é aposta: no dia do lançamento a exposição é **retroativa** e não há caminho de exclusão sem reescrever histórico |
| **Confiar que o squash já esconde o commit da branch** | Zero | Falso: o commit da branch permanece acessível em `refs/pull/N/head` depois da poda (provado com `f17ed12`). Só resolve o que está na `main` |
| **E-mail de função (`cms@estudemarxismo.com.br`) como autor** | Caixa postal nova, DNS/roteamento | Não é a identidade canônica do App: o GitHub não vincula a autoria ao bot e ainda cria um endereço a manter. A identidade noreply do App dá o mesmo efeito com o selo `[bot]` |

### 8.4. Consequências e trade-offs

- **O que se perde:** atribuição nominal no commit da branch (`git blame` deixa de mostrar quem aprovou). **Na `main` nada muda** — o squash já grava o App como autor (`c1c772e`). O que se perde, na prática, é a atribuição que hoje vive **apenas** em superfície imutável, sem contrapartida de auditoria.
- **Impacto no STRIDE-R (repúdio):** a "prova externa" de autoria humana no GitHub deixa de existir no commit. **Controle compensatório obrigatório:** o ator humano permanece em (a) **ator do merge** no GitHub — registro nativo e não editável; (b) `audit_logs` e `revision_events`, append-only por trigger; (c) `publish_requests` (branch, `commit_sha`, `pr_url`, `merged_at`) e (d) o rascunho/revisão no CMS. A spec `publicacao-via-pr` §5 tem a linha R reescrita para citar esses três lastros — **nenhum** deles é o repositório.
- **Assimetria de reversão (motivo do default):** se o PO quiser atribuição nominal de volta, é **aditivo e barato** (um campo novo, uma linha nova). O contrário — tirar PII de histórico público — é **impossível**. Em decisão de mão única, o default é o lado reversível.
- **Custo de manutenção:** uma string constante. Nenhuma env, migração, contrato compartilhado ou UI novos.
- **Efeito colateral desejável:** o commit passa a ter o selo `[bot]` e o vínculo com o App no GitHub, o que deixa explícito que a autoria técnica é da automação — e não de uma pessoa que talvez nem tenha revisado aquele conteúdo.

### 8.5. Contrato de implementação (`@dev`) — sem código

1. `apps/api/src/git/site-repo.ts`
   - **novo** helper puro exportado `botCommitIdentity(appId?: string): { name: string; email: string }` → `name` constante `estudemarxismo-cms[bot]`; `email` = `` `${appId}+estudemarxismo-cms[bot]@users.noreply.github.com` `` quando `appId` é não vazio (após `trim()`), senão `estudemarxismo-cms[bot]@users.noreply.github.com` (fallback para não produzir `undefined+…` com a env vazia).
   - `CommitBranchOptions`: **remover** `authorName` e `authorEmail` (`site-repo.ts:615-617`). Sem opção substituta — `commitAndPushBranch` resolve a identidade internamente com `botCommitIdentity(process.env.GITHUB_APP_ID)`.
   - o commit mantém a forma `runGit(['-c','user.name=…','-c','user.email=…','commit','-m',…])` (`site-repo.ts:1084-1095`): a decisão A2 (token fora do **argv**) vale para o `http.extraHeader`; nome/e-mail do bot não são segredo.
2. Corpo do PR — trocar a linha nos 6 pontos listados em §8.1 pela string de `§8.2 (D2-b)`; remover `authorName`/`authorEmail` das 5 chamadas de `commitAndPushBranch`.
3. Testes que passam a identidade humana precisam parar de passá-la (a falha de compilação é o guia): `apps/api/tests/astro-check-pipeline.test.ts:128-129`, `publish-branch-lease.test.ts:88-89`, `publish-deps-cache.test.ts:109-110`, `publish-hardening.test.ts:225-226`.
4. **Nada além disso:** nenhuma env nova (`.env.example:39` cobre), nenhuma migração, nenhuma mudança em `@estudemarxismo/shared`, nenhuma alteração de comportamento de PR/merge/webhook.

### 8.6. Critérios de aceite (testes obrigatórios)

- [ ] Commit real num repo fixture (via `commitAndPushBranch`) tem `git log -1 --format='%an|%ae'` = `estudemarxismo-cms[bot]|<appId>+estudemarxismo-cms[bot]@users.noreply.github.com` — prova de que a identidade do commit é a do App, e **não** a do ator.
- [ ] Teste unitário de `botCommitIdentity('369241951')` (forma canônica) e de `botCommitIdentity(undefined)` (fallback).
- [ ] Os 6 corpos de PR não casam com `[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}` — asserção sobre o argumento de `createPullRequest` capturado pelo mock já existente em `publish-*` e `webmaster-*-publish.test.ts` (não grep no fonte).
- [ ] `CommitBranchOptions` sem `authorName`/`authorEmail` (garantia de compilação contra reintrodução).
- [ ] Suíte completa e `npm run lint` verdes; `npm run typecheck` verde.

### 8.7. O que esta emenda **não** resolve (decisão do dono)

A emenda fecha o caminho **daqui para frente**. O passado já está gravado (§8.1) e só muda por reescrita. Opções para o dia em que o site for público — **decisão do PO**, não do `@arq`:

| # | Estratégia | Custo | Observação |
| :--- | :--- | :--- | :--- |
| (i) | **Republicar com histórico novo** (repo público novo a partir da `main` atual, sem histórico; o repo atual fica privado como arquivo) e apontar `SITE_REPO_REMOTE` para ele | 1 repo, 1 env, 1 commit inicial | Recomendada se o PO quiser histórico público limpo. Não reescreve nada, não invalida referências |
| (ii) | `git filter-repo` no repo existente | Alto: reescreve todos os SHAs, invalida `publish_requests.commit_sha`, links de PR e referências em docs | Só se houver requisito de manter a URL e o histórico por outra razão |
| (iii) | **Aceitar a exposição** | Zero | Hoje os únicos e-mails no histórico são **do próprio PO** (2 endereços) — consentimento do titular é viável. Deixa de valer no dia em que um **terceiro** publicar pelo CMS com o código anterior a esta emenda |

Regra de ouro: **(iii) só é aceitável com o código desta emenda já em produção** — é exatamente ele que impede um colaborador novo de entrar no histórico.
