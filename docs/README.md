# Documentação Global do CMS (`estudemarxismo/cms`)

Este diretório reúne as definições globais consolidadas de arquitetura, modelagem de dados, identidade visual, UX/UI e padrões de componentes do projeto. **Leia os documentos aplicáveis antes de iniciar novas funcionalidades, recursos ou refatorações.**

| Documento | Escopo |
| :--- | :--- |
| [../AGENTS.md](../AGENTS.md) | Guia de orientação completo para agentes de IA: regras do projeto, arquitetura integrada (`cms` + `site`), decisões consolidadas, comandos e fluxo de trabalho em Issues/Kanban. |
| [arquitetura-cms.md](./arquitetura-cms.md) | Arquitetura geral do CMS, stack (`Hono` + `Drizzle/SQLite` + `React/Vite`), fluxos de publicação via GitHub PR e infraestrutura. |
| [modelagem-dados-der.md](./modelagem-dados-der.md) | Modelagem relacional de dados (DER), entidades, relacionamentos e contratos do banco SQLite. |
| [identidade-visual-estudio-modular.md](./identidade-visual-estudio-modular.md) | Diretrizes de interface e identidade visual (*Estúdio Modular* / Conceito 3). |
| [auditoria-ux-formularios.md](./auditoria-ux-formularios.md) | Auditoria de UX de formulários, acessibilidade, validação e especificação dos lotes P0/P1/P2. |
| [design-system/README.md](./design-system/README.md) | **Design System consolidado do CMS**: tokens ↔ `apps/web/src/index.css` (hex reais + contraste medido), tipografia, espaçamento, movimento, inventário de componentes com **matriz de estados**, regras de `Esc`/salvamento, a11y WCAG 2.2 AA e a decisão **D8** (adoção da paleta v2.3.0 do site). |
| [padroes-componentes-e-decisoes.md](./padroes-componentes-e-decisoes.md) | Inventário de `components/forms/*` e decisões consolidadas de criação, salvamento, teclado (`Esc`), autenticação (`#31`, `#34`, `#35`) e **política de TypeScript/gates de qualidade** (`#71`). |
| [loc.md](./loc.md) | **Relatório informativo de LOC** por área e extensão, gerado por `scripts/loc-report.mjs` (`npm run loc:report`, `#71`). Sem gate. |
| [performance-queries.md](./performance-queries.md) | **Performance de queries nas listas** (`#70`): método (`EXPLAIN QUERY PLAN` com fixtures), antes/depois por consulta, índices da migração `0008_perf_indexes` (e da `0014_revision_events_created_at_index`, `recentActivity` da Home, `#198`), payload enxuto (`DraftListItem`) e paginação `limit`/`offset`. |
| [mutation-testing.md](./mutation-testing.md) | **Mutation testing spot** (Fase 6 / `#72`): configuração do Stryker (vitest runner via `npx`, sem devDependency), como rodar (`npm run test:mutation`), scores por arquivo, thresholds no baseline medido e triagem dos sobreviventes. |
| [autodoc.md](./autodoc.md) | **Autodoc da API (TypeDoc)** — metodologia v2, decisão D9: o que é gerado (`apps/api/src`), comandos (`docs:build`/`docs:check`/`docs:baseline`), job `docs` do CI, escopo e a dívida de docblock registrada no baseline com o dono de cada correção. |
| [RECONSTRUCAO.md](./RECONSTRUCAO.md) | Guia de reconstrução do CMS **do zero ao deploy**: pré-requisitos, setup local, tabela de envs, estrutura, fluxo Git/PR, autenticação, deploy e troubleshooting. |

## Handoffs por fase (encerramento)

Documentos de **encerramento de bloco**: escopo `issue → entrega (SHA) → evidência`, decisões (ADRs),
operações de produção, pendências e como verificar. Índice completo em
[`handoffs/README.md`](./handoffs/README.md).

