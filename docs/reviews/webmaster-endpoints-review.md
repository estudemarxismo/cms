---
feature: estrutura-webmaster-workflow
issue: "#51"
range: 41c8f96fb5aad320b1d5a3a7feb54e837fb5cccc..f9308963b1146b8ed40802f2f74cf5cd08471d62
reviewed_at: 2026-12-20T03:30:00-03:00
verdict: APROVADO
rounds: 1
findings:
  bloqueante: 0
  alto: 0
  medio: 5
  sugestao: 1
checks:
  tests: PASS
  lint: PASS
  semgrep: N/A
  trivy: N/A
  gitleaks: N/A
fechados: []
---

# Review — estrutura-webmaster-workflow (CRUD estrutural, `workflow_status` por linha e publicação por PR)

- **Spec:** `docs/specs/estrutura-webmaster-workflow.md` (`risco_efetivo: alto`, ADR-0012/0004/0002) — *a retro-spec entra em `main` pelo PR #93 (`t_f751524f`); por isso a referência é textual, não link, até o merge*
- **Issue:** `#51` (publicação: `#12`, `#13`, `#14`) · **Mecanismo em produção desde:** `41c8f96` (Fase 3.0/3.1–3.3)
- **Range congelado:** `41c8f96fb5aad320b1d5a3a7feb54e837fb5cccc..f9308963b1146b8ed40802f2f74cf5cd08471d62`
- **Revisor:** @sec · **Rodada:** `1` · **Data:** `20/12/2026`
- **Tipo:** **retro-review** (código já em produção na adoção da v2; o veredito vale para o range acima, que é o `main` no instante do review).

> **Veredito: `APROVADO`** — 0 `[BLOQUEANTE]`, 0 `[ALTO]`, 5 `[MÉDIO]` e 1 `[SUGESTÃO]` com card. O que sustenta o gate está implementado e provado: **toda** escrita e publicação exige `webmaster` no servidor, `pr_open`/`published` são recusados na rota de status, toda mutação/transição grava `audit_logs` na mesma transação, e os serializers são determinísticos com validação antes do push (links internos, hierarquia, limites de FAQ/rodapé). As ressalvas são de **integridade do workflow** (parents, edição em `pr_open`, `archived` publicado) e de **superfície de conteúdo** (`href` sem allowlist), não de bypass de autorização.

## Checks determinísticos

Executados no worktree `t_a6e611fd`, branch `docs/reviews-onda2-auth-webmaster-t_a6e611fd`, cujo **código é byte-idêntico** ao `main@f930896` (`git diff f930896 HEAD -- apps packages scripts e2e` → vazio). `node_modules` reutilizado do `npm ci` do review anterior (mesmo commit; `package.json`/lock idênticos).

| Check | Comando · versão | Saída (exit · contagem) | SHA |
| :--- | :--- | :--- | :--- |
| Testes | `VITEST_MAX_WORKERS=4 npm test` · vitest `4.1.12` | `run 2: exit 0 · 79 arquivos / 595 testes passed`; `run 1: exit 1 · 594/595` com **1 flake** em `apps/web/tests/app.test.tsx:230` (chunk lazy, 12/12 isolado) | `f930896` |
| Lint | `npm run lint` · eslint `9.39.5` | `exit 0 · 0 erros / 35 warnings` | `f930896` |
| Typecheck | `npm run typecheck` · tsc `5.9.3` | `exit 0 · api + web` | `f930896` |
| Markdown | `npm run lint:md` · markdownlint-cli2 `0.24.2` | `exit 0 · 51 arquivos · 0 issues` (antes deste review; 53/0 após os 2 novos `.md`) | `f930896` |
| Semgrep | — | `N/A — não instrumentado no repo (card t_f0e171f1)` | `f930896` |
| Trivy | — | `N/A — não instrumentado no repo (card t_f0e171f1)` | `f930896` |
| Gitleaks | `gitleaks git --redact --log-opts=f930896` · `v8.30.1` | `exit 1 · 129 commits · 2 achados = FALSE POSITIVE` de fixture (`apps/web/tests/trilha-editor.test.tsx:178,184`) · **0 segredos** | `f930896` |

