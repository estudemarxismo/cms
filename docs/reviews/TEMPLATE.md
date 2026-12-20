---
feature: <slug-da-feature>
issue: "#N"
range: <base-sha>..<head-sha>
reviewed_at: 2026-12-20T00:00:00-03:00
verdict: <APROVADO|REPROVADO>
rounds: 1
findings:
  bloqueante: 0
  alto: 0
  medio: 0
  sugestao: 0
checks:
  tests: <PASS|FAIL|N/A>
  lint: <PASS|FAIL|N/A>
  semgrep: <PASS|FAIL|N/A>
  trivy: <PASS|FAIL|N/A>
  gitleaks: <PASS|FAIL|N/A>
fechados: []
---

<!--
  TEMPLATE de review do Estude Marxismo (CMS) — metodologia v2, @sec.
  Copie para docs/reviews/<feature>-review.md, preencha e remova estes comentários.
  Regras: docs/reviews/README.md. APROVADO exige bloqueante=0, alto=0 e nenhum
  check FAIL; MÉDIO/SUGESTÃO só como pendência com card id (t_XXXXXXXX).
  fechados: lista de {achado, commit, teste} — ver exemplo no bloco "Fechados".
-->

# Review — <feature>

- **Spec:** `docs/specs/<feature>.md`
- **Issue:** `#<N>` · **Branch:** `feat/issue-<N>-<slug>`
- **Range congelado:** `<base-sha>`..`<head-sha>`
- **Revisor:** @sec · **Rodada:** `<n>` · **Data:** `DD/MM/AAAA`

## Checks determinísticos

<!-- Cole a saída real, uma linha por check: comando · versão · exit code · contagem · SHA.
     N/A precisa de motivo + card. PASS só com o comando colado. -->

| Check | Comando · versão | Saída (exit · contagem) | SHA |
| :--- | :--- | :--- | :--- |
| Testes | `npm test` · vitest `<versão>` | `exit 0 · <N> passed` | `<head-sha>` |
| Lint | `npm run lint` · eslint `<versão>` | `exit 0 · 0 erros` | `<head-sha>` |
| Markdown | `npm run lint:md` · markdownlint-cli2 `0.24.2` | `exit 0 · 0 erros` | `<head-sha>` |
| Semgrep | `<comando> · <versão>` | `<PASS/FAIL/N/A — motivo (card)>` | `<head-sha>` |
| Trivy | `<comando> · <versão>` | `<PASS/FAIL/N/A — motivo (card)>` | `<head-sha>` |
| Gitleaks | `<comando> · v8.30.1>` | `<PASS/FAIL/N/A — motivo (card)>` | `<head-sha>` |

## Rodadas

### Rodada 1 — AAAA-MM-DD — `<veredito>`

| # | Severidade | Local (`Arquivo:linha`) | Achado | Evidência |
| :--- | :--- | :--- | :--- | :--- |
| A1 | `[ALTO]` | `<path:linha>` | `<o que está errado>` | `<como reproduzir / trecho>` |

<!-- Re-review: repita o bloco por rodada e mostre o antes -> depois do achado. -->

### Rodada 2 — AAAA-MM-DD — `<veredito>`

| # | Severidade | Local (`Arquivo:linha`) | Antes | Depois |
| :--- | :--- | :--- | :--- | :--- |
| A1 | `[ALTO]` | `<path:linha>` | `<achado/código anterior>` | `<correção verificada>` |

## Fechados

<!-- Espelho do frontmatter `fechados:`. Exemplo no YAML:
     fechados:
       - achado: "[ALTO] path:linha — descrição curta"
         commit: <sha do fix>
         teste: <arquivo de teste ou comando que prova o fechamento>
-->

| Achado | Commit | Teste |
| :--- | :--- | :--- |
| `<A1 — descrição>` | `<sha>` | `<tests/... ou comando>` |

## Pendências

<!-- MÉDIO e SUGESTÃO abertos. Card id é OBRIGATÓRIO: sem card não é pendência, é achado aberto. -->

| # | Severidade | Descrição | Card | Dono |
| :--- | :--- | :--- | :--- | :--- |
| P1 | `[MÉDIO]` | `<descrição>` | `t_XXXXXXXX` | `<@dev/@infra>` |

## LGPD

| # | Item | Resultado | Evidência / motivo do N/A |
| :--- | :--- | :--- | :--- |
| 1 | Base legal e finalidade | `<OK / N/A>` | `<...>` |
| 2 | Minimização | `<OK / N/A>` | `<...>` |
| 3 | PII em logs/URLs | `OK` | `<mascaramento / teste>` |
| 4 | Dado de menor | `N/A` | `sem dado de menor no ecossistema` |
| 5 | Retenção e descarte | `<OK / N/A>` | `<...>` |
| 6 | Direitos do titular | `<OK / N/A>` | `<...>` |
| 7 | Fixtures e ambientes não-produção | `OK` | `<TLD .test; E2E com DB próprio>` |

## STRIDE

<!-- Obrigatório se risco_efetivo: alto. Se baixo: "N/A — risco baixo (triagem sem SIM)". -->

| Categoria | Ameaça | Mitigação verificada | Evidência (`path:line`) / teste | Situação |
| :--- | :--- | :--- | :--- | :--- |
| **S** — Falsificação (Spoofing) | `<...>` | `<...>` | `<...>` | `<OK / achado A#>` |
| **T** — Adulteração (Tampering) | `<...>` | `<...>` | `<...>` | |
| **R** — Repúdio (Repudiation) | `<...>` | `<...>` | `<...>` | |
| **I** — Vazamento de dados (Information disclosure) | `<...>` | `<...>` | `<...>` | |
| **D** — Negação de serviço (Denial of service) | `<...>` | `<...>` | `<...>` | |
| **E** — Elevação de privilégio (Elevation of privilege) | `<...>` | `<...>` | `<...>` | |
