# ADR-0013 — Autenticação por Cloudflare Access (JWT/JWKS) e RBAC de 3 papéis

- **Status:** Proposto
- **Data:** 20/12/2026
- **Aprovação:** — (ADR retroativo: as decisões das issues `#3`/`#4`/`#34`/`#35` já estão em produção; ratificação formal do texto pendente do PO — plano v2, Onda 1 item 7)
- **Card Kanban:** `t_81230f51` (tenant `estudemarxismo`)
- **Issues relacionadas:** CMS `#3` (Fase 1.1 — middleware Cloudflare Access JWT/JWKS + RBAC), CMS `#4` (SQLite/Drizzle: usuários, revisões, auditoria), CMS `#34`/`#35` (padronização de formulários e bloqueio de rota sem autenticação)
- **Autores:** `@arq` (retro-ADR), a partir do código em produção em `cms@f930896`
- **Supersedes:** —

---

## 1. Contexto

O painel do CMS é a única fronteira de escrita do acervo: quem entra pode criar, revisar e publicar conteúdo que chega ao site público. O modelo de autenticação precisava (a) não armazenar senha de colaborador, (b) sobreviver a mudanças de equipe sem deploy, e (c) separar quem escreve, quem revisa e quem administra a estrutura do site.

A solução entregue nas Fases 1.1/1.2 (`#3`, `#4`) e endurecida em `#34`/`#35` **não tem ADR**: a decisão vigente é inferida do código. Este ADR registra o que está em produção, para que a auditoria de segurança e a spec de `autenticacao-e-rbac` (Onda 2) tenham fonte.

### 1.1. Fatos verificados (evidência `path:line`)

| Fato | Evidência |
| :--- | :--- |
| O token do Cloudflare Access (`cf-access-jwt-assertion`) é verificado **localmente** contra o JWKS remoto do time (`createRemoteJWKSet` + `jwtVerify`, com issuer e audience) | `apps/api/src/auth/cloudflare-access.ts:1`, `:65` |
| O middleware resolve a identidade (JWT; ou cookie de dev **somente** com `NODE_ENV=development` + `DEV_AUTH_EMAIL`) e casa o e-mail com um colaborador ativo de `users` | `apps/api/src/auth/middleware.ts:85` |
| E-mail não provisionado ou usuário inativo → `403`; token ausente/inválido → `401`; Access não configurado no servidor → `503` (`AUTH_MISCONFIGURED`) | `apps/api/src/auth/middleware.ts:85` (comentário de contrato e respostas) |
| `users.role_code` é FK para `roles.code` — o papel é dado do usuário, não do token | `apps/api/src/db/schema.ts:36` |
| Os papéis canônicos são exatamente **`escritor` · `revisor` · `webmaster`** | `estudemarxismo/schemas` — `src/roles.ts:9` (`USER_ROLES`) |
| As permissões de cada papel são uma constante do pacote compartilhado, resolvida em runtime (a tabela `role_permissions` foi removida) | `estudemarxismo/schemas` — `src/roles.ts:92` (`ROLE_PERMISSIONS`); `apps/api/src/db/migrations/0005_drop_role_permissions.ts:15`; `apps/api/src/app.ts:253`, `:294` (`permissions: ROLE_PERMISSIONS[user.role]`) |
| O login de desenvolvimento grava cookie `HttpOnly` **apenas** no ramo `NODE_ENV=development`; há guard de boot para `NODE_ENV`/`DEV_AUTH_EMAIL` | `apps/api/src/app.ts:155-156` (ramo dev), `:247-250` (cookie `HttpOnly`); `apps/api/src/config/boot-guard.ts:51-61`; commit `69efaf5` (`closes #46`) |
| As rotas públicas na aplicação (`/api/health`, `/api/webhooks/github`) exigem política de **Bypass** no Cloudflare Access — sem ela o GitHub recebe a tela de login | `apps/api/src/routes/webhooks.ts:20-30`; `docs/runbooks/github-app.md` §1.2 |

### 1.2. O que está em jogo

