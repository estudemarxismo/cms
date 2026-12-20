# ADR-0001 — Extração de `@estudemarxismo/shared` para o repositório `estudemarxismo/schemas`

- **Status:** Aprovado (16/12/2026)
- **Data:** 16/12/2026
- **Aprovação:** o dono (Pedro) aprovou este ADR e as 5 decisões da §11 em 16/12/2026 (registro no GitHub: CMS `#18` — comentário de aprovação; card Kanban `t_b02411cb`).
- **Card Kanban:** `t_b02411cb` (tenant `estudemarxismo`)
- **Nota de execução:** as 5 issues de execução decorrentes foram abertas em 16/12/2026 — CMS `#60` (PR-0), `#61` (PR-A), `#62` (PR-B), `#63` (PR-D) e site `#45` (PR-C). Ordem: PR-0 → PR-A → PR-B/PR-C → PR-D, antes de `#10`/`#52`.
- **Issues relacionadas:** CMS `#18` (épico de execução), CMS `#36` (mitigação interina — Etapa 0.1), site/CMS `#10` (Fase 2.4), `#52` (copyright nos schemas)
- **Autores:** @tl (Tech Lead) — a partir da Auditoria Squad Tech (15/12/2026) e decisão do dono (16/12/2026)
- **Decisão do dono já tomada (direção):** extrair para repositório próprio `estudemarxismo/schemas`; site **e** CMS passam a consumir o mesmo pacote → paridade garantida por construção.
- **Escopo deste documento:** plano/ADR somente. **Nada será implementado, commitado ou publicado** nesta etapa.

---

## 0. Fatos verificados (base do ADR)

Leitura direta dos dois repositórios (CMS `b826c57`, site `951fce2`):

| Fato | Evidência |
|---|---|
| CMS é monorepo npm workspaces (`apps/web`, `apps/api`, `packages/shared`) | `estudemarxismo-cms/package.json` (`workspaces: ["apps/*","packages/*"]`) |
| Pacote local `@estudemarxismo/shared` v0.1.0, `private: true`, build `tsc`, **zod `^3.25.76`** | `packages/shared/package.json`, `packages/shared/tsconfig.json` |
| `packages/shared` contém 3 módulos: `index.ts` (roles/RBAC/contratos de API/páginas/templates), `site-schemas.ts` (471 linhas), `media.ts` | `packages/shared/src/*` |
| `packages/shared/dist` é **gitignored** (build em CI/Docker) | `estudemarxismo-cms/.gitignore` |
| CMS resolve o shared por workspace (`"@estudemarxismo/shared": "*"` em `apps/api` e `apps/web`) | `apps/*/package.json` |
| Site importa zod via **`astro/zod`** (não instala `zod` diretamente) | `src/lib/content-schemas.ts:1`, `src/lib/study-storage.ts:1`, `src/lib/study-tracks.ts:1`; sem `zod` em `site/package.json` |
| Site tem **zod 4.6.7** hoisted no topo (`node_modules/zod`), sem cópia aninhada em `astro` | `estudemarxismo-site/package-lock.json` (`node_modules/zod` = 4.6.7) |
| CMS tem **zod 3.25.76** no topo | `estudemarxismo-cms/package-lock.json` (`node_modules/zod` = 3.25.76) |
| `content-schemas.ts` do site é importado por ~30 arquivos (`content.config.ts`, islands, páginas, testes) | `grep -rn content-schemas site/src site/tests` |
| Site usa os schemas na **Content Layer** (build-time) | `src/content.config.ts` (`schema: textoSchema` etc.) |
| Build do site = GH Actions (`ci.yml` + `deploy.yml`) → `wrangler@4` → Cloudflare Workers Static Assets | `.github/workflows/*` |
| CI do site roda `npm ci`, `npm audit --audit-level=high`, `npm audit signatures` | `site/.github/workflows/ci.yml` |
| Build do CMS = Docker multi-stage (`npm ci --include=dev` → `npm run build` → runner `node:24-alpine`) | `estudemarxismo-cms/Dockerfile` |
| Política do site: `.npmrc` com `save-exact=true`/`engine-strict=true`; proíbe instalar `zod` à parte ("usar `astro/zod` nativo… para evitar duplicidade"); Actions pinadas por SHA | `site/.npmrc`, `Docs/POLITICA_VERSOES_SEGURANCA.md` §3–§4 |
| Node: site `.node-version` = 26; CMS `.node-version` = 24; `engines` = `^24.11.0 \|\| ^26.0.0` | ambos os repos |