| Bloco | Handoff |
| :--- | :--- |
| Fase 0 — Fundação & Infraestrutura | [`handoffs/HANDOFF_FASE_0_FUNDACAO_E_INFRA.md`](./handoffs/HANDOFF_FASE_0_FUNDACAO_E_INFRA.md) |
| Etapa 0 — Contratos & Fundação | [`handoffs/HANDOFF_ETAPA_0_CONTRATOS_E_FUNDACAO.md`](./handoffs/HANDOFF_ETAPA_0_CONTRATOS_E_FUNDACAO.md) |
| Fase 2.5 — Análise e Modelagem de Dados | [`handoffs/HANDOFF_FASE_2_5_MODELAGEM_DE_DADOS.md`](./handoffs/HANDOFF_FASE_2_5_MODELAGEM_DE_DADOS.md) |
| Fase 2.6 — UX de Formulários | [`handoffs/HANDOFF_FASE_2_6_UX_DE_FORMULARIOS.md`](./handoffs/HANDOFF_FASE_2_6_UX_DE_FORMULARIOS.md) |
| Fase 4 — Hardening, Backups & Go-Live | [`handoffs/HANDOFF_FASE_4_HARDENING_E_GOLIVE.md`](./handoffs/HANDOFF_FASE_4_HARDENING_E_GOLIVE.md) |
| Fase 6 — Excelência | [`handoffs/HANDOFF_FASE_6_EXCELENCIA.md`](./handoffs/HANDOFF_FASE_6_EXCELENCIA.md) |
| Onda de Produção 17/12 | [`handoffs/HANDOFF_ONDA_PRODUCAO_17_12.md`](./handoffs/HANDOFF_ONDA_PRODUCAO_17_12.md) |

## Runbooks (operação)

Procedimentos **executáveis por quem não escreveu o código**: pré-requisitos → passos com comandos literais → como saber que deu certo → rollback → quem chamar. Fase 6 / issue **#67**.