**Honestidade do check de testes:** duas execuções completas com `VITEST_MAX_WORKERS=4`; a primeira teve um flake de tempo no `waitFor` do chunk lazy (`app.test.tsx:230`) e a segunda passou 595/595; o caso isolado passa 12/12. Nenhum teste foi pulado; a mesma ocorrência foi anotada em `t_ee817419`.

## Rodadas

### Rodada 1 — 2026-12-20 — `APROVADO`

| # | Severidade | Local (`Arquivo:linha`) | Achado | Evidência |
| :--- | :--- | :--- | :--- | :--- |
| W1 | `[MÉDIO]` | `apps/api/src/routes/webmaster-structure.ts:593-645` (PATCH) × `:544-553` (POST) | **`PATCH /navigation/items/:id` não valida `parentId`**: o POST confere que o pai existe, é do mesmo menu e não criaria ciclo; o PATCH aceita **qualquer** id — item de outro menu, item inexistente/deletado, **o próprio item** (auto-pai) — e o publish resolve silenciosamente: o cross-menu é promovido a topo; o auto-pai/ciclo **desaparece** do `navigation.ts`. Contradiz a spec R8 ("pai pertencente ao mesmo menu") e não há teste cobrindo o PATCH. | Probe real (mock do `SiteRepoService`): cross-menu ⇒ `{"patchCrossMenuParent":{"status":200}, "publishCrossMenu":{"status":200,"fileContainsAlfa":true,"alfaLine":"  { label: 'Alfa', href: '/textos/' },"}}` (virou topo). Auto-pai ⇒ `{"patchSelfParent":{"status":200}, "publishSelfParent":{"status":200,"fileContainsAlfa":false,"fileContainsBeta":true}}` — item sumiu do arquivo publicado. |
| W2 | `[MÉDIO]` | `apps/api/src/routes/webmaster-structure.ts:593-645`; publish marca `pr_open` em `webmaster-navigation.ts:230-234`, `webmaster-faq.ts:219-228`, `webmaster-footer.ts:253-257` | **Linha estrutural editável em `pr_open` (e em `published`) sem reabrir PR.** Depois de publicar, os itens passam a `pr_open` mas continuam CRUD-áveis; a edição não entra no PR/branch já aberto. O CMS mostra o novo valor, o site recebe o valor antigo no merge — divergência silenciosa entre "verdade do CMS" e arquivo versionado (o mesmo problema que os drafts bloqueiam com `REVISION_LOCKED`, `drafts.ts:747-750`). Não há CAS/`expectedVersion` (spec D4) nem teste. | Probe: após `POST /publish` (que marcou `pr_open`), `PATCH /navigation/items/:id` ⇒ **200** com `workflowStatus: "pr_open"` no corpo — a edição foi aceita sem abrir PR novo. |
| W3 | `[MÉDIO]` | `apps/api/src/services/site-routes.ts:52-56`; `navigation-serializer.ts:101-105`; `faq-serializer.ts:121-126`; `footer-serializer.ts:167-177` | **`href` sem allowlist de esquema:** `isExternalHref` aceita **qualquer** esquema (`/^[a-z][a-z0-9+.-]*:/`) e o serializer devolve "válido" para ele. Um `href: javascript:alert(1)` (ou `data:text/html,…`) entra em `navigation.ts`, `faq.ts` e `footer.ts` e é renderizado cru no portal: `<a href={item.href}>` (`SiteHeader.astro:48,58,72,91,122,133`, `SiteFooter.astro:39`, `faq/index.astro:95`). O editor rico do CMS já tem a política correta (`https/http//#` — `RichMdxEditor.tsx:1131`); o serializer diverge. Vetor clicável/persistente no site público, restrito a `webmaster`. | Probe: `POST` do item com `href:'javascript:alert(1)'` ⇒ 201; `POST /publish` ⇒ **200** e arquivo com ``  { label: 'Clique', href: 'javascript:alert(1)' },``. |
| W4 | `[MÉDIO]` | `webmaster-navigation.ts:141-148` + `:230-234`; `webmaster-faq.ts:121-134` + `:219-228`; `webmaster-footer.ts:126-131` + `:253-257` | **Publicação inclui itens `archived`:** a leitura para serialização filtra só `deleted_at IS NULL` e o serializador não recebe `workflow_status`; publicar marca **todos** os não deletados como `pr_open` (inclusive arquivados) e leva o item arquivado para o site. O enum é o mesmo dos drafts (ADR-0012 §2.1.1), onde `archived` = "retirar do acervo"; na prática, arquivar não retira nada e o estado é sobrescrito. A spec B19 documenta o **overwrite de status**, mas não decide a **exclusão** do arquivo; a decisão D2 está aberta. | Probe: item → `archived` (200) e publish (200) ⇒ `{"fileContainsArchivedLabel":true,"archivedLine":"  { label: 'Arquivado', href: '/sobre/' },"}`. |
| W5 | `[MÉDIO]` | `apps/api/src/routes/webmaster-navigation.ts:201`; `webmaster-faq.ts:191`; `webmaster-footer.ts:224`; `webmaster-categories.ts:182` | **PII do aprovador no corpo do PR estrutural** (nome + e-mail), nas 4 rotas de publish. `estudemarxismo/site` é privado hoje (verificado no review `publicacao-via-pr`), então não há exposição pública; vira `[BLOQUEANTE]` se o repo virar público antes da correção (histórico é imutável). É a **mesma decisão D2** já registrada em `t_2c87b011`, que cobre `publish.ts` — este achado mostra que a correção precisa incluir os **4 routers do webmaster** também. | Leitura: `` `- **Aprovado por:** ${actor.name} (\\`${actor.email}\\`)`, `` nos 4 arquivos; `gh repo view estudemarxismo/site` ⇒ `PRIVATE`. |
| W6 | `[SUGESTÃO]` | `apps/api/src/routes/webmaster-structure.ts:1074-1137` × `:1140-1176` | **`PUT /settings/:key` altera o valor de um setting já `archived`** sem transição: a linha continua `archived` (publish exclui, `webmaster-footer.ts:136-140`), mas o valor é sobrescrito e auditado como `updated`. Não ressuscita no site; é inconsistência de estado/UX (o caminho correto seria `archived → draft` pela rota de status). | Probe: `PUT` ⇒ 201, `DELETE` ⇒ 200 (archived), `PUT` novamente ⇒ **200** com `{"workflowStatus":"archived","valueText":"99.999"}`. |

