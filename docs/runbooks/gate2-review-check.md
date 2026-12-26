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

O parecer é procurado **exclusivamente na `main`** (ref alvo `GATE2_TARGET_REF`,
por padrão `origin/main`; entra por PR docs-only **antes** do PR de código, como já
é a prática). Um `docs/reviews/*-review.md` que exista **só no diff do próprio PR**
é **ignorado** — um PR não pode forjar o próprio parecer (anti-forja; cards
`t_e3f23a2e`/`t_3625ab93`). A lista de pareceres vem de `git ls-tree <ref alvo>
docs/reviews` e o conteúdo de `git show <ref alvo>:<path>`; a árvore do PR nunca é
consultada (não há fallback para o disco/cwd — se o `git show` do ref alvo falhar, o
candidato é descartado).

## Anti-forja — de onde o gate roda

O check **não** executa o script da árvore do PR. O passo materializa o conteúdo
de `scripts/` a partir do **ref base confiável** (`GATE2_TARGET_REF`, por padrão
`origin/main`) num diretório temporário (`git archive`) e roda
`node <tmp>/scripts/check-gate2-review.mjs` de lá. Assim, um PR que adultere
`scripts/check-gate2-review.mjs` **não** consegue forjar o próprio veredito: o
gate que o julga é sempre o da `main`. Mesmo padrão anti-forja já aplicado nos
irmãos (`estudemarxismo/site` PR #114; `estudemarxismo/schemas`; card
`t_37f37a63`).

O `fetch-depth: 0` do checkout é mantido: o **código** do gate vem do ref base,
mas o script continua lendo o repositório (cwd) via `git show`/`merge-base`/
`diff` contra os SHAs do PR. O passo é *fail-closed*: se o ref base não tiver
`scripts/check-gate2-review.mjs`, o `git archive`/`test -f` falha e o job fica
vermelho.

A invariante é provada **comportamentalmente** em
`apps/api/tests/gate2-anti-forja.test.ts`: o teste parseia este workflow, extrai
o `run` do passo e o **executa** num repositório git temporário — script do ref
base com sentinela (`exit 7`), script forjado na árvore do PR com `exit 0`. E-A
prova que roda o do ref base (não o forjado); E-B (ref alvo inexistente) e E-C
(ref alvo sem o script) provam o *fail-closed*. Não é asserção de texto: um
reformat do YAML não quebra o teste e uma variante do bypass (`run:` inline fora
do bloco `|`) continua coberta (card `t_8fbe4e4c`, achado S1 do parecer do card
`t_a779790e`).

**Convenção de commit desta feature** (achado S2 do mesmo parecer): os commits
referenciam a **Issue de origem** na mensagem — `refs estudemarxismo/site#113` —
além do card do Kanban (`refs t_XXXXXXXX`), conforme a regra do PO "Issue criada
e referenciada no commit".

### Gatilho `pull_request_target` — anti-forja do próprio workflow

O passo acima protege o **código** do gate; faltava proteger a **definição** do
workflow. Em `pull_request` o GitHub executa o arquivo de workflow **trazido pelo
PR** (merge ref): um colaborador com push que editasse
`.github/workflows/gate2-review.yml` — trocando o `run:` do gate por `echo ok` —
neutralizaria o passo antes que ele rodasse, e o check obrigatório
`GATE 2 — parecer @sec` ficaria **verde sem parecer**.

