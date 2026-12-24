---
feature: copyright-mia
issue: "#52"
range: d39f7f7bca83cad41d992b0368b1cb6f9a19ea26..f9308963b1146b8ed40802f2f74cf5cd08471d62
reviewed_at: 2026-12-20T04:15:00-03:00
verdict: APROVADO
rounds: 1
findings:
  bloqueante: 0
  alto: 0
  medio: 1
  sugestao: 1
checks:
  tests: PASS
  lint: PASS
  semgrep: N/A
  trivy: N/A
  gitleaks: N/A
fechados:
  - achado: C1
    commit: 7f5bbca
    teste: "apps/api/tests/copyright-audit.test.ts — bloco 'Issue #52 / D1' (5 testes HTTP por papel: escritor 403 em POST/PATCH, escritor salvando desmarcado, revisor atestando, carimbo preservado) + e2e/editorial-flow.spec.ts (fluxo completo com a revisora atestando antes do publish)"
  - achado: C2
    commit: dae6bf8 (cms, squash do #127) · 136c2a4 (site, squash do #76)
    teste: "cms/apps/api/tests/serializer.test.ts (5 casos: textos/analises sem o trio, allowlist de chaves do frontmatter, guarda de drift do contrato) + site/tests/unit/copyright-frontmatter.test.ts (3 casos: acervo, contrato e strip do Zod); RED provado por mutação reversa nos dois repos"
---

# Review — copyright-mia (proveniência canônica, créditos MIA+CC e revisão de direitos)

- **Spec:** `docs/specs/copyright-mia.md` (`risco_efetivo: alto`, ADR-0016) — *a retro-spec entra em `main` pelo PR #93 (`t_f751524f`) e o ADR pelo PR #89 (`t_81230f51`); por isso a referência é textual, não link, até o merge*
- **Issue:** `#52` (Fase 3.6) · **Mecanismo em produção desde:** `d39f7f7` (migração `0011`; contrato publicado no `@estudemarxismo/shared 1.3.0`)
- **Range congelado:** `d39f7f7bca83cad41d992b0368b1cb6f9a19ea26..f9308963b1146b8ed40802f2f74cf5cd08471d62`
- **Revisor:** @sec · **Rodada:** `1` · **Data:** `20/12/2026`
- **Tipo:** **retro-review** (o código já está em produção; o veredito vale para o `main@f930896`, que é o `head` do range).

> **Veredito: `APROVADO`** — 0 `[BLOQUEANTE]`, 0 `[ALTO]`, 1 `[MÉDIO]` e 1 `[SUGESTÃO]` com card. As regras de proveniência e de crédito são **fonte única no `@estudemarxismo/shared`**, validadas no **publish** (não na UI), gravadas com responsável e data em transação e auditadas; `copyrightReviewedByName` **não é serializado nem renderizado no site** (verificado no código e no acervo). O único desvio de desenho era o **D1 da spec** (revisão de direitos auto-declarável, sem segundo revisor): **fechado** por decisão de arquitetura — a atestação passou a exigir `revisor`/`webmaster` (ADR-0016 §8; PR #118), com teste HTTP por papel em §Fechados.

## Checks determinísticos

Executados no worktree `t_eec2c625`, branch `docs/reviews-retro3-t_eec2c625`, cujo **código é byte-idêntico** ao `main@f930896` (`git diff f930896 HEAD -- apps packages scripts e2e` → vazio). `node_modules` instalado com `npm ci` no próprio worktree.

| Check | Comando · versão | Saída (exit · contagem) | SHA |
| :--- | :--- | :--- | :--- |
| Testes | `VITEST_MAX_WORKERS=4 npm test` · vitest `4.1.12` | `exit 0 · 79 arquivos / 595 testes passed` | `f930896` |
| Lint | `npm run lint` · eslint `9.39.5` | `exit 0 · 0 erros / 35 warnings` | `f930896` |
| Typecheck | `npm run typecheck` · tsc `5.9.3` | `exit 0 · api + web` | `f930896` |
| Build | `npm run build` · vite/tsc | `exit 0 · api + web` | `f930896` |
| Markdown | `npx -y markdownlint-cli2@0.24.2` | `exit 0 · 55 arquivos · 0 issues` | `f930896` |
| Semgrep | — | `N/A — não instrumentado no repo (card t_f0e171f1)` | `f930896` |
| Trivy | — | `N/A — não instrumentado no repo (card t_f0e171f1)` | `f930896` |
| Gitleaks | `gitleaks git --redact --exit-code 1` · `v8.30.1` | `exit 1 · 169 commits · 3 achados = FALSE POSITIVE` (2 fixtures + 1 exemplo de review), **0 segredos** | `f930896` |

## Contrato `@estudemarxismo/shared` (1.3.0 → 1.4.0)

| Verificação | Evidência |
| :--- | :--- |
| Campos `copyrightReviewedBy/ByName/At` no `DraftSchema` | `src/api-contracts.ts:146-153`; presentes já na tag `v1.3.0` (`d2e2ccc`) — `git show v1.3.0:src/api-contracts.ts` |
| 1.4.0 é **aditiva** para este domínio | `v1.4.0` = `c64872d` (tag anotada publicada). `git diff --stat v1.3.0 v1.4.0 -- src/api-contracts.ts` → `101 insertions(+)`, **0 deletions** (só o contrato do #15: thread/resolução, `prStatus`/`ciStatus`, `DraftDiffSchema`) |
| Pins dos consumidores | `cms/apps/api/package.json:12` e `cms/apps/web/package.json:12` → `1.3.0`; `site/package.json:26` → `1.3.0`; guard `scripts/check-shared-pin.mjs` no CI |
| Regra MIA + CC BY-SA 4.0 exige crédito | `shared/src/content-schemas.ts:203-213` (ao menos um em `tradutores`/`transcritores_mia`) |
| `obra_terceiros: true` força `tipo: 'guia'` | `shared/src/content-schemas.ts:381-387` |
| `status: publicado` exige `revisao_direitos_autorais: true` | `shared/src/content-schemas.ts:178-185`; aplicado no publish por `applySiteLifecycleStatus` + `serializeContentEntry` (`apps/api/src/routes/publish.ts:557-559`; `apps/api/src/git/serializer.ts:124-160`) |
| `fonte_url` obrigatória quando MIA | `shared/src/content-schemas.ts:187-201` |

**Leitura do contrato:** os campos de copyright nasceram na `1.3.0`; a `1.4.0` **não os altera**, apenas acrescenta o contrato da revisão editorial (`#15`). Como o pin dos dois consumidores é o mesmo (`1.3.0`), não há drift para este domínio. O bump para `1.4.0` é o item 2 da Onda 0 (cards `t_c3256390`/`t_2a6c54a6`) e não é requisito do copyright.

## Rodadas

### Rodada 1 — 2026-12-20 — `APROVADO`

| # | Severidade | Local (`Arquivo:linha`) | Achado | Evidência |
| :--- | :--- | :--- | :--- | :--- |
| C1 | `[MÉDIO]` | `apps/api/src/routes/drafts.ts:70-106` (`:102` `previous.copyrightReviewedBy ?? actorId`); `apps/api/src/routes/drafts.ts:747-755`; `apps/api/src/services/editorial-workflow.ts:143-153` | **A revisão de direitos é auto-declarável (D1 da spec).** `resolveCopyrightAuditFields` carimba o **próprio ator** na transição `false → true`, e `canEditRevision` só verifica o status: qualquer papel que edite o rascunho — inclusive o `escritor` autor — pode marcar `revisao_direitos_autorais: true` e publicar. `copyrightReviewedByName` passa a atestar a própria obra, sem segunda pessoa nem papel `revisor`/`webmaster`. A spec §9 D1 e o ADR-0016 §7 registram a decisão como **aberta no PO**; o código cumpre o que está escrito (B12), mas o risco residual é de governança, não de contrato. | Código: `resolveCopyrightAuditFields` usa `actorId` como fallback (`drafts.ts:102`); `canEditRevision` só bloqueia `published`/`pr_open` (`editorial-workflow.ts:143-153`); o check de autor em `drafts.ts:747-755` vale só para `escritor` e não impede o próprio autor de marcar. Teste `apps/api/tests/copyright-audit.test.ts:348` (reconfirmação preserva) e `:257` (desmarcar limpa). Spec §9 D1 e B12. |
| C2 | `[SUGESTÃO]` | `apps/api/tests/` (busca por `copyrightReviewed` + serializer) | **Falta teste de regressão que prove que o frontmatter do site não contém `copyrightReviewed*`.** A garantia hoje é estrutural — o schema do site não declara os campos e o Zod **descarta** chaves desconhecidas (`shared/src/content-schemas.ts:519-523`) —, mas nenhum teste a trava: um futuro `passthrough`/campo adicionado ao schema poderia publicar o nome do revisor sem ninguém notar. | `grep -rn "copyrightReviewed" apps/api/tests` → só DB/hidratação (linhas 24-26, 228-242, 275-309, 334-342, 351-356); nenhum teste chama `serializeContentEntry` com o campo ou inspeciona o frontmatter. `grep -rn "copyrightReviewed" site/` → 0. |

**Antes → correção proposta** (retro-review sem fix nesta rodada):

| # | Antes | Correção proposta (card) |
| :--- | :--- | :--- |
| C1 | `actorId` carimbado na auto-declaração | Decidir D1 no PO: exigir `revisor`/`webmaster` para `revisao_direitos_autorais: true` (ou registrar o residual aceito no ADR-0016) (`t_81574db9`) |
| C2 | Garantia só estrutural | Teste unitário: `serializeContentEntry` com payload contendo `copyrightReviewedByName` → frontmatter sem o campo (`t_027058b7`) |

## Fechados

**Dois achados fechados** (`C1` e `C2`): o `C1` por decisão de arquitetura **D1** implementada no PR #118; o `C2` por teste de regressão nos dois repos (PR #127 no `cms`, PR #76 no `site`). Os contadores `findings.medio: 1` / `findings.sugestao: 1` do frontmatter permanecem como **histórico da rodada 1** (retro-review); a situação atual dos achados é a desta seção.

| Achado | Commit | Teste |
| :--- | :--- | :--- |
| `C1` (MÉDIO) — `escritor` carimbava `copyright_reviewed_by` na própria obra | `7f5bbca` (gate de papel) · `1e01a1a` (ADR-0016 §8) · `e0a9951` (spec §9 D1) | `apps/api/tests/copyright-audit.test.ts` — bloco **“Issue #52 / D1”**: escritor recebe `403 FORBIDDEN_COPYRIGHT_REVIEW` no `POST` e na transição `false → true` do `PATCH`, nada é persistido; escritor continua salvando desmarcado; revisor atesta e o carimbo é dele; rascunho já atestado preserva o carimbo (B12) |
| `C2` (SUGESTÃO) — garantia só estrutural de que `copyrightReviewed*` não vai ao site | `dae6bf8` (cms, #127) · `136c2a4` (site, #76) | `cms/apps/api/tests/serializer.test.ts` — 5 casos: `serializeContentEntry` de `textos` e `analises` com o trio no payload devolve `validated` **e** frontmatter sem `copyrightReviewed`/`…By`/`…ByName`/`…At`, sem a grafia no arquivo publicado e sem o nome do revisor; toda chave do frontmatter é declarada por `SITE_CONTENT_SCHEMAS[tipo].shape`; nenhum schema de conteúdo do site declara o trio. `site/tests/unit/copyright-frontmatter.test.ts` — 3 casos: nenhum dos 70 arquivos do acervo carrega `copyrightReviewed` (texto bruto **e** chaves do frontmatter), nenhum dos 5 schemas declara o campo, e `schema.parse` de um frontmatter real com o trio injetado devolve objeto sem ele. **RED provado por mutação reversa** em cada repo (payload cru no serializador ⇒ 4 falhas; arquivo do acervo com o campo ⇒ 1 falha; campo "declarado" no schema ⇒ 1 falha), com `git diff` vazio após restaurar. |

## Pendências

**Nenhuma pendência aberta** — as duas da rodada 1 estão fechadas (P1/D1 → C1; P2 → C2).

**P1 fechada** (D1 → C1): decisão registrada no ADR-0016 §8, implementada no PR #118 e provada pelo bloco D1 de `apps/api/tests/copyright-audit.test.ts` — ver §Fechados.

**P2 fechada** (C2): teste de regressão no `cms` (`apps/api/tests/serializer.test.ts`, no serializador do publish) e no `site` (`tests/unit/copyright-frontmatter.test.ts`, acervo + contrato) — PRs #127 e #76 — ver §Fechados.

## LGPD

| # | Item | Resultado | Evidência / motivo do N/A |
| :--- | :--- | :--- | :--- |
| 1 | Base legal e finalidade | `OK` | Finalidade: registrar **quem** declarou a origem e **quando** revisou os direitos (Lei 9.610/1998 + política do projeto). Dado: `users.id` + nome resolvido + data (`content_revisions.copyright_reviewed_by/_at`; `audit_logs.draft.copyright_reviewed`). Base legal: cumprimento de obrigação legal/regulatória e legítimo interesse na prova de diligência editorial. |
| 2 | Minimização | `OK` | O CMS guarda **id + nome + data**; não guarda e-mail, documento ou assinatura do revisor. O `copyrightReviewedByName` é derivado de `users.name` na hidratação (`content-repository.ts:1699-1706`) e nunca é copiado para o frontmatter. |
| 3 | PII em logs/URLs | `OK` | O logger não recebe payload editorial (`observability/logger.ts:15-20`); o evento de auditoria grava `reviewedBy` (id) e `reviewedAt`, não o e-mail (`drafts.ts:1023-1035`); URLs de publish não carregam nome. |
| 4 | Dado de menor | `N/A` | O domínio trata autoria/revisão de **obras** e a identidade de colaboradores adultos; não há campo de nascimento nem coleta de dado de criança/adolescente. A triagem `pii_menor: true` da spec marca “PII ou menor?”; o caso concreto é PII de adulto. Qualquer dúvida futura escala ao PO. |
| 5 | Retenção e descarte | `OK` | O carimbo segue a revisão enquanto ela existir; desmarcar limpa `by/at` (B6) e a trilha fica em `audit_logs` append-only. A retenção da trilha é a política geral do ADR-0013 §8 (`t_259fafaa`, commit `5d37218`): 3 anos para a PII, evento preservado — não é regra nova deste domínio. |
| 6 | Direitos do titular | `PARCIAL` | O nome do revisor aparece no CMS autenticado (UI de leitura) e no `audit_logs`; a eliminação/anonimização segue o processo de `users`/`audit_logs` do ADR-0013 §8 e do runbook `retencao-e-descarte-lgpd.md` (`t_259fafaa`, commit `5d37218`). O site público não expõe o nome. |
| 7 | Fixtures e ambientes não-produção | `OK` | Testes usam `@estudemarxismo.test` e DB próprio; nenhum revisor real em fixture. `apps/api/tests/copyright-audit.test.ts` cria atores sintéticos e o teste de factories impede domínio real (`factories.test.ts:63-70`). |

## STRIDE

`risco_efetivo: alto` (contrato cross-repo + PII de revisor + risco jurídico) → STRIDE completo.

| Categoria | Ameaça | Mitigação verificada | Evidência (`path:line`) / teste | Situação |
| :--- | :--- | :--- | :--- | :--- |
| **S** — Falsificação (Spoofing) | Declarar obra de terceiros como autoral, ou se passar por revisor de direitos. | Origem é dado declarado e o publish roda o schema do shared no servidor; o carimbo usa a identidade autenticada (`c.get('user')`), nunca um id do body. | `drafts.ts:380-427,941-980`; `serializer.ts:124-160`; teste `copyright-audit.test.ts:212-255` | `OK`. |
| **T** — Adulteração (Tampering) | Trocar `fonte_origem`/créditos/`obra_terceiros` depois da revisão; gravar enum fora do contrato. | `CHECK` do enum no SQLite; campos de revisão calculados no servidor a partir do payload + estado anterior; validação Zod no publish. | `0011_copyright_audit.ts:23-25`; `drafts.ts:70-106`; `content-schemas.ts:145-214` | `OK`. |
| **R** — Repúdio (Repudiation) | Autor/revisor nega que declarou a origem ou que confirmou a revisão. | `copyright_reviewed_by/_at` persistidos; `audit_logs` `draft.copyright_reviewed` na transição; trilha imutável. | `drafts.ts:1019-1035`; `0006_immutable_audit_tables.ts:28-49`; teste `copyright-audit.test.ts:212-255` | `OK`. |
| **I** — Vazamento (Information disclosure) | Expor nome/e-mail do revisor no site público ou no frontmatter. | `copyrightReviewedByName` só em rota autenticada do CMS; o schema do site não declara o campo e o Zod o descarta; `grep` no acervo e no código do site → 0. | `content-repository.ts:1699-1706`; `content-schemas.ts:519-523`; `serializer.ts:124-160`; `grep -rn copyrightReviewed site/` → 0 | `OK`; **fechado** em C2 — `cms/apps/api/tests/serializer.test.ts` (publish) e `site/tests/unit/copyright-frontmatter.test.ts` (acervo e contrato). |
| **D** — Negação de serviço (Denial of service) | Inflar listas de créditos/URLs para degradar validação; publicar em laço. | Schema limita os campos; publish é single-flight; a execução de `git`/`astro` tem timeout (fechado no card `t_cc264810`). | `content-schemas.ts:142-163`; `services/publish-lock.ts`; review de publish A1 (fechado) | `OK`. |
| **E** — Elevação de privilégio (Elevation of privilege) | `escritor` marcar a própria obra como “direitos revisados” e publicar sem segunda pessoa; editar proveniência de rascunho de outro autor. | Edição exige `canEditRevision` e, para `escritor`, autoria (`drafts.ts:747-755`); o publish exige papel de publicação; **gate de papel na atestação (D1, ADR-0016 §8)**: `escritor` recebe `403 FORBIDDEN_COPYRIGHT_REVIEW` na transição `false → true` e o carimbo só nasce de `revisor`/`webmaster`. Residual: `revisor`/`webmaster` que também é autor atesta a si mesmo (regra de papel, não de pessoa). | `drafts.ts:73` (`canAttestCopyrightReview`), `:294`, `:845`; `publish.ts:833`; testes do bloco D1 em `apps/api/tests/copyright-audit.test.ts` | **Fechado** (`C1` → D1; PR #118). |

## Observações de contrato (spec × código)

1. **R1/R6 (origem declarada manda):** a heurística `isMiaSource` só roda quando `fonte_origem` é `NULL` (`content-repository.ts:156-158`); teste `copyright-audit.test.ts:149-160` prova que `autoral` com “MIA” no nome não resolve para a fonte MIA.
2. **R3/R4 (MIA+CC e obra de terceiros):** bloqueiam no publish via `validateSiteContentPayload`; o rascunho pode ser salvo incoerente (decisão D4 da spec), mas o PR não abre. Testes `:406` e `:437`.
3. **R7/R8 (carimbo e auditoria):** a transição `false → true` grava ator/data e audita uma única vez; reconfirmar preserva e não duplica; desmarcar limpa (B6/B7; testes `:257`/`:348`).
4. **R12 (nome do revisor):** resolvido em lote no `userNameMap` (`content-repository.ts:1701`), sem N+1.
5. **D2 da spec (legado `NULL` permanente):** dívida declarada; o acervo do site já foi backfillado (70 arquivos no commit `9b06dd5`, 43 `autoral` + 10 `mia` + 1 `outro` nos 54 arquivos atuais). Não é achado de segurança.
6. **Escopo do site:** o site aplica sua própria política de atribuição (fonte, tradutores, transcritores, licença) em `ReadingLayout.astro:452-500`; `copyrightReviewedByName` não é frontmatter nem é renderizado.

## Escopo verificado (o que foi lido)

`apps/api/src/db/schema.ts:279-286`; `apps/api/src/db/migrations/0011_copyright_audit.ts` (integral); `apps/api/src/routes/drafts.ts` (`resolveCopyrightAuditFields` `:56-106`, POST `:380-427`, PATCH `:900-1035`, history `:644-681`); `apps/api/src/services/content-repository.ts` (`normalizeFonteOrigemCms` `:64-70`, `resolveOrCreateSourceId` `:142-190`, hidratação `:1141-1170,1660-1725`); `apps/api/src/git/serializer.ts` (integral); `apps/api/src/routes/publish.ts:524-560`; `apps/api/src/services/editorial-workflow.ts` (integral); `apps/api/tests/copyright-audit.test.ts` (integral); `estudemarxismo/schemas` `src/content-schemas.ts:142-214,370-390,492-533`, `src/api-contracts.ts:117-166`, tags `v1.3.0`/`v1.4.0`, `RELEASES.md`/`CHANGELOG.md`; `estudemarxismo/site` (`grep -rn copyrightReviewed` → 0; `src/layouts/ReadingLayout.astro:452-500`; `src/content` 54 arquivos).
