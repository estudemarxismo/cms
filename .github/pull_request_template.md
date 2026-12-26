<!--
  Template de PR — estudemarxismo/cms (metodologia v2).
  Preencha as 5 seções; não apague os títulos. O GATE 2 lê a linha "Closes #N"
  e a tabela de evidência de checks e o Accuracy Score.
-->

## Summary

<!-- O que muda e por quê (2–5 linhas). Aponte a spec, o review e o ADR. -->

- **Spec:** `docs/specs/<feature>.md` (`status: aprovado`)
- **UX:** `docs/ux/<feature>.md` (se `area: frontend`; senão `N/A`)
- **Review:** `docs/reviews/<feature>-review.md` (`verdict: APROVADO`, rodada `<n>`)
- **ADR:** `docs/adr/adr-NNNN-<slug>.md` (se houver decisão estrutural; senão `N/A`)

## Issue

Closes #N

## Risco

<!-- Triagem da spec. Qualquer SIM => risco alto (STRIDE completo no review). -->

| Pergunta | Sim/Não |
| :--- | :--- |
| Muda autenticação, autorização, papéis ou sessão? | |
| Trata PII novo ou dado de menor? | |
| Muda contrato cross-repo (`@estudemarxismo/shared`, MDX/frontmatter do site)? | |
| Mexe em dinheiro? | |
| Migração destrutiva ou irreversível? | |

- **`risco_provisorio` (spec):** `baixo` | `alto` · **`risco_efetivo` (review):** `baixo` | `alto`
- [ ] Migração nova: versão e checksum `sha256` conferidos no ledger `schema_migrations`
- [ ] `CHANGELOG.md` atualizado em `[Unreleased]` (e `version` bumpado se `feat`/`fix`; sem bump se `docs`/`chore`/`ci`)
- [ ] `@estudemarxismo/shared` alterado: release publicado (tag anotada no SHA aprovado da `main`) + pin exato nos consumidores — senão `N/A`

## Evidência de checks

<!-- Cole a saída determinística real: comando · versão · exit code · SHA.
     Uma linha por check; N/A explícito quando não roda neste repo/PR. -->

| Check | Comando · versão | Resultado |
| :--- | :--- | :--- |
| Testes | `npm test` | |
| Lint | `npm run lint` | |
| Typecheck | `npm run typecheck` | |
| Markdown | `npm run lint:md` | |
| Semgrep | | |
| Trivy | | |
| Gitleaks | | |

### Accuracy Score

<!-- Obrigatório no corpo do PR (regra do PO 22/12/2026; ver skill kanban-team-tracking,
     §"Handoff de entrega (@infra)"). Vale para o handoff em curso, nunca "para o próximo". -->

**Accuracy Score: <0–100>** — (afirmações técnicas verificadas por execução/leitura direta) ÷ (total de afirmações técnicas do documento), arredondado. Se < 100, liste as afirmações não verificadas e a ação que falta para fechá-las; se não for reconstruível, declare o motivo (e o que impede a verificação).

## Plano de rollback

<!-- Como desfazer se o merge quebrar produção, de forma executável por outra pessoa. -->

- **Código:** `git revert <sha do squash>` em PR de revert com `Closes #N` (perde o gate? não: entra pelo GATE 2 normal)
- **Banco/migração:** `N/A` ou o passo exato (`scripts/restore-sqlite.mjs`, ledger `schema_migrations`)
- **Deploy:** rollback de imagem no Coolify (ver `docs/runbooks/deploy-rollback.md`) e efeito no próximo publish
- **Dados:** algum dado fica órfão ou precisa de limpeza manual?
