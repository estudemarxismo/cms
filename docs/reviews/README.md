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
| [`publicacao-via-pr`](./publicacao-via-pr-review.md) | `REPROVADO` (1 alto) | 1 | `ceb2505..f930896` | 20/12/2026 |
| [`backup-restore-r2`](./backup-restore-r2-review.md) | `APROVADO` (5 médios) | 1 | `187daf0..f930896` | 20/12/2026 |
| [`autenticacao-e-rbac`](./autenticacao-rbac-review.md) | `APROVADO` (4 médios) | 1 | `574ed7a..f930896` | 20/12/2026 |
| [`estrutura-webmaster-workflow`](./webmaster-endpoints-review.md) | `APROVADO` (5 médios) | 1 | `41c8f96..f930896` | 20/12/2026 |
| [`lgpd-dados-pessoais`](./lgpd-dados-pessoais-review.md) | `APROVADO` (1 médio) | 1 | `574ed7a..f930896` | 20/12/2026 |
| [`copyright-mia`](./copyright-mia-review.md) | `APROVADO` (1 médio) | 1 | `d39f7f7..f930896` | 20/12/2026 |

## Referências

- [`TEMPLATE.md`](./TEMPLATE.md) — formato obrigatório.
- [`docs/specs/README.md`](../specs/README.md) — triagem de risco e `risco_efetivo`.
- [`docs/specs/TEMPLATE.md`](../specs/TEMPLATE.md) — §5 STRIDE.
- [`docs/release-paths.txt`](../release-paths.txt) — allowlist do GATE 2 (PR docs-only).