- **Fronteira de confiança única:** o edge (Cloudflare Access) autentica; a aplicação **autoriza**. Se a aplicação confiar em header/cookie sem verificar assinatura, qualquer bypass de configuração vira impersonação.
- **Sem senha no CMS:** credencial de colaborador nunca entra no banco do projeto — reduz superfície LGPD e elimina hash/rotação de senha.
- **RBAC de 3 papéis:** o editor não publica sem revisão; o revisor não administra estrutura; o webmaster acumula a administração do site (ADR-0004/ADR-0012).

---

## 2. Decisão

1. **Cloudflare Access é o único provedor de identidade.** O CMS não implementa login próprio, não guarda senha e não emite sessão de longa duração. O JWT do Access é o artefato de autenticação.

2. **Verificação de JWT é local e completa.** Assinatura via JWKS do time, `iss` e `aud` conferidos (`CF_ACCESS_AUD`); falha de verificação é `401` e **não** há fallback para header de identidade. O verificador é injetável para teste determinístico.

3. **Identidade ≠ autorização.** O e-mail verificado é casado com `users`; usuário inexistente ou inativo é `403` (`USER_NOT_PROVISIONED`/`USER_INACTIVE`). O papel vem de `users.role_code`, nunca do token.

4. **RBAC canônico e imutável no cliente:** `escritor | revisor | webmaster` com permissões de `ROLE_PERMISSIONS` (`@estudemarxismo/shared`). Nenhum enum de papel é redefinido no CMS; a UI e a API consomem o mesmo mapa.

5. **Menor privilégio por rota:** rotas de escrita exigem o papel competente; rotas de leitura exigem autenticação. Rotas públicas na aplicação são exceção explícita e documentada (health e webhook), protegidas por Bypass de escopo mínimo no Access.

6. **Modo de desenvolvimento é explícito e local:** cookie de dev só existe com `NODE_ENV=development` e `DEV_AUTH_EMAIL`; o boot recusa configuração insegura em produção. Não há usuário/senha padrão.

7. **Sem tabela de permissões no banco.** A fonte é a constante versionada no pacote compartilhado; mudança de permissão exige release do shared, não `UPDATE` em produção.

---

## 3. Alternativas consideradas

| Alternativa | Por que foi descartada |
| :--- | :--- |
| **Login próprio (e-mail + senha) no CMS** | Exige armazenar hash, política de senha, reset, MFA e resposta a incidente de credencial — custo desproporcional a uma equipe pequena e superfície LGPD desnecessária. |
| **OIDC/OAuth de terceiros (Auth0, Clerk, Keycloak)** | Mais um fornecedor e um custo recorrente para um ganho que o Cloudflare Access (já na borda do domínio) cobre. |
| **Confiar no header `Cf-Access-Authenticated-User-Email`** | É falsificável se a rota for alcançável fora do Access (bypass mal configurado, acesso direto ao container). Só o JWT assinado prova origem. |
| **Sessão/cookie próprio emitido pela API** | Estado extra (store, expiração, revogação) sem ganho: o Access já emite JWT curto e revogável por política. |
| **Permissões em tabela no banco (`role_permissions`)** | Duplica a constante do shared, permite divergência silenciosa e exige migração para cada ajuste — a tabela foi removida na `0005`. |
| **RBAC de 2 papéis (admin/editor)** | Não expressa a separação editorial real (quem revisa ≠ quem escreve ≠ quem administra estrutura), central para ADR-0004 e ADR-0012. |

---

## 4. Consequências

- **Positivas:**
  - Nenhuma credencial de colaborador armazenada no CMS; MFA e políticas de acesso ficam no edge.
  - Revogação imediata: desativar o usuário no CMS (`is_active=false`) corta o acesso mesmo com JWT válido.
  - Autorização determinística e testável sem HTTP (verificador e middleware injetáveis).
  - Um único vocabulário de papéis entre API, UI e pacote compartilhado.

- **Negativas / custos:**
  - Dependência operacional do Cloudflare Access: time domain, `CF_ACCESS_AUD` e política de Bypass precisam estar corretos em cada ambiente.
  - Toda rota nova nasce "fechada" e exige decisão explícita de papel — trabalho de revisão recorrente.
  - O webhook do GitHub é público na aplicação e depende de Bypass + HMAC (ADR-0014); configuração errada falha de forma silenciosa (entrega `200` na tela de login).