O gatilho é `pull_request_target`: nesse evento o GitHub executa **sempre a
definição do branch padrão** (a `main`) — o workflow, e qualquer `actions/checkout`
sem `ref`, vêm do branch padrão do repositório base, nunca do PR
([docs: *Securely using `pull_request_target`*](https://docs.github.com/en/actions/reference/security/securely-using-pull_request_target)).
A edição trazida pelo PR é ignorada. O desenho do job observa os cuidados do evento:

- o **checkout é explícito** do branch padrão
  (`ref: github.event.repository.default_branch` — o mesmo ref de onde o GitHub tira
  a definição; nunca o head/merge ref do PR), com `fetch-depth: 0` e
  `persist-credentials: false`. O `ref:` de propósito **não** usa nenhuma expressão
  `github.event.pull_request.*`/`github.head_ref`: o gate nunca faz checkout de
  código do PR — é o que a regra Semgrep `pull-request-target-code-checkout` (gate
  obrigatório) procura, e o job falha *fail-closed* se `GATE2_TARGET_REF` deixar de
  ser o branch padrão;
- o **head do PR entra apenas como objeto git** (`git fetch` de
  `refs/pull/<N>/head`, disponível inclusive para PRs de fork), validado contra o
  `head.sha` do evento — *fail-closed*. Nada da árvore do PR é escrito em disco
  nem executado; o gate só lê os objetos (`git show`/`diff`/`merge-base`);
- os valores do evento entram **só por `env:`** (nunca interpolados no texto do
  `run:`), com `PR_NUMBER`/base ref validados; o token do job é de **leitura**
  (`contents` + `pull-requests: read`);
- o único código executado continua sendo `scripts/` materializado do ref base
  (§Anti-forja acima — redundante com o novo gatilho, mantido como defesa em
  profundidade).

A invariante de **forma** é afirmada em `apps/api/tests/gate2-trigger.test.ts`
(o gatilho é `pull_request_target`, não `pull_request`; checkout do branch padrão
sem `persist-credentials`; `refs/pull/<N>/head` validado contra `HEAD_SHA`). O
comportamento do runner não é exercido localmente — a prova ao vivo do desenho foi
feita no `site` (PR de prova `#146`, card `t_2b76109d`).

> Corolário operacional: como a definição vem da base, uma edição **deste
> workflow só passa a valer depois do merge** na `main`. Alterar o próprio gate
> não tem como ser testado pelo PR que o altera (valide em branch de prova ou
> depois do merge) — o gate não pode julgar a regra que ainda não está em vigor.

> **Pré-requisito de plataforma — Actions event policy (repo público).** Desde
> **02/12/2026** o GitHub **bloqueia o evento `pull_request_target` por padrão em
> repositórios públicos**, salvo quando uma **Actions event policy** aplicável o
> permite explicitamente. Sem a policy, o run deste workflow **nem começa**: morre
> em **`startup_failure` antes de qualquer job**, o contexto obrigatório
> `GATE 2 — parecer @sec` **não é publicado** e **todo PR fica `BLOCKED`** (só resta
> o bypass `OrganizationAdmin`, que ignora o ruleset inteiro). A policy aplicável
> (enforcement **Active**, condição `workflow_path` =
> `.github/workflows/gate2-review.yml`, regra `restrict_action_events` com
> `allowed_events: ["pull_request_target"]`) é **pré-requisito operacional** do
> gatilho — não entra em diff, é *setting*:
> `POST /repos/estudemarxismo/cms/actions/policies` (`gh api` precisa de permissão
> de **Administration** no repo). Conferência:
> `gh api repos/estudemarxismo/cms/actions/policies` (esperado: **1 policy ativa**).

## Modos

| `GATE2_MODE` | Comportamento | Bloqueia merge? |
| :--- | :--- | :--- |
| `report` | nunca falha o job; emite `::warning` + step summary | não |
| `enforce` (**default**) | `exit 1` quando falta o parecer | sim — o check está em `required_status_checks` |

O check nasceu em **report-only** e virou **bloqueante** em 26/12/2026 (decisão
D1 do PO). As duas mudanças exigidas foram aplicadas:

1. `GATE2_MODE: enforce` no workflow (este PR);
2. `GATE 2 — parecer @sec` na lista `required_status_checks` do ruleset
   `protege-main` pelo `@maestro` (ver §Diff do ruleset abaixo).

`report` continua disponível como rollback/depuração, mas exige mudar o workflow.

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

- **Anti-forja do passo *e* do workflow.** O passo do gate roda o **código** do
  ref base (§Anti-forja) e o **arquivo de workflow** também vem do ref base
  (§Gatilho `pull_request_target`): editar `.github/workflows/gate2-review.yml` no
  PR não neutraliza mais o check. Limite remanescente: o gatilho é
  `pull_request_target` com `branches: [main]`, então só PRs **contra a `main`**
  são avaliados — um PR cuja base seja outro branch não roda o gate (mesma
  limitação de antes e coerente com o ruleset `protege-main`, mas vale saber ao
  empilhar PRs).
- **Plataforma — `pull_request_target` bloqueado em repo público.** Desde
  **02/12/2026** o GitHub **bloqueia o evento por padrão em repositório público**;
  o gatilho só opera com a **Actions event policy** descrita em §Gatilho. **Se a
  policy nunca existir/sumir:** o run cai em **`startup_failure` antes de qualquer
  job**, o contexto `GATE 2 — parecer @sec` **não é reportado** e **todo PR fica
  `BLOCKED`** — sem alternativa além do bypass `OrganizationAdmin`. Onde conferir:
  `gh api repos/estudemarxismo/cms/actions/policies` (esperado: **1 policy ativa**
  com `workflow_path` = `.github/workflows/gate2-review.yml`).
- **Repositório público.** Com `persist-credentials: false` o `git fetch` do head é
  **anônimo** — funciona porque `site`/`cms`/`schemas` são públicos. Se um deles
  virar privado, o passo precisa de credencial de leitura e a decisão de
  `persist-credentials` tem de ser revista.
- **O gate não julga o próprio gate.** Como a definição do workflow vem da base,
  uma alteração deste arquivo só entra em vigor **depois do merge**: durante o PR
  que a altera, ainda roda a definição antiga da `main`. Alteração do gatilho/passo
  tem de ser validada em branch de prova ou depois do merge. Corolário: o PR que
  migra o gatilho **não consegue ficar verde no próprio check** (o contexto
  `GATE 2 — parecer @sec` não é reportado sem a policy e o PR fica `BLOCKED`) — o
  merge depende do bypass de `OrganizationAdmin`, com a decisão do PO no PR.
- **Auto-parecer no diff do PR.** O script aceita `docs/reviews/*-review.md` do
  diff do próprio PR (`listReviewDocs().inPr` + `readDoc(preferHead)`): um PR de
  código pode incluir o próprio parecer e satisfazer o check. Dívida registrada
  no site (card `t_e3f23a2e`, `[MÉDIO]`); vale igualmente para este repositório.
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

## Diff do ruleset (aplicado em 26/12/2026 — decisão D1 do PO)

```text
PATCH /repos/estudemarxismo/cms/rulesets/30055286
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
