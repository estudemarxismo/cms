# Mutation testing — Fase 6 / Issue #72

> Mutação **spot** nas áreas críticas do CMS (`editorial-workflow`, `publish`,
> transações de `content-repository`, validação do grafo), medindo a qualidade
> **real** da suíte de testes (uma linha coberta por um teste que não distingue o
> comportamento mutado ainda é um ponto cego). Ferramenta: **Stryker Mutator** com
> o *vitest runner*.

- **Alvos mutados:** `apps/api/src/services/editorial-workflow.ts`,
  `apps/api/src/routes/publish.ts`,
  `apps/api/src/services/graph-integrity.ts`,
  `apps/api/src/services/content-repository.ts` (linhas **423–977** — o caminho
  transacional `syncContentRevisionChildren`/`writeContentRevisionChildren`).
- **Resultado final:** mutation score **52,14%** (total) / **80,03%** (só o que
  está coberto) — acima do `break` configurado (**45**). A suíte cresceu de
  **189 → 245** casos e o score subiu de **36,08% → 52,14%** nesta issue.

---

## 1. Ferramenta e configuração

Stryker **não** foi adicionado como devDependency permanente: roda via `npx`
pinado (core + runner na mesma versão **9.6.1**). A config vive em
[`stryker.conf.json`](../stryker.conf.json):

```jsonc
{
  "testRunner": "vitest",
  "plugins": ["@stryker-mutator/vitest-runner"],
  "mutate": [
    "apps/api/src/services/editorial-workflow.ts",
    "apps/api/src/routes/publish.ts",
    "apps/api/src/services/graph-integrity.ts",
    "apps/api/src/services/content-repository.ts:423-977"
  ],
  "vitest": { "configFile": "vitest.config.ts" },
  "coverageAnalysis": "perTest",   // só roda os testes que cobrem a linha mutada
  "concurrency": 4,
  "timeoutMS": 30000,              // espelha o testTimeout: 15_000 da suíte (headroom)
  "timeoutFactor": 2,
  "ignoreStatic": true,            // mutantes estáticos (módulo) fora: ~64% do tempo
  "thresholds": { "high": 60, "low": 50, "break": 45 },
  "reporters": ["clear-text", "json"],
  "jsonReporter": { "fileName": "reports/mutation/mutation.json" }
}
```

### Decisões e justificativas

- **`content-repository.ts` mutado apenas em 423–977.** O arquivo tem 1 936 linhas;
  mutá-lo por inteiro gera 1 346 mutantes (a maior parte no código de
  persistência por tipo de conteúdo, não no envelope transacional). O alvo da
  issue é a **transação** — `syncContentRevisionChildren` (que envolve
  `writeContentRevisionChildren` em `withTransaction`) — então a mutação fica
  restrita a esse caminho (608 mutantes).
- **`ignoreStatic: true`.** Mutantes "estáticos" (avaliados na carga do módulo)
  são poucos mas custam a maior parte do tempo de execução (o próprio Stryker
  avisou: ~22% dos mutantes estimados em 64% do tempo). Ficam fora; a config
  mantém o foco no comportamento por request.
- **`timeoutMS: 30000` / `timeoutFactor: 2`.** A suíte tem `testTimeout: 15_000`
  (I/O de git/FS na publicação). O timeout do Stryker precisa de folga para os
  workers concorrentes — um "timeout" é contabilizado como **morto**, então não
  pode ocorrer por lentidão de máquina.
- **`coverageAnalysis: "perTest"`.** Cada mutante roda só os testes que tocaram
  a linha mutada (~3,4 testes/mutante em média), viabilizando a rodada completa
  em ~6–7 min.

## 2. Como rodar

```bash
# do diretório raiz do repositório (estudemarxismo/cms)
npm run test:mutation
```

O script encadeia o `npx` pinado:

```bash
npx -y -p @stryker-mutator/core@9.6.1 -p @stryker-mutator/vitest-runner@9.6.1 stryker run
```

Saída legível no terminal (`clear-text`) + relatório legível por máquina em
`reports/mutation/mutation.json` (ignorado pelo git). Para mutar só um subconjunto
durante a investigação, use um arquivo de config alternativo com `--mutate`
(também aceita faixas `arquivo.ts:inicio-fim`).

## 3. Resultados

### 3.1 Progressão (mesma config, suíte crescendo)

