# Reviews — Revisão independente do `@sec` (`estudemarxismo/cms`)

`docs/reviews/` guarda o **review de cada feature**, escrito pelo **@sec** antes do GATE 2. É o artefato que transforma o veredito em prova: o que foi verificado, com qual comando, sobre qual range imutável de commits, o que foi encontrado e como cada achado foi fechado.

> **Regra v2:** merge squash no GATE 2 só com `docs/reviews/<feature>-review.md` e `verdict: APROVADO` — ou com o PO aceitando explicitamente o risco residual, registrado no card.

## Pipeline

```text
@dev (TDD) -> @sec (docs/reviews/<feature>-review.md) -> @documentador -> GATE 2 (PO autoriza; merge squash)
```

## Convenção

- **Arquivo:** `docs/reviews/<feature>-review.md` (ex.: `publicacao-via-pr-review.md`), mesmo `<feature>` da spec.
- **Template:** [`TEMPLATE.md`](./TEMPLATE.md).
- **Range congelado:** `range: <base>..<head>` com SHAs completos. O veredito vale para aquele range; `main` móvel não o invalida nem o amplia. Push novo ⇒ nova rodada sobre o novo `head`.
- **Uma linha por check determinístico:** comando · versão · exit code · contagem por severidade · SHA.
- **Honestidade do check:** check que ainda não existe no repo é registrado como `N/A — não instrumentado (card t_XXXXXXXX)`; nunca `PASS` inventado.

## Frontmatter

| Campo | Valores | Observação |
| :--- | :--- | :--- |
| `feature` | `kebab-case` | igual ao nome do arquivo, sem o sufixo `-review` |
| `issue` | `#<N>` | Issue do CMS |
| `range` | `<base-sha>..<head-sha>` | SHAs completos do range revisado |
| `reviewed_at` | ISO-8601 com fuso (`2026-12-20T01:30:00-03:00`) | instante do veredito |
| `verdict` | `APROVADO` · `REPROVADO` | regras abaixo |
| `rounds` | inteiro ≥ 1 | nº da rodada que produziu o veredito |
| `findings` | `bloqueante` · `alto` · `medio` · `sugestao` | contagem **aberta** na última rodada (em `APROVADO`: bloqueante e alto = 0) |
| `checks` | `tests` · `lint` · `semgrep` · `trivy` · `gitleaks` → `PASS` · `FAIL` · `N/A` | `PASS` só com o comando colado em `## Checks determinísticos` |
| `fechados` | lista `{achado, commit, teste}` | mapa achado → commit + teste que prova o fechamento |

## Regras do veredito

- **`APROVADO`** exige: `bloqueante: 0` e `alto: 0` abertos; `checks` sem `FAIL` (PASS ou N/A justificado); todo achado BLOQUEANTE/ALTO das rodadas anteriores em `fechados`; LGPD preenchida (com `N/A` explícito); STRIDE completo se `risco_efetivo: alto`.
- **`[BLOQUEANTE]` e `[ALTO]` sempre voltam** — reprovam a rodada, são corrigidos pelo `@dev` e só saem da contagem quando entram em `fechados` (commit + teste).
- **`[MÉDIO]` e `[SUGESTÃO]`** não reprovam, mas **só viram pendência com id de card** (`t_XXXXXXXX`, dono e título) na §Pendências. "Fica para depois" sem card é achado aberto.
- **Segredo** (credencial, chave, token em claro) = `[BLOQUEANTE]` independentemente do risco da feature → rotação + card `@infra`.
- **Circuit Breaker:** 3 rodadas `REPROVADO` na mesma feature ⇒ o `@sec` para e escala ao PO (não há 4ª rodada automática).
- **Retro-review** (feature já em produção na adoção da v2): veredito real, inclusive `REPROVADO`; achado sem fix ainda entra em `Pendências` com card proposto.

## Estrutura obrigatória

1. `## Checks determinísticos` — saída colada: comando · versão · exit code · contagem · SHA (testes, lint, markdown, Semgrep, Trivy, Gitleaks).
2. `## Rodadas` — uma subseção por rodada: achados com `Arquivo:linha`, severidade e evidência; nos re-reviews, o antes → depois.
3. `## Fechados` — espelho legível do `fechados:` do frontmatter (achado → commit + teste).
4. `## Pendências` — MÉDIO/SUGESTÃO com **card id obrigatório**, dono e prazo.
5. `## LGPD` — os 7 itens fixos abaixo, `N/A` explícito quando não se aplica.
6. `## STRIDE` — obrigatório se `risco_efetivo: alto`: 6 categorias com ameaça, mitigação e evidência; senão `N/A — risco baixo`.

### Checklist LGPD (7 itens)