### Divergências reais já existentes (o risco nº 1 da auditoria)

| Aspecto | CMS (`packages/shared/src/site-schemas.ts`) | Site (`src/lib/content-schemas.ts`) |
|---|---|---|
| zod | 3.25.76 | 4.6.7 |
| `authorRefSchema.nome` | `z.string().trim().min(2)` | `z.string().min(2)` (**sem `.trim()`**) |
| datetimes | `z.string().datetime()` | `z.iso.datetime()` |
| URLs | `z.string().url()` | `z.url()` |
| issues custom | `code: z.ZodIssueCode.custom` | `code: 'custom'` |
| helpers só no CMS | `slugifyAuthorName`, `formatAuthorsList`, `parseAuthorsFromPayload`, `validateSiteContentPayload`, `resolveContentRelativePath`, `SITE_CONTENT_FORMAT`, `SITE_CONTENT_SCHEMAS`, `SiteContentType` | — |
| helpers só no site | — | `CATEGORY_META`, `CategoryMeta`, `CategoryToken`, `classifyHistoricalPeriod`, `HistoricalPeriod` |

> Consequência comportamental: um payload aceito no CMS pode ser rejeitado no build do site (e vice-versa). Não há teste de paridade hoje (o `#36`/Etapa 0.1 é justamente essa mitigação interina).

---

## 1. Estrutura do repositório `estudemarxismo/schemas`

### 1.1 Decisão recomendada

Repositório dedicado, pacote npm único com **módulos por domínio** e **subpath exports** (para o site importar só o que precisa). Build com **`tsc`** (igual ao atual `packages/shared`).

```text
estudemarxismo/schemas/
├── src/
│   ├── index.ts            # re-exporta todos os módulos (compatível com o import atual do CMS)
│   ├── content-schemas.ts  # contratos de conteúdo UNIFICADOS (ex-site-schemas.ts + ex-content-schemas.ts)
│   ├── roles.ts            # USER_ROLES, ROLE_PERMISSIONS, getAvailableDraftActions, enums editoriais
│   ├── api-contracts.ts    # DraftSchema, UserSchema, PageTemplate*, AuditLog, inputs de API (face CMS)
│   └── media.ts            # MEDIA_KINDS/limites/embeds (módulo atual)
├── tests/
│   ├── content-schemas.test.ts   # (migrado do CMS + site)
│   ├── media.test.ts
│   └── golden-payloads.test.ts   # payloads de ouro congelados (guardam o contrato contra regressão)
├── package.json
├── tsconfig.json
├── .npmrc                  # save-exact=true + engine-strict=true
├── README.md
├── CHANGELOG.md            # Conventional Changelog
├── AGENTS.md               # guardrails do repo (docs vivos, sem commit antes de aprovação)
└── .github/workflows/
    ├── ci.yml              # lint/typecheck/test/build em PR
    └── release.yml         # publica em tag vX.Y.Z
```

**`package.json` (esqueleto recomendado):**

```jsonc
{
  "name": "@estudemarxismo/shared",
  "version": "1.0.0",
  "private": false,
  "type": "module",
  "engines": { "node": "^24.11.0 || ^26.0.0" },
  "exports": {
    ".":         { "types": "./dist/index.d.ts",         "import": "./dist/index.js" },
    "./content": { "types": "./dist/content-schemas.d.ts","import": "./dist/content-schemas.js" },
    "./roles":   { "types": "./dist/roles.d.ts",         "import": "./dist/roles.js" },
    "./media":   { "types": "./dist/media.d.ts",         "import": "./dist/media.js" }
  },
  "files": ["dist"],
  "scripts": {
    "build": "tsc -p tsconfig.json",
    "typecheck": "tsc -p tsconfig.json --noEmit",
    "test": "vitest run",
    "prepublishOnly": "npm run build"
  },
  "peerDependencies": { "zod": "4.6.7" },
  "devDependencies": { "zod": "4.6.7", "typescript": "^5.9.3", "vitest": "^4.0.15" }
}
```

