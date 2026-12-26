# ADR-0020 — Faixa de conteúdo no CI/CD do site: isenção content-only no GATE 2, escopo nos scans, preview único, deploy por artefato e auto-merge do PR do CMS

- **Status:** Aprovado (25/12/2026)
- **Data:** 25/12/2026
- **Aprovação:** PO no GATE 1 da spec `pipeline-conteudo` (site#107), em 25/12/2026
- **Card Kanban:** `t_9f056b95` (tenant `estudemarxismo`)
- **Issues relacionadas:** site `#107`
- **Autores:** @arq (Tech Squad)
- **Spec:** `estudemarxismo/site` → `docs/specs/pipeline-conteudo.md`

---

## 1. Contexto

O portal `estudemarxismo.com.br` é estático e o **CMS publica conteúdo abrindo PRs** no repositório do site (`estudemarxismo-cms[bot]`, branch `editorial/<tipo>-<slug>`). O `ci.yml` já tem um fast-path content-only (`scope` → job `content`), mas o resto do pipeline ainda trata conteúdo como código:

- `security.yml` roda os três scans em **todo** PR, sem classificação de escopo — os jobs `gitleaks` (`.github/workflows/security.yml:49`), `semgrep` (`:96`) e `trivy-fs` (`:161`) não têm `if:` nem existe job de escopo;
- o GATE 2 exige parecer `@sec` para todo PR fora da allowlist docs-only (`scripts/check-gate2-review.mjs:156`) e `estudemarxismo-cms[bot]` não está em `BOT_AUTHORS` (`scripts/check-gate2-review.mjs:53`) — todo PR de conteúdo **trava** até aplicar `gate2-exempt` na mão;
- `preview.yml` refaz `npm ci` + build (`preview.yml:41-47`) logo depois de o job `content` já ter feito `astro check` + build (`ci.yml:198-203`);
- na `main`, o `ci.yml` builda (`ci.yml:202-203`) e o `deploy.yml` builda **de novo** (`deploy.yml:55-61`);
- a definição de "content-only" está inline e só no `ci.yml` (`CONTENT_RE` em `ci.yml:86`).

O ruleset `protege-main` exige 8 contextos (`Qualidade & Segurança`, `E2E & A11y (shard 1/2)`, `E2E & A11y (shard 2/2)`, `Lighthouse CI (mobile)`, `Gitleaks (secret scan)`, `Semgrep (SAST — fail-on ERROR)`, `Trivy (fs — vuln,secret,misconfig · fail CRITICAL/HIGH)`, `GATE 2 — parecer @sec`) e o repositório tem `allow_auto_merge=false` e `required_approving_review_count: 0` (lidos via API em 25/12/2026). O PO aprovou o escopo em 25/12/2026 (`site#107`). O modelo de deploy é o ADR-0003 (GitHub Actions → Cloudflare Workers) e a publicação via PR é o ADR-0014 — este ADR **não os supersede**: especializa a faixa de conteúdo dentro deles.

## 2. Decisão

1. **Classificador único** (`scripts/ci/classify-scope.mjs` no `site`): lista de caminhos → `content` | `code`, all-or-nothing, allowlist de extensão (`src/content/**` ∈ {.md,.mdx,.json}; `public/media/**` ∈ mídia), caps de truncamento (300 compare / 3000 PR files), `code` em qualquer erro. Usado por `ci.yml`, `security.yml`, `preview.yml` e importado por `scripts/check-gate2-review.mjs` (sem regex duplicada).
2. **GATE 2**: PR cujos arquivos estejam **todos** na faixa de conteúdo é **isento** de parecer `@sec` (path-based, análogo a docs-only). `docs/release-paths.txt` e `BOT_AUTHORS` intactos — o bot do CMS **não** é isento por autor.
3. **`security.yml`**: job `scope` (checkout do ref base) → `semgrep` e `trivy-fs` com `needs: scope` e `if: ${{ !cancelled() && needs.scope.outputs.content_only != 'true' }}`; `gitleaks` roda sempre.
4. **Preview único**: o job `content` do `ci.yml` faz `wrangler versions upload` + comentário `<!-- preview-url -->` no PR; `preview.yml` deixa de rodar para content-only (ganha job `scope` + guarda).
5. **Deploy por artefato**: `ci.yml` publica `dist-<head_sha>` na `main` (jobs que já buildam: `content` e `smoke`); `deploy.yml` (`workflow_run`) baixa por `run-id` e roda `wrangler deploy` sem rebuild; ausente/expirado ⇒ fallback build; `workflow_dispatch` continua buildando.
6. **Auto-merge (squash)** do PR de conteúdo: o `cms` chama GraphQL `enablePullRequestAutoMerge(mergeMethod: SQUASH)` logo após criar/reusar o PR, só no call site do publish de conteúdo, com falha **não-fatal**. Pré-requisito de implantação: `allow_auto_merge=true` nas settings do site (`@infra`/Maestro).
7. **Fail-safe**: arquivo fora da faixa, rename com `previous_filename` fora dela, truncamento ou erro ⇒ `code`/suíte integral; todo job que depende do `scope` usa `!cancelled()` para não virar skipped-verde quando o `scope` falha.

## 3. Alternativas consideradas

| Alternativa | Por que foi descartada |
| :--- | :--- |
| Adicionar `estudemarxismo-cms[bot]` a `BOT_AUTHORS` no GATE 2 | isenta por **autor**: o mesmo app também abre PR de `src/data/navigation.ts`, `faq.ts`, `footer.ts`, `category-meta.ts` (rotas webmaster) — código passaria sem parecer. A isenção tem de ser por caminho |
| Filtro de caminho no workflow (`on.pull_request.paths:`) | o contexto obrigatório nunca é reportado ⇒ "Expected — waiting for status to be reported" ⇒ merge bloqueado. Só `if:` de **job** mantém o check verde (skipped = Success) |
| Alterar o ruleset `protege-main` (remover contextos em PR de conteúdo) | desnecessário (skipped job conta como sucesso) e mexe em configuração de branch protection sem ganho |
| Manter `preview.yml` em content-only e só trocar o gatilho por `paths-ignore` | `paths-ignore` no workflow repete regex de caminho (viola o classificador único) e o skip de workflow bloqueia required checks de outros contextos do mesmo workflow se aplicado errado |
| Um job dedicado de "artefato" que builda na `main` | adiciona build na `main` (o caminho `full` já tem 3 builds: `e2e` ×2 e `lighthouse`); publicar pelos jobs que já buildam evita peça nova |
| `deploy.yml` continuar buildando sempre | mantém 2 builds por publicação — exatamente o problema que a decisão 4 do PO ataca |
| Auto-merge via workflow do site (`pull_request_target`) | daria a um workflow disparado por PR o poder de mesclar; o caminho natural é o app que já abriu o PR usar o próprio token de instalação |
| Sem allowlist de extensão (só prefixo `src/content/`, `public/media/`) | aceita `public/media/x.html`/`.svg` (página mesma-origem) e `src/content/*.ts` (módulo importável por MDX) como conteúdo — amplia demais a faixa |

## 4. Consequências

- **Positivas:** PR de conteúdo passa a ter **1 build** (com preview) e **mergeável sem rótulo manual**; `semgrep`/`trivy-fs` deixam de rodar em conteúdo; publicação content-only na `main` usa **1 build** (artefato) em vez de 2; uma única definição de "content-only" para todos os gates; PR de código permanece byte a byte igual (suíte integral + parecer).
- **Negativas / custos:** mais um job `scope` por PR em `security.yml`/`preview.yml` (~20 s cada); um módulo novo (`classify-scope.mjs`) + 2–3 arquivos de teste unitário; `deploy.yml` ganha download de artefato + guarda + fallback (mais um ramo); mudança no `cms` (método novo no cliente GitHub + chamada no publish).
- **Neutras / a observar:** o caminho `full` da `main` (árvore diferente do PR) continua sem artefato → o deploy builda (fallback, como hoje); `require_extra_approval_for_unattributed_changes: true` no ruleset pode exigir aprovação extra em PR aberto por app (verificar no 1º PR assistido).

## 5. Riscos e mitigações

| # | Risco | Prob. | Impacto | Mitigação |
| :--- | :--- | :--- | :--- | :--- |
| R1 | Código passar como conteúdo (exceção indevida) | baixa | alto | classificador all-or-nothing + allowlist de extensão + `previous_filename` + `--no-renames` + checkout do ref base + testes unitários |
| R2 | Segredo em conteúdo | baixa | alto | `gitleaks` roda sempre (inclusive content-only) + push protection do GitHub + `.gitleaks.toml` |
| R3 | MDX/HTML cru em `src/content/**` (expressão/`import` executado no build) | média | alto | build + `astro check` + Zod continuam como gate; CSP atual limita; residual: escritor do CMS pode pôr `import`/`{expressão}` no corpo (serializer repassa sem sanitizar) — mitigação recomendada (fora do escopo, D2): guard no build rejeitando HTML cru/`import` fora da allowlist de componentes |
| R4 | Artefato ausente/expirado | média | baixo | fallback build + retenção de 7 dias + guarda `dist/index.html` |
| R5 | Auto-merge publicar antes de revisão humana da preview | alta (desenho) | médio | decisão consciente do PO: a revisão editorial é no CMS; o preview é QA de layout; só mescla com checks verdes |
| R6 | `scope` falho ⇒ job skipped = Success | baixa | alto | `!cancelled() && … != 'true'` nos jobs novos + `scope` que nunca falha; residual nos `if:` de `ci.yml` (pré-existente, D3) |
| R7 | `require_extra_approval_for_unattributed_changes: true` no `protege-main` bloquear PR do app | média | alto | verificar no 1º PR assistido; se bloquear, decisão do PO (fora de escopo alterar o ruleset) |
| R8 | Auto-merge armado em PR que não é de conteúdo | baixa | alto | método separado, só chamado no call site do publish de conteúdo; rotas webmaster não chamam; teste no `cms` |

## 6. Plano de execução (opcional)

1. **GATE 1** — PO aprova a spec `pipeline-conteudo` e os pontos abertos (D1–D4, §9 da spec).
2. **`site`** — @dev implementa na ordem: classificador + testes → GATE 2 (import + isenção) → `security.yml` (`scope` + `if:`) → preview no job `content` + `preview.yml` → artefato (`ci.yml`/`deploy.yml`) → docs (`runbook`, `DEPLOY.md`, `CHANGELOG.md`).
3. **`cms`** — card separado para o auto-merge (`enableAutoMerge` no cliente + chamada no publish + testes).
4. **Implantação** — `@infra`/Maestro habilita `allow_auto_merge=true` nas settings do site; **1º PR de conteúdo assistido** valida a faixa ponta a ponta (V1–V8 da spec, incluindo R7).
5. **Rollback** — `allow_auto_merge=false` (desliga o auto-merge sem deploy); `GATE2_MODE: report`; revert dos PRs (cms → site).

## 7. Decisões do dono

| # | Ponto | Estado |
| :--- | :--- | :--- |
| D1 | `require_extra_approval_for_unattributed_changes: true` no ruleset: se o PR do app exigir aprovação extra, o auto-merge não fecha — aceitar mexer no parâmetro do ruleset, usar `gate2-exempt` ou merge manual? | **decidida no GATE 1 (25/12/2026)** — verificar no 1º PR assistido (V6); se o parâmetro bloquear o PR do app, o PO desliga `require_extra_approval_for_unattributed_changes` no ruleset (não alterar o ruleset neste PR) |
| D2 | Guard de build rejeitando HTML cru/`import` fora da allowlist de componentes em `src/content/**` (mitigação do MDX executável) | **decidida no GATE 1 (25/12/2026)** — aceito: card próprio para o guard (fora do diff desta feature) |
| D3 | Estender `!cancelled() &&` aos `if:` de `quality`/`e2e`/`lighthouse` do `ci.yml` (fail-closed no caminho de código) | **decidida no GATE 1 (25/12/2026)** — adiada (DT): não estender `!cancelled()` aos `if:` do `ci.yml` agora |
| D4 | Allowlist de extensão dentro de `src/content/**` e `public/media/**` (refinamento fail-safe sobre o texto do PO) | **decidida no GATE 1 (25/12/2026)** — ratificada (P1 da spec `pipeline-conteudo`) |

---

> **Errata (25/12/2026) — ordem do armamento do auto-merge (achado M1 do parecer do PR #232, card `t_d7c7f591`; ratificação do dono pendente).**
> A decisão 6 diz "logo após criar/reusar o PR". A revisão independente provou que armar o auto-merge **antes** de `commitPublishBookkeeping` deixa, num erro não-stale (500), o PR aberto com auto-merge armado e **sem** linha em `publish_requests` — o webhook de merge não reconcilia (`publish_request_not_found`) e a linha **R** do STRIDE da spec §5 ("quem publicou isto?") deixa de valer nesse caminho. O `cms` passa a chamar `enablePullRequestAutoMerge` **depois** de o bookkeeping estar persistido (`commitPublishBookkeeping` → `null`) e antes do `200`, no mesmo call site (só o publish de conteúdo), ainda **não-fatal**. A decisão não muda (método, call site, `SQUASH`, não-fatal, `allow_auto_merge` como kill-switch) — só o momento do armamento, para que 409 (`STALE_DRAFT`) e 500 nunca deixem PR armado. A spec `pipeline-conteudo` §7.2/R18 (repo `site`) recebe a mesma errata de 1 linha (card de follow-up).
