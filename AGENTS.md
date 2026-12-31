# AGENTS.md — Estude Marxismo · CMS (`estudemarxismo/cms`)

Regras para qualquer agente de IA (Hermes, Claude Code, Codex, Cursor, Copilot ou chat assistido) que atue neste repositório. **Metodologia v2**, adotada em 20/12/2026 (plano de adequação v2, decisões D2–D11). Este documento substitui integralmente a versão anterior do `AGENTS.md`.

## 1. Ecossistema

O **Estude Marxismo** (`estudemarxismo.com.br`) é uma plataforma educacional livre, gratuita, sem fins lucrativos, sob licença **CC BY-SA 4.0** e em PT-BR. A organização [`github.com/estudemarxismo`](https://github.com/estudemarxismo) tem **três repositórios**:

| Repositório | Domínio | Stack | Deploy |
| :--- | :--- | :--- | :--- |
| `estudemarxismo/cms` (este) | painel editorial e administrativo (`central.estudemarxismo.com.br`) | monorepo npm workspaces: `apps/api` (Node 24/26, Hono, `node:sqlite`, Drizzle, Zod) + `apps/web` (React 19, Vite, Tailwind CSS 4) | Docker/Coolify + Cloudflare Tunnel + Cloudflare Access (Zero Trust) |
| `estudemarxismo/site` | portal público (`estudemarxismo.com.br`) | Astro 7.4, React 19 (islands), Tailwind CSS 4, Pagefind | Cloudflare Workers (Static Assets) |
| `estudemarxismo/schemas` | pacote `@estudemarxismo/shared`: schemas Zod e contratos de API compartilhados | TypeScript, Zod `peerDependency` 4.6.7, Vitest | GitHub Packages (`npm.pkg.github.com`) |

Os demais repositórios do ecossistema têm o próprio `AGENTS.md`; no workspace local, o `AGENTS.md` da raiz aponta para os três.

### Contrato entre repos — por versão publicada

- `@estudemarxismo/shared` é a **fonte única** de schemas de conteúdo, papéis (`escritor`, `revisor`, `webmaster`), tipos de mídia e contratos de API. Cópia de schema em consumidor é proibida.
- Mudança de contrato **começa em `estudemarxismo/schemas`**: PR → review → release (`vX.Y.Z` em tag anotada no SHA aprovado da `main` → `release.yml` → GitHub Packages) → bump do pin **exato** nos consumidores (`apps/api/package.json` e `apps/web/package.json` aqui; `site/package.json` lá) dentro do range revisado.
- O ledger canônico das versões publicadas (versão → tag → SHA → issue) é `RELEASES.md` no repositório `schemas`; o pin vigente de cada consumidor está no respectivo `package.json`.
- Guard: `scripts/check-shared-pin.mjs` (CI) compara os pins dos dois consumidores e falha em drift.
- Publicação de conteúdo: o CMS serializa o rascunho (`.mdx`/`.md`/`.json`), valida contra o shared, cria um `git worktree` isolado do clone local do `site` e abre/atualiza um **PR via GitHub App**; o merge no `site` dispara o deploy.

### Leitura mínima (documentação viva)

- [docs/README.md](./docs/README.md) — índice geral da documentação.
- [docs/arquitetura-cms.md](./docs/arquitetura-cms.md) — arquitetura, auth, fluxo Git/PR, infraestrutura.
- [docs/modelagem-dados-der.md](./docs/modelagem-dados-der.md) — modelo relacional (SQLite/Drizzle).
- [docs/padroes-componentes-e-decisoes.md](./docs/padroes-componentes-e-decisoes.md) e [docs/auditoria-ux-formularios.md](./docs/auditoria-ux-formularios.md) — primitivos de formulário e decisões de UX.
- [docs/identidade-visual-estudio-modular.md](./docs/identidade-visual-estudio-modular.md) — identidade visual do CMS.
- [docs/adr/README.md](./docs/adr/README.md) — índice de ADRs.
- [docs/runbooks/](./docs/runbooks) e [docs/runbook-observabilidade.md](./docs/runbook-observabilidade.md) — operação (deploy/rollback, backup/restore, incidentes, GitHub App, rotação de segredos, manutenção).

## 2. Roster e pipeline

**@maestro** (orquestrador, não executa) e cinco especialistas:

| Perfil | Entrega | Artefato |
| :--- | :--- | :--- |
| `@arq` | spec técnica, ADR, contrato | `docs/specs/<feature>.md`, `docs/adr/adr-NNNN-<slug>.md` |
| `@ui-ux` | UX da feature (se `area: frontend`) e Design System | `docs/ux/<feature>.md` |
| `@dev` | implementação com TDD | código + testes no mesmo PR |
| `@sec` | review independente (AppSec + QA) | `docs/reviews/<feature>-review.md` |
| `@documentador` | documentos e release (README, `.env.example`, CHANGELOG, status de ADR, Autodoc) | commits `docs(...)` |
| `@infra` | CI/CD, segredos, governança do GitHub | workflows, settings, runbooks de infra |

Perfis extintos: `fe`, `be`, `tl`, `pm`, `qa` (QA absorvido pelo `@sec`).

Pipeline, nesta ordem:

```text
@arq (spec; ADR se decisão global)
  → @ui-ux (docs/ux, se area: frontend)
  → GATE 1 (PO aprova spec + UX)
  → @dev (TDD: RED → GREEN → REFACTOR)
  → @sec (docs/reviews/<feature>-review.md; veredito APROVADO/REPROVADO)
  → @documentador (docs sincronizadas, status de ADR, Autodoc, CHANGELOG)
  → GATE 2 (PO autoriza; merge squash do PR)
```

O `@documentador` entra **depois** do `@sec` aprovar e **antes** do GATE 2, e só altera arquivos de documentação.

## 3. Gates

### G0 — Plano

Antes de qualquer ação relevante (feature, refactor amplo, mudança de processo/infra, comando destrutivo), apresente um plano curto — passos, riscos, mitigação — e aguarde aprovação do PO. Nada destrutivo (apagar arquivos, `reset`, force-push, migração destrutiva) sem confirmação explícita.

### GATE 1 — Spec + UX

- Entrada: `docs/specs/<feature>.md` com frontmatter completo (`feature`, `status`, `area`, `risco_provisorio`, `risco_efetivo`, `triagem.*`, `contrato`, `adr`, `issue`, `branch`, `data`) e triagem das cinco perguntas: **muda auth? trata PII/menor? muda contrato cross-repo? mexe em dinheiro? migração destrutiva?** Qualquer `true` ⇒ `risco_provisorio: alto` ⇒ STRIDE completo.
- Se `area: frontend`: `docs/ux/<feature>.md` aprovado junto com a spec.
- Efeito: `status: draft → aprovado` (escopo congelado). Sem GATE 1 não começa código de produção.
- Escopo mudou depois de aprovado? A spec volta para `draft`, com nova rodada no GATE 1.

### GATE 2 — Review + merge squash

- Entrada: `docs/reviews/<feature>-review.md` com `verdict: APROVADO` (`bloqueante: 0`, `alto: 0`, nenhum check `FAIL`), `range` congelado `<base>..<head>` em SHAs completos e checks determinísticos colados (comando · versão · exit code · contagem · SHA): testes, lint, **Semgrep, Trivy, Gitleaks**. Check ainda não instrumentado no repo é registrado como `N/A — não instrumentado (card t_XXXXXXXX)`; nunca `PASS` inventado.
- `[BLOQUEANTE]` e `[ALTO]` sempre voltam ao `@dev`; `[MÉDIO]` e `[SUGESTÃO]` só viram pendência com id de card. Segredo em claro é `[BLOQUEANTE]` independente do risco (rotação + card `@infra`). **Circuit Breaker:** três rodadas `REPROVADO` na mesma feature ⇒ escala ao PO.
- `risco_efetivo: alto` ⇒ seção STRIDE completa no review; o checklist LGPD (7 itens, com `N/A` explícito) é sempre preenchido.
- PR: branch `feat/issue-<N>-<slug>` (correção: `fix/issue-<N>-<slug>`), corpo pelo `.github/pull_request_template.md`, linha `Closes #N`, revisão do `@sec` no range revisado.
- Merge: **squash-only**, autorizado pelo PO. Este repositório é **público** e a `main` está protegida pelo ruleset `protege-main` **ativo** (`enforcement: active`, alvo `~DEFAULT_BRANCH`): PR obrigatório, deleção de branch e force-push bloqueados. Checks obrigatórios: `Supply-chain, Lint, Typecheck, Unit & Build`, `E2E editorial (Playwright + axe-core)`, `Autodoc (TypeDoc + baseline)`, `Semgrep (SAST — fail-on ERROR)`, `Gitleaks (secret scan)`, `Trivy (fs — vuln,secret,misconfig · fail CRITICAL/HIGH)`. O ruleset **não exige revisor aprovador** (`required_approving_review_count: 0`) e aceita merge, squash e rebase, então o squash e a revisão do `@sec` continuam sendo regra **procedural** do GATE 2 — o que o GitHub impõe é PR + checks verdes. Bypass (`always`): `OrganizationAdmin` e a integração GitHub App de id `6224911` (app do CMS). Irmãos: `estudemarxismo/site` e `estudemarxismo/schemas` também são **públicos** com `protege-main` ativo — a lista de checks exigidos difere por repositório.
- Provas do GATE 2: allowlist `docs/release-paths.txt` (PR com todos os arquivos dentro dela é docs-only e segue o GATE 2 reduzido, só com lint de Markdown — `AGENTS.md` e `README.md` da raiz estão **fora** da allowlist); identidade de árvore para o squash; tag anotada no SHA aprovado (release); cross-repo = 2 reviews (produtor e consumidor) e pin no range revisado.
- Alterações triviais (`docs`, `chore`, `ci`, `test`, `style`) dispensam spec, mas ainda passam por branch + PR + checks. **Hotfix de incidente:** registra a linha no `CHANGELOG.md` na hora e gera a retro-spec (`status: implementado`) em seguida.

## 4. Artefatos obrigatórios por etapa

| Etapa | Artefato | Onde | Obrigatório quando |
| :--- | :--- | :--- | :--- |
| `@arq` | spec | `docs/specs/<feature>.md` (`docs/specs/TEMPLATE.md`, seções 1–10) | toda feature; retro-spec com `status: implementado` e evidência `path:line` |
| `@arq` | ADR | `docs/adr/adr-NNNN-<slug>.md` (`docs/adr/TEMPLATE.md`) + índice `docs/adr/README.md` | decisão global/estrutural; status terminal `Aprovado (DD/MM/AAAA)` ou `Superseded by adr-NNNN` |
| `@ui-ux` | documento de UX | `docs/ux/<feature>.md` (`docs/ux/TEMPLATE.md`, 7 seções) | `area: frontend` |
| `@dev` | código + testes | `apps/**`, `e2e/**`, no mesmo PR | toda entrega (TDD) |
| `@sec` | review | `docs/reviews/<feature>-review.md` (`docs/reviews/TEMPLATE.md`) | todo PR que não é docs-only |
| `@documentador` | docs sincronizadas | `README.md`, `.env.example`, contratos/API, diagramas Mermaid, `CHANGELOG.md`, status de ADR, build do Autodoc | depois do `@sec` APROVADO, antes do GATE 2 |
| `@infra` | governança | `.github/CODEOWNERS`, `.github/pull_request_template.md`, `docs/release-paths.txt`, workflows | mudança de processo, CI ou segredo |

- **ADRs** do ecossistema vivem todos em `docs/adr/` deste repositório (inclusive decisões do `@estudemarxismo/shared`, como a ADR-0001 — extração — e a ADR-0018 — release do shared).
- **`.env.example`** mantém paridade bidirecional com o código: toda variável lida está presente; toda chave presente é reconhecida pelo código. Segredo entra vazio, com comentário de onde obter; variável não sensível entra com o default real.
- **`CHANGELOG.md`** segue Keep a Changelog: entradas em `[Unreleased]` durante o desenvolvimento, classificadas em `Adicionado`, `Alterado`, `Corrigido`, `Segurança`; a seção da versão é fechada no commit da release.
- **Autodoc:** build do TypeDoc sem warnings de símbolo público não documentado nem link quebrado (D9; baseline versionado).

## 5. Guardrails herdados

1. **Fonte única.** Schema e contrato compartilhado vivem só em `estudemarxismo/schemas`. Cópia em `apps/**` é proibida; mudança de contrato chega aos consumidores por versão publicada + pin exato.
2. **ADR imutável.** ADR aprovado não é editado. Mudança de rumo gera **novo** ADR (`Superseded by adr-NNNN`), com rastreabilidade nas três pontas: ADR antigo `superseded-by:`, ADR novo `supersedes:`, lista `adr:` da spec terminando no novo.
3. **Semver por release (D5).** A versão é bumpada por release/issue, não a cada commit: `feat` → minor, `fix` → patch, breaking → major (em `0.x`, minor); `docs`, `chore`, `ci`, `test`, `style` não bumpam. No `schemas`, release é tag anotada `vX.Y.Z` no SHA aprovado da `main`; release publicada é imutável.
4. **Higiene de git.** Nunca `git add -A` (ou `git add .`) — stage explícito por arquivo; nunca `--no-verify`; nunca `push --force` (histórico publicado não se reescreve). Commits em Conventional Commits, em pt-BR, referenciando a issue (`(#N)` ou `Closes #N`).
5. **Nada deletado sem confirmação.** Não remover arquivo, pasta, funcionalidade ou dado sem confirmação explícita do PO; histórico vai para `docs/_archive/` quando o PO autorizar; backup antes de mudança destrutiva.
6. **Escopo.** Não alterar código fora da issue/spec; não remover funcionalidade existente sem pedido explícito.
7. **Segredos.** Token, chave ou segredo nunca em código, log, `.env.example` ou URL; `.npmrc` usa `${NODE_AUTH_TOKEN}`. Segredo encontrado é `[BLOQUEANTE]` (rotação + card `@infra`).
8. **Estáveis/LTS.** Só versões estáveis/LTS (nunca alpha/beta/RC/canary); pin exato (`save-exact=true`, `engine-strict=true`); `zod` 4.6.7 exato.
9. **Docs vivas.** Toda decisão global (arquitetura, DER, UX/UI, padrão de componente, processo) vira ADR, spec ou doc no repositório — nunca fica só no chat.
10. **Auth e sessão (`#35`).** Nenhum conteúdo interno é renderizado sem sessão autenticada; resposta `401` ou `403` (`USER_INACTIVE` / `USER_NOT_PROVISIONED`) limpa a sessão via `onAuthFailure` e redireciona para `/login`.
11. **Direitos autorais.** Texto integral só em domínio público ou `CC BY-SA` do MIA, com atribuição completa (`fonte_nome`, `fonte_url`, `tradutores`, `transcritores_mia`, `licenca`, `revisao_direitos_autorais: true`); obra sob copyright de terceiros entra apenas como guia autoral (`tipo: 'guia'`). Ver Seção 9 de `estudemarxismo-site/docs/POLITICA_VERSOES_SEGURANCA.md`.
12. **UX/UI do CMS.** Reutilizar os primitivos de `apps/web/src/components/forms/` (`FormField`, `RequiredFieldsLegend`, `ValidationSummary`, `SegmentedRadioGroup`, `AutocompleteInput`, `TagAutocompleteField`, `InlineConfirm`, `RejectReasonPanel`, `FilterBar`) e as decisões de `docs/padroes-componentes-e-decisoes.md` (botão único `+ Novo Conteúdo`, *lazy draft*, salvamento manual sem autosave, hierarquia do `Esc`, autocomplete sem remoção acidental). O `@ui-ux` aprova mudança de padrão; o `@dev` não inventa microcopy.
13. **Limites de busca do worker.** O worker trabalha dentro do seu workspace/repo; se um arquivo não estiver lá, leia do **caminho canônico** do repositório (`C:/Users/pspon/Desktop/20-Areas/Dev-Workspace/estudemarxismo/estudemarxismo-cms`). **Jamais** varrer `~`, `C:/Users/pspon`, `Desktop`, `Documents` ou `OneDrive` — um `find`/`ls -R` no home dispara downloads do OneDrive no laptop do PO. Não achou? Pare e reporte no card — não explore o disco. Todo card cita o caminho absoluto do repo no body.

## 6. Comandos (este repo)

Node conforme `.node-version` (`engines`: `^24.11.0 || ^26.0.0`). `npm ci` exige `NODE_AUTH_TOKEN` com `read:packages` (registry `@estudemarxismo` no GitHub Packages).

```bash
npm ci
npm run lint              # eslint
npm run lint:md           # markdownlint-cli2 (npx pinado; hoje ignora AGENTS.md no config)
npm run check:exports-doc # TSDoc em 100% dos exports públicos
npm run typecheck
npm run typecheck:e2e
npm run test              # vitest run (api + web)
npm run test:coverage
npm run build
npm run check:bundle      # orçamento de bundle 450/140 kB
npm run test:e2e          # Playwright + axe-core
```

Dev local: `npm run dev:api` (<http://localhost:3000>; `DEV_AUTH_EMAIL` habilita o login dev) e `npm run dev:web` (<http://localhost:5173>, proxy `/api` → `:3000`). Outros scripts: `test:mutation`, `loc:report`, `backup`, `restore`.

```text
apps/api/   Hono + node:sqlite + Drizzle + motor Git/GitHub App; migrations em apps/api/src/db/migrations/
apps/web/   React 19 + Vite + Tailwind CSS 4; primitivos de formulário em src/components/forms/
docs/       documentação viva: README (índice), adr/, specs/, ux/, reviews/, runbooks/, handoffs/
e2e/        Playwright (fluxo editorial + a11y)
scripts/    check-shared-pin, check-exports-doc, check-bundle-budget, backup/restore, loc-report
```

## 7. Kanban e GitHub

- **GitHub Project #1:** [orgs/estudemarxismo/projects/1](https://github.com/orgs/estudemarxismo/projects/1). Colunas: `Backlog`, `Todo`, `In Progress`, `Blocked`, `In Review`, `Done`.
- **IDs mudam.** Os identificadores do ProjectV2 (`projectId`, `fieldId`, `singleSelectOptionId`) são recriados quando o campo Status é editado — **nunca hard-code**. Resolva **por nome** na hora:

```bash
gh project field-list 1 --owner estudemarxismo --format json \
  | jq -r '.fields[] | select(.name=="Status") | .options[] | "\(.name)=\(.id)"'
```

- Issues e comentários:

```bash
gh issue list -R estudemarxismo/cms --state open
gh issue view <N> -R estudemarxismo/cms --comments
gh issue comment <N> -R estudemarxismo/cms --body "..."
```

- Toda entrega está ligada a uma issue (`Closes #N` no PR) e ao card do Kanban dos agentes (`t_XXXXXXXX`).

## 8. Definition of Done v2

- [ ] Spec `docs/specs/<feature>.md` aprovada no GATE 1 (ou `implementado` em retro-spec) e, se `area: frontend`, `docs/ux/<feature>.md` aprovado.
- [ ] Review `docs/reviews/<feature>-review.md` com `verdict: APROVADO` (bloqueante = 0, alto = 0, nenhum check `FAIL`), `range` congelado e checks determinísticos colados; STRIDE se `risco_efetivo: alto`; LGPD (7 itens) preenchida.
- [ ] ADR em status terminal (`Aprovado (DD/MM/AAAA)` ou `Superseded by adr-NNNN`) e índice `docs/adr/README.md` atualizado, quando houver decisão global.
- [ ] Testes novos ou atualizados no mesmo PR; `lint`, `typecheck`, `test`, `build` verdes; `lint:md`, `check:exports-doc` e `check:bundle` verdes.
- [ ] `CHANGELOG.md` com a entrada em `[Unreleased]` (Adicionado/Alterado/Corrigido/Segurança) — `version` bumpada no commit da release, não a cada commit.
- [ ] `.env.example` em paridade bidirecional com o código (toda env lida presente; toda chave reconhecida; segredo vazio).
- [ ] Docs afetadas sincronizadas (README, contratos, diagramas Mermaid, índice `docs/README.md`) e build do Autodoc (TypeDoc) sem warning novo.
- [ ] Contrato cross-repo: release publicado em `schemas` (tag anotada no SHA aprovado) + pin exato nos dois consumidores — ou `N/A`.
- [ ] PR com `Closes #N`, template preenchido e revisão do `@sec` no range; merge **squash** autorizado pelo PO (GATE 2).
- [ ] Nada fora de escopo; nenhum segredo; nenhum arquivo deletado sem confirmação do PO.