- **Nome do pacote:** **manter `@estudemarxismo/shared`** (recomendado). Motivo: zero churn de import no CMS (o nome já é usado em ~40 arquivos) e o termo continua correto ("contratos compartilhados"). O nome do repositório (`schemas`) não precisa igualar o nome do pacote. *Alternativa:* renomear para `@estudemarxismo/schemas` — mais "correto" semanticamente, mas força atualizar todos os imports do CMS; só vale a pena se fizermos codemod no mesmo PR.
- **`site-schemas.ts` vs `content-schemas.ts`:** unificar em **`content-schemas.ts`** (nome que o site já usa). O arquivo do CMS deixa de existir.
- **`private: false`** obrigatório para publicar (hoje é `private: true`).
- **Subpath `./content`** existe para o site importar apenas os schemas de conteúdo (não puxa `api-contracts`/`roles`).

### 1.2 Alternativas descartadas

| Alternativa | Por que descartada |
|---|---|
| Manter `packages/shared` no CMS e "espelhar" no site | É exatamente o drift atual (#18). Não resolve a causa-raiz. |
| Pacote único sem subpaths (tudo no `index`) | O site passaria a puxar contratos de API/páginas que não usa; dificulta tree-shaking e acopla o site a mudanças internas do CMS. |
| Mono-repo único (mover o site para dentro do CMS) | Reescrita de build/deploy (Astro+Workers vs Docker) desproporcional ao problema; fora de escopo. |

---

## 2. Unificação do zod (ponto crítico)

### 2.1 Decisão recomendada: **unificar no zod 4 (4.6.7); o CMS migra.**

**Quem fica para trás e por quê:** o site **não pode** voltar ao zod 3 — o Astro 7.4.14 embute/bundle zod 4 e expõe `astro/zod` (é de lá que o site importa). Rebaixar o site exigiria rebaixar o Astro, o que viola a política de versões e a stack aprovada. Logo, o **CMS migra de zod 3.25.76 → 4.6.7**, e o pacote `@estudemarxismo/shared` é publicado **em zod 4**.

**Instância única (sem conflito de majors):**

- O pacote declara `zod` como **`peerDependencies: { "zod": "4.6.7" }`** (pin exato) e importa `import { z } from 'zod'`.
- O site, hoje, já tem **zod 4.6.7 hoisted** (`node_modules/zod`), que é exatamente a instância que `astro/zod` reexporta. Ao adicionar `"zod": "4.6.7"` (pin exato) ao `site/package.json`, o npm reusa a **mesma** instância — **não há duplicação** (era o objetivo da regra da política).
- O CMS passa a ter `zod@4.6.7` (pin exato) no lugar de `^3.25.76`.
- **Não** usar bundling de zod dentro do pacote: duas instâncias de zod quebram tipos (`z.infer`, `RefinementCtx`) e a identidade de schema entre consumidores. **Peer dependency é a única opção sã.**

> **Reconciliação com a política do site:** `Docs/POLITICA_VERSOES_SEGURANCA.md` §4 diz "usar `astro/zod` nativo em vez de instalar `zod` à parte". A **intenção** é evitar duplicidade/divergência de versão — não proibir o import. A regra deve ser **emendada** para: *"o site pode declarar `zod` com pin exato **idêntico** ao bundlado pelo Astro, garantindo instância única; instalar `zod` em versão divergente continua proibido."* (Ação de doc, não de código.)

### 2.2 Caminho de migração do zod 3 → 4 (lado CMS)

APIs afetadas no código atual (levantadas por grep nos dois repos):

| Padrão zod 3 | Equivalente zod 4 | Ocorrências |
|---|---|---|
| `z.string().datetime()` | `z.iso.datetime()` (a forma antiga segue deprecada) | `provenanceFields.deleted_at` (site-schemas/content-schemas) |
| `z.string().url()` | `z.url()` | `fonte_url`, `href`, `prUrl`, `prUrl` em inputs |
| `z.string().email()` | `z.email()` | `UserSchema`, `CreateUserInputSchema` |
| `z.record(z.unknown())` | `z.record(z.string(), z.unknown())` (zod 4 exige chave + valor) | `DraftSchema.payload`, `CreateDraftInputSchema.payload`, `AuditLogSchema.metadata`, `ContentTemplateSchema.optionsSchema`, `PageTemplateSchema.optionsSchema`, `PageRevisionBlockInputSchema.config`, `CreatePageInputSchema.templateOptions`, `UpdatePageInputSchema.templateOptions` |
| `z.ZodIssueCode.custom` | `z.ZodIssueCode.custom` (permanece) ou `code: 'custom'` | `refineProvenance`, quizzes, timelines |

- A migração é **mecânica e pequena** (arquivos contados, não centenas). Os **46 testes do CMS** + **121 do site** são o gate de verificação.
- Recomenda-se fazer a migração zod do CMS como **PR isolado** (ver §5) para separar "bump de major do zod" de "mover pacote".

### 2.3 Alternativas descartadas

| Alternativa | Por que descartada |
|---|---|
| Pacote com zod 3 e site convertendo localmente | Site não consegue rodar zod 3 (Astro 7 = zod 4). Inviável. |
| Pacote com `peerDependencies: ">=3.25 <5"` (duplo suporte) | Schemas escritos uma vez usam APIs de um major só; não existe schema dual. Falso suporte. |
| Bundle de zod dentro do pacote | Duas instâncias → quebra de tipos e de identidade de schema. Descartado. |
| Manter majors separados e "adaptar na borda" | Reproduz o drift; contraria o objetivo do card. Descartado. |

---

## 3. Distribuição

### 3.1 Comparação

| Critério | **GitHub Packages (npm privado)** | **Dependência git (`git+https://…/schemas.git#vX.Y.Z`)** | Tarball em release | Submodule |
|---|---|---|---|---|
| Auth no `npm ci` do Docker (VPS) | `.npmrc` scoped + token; **BuildKit secret** (`--mount=type=secret`) | Token/SSH embutido ou deploy key montada; precisa **git** no stage de deps | URL autenticada + curl/wget manual | `git submodule update` com deploy key |
| Auth no GH Actions do site | `NODE_AUTH_TOKEN: ${{ secrets.GITHUB_TOKEN }}` + `permissions: packages: read` (nativo) | `GITHUB_TOKEN` no checkout já cobre repo privado da org | Secret na URL | `GITHUB_TOKEN` no checkout |
| Cache | `actions/setup-node` `cache: npm` (cache npm padrão) | cache npm de git deps (menos previsível) | cache manual | cache de submodule |
| Lockfile / reprodutibilidade | `resolved` + `integrity` (sha512) — **forte** | `resolved` = commit SHA (sem integrity sha512 do tarball) | `integrity` se usar `resolved` por URL | commit SHA |
| Build do pacote | Tarball **pré-buildado** (`dist` incluso) | Precisa `prepare` → `tsc` no install do consumidor (devDeps do pacote baixadas) | Pré-buildado | Precisa build manual |
| Semver/tags | Nativo | Tag no ref (`#vX.Y.Z`) | Tag no nome do asset | Tag do submodule |
| `npm audit signatures` (CI do site) | **Atenção:** GitHub Packages pode não servir assinaturas → risco de falha | git deps são ignoradas pelo audit signatures | idem | idem |
| Complexidade operacional | Média (registry + secret no Docker) | Média-baixa (mas exige git + auth no builder) | Alta (tooling próprio) | Baixa, mas anti-padrão |

### 3.2 Decisão recomendada: **GitHub Packages (npm privado da org)**

Motivos: comportamento de registry padrão (o `npm ci` continua igual, lockfile com `resolved`+`integrity`, `setup-node cache: npm` funciona), semver/tags nativos, e auth trivial no GH Actions via `GITHUB_TOKEN`. É o que melhor atende à política de **pinagem exata + reprodutibilidade**.

**Fallback:** se o secret de build no Docker/Coolify se mostrar inviável, usar **dependência git pinada por tag** (`git+https://github.com/estudemarxismo/schemas.git#v1.0.0`) — mais simples, porém exige adicionar `git` ao stage `deps` do Dockerfile e um mecanismo de auth (deploy key montada); e o pacote precisará de `prepare: tsc`.

**Configuração de consumo (padrão npm privado):**

```ini
# .npmrc (nos dois consumidores)
@estudemarxismo:registry=https://npm.pkg.github.com
//npm.pkg.github.com/:_authToken=${NODE_AUTH_TOKEN}
```

- **GH Actions (site):** `env: { NODE_AUTH_TOKEN: ${{ secrets.GITHUB_TOKEN }} }` e `permissions: { contents: read, packages: read }`.
- **Docker (CMS):** no stage `deps`, `RUN --mount=type=secret,id=npmrc,target=/root/.npmrc npm ci --include=dev` (BuildKit secret, não vaza para as camadas). O `Dockerfile` já usa `node:24-alpine`; **não** precisa de `git` nesse caminho.

### 3.3 Descartadas

- **Tarball em release:** exige tooling próprio (baixar, verificar, instalar); sem semver nativo; mais frágil.
- **Submodule:** anti-padrão para dependência de código; ignora lockfile; ruído de git. Descartado.

---

## 4. Versionamento e release

- **Semver + tags Git `vX.Y.Z`.** O pacote versiona **independente** dos consumidores.
- **Política de pinagem:** os **dois** consumidores pinam **versão exata** (`"@estudemarxismo/shared": "1.0.0"`, sem `^`/`~`), coerente com `save-exact=true` e com a POLITICA. O `zod` também entra com pin exato (`"4.6.7"`).
- **Fluxo de publicação:**
  1. Dev abre PR no `estudemarxismo/schemas` → `ci.yml` roda lint/typecheck/test/build.
  2. Merge na `main`.
  3. **Quem dispara:** o dono (Pedro) cria a tag/release `vX.Y.Z` (ou um `workflow_dispatch` do `release.yml`). Nada publica automaticamente sem aprovação (guardrail: sem commit/publicação antes de aprovação).
  4. `release.yml`: `npm ci` → `npm run build` → `npm publish` (com `NODE_AUTH_TOKEN`).
- **Checklist de release:** `CHANGELOG.md` atualizado (Conventional Changelog) · versão em `package.json` coerente com a tag · `dist` buildado · testes verdes · nota de breaking change quando `major`.
- **Cooldown:** por ser pacote **interno** (não do registry público), o cooldown de 7/90 dias da POLITICA **não se aplica** a ele — mas aplica-se ao `zod` e demais deps do pacote.

---

## 5. Passo-a-passo de migração (ordem de PRs)

> Princípio: manter **ambos os repos verdes** em cada passo; nada de "big bang".

**PR-0 (pré-requisito) — CMS: zod 3 → 4 (isolado).**
Migrar `packages/shared` + `apps/*` do zod 3.25.76 para 4.6.7 aplicando a tabela §2.2. Gate: `lint`, `typecheck`, `test` (46), `build` verdes. Sem mover pacote ainda — isola o risco do bump de major.

**PR-A — criar `estudemarxismo/schemas` e publicar `v1.0.0`.**
Portar os 3 módulos + testes; unificar `content-schemas.ts`; adicionar os helpers hoje só do CMS ao pacote; subpath exports; `ci.yml`/`release.yml`; publicar `1.0.0` no GitHub Packages.

**PR-B — CMS consome o pacote.**
Trocar a dep de workspace (`"*"`) por `"@estudemarxismo/shared": "1.0.0"` (registry); `.npmrc` scoped + secret no `Dockerfile`; **remover `packages/shared`** (recomendado). *Transição opcional:* manter `packages/shared` como *shim* `export * from '@estudemarxismo/shared'` por um ciclo, para reduzir o diff de imports; deletar no PR seguinte. Gate: 46 testes + build Docker local.

**PR-C — site consome o pacote.**
`site/package.json`: `"@estudemarxismo/shared": "1.0.0"` + `"zod": "4.6.7"` (pin exato) + `.npmrc` scoped. `src/lib/content-schemas.ts` passa a ser um **adaptador fino**:

```ts
// src/lib/content-schemas.ts (site) — passa a ser reexport + apresentação local
export * from '@estudemarxismo/shared/content';
// permanece LOCAL (apresentação/UI, não contrato de dados):
export { CATEGORY_META, /* CategoryMeta, CategoryToken */ } from './category-meta';
export { classifyHistoricalPeriod /*, HistoricalPeriod */ } from './historical-period';
```

Isso preserva os ~30 pontos de import existentes (zero churn) e mantém **apresentação fora do contrato**. `content.config.ts` continua importando daqui.

**PR-D — testes de contrato + aposentar o #36.**

- **#36 (teste de paridade) deixa de fazer sentido** como comparação CMS↔site: os dois agora importam **o mesmo pacote**. Recomendação: **retirar** o teste de paridade e substituí-lo por um **guard de drift de versão**: um check leve em cada repo que afirma que a versão pinada de `@estudemarxismo/shared` é a mesma nos dois consumidores (ex.: script no CI ou regra de agrupamento no Dependabot). Mantém-se, no pacote, a suíte `golden-payloads.test.ts` como *smoke* do contrato.
- **O que permanece local em cada repo:** no **site**, `CATEGORY_META`/`classifyHistoricalPeriod` (apresentação); no **CMS**, nada de schema (o pacote é a fonte única). Helpers de domínio do CMS (`slugifyAuthorName`, `formatAuthorsList`, `parseAuthorsFromPayload`, `validateSiteContentPayload`, `resolveContentRelativePath`) **migram para o pacote** (são contrato/utilitário, não apresentação).

---

## 6. Interações

- **`#52` (copyright altera os schemas):** **migrar antes**. Após a extração, `#52` edita **um** lugar (o pacote) e ambos os consumidores herdam. Se `#52` vier antes, teremos que migrar schemas já alterados nos dois lados (retrabalho e risco).
- **`#10` (Fase 2.4 — editores acrescentam campos):** **migrar antes** pelo mesmo motivo — os campos novos (glossário/trilhas/timeline) entram direto na fonte única. A extração é **S/M** e não deve atrasar `#10` de forma relevante; se `#10` já tiver começado, os novos campos devem ser adicionados **no pacote** (não no clone local).
- **Etapa 0.1 do board (`#36`):** permanece como mitigação interina **até** o PR-B/PR-C concluírem; depois é aposentada (§5, PR-D).
- **Impacto em CI/Docker/Workers:**
  - **Site (GH Actions):** adicionar `permissions: packages: read` + `NODE_AUTH_TOKEN`; verificar `npm audit signatures` (GitHub Packages pode não servir assinatura → possível ajuste de CI). `deploy.yml` (`wrangler`) inalterado.
  - **CMS (Docker):** `.npmrc` scoped + **BuildKit secret** no stage `deps`; sem `git` no builder. Build multi-stage inalterado fora disso.
  - **Workers (Static Assets):** sem impacto (site continua estático; o pacote é build-time).

---

## 7. Riscos e mitigações

| # | Risco | Prob. | Impacto | Mitigação |
|---|---|---|---|---|
| R1 | Auth do registry privado no **build Docker** da VPS (Coolify) | Média | Alto | BuildKit `--mount=type=secret,id=npmrc`; validar no PR-B com build local; **fallback** = dependência git pinada por tag |
| R2 | Quebras do bump **zod 3→4** no CMS | Média | Médio | PR-0 isolado; 46 testes + typecheck como gate; migrar por tabela §2.2 |
| R3 | `npm audit signatures` falhar por GitHub Packages | Média | Baixo | Ajustar/segmentar o step; documentar exceção do pacote interno |
| R4 | **Drift de versão** entre CMS e site (um sobe, o outro não) | Média | Alto | Guard de versão idêntica no CI (§5, PR-D) + Dependabot agrupando o pacote |
| R5 | Cache/invalidação no CI (setup-node) | Baixa | Baixo | `cache: npm` keyed pelo lockfile; `npm ci` sempre |
| R6 | Breaking change no pacote afetando consumidor | Baixa | Alto | Semver + CHANGELOG + pin exato (bump é decisão consciente) |
| R7 | Rollback durante a migração | Baixa | Médio | Manter o clone local (`packages/shared` / `content-schemas.ts`) até os **dois** consumidores verdes; reverter = re-apontar para o local |
| R8 | Site passar a puxar contratos de API do CMS | Baixa | Médio | Subpath `./content` isola o que o site importa |
| R9 | Divergência `CATEGORY_META` (site) vs `CATEGORY_META` (CMS `index.ts`, com `color`) | Baixa | Baixo | São conceitos distintos (apresentação no site; paleta no CMS) — manter separados e documentar |

---

## 8. Esforço estimado por etapa

| Etapa | Escopo | Esforço |
|---|---|---|
| PR-0 — CMS zod 3→4 | bump + ajustes §2.2 + testes | **M** |
| PR-A — criar repo + publicar 1.0.0 | estrutura, port, CI/release, publish | **M** |
| PR-B — CMS consome pacote | deps, `.npmrc`, Dockerfile secret, remover `packages/shared` | **M** |
| PR-C — site consome pacote | deps, adaptador, `.npmrc` scoped | **S** |
| PR-D — guard de versão + aposentar #36 | script CI + limpeza | **S** |
| Docs | ADR nos repos, emenda da POLITICA (§2.1), README/CHANGELOG do pacote | **S** |

---

## 9. Ordem de execução sugerida

```text
#36 (interino, se ainda não feito)
   └─► PR-0  CMS zod 3→4            [M]
         └─► PR-A  repo schemas + publish 1.0.0   [M]
               ├─► PR-B  CMS consome           [M]
               └─► PR-C  site consome          [S]   (B e C em paralelo, se possível)
                     └─► PR-D  guard de versão + aposentar #36   [S]
                           └─► então:  #10 (Fase 2.4)  e  #52 (copyright) sobre a fonte única
```

---

## 10. Resumo executivo (uma frase por eixo)

1. **Estrutura:** repositório `estudemarxismo/schemas`, pacote `tsc` com módulos por domínio e subpath exports (`./content`, `./roles`, `./media`), mantendo o nome `@estudemarxismo/shared` e unificando `site-schemas.ts`+`content-schemas.ts` em `content-schemas.ts`.
2. **Zod:** unificar no **zod 4.6.7** (o site não pode descer por causa do Astro 7) e **migrar o CMS**; o pacote declara `zod` como **peerDependency** pin exato, garantindo **instância única** nos dois consumidores (emendar a POLITICA §4).
3. **Distribuição:** **GitHub Packages (npm privado)** — `npm ci`/lockfile/cache preservados, auth nativa no GH Actions e via **BuildKit secret** no Docker; fallback = dependência git pinada por tag.
4. **Versionamento:** semver + tags `vX.Y.Z`, publicação disparada por release aprovado, **pin exato** nos dois consumidores.
5. **Migração:** ordem PR-0 (zod no CMS) → PR-A (repo+publish) → PR-B/PR-C (CMS/site consomem) → PR-D (guard de versão; **#36 aposentado**); apresentação (`CATEGORY_META`, `classifyHistoricalPeriod`) permanece local no site.
6. **Interações:** **migrar antes** de `#10` e `#52` (os campos novos e as mudanças de copyright passam a editar a fonte única).
7. **Riscos:** principal = auth do registry no Docker (mitigado por BuildKit secret + fallback git); guard de drift de versão cobre o risco de divergência entre consumidores.

**Recomendação em uma frase:** extrair para `estudemarxismo/schemas` publicado no **GitHub Packages** em **zod 4.6.7** (CMS migra), com **peerDependency** de instância única, **pin exato** nos dois consumidores, executando **PR-0 → PR-A → PR-B/PR-C → PR-D antes de `#10`/`#52`**.

---

## 11. Decisões do dono (APROVADAS em 16/12/2026)

Todas aprovadas pelo dono (Pedro) em 16/12/2026 (registro em CMS `#18`):

1. **Direção técnica aprovada:** repo `estudemarxismo/schemas`, zod 4, GitHub Packages, pin exato, ordem de PRs.
2. **Nome do pacote:** mantido `@estudemarxismo/shared` (recomendado).
3. **Emenda da POLITICA_VERSOES_SEGURANCA.md §4 autorizada:** permitir `zod` pinado idêntico ao bundlado pelo Astro; versões divergentes continuam proibidas.
4. **Uso de secret de build no Docker/Coolify autorizado** (fallback = dependência git pinada por tag, se indisponível).
5. **Release do pacote:** disparado pelo dono, via tag/release aprovada.

> **Imutabilidade:** este ADR está **aprovado e é imutável**. Qualquer mudança de rumo exige um **novo ADR** que marque este como *"Superseded by adr-NNNN"* (ver `docs/adr/README.md`).