**Antes → correção proposta** (retro-review sem fix nesta rodada):

| # | Antes | Correção proposta (card) |
| :--- | :--- | :--- |
| W1 | PATCH aceita qualquer `parentId` | Reusar a validação do POST (pai existe, mesmo `menuId`, ≠ self, sem ciclo) no PATCH; teste de hierarquia cross-menu/auto-pai (card `t_a44748cc`) |
| W2 | `pr_open`/`published` editáveis | Recusar mutação quando `workflowStatus ∈ {pr_open, published}` (ou exigir `reopen` explícito), como `REVISION_LOCKED` nos drafts; teste HTTP (card `t_1177ad88`) |
| W3 | `isExternalHref` aceita qualquer esquema | Allowlist `https:`, `http:`, `mailto:`, `tel:` (+ internos `/`, `#`); `javascript:`/`data:` ⇒ `VALIDATION_ERROR` na borda **e** no serializer; teste (card `t_79fcfaea`) |
| W4 | `archived` entra no arquivo | Filtrar `workflow_status = 'archived'` na serialização **ou** decidir no ADR-0012 que `archived` continua publicado (explicitar); teste (card `t_3fb93341`) |
| W5 | nome+e-mail no PR | Identidade do App no commit + `login` no corpo (D2); aplicar também aos 4 routers do webmaster (card `t_1568e16a`, junto de `t_2c87b011`) |
| W6 | PUT em `archived` sobrescreve | `409 SETTING_ARCHIVED` no PUT (ou exigir transição `archived → draft`); teste (card `t_b0a15fee`) |