| Documento | Escopo |
| :--- | :--- |
| [runbooks/deploy-rollback.md](./runbooks/deploy-rollback.md) | Deploy e rollback do **CMS** no **Coolify** (Dockerfile/compose): deploy normal, metadados de versão, verificação por `/api/health` + `/api/version`, rollback de imagem, janela e comunicação. |
| [runbooks/backup-restore.md](./runbooks/backup-restore.md) | Backup e restore do **SQLite**: dump consistente (`.backup`/`VACUUM INTO`), cuidado com **WAL**, onde guardar, restore validado (contagens/migrações). Nota: rotina automatizada = issue **#16**. |
| [runbooks/retencao-e-descarte-lgpd.md](./runbooks/retencao-e-descarte-lgpd.md) | **Retenção e descarte** de dado pessoal (`users`, `audit_logs`): prazos, anonimização/pseudonimização, execução anual com a aplicação parada, auditoria da própria eliminação e janela de propagação em backup (LGPD item 5 / ADR-0013 §8). |
| [runbooks/incidentes.md](./runbooks/incidentes.md) | Tabela **sintoma → diagnóstico → ação** para os incidentes conhecidos (500/5xx, `503 PUBLISHER_NOT_CONFIGURED`, `astro_check`, webhook sem entrega, DB locked, health degraded, deploy vermelho, disco, cert, auth). |
| [runbooks/github-app.md](./runbooks/github-app.md) | Configuração completa do **GitHub App** (permissões, webhook, secret, validação de assinatura) e teste **end-to-end** de PR + webhook. |
| [runbooks/rotacao-segredos.md](./runbooks/rotacao-segredos.md) | **Rotação de segredos** (App key, webhook secret, alerta, túnel, registry): ordem, onde trocar (Coolify env + GitHub secrets), verificação pós-rotação e rollback. |
| [runbooks/manutencao-site.md](./runbooks/manutencao-site.md) | **Modo manutenção** do portal (issue **#30**): como o toggle Cloudflare ↔ CMS funciona, criação do token (dono), `zone_id`/`rule_id`, envs *runtime-only* no Coolify, operação manual/verificação e rotação do token. |
| [runbooks/gate-merge.md](./runbooks/gate-merge.md) | **Gate de merge (PR squash-only)**: contrato do GATE 2 (branch `feat/issue-N-slug`, `Closes #N`, CI obrigatório, squash `--delete-branch`), aplicação/verificação/rollback dos settings dos 3 repos e o que fazer com **push direto na `main`** — com a limitação do plano GitHub Free (sem ruleset). |
| [runbooks/push-protection-422-validacao-manual.md](./runbooks/push-protection-422-validacao-manual.md) | **Push protection do GitHub no publish** (422 `PUBLISH_SECRET_SCANNING_BLOCKED`, `t_3a447d62`): roteiro de validação manual reproduzível — caminho determinístico (testes) e caminho real do **GitHub App** (sonda descartável) — e o handoff com roteiro + tabela de checks + `Accuracy Score: 0–100`. |
| [runbook-observabilidade.md](./runbook-observabilidade.md) | Runbook de observabilidade e alertas (Fase 4.9 / #59): o que é monitorado, onde chegam os alertas, como testar, rotação de credenciais, diagnóstico e escalonamento. |

## ADRs (Architecture Decision Records)

Toda **decisão global** de arquitetura, modelagem de dados, UX/UI ou padrão de componentes deve virar um **ADR numerado** em `docs/adr/` — padrão de documentação exigido pelo dono (16/12/2026). Um ADR aprovado é **imutável**; mudança de rumo gera um novo ADR e marca o anterior como *Superseded*.

| Documento | Escopo |
| :--- | :--- |
| [adr/README.md](./adr/README.md) | Convenção de ADRs: nomenclatura (`adr-NNNN-<slug>.md`), status, imutabilidade e índice de ADRs. |
| [adr/TEMPLATE.md](./adr/TEMPLATE.md) | Formato padrão de um ADR (Status, Data, Contexto, Decisão, Alternativas, Consequências, Riscos). |
| [adr/adr-0001-extracao-shared.md](./adr/adr-0001-extracao-shared.md) | ADR-0001 — Extração de `@estudemarxismo/shared` para o repositório `estudemarxismo/schemas` (**Aprovado**, 16/12/2026). |
| [adr/adr-0002-transacoes-atomicas-escrita.md](./adr/adr-0002-transacoes-atomicas-escrita.md) | ADR-0002 — Transações atômicas (`withTransaction`) nos fluxos multi-escrita da API: helper único, aninhamento por `AsyncLocalStorage` + fila in-process, rede fora do `BEGIN` (**Aceito**, 20/12/2026; evidência `apps/api/src/db/client.ts:180`). |
| [adr/adr-0003-modelo-deploy-github-actions.md](./adr/adr-0003-modelo-deploy-github-actions.md) | ADR-0003 — GitHub Actions como modelo único de deploy do site (**Aprovado**, 16/12/2026). |
| [adr/adr-0004-dominio-webmaster-workflow-editorial.md](./adr/adr-0004-dominio-webmaster-workflow-editorial.md) | ADR-0004 — Domínio Webmaster no workflow editorial: fluxo de 2 alvos + autopublicação auditada (**Aprovado**, 16/12/2026 — decisão do dono). |
| [adr/adr-0005-hospedagem-de-midia.md](./adr/adr-0005-hospedagem-de-midia.md) | ADR-0005 — Hospedagem de mídia: assets commitados no repositório do site (R2/CDN como evolução) (**Aprovado**, 16/12/2026 — decisão do dono). |
| [adr/adr-0006-code-splitting-bundle-budget.md](./adr/adr-0006-code-splitting-bundle-budget.md) | ADR-0006 — Code-splitting e orçamento de bundle do CMS web: `React.lazy` + `DeferredBoundary`, grupos de vendor e gate `npm run check:bundle` (450 kB brutos / 140 kB gzip) no job `quality` (**Aceito**, 20/12/2026; evidência `apps/web/src/App.tsx:72`). |
| [adr/adr-0007-a11y-automatizada-teclado-husky.md](./adr/adr-0007-a11y-automatizada-teclado-husky.md) | ADR-0007 — Acessibilidade automatizada (axe-core no Vitest) + teclado (focus-trap e grafo) + gate de pré-commit (husky) (**Aceito**, 20/12/2026; evidência `apps/web/tests/a11y.test.tsx:1`). |
| [adr/adr-0008-variantes-de-imagem-sharp.md](./adr/adr-0008-variantes-de-imagem-sharp.md) | ADR-0008 — Variantes de imagem `avif`/`webp` geradas com `sharp` no publish: qualidade 60/80, teto de 1600px sem upscale, não-fatal (fallback no original) e staging descartável (**Aceito**, 20/12/2026; evidência `apps/api/src/services/media-publish.ts:356`). |
| [adr/adr-0009-feedback-visual-sync-acervo.md](./adr/adr-0009-feedback-visual-sync-acervo.md) | ADR-0009 — Feedback visual de operações assíncronas: spinner inline + `aria-busy`, banner verde **transitório** com a contagem real do sync e banner vermelho **persistente** com "Tentar de novo", skeleton de primeira carga (`SiteCatalogFeedback`) (**Aceito**, 20/12/2026; evidência `apps/web/src/components/SiteCatalogFeedback.tsx:59`). |
| [adr/adr-0010-publicacao-concorrencia.md](./adr/adr-0010-publicacao-concorrencia.md) | ADR-0010 — Concorrência na publicação (multi-publisher): concorrência otimista por revisão + single-flight lock + lease explícito (**Aprovado**, 17/12/2026 — decisão do dono). |
| [adr/adr-0011-dispatcher-editores-e-estrutura.md](./adr/adr-0011-dispatcher-editores-e-estrutura.md) | ADR-0011 — Dispatcher de editores por `targetType` (`DraftEditor` + `resolveDraftEditorKind`) e editor JSON estruturado reutilizável (`StructureEditor`: descritor de campos para UX, validação Zod do shared, listas com add/remove/reorder) (**Aceito**, 20/12/2026; evidência `apps/web/src/lib/draft-editor-routing.ts:42`). |
| [adr/adr-0012-workflow-status-por-linha-itens-estruturais.md](./adr/adr-0012-workflow-status-por-linha-itens-estruturais.md) | ADR-0012 — `workflow_status` por linha nos itens estruturais (`navigation_items`, `faq_groups`, `faq_items`, `site_settings`): enum editorial canônico espelhado, transições por linha + auditoria em `audit_logs`; publish/PR fora do escopo (#12–#14) (**Aprovado**, 19/12/2026, decisão do PO; ref. #51). |
| [adr/adr-0013-autenticacao-jwks-rbac.md](./adr/adr-0013-autenticacao-jwks-rbac.md) | ADR-0013 — Autenticação por Cloudflare Access (JWT/JWKS) e RBAC de 3 papéis (`escritor` · `revisor` · `webmaster`): verificação local do JWT, identidade casada com `users`, permissões do shared (**Proposto**, 20/12/2026; ref. #3/#4/#34/#35). |
| [adr/adr-0014-publicacao-via-pr.md](./adr/adr-0014-publicacao-via-pr.md) | ADR-0014 — Publicação do CMS via Pull Request no repositório do site (GitHub App, branch editorial, webhook de merge como gatilho de `published`, PR como gate humano) (**Proposto**, 20/12/2026; ref. #42/#45). |
| [adr/adr-0015-backup-offsite-r2.md](./adr/adr-0015-backup-offsite-r2.md) | ADR-0015 — Backup automático do SQLite: snapshot consistente (`node:sqlite` online backup), `integrity_check`, cifra AES-256-GCM, retenção 14+4 e cópia offsite no Cloudflare R2 com dead-man switch (**Proposto**, 20/12/2026; ref. #16). |
| [adr/adr-0016-copyright-mia.md](./adr/adr-0016-copyright-mia.md) | ADR-0016 — Copyright auditável: `fonte_origem` canônica (`mia`/`autoral`/`outro`), `obra_terceiros`, revisão de direitos com responsável e data e regras no `shared` (bloqueio no publish) (**Proposto**, 20/12/2026; ref. #52). |
| [adr/adr-0017-revisao-editorial-thread-diff.md](./adr/adr-0017-revisao-editorial-thread-diff.md) | ADR-0017 — Revisão editorial no CMS: thread de comentários com resolução, diff server-side rascunho × publicado (campo e linha) e `prStatus`/`ciStatus` no rascunho (**Proposto**, 20/12/2026; ref. #15 — BE entregue, FE pendente). |
| [adr/adr-0018-release-shared-tag-no-sha-revisado.md](./adr/adr-0018-release-shared-tag-no-sha-revisado.md) | ADR-0018 — Release do `@estudemarxismo/shared`: tag anotada no SHA aprovado da `main` (nunca em branch), tag imutável, ledger `RELEASES.md` e publish só pelo `release.yml` (não supersede o ADR-0001) (**Proposto**, 20/12/2026; ref. #85). |
| [adr/adr-0019-redesign-shell-sidebar-dashboard.md](./adr/adr-0019-redesign-shell-sidebar-dashboard.md) | ADR-0019 — Redesign do shell do CMS: barra lateral colapsável, Home dashboard (híbrido A+C, sem Favoritos), fonte `Archivo`, toggle de manutenção na sidebar e limpeza de jargão técnico (**Aceito**, 26/12/2026; ref. `#198`). |

## Metodologia v2 — artefatos por etapa (specs · UX · reviews)

Fluxo v2 (Maestro + especialistas): `@arq` escreve a spec → `@ui-ux` detalha o UX (se `area: frontend`) → **GATE 1** (PO aprova) → `@dev` implementa com TDD → `@sec` revisa → `@documentador` → **GATE 2** (merge squash). Todo PR usa o [template de PR](../.github/pull_request_template.md); o [CODEOWNERS](../.github/CODEOWNERS) aponta o revisor.

| Documento | Escopo |
| :--- | :--- |
| [specs/README.md](./specs/README.md) | Especificações de feature (`docs/specs/<feature>.md`): frontmatter, triagem das 5 perguntas de risco, contrato, ciclo de status. |
| [specs/TEMPLATE.md](./specs/TEMPLATE.md) | Template de spec: escopo, contratos/erros, regras, bordas, STRIDE (risco alto), integração, critérios de aceite. |
| [ux/README.md](./ux/README.md) | Documentos de UX (`docs/ux/<feature>.md`) — obrigatórios quando a spec tem `area: frontend`. |
| [ux/TEMPLATE.md](./ux/TEMPLATE.md) | Template de UX em 7 seções: fluxo, Design System, matriz de estados, microcopy, WCAG 2.2 AA, responsividade, riscos. |
| [reviews/README.md](./reviews/README.md) | Reviews do `@sec` (`docs/reviews/<feature>-review.md`): veredito, rodadas, checks determinísticos, LGPD, STRIDE. |
| [reviews/TEMPLATE.md](./reviews/TEMPLATE.md) | Template de review: frontmatter `verdict`/`rounds`/`checks` + seções obrigatórias. |
| [release-paths.txt](./release-paths.txt) | Allowlist de caminhos do GATE 2 para PRs docs-only (`docs/**` + `CHANGELOG.md`). |

## Política de Changelog e Releases

O histórico curado do CMS vive em [`../CHANGELOG.md`](../CHANGELOG.md), no formato [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/) e [Versionamento Semântico](https://semver.org/lang/pt-BR/) no esquema **`v0.y.z`** enquanto o CMS estiver em beta.

- **Todo Pull Request de `feat` ou `fix` deve adicionar a sua linha na seção `[Unreleased]` do `CHANGELOG.md`**, citando a Issue quando fizer sentido (ex.: `#73`). Mudanças em `docs`, `chore` e `ci` são bem-vindas, mas opcionais.
- **Categorias:** `Added`, `Changed`, `Deprecated`, `Removed`, `Fixed`, `Security` (nesta ordem). Escreva no imperativo, curto e objetivo.
- **Releases:** criadas por **tag anotada `v0.y.z`** + Release no GitHub com **notas geradas automaticamente** a partir dos commits (Conventional Commits). O corte é **manual**, pelo workflow [`.github/workflows/cut-release.yml`](../.github/workflows/cut-release.yml):

  ```bash
  gh workflow run cut-release.yml -f bump=minor   # v0.y.z → próxima minor
  gh workflow run cut-release.yml -f bump=patch   # v0.y.z → próxima patch
  ```

- O `CHANGELOG.md` é atualizado **no mesmo commit da versão** (bloco `[Unreleased]` consolidado e versionado junto à tag). **Não** edite manualmente o histórico já publicado.

### Versionamento do produto (semver a cada commit)

> **Regra do dono (18/12/2026):** a versão do **produto** é atualizada **a cada commit de mudança**,
> de acordo com o que foi realizado, seguindo o **Semver**. O *bump* entra no **mesmo commit** da
> mudança — **nunca** por automação (CI, Dependabot ou workflow de release).
>
> *(Substitui o critério anterior de "bump manual por marco": a partir de 18/12/2026 todo commit de
> mudança bumpa a versão — ver a tabela e a mecânica abaixo.)*

- **Fonte única da verdade:** os campos `version` de [`package.json`](../package.json) (raiz),
  [`apps/api/package.json`](../apps/api/package.json) e [`apps/web/package.json`](../apps/web/package.json)
  são mantidos **alinhados** (hoje **`0.15.1`**), em sincronia com o `package-lock.json`. O `version`
  do lock acompanha os manifests (`npm version <tipo> --no-git-tag-version` atualiza os três
  `package.json` **e** o lock; se o npm reescrever flags `peer`/`dev` alheias ao nosso diff, edite só
  as linhas de `version` à mão para manter o lock limpo).
- **Semver em `v0.y.z`** enquanto o CMS estiver em beta.

#### Mapeamento tipo de commit → *bump*

| Tipo de commit (*Conventional Commits*) | *Bump* **Semver** | Exemplo |
| :--- | :--- | :--- |
| `feat` | **MINOR** | `0.2.0 → 0.3.0` (nova funcionalidade) |
| `fix`, `perf`, `refactor` | **PATCH** | `0.2.0 → 0.2.1` (correção / performance / refatoração) |
| breaking — `!` no tipo/escopo **ou** `BREAKING CHANGE:` no corpo | **MAJOR** — **em `0.x`, MINOR** | em `0.x`: `0.2.0 → 0.3.0`; a partir de `1.0.0`: `1.0.0 → 2.0.0` |
| `docs`, `chore`, `ci`, `test`, `style` | **sem *bump*** | documentação, manutenção, CI, testes, formatação |

> Em `v0.y.z` (beta) o `MAJOR` só passa a valer a partir de `1.0.0`: no `0.x`, uma mudança
> incompatível vira **MINOR** (*Semver* §4).

#### Mecânica (o *bump* entra no **mesmo commit** da mudança)

1. Faça a mudança de código/documentação.
2. Rode o *bump* **sem** criar tag nem commit do npm — ele alinha raiz + `apps/api` + `apps/web`:

   ```bash
   npm version <patch|minor|major> --no-git-tag-version
   ```

3. Atualize o `CHANGELOG.md` (bloco `[Unreleased]`).
4. **Um único commit** carrega a mudança + os três `package.json` + `package-lock.json`
   (+ `CHANGELOG.md`), com a mensagem *Conventional Commits* correspondente.

**Exemplos (2–3 linhas cada):**

```bash
# feat → MINOR (0.2.0 → 0.3.0): bump no mesmo commit da mudança
npm version minor --no-git-tag-version
git commit -m "feat(publish): preview de diff no commit do PR"

# fix/perf/refactor → PATCH (0.3.0 → 0.3.1): bump no mesmo commit
npm version patch --no-git-tag-version
git commit -m "fix(webhook): entrega idempotente do PR merged"

# docs/chore/ci/test/style → SEM bump (versão inalterada)
git commit -m "docs(cms): mapeamento tipo→bump"
```

- **Rastreio do deploy:** `GET /api/version` ([`apps/api/src/version.ts`](../apps/api/src/version.ts))
  expõe `{ version, commit, builtAt, env }` — a `version` vem do `package.json` do pacote da API — e
  o painel mostra o rodapé **`v<semver> · <commit> · <data>`** (`AppVersionFooter`). `GET /api/health`
  ([`apps/api/src/health.ts`](../apps/api/src/health.ts)) reporta a **mesma** versão do produto (derivada
  de `resolveVersion()`, sem valor hardcoded). O **commit SHA** (injetado no build Docker como
  `APP_COMMIT_SHA`) é o identificador **imutável** de cada deploy; a versão é só o rótulo humano do marco.
- **Proibido bump automático:** nenhuma automação altera `version`. A tag de Release (`vX.Y.Z`, cortada
  manualmente via [`.github/workflows/cut-release.yml`](../.github/workflows/cut-release.yml)) é derivada
  da última tag e é **independente** do bump de `package.json` — a tag **não** substitui a atualização
  manual da versão do produto.