- **Neutras / a observar:**
  - O JWT do Access tem TTL curto; a aplicação não faz cache de identidade entre requisições.
  - A rotação de papel é auditável por `audit_logs` (gestão de usuários), mas a leitura de permissões continua estática no shared.
  - 2FA da organização GitHub é decisão de governança separada (Onda 1/`@infra`), não deste ADR.

---

## 5. Riscos e mitigações

| # | Risco | Prob. | Impacto | Mitigação |
| :--- | :--- | :--- | :--- | :--- |
| R1 | Política de Bypass do Access ampla demais expõe rotas internas | média | alto | Bypass restrito a `/api/health` e `/api/webhooks/github`; revisão da política a cada rota pública; teste E2E de 401 sem JWT. |
| R2 | Replay de JWT capturado | baixa | médio | TLS obrigatório, TTL curto do Access, `aud`/`iss` conferidos; nenhum token é logado. |
| R3 | Usuário ativo com papel errado (excesso de privilégio) | média | alto | Papel atribuído só por `webmaster`; mudanças em `audit_logs`; revisão periódica da lista de usuários. |
| R4 | Cookie de dev habilitado em produção | baixa | crítico | Ramo condicionado a `NODE_ENV=development` + guard de boot (`69efaf5`); teste de configuração insegura. |
| R5 | Indisponibilidade do JWKS derruba autenticação | baixa | médio | Cache do `createRemoteJWKSet`; `503 AUTH_MISCONFIGURED` explícito em vez de liberar acesso. |
| R6 | Webhook sem Bypass: GitHub "entrega" mas handler não roda | média | alto | Runbook `github-app.md` §1.2; verificação de entrega real (não só HTTP 200) no teste E2E. |
| R7 | Cópia **offsite** do backup (R2) sem expiração mantém a PII viva além do prazo da §8 | média | médio | O script só faz `PUT` (`scripts/backup-sqlite.mjs:594`) — o expurgo do bucket é **ação do dono** (ciclo de vida, §8.7.2). Até lá, a política vale para o banco vivo e para o volume local, não para o R2. |
| R8 | Janela anual de retenção não executada (depende de disciplina, não de código) | média | médio | Gatilho em calendário do webmaster (`t_259fafaa` §8.5), execução registrada em `audit_logs` (`retention.*`) e auditoria anual do `@sec`, que cobra o evento do ano. |

---

## 6. Plano de execução

**Este ADR é docs-only** — a decisão já está implementada. Não altera código.

1. **Este card (`t_81230f51`):** persistir o ADR como `Proposto` + linha no índice de `docs/adr/README.md`.
2. **Ratificação (PO):** promover para `Aceito (DD/MM/AAAA)` no GATE de aprovação do plano v2.
3. **Onda 2 (@arq):** retro-spec `docs/specs/autenticacao-e-rbac.md` com STRIDE completo (esta é uma das 6 specs de risco ALTO da triagem).
4. **Onda 2 (@sec):** retro-review de exposição de Auth, usando este ADR como fonte das decisões.

---

## 7. Decisões do dono

- **Ratificar este ADR retroativo** (decisão vigente desde `#3`/`#4`) — pendente.
- **Manter Cloudflare Access como IdP único** e RBAC de 3 papéis — pendente de confirmação formal no GATE do plano v2.
- **Escopo de Bypass** (health + webhook GitHub) — confirmar que nenhuma outra rota pública é aceitável.

---

## 8. Emenda — Retenção e descarte de dados pessoais (LGPD, item 5) (20/12/2026)

