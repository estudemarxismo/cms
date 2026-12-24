# GATE 2 técnico — check do parecer do `@sec`

O GATE 2 sempre teve duas metades: **procedural** (o PO autoriza o merge squash) e
**técnica** (o GitHub impõe PR + checks verdes). O `docs/reviews/<feature>-review.md`
do `@sec` é a prova do review independente, mas até 24/12/2026 era só procedimental:
o ruleset `protege-main` deste repositório tem
`required_approving_review_count: 0` e o GitHub nunca registrou um review formal
(`GET /pulls/<N>/reviews` vazio em todos os PRs do histórico). Em 24/12 o PR
`cms#180` foi mergeado em squash **antes** de o parecer existir (card
`t_01ce5ce8`); o parecer retroativo entrou depois (`#182` → `08cce36`).

Este check fecha a metade técnica: se um PR **não** é docs-only e **não** traz um
parecer `APROVADO` cobrindo o seu head, o job fica vermelho.

## O que o check verifica

Fonte: `scripts/check-gate2-review.mjs` (sem dependências, roda em ~1 s).

1. **Isenções** (não exige parecer):
   - PR em `draft`;
   - autor bot (`dependabot[bot]`, `renovate[bot]`, `github-actions[bot]`);
   - rótulo em `GATE2_EXEMPT_LABELS` (default `gate2-exempt,skip-gate2`);
   - **docs-only**: todos os arquivos do diff estão na allowlist
     `docs/release-paths.txt` (irmã do GATE 2 reduzido).
2. **Parecer exigido** quando o diff toca código (`apps/**`, `src/**`,
   `scripts/**`, `packages/**`, `.github/**`… — tudo fora da allowlist).
   Vale um `docs/reviews/*-review.md` que:
   - tenha `verdict: APROVADO`;
   - declare `pr: "#N"` igual ao PR atual (**obrigatório** quando o campo existe —
     evita casar o parecer de outro PR cujo range é ancestral);
   - cubra o head do PR: `head:`/`range` iguais ao head, **ou** um ancestral do
     head cujo *drift* (commits entre o review e o head) toque só a allowlist
     (cobre o `@documentador` sincronizando docs depois do review). Push que
     mude **código** depois do review invalida o parecer — nova rodada.

O parecer é procurado **na `main`** (entra por PR docs-only **antes** do PR de
código, como já é a prática) e também no diff do próprio PR.

## Modos

| `GATE2_MODE` | Comportamento | Bloqueia merge? |
| :--- | :--- | :--- |
| `report` (**default**) | nunca falha o job; emite `::warning` + step summary | não |
| `enforce` | `exit 1` quando falta o parecer | só se o check estiver em `required_status_checks` |

O check nasce em **report-only**: não está no ruleset. Tornar bloqueante exige
**duas** mudanças, ambas com OK explícito do PO:

1. `GATE2_MODE: enforce` no workflow;
2. `GATE 2 — parecer @sec` na lista `required_status_checks` do ruleset
   `protege-main` (ver §Diff do ruleset abaixo).

## Validação (histórico real)

Execuções do script contra o histórico deste repositório:

| Cenário | PR/head | Esperado | Resultado |
| :--- | :--- | :--- | :--- |
| parecer existe, head == range head | `#180` (`ce9379b`) | PASS | PASS |
| parecer existe, head == range head | `#186` (`326357d`) | PASS | PASS |
| parecer na branch + drift docs-only | `#186` + commit docs | PASS | PASS |
| drift pós-review toca código | `#186` + commit de código | FAIL | FAIL |
| PR docs-only | `#192` | isento | isento |
| autor Dependabot | — | isento | isento |
| PR de código sem parecer | (simulado) | REPORT/FAIL | REPORT (`report`), FAIL (`enforce`) |

## Limites conhecidos

- **Bypass.** O ruleset `protege-main` lista `OrganizationAdmin` (e a integração
  do CMS) com `bypass_mode: always`. Um admin pode mesclar por cima de qualquer
  ruleset — inclusive deste check. Nenhum ruleset constrange o próprio admin;
  o que este check faz é tornar o caminho irregular **explícito e auditável**.
- **Parecer cross-repo.** No `schemas`, o review pode viver no repositório de
  origem (`docs/reviews` do `cms`/`site`). Este check só enxerga o repositório
  local; PRs nessa condição devem usar o rótulo de isenção até que a convenção
  seja fechada (ver card de governança).
- **Squash.** Os PRs entram por squash, então o head do PR nunca aparece no
  histórico da `main`: casar parecer por SHA só funciona contra o head vivo do
  PR (é o caso de uso) — nunca contra a `main`.

## Diff do ruleset (NÃO aplicado — depende do OK do PO)

```text
PATCH /repos/estudemarxismo/<repo>/rulesets/<id>
-  "required_approving_review_count": 0
+  "required_approving_review_count": 0            (decisão do PO; ver análise)
   ...
   "required_status_checks": [
     ...existentes...,
+    { "context": "GATE 2 — parecer @sec" }
   ]
```

## Operação

```bash
# rodar o check localmente (ex.: depurar um PR)
node scripts/check-gate2-review.mjs --repo estudemarxismo/cms --pr 186 \
  --base <base-sha> --head <head-sha> --author opedropontes --mode report
```
