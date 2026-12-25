---
feature: a13-role-labels
issue: "#198"
pr: "#215"
range: aa54cbf2cea258ed5270d980c81bd4109f9763ab..7177df8bcbfd55019acfbf8e0ed2847cf1aa7bbb
head: 7177df8bcbfd55019acfbf8e0ed2847cf1aa7bbb
reviewed_at: 2026-12-25T09:20:00-03:00
verdict: APROVADO
rounds: 1
findings:
  bloqueante: 0
  alto: 0
  medio: 0
  sugestao: 0
checks:
  tests: PASS
  lint: PASS
  semgrep: PASS
  trivy: PASS
  gitleaks: PASS
fechados:
  - achado: "A13 [SUGESTÃO] (parecer redesign-shell-dashboard, rodada 2, pendência P9) — mapa de rótulo de papel triplicado em App.tsx, AppSidebar.tsx e LoginScreen.tsx"
    commit: 7177df8bcbfd55019acfbf8e0ed2847cf1aa7bbb
    teste: "apps/web/tests/role-labels.test.ts (8 casos: ROLE_LABELS/roleLabel, paridade com USER_ROLES, fallback; 2 guardas anti-drift provados por mutação reversa)"
---

# Review — a13-role-labels (fechamento do achado A13 / pendência P9 do parecer redesign-shell-dashboard)