- **Status da emenda:** Proposto (`@arq`, card `t_259fafaa`). O ADR segue `Proposto`, então a emenda é o instrumento correto — as decisões do dono da §7 continuam abertas e esta emenda acrescenta uma.
- **Origem:** achado **A6** do review `docs/reviews/autenticacao-rbac-review.md` (`t_a6e611fd`) e achado **L3** do review `docs/reviews/lgpd-dados-pessoais-review.md` (`t_eec2c625`) — o mesmo defeito visto por dois ângulos. Fecha os itens **5** (retenção e descarte) e **6** (direitos do titular) do checklist LGPD.
- **O que muda no sistema:** **nada**. É uma emenda de documentação: nenhuma migração, nenhuma env, nenhum contrato compartilhado. A rotina é manual e anual (§8.5).
- **Fora do escopo:** `authors`/`translators` (metadado bibliográfico de obra, não conta de usuário); logs de aplicação (o logger escreve em stdout, não persiste); `revision_events` (histórico editorial, sem PII); dados nos logs do **Cloudflare Access** e do **GitHub** (fora do repositório — item de contrato/DPA já registrado no review LGPD); política de retenção dos **backups**, que tem dono próprio (`docs/runbooks/backup-restore.md` §6) e aparece aqui só na janela de propagação (§8.4).
- **Premissa explícita — não é parecer jurídico:** a base legal e o prazo da §8.2 são **premissas de engenharia** derivadas do que o sistema faz, adotadas para que a política exista e seja executável. O controlador é o **PO**, e a ratificação é dele (§8.7.1). Se o prazo mudar, mudam dois documentos (esta emenda e o runbook) — não a arquitetura.

### 8.1. O que foi medido (20/12/2026)

| Fato | Evidência |
| :--- | :--- |
| `users` guarda só identidade funcional — `email`, `name`, `role_code`, `is_active`, timestamps; sem senha, documento, telefone ou nascimento | `apps/api/src/db/schema.ts:36-48` |
| `deleted_at`/`deleted_by` existem no schema e **nenhum fluxo os escreve** (colunas inertes) | `apps/api/src/db/schema.ts:44-45`; `rg "deletedAt" apps/api/src` → na tabela `users`, só leituras: `apps/api/src/app.ts:170`, `:230`, `apps/api/src/auth/middleware.ts:141`, `apps/api/src/routes/users.ts:32`, `:87` |
| Desativar (`PATCH active:false`) grava `is_active=0` + um evento `user.updated`; a conta **nunca** é apagada | `apps/api/src/routes/users.ts:84-137` |
| O middleware já recusa conta com `deleted_at` preenchido — a coluna é um segundo corte de acesso, hoje inerte | `apps/api/src/auth/middleware.ts:141` |
| A trilha grava o **e-mail completo do ator**, sem máscara | `apps/api/src/db/schema.ts:51-60` (`actor_email_snapshot` em `:54`); `apps/api/src/db/client.ts:227` |
| O `metadata` de `user.*` também é PII: `user.created` grava `{email, role}` e `user.updated` grava `{name?, role?, active?}` | `apps/api/src/routes/users.ts:71-78`, `:126-133` |
| `audit_logs` é **append-only por trigger**: `BEFORE UPDATE` e `BEFORE DELETE` abortam | `apps/api/src/db/migrations/0006_immutable_audit_tables.ts:28-49` |
| As triggers nascem com `IF NOT EXISTS` na migração `0006`: **dropá-las não as recria** (a migração já está em `schema_migrations`), então quem as remove tem de recriá-las na mesma transação | `apps/api/src/db/migrations/0006_immutable_audit_tables.ts:28-49`; `apps/api/src/db/migrations/runner.ts:119-130` |
| A trilha é legível hoje por `revisor` **e** `webmaster` | `apps/api/src/routes/audit.ts:44` (achado L1/A3, card `t_d4e07626`) |
| `foreign_keys=ON` em runtime; `OFF` no runner de migrações | `apps/api/src/db/client.ts:52`; `apps/api/src/db/migrations/runner.ts:102`, `:167` |
| Backups: 14 diários + 4 semanais, rotação local (*grandfather-father-son*) | `scripts/backup-sqlite.mjs:38-39`; `:192` (`selectBackupsToPrune`), `:536` (`applyRetention`), `:682` (chamada) |
| O envio ao R2 é **só `PUT`**: não há `DELETE` no script nem ciclo de vida no bucket | `scripts/backup-sqlite.mjs:463`, `:594`; `DELETE` no arquivo só como parâmetro de método do assinador (`:382`) |
| Volume atual: 2 contas e 135 eventos no banco de **desenvolvimento** (produção não medida) | review `docs/reviews/lgpd-dados-pessoais-review.md`, achado L2 |