## Fechados

**Vazio por construção.** Retro-review: nenhum achado desta rodada foi corrigido ainda; o mapa passa a ser preenchido quando cada card fechar (commit + teste que prova). Não há `[BLOQUEANTE]`/`[ALTO]` nesta feature.

| Achado | Commit | Teste |
| :--- | :--- | :--- |
| — *(nenhum ainda; retro-review sem fix)* | | |

## Pendências

| # | Severidade | Descrição | Card | Dono |
| :--- | :--- | :--- | :--- | :--- |
| P1 | `[MÉDIO]` | `PATCH /navigation/items/:id` sem validação de `parentId` (cross-menu, auto-pai, ciclo) ⇒ hierarquia muda/desaparece no publish | `t_a44748cc` (estrutura: hierarquia) | @dev |
| P2 | `[MÉDIO]` | Estrutura editável em `pr_open`/`published` sem reabrir PR ⇒ CMS × site divergem | `t_1177ad88` (estrutura: lock de estado) | @dev |
| P3 | `[MÉDIO]` | `href` sem allowlist de esquema nos serializers (`javascript:`/`data:` no portal público) | `t_79fcfaea` (estrutura: href) | @dev |
| P4 | `[MÉDIO]` | Publicação inclui itens `archived` e sobrescreve o estado | `t_3fb93341` (estrutura: archived) | @dev |
| P5 | `[MÉDIO]` | PII do aprovador nos 4 PRs estruturais (decisão D2; escalada se repo público) | `t_1568e16a` (PII webmaster) | @arq |
| P6 | `[SUGESTÃO]` | `PUT /settings/:key` sobrescreve valor de setting arquivado | `t_b0a15fee` (estrutura: settings) | @dev |

## LGPD

| # | Item | Resultado | Evidência / motivo do N/A |
| :--- | :--- | :--- | :--- |
| 1 | Base legal e finalidade | `OK` | Estrutura publicada é conteúdo institucional público (navegação, rodapé, FAQ, metadados de categoria, `site_settings`) — sem dado pessoal no payload. O único dado pessoal é o **ator** da ação, para responsabilização (ADR-0012 §2.1.4). |
| 2 | Minimização | `OK` | Serializers expõem só campos públicos selecionados (`navigation-serializer.ts:177-243`, `faq-serializer.ts:216-231`, `footer-serializer.ts:273-345`); respostas da API devolvem a entidade, nunca e-mail do ator. Ressalva: W5 (e-mail no PR). |
| 3 | PII em logs/URLs | `OK` | Logger recebe `reqId`/ação, não payload; `audit_logs` é interno e imutável (`0006`). O e-mail do aprovador só existe no PR (W5, repo privado hoje). |
| 4 | Dado de menor | `N/A` | Sem dado de menor no ecossistema; estruturas do site não coletam dado de visitante. |
| 5 | Retenção e descarte | `OK` | Backups têm 14d/4sem (`scripts/backup-sqlite.mjs:38-39`). `users`/`audit_logs`: **3 anos** com anonimização/pseudonimização e auditoria da própria eliminação (`retention.*`) — ADR-0013 §8.2/§8.5 e `docs/runbooks/retencao-e-descarte-lgpd.md` §2/§5. Achado compartilhado A6 (review `autenticacao-e-rbac`) fechado em `5d37218`. |
| 6 | Direitos do titular | `N/A` | A feature não trata dado de titular externo; conteúdo estrutural não é dado pessoal. |
| 7 | Fixtures e ambientes não-produção | `PARCIAL` | Testes usam `.test` e DB/clone descartáveis (`webmaster-*-publish.test.ts` com `commitAndPushBranch` mockado) — OK. Desvio compartilhado: banco **dev** local com e-mail real (A7 do review `autenticacao-e-rbac`). |

