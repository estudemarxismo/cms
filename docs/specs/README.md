# Specs — Especificações de feature (`estudemarxismo/cms`)

`docs/specs/` guarda a **especificação técnica de cada feature**, escrita pelo **@arq** e aprovada no **GATE 1** antes de qualquer código de produção. É o contrato que o `@dev` implementa, que o `@ui-ux` detalha em `docs/ux/` (quando `area: frontend`) e que o `@sec` verifica em `docs/reviews/`.

> **Metodologia v2 (20/12/2026):** nenhuma feature nova entra em código sem spec com `status: aprovado`. Ficam fora deste fluxo as mudanças triviais (`docs`, `chore`, `ci`, `test`, `style`) e o hotfix de incidente — o hotfix registra a linha no `CHANGELOG.md` e gera a spec em seguida (`status: implementado`, retro-spec).

## Pipeline (onde a spec entra)

```text
@arq (docs/specs) -> @ui-ux (docs/ux, se area: frontend) -> GATE 1 (PO aprova)
  -> @dev (TDD) -> @sec (docs/reviews) -> @documentador -> GATE 2 (merge squash)
```

## Convenção

- **Arquivo:** `docs/specs/<feature>.md` — `<feature>` em `kebab-case`, igual ao campo `feature` do frontmatter e ao slug da branch (`feat/issue-<N>-<slug>`).
- **Um arquivo por feature.** `README.md` e `TEMPLATE.md` são reservados.
- **Template:** copie [`TEMPLATE.md`](./TEMPLATE.md), preencha e remova os comentários de orientação.
- **Retro-specs** (features que já estavam em produção quando a v2 foi adotada): `status: implementado`, evidência `path:line` em cada afirmação e `risco_efetivo` já preenchido pelo `@sec`.
- **Seções 1–10 são obrigatórias.** Onde não se aplica, escreva `N/A — <motivo>`; não apague a seção.

## Frontmatter

| Campo | Valores | Quem preenche | Quando |
| :--- | :--- | :--- | :--- |
| `feature` | `kebab-case` (igual ao nome do arquivo) | @arq | draft |
| `status` | `draft` · `aprovado` · `implementado` | @arq → PO → @dev/@sec | ver ciclo abaixo |
| `area` | `backend` · `frontend` · `infra` · `dados` · `seguranca` · `docs` | @arq | draft |
| `risco_provisorio` | `baixo` · `alto` | @arq | draft |
| `risco_efetivo` | `null` até o review; depois `baixo` · `alto` | @sec | review |
| `triagem.auth` | `true` · `false` | @arq | draft |
| `triagem.pii_menor` | `true` · `false` | @arq | draft |
| `triagem.contrato_cross_repo` | `true` · `false` | @arq | draft |
| `triagem.dinheiro` | `true` · `false` | @arq | draft |
| `triagem.migracao_destrutiva` | `true` · `false` | @arq | draft |
| `contrato` | semver de `@estudemarxismo/shared` exigido pela feature (ex.: `1.4.0`); `nenhum` se não muda contrato cross-repo | @arq | draft |
| `adr` | lista de ADRs relacionados (`[adr-0013, adr-0018]`) ou `[]` | @arq | draft → aprovado |
| `issue` | `#<N>` do `estudemarxismo/cms` (ou `—` enquanto não houver Issue) | @arq | draft |
| `branch` | `feat/issue-<N>-<slug>` ou `fix/issue-<N>-<slug>` | @arq | draft |
| `data` | `DD/MM/AAAA` da abertura do draft | @arq | draft |

`area` é a área **principal** da feature. Se ela tocar mais de uma, use a de maior risco e liste as demais em "Dentro do escopo" (§1).

## Triagem de risco — as 5 perguntas

Responder `true` em **qualquer** pergunta torna `risco_provisorio: alto`, o que obriga a **Modelagem de Ameaças STRIDE completa** na spec (§5 do template) e a revisão de `risco_efetivo` pelo `@sec`.

| Campo | Pergunta | Exemplos no ecossistema |
| :--- | :--- | :--- |
| `auth` | Muda autenticação, autorização, papéis/RBAC, sessão, token ou caminho de login? | JWKS/Cloudflare Access, RBAC de 3 papéis, guarda de rotas |
| `pii_menor` | Trata dado pessoal novo, dado de menor, ou muda exposição/retenção de PII? | `users`, `audit_logs.actor_email_snapshot`, drafts, logs |
| `contrato_cross_repo` | Muda contrato consumido por outro repo? | `@estudemarxismo/shared`, MDX/frontmatter, navegação/FAQ/categorias do site |
| `dinheiro` | Mexe em cobrança, pagamento ou valor financeiro? | (não se aplica hoje — projeto gratuito) |
| `migracao_destrutiva` | Inclui migração destrutiva/irreversível ou rebuild de tabela? | rebuild de `faq_items` (0010), `DROP`/`ALTER` sem volta |

Regras:

- `risco_provisorio` é a **triagem** (pode ser `baixo`). `risco_efetivo` é a decisão do `@sec` no review; se divergirem, a spec volta ao `@arq` para completar o STRIDE antes do GATE 2.
- **Segredo/credencial** nunca é "risco baixo": vaza ou toca em credencial → `[BLOQUEANTE]` no review, independentemente da triagem.
- `risco_efetivo: alto` ⇒ `## STRIDE` completo no `docs/reviews/<feature>-review.md`.

## Ciclo de status

| Transição | Quem | Marco | Efeito |
| :--- | :--- | :--- | :--- |
| `draft` | @arq | — | Spec em elaboração; `risco_efetivo: null`; circula no card |
| `draft` → `aprovado` | PO | **GATE 1** | Escopo congelado; o `@dev` pode começar; o `@ui-ux` entrega `docs/ux/<feature>.md` se `area: frontend` |
| `aprovado` → `implementado` | @dev / @sec | **GATE 2** (merge squash) | Spec vira registro histórico; não reescrever |

- **Mudou de escopo depois de aprovado?** A spec volta para `draft` com uma linha na seção `10. Histórico`, nova rodada no GATE 1 e novo `risco_provisorio`.
- **Spec `implementado` é imutável no escopo.** Correções factuais (`path:line`, typo) são permitidas e registradas em `10. Histórico`.

## Índice de specs

| Spec | Status | Risco efetivo | Contrato | Issue | ADRs |
| :--- | :--- | :--- | :--- | :--- | :--- |
| [`redesign-shell-dashboard.md`](./redesign-shell-dashboard.md) | `implementado` | `baixo` | `nenhum` | `#198` | [`adr-0019`](../adr/adr-0019-redesign-shell-sidebar-dashboard.md) |

Ao criar uma spec, adicione a linha acima em ordem de criação e mantenha `Status` igual ao frontmatter.

## Referências

- [`TEMPLATE.md`](./TEMPLATE.md) — formato obrigatório (seções 1–10).
- [`docs/adr/README.md`](../adr/README.md) — decisões estruturais (ADRs); a spec referencia ADRs, não os substitui.
- [`docs/ux/TEMPLATE.md`](../ux/TEMPLATE.md) — documento de UX obrigatório quando `area: frontend`.
- [`docs/reviews/TEMPLATE.md`](../reviews/TEMPLATE.md) — review do `@sec` (veredito, checks determinísticos, LGPD, STRIDE).
- [`docs/release-paths.txt`](../release-paths.txt) — allowlist do GATE 2 para PRs docs-only.
