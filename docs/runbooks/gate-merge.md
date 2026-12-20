# Runbook — Gate de Merge (fluxo PR squash-only)

**Escopo:** o **gate procedural** que substitui *branch protection* / *rulesets* no
ecossistema `estudemarxismo` (`cms`, `site`, `schemas`). A organização está no **plano
GitHub Free**: tanto a API de *rulesets* quanto a de *branch protection* respondem **403**
(`"Upgrade to GitHub Pro or make this repository public to enable this feature."`), ou seja,
**não há enforcement do lado do GitHub** — o gate é **processo + verificação humana**.
Implementa a decisão **D4** do plano de adequação v2 (Onda 3, item 15). Complementa
[`AGENTS.md`](../../AGENTS.md) §5 (fluxo de trabalho em Issues).

**Dono:** @infra · **Aprovador do merge (GATE 2):** PO · **Revisor técnico:** @sec.

> [!IMPORTANT]
> Este runbook é **normativo**. Como o plano free não permite bloquear o botão de merge,
> o cumprimento depende de **quem aperta o botão**. Se algo aqui não bater com o que o
> GitHub mostra, pare e consulte o card do Kanban antes de forçar.

---

## 1. Contrato do gate (resumo)

| Regra | Valor |
| :--- | :--- |
| Estratégia de merge permitida | **squash only** |
| `merge commit` / `rebase merge` | **desabilitados** no repositório |
| Branch da feature | `feat/issue-<N>-<slug>` (ou `fix/`, `docs/`, `ci/`, `chore/`) |
| PR aponta para | `main` |
| Vínculo com a Issue | linha `Closes #<N>` no **corpo** do PR |
| CI | **obrigatório verde** antes do merge (`gh pr checks <N>`) |
| Review | **@sec**; spec `risco_efetivo: alto` ou mudança cross-repo → **2 reviews** |
| Comando de merge | `gh pr merge <N> --squash --delete-branch` |
| Push direto na `main` | **proibido** — ver §4 |

---

## 2. Estado atual dos repositórios

Verificado em **20/12/2026** com `gh api repos/estudemarxismo/<repo>` (token da conta
`opedropontes`, scopes `repo`, `workflow`, `project`, `read:org`):

```json
// cms · site · schemas — (os três idênticos)
{
  "allow_merge_commit": true,
  "allow_rebase_merge": true,
  "allow_squash_merge": true,
  "delete_branch_on_merge": false
}
```

```json
// rulesets / branch protection — cms · site · schemas
{"message":"Upgrade to GitHub Pro or make this repository public to enable this feature.","status":"403"}
```

**Leitura:** os três repositórios ainda aceitam **merge commit** e **rebase**, e **não**
apagam a branch após o merge. Enquanto a correção (§3) não for aplicada, o squash-only é
apenas combinado verbal.

---

## 3. Aplicar/verificar/desfazer a configuração squash-only

> **Ação do PO** (o worker do Kanban roda não-assistido e o guard bloqueia escritas de API
> em repositório remoto). Execute no **PowerShell**, na raiz de qualquer clone.

### 3.1 Aplicar

```powershell
foreach ($r in @('cms','site','schemas')) {
  gh api -X PATCH "repos/estudemarxismo/$r" `
    -f allow_merge_commit=false `
    -f allow_rebase_merge=false `
    -f allow_squash_merge=true `
    -f delete_branch_on_merge=true | Out-Null
}
```

### 3.2 Verificar (prova obrigatória no card)

```powershell
foreach ($r in @('cms','site','schemas')) {
  Write-Host "== $r =="
  gh api "repos/estudemarxismo/$r" --jq `
    '{allow_merge_commit,allow_rebase_merge,allow_squash_merge,delete_branch_on_merge}'
}
```

Esperado nos três: `false`, `false`, `true`, `true`.

### 3.3 Desfazer (rollback)

```powershell
foreach ($r in @('cms','site','schemas')) {
  gh api -X PATCH "repos/estudemarxismo/$r" `
    -f allow_merge_commit=true `
    -f allow_rebase_merge=true | Out-Null
}
```

**Impacto do rollback:** volta a permitir merge commit/rebase — só faça se o fluxo novo
estiver atrapalhando produção; registre o motivo no card.

---

## 4. Fluxo de PR (GATE 2)

1. **Base sempre atualizada.** Antes de abrir o PR, rebase/merge da `main` na branch da
   feature (`git fetch origin && git rebase origin/main`).
2. **Corpo do PR** com:
   - `Closes #<N>` (fecha a Issue no merge);
   - o que mudou e por quê;
   - provas: saída de `npm run lint`, `typecheck`, `test`, `build` (ou o bloco determinístico
     equivalente) e o SHA do head.
3. **CI verde.** Confirme com `gh pr checks <N>` — **nunca** confie no ícone da UI nem no
   cache da conversa. Todos os checks obrigatórios precisam estar `SUCCESS`
   (`SKIPPED` só quando o próprio workflow prevê, ex.: jobs condicionais por escopo).
4. **Review.** @sec grava o veredito em `docs/reviews/<feature>-review.md`
   (`APROVADO` / `REPROVADO`). Mudança cross-repo (ex.: `cms` ↔ `site` via
   `@estudemarxismo/shared`) exige **2 reviews** e o **pin no range revisado**
   (ver `docs/specs/`, Onda 1).
5. **Merge squash** (só o PO):

   ```bash
   gh pr merge <N> --squash --delete-branch
   ```