**Leitura:** não há exposição — há **PII com prazo indefinido**. O e-mail do ator é o único dado que identifica pessoa na trilha, e ele é gravado em toda ação administrativa. "Append-only por responsabilização" sem prazo vira retenção perpétua por inércia, que é justamente o que os arts. 15/16 da LGPD não admitem.

### 8.2. Decisão

**Finalidade e base legal, por dado.** O mapa abaixo é a fonte desta seção; o runbook §2 reproduz a mesma tabela (com os ponteiros para os blocos de SQL do §5), e mudança de prazo ou de base legal muda **nos dois lugares** (§8.6).

| Dado | Finalidade | Base legal (LGPD) | Prazo | Ao fim do prazo |
| :--- | :--- | :--- | :--- | :--- |
| `users.email`/`name` — conta **ativa** | provisionar acesso, atribuir autoria, decidir papel | art. 7º, V (contrato com o prestador) + IX (segurança do acervo) | enquanto o acesso existir | — |
| `users.email`/`name` — conta **inativa** | responsabilização: ligar autoria passada à pessoa | art. 7º, VI (exercício regular de direitos) | **3 anos** da desativação | anonimização (D5-b) |
| `audit_logs.actor_email_snapshot` | provar quem fez o quê | art. 7º, VI | **3 anos** do evento | pseudonimização (D5-b) |
| `audit_logs.metadata_json` de `user.*` | idem | art. 7º, VI | **3 anos** do evento | `'{}'` (D5-b) |
| `audit_logs` (evento sem PII) | responsabilização e prova de diligência editorial | art. 7º, VI | **indefinido — decisão explícita (D5-c)** | nada a fazer |

Conta **ativa** não tem prazo correndo: a finalidade está viva enquanto o acesso existir. O relógio começa na **desativação** (para `users`) e na data do **evento** (para `audit_logs`), como detalha D5-a.

**D5-a — Um único relógio: 3 anos.** Todo dado pessoal das duas tabelas ganha o mesmo prazo — **3 anos** contados do evento que o originou (data da **desativação** da conta, para `users`; data do **evento**, para `audit_logs`). O número ancora no prazo prescricional da pretensão de reparação civil (Código Civil, art. 206, §3º, V), que é o tipo de disputa que uma publicação pode gerar — não é número arbitrário. Enquanto a conta está **ativa**, a finalidade está viva e não há prazo.

**D5-b — Ao fim do prazo: minimizar, não apagar.** A eliminação é anonimização/pseudonimização *in loco*, preservando `id`, `role_code` e o evento:

| Alvo | Antes | Depois |
| :--- | :--- | :--- |
| `users` (conta inativa há ≥ 3 anos) | `email`, `name` reais | `email = 'anon-' \|\| id \|\| '@removido.invalid'`; `name = 'Colaborador removido'`; `deleted_at`/`deleted_by` preenchidos |
| `audit_logs.actor_email_snapshot` | e-mail do ator | `'actor-' \|\| COALESCE(actor_id, 'sistema') \|\| '@anonimizado.invalid'` |
| `audit_logs.metadata_json` de `action LIKE 'user.%'` | `{email, role}` ou `{name, role, active}` | `'{}'` |

**D5-c — O evento pseudonimizado fica sem prazo: decisão explícita.** `audit_logs.id`, `actor_id`, `action`, `entity_type`, `entity_id` e `created_at` são mantidos **indefinidamente**, por três razões: (a) são a única prova de que um conteúdo publicado passou por revisão/aprovação, e a diligência editorial não prescreve enquanto a obra está no ar (Lei 9.610/1998); (b) depois de D5-b o evento **não identifica pessoa** — re-identificar exigiria informação externa que o repositório não guarda; (c) apagar o rastro destruiria o registro que o art. 37 da LGPD pressupõe. O volume é desprezível (dezenas de eventos por mês): manter custa ~0, apagar custa a prova.

