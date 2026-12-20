---
feature: <slug-da-feature>
status: draft
area: backend
risco_provisorio: baixo
risco_efetivo: null
triagem:
  auth: false
  pii_menor: false
  contrato_cross_repo: false
  dinheiro: false
  migracao_destrutiva: false
contrato: nenhum
adr: []
issue: "#N"
branch: feat/issue-N-slug
data: DD/MM/AAAA
---

<!--
  TEMPLATE de spec do Estude Marxismo (CMS) — metodologia v2.
  Copie para docs/specs/<feature>.md, preencha e remova estes comentários.
  Valores válidos do frontmatter (detalhes em docs/specs/README.md):
    status: draft | aprovado | implementado
    area: backend | frontend | infra | dados | seguranca | docs
    risco_provisorio: baixo | alto      (qualquer SIM na triagem => alto)
    risco_efetivo: null até o review do @sec; depois baixo | alto
    triagem.*: true | false
    contrato: semver de @estudemarxismo/shared (ex.: 1.4.0) ou "nenhum"
    adr: [] ou [adr-0013, adr-0018]
  Seções 1–10 são obrigatórias. Onde não se aplica, escreva "N/A — <motivo>".
-->

# Spec — <feature> (<título legível da feature>)

## 1. Objetivo e escopo

- **Problema / motivação:** <o que dói hoje; em retro-spec, a evidência (`path:line`) que mostra o comportamento atual>
- **Objetivo:** <resultado verificável, em 1–3 frases>
- **Dentro do escopo:** <bullets objetivos — o que esta feature entrega>
- **Fora de escopo:** <bullets — o que explicitamente NÃO entra (evita crescer no meio da implementação)>
- **Usuários / papéis afetados:** <ex.: escritor, revisor, webmaster, público do site>

## 2. Contratos (entrada, saída, erros)

<!--
  Toda entrada externa (HTTP, webhook, arquivo, fila) é validada na fronteira,
  com princípio do menor privilégio. Use tipos estritos, JSON Schema/OpenAPI
  ou o schema Zod real do código (cite o arquivo).
-->

### 2.1 Entrada

| Origem | Contrato (tipo/schema) | Validação na fronteira | Autorização |
| :--- | :--- | :--- | :--- |
| `<ex.: POST /api/drafts>` | `<DraftPayloadSchema — packages/shared/...>` | `<Zod strict; limites de tamanho>` | `<papel exigido>` |

### 2.2 Saída

| Saída | Contrato | Campos-chave | Observações |
| :--- | :--- | :--- | :--- |
| `<ex.: 201 Draft>` | `<schema/tipo>` | `<campos>` | `<ex.: nunca expor PII>` |

### 2.3 Erros padronizados

Formato do corpo: `{ "error": "<CODE>", "message": "<pt-BR amigável>", "details"?: {...} }`.

| HTTP | `error` | Quando ocorre | Mensagem (pt-BR) |
| :--- | :--- | :--- | :--- |
| 400 | `VALIDATION_ERROR` | `<caso>` | `<texto>` |
| 401 | `UNAUTHENTICATED` | `<token ausente/inválido>` | `<texto>` |
| 403 | `USER_INACTIVE` · `USER_NOT_PROVISIONED` | `<usuário sem papel ativo>` | `<texto>` |
| 409 | `<CODE>` | `<conflito/concorrência>` | `<texto>` |

## 3. Regras de negócio e requisitos de performance

### 3.1 Regras de negócio

| # | Regra (testável) | Justificativa | Evidência / teste |
| :--- | :--- | :--- | :--- |
| R1 | <regra em voz afirmativa> | <por quê> | `<teste ou path:linha>` |

### 3.2 Performance

| Métrica | Alvo | Como medir |
| :--- | :--- | :--- |
| `<ex.: p95 de GET /api/drafts>` | `<ex.: < 200 ms com 5k drafts>` | `<bench, EXPLAIN QUERY PLAN, teste>` |

> Sem requisito específico? Registre `N/A — <motivo>` e informe o baseline observado.

## 4. Casos de borda

| # | Cenário | Comportamento esperado | Coberto por |
| :--- | :--- | :--- | :--- |
| B1 | `<entrada vazia, no limite ou duplicada>` | `<o que acontece>` | `<teste planejado>` |
| B2 | `<concorrência, retry, idempotência>` | | |
| B3 | `<falha de dependência externa>` | | |