| # | Item | `N/A` aceitável? |
| :--- | :--- | :--- |
| 1 | Base legal e finalidade do tratamento | sim, se não há tratamento novo |
| 2 | Minimização — só os campos necessários | sim |
| 3 | PII em logs/URLs (mascaramento de e-mail, query descartada) | não — sempre verificar |
| 4 | Dado de menor (*best interest*) | sim — hoje `N/A — sem dado de menor no ecossistema` |
| 5 | Retenção e descarte | sim |
| 6 | Direitos do titular (acesso/correção/eliminação) | sim |
| 7 | Fixtures e ambientes não-produção (TLD `.test`, sem e-mail real) | não — sempre verificar |

## Índice de reviews

| Feature | Veredito | Rodadas | Range | Data |
| :--- | :--- | :--- | :--- | :--- |
| webmaster-reorganizacao (#153) | APROVADO | 4 | 85a422b..781acdf | 20/12/2026 |
| ci-vitest-workers-e-min-release-age (PR #160) | APROVADO | 2 | 579a4a5..ef69d28 | 20/12/2026 |
| backup-degraded-r2 (PR #162) | APROVADO | 1 | 579a4a5..0d50398 | 20/12/2026 |
| push-protection-publish-422 (PR #180) | APROVADO | 1 | cc6af39..ce9379b | 24/12/2026 |
| push-protection-publish-422-followups (PR #186) | APROVADO | 3 | e707be8..326357d | 24/12/2026 |
| paleta-d8 (PR #202) | APROVADO | 1 | 66f05c6..705e55d | 24/12/2026 |
| redesign-shell-dashboard (PR #206) | APROVADO | 2 | 96d3588..3f77fb6 | 25/12/2026 |
| lockfile-emnapi (PR #213) | APROVADO | 1 | aa54cbf..5fc61a6 | 25/12/2026 |
| redesign-shell-dashboard-a12 (PR #214) | APROVADO | 1 | aa54cbf..074c6c4 | 25/12/2026 |
| mdxpreview-contrast-a8 (PR #212) | APROVADO | 1 | aa54cbf..e879bd6d | 25/12/2026 |
| a9-fraunces-woff2 (PR #209) | APROVADO | 1 | aa54cbf..49ccd7e | 25/12/2026 |
| a10-revision-events-index (PR #211) | APROVADO | 1 | aa54cbf..e4eeb7c | 25/12/2026 |
| a13-role-labels (PR #215) | APROVADO | 1 | aa54cbf..7177df8 | 25/12/2026 |
| followups-consolidado (PR #226) | APROVADO | 1 | 9507eb5..a2e2f725 | 25/12/2026 |
| release-0-15-1 (PR #228) | APROVADO | 1 | 96b5e96..84cf665 | 25/12/2026 |
| pipeline-conteudo-automerge (PR #232) | APROVADO | 2 | ee4b5b8..8185cd0 | 25/12/2026 |
| gate2-anti-forja-cms (PR #234) | APROVADO | 3 | ef307ac..6e15f60 | 25/12/2026 |
| gate2-anti-forja-schemas (cross-repo PR schemas#24) | APROVADO | 2 | 46530b90..1e41f03 | 25/12/2026 |
| gate2-base-ref-schemas (cross-repo PR schemas#25) | APROVADO | 3 | 2a7d391..49e6ab9 | 26/12/2026 |
| gate2-base-ref-cms (PR #235) | APROVADO | 3 | 2b7394d..c7cd15f | 26/12/2026 |
| gate2-anti-forja-env-cms (PR #240) | APROVADO | 1 | a9949cc..893396d | 26/12/2026 |
| gate2-anti-forja-env-schemas (cross-repo PR schemas#26) | APROVADO | 1 | 2a7d391..fcc07f2 | 26/12/2026 |
| gate2-anti-forja-step-env-cms (PR #243) | APROVADO | 1 | 8668277..d5bb3cf | 26/12/2026 |
| gate2-anti-forja-step-env-schemas (cross-repo PR schemas#27) | APROVADO | 1 | e8e9fc8..03f1150 | 26/12/2026 |
| gate2-prt-cms (PR #244) | APROVADO | 1 | ce90958..bb115b2 | 26/12/2026 |
| gate2-prt-schemas (cross-repo PR schemas#28) | APROVADO | 1 | 5d26ffc..d2271c9 | 26/12/2026 |
| pr-template-accuracy-cms (PR #239) | APROVADO | 1 | ce90958..8299932 | 26/12/2026 |

## Referências

- [`TEMPLATE.md`](./TEMPLATE.md) — formato obrigatório.
- [`docs/specs/README.md`](../specs/README.md) — triagem de risco e `risco_efetivo`.
- [`docs/specs/TEMPLATE.md`](../specs/TEMPLATE.md) — §5 STRIDE.
- [`docs/release-paths.txt`](../release-paths.txt) — allowlist do GATE 2 (PR docs-only).
