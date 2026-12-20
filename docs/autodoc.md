# Autodoc — API do CMS (TypeDoc)

Documentação estática gerada a partir dos docblocks TSDoc de `apps/api/src`.
Serve para saber **qual é o contrato público** de um módulo (`routes/`, `services/`,
camada Git, observabilidade) sem ler a implementação inteira.

Configuração em [`typedoc.json`](../typedoc.json). O HTML sai em `docs/api/`, que é
**gerado e gitignored** — o que se versiona é o `typedoc.json` e o baseline.

## Comandos

| Comando | O que faz |
| :--- | :--- |
| `npm run docs:build` | gera o HTML em `docs/api/` |
| `npm run docs:check` | roda o TypeDoc em modo validação e compara com `docs/typedoc-baseline.txt` |
| `npm run docs:baseline` | regrava o baseline com o estado atual do código |

`docs:check` falha em **warning novo** e também quando uma linha do baseline
**deixa de ocorrer** (baseline desatualizado — ele só encolhe). Para rodar sem
baseline nenhum:

```bash
node scripts/check-typedoc-baseline.mjs --strict   # TypeDoc com --treatWarningsAsErrors
```

## CI

O job `docs` do [`.github/workflows/ci.yml`](../.github/workflows/ci.yml) roda
`docs:build` + `docs:check` e publica o HTML como artefato `typedoc-api`
(retenção 7 dias). Ele **não** substitui o gate `check:exports-doc` (#66): aquele
exige que todo export público tenha docblock; este impede que a documentação
**piore** em relação ao que já existia.

## Escopo

- **Entrada:** `apps/api/src` inteiro (`entryPointStrategy: expand`).
- **Fora:** `apps/web` (os componentes React são documentados em
  [`padroes-componentes-e-decisoes.md`](./padroes-componentes-e-decisoes.md)),
  `apps/api/tests/` e `e2e/`.

## Dívida registrada no baseline (4 warnings — 20/12/2026)

`resolveCopyrightAuditFields` (`apps/api/src/routes/drafts.ts:70`) documenta
`@param payload`, `@param previous`, `@param actorId` e `@param now`, mas a
assinatura recebe **um único** objeto — `params: { payload, previous, actorId, now }`.
O TypeDoc acusa os quatro como "@param … not used".

Correção (dono: @dev, no próximo commit que tocar `routes/drafts.ts`): substituir
os quatro por `@param params` e descrever os campos na prosa do docblock; em
seguida `npm run docs:baseline` para zerar o arquivo.