6. **Conferência pós-merge.** O squash reescreve a história, então o SHA muda. Confirme que
   a árvore do `main` é a do head aprovado:

   ```bash
   git fetch origin main
   git diff --stat <sha-do-head-aprovado> origin/main   # esperado: sem diferença
   ```

---

## 5. Alerta de push direto na `main`

Push direto na `main` **não é bloqueado** pelo GitHub no plano free. A detecção é por
auditoria — não há, hoje, job dedicado.

### 5.1 Detectar

Liste os commits recentes da `main` e pergunte, para cada um, qual PR o originou:

```bash
gh api "repos/estudemarxismo/cms/commits?sha=main&per_page=30" \
  --jq '.[] | "\(.sha)\t\(.commit.message | split("\n")[0])"' |
while IFS=$'\t' read -r sha subj; do
  prs=$(gh api "repos/estudemarxismo/cms/commits/$sha/pulls" --jq 'length')
  [ "$prs" = "0" ] && echo "PUSH DIRETO  ${sha:0:7}  $subj"
done
```

Qualquer linha `PUSH DIRETO` é um commit que entrou sem PR. (O mesmo comando serve para
`site` e `schemas` trocando o nome do repo.)

### 5.2 O que fazer quando acontecer

1. **Não reverta às cegas.** Se o commit já foi para produção (o `deploy-cms.yml` /
   `deploy.yml` roda em push para `main`), um `git revert` **dispara um novo deploy**. Trate
   como incidente de processo, não como reflexo.
2. **Classifique o conteúdo do commit:**
   - **Segredo/credencial** → siga [`rotacao-segredos.md`](./rotacao-segredos.md) e abra
     entrada em [`incidentes.md`](./incidentes.md);
   - **Código** → verifique se o CI passou (`gh run list --branch main --limit 5`) e se o
     estado em produção está saudável (`GET /api/health`, `GET /api/version`);
   - **Documentação/chore** → apenas registre.
3. **Reconcilie por PR.** Se a mudança precisa de ajuste, abra um PR normal
   (`chore(reconciliacao): ... Closes #<N>`) em vez de novo commit direto — é o PR que
   restaura a conformidade.
4. **Registre.** Comente no card do Kanban com: SHA, autor, o que foi feito e a decisão.
   Push direto reincidente vira pauta de processo com o PO.

### 5.3 Melhoria recomendada (follow-up)

Um job de alerta no `ci.yml` fecha a lacuna sem custo de plano:

```yaml
  direct-push-guard:
    name: Alerta — push direto na main (sem PR)
    if: github.event_name == 'push' && github.ref == 'refs/heads/main'
    runs-on: ubuntu-latest
    steps:
      - name: Verificar se o commit veio de um PR
        env:
          GH_TOKEN: ${{ secrets.GITHUB_TOKEN }}
        run: |
          set -euo pipefail
          n=$(gh api "repos/${GITHUB_REPOSITORY}/commits/${GITHUB_SHA}/pulls" --jq 'length')
          if [ "$n" = "0" ]; then
            echo "::warning title=Push direto na main::O commit ${GITHUB_SHA:0:7} entrou sem Pull Request. Ver docs/runbooks/gate-merge.md §5."
            exit 1
          fi
```

Não implementado neste runbook (exige PR própria + review @sec).

---

## 6. Limitações do plano GitHub Free

| Limitação | Efeito | Mitigação |
| :--- | :--- | :--- |
| Sem *branch protection* / *rulesets* (403) | Nada impede push direto nem merge fora do padrão | Este runbook + revisão humana no GATE 2 + job de alerta (§5.3) |
| Sem *required status checks* | CI vermelho não trava o botão de merge | Conferir `gh pr checks <N>` antes de mergear |
| Sem revisão obrigatória | PR pode ser mergeado sem review | Regra de processo: merge só com veredito de @sec |
| 2FA da organização | Conta do PO é a fronteira de auth do CMS | **Ação do PO** (fora do escopo deste runbook) |

**Risco residual aceito pelo PO** (D4): adotar o fluxo procedural agora e reavaliar upgrade
para GitHub Team se houver reincidência de push direto ou merge fora do padrão.

---

## 7. Checklist do GATE 2

- [ ] Branch no padrão (`feat|fix|docs|ci|chore/...`), baseada na `main` atualizada.
- [ ] Corpo do PR com `Closes #<N>` e provas do gate local.
- [ ] `gh pr checks <N>` **todos verdes**.
- [ ] Veredito de @sec anexado (2 reviews se cross-repo / risco alto).
- [ ] Merge **squash**: `gh pr merge <N> --squash --delete-branch`.
- [ ] `git diff <head-aprovado> origin/main` sem diferença.
- [ ] Sem push direto na `main` no intervalo (§5.1).

---

## 8. Referências

- [`AGENTS.md`](../../AGENTS.md) §5 — fluxo de trabalho em Issues (contexto histórico v1).
- [`../specs/`](../specs/) — specs v2 (contrato, risco provisório/efetivo) — Onda 1/2.
- [`rotacao-segredos.md`](./rotacao-segredos.md) — se o push direto carregou segredo.
- [`incidentes.md`](./incidentes.md) — tabela sintoma → diagnóstico → ação.
- Plano de adequação v2 — `PLANO-ADEQUACAO-V2.md` (Onda 3, item 15; decisões D3/D4/D5).