## 5. Modelagem de ameaças (STRIDE)

<!--
  Obrigatório se risco_provisorio: alto (qualquer SIM na triagem).
  Se risco_provisorio: baixo, escreva: "N/A — risco baixo (triagem sem SIM)".
  Toda mitigação obrigatória precisa de evidência (path:line) ou teste.
-->

| Categoria | Ameaça (como o ataque ou erro explora) | Mitigação obrigatória | Evidência (`path:line`) ou teste |
| :--- | :--- | :--- | :--- |
| **S** — Falsificação (Spoofing) | `<ex.: chamar a API sem identidade válida>` | `<ex.: validar JWT por JWKS + issuer + audience>` | |
| **T** — Adulteração (Tampering) | `<ex.: alterar payload ou arquivo>` | `<ex.: assinatura HMAC, Zod strict, tamanho máximo>` | |
| **R** — Repúdio (Repudiation) | `<ex.: negar que publicou ou alterou>` | `<ex.: audit_logs com ator, alvo e timestamp>` | |
| **I** — Vazamento de dados (Information disclosure) | `<ex.: PII em log, resposta ou erro>` | `<ex.: mascarar e-mail; nunca devolver segredo>` | |
| **D** — Negação de serviço (Denial of service) | `<ex.: payload enorme, laço, lock longo>` | `<ex.: limite de tamanho, timeout, single-flight>` | |
| **E** — Elevação de privilégio (Elevation of privilege) | `<ex.: escritor chamando rota de webmaster>` | `<ex.: papel conferido no servidor; escopo por autor>` | |

## 6. Fluxos e máquina de estados

<!-- Obrigatório quando houver estado, autenticação, integração assíncrona ou transição crítica. Caso contrário: "N/A — <motivo>". -->

```mermaid
stateDiagram-v2
    [*] --> draft
    draft --> aprovado: GATE 1 (PO)
    aprovado --> implementado: GATE 2 (merge squash)
```

## 7. Especificação de integração

| Integração | Direção | Contrato / protocolo | Versão / pin | Permissões / segredo | Tratamento de falha |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `<ex.: @estudemarxismo/shared>` | consumidor | `<tipos/schemas usados>` | `<semver exato>` | `<nenhum>` | `<guarda de pin no CI>` |
| `<ex.: site (MDX/frontmatter/navegação)>` | produtor | `<formato do arquivo>` | `—` | `—` | `<validação no build do site>` |
| `<ex.: GitHub App>` | produtor | `<branch/PR/webhook>` | `—` | `<Contents:RW no site; installation token>` | `<retry / 409>` |

- **Envs novas:** `<nome · runtime-only ou build · onde configurar (Coolify/GitHub secrets)>` — ou `nenhuma`.
- **Migrações:** `<arquivo 00NN_<slug>.sql · destrutiva? sim/não · ledger schema_migrations sha256>` — ou `nenhuma`.
- **Contrato cross-repo:** `nenhum` ou a versão de `@estudemarxismo/shared` a publicar (tag anotada no SHA aprovado da `main`) + pin exato nos consumidores.

## 8. Critérios de aceite (testes obrigatórios)

- [ ] `<Critério 1 — verificável por teste automatizado; cite o arquivo/suíte esperado>`
- [ ] `<Critério 2 — cobre o caso de borda B1>`
- [ ] `<Critério 3 — regressão do fluxo existente que não pode quebrar>`
- [ ] `<Segurança: teste do controle citado no STRIDE (se risco alto)>`
- [ ] `<Observabilidade: log/auditoria no formato esperado (se aplicável)>`

> Cada critério vira pelo menos um teste no PR. O `@sec` confere a lista no `docs/reviews/<feature>-review.md`.

## 9. Premissas, ambiguidades e decisões abertas

| # | Tipo | Descrição | Decisão adotada / quem decide |
| :--- | :--- | :--- | :--- |
| P1 | Premissa | `<algo assumido por falta de informação na Issue>` | `@arq — confirmar com o PO` |
| D1 | Aberta | `<ponto que exige decisão do PO>` | `PO — GATE 1` |

## 10. Histórico

| Data | Status | Evento | Ref |
| :--- | :--- | :--- | :--- |
| DD/MM/AAAA | draft | Spec criada pelo @arq | `t_XXXXXXXX` |