- **Spec:** N/A — refactor de concisão (achado A13 `[SUGESTÃO]` do parecer `docs/reviews/redesign-shell-dashboard-review.md`, linha 155; pendência P9, linha 226; card `t_b1c19189`) · **UX:** N/A (nenhuma microcopy muda) · **ADR:** N/A (sem decisão estrutural)
- **Issue:** `#198` (fechada no PR #206; este PR fecha a pendência P9/A13 do parecer — `(A13, #198)` no commit) · **PR:** `#215` (`main` ← `fix/role-labels-a13-t_b1c19189`, head `7177df8`)
- **Range congelado:** `aa54cbf2cea258ed5270d980c81bd4109f9763ab..7177df8bcbfd55019acfbf8e0ed2847cf1aa7bbb` (**1 commit**, 6 arquivos, +126/−28; `merge-base(origin/main, 7177df8) = aa54cbf` = `origin/main` (release 0.15.0 / #208); `parent(7177df8) = aa54cbf`).
- **Revisor:** @sec · **Rodada:** 1 · **Data:** 25/12/2026
- **Veredito:** **APROVADO** para o range `aa54cbf..7177df8`. Abertos: **0 `[BLOQUEANTE]`**, **0 `[ALTO]`**, **0 `[MÉDIO]`**, **0 `[SUGESTÃO]`**. **Fechado neste range:** A13 `[SUGESTÃO]` (pendência P9 do parecer `redesign-shell-dashboard`, card `t_b1c19189`).
- **Estado do PR no veredito:** head `7177df8bcbfd55019acfbf8e0ed2847cf1aa7bbb`, OPEN, `mergeable=MERGEABLE`, `mergeStateStatus=BLOCKED` **apenas** pelo check `GATE 2 — parecer @sec` (`failure`: falta parecer APROVADO cobrindo este head; dois runs de `edited`/`synchronize`, ambos `failure` pelo mesmo motivo); `git merge-tree --write-tree origin/main 7177df8` → exit 0; CI com `head_sha=7177df8`: **6 `success`** (`Supply-chain, Lint, Typecheck, Unit & Build` 1m54s · `E2E editorial (Playwright + axe-core)` 1m4s · `Autodoc (TypeDoc + baseline)` 32s · `Semgrep` 27s · `Gitleaks` 7s · `Trivy (fs)` 18s) + `GATE 2 — parecer @sec` `failure` **por design**. O GATE 2 fica verde quando **este parecer** entrar na `main` por PR docs-only (mesmo SHA, sem commit novo no #215).

## Resumo executivo

- **O que o PR entrega (A13 / P9).** O achado do parecer `redesign-shell-dashboard-review.md` (rodada 2, linha 155): o mapa `{ escritor: 'Escritor', revisor: 'Editor', webmaster: 'Webmaster' }` estava em 3 arquivos (`apps/web/src/App.tsx:161-165` `ROLE_DISPLAY` · `apps/web/src/components/shell/AppSidebar.tsx:80-88` `DASHBOARD_ROLE_LABELS` + `roleLabel` · `apps/web/src/components/LoginScreen.tsx:8-12` `ROLE_DISPLAY`).
  - **Novo módulo `apps/web/src/lib/role-labels.ts`** (40 linhas): `ROLE_LABELS: Record<UserRole, string>` (`:20-24`) e `roleLabel(role)` (`:38-40`, `ROLE_LABELS[role] ?? role`) com TSDoc + `@example` nos dois exports (`:11-19`, `:26-37`); doc do módulo (`:1-8`) aponta a exceção `UsersView`. Baseline × head: `check:exports-doc` **633/92 → 635/93** (os 2 exports novos documentados).
  - **3 consumidores migrados sem mudar texto visível:** `App.tsx:48` importa `roleLabel` e o toast de sessão passa a usar `roleLabel(nextSession.user.role)` (`:548`; antes `ROLE_DISPLAY[nextSession.user.role]`); `LoginScreen.tsx:4` importa e o badge do seletor dev usa `roleLabel(candidate.role)` (`:158`); `AppSidebar.tsx:16` importa e o badge do usuário usa `roleLabel(user.role)` (`:289`). Os 3 mapas locais saíram; a importação `type UserRole` foi removida dos imports de `App.tsx` e `LoginScreen.tsx`, onde só servia ao mapa (typecheck verde comprova que não sobrou uso).
  - **`UsersView` não é cópia e não foi tocado:** `UsersView.tsx:15-19` tem `revisor: 'Revisor / Editor'` (rótulo da administração de equipe) — conferido no head; `grep` por `revisor:` em `apps/web/src` retorna só `UsersView.tsx:17` e `lib/role-labels.ts:22`.
  - **Teste anti-drift `apps/web/tests/role-labels.test.ts`** (76 linhas, **8 casos**): `ROLE_LABELS` igual ao mapa canônico (`:39-45`); paridade de chaves com `USER_ROLES` (`:47-49`); `roleLabel` = mapa para todo papel do contrato (`:51-56`); fallback para código cru (`:58-60`); **guarda 1** — o literal `revisor: 'Editor'` só aparece em `lib/role-labels.ts` varrendo `apps/web/src` recursivamente (`:62-67`); **guarda 2** — `App.tsx`, `components/LoginScreen.tsx` e `components/shell/AppSidebar.tsx` importam de `./lib/role-labels.js` / `../lib/role-labels.js` / `../../lib/role-labels.js` (`:69-75`).
  - **`CHANGELOG.md:41-44`** — `[Unreleased] › Alterado`, um bullet citando A13, card e issue; sem bump de versão (refactor — D5).
- **Verificação independente (reproduzida por mim, worktree de review em `7177df8`):** foco **1 arquivo / 8 testes**; suíte **110 arquivos / 931 testes** (40,61 s) — +1 arquivo/+8 testes vs `aa54cbf` (**109/923**, medido por mim no worktree base); lint 0 erros/46 warnings (ESLint nos 5 arquivos do diff: 0 erros e só 3 warnings `complexity` pré-existentes — `App.tsx:177` AppShell 59, `App.tsx:1499` arrow 39, `AppSidebar.tsx:111` AppSidebar 18; nenhum no código novo); `lint:md` 90 arquivos/0 issues; `typecheck` + `typecheck:e2e` exit 0; `build` exit 0; `check:bundle` **453,30 kB bruto / 133,57 kB gzip** (orçamento 460/140; folga 6,70 kB); `npm audit --audit-level=high` exit 0 (2 moderate pré-existentes `typedoc`→`minimatch`, baseline idêntico); gitleaks 8.30.1 no range (1 commit, ~5,56 KB) **no leaks found**; semgrep 1.190.0 nos 5 arquivos do diff → **0 findings**; CI **6/7** no `head_sha=7177df8`.
- **Controle negativo (RED pré-fix + 3 mutações reversas — §Checks):** o teste do head contra o módulo da base (`aa54cbf`, worktree base) → **1 failed** (`Cannot find module '../src/lib/role-labels.js'`, falha pelo motivo certo); mutação A (reintroduzir `{ revisor: 'Editor' }` em `App.tsx`) → **1 failed / 7 passed** (`expected [ 'App.tsx', 'lib/role-labels.ts' ] to deeply equal [ 'lib/role-labels.ts' ]`); mutação B (remover o import de `LoginScreen.tsx`) → **1 failed / 7 passed** (teste de import); mutação C (`?? role` → `?? ''` em `lib/role-labels.ts`) → **1 failed / 7 passed** (fallback). Arquivos restaurados pelo git e conferidos por `sha256sum` (5/5 OK); `git status --short` = **0 linhas**.
- **Sonda de texto visível (descartável, removida; `git status` limpo depois):** `<App />` real com `/api/me` = revisor ⇒ badge da sidebar renderiza `Editor`; fluxo dev-login (webmaster → sair) ⇒ seletor dev mostra `Webmaster` e `Escritor` e **não** mostra `Revisor`; login como escritora ⇒ sidebar renderiza `Escritor`. A linha do toast (`App.tsx:548`) foi conferida por leitura do diff + teste unitário de `roleLabel` (o toast tem `durationMs` 5000 e a asserção por `findByText` na sonda não o capturou — não é usado como evidência). **Nenhum texto visível mudou.**
- **Escopo cirúrgico:** 6 arquivos, todos no tema do A13 — `git diff --name-status aa54cbf..7177df8` = `M CHANGELOG.md`, `M apps/web/src/App.tsx`, `M apps/web/src/components/LoginScreen.tsx`, `M apps/web/src/components/shell/AppSidebar.tsx`, `A apps/web/src/lib/role-labels.ts`, `A apps/web/tests/role-labels.test.ts`; **nenhum** arquivo em `apps/api`, `e2e/`, `scripts/`, `.github/`, `package.json`/lockfile/`.npmrc`; nenhuma dependência nova/alterada; nenhuma remoção de funcionalidade.
- **Rastreabilidade (regras do PO):** commit `7177df8` com `(A13, #198)` no subject; PR #215 com `Refs #198`, tabela de risco (5×Não, `risco_efetivo: baixo`), tabela de checks comandos→resultado, prova RED/GREEN + mutação reversa, plano de rollback; handoff na issue #198 (`issuecomment-8065005183`); `CHANGELOG.md` em `[Unreleased] › Alterado`, sem bump.
- **LGPD/STRIDE:** sem tratamento novo de dado pessoal, sem log/URL/mensagem com PII, fixtures sintéticas (papéis do contrato `USER_ROLES`; nenhum e-mail/identidade no diff); `risco_efetivo: baixo` (5×Não na triagem) — §LGPD preenchida, §STRIDE `N/A — risco baixo`. Nenhuma superfície de auth/RBAC/contrato tocada (o mapa é só de exibição).

## Decisão e critério

`APROVADO` exige zero `[BLOQUEANTE]`, zero `[ALTO]` e **checks sem `FAIL`** (`docs/reviews/README.md`) — atendido no range `aa54cbf..7177df8`: `bloqueante: 0`, `alto: 0`, `medio: 0`, `sugestao: 0`; `tests/lint/semgrep/trivy/gitleaks = PASS` (comandos em §Checks determinísticos); LGPD preenchida (com `N/A` explícito) e STRIDE `N/A — risco baixo`.

**Rubrica de severidade usada neste parecer:** `[ALTO]` = quebra de gate determinístico obrigatório no head ou de critério de aceite, ou condição de segurança (alcance remoto sem auth / por usuário comum, exposição de dado pessoal, quebra de fronteira de confiança); `[MÉDIO]` = exige precondição e não expõe dado pessoal; `[SUGESTÃO]` = sem impacto demonstrado de segurança/gate.

O fechamento de A13 foi aceito por **comportamento reproduzido**: o teste novo falha contra a base (módulo ausente) e passa no head; três mutações independentes no head derrubam o teste correspondente; a sonda de renderização confirma que os rótulos visíveis continuam `Escritor` / `Editor` / `Webmaster`. Nada foi rebaixado por fadiga: A13 era `[SUGESTÃO]` (sem impacto de segurança demonstrado) e sai da contagem por **fechamento verificado** (commit `7177df8` + teste).

**Base de cada verificação (critério → evidência):**

| Critério do card `t_d812ffcd` | Evidência |
| :--- | :--- |
| Conformidade com o achado A13 (fonte única em `lib/`, 3 consumidores, TSDoc + `@example`) | `lib/role-labels.ts:1-40`; imports em `App.tsx:48`, `LoginScreen.tsx:4`, `AppSidebar.tsx:16`; `check:exports-doc` 635/93 |
| Escopo cirúrgico (só o follow-up) | `git diff --name-status aa54cbf..7177df8` = 6 arquivos do tema; §Checks |
| Testes presentes e com asserção real | `role-labels.test.ts:38-76` (8 casos); RED pré-fix + mutações A/B/C (tabela §Checks) |
| Gates verdes (statusCheckRollup do PR) | `gh api .../commits/7177df8/check-runs` → 6 `success` + GATE 2 `failure` esperado; checks reproduzidos localmente §Checks |
| `lib/role-labels` cobre os 3 consumidores sem mudar textos visíveis | `grep` no head (`ROLE_DISPLAY`/`DASHBOARD_ROLE_LABELS` = 0 em `apps/web/src`); sonda de renderização (sidebar revisor/escritor + badges do login dev) |
| Sem regressão de a11y/microcopy | diff só troca a fonte do texto (0 mudança de markup/`className`/`aria-*`); `E2E editorial (Playwright + axe-core)` `success` no head; 8/8 + 931/931; sonda de texto |
| Segredos/PII/determinismo | `gitleaks` no range 0 leaks; `semgrep` 0 findings; diff sem e-mail/dado pessoal; `role-labels.test.ts` só lê constantes/arquivos do repo (ordem estável `.sort()`, EOL normalizado) |

## Checks determinísticos

Ambiente: Windows 11 · Node **v26.15.1** · npm **11.6.2** · vitest **4.1.12** · eslint **9.39.5** · tsc **5.9.3** · markdownlint-cli2 **0.24.2** · semgrep **1.190.0** · gitleaks **8.30.1**. Worktree de review em `7177df8` (detached; `git status --short` = **0 linhas**; `sha256sum -c` 5/5 OK antes/depois das mutações), `node_modules` = junction do worktree de review do `t_17c74d28` (commit `e879bd6`; `package.json`/`package-lock.json`/`apps/web/package.json` com `sha256` idêntico ao head em `7177df8` — o range não toca manifestos). Worktree base (`aa54cbf`, `rev-209-base`) usado para o baseline de testes e o RED pré-fix.

| Check | Comando · versão | Saída (exit · contagem) | SHA |
| :--- | :--- | :--- | :--- |
| Testes (foco) | `npx vitest run apps/web/tests/role-labels.test.ts` · vitest 4.1.12 | exit 0 · **1 arquivo / 8 testes passed** (219 ms) | `7177df8` |
| Testes (suíte) | `VITEST_MAX_WORKERS=4 npm test` · vitest 4.1.12 | exit 0 · **110 arquivos / 931 testes passed** (40,61 s) — +1/+8 vs `aa54cbf` (**109/923**, medido por mim no worktree base) | `7177df8` |
| RED pré-fix | `role-labels.test.ts` do head no worktree base `aa54cbf` | **1 failed** (suite) — `Cannot find module '../src/lib/role-labels.js'` (falha pelo motivo certo) | `aa54cbf` (src) |
| Mutação A | `{ revisor: 'Editor' }` reintroduzido em `App.tsx` (worktree de review) | **1 failed / 7 passed** — `expected [ 'App.tsx', 'lib/role-labels.ts' ] to deeply equal [ 'lib/role-labels.ts' ]` | `7177df8` |
| Mutação B | import de `role-labels` removido de `LoginScreen.tsx` | **1 failed / 7 passed** — teste `components/LoginScreen.tsx importa o rótulo de ../lib/role-labels.js` | `7177df8` |
| Mutação C | `?? role` → `?? ''` em `roleLabel` | **1 failed / 7 passed** — `expected '' to be 'desconhecido'` | `7177df8` |
| Sonda de render | `npx vitest run __sec_probe_role_labels.test.tsx` (descartável, removida antes do commit) | **1 passed / 1 failed**: caso 1 `passed` (sidebar revisor → `Editor`); caso 2 falhou **só** na asserção do toast (auto-dismiss; não usada como evidência) e passou nas anteriores — dev-switcher `Webmaster`/`Escritor` sem `Revisor` ✓ e sidebar pós-login → `Escritor` ✓; `git status` limpo depois | `7177df8` |
| Lint | `npm run lint` · eslint 9.39.5 | exit 0 · **0 erros · 46 warnings** `complexity` (baseline); `npx eslint` nos 5 arquivos do diff → 0 erros, 3 warnings pré-existentes (`App.tsx:177`, `App.tsx:1499`, `AppSidebar.tsx:111`) | `7177df8` |
| Markdown | `npm run lint:md` · markdownlint-cli2 0.24.2 | exit 0 · **90 arquivos · 0 issues** | `7177df8` |
| Typecheck | `npm run typecheck` + `npm run typecheck:e2e` · tsc 5.9.3 | exit 0 (api, web) · exit 0 (e2e) | `7177df8` |
| TSDoc dos exports | `npm run check:exports-doc` | exit 0 · **635 exports · 93 arquivos** (baseline `aa54cbf`: 633/92 — +2 exports novos documentados) | `7177df8` |
| Build / Bundle | `npm run build` + `npm run check:bundle` | exit 0 · **453,30 kB bruto / 133,57 kB gzip** (orçamento 460/140; **folga 6,70 kB**) · 25 lazy · CSS 73,11 kB | `7177df8` |
| `npm audit` | `npm audit --audit-level=high` | exit 0 · 2 moderate (`typedoc`→`minimatch`, pré-existente; nenhuma dependência no diff) | `7177df8` |
| Gitleaks (range) | `gitleaks detect --config .gitleaks.toml --log-opts=aa54cbf..7177df8 --redact --no-banner --exit-code 1` · 8.30.1 | exit 0 · **1 commit scanned** · ~5,56 KB · **no leaks found** | `7177df8` |
| Semgrep (arquivos do diff) | `semgrep scan --config p/default --config p/secrets --config p/owasp-top-ten --config p/typescript --metrics=off --json <5 arquivos do diff>` · 1.190.0 | exit 0 · **0 findings** · 214 regras · 5 targets | `7177df8` |
| CI no head | `gh api repos/estudemarxismo/cms/commits/7177df8…/check-runs`; `gh pr checks 215` | **6 success** com `head_sha=7177df8`: Supply-chain/Lint/Typecheck/Unit&Build (1m54s) · E2E editorial (1m4s) · Autodoc (32s) · Semgrep (27s) · Gitleaks (7s) · Trivy (fs) (18s) · **GATE 2 — parecer @sec: failure** (2 runs `edited`/`synchronize`: "Sem parecer APROVADO cobrindo este head" — esperado até este parecer na `main`) | `7177df8` |
| Trivy (local) | — | **não repetido**: `trivy` não instalado e Docker daemon desligado no host (`docker info` exit 1); `package.json`/`package-lock.json`/`.npmrc` sem diff no range (0 linhas). Evidência = job `Trivy (fs)` **success** no mesmo `head_sha=7177df8` | `7177df8` |
| Estado do PR | `gh pr view 215 --json headRefOid,mergeable,mergeStateStatus`; `git merge-tree --write-tree origin/main 7177df8` | head `7177df8bcbfd…`, OPEN, `mergeable=MERGEABLE`, `mergeStateStatus=BLOCKED` (só GATE 2); `merge-tree` exit 0 | `7177df8` |

## Rodadas

### Rodada 1 — 2026-12-25 — `APROVADO` · 0 `[BLOQUEANTE]` · 0 `[ALTO]` · 0 `[MÉDIO]` · 0 `[SUGESTÃO]`

**Nenhum achado novo.** Conferência do fechamento de A13 (antes → depois):

| # | Severidade | Antes (`aa54cbf`) | Depois (`7177df8`, verificado) | Evidência (reproduzida por mim) |
| :--- | :--- | :--- | :--- | :--- |
| A13 | `[SUGESTÃO]` | Mapa de rótulo de papel em **3** arquivos: `App.tsx:163` (`ROLE_DISPLAY`), `LoginScreen.tsx:10` (`ROLE_DISPLAY`), `AppSidebar.tsx:82` (`DASHBOARD_ROLE_LABELS` + `roleLabel` local) | Mapa só em `apps/web/src/lib/role-labels.ts:20-24` (`ROLE_LABELS`) + `roleLabel` (`:38-40`); os 3 consumidores importam (`App.tsx:48`, `LoginScreen.tsx:4`, `AppSidebar.tsx:16`); nenhum `ROLE_DISPLAY`/`DASHBOARD_ROLE_LABELS` restante em `apps/web/src`; `UsersView.tsx:17` mantém `Revisor / Editor` (outro rótulo) | `git grep "revisor: 'Editor'"` em `aa54cbf` = 3 arquivos; no head só `lib/role-labels.ts:22` (mais comentários/docs); `role-labels.test.ts` 8/8; mutação A derruba o guarda de literal; sonda de render confirma `Editor`/`Escritor`/`Webmaster` visíveis |

**Correlatos preservados (não alterados pelo diff):** RBAC/`ROLE_PERMISSIONS` e guards de rota (`App.tsx` intactos no resto), `UsersView` (`Revisor / Editor`), `scripts/sanitize-dev-db.mjs:53` (`FIXTURE_ROLE_LABELS.revisor = 'Revisor'` — mapa de fixture, não cópia), título `'Editor'` da topbar (`App.tsx:1089` — nome da tela do editor, não rótulo de papel), markup/`className`/`aria-*` dos 3 pontos inalterados; `E2E editorial (Playwright + axe-core)` `success` no head.

## Fechados

| Achado | Commit | Teste / evidência que prova o fechamento |
| :--- | :--- | :--- |
| A13 `[SUGESTÃO]` — mapa de rótulo de papel triplicado (`App.tsx`, `AppSidebar.tsx`, `LoginScreen.tsx`) (P9, card `t_b1c19189`) | `7177df8bcbfd55019acfbf8e0ed2847cf1aa7bbb` | `apps/web/tests/role-labels.test.ts:38-76` (8 casos: `ROLE_LABELS`, paridade `USER_ROLES`, `roleLabel`, fallback, guarda de literal `:62-67`, guarda de import nos 3 consumidores `:69-75`); RED pré-fix (`Cannot find module '../src/lib/role-labels.js'`); mutações A/B/C derrubam o teste correspondente; sonda de render (`Editor`/`Escritor`/`Webmaster`) |

## Pendências

**Nenhuma pendência nova** (0 `[MÉDIO]`, 0 `[SUGESTÃO]` abertos neste range). A13/P9 está **fechada** (acima) e a linha P9 de `docs/reviews/redesign-shell-dashboard-review.md` foi anotada como fechada por este PR. As demais pendências do parecer `redesign-shell-dashboard-review.md` seguem como lá registradas (P4 `t_055d0192`, P5 `t_9199fd50`, P6 `t_e372832b`, P7 `t_6cdb71fd`, P8 `t_d76bd01a`) — fora deste range, sem relação com o diff.

## LGPD

| # | Item | Resultado | Evidência / motivo do N/A |
| :--- | :--- | :--- | :--- |
| 1 | Base legal e finalidade | `N/A` | Sem tratamento novo de dado pessoal — o PR só move o mapa de rótulos de exibição para um módulo; nenhum campo, coleta ou finalidade nova. |
| 2 | Minimização | `N/A` | Nenhum campo novo coletado/armazenado; `ROLE_LABELS` cobre só os 3 papéis do contrato (`USER_ROLES`). |
| 3 | PII em logs/URLs | `OK` | Nenhum log/URL/`console.*` no diff; os rótulos são constantes estáticas (`Escritor`/`Editor`/`Webmaster`); `gitleaks` no range sem leaks; `App.tsx:548` só interpola `user.name` (já exibido antes) + `roleLabel(role)`. |
| 4 | Dado de menor | `N/A` | `sem dado de menor no ecossistema`. |
| 5 | Retenção e descarte | `N/A` | Nenhum dado novo persistido. |
| 6 | Direitos do titular | `N/A` | Sem novo titular/dado pessoal no escopo. |
| 7 | Fixtures e ambientes não-produção | `OK` | `role-labels.test.ts` usa só `USER_ROLES`/literais de papel e lê arquivos de `apps/web/src`; nenhum e-mail, nome ou dado real no diff; sonda do revisor usou `*@estudemarxismo.test` (TLD reservado) e foi removida. |

## STRIDE

`N/A — risco baixo` (triagem 5×Não na spec/PR: não muda auth/RBAC/sessão, não trata PII/menor, não muda contrato cross-repo, não mexe em dinheiro, sem migração). O range é um refactor de UI: um módulo de constantes + 3 imports; sem nova rota, sem nova chamada de rede, sem nova permissão, sem novo log. O rótulo é só apresentação — quem decide acesso continua sendo `ROLE_PERMISSIONS`/guards da API (inalterados). `roleLabel` devolve o código cru para valor fora do contrato (`lib/role-labels.ts:39`), exibido como texto (React escapa), sem efeito de autorização.

## Observações (não são achados)

- **Guarda anti-drift é heurístico:** `role-labels.test.ts:62-67` procura o literal `revisor: 'Editor'` em uma linha, varrendo `apps/web/src` (não `scripts/`, `e2e/` nem docs). Pega a forma exata da duplicação que originou o A13 (mapa literal) e falha se alguém reintroduzir o mapa em qualquer arquivo de `apps/web/src`; não pegaria um mapa montado dinamicamente (ex.: `Object.fromEntries`). O guarda de import (`:69-75`) verifica o specifier no texto do arquivo, não o uso da função — combinado com o guarda de literal é suficiente para o risco real (drift de rótulo). Não bloqueia.
- **`path.resolve('apps/web/src')` depende do CWD:** `role-labels.test.ts:15` segue a mesma convenção de `design-tokens.test.ts:19`; a suíte roda da raiz (`npm test` / `vitest run`), nunca de dentro de `apps/web` (que não tem script de teste). Determinismo conferido (ordem de `readdirSync` normalizada por `.sort()`, EOL normalizado em `readSrc`; a varredura de literal lê o arquivo cru, sem dependência de EOL).
- **Delta de comportamento fora do contrato (declarado no PR):** para papel fora de `UserRole` (sessão/cache antigos), `App`/`LoginScreen` antes renderizavam vazio (`ROLE_DISPLAY[role]` = `undefined`) e agora caem no código cru, igual ao que a sidebar já fazia (`?? role`). É defensivo e documentado no TSDoc; os 3 papéis do contrato mantêm texto idêntico.
- **`Accuracy Score` ausente no handoff:** o PR #215 e o comentário da issue (#198) trazem tabela de checks comandos→resultado, prova RED/GREEN + mutação reversa, arquivos e rollback, mas não a linha literal `Accuracy Score 0–100` do runbook `gate-merge.md`. Mesmo critério do parecer `lockfile-emnapi`: substância presente e reproduzida por mim ⇒ observação ao `@infra` (padronizar o bloco nos próximos handoffs), não achado.
- **Trivy local não repetido:** `trivy` não instalado e Docker daemon desligado no host; manifestos/lock sem diff no range. Evidência = job `Trivy (fs)` `success` no mesmo `head_sha=7177df8`. Mesmo critério dos pareceres `paleta-d8`/`redesign-shell-dashboard-a12`/`mdxpreview-contrast-a8`.
- **Hook pré-commit:** o worktree do dev não tinha `.husky/_` (hook não rodou; gates rodados à mão, declarado no PR). O parecer não se apoia nisso: todos os checks do head foram reproduzidos por mim na tabela §Checks.
- **Sem bump de versão:** refactor entra no próximo release; `CHANGELOG.md` `[Unreleased] › Alterado` (`:41-44`) — conforme D5.

## Referências

- PR `estudemarxismo/cms#215` · Issue `#198` · branch `fix/role-labels-a13-t_b1c19189` · card `t_b1c19189` (dev) · card `t_d812ffcd` (este review).
- Achado de origem: `docs/reviews/redesign-shell-dashboard-review.md` (rodada 2, A13 — linha 155; pendência P9 — linha 226).
- `docs/reviews/README.md` · `docs/reviews/TEMPLATE.md` · `docs/runbooks/gate-merge.md` · `AGENTS.md` §3/§5.
- Handoff do dev: corpo do PR #215 e [issuecomment-8065005183](https://github.com/estudemarxismo/cms/issues/198#issuecomment-8065005183).