**D5-d — Quem decide e quando.** O **PO** (controlador) ratifica a política e é o único que a altera (prazo, base legal, exceção). O **webmaster** executa a janela **anual de janeiro** e responde por ela. O **`@sec`** audita a execução no review anual, cobrando o evento `retention.*` do ano. Pedido de titular (art. 18) **antecipa** o procedimento para a conta afetada, sem esperar a janela.

**D5-e — Congelamento (*legal hold*).** Havendo disputa, denúncia, processo ou pedido de terceiro sobre um conteúdo, a conta e os eventos relacionados **não são minimizados** até a resolução. O congelamento é registrado (conta, motivo, data, quem decidiu) e tem precedência sobre D5-a.

### 8.3. Alternativas consideradas

| Alternativa | Custo / consequência | Por que foi descartada |
| :--- | :--- | :--- |
| **10 anos (prazo geral, CC art. 205)** | Guarda e-mail de ex-colaborador 3× mais tempo | É o prazo máximo, não o típico: só se justifica se a pretensão concreta for de 10 anos, e a do caso (reparação por publicação) é de 3. |
| **Retenção indefinida de tudo, "por responsabilização"** | Zero trabalho | Não é decisão, é ausência de decisão: mantém PII sem finalidade viva — exatamente o defeito que A6/L3 aponta. O indefinido aqui é só o evento **sem** PII (D5-c). |
| **Hard delete da conta ao desativar** | Um `DELETE` | Quebra a FK `audit_logs.actor_id` (`apps/api/src/db/schema.ts:53`), destrói a atribuição de conteúdo publicado e abre buraco na trilha; `revision_events` também referencia o autor. |
| **`DELETE` das linhas antigas de `audit_logs`** | A mesma janela de DDL de D5-b | Perde a prova de diligência sem ganho: o e-mail é a única PII e sai com `UPDATE`. Apagar o evento é irreversível e desnecessário. |
| **Anonimizar `users` e deixar a trilha intacta** | Metade do trabalho | Inútil: o snapshot do e-mail **na trilha** é o dado. A conta anonimizada não apaga nada. |
| **Coluna `pii_purged_at` ou tabela de política configurável** | Migração, schema, UI | Estado novo para uma política que muda 1×/ano e é executada por 1 pessoa; o runbook é a fonte e não custa migração. |
| **Cron de purga desde já** | Job com DDL + auditoria + testes | 2 contas e 135 eventos (dev): o custo de um job correto supera o de uma execução manual anual. Automatiza-se quando volume ou equipe justificarem. |

### 8.4. Consequências e trade-offs

- **Positivas:** itens 5 e 6 do checklist LGPD passam a ter prazo, processo, responsável e registro; a política é **executável hoje** (SQL no runbook, provado em cópia do banco — §8.6); `deleted_at`/`deleted_by` ganham semântica em vez de continuarem colunas mortas; a minimização preserva 100% da responsabilização (o evento não é tocado).
- **Negativas aceitas:** o e-mail de um ex-colaborador permanece por até 3 anos (escolha, não esquecimento); a minimização exige `DROP TRIGGER` — janela de DDL de segundos, sob manutenção, com o risco de esquecer de recriá-la (§8.5.4); a execução é **manual**, logo depende de disciplina anual — mitigada pelo calendário do webmaster e pela auditoria do `@sec` (R8).
- **Janela de propagação em backup (inevitável):** a minimização vale para o banco **vivo**. O snapshot mais antigo que ainda contém o dado original expira pelo *grandfather-father-son* em **até 4 semanas** (`scripts/backup-sqlite.mjs:38-39`) — esse é o prazo real de erradicação. Enquanto o bucket R2 não tiver ciclo de vida próprio, a cópia **offsite não expira** (R7).
- **Neutras:** nada muda em runtime; nenhum código, migração, env ou contrato do `@estudemarxismo/shared` é alterado.

### 8.5. Procedimento (contrato para o runbook)

Runbook operacional: `docs/runbooks/retencao-e-descarte-lgpd.md`. As regras que ele **tem** de cumprir:

1. **Ordem: primeiro contas, depois trilha.** Invertido, o evento `user.updated` que marca a desativação perderia o `metadata` (`active:false`) antes de a conta ser encontrada — e o relógio da conta depende dele.
2. **Fonte do relógio de `users` = o evento de desativação**, nunca `updated_at` (que muda em qualquer `PATCH` posterior):

   ```sql
   SELECT a.entity_id AS user_id, MAX(a.created_at) AS deactivated_at
     FROM audit_logs a
    WHERE a.action = 'user.updated'
      AND json_valid(a.metadata_json)
      AND json_extract(a.metadata_json, '$.active') = 0
    GROUP BY a.entity_id;
   ```

   Conta inativa **sem** evento correspondente (criada já inativa) → o runbook manda **listar e registrar** (`retention.users.skipped`) e tratar com o PO; **nunca** anonimizar por inferência.
3. **Anonimização** em uma transação, `deleted_by` = executor, e um evento `retention.users.anonymized` com `metadata` só de contagem (`{"count": n}`) — sem PII.
4. **Minimização da trilha:** `DROP TRIGGER trg_audit_logs_immutable_update` → `UPDATE audit_logs ...` → **recriar a trigger com o mesmo corpo da `0006`**, porém **sem `IF NOT EXISTS`** (que fail-alto se o `DROP` não tiver acontecido, em vez de mascarar) → `INSERT` de `retention.audit_logs.minimized` (contagem + cutoff + executor). Tudo em **uma** transação. Sem recriar, o próximo boot não a restaura (§8.1) e a trilha fica sem a proteção — o post-check do runbook (§6.1) conta as **2** triggers de `audit_logs`, que são as que este procedimento toca (as 2 de `revision_events` não são alteradas).
5. **A eliminação audita a si mesma:** cada execução grava 2 eventos (`retention.users.anonymized`, `retention.audit_logs.minimized`) com contagem, cutoff e executor. Esses eventos não têm PII, então não entram na própria minimização.
6. **Verificação pós-execução:** 0 contas inativas **fora** do prazo sem `deleted_at` (exceto as do bloco C, registradas em `retention.users.skipped`); 0 `actor_email_snapshot` com domínio real **abaixo** do cutoff; as **2** triggers de `audit_logs` presentes (com as 2 de `revision_events`, 4 no total); `PRAGMA integrity_check` = `ok`; e um `UPDATE` inócuo numa linha real (o mesmo valor) tem de **abortar** — é a única prova de que a trigger voltou.

### 8.6. Critérios de aceite (verificação obrigatória)

- [ ] ADR e runbook com o **mesmo** prazo, base legal e ordem de execução — divergência é bug de documentação, e o runbook é a cópia operacional, não a fonte.
- [ ] Toda afirmação desta emenda com evidência `path:line` existente no HEAD da branch.
- [ ] O SQL do runbook executa **de ponta a ponta em cópia descartável do banco** (nunca no banco de produção): anonimização, minimização, recriação das triggers e post-check, com saída real transcrita no runbook.
- [ ] Depois da execução, `UPDATE`/`DELETE` em `audit_logs` continuam abortando (prova de que a trigger voltou).
- [ ] Os 2 eventos `retention.*` aparecem na trilha, com contagem e cutoff.
- [ ] `npx -y markdownlint-cli2@0.24.2` → `0 issues` nos arquivos tocados.
- [ ] Mapa `fechados` dos reviews de auth (**A6**) e LGPD (**L3**) aponta para o commit deste par de documentos.

### 8.7. Ações do dono

1. **Ratificar a política** — prazo de 3 anos, base legal da §8.2, retenção indefinida do evento pseudonimizado (D5-c). É decisão de controlador; enquanto não ratificar, a emenda fica `Proposto`.
2. **Ciclo de vida no bucket R2** (`BACKUP_R2_PREFIX`, `docs/runbooks/backup-restore.md` §3.2): expirar os objetos com a mesma janela dos backups locais. Sem isso, a cópia *offsite* ignora a política (R7) — é ação de painel, não de código.
3. **Primeira execução da janela anual** — janeiro, pelo webmaster, seguindo o runbook, com o evento `retention.*` como comprovante.