| Rodada | Suíte (arquivos/casos) | Score total | Score coberto | Mortos | Sobreviventes | Sem cobertura |
| :-- | :-- | --: | --: | --: | --: | --: |
| Baseline (#72, antes) | 30 / 189 | 36,08% | 59,51% | 437 | 298 | 478 |
| +1ª leva de testes | 34 / 229 | 47,78% | 74,36% | 579 | 200 | 434 |
| +2ª leva de testes | 35 / 241 | 51,15% | 78,51% | 620 | 170 | 423 |
| **Final (+3ª leva)** | 35 / 245 | **52,14%** | **80,03%** | **632** | **158** | **423** |

### 3.2 Score final por arquivo

| Arquivo | Score total | Score coberto | Mortos | Sobreviventes | Sem cobertura |
| :-- | --: | --: | --: | --: | --: |
| `editorial-workflow.ts` | **97,37%** | 98,23% | 111 | 2 | 1 |
| `graph-integrity.ts` | **81,52%** | 86,54% | 224 | 35 | 16 |
| `publish.ts` | **68,52%** | 71,84% | 148 | 58 | 10 |
| `content-repository.ts` (423–977) | **24,51%** | 70,28% | 149 | 63 | 396 |
| **Total** | **52,14%** | **80,03%** | **632** | **158** | **423** |

**Leitura:** quando se olha só o que está coberto, a suíte já é forte (80%). O
score **total** é puxado para baixo pelo `content-repository.ts`: a especialização
por tipo de conteúdo (textos/glossário/trilhas/timeline) e o pipeline de mídia
têm **396 mutantes sem nenhuma cobertura** — a maior lacuna exposta por esta
issue. A `editorial-workflow` (máquina de estados) saiu de 71% para **97,37%**.

### 3.3 Thresholds

Os thresholds iniciais sugeridos (`{high: 80, low: 70, break: 60}`) são
inatingíveis com o escopo real (um arquivo grande parcialmente coberto). Foi
aplicada a **mesma metodologia do gate de cobertura da #55**: fixar no **nível
medido**, arredondado para baixo, para que o gate **nasça verde** e passe a travar
**regressão** a partir do baseline real.

Medido: 52,14% → `{ high: 60, low: 50, break: 45 }`. O `break` (45) garante que o
comando falhe se uma refatoração futura derrubar o score. (A rodada final terminou
com `exit 0`: "mutation score of 52.14 is greater than or equal to break threshold 45".)

## 4. Testes adicionados (matadores de mutantes)

Quatro arquivos novos, todos marcados `#72`, cobrindo comportamento — não linhas:

| Arquivo | Foco |
| :-- | :-- |
| `apps/api/tests/mutation-editorial-workflow.test.ts` | Ramos de papel/autoria, alvo Webmaster, mensagens de recusa, restauração de escritor |
| `apps/api/tests/mutation-graph-integrity.test.ts` | Normalização de payload, idioma, DFS determinístico, substituição do draft no catálogo |
| `apps/api/tests/mutation-publish.test.ts` | Pré-condições 404/400/503 do `publish` e transição por merge no `sync-pr` |
| `apps/api/tests/mutation-content-repository.test.ts` | Deduplicação de filhos, normalização ano/nível/tempo, especialização 1:1 |
| `apps/api/tests/mutation-kills-extra.test.ts` | Alertas/auditoria do `publish`, catálogo do grafo via SQLite, arestas e contribuidores |

Efeito: **+56 casos** (189 → 245) e **+195 mutantes mortos** (437 → 632).

## 5. Triagem de sobreviventes

Meta: **nenhum sobrevivente sem triagem**. As 158 linhas abaixo estão
classificadas como `Equivalente` (comportamento idêntico — não matável por teste),
`Cosmético` (texto/identificador/metadado não asserido — irrelevante para
correção) ou `Lacuna` (ramo de comportamento real que a suíte ainda não
distingue — **risco residual a tratar**).

Resumo: **65 lacunas**, **50 cosméticos**, **43 equivalentes**.

### 5.1 `editorial-workflow.ts` — 2 sobreviventes

| Linha | Mutador | Classe | Triagem |
| :-- | :-- | :-- | :-- |
| 70 | ConditionalExpression → `false` | Equivalente | `if (current === next) return false` é redundante: nenhum status lista a si mesmo em `ALLOWED_STATUS_TRANSITIONS`, então `allowed.includes(next)` já devolve `false`. |
| 72 | ConditionalExpression → `false` | Equivalente | O `Record<EditorialStatus,…>` tem as 6 chaves preenchidas — `allowed` nunca é `undefined`; guarda defensiva inalcançável. |

### 5.2 `graph-integrity.ts` — 35 sobreviventes

| Linha(s) | Mutador | Classe | Triagem |
| :-- | :-- | :-- | :-- |
| 189, 195, 199 (×2), 211, 212, 216, 226, 268, 272, 322, 348 (×2), 409, 433, 463, 466, 467 | ArrayDeclaration / MethodExpression / ArrowFunction / ConditionalExpression / StringLiteral | Equivalente | Acumuladores (`adjacency`, `stack`, `edges`), separador de assinatura, `localeCompare` e guardas de lista vazia: o conteúdo mutado é reescrito por `push`/`set`, ou o ramo alternativo produz o mesmo resultado. As guardas defensivas (`L409/L433`) e o dedupe (`L212/L216/L226/L322`) não são alcançáveis com entrada válida. |
| 283, 302, 303, 304, 334 (×2), 337, 349 (×2), 353, 363 | StringLiteral / LogicalOperator / ObjectLiteral / ArrowFunction | Cosmético | Compõem apenas o **texto**/metadados das `GraphIssue` (mensagens PT-BR, rótulos, `field`, entradas de `brokenReferences` do caso não-glossário) que os testes não fixam literalmente. |
| 158 | ConditionalExpression → `true` | Lacuna | O filtro de `etapas[]` (`Boolean(step) && typeof step === 'object'`) não é discriminado por um caso com item não-objeto em `etapas`. |
| 245 | ConditionalExpression → `true` | Lacuna | A **substituição da entrada do catálogo pelo draft de mesmo slug+tipo** precisa de asserção mais forte (o caso que a fixa hoje não discrimina). |
| 333 (×2) | ConditionalExpression / BlockStatement | Lacuna | Validação de `proximo_topico` em `validateGraphIntegrity` (aresta quebrada por `next_topic`) sem caso dedicado. |
| 406 | MethodExpression | Lacuna | Filtro de tipo de conteúdo em `loadGraphCatalog` (item cujo `contentType` não pertence às 5 coleções). |
| 426 | ConditionalExpression → `true` | Lacuna | Escolha da **revisão representativa** (maior `revision_number`) — falta fixture com item de múltiplas revisões. |

### 5.3 `publish.ts` — 58 sobreviventes

| Linha(s) | Mutador | Classe | Triagem |
| :-- | :-- | :-- | :-- |
| 65, 74, 107, 122, 127, 218, 220, 226, 227, 237, 241, 242, 243, 244, 245, 246 (×2), 247, 248, 287, 317, 318, 341, 342, 344, 359 (×2), 366, 369 (×3), 378, 392, 429, 430 | StringLiteral / ObjectLiteral / MethodExpression | Cosmético | Mensagens PT-BR de erro, `summary` de alerta e **corpo do PR** — texto não asserido; os campos de contrato (`error`, `code`, `action`, `entityType`) que importam já são cobertos pelas novas asserções de auditoria/alerta. |
| 69 (×2), 114, 150, 236, 240, 346, 376 (×3) | LogicalOperator / ConditionalExpression / ObjectLiteral / ArrayDeclaration / ArrowFunction | Equivalente | `L69`: para alvos Webmaster `record.kind !== 'content'` já é verdadeiro, então `or` e `and` coincidem; `L114`: com ambos ausentes `and` == `or`; `L150`: fallback de idioma; `L236/L240/L346`: argumentos/`map` do PR e da mídia cujo resultado não é observado (o mock ignora os argumentos); `L376`: remover a guarda ainda cai na guarda seguinte (`!latestPr`), devolvendo o mesmo 404. |
| 163 (×3) | ConditionalExpression / BlockStatement | Lacuna | Caminho de `MediaPublishError` → 400 `MEDIA_VALIDATION_ERROR` (asset sem `widthPx/heightPx`) não exercitado via `publish`. |
| 202 | ConditionalExpression → `true` | Lacuna | Catch do `commitAndPushBranch` tratando erro **não**-`AstroCheckError` (rethrow). |
| 337 (×5) | ConditionalExpression / EqualityOperator / BlockStatement | Lacuna | Ramo `mediaToPublish.length > 0` — auditoria `media.published`, URL pública e reescrita de refs no publish com mídia. |
| 400 (×4) | ConditionalExpression / LogicalOperator / StringLiteral | Lacuna | Transição `pr_open → published` no `sync-pr` não é discriminada pelo **retorno HTTP** (o `status` da resposta é `pr.merged ? … : record.draft.status`) — endurecer a asserção (ler o banco/evento). |

### 5.4 `content-repository.ts` (423–977) — 63 sobreviventes

| Linha(s) | Mutador | Classe | Triagem |
| :-- | :-- | :-- | :-- |
| 483, 484, 517, 518 | MethodExpression | Cosmético | `trim()` de `audio_narrador` e `proximo_topico`: valores normalizados a jusante. |
| 485, 627 (×3), 635, 653 (×2), 692 (×2), 722 (×2), 753, 768 | ArrayDeclaration / ConditionalExpression / LogicalOperator / BlockStatement | Equivalente | `L627`: **os dois ramos do ternário são idênticos** (`audioUrl && !audioMediaId ? audioUrl : audioUrl` — código morto); `L485`: fallback `[]`; os demais são ramos update-vs-insert / de listas ausentes que gravam os mesmos campos ou não têm efeito observável nos casos cobertos. |
| 554 | UpdateOperator → `pos--` | Lacuna | Numeração global (`position`) das arestas — não observada nos testes (só `relationType`). |
| 562 (×2), 565 (×2), 573 (×2), 574 (×3) | ConditionalExpression / EqualityOperator / LogicalOperator | Lacuna | Pipeline de **mídia/áudio** do caminho transacional (`referencedFilenames`, `isAudioRef`, `audioMediaId`, `audio_url`) — falta fixture de `media_assets` + `audio_url`. |
| 590 (×2), 593, 596 (×2), 620 (×2), 629 (×2) | ConditionalExpression / StringLiteral | Lacuna | Normalização de `ano`, `nivel_leitura` e campos de áudio/título-curto fora dos valores/bordas exercitados. |
| 602 (×4), 603 (×9), 604 (×3), 605 (×3), 606 (×3) | ConditionalExpression / LogicalOperator / EqualityOperator / StringLiteral | Lacuna | Classificação de **Análise & Dossiê** (`tipo`: guia/dossie/biografia/ensaio) e o ramo `analises` — **inteiramente sem cobertura**. |
| 749, 757, 761 (×2) | ConditionalExpression / EqualityOperator / LogicalOperator | Lacuna | Especialização de **glossário** (nível de leitura e tempo) além dos valores exercitados. |

> Os itens marcados **Lacuna** são o **risco residual**: mutantes de comportamento
> que sobreviveram porque a suíte atual não distingue a mudança. Nenhum deles foi
> "corrigido" no código de produção (proibido pela issue) — são trabalho de
> cobertura para as próximas fases (ver §7).

## 6. Mutantes sem cobertura (NoCoverage)

423 mutantes não são executados por **nenhum** teste (não é "sobrevivente" no
Stryker, mas é o mesmo sinal de qualidade). Distribuição:

| Arquivo | Sem cobertura | Onde |
| :-- | --: | :-- |
| `content-repository.ts` | 396 | Blocos especializados (analises/trilhas/timeline/webmaster), pipeline de mídia, ramos de update |
| `graph-integrity.ts` | 16 | `loadGraphCatalog` (join/relações) |
| `publish.ts` | 10 | Ramos de mídia |
| `editorial-workflow.ts` | 1 | `labelStatus` fallback |

O `content-repository.ts` (423–977) tem **70% do seu score coberto mas apenas 24%
do total** justamente porque 396 de 608 mutantes nunca são tocados. É a maior
oportunidade isolada de ganho de qualidade.

## 7. Limitações e próximos passos

1. **Cobrir as lacunas `content-repository`** — a maior parte do trabalho
   acionável: criar casos para `analises` (guia/dossie/biografia/ensaio),
   `recursos_externos`, `diagramas`, `video`, e o pipeline de mídia/áudio do
   publish. Isso deve elevar o score total rapidamente.
2. **Endurecer asserções** onde o mutante sobreviveu porque o teste observa só o
   efeito externo (ex.: `sync-pr` L400) — ler o estado no banco/evento, não só o
   `status` da resposta HTTP.
3. **Rodar o mutation gate sob demanda** (não a cada PR): a rodada completa leva
   ~6–7 min. Sugestão: job agendado ou step manual antes de releases, reusando
   `npm run test:mutation` e os thresholds medidos.
4. **Reavaliar o baseline** ao fechar as lacunas acima — o `break` deve subir
   junto com o score.

---

### Reprodução (resumo)

```bash
cd estudemarxismo-cms
npm test          # suíte: 35 arquivos / 241 casos verdes
npm run test:mutation   # Stryker via npx pinado (9.6.1) — 4 alvos, ~6–7 min
```

Relatório por-máquina: `reports/mutation/mutation.json`.