## STRIDE

`risco_efetivo: alto` (triagem `auth`, `pii_menor`, `contrato_cross_repo`, `migracao_destrutiva`) → STRIDE completo obrigatório.

| Categoria | Ameaça | Mitigação verificada | Evidência (`path:line`) / teste | Situação |
| :--- | :--- | :--- | :--- | :--- |
| **S** — Falsificação (Spoofing) | Chamar `/api/webmaster/*` sem sessão válida ou forjar identidade de webmaster. | Middleware de auth em `/api/webmaster` + `/api/webmaster/*` (JWT do Access) e `requireRole('webmaster')` em **toda** escrita/publish; leitura também exige sessão. | `app.ts:287-288`; `webmaster-structure.ts:340`; testes `webmaster-structure.test.ts:123-158`, `webmaster-navigation-publish.test.ts:205-224` (escritor 403, anônimo 401) | `OK`. |
| **T** — Adulteração (Tampering) | Payload fora do contrato, item com dois destinos, `parentId` inválido, chave de setting malformada, valor incoerente; editar o arquivo do site fora do serializer. | Zod inline estrito; XOR de destino; chave `^[a-z0-9][a-z0-9._-]{0,63}$`; `valueText`×`valueType`; arquivo gerado por serializer determinístico (escapa `'` e `\`, sem concatenação crua) e `astro check` antes do push. Ressalvas: `parentId` no PATCH (W1), `href` (W3), edição pós-`pr_open` (W2). | `webmaster-structure.ts:48-114,526-536,544-553,1091-1092`; `navigation-serializer.ts:171-186`; `webmaster-navigation.ts:176-189` | **Achados W1/W2/W3**. |
| **R** — Repúdio (Repudiation) | Webmaster nega que criou/alterou/arquivou ou que disparou publicação. | Toda mutação/transição grava `audit_logs` append-only na mesma transação (ator, entidade, de→para, nota); `publish_requests` registra branch/commit/PR/status; o PR no GitHub é prova externa. | `webmaster-structure.ts:273-312`; `structure-workflow.ts:125-127`; `webmaster-navigation.ts:207-244`; `0006_immutable_audit_tables.ts:28-49` | `OK`. |
| **I** — Vazamento (Information disclosure) | Expor e-mail do ator em resposta/log, ou publicar texto/config interna sem intenção. | Respostas devolvem só campos da entidade; audit é interno; módulos serializados contêm só dados públicos (itens visíveis, textos do rodapé, metadados de categoria); logger sem payload. Ressalva: W5 (PII no PR, repo privado). | `webmaster-structure.ts:120-199`; `footer-serializer.ts:76-122`; `observability/logger.ts:15-20`; `publish.ts:1043` | **Achado W5** (condicional). |
| **D** — Negação de serviço (Denial of service) | Listagens ilimitadas, payloads gigantes de settings, publishes repetidos gastando worktree + `npm ci` + `astro check`. | `limit` ≤ 500 e `offset` ≥ 0 (`http/pagination.ts:31-33`); `valueText` ≤ 20 000 e textos limitados; publish serializado pelo lock por repo (`publish-lock.ts`); falha tipada não retenta em laço. Sem rate limiting (spec D3). | `pagination.ts:31-33`; `webmaster-structure.ts:106-111`; `services/publish-lock.ts` | `OK` (risco residual declarado na spec D3). |
| **E** — Elevação de privilégio | `escritor`/`revisor` publicando estrutura, ou webmaster pulando o gate humano e escrevendo na `main` do site. | `requireRole('webmaster')` no servidor para escrita **e** publish; publicação só em branch editorial + PR (merge humano); `pr_open`/`published` recusados na rota de status (`FORBIDDEN_TRANSITION`). Ressalva W2: editar em `pr_open` não abre PR novo (integridade, não elevação). | `webmaster-navigation.ts:124,176-205`; `structure-workflow.ts:138-145`; `webmaster-structure.ts:282-290`; teste `webmaster-structure.test.ts:294-298` (`published`/`pr_open` ⇒ 403) | `OK`, ressalva W2. |

## Observações de contrato (spec × código)

1. **Spec R8 × W1:** a spec exige "pai pertencente ao mesmo menu" — o POST cumpre, o PATCH não. Não é omissão da spec; é lacuna de implementação com teste faltante.
2. **Spec B19 × W4:** B19 documenta que a publicação marca **todos** os itens não deletados como `pr_open`, "inclusive arquivados". O efeito colateral não decidido é que o item arquivado **também é publicado**. A spec precisa dizer se `archived` é excluído da serialização (semântica do ADR-0012 §2.1.5) ou se é estado apenas informativo — decisão D2.
3. **Spec §2.1 (publish) × W2:** o contrato diz que `pr_open` significa "PR aberto" e que o merge é ato humano; não define o que acontece se a linha for editada depois. O comportamento atual (aceitar e não atualizar o PR) é o único que a spec **não** veda explicitamente, e é justamente o que produz estado mentiroso.
4. **Spec R13 × serializer:** `astro check` é o gate final e cobre sintaxe; a fuga de `quote` para `\n` (label com quebra de linha) quebra o TS e vira `422` — correto, mas só com `RUN_ASTRO_CHECK` ligado (default). Não é achado: o gate de CI do site reprova o PR de qualquer forma.
5. **Spec O1:** `publish_requests.content_revision_id`/`page_revision_id` nulos no fluxo estrutural — documentado; **não** tratado como inconsistência aqui.
6. **`menu.code` alimenta o nome da branch** (`editorial/navigation-<code>`): o Zod só exige 1–64 chars. Um código com espaço/`..` faz o `git` recusar a ref (erro não classificado → 500). Robustez, não segurança; entra junto do card de hierarquia (W1) como validação de entrada.

## Escopo verificado (o que foi lido linha a linha)

`apps/api/src/routes/webmaster-structure.ts` (1208 l., integral) · `apps/api/src/routes/webmaster.ts` (185 l., integral) · `apps/api/src/routes/webmaster-navigation.ts` (257 l., integral) · `apps/api/src/routes/webmaster-faq.ts` (257 l., integral) · `apps/api/src/routes/webmaster-footer.ts` (286 l., integral) · `apps/api/src/routes/webmaster-categories.ts` (236 l., integral) · `apps/api/src/services/structure-workflow.ts` (171 l., integral) · `apps/api/src/services/navigation-serializer.ts` (249 l., integral), `faq-serializer.ts` (integral na parte de build/validate/quote), `footer-serializer.ts:40-350`, `category-meta-serializer.ts:55-230`, `site-routes.ts` (87 l., integral) · `apps/api/src/http/pagination.ts` (integral) · `apps/api/src/db/migrations/0010_structure_workflow_status.ts` (via teste de idempotência) · `apps/api/src/services/cloudflare-maintenance.ts:250-340` · testes `webmaster-structure.test.ts` (518 l., integral), `webmaster-navigation-publish.test.ts` (311 l., integral), `webmaster-faq-publish.test.ts`, `webmaster-footer-publish.test.ts`, `webmaster-categories-publish.test.ts`, `webmaster-maintenance.test.ts` (itens de RBAC/audit/redaction) · `estudemarxismo/site@0d88c58` `SiteHeader.astro:48-133`, `SiteFooter.astro:39`, `pages/estudantes/faq/index.astro:95` · docs `adr-0012`, spec `estrutura-webmaster-workflow` (via branch do PR #93).
