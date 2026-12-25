---
feature: redesign-shell-dashboard-a12
issue: "#198"
pr: "#214"
range: aa54cbf2cea258ed5270d980c81bd4109f9763ab..074c6c479e51ce5f629053b0a4c0809dcb5de87b
head: 074c6c479e51ce5f629053b0a4c0809dcb5de87b
reviewed_at: 2026-12-25T08:55:00-03:00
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
  - achado: "A12 [SUGESTÃO] (parecer redesign-shell-dashboard, rodada 2, pendência P8) — toast de sucesso do toggle de manutenção mesmo quando a releitura do GET pós-POST falha"
    commit: 074c6c479e51ce5f629053b0a4c0809dcb5de87b
    teste: "apps/web/tests/webmaster-maintenance.test.tsx (2 casos novos: POST 200 + GET 503 ⇒ sem toast de sucesso, Indisponível com aviso próprio e Tentar de novo sem novo POST; releitura divergente ⇒ toast error e switch no estado real)"
---

# Review — redesign-shell-dashboard-a12 (fechamento do achado A12 / pendência P8 do parecer redesign-shell-dashboard)

- **Spec:** `docs/specs/redesign-shell-dashboard.md` (R7/B4) · **UX:** `docs/ux/redesign-shell-dashboard.md` (§1/§3/§4: "toast após confirmar, com releitura real do GET (sem otimismo)"; `Indisponível` em 502/503) · **ADR:** N/A (sem decisão estrutural)
- **Issue:** `#198` (fechada no PR #206; este PR fecha a pendência P8/A12 do parecer — `Refs #198` no commit) · **PR:** `#214` (`main` ← `fix/issue-198-maintenance-toast-t_d76bd01a`, head `074c6c4`)
- **Range congelado:** `aa54cbf2cea258ed5270d980c81bd4109f9763ab..074c6c479e51ce5f629053b0a4c0809dcb5de87b` (**1 commit**, 3 arquivos, +143/−13; `merge-base(origin/main, 074c6c4) = aa54cbf` = `origin/main` (release 0.15.0 / #208); `parent(074c6c4) = aa54cbf`).
- **Revisor:** @sec · **Rodada:** 1 · **Data:** 25/12/2026
- **Veredito:** **APROVADO** para o range `aa54cbf..074c6c4`. Abertos: **0 `[BLOQUEANTE]`**, **0 `[ALTO]`**, **0 `[MÉDIO]`**, **0 `[SUGESTÃO]`**. **Fechado neste range:** A12 `[SUGESTÃO]` (pendência P8 do parecer `redesign-shell-dashboard`, card `t_d76bd01a`).
- **Estado do PR no veredito:** head `074c6c479e51ce5f629053b0a4c0809dcb5de87b`, OPEN, `mergeable=MERGEABLE`, `mergeStateStatus=BLOCKED` **apenas** pelo check `GATE 2 — parecer @sec` (`fail`: "Sem parecer APROVADO cobrindo este head"); `git merge-tree --write-tree origin/main 074c6c4` → exit 0; CI com `head_sha=074c6c4`: **6 success** (Supply-chain/Lint/Typecheck/Unit&Build, E2E editorial, Autodoc, Semgrep, Gitleaks, Trivy) + GATE 2 failure esperado. O GATE 2 fica verde quando **este parecer** entrar na `main` por PR docs-only (mesmo SHA, sem commit novo no #214).

## Resumo executivo

- **O que o PR entrega (A12 / P8).** O achado do parecer `redesign-shell-dashboard-review.md` (rodada 2, linha 155): `load(true)` engolia o erro do `GET` pós-POST (`setErrorInfo` + `setPhase('error')` e `return`) e `handleConfirmToggle` seguia e disparava o toast de sucesso — o operador via "Modo manutenção ATIVADO" e "Indisponível" ao mesmo tempo.
  - **`load(silent)` devolve o estado confirmado** (`apps/web/src/components/shell/SidebarMaintenanceToggle.tsx:151-173`, assinatura `Promise<MaintenanceState | null>`): `next` quando `configured: true` (`:165`); `null` em `!next || configured !== true` (`:156-162`), em erro (`:166-172`) ou unmount (`:155`, `:167`). TSDoc atualizado com `@param`/`@returns` (`:143-150`).
  - **Toast de sucesso só com confirmação do alvo** (`:204-210`): `if (reloaded?.enabled === target)`; guard de unmount antes de notificar (`:203`).
  - **Releitura falhou depois do `POST` 200** (`:214-218`): `errorInfo = UNCONFIRMED_AFTER_TOGGLE_MESSAGE` (`:30-31`: "A mudança foi enviada, mas não foi possível confirmar o estado agora. Use \"Tentar de novo\" para reler.") + `notify({ …, tone: 'error' })`, **sem** toast de sucesso; o bloco segue em `Indisponível` (phase `error` já posto por `load`) e `Tentar de novo` chama `load()` — relê o `GET` sem novo `POST`.
  - **Releitura ok mas divergente do alvo** (`:211-213`): `notify({ message: describeToggleMismatch(reloaded.enabled === true), tone: 'error' })` (`:57-61`: "A mudança foi enviada, mas a releitura ainda mostra \"Em manutenção\" / \"Site no ar\". Tente novamente."); o switch fica no estado real (`load(true)` já aplicou `setState(next)`).
  - **Testes** (`apps/web/tests/webmaster-maintenance.test.tsx`): 2 casos novos — `POST 200 + GET 503` (`:179-239`: sem toast de sucesso, `Indisponível` com o aviso próprio, 2 GETs + 1 POST, `Tentar de novo` → `ready`/`Em manutenção`, 3 GETs e ainda 1 POST) e releitura divergente (`:241-268`: toast `error` com o estado observado, sem tone `success`, switch `aria-checked=false`/`Site no ar`). `CHANGELOG.md:39-43` (`[Unreleased] › Corrigido`).
- **Verificação independente (reproduzida por mim, worktree de review em `074c6c4`):** foco **2 arquivos / 11 testes** (9 + 2); suíte **109 arquivos / 925 testes** exit 0 (+2 vs `aa54cbf` = 109/923, medido por mim no worktree docs em `aa54cbf`); lint 0 erros/46 warnings (baseline); `lint:md` 90 arquivos/0 issues; `typecheck` + `typecheck:e2e` exit 0; `check:exports-doc` 633/633 exports (92 arquivos); build exit 0; bundle **453,35 kB bruto / 133,59 kB gzip** (orçamento 460/140; folga 6,65 kB); `npm audit --audit-level=high` exit 0 (2 moderate pré-existentes, `typedoc`→`minimatch`); gitleaks 8.30.1 no range (1 commit) **no leaks found**; semgrep 1.190.0 nos 2 arquivos do diff → 0 findings; CI 6/7 no `head_sha=074c6c4`.
- **Controle negativo (mutações reversas + RED pré-fix — ver tabela §Checks):** o componente da base (`aa54cbf`) com os testes do head → **2 failed / 7 passed** no `webmaster-maintenance.test.tsx`; `reloaded?.enabled === target` → `if (reloaded)` → **1 failed** (divergente); remover `setErrorInfo` do `else` → **1 failed** (503); arquivo restaurado byte a byte (`sha256` `244445f2…` antes = depois; `git status` 0 linhas).
- **Escopo cirúrgico:** 3 arquivos, todos no tema do A12 — 1 componente, 1 arquivo de testes, 1 `CHANGELOG.md`. `git diff --name-status aa54cbf..074c6c4` = `M CHANGELOG.md`, `M apps/web/src/components/shell/SidebarMaintenanceToggle.tsx`, `M apps/web/tests/webmaster-maintenance.test.tsx`; **nenhum** arquivo em `apps/api`, `e2e/`, `scripts/`, `.github/`, `package.json`/lockfile/`.npmrc` (diff = 0 linhas); nenhuma dependência nova/alterada; nenhuma remoção de funcionalidade.
- **Rastreabilidade (regras do PO):** commit `074c6c4` com `Refs #198` no corpo; PR #214 com `Refs #198`, tabela de risco (5×Não, `risco_efetivo: baixo`), **roteiro de validação manual** (5 passos URL → esperado) e **Accuracy Score 95**; handoff na issue #198 (`issuecomment-8064985773`); `CHANGELOG.md` em `[Unreleased] › Corrigido`, sem bump de versão (release é commit próprio — D5).
- **LGPD/STRIDE:** sem tratamento novo de dado pessoal, sem log/URL/mensagem com PII, fixtures `@estudemarxismo.test`; `risco_efetivo: baixo` (5×Não na triagem) — §LGPD preenchida, §STRIDE `N/A — risco baixo`. Nenhuma superfície de auth/RBAC/contrato tocada.

## Decisão e critério

`APROVADO` exige zero `[BLOQUEANTE]`, zero `[ALTO]` e **checks sem `FAIL`** (`docs/reviews/README.md`) — atendido no range `aa54cbf..074c6c4`: `bloqueante: 0`, `alto: 0`, `medio: 0`, `sugestao: 0`; `tests/lint/semgrep/trivy/gitleaks = PASS` (comandos em §Checks determinísticos); LGPD preenchida (com `N/A` explícito) e STRIDE `N/A — risco baixo`.

**Rubrica de severidade usada neste parecer:** `[ALTO]` = quebra de gate determinístico obrigatório no head ou de critério de aceite, ou condição de segurança (alcance remoto sem auth / por usuário comum, exposição de dado pessoal, quebra de fronteira de confiança); `[MÉDIO]` = exige precondição e não expõe dado pessoal; `[SUGESTÃO]` = sem impacto demonstrado de segurança/gate.

O fechamento de A12 foi aceito por **comportamento reproduzido**: o teste novo falha contra o componente da base (2 failed) e o componente do head passa; duas mutações independentes no head derrubam o teste correspondente. Nada foi rebaixado por fadiga: A12 era `[SUGESTÃO]` (sem impacto de segurança demonstrado) e sai da contagem por **fechamento verificado** (commit `074c6c4` + teste).

## Checks determinísticos

Ambiente: Windows 11 · Node **v26.15.1** · npm **11.6.2** (binário do host; CI usa Node 24 do `.node-version`) · vitest **4.1.12** · eslint **9.39.5** · tsc **5.9.3** · markdownlint-cli2 **0.24.2** · semgrep **1.190.0** · gitleaks **8.30.1**. Worktree de review `t_17c74d28/repo` em `074c6c4` (detached; `git status --short` = **0 linhas**; `sha256` do componente `244445f2…` antes = depois das mutações), `node_modules` = junction do worktree do card `t_d76bd01a` (mesmo commit `074c6c4` → mesmo `package.json`/lockfile). Worktree de docs (`t_17c74d28/docs`) em `aa54cbf` (branch `docs/reviews-redesign-shell-dashboard-a12`), usado só para a medição do baseline de testes.

| Check | Comando · versão | Saída (exit · contagem) | SHA |
| :--- | :--- | :--- | :--- |
| Testes (foco) | `npx vitest run apps/web/tests/webmaster-maintenance.test.tsx apps/web/tests/sidebar-maintenance.test.tsx` · vitest 4.1.12 | exit 0 · **2 arquivos / 11 testes** (1,44 s) | `074c6c4` |
| Testes (suíte) | `VITEST_MAX_WORKERS=4 npm test` · vitest 4.1.12 | exit 0 · **109 arquivos / 925 testes** (47,35 s) — +2 vs `aa54cbf` (**109/923**, medido por mim no worktree docs) | `074c6c4` |
| RED pré-fix | componente de `aa54cbf` + `webmaster-maintenance.test.tsx` do head (worktree de review) | **2 failed / 7 passed (9)** — os 2 casos novos falham pelo motivo esperado | `aa54cbf` (src) |
| Mutação 1 | `reloaded?.enabled === target` → `if (reloaded)` | **1 failed / 8 skipped** (`releitura confirma estado diferente do alvo`) | `074c6c4` |
| Mutação 2 | remover `setErrorInfo({ message: UNCONFIRMED_AFTER_TOGGLE_MESSAGE })` do `else` | **1 failed / 8 skipped** (`POST 200 + releitura do GET 503`) | `074c6c4` |
| Lint | `npm run lint` · eslint 9.39.5 | exit 0 · **0 erros · 46 warnings** (baseline; `complexity` pré-existente) | `074c6c4` |
| Markdown | `npm run lint:md` · markdownlint-cli2 0.24.2 | exit 0 · **90 arquivos · 0 issues** | `074c6c4` |
| Typecheck | `npm run typecheck` + `npm run typecheck:e2e` · tsc 5.9.3 | exit 0 (api, web, e2e) | `074c6c4` |
| TSDoc dos exports | `npm run check:exports-doc` | exit 0 · **633 exports** · 92 arquivos (sem export novo) | `074c6c4` |
| Build / Bundle | `npm run build` + `npm run check:bundle` | exit 0 · **453,35 kB bruto / 133,59 kB gzip** (orçamento 460/140; **folga 6,65 kB**) · 25 lazy (808,38 kB) · CSS 73,11 kB | `074c6c4` |
| `npm audit` | `npm audit --audit-level=high` | exit 0 · 2 moderate (`typedoc`→`minimatch`, pré-existente; sem dependência nova) | `074c6c4` |
| Gitleaks (range) | `gitleaks detect --config .gitleaks.toml --log-opts=aa54cbf..074c6c4 --redact --no-banner --exit-code 1` · 8.30.1 | exit 0 · **1 commit** · ~8,31 KB · **no leaks found** | `074c6c4` |
| Semgrep (arquivos do diff) | `semgrep scan --config p/default --config p/secrets --config p/owasp-top-ten --config p/typescript --json <2 arquivos .tsx do diff>` · 1.190.0 | exit 0 · **0 findings** · 2 paths | `074c6c4` |
| CI no head | `gh api repos/estudemarxismo/cms/commits/074c6c4…/check-runs`; `gh pr checks 214` | **6 success** com `head_sha=074c6c4`: Supply-chain/Lint/Typecheck/Unit&Build (1m53s) · E2E editorial (50s) · Autodoc (30s) · Semgrep (24s) · Gitleaks (8s) · Trivy (19s) · **GATE 2 — parecer @sec: failure** ("Sem parecer APROVADO cobrindo este head" — esperado até este parecer na `main`) | `074c6c4` |
| Trivy (local) | — | **não repetido**: Docker daemon desligado no host e `trivy` não instalado; `package.json`/`package-lock.json`/`.npmrc` sem diff no range (0 linhas). Evidência = job `Trivy (fs)` **success** no mesmo `head_sha` | `074c6c4` |
| Estado do PR | `gh pr view 214 --json headRefOid,mergeable,mergeStateStatus`; `git merge-tree --write-tree origin/main 074c6c4` | head `074c6c479e51…`, OPEN, `mergeable=MERGEABLE`, `mergeStateStatus=BLOCKED` (só GATE 2); `merge-tree` exit 0 | `074c6c4` |

## Rodadas

### Rodada 1 — 2026-12-25 — `APROVADO` · 0 `[BLOQUEANTE]` · 0 `[ALTO]` · 0 `[MÉDIO]` · 0 `[SUGESTÃO]`

**Nenhum achado novo.** Conferência do fechamento de A12 (antes → depois):

| # | Severidade | Antes (`aa54cbf`) | Depois (`074c6c4`, verificado) | Evidência (reproduzida por mim) |
| :--- | :--- | :--- | :--- | :--- |
| A12 | `[SUGESTÃO]` | `load(true)` engolia o erro do GET pós-POST e `handleConfirmToggle` disparava o toast de sucesso: operador via "Modo manutenção ATIVADO" **e** `Indisponível` ao mesmo tempo | `load(silent)` devolve `MaintenanceState` ou `null` (`:151-173`); sucesso só com `reloaded?.enabled === target` (`:204`); falha da releitura → `Indisponível` + `UNCONFIRMED_AFTER_TOGGLE_MESSAGE` (`:30-31`, `:214-218`) + toast `error`, sem sucesso; divergência → `describeToggleMismatch` (`:57-61`, `:211-213`) + switch no estado real | `webmaster-maintenance.test.tsx:179-239` e `:241-268` (2 casos novos); RED pré-fix 2 failed/7 passed; mutações 1 e 2 derrubam o teste correspondente; foco 11/11; suíte 925/925 |

**Correlatos preservados (não alterados pelo diff):** `InlineConfirm` obrigatório e `Esc` (testes `:110-139` seguem verdes), estado `Indisponível` em 503/502 no `GET` inicial (B4), fail-closed para não-webmaster, modo trilho (`collapsed`), `POST { enabled, confirm: true }` e o caminho feliz de releitura + toast de sucesso (`:141-177`); nada disso mudou de comportamento — só o ramo pós-POST que negava o estado real.

## Fechados

| Achado | Commit | Teste / evidência que prova o fechamento |
| :--- | :--- | :--- |
| A12 `[SUGESTÃO]` — toast de sucesso do toggle de manutenção mesmo quando a releitura do GET pós-POST falha (P8, card `t_d76bd01a`) | `074c6c479e51ce5f629053b0a4c0809dcb5de87b` | `apps/web/tests/webmaster-maintenance.test.tsx:179-239` (`POST` 200 + `GET` 503 ⇒ sem toast de sucesso, `Indisponível` + aviso próprio, `Tentar de novo` relê sem novo `POST`) e `:241-268` (releitura divergente ⇒ toast `error`, switch no estado real); RED pré-fix 2 failed; 2 mutações reversas vermelhas |

## Pendências

**Nenhuma pendência nova** (0 `[MÉDIO]`, 0 `[SUGESTÃO]` abertos neste range). A12/P8 está **fechada** (acima). As pendências do parecer `redesign-shell-dashboard-review.md` seguem como lá registradas (P4 `t_055d0192`, P5 `t_9199fd50`, P6 `t_e372832b`, P7 `t_6cdb71fd`, P9 `t_b1c19189`) — fora deste range, sem relação com o diff.

## LGPD

| # | Item | Resultado | Evidência / motivo do N/A |
| :--- | :--- | :--- | :--- |
| 1 | Base legal e finalidade | `N/A` | Sem tratamento novo de dado pessoal — o PR muda o ramo pós-POST do toggle (mensagens fixas de UI); nenhum campo, coleta ou finalidade nova. |
| 2 | Minimização | `N/A` | Nenhum campo novo coletado/armazenado; `load` já lia `{ enabled, configured, ruleId }`. |
| 3 | PII em logs/URLs | `OK` | Nenhum log/URL novo; as mensagens novas são constantes estáticas (sem `error.message`, e-mail ou token); `UNCONFIRMED_AFTER_TOGGLE_MESSAGE` e `describeToggleMismatch` só interpolam rótulo fixo (`Em manutenção`/`Site no ar`); `gitleaks` no range sem leaks; nenhum `console.*` no diff. |
| 4 | Dado de menor | `N/A` | `sem dado de menor no ecossistema`. |
| 5 | Retenção e descarte | `N/A` | Nenhum dado novo persistido. |
| 6 | Direitos do titular | `N/A` | Sem novo titular/dado pessoal no escopo. |
| 7 | Fixtures e ambientes não-produção | `OK` | `webmaster-maintenance.test.tsx` usa `makeUser(role)` → `*@estudemarxismo.test` (TLD reservado) e `Response` stubado; nenhum e-mail/dado real; nenhum dado novo de fixture. |

## STRIDE

`N/A — risco baixo` (triagem 5×Não na spec/PR: não muda auth/RBAC/sessão, não trata PII/menor, não muda contrato cross-repo, não mexe em dinheiro, sem migração). O range é um ramo de UI do `SidebarMaintenanceToggle` (mensagens de erro + devolução do estado lido): sem nova rota, sem nova chamada de rede (o `GET`/`POST` já existiam), sem nova permissão, sem novo log. O único caminho alterado continua atrás de `canManageWebmaster` na UI e `requireRole('webmaster')` na API (inalterados). Sem entrada de usuário interpretada — o texto novo é constante; `describeToggleMismatch` só escolhe entre dois rótulos fixos por um booleano.

## Observações (não são achados)

- **Microcopy nova fora do §4 do doc UX:** `UNCONFIRMED_AFTER_TOGGLE_MESSAGE` e `describeToggleMismatch` não estão listadas em `docs/ux/redesign-shell-dashboard.md` §4 (que registra a mensagem padrão do estado `Indisponível`). O comportamento segue o §3 ("sem otimismo") e o estado `Indisponível` do §4; registrar as duas mensagens no próximo sync do `@documentador` é higiene — não bloqueia (sem impacto funcional/gate).
- **`configured !== true` na releitura pós-POST:** se o `GET` pós-POST devolvesse `configured: false`, `load` retorna `null` e o `else` sobrescreve o `errorInfo` (com `ENV_HINT`) pelo aviso pós-POST. Só é atingível se as envs `CLOUDFLARE_*` sumirem entre o `POST` e o `GET` (são fixas por processo) — sem impacto prático.
- **`enabled: null` na releitura:** `describeToggleMismatch(reloaded.enabled === true)` mostraria "Site no ar"; o contrato do endpoint diz `enabled: null` só quando `configured` é falso (que já retorna `null` em `load`), então o caso não ocorre.
- **Trivy local não repetido:** Docker daemon desligado no host e `trivy` não instalado; o lockfile/manifestos não têm diff no range. Evidência = job `Trivy (fs)` `success` no mesmo `head_sha=074c6c4`. Mesmo critério do parecer `paleta-d8`.
- **Sem bump de versão:** `fix` de review entra no próximo release; `CHANGELOG.md` `[Unreleased] › Corrigido` (`:39-43`) — conforme D5.
- **Hook pré-commit:** o worktree do dev não tinha `.husky/_` (hook não rodou; gates rodados à mão, declarado no PR). O parecer não se apoia nisso: todos os checks do head foram reproduzidos por mim na tabela §Checks.

## Referências

- PR `estudemarxismo/cms#214` · Issue `#198` · branch `fix/issue-198-maintenance-toast-t_d76bd01a` · card `t_d76bd01a` (dev) · card `t_17c74d28` (este review).
- Achado de origem: `docs/reviews/redesign-shell-dashboard-review.md` (rodada 2, A12 — linha 155; pendência P8 — linha 226).
- `docs/specs/redesign-shell-dashboard.md` (R7, B4) · `docs/ux/redesign-shell-dashboard.md` §1/§3/§4 · `docs/reviews/README.md` · `docs/reviews/TEMPLATE.md` · `AGENTS.md` §3.
- Handoff do dev: corpo do PR #214 (roteiro + Accuracy Score 95) e [issuecomment-8064985773](https://github.com/estudemarxismo/cms/issues/198#issuecomment-8064985773).
