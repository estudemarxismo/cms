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
