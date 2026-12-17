# Handoff — Etapa 0: Contratos & Fundação

- **Projeto:** `estudemarxismo/cms` — painel editorial (`central.estudemarxismo.com.br`)
- **Bloco encerrado:** `Etapa 0 — Contratos & Fundação` — correções estruturais da auditoria
  *Squad Tech* (15/12/2026) que **bloqueavam as Fases 2.4/3**: paridade de schemas CMS↔Site, transações
  e máquina de estados no backend, publicação end-to-end (`publishDraft` na UI), validação referencial
  do grafo, pipeline de mídia, motor de publicação endurecido e infra de produção.
- **Período:** 16/12/2026 (03:54 → 15:00; milestone criado em 16/12/2026 03:13:53Z)
- **Status:** **concluída** — 16 issues fechadas; **1 issue herdada** (`#41`, escopo da Fase 2.4)
- **Milestone (GitHub):** [`Etapa 0 — Contratos & Fundação`](https://github.com/estudemarxismo/cms/milestone/8)
  (`milestone/8` — **aberto**: 16 fechadas / 1 aberta)
- **SHA final do bloco:** `2bbc683`
- **Issues concluídas:** `#18` (épico), `#36`, `#37`, `#38`, `#39`, `#40`, `#43`, `#44`, `#45`, `#46`,
  `#47`, `#60`, `#61`, `#62`, `#63` · **herdada:** `#41`
- **Commits de referência:** `42ca736`, `bf7720a`, `8dc12f5`, `8cca37b`, `57bc061`, `da5bccc`,
  `0098266`, `d7b3ad4`, `5e8ae93`, `69efaf5`, `fbd682b`, `23cb2b8`, `2bbc683`
- **Handoffs relacionados:** [Fase 0](HANDOFF_FASE_0_FUNDACAO_E_INFRA.md) ·
  [Fase 4](HANDOFF_FASE_4_HARDENING_E_GOLIVE.md) · [Fase 6](HANDOFF_FASE_6_EXCELENCIA.md) ·
  [Onda de Produção 17/12](HANDOFF_ONDA_PRODUCAO_17_12.md)

> **Nota de nomenclatura:** no Kanban e nos commits este bloco aparece como **`fase-2.7`** (label
> `fase-2.7: contratos-fundacao`) e como **"Etapa 0"** (milestone). As issues internas são numeradas
> `[Etapa 0.1]` … `[Etapa 0.12]`. É a **fundação** que a Fase 2.4 (editores estruturados) e a Fase 3
> (Webmaster) consomem.

---

## 1. Escopo entregue (issue → entrega → evidência)

| Issue | Título | SHA | CI run | Arquivos-chave |
| :--- | :--- | :--- | :--- | :--- |
| [`#60`](https://github.com/estudemarxismo/cms/issues/60) | `[#18/PR-0]` Migração do CMS para zod 4.6.7 (isolada) | `42ca736` | [`49713894610`](https://github.com/estudemarxismo/cms/actions/runs/49713894610) | `package.json`, `apps/api`, `apps/web`, [`../adr/adr-0001-extracao-shared.md`](../adr/adr-0001-extracao-shared.md) |
| [`#39`](https://github.com/estudemarxismo/cms/issues/39) | Etapa 0.4 — Máquina de estados inviolável (publish valida status; edição de `published`/`pr_open` bloqueada) | `bf7720a` | [`49717774129`](https://github.com/estudemarxismo/cms/actions/runs/49717774129) | `apps/api/src/services/editorial-workflow.ts` |
| [`#40`](https://github.com/estudemarxismo/cms/issues/40) | Etapa 0.5 — `resolveOrCreate*` idempotentes (`ON CONFLICT`) e `revision_number` sem race | `8dc12f5` | [`49719549371`](https://github.com/estudemarxismo/cms/actions/runs/49719549371) | `apps/api/src/services/content-repository.ts` |
| [`#38`](https://github.com/estudemarxismo/cms/issues/38) | Etapa 0.3 — Transações atômicas (`withTransaction`) nos fluxos multi-escrita | `8cca37b` | [`49722394787`](https://github.com/estudemarxismo/cms/actions/runs/49722394787) | [`../adr/adr-0002-transacoes-atomicas-escrita.md`](../adr/adr-0002-transacoes-atomicas-escrita.md) |
| [`#43`](https://github.com/estudemarxismo/cms/issues/43) | Etapa 0.8 — Validação referencial do grafo de conhecimento (publish + endpoint do editor) | `57bc061` | [`49723760010`](https://github.com/estudemarxismo/cms/actions/runs/49723760010) | `apps/api/src/services/graph-integrity.ts` |
| [`#62`](https://github.com/estudemarxismo/cms/issues/62) | `[#18/PR-B]` CMS consome `@estudemarxismo/shared@1.0.0` (GitHub Packages) e remove `packages/shared` | `da5bccc` | [`49808821572`](https://github.com/estudemarxismo/cms/actions/runs/49808821572) (**failure** — ver nota) | `.npmrc`, `.github/workflows/ci.yml`, remoção de `packages/shared` |
| [`#63`](https://github.com/estudemarxismo/cms/issues/63) | `[#18/PR-D]` Guard de versão idêntica do `shared` nos dois consumidores + aposentar `#36` | `0098266` | [`49810711381`](https://github.com/estudemarxismo/cms/actions/runs/49810711381) | `scripts/check-shared-pin.mjs`, `.github/workflows/ci.yml` |
| [`#47`](https://github.com/estudemarxismo/cms/issues/47) | Etapa 0.12 — Unificar modelo de deploy do site (Workers Builds × GitHub Actions) | `d7b3ad4` | [`49818425711`](https://github.com/estudemarxismo/cms/actions/runs/49818425711) | [`../adr/adr-0003-modelo-deploy-github-actions.md`](../adr/adr-0003-modelo-deploy-github-actions.md) |
| [`#37`](https://github.com/estudemarxismo/cms/issues/37) | Etapa 0.2 — ADR: domínio Webmaster no workflow editorial (2 alvos) | `5e8ae93` | [`49819344302`](https://github.com/estudemarxismo/cms/actions/runs/49819344302) | [`../adr/adr-0004-dominio-webmaster-workflow-editorial.md`](../adr/adr-0004-dominio-webmaster-workflow-editorial.md) |
| [`#46`](https://github.com/estudemarxismo/cms/issues/46) | Etapa 0.11 — Compose de produção endurecido (healthcheck, limits, logging, pin do cloudflared, guard `NODE_ENV`/`DEV_AUTH_EMAIL`) | `69efaf5` | [`49820429766`](https://github.com/estudemarxismo/cms/actions/runs/49820429766) | `docker-compose.yml`, `apps/api/src/index.ts` |
| [`#45`](https://github.com/estudemarxismo/cms/issues/45) | Etapa 0.10 — Motor de publicação endurecido (`astro check` pré-PR, webhook merge→`published`, mutex por `repoPath`, *prune* de `editorial/*`, token fora da URL) | `fbd682b` | [`49822633296`](https://github.com/estudemarxismo/cms/actions/runs/49822633296) | `apps/api/src/git/site-repo.ts`, `apps/api/src/routes/webhooks.ts` |
| [`#44`](https://github.com/estudemarxismo/cms/issues/44) | Etapa 0.9 — Pipeline de mídia (`publicUrl`, cópia de assets no publish, dedupe `sha256`, dimensões) | `23cb2b8` (+`2bbc683`) | [`49824538495`](https://github.com/estudemarxismo/cms/actions/runs/49824538495) (+[`49826870351`](https://github.com/estudemarxismo/cms/actions/runs/49826870351)) | `apps/api/src/services/media-publish.ts`, [`../adr/adr-0005-hospedagem-de-midia.md`](../adr/adr-0005-hospedagem-de-midia.md) |
| [`#36`](https://github.com/estudemarxismo/cms/issues/36) | Etapa 0.1 — Teste de paridade de schemas CMS↔Site no CI | **fechada como `NOT_PLANNED`** | — | aposentada pela `#63` (guard de versão idêntica do pacote extraído) |
| [`#61`](https://github.com/estudemarxismo/cms/issues/61) | `[#18/PR-A]` Criar `estudemarxismo/schemas` e publicar `@estudemarxismo/shared v1.0.0` | *(repo `schemas`, fora deste repositório)* | — | `estudemarxismo/schemas` (pacote publicado no GitHub Packages) |
| [`#18`](https://github.com/estudemarxismo/cms/issues/18) | Épico: avaliar extração do `shared` para repositório próprio | (épico — fechado em 17/12/2026 00:56:12Z) | — | execução em `#60`–`#63` |

**Notas de evidência:**

- **`da5bccc` (`#62`) teve CI vermelho** — o job `quality` falhou
  ([run `49808821572`](https://github.com/estudemarxismo/cms/actions/runs/49808821572)). A causa raiz
  não foi triada neste handoff: **não rastreado**. O commit seguinte (`0098266`) rodou verde. O
  workflow atual já traz a autenticação no registry privado
  ([`.github/workflows/ci.yml:22-24`](../../.github/workflows/ci.yml) — `permissions: packages: read` +
  `NODE_AUTH_TOKEN: ${{ secrets.GITHUB_TOKEN }}`), introduzida no próprio `da5bccc`.
- **`2bbc683` é o último commit do bloco** (uploader de mídia enviando `widthPx`/`heightPx`). O commit
  seguinte no tempo (`47bae54`, 15:20) já pertence ao bloco da Fase 4 (`#58`).
- **`#61` não tem commit neste repositório:** o pacote foi construído e publicado no repositório
  `estudemarxismo/schemas` (GitHub Packages) — ver o handoff/CHANGELOG daquele repositório.

---

## 2. Decisões consolidadas (ADRs tocados)

Cinco ADRs nasceram nesta etapa e são a **fonte da verdade** das decisões estruturais:

| ADR | Decisão | Status | Issue |
| :--- | :--- | :--- | :--- |
| [`adr-0001`](../adr/adr-0001-extracao-shared.md) | Extrair `@estudemarxismo/shared` para o repositório `estudemarxismo/schemas` | Aprovado (16/12/2026) | `#18` / `#60` |
| [`adr-0002`](../adr/adr-0002-transacoes-atomicas-escrita.md) | Transações atômicas (`withTransaction`) nos fluxos multi-escrita da API | Proposto | `#38` |
| [`adr-0003`](../adr/adr-0003-modelo-deploy-github-actions.md) | GitHub Actions como **modelo único** de deploy do site | Aprovado (16/12/2026) | `#47` |
| [`adr-0004`](../adr/adr-0004-dominio-webmaster-workflow-editorial.md) | Domínio Webmaster no workflow editorial — fluxo de **2 alvos** + autopublicação auditada | Aprovado (16/12/2026 — decisão do dono) | `#37` |
| [`adr-0005`](../adr/adr-0005-hospedagem-de-midia.md) | Hospedagem de mídia — assets commitados no repositório do site (R2/CDN como evolução) | Aprovado (16/12/2026 — decisão do dono) | `#44` |

Decisões de produto/infra tomadas fora de ADR (todas rastreáveis no código):

- **D-E0-1 — O `shared` é um pacote versionado, não um workspace.** `packages/shared` foi removido e o
  CMS passou a consumir `@estudemarxismo/shared@1.0.0` (depois `1.0.1`) do GitHub Packages, com
  **guard de versão idêntica** nos dois consumidores (`scripts/check-shared-pin.mjs`). *Fonte:* `da5bccc`,
  `0098266`, `97120dd` (Fase 4 / `#58`).
- **D-E0-2 — Publicação é um fluxo de PR, não um `UPDATE` no banco.** O `publish` valida a máquina de
  estados, roda `astro check` **antes** de abrir o PR e só marca `published` quando o webhook de merge
  chega. *Fonte:* `bf7720a`, `fbd682b`, `apps/api/src/routes/publish.ts`.
- **D-E0-3 — Escrita multi-tabela é sempre transacional.** `withTransaction` com aninhamento por
  `AsyncLocalStorage` + fila in-process; a rede (Git/GitHub) fica **fora** do `BEGIN`. *Fonte:* `8cca37b`,
  ADR-0002.
- **D-E0-4 — Idempotência por `ON CONFLICT`.** `resolveOrCreate*` e `revision_number` não dependem de
  *read-modify-write* — o publish pode ser repetido sem duplicar autores/tags/revisões. *Fonte:* `8dc12f5`.
- **D-E0-5 — Boot recusa configuração insegura.** O compose de produção tem guard que impede subir com
  `NODE_ENV` inconsistente ou `DEV_AUTH_EMAIL` definido em produção. *Fonte:* `69efaf5`,
  `apps/api/src/index.ts`.

---

## 3. Operações

- **Compose de produção endurecido (`#46`):** healthcheck no `cms`, `limits` de CPU/memória por serviço,
  logging com rotação, `cloudflared` pinado por versão
  (`cloudflare/cloudflared:2026.12.0` — [`docker-compose.yml:68`](../../docker-compose.yml)) e guard de
  boot. Ajuste operacional (não código) feito **nesta** etapa: o clone do site e o volume de dados
  passaram a ter volume persistente no compose.
- **Deploy do site unificado (`#47` / ADR-0003):** o deploy do `estudemarxismo/site` passou a ser
  **GitHub Actions** (não Workers Builds), com `wrangler` pinado por versão. O lado do `site` foi
  entregue no repositório dele; aqui ficou o ADR.
- **Guard de versão do `shared` no CI (`#63`):** exige o secret `SHARED_PIN_GUARD_TOKEN` nos dois
  repositórios (ação do dono, registrada no card `t_61b9cfbd`).
- **Runbooks aplicáveis:** [`../runbooks/deploy-rollback.md`](../runbooks/deploy-rollback.md),
  [`../runbooks/github-app.md`](../runbooks/github-app.md),
  [`../runbooks/rotacao-segredos.md`](../runbooks/rotacao-segredos.md).

---

## 4. Pendências

- **`#41` — [Etapa 0.6] Frontend: dispatcher por `targetType` + `StructureEditor`** (aberta,
  label `fase-2.7: contratos-fundacao`). É a **fundação dos editores estruturados da Fase 2.4** (`#10`,
  `#48`, `#49`, `#50`) — por isso o milestone `Etapa 0` permanece aberto com 1 issue.
- **Herdadas para a Fase 4** (executadas no bloco seguinte, ver
  [Fase 4](HANDOFF_FASE_4_HARDENING_E_GOLIVE.md)): `#53`–`#64`.
- **Ação do dono herdada:** secret `SHARED_PIN_GUARD_TOKEN` nos dois repositórios para o guard da `#63`.
- **Efeito colateral conhecido:** o publish dependia de `astro check` no clone — o endurecimento da
  `#45` expôs a fragilidade que virou os **P0 de 17/12** (ver
  [Onda de Produção 17/12](HANDOFF_ONDA_PRODUCAO_17_12.md) §3).

---

## 5. Como verificar (reprodutível)

```bash
npm install
npm run lint
npm run typecheck
npm test
npm run build
```

Pontos específicos desta etapa:

- **Máquina de estados (`#39`):** `npm test -- apps/api/tests` — os casos de `editorial-workflow`
  provam que editar/`publish` de revisão em `published`/`pr_open` é bloqueado.
- **Idempotência (`#40`):** os testes de `content-repository` provam que repetir o publish não duplica
  autores/revisões.
- **Grafo (`#43`):** publicar com referência inexistente deve devolver **409** `GRAPH_INTEGRITY` com a
  lista de problemas.
- **Guard do `shared` (`#63`):** `node scripts/check-shared-pin.mjs` (falha se as versões divergirem).
- **Guard de boot (`#46`):** suba com `NODE_ENV=production` e `DEV_AUTH_EMAIL` definido — o processo
  deve **recusar** o boot.

---

## 6. Estado da suíte no encerramento

Os números de suíte desta etapa não foram capturados em um único ponto de referência (o bloco tem 13
commits em ~11 h). O registro verificável por commit é o **CI**: todos os runs da tabela §1 fecharam
`success`, exceto `da5bccc` (`49808821572`, job `quality`), já discutido. O fechamento com números
explícitos aparece no handoff da [Fase 4](HANDOFF_FASE_4_HARDENING_E_GOLIVE.md).
