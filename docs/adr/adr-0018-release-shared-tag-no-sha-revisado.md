# ADR-0018 — Release do `@estudemarxismo/shared`: tag anotada no SHA aprovado da `main` (nunca em branch)

- **Status:** Proposto
- **Data:** 20/12/2026
- **Aprovação:** — (Proposto). A **direção** que este ADR formaliza foi autorizada pelo PO em 20/12/2026 na decisão **D2** do `PLANO-ADEQUACAO-V2.md` (*"Publicar `shared 1.4.0` da `main` + pins; `v1.3.0` imutável"*); o **texto** aguarda ratificação (§7).
- **Card Kanban:** `t_dfa8bba5` (este ADR, tenant `estudemarxismo`); `t_c3256390` (execução da release 1.4.0).
- **Issues relacionadas:** CMS `#15` (contrato de revisão editorial — **não lançado**), CMS `#52` (copyright MIA — lançado em 1.3.0), repositório `estudemarxismo/schemas`.
- **Autores:** `@arq` (Arquiteto de Soluções), a partir de fatos verificados nos três repositórios em 20/12/2026 (evidências em §1.1).
- **Relacionados:** [`adr-0001-extracao-shared.md`](./adr-0001-extracao-shared.md) (**Aprovado** — decide *onde* o pacote vive; **não** é superseded, ver §2.6), [`adr-0003-modelo-deploy-github-actions.md`](./adr-0003-modelo-deploy-github-actions.md) (**Aprovado** — GitHub Actions como dono de deploy/publicação).
- **Supersedes:** — (**não supersede nenhum ADR**). O ADR-0001 trata da **extração** do shared; este trata de **como uma versão dele é cortada, tagueada e publicada**. Este ADR é normativo também para o repositório `estudemarxismo/schemas`, que não tem diretório de ADRs próprio — o ledger canônico dele (`RELEASES.md`, §2.4) referencia este documento.

---

## 1. Contexto

### 1.1. O que aconteceu (fatos verificados, com evidência)

| # | Fato | Evidência |
| :--- | :--- | :--- |
| F1 | A tag `v1.3.0` é **anotada** (objeto de tag, não tag leve) | `git cat-file -t v1.3.0` → `tag`; objeto `fec7442`, tagger `Pedro Pontes`, `2026-12-19T23:54:44Z`, mensagem `@estudemarxismo/shared 1.3.0 — DraftSchema copyrightReviewedBy/ByName/At (#52)` |
| F2 | Ela aponta para o commit `d2e2ccc` | `gh api repos/estudemarxismo/schemas/git/tags/fec7442` → `object.sha = d2e2ccc`; `refs/tags/v1.3.0` = `fec7442` |
| F3 | `d2e2ccc` vive na branch `release-1.3.0`, **fora da `main`** | `git branch -a --contains d2e2ccc` → `release-1.3.0`, `remotes/origin/release-1.3.0`; `main` = `origin/main` = `243d17f` |
| F4 | A `main` **não** contém o commit tagueado | `git merge-base --is-ancestor d2e2ccc main` → **falso**; base comum = `29d1751` |
| F5 | O contrato do #15 (`033bf8c`) **está na `main`** e **não** na tag | `git merge-base --is-ancestor 033bf8c d2e2ccc` → **falso**; `… 033bf8c main` → **verdadeiro** |
| F6 | A diferença `tag → main` é exatamente o contrato do #15 | `git diff --stat d2e2ccc main` → `CHANGELOG.md`, `src/api-contracts.ts` (**+101**), `tests/contracts.test.ts` (**+131**) = **+249 linhas** |
| F7 | A `main` declara `version: 1.3.0` — o **mesmo número** já publicado com outros bytes | `estudemarxismo-schemas/package.json` L3, em `243d17f` |
| F8 | O publish de 1.3.0 saiu **da tag**, logo dos bytes de `d2e2ccc` | run `Release` · head branch `v1.3.0` · head SHA `d2e2ccc` · `success` · `2026-12-19T23:54:51Z` |
| F9 | O pacote 1.3.0 instalado **não** expõe o contrato do #15 | `estudemarxismo-cms/node_modules/@estudemarxismo/shared/` (`version: 1.3.0`) — `dist/api-contracts.d.ts` com **0** ocorrências de `DraftDiffSchema`, `prStatus`, `parentCommentId` |
| F10 | Os **três pins** dos consumidores estão em `1.3.0` (versão sem o #15) | CMS `apps/api/package.json` L12, CMS `apps/web/package.json` L12, site `package.json` L26 |
| F11 | A política já **existia em prosa** e foi violada na prática | schemas `README.md` L64 (*"Versão publicada é a tag anotada `vX.Y.Z` em `main`"*) e L65 (*"Imutável. Versão publicada não se sobrescreve"*); `RECONSTRUCAO.md` L229–231 |
| F12 | O guia do pacote **contradiz** a imutabilidade | `RECONSTRUCAO.md` L490–492 (*"a tag da versão com falha deve ser removida (`git push origin :vX.Y.Z`) antes de re-taguear"*) e L504–506 (*"Se a tag aponta para um commit errado … remova a tag e re-tagueie"*) |
| F13 | Não existe **ledger** de releases; o guia lista só as duas primeiras | `ls RELEASES.md` → não existe; `RECONSTRUCAO.md` §5.5 (L288–293) registra apenas `v1.0.0` e `v1.0.1` |
| F14 | O workflow de release **não roda testes** | `.github/workflows/release.yml` L1–37: `checkout` → `setup-node` → `npm ci` (L26–29) → `npm run build` (L31–32) → `npm publish` (L34–37). Sem `test`. Confirmado em `RECONSTRUCAO.md` L170–171 |
| F15 | Não há **Release object** no GitHub (só tag + pacote) | `gh release list -R estudemarxismo/schemas` → vazio |
| F16 | A automação de tag do CMS carimba **o HEAD em que foi disparada**, sem assertiva de `main` | `.github/workflows/cut-release.yml` L84–92 (`git tag -a "${NEXT}"` + `git push origin "${NEXT}"`, sem comparar com `origin/main`) |
| F17 | O guard de pin entre os **dois** consumidores já existe e compara os repos via API | `estudemarxismo-cms/scripts/check-shared-pin.mjs` e `estudemarxismo-site/scripts/check-shared-pin.mjs` (pin exato `^\d+\.\d+\.\d+$`, sem `^`/`~`; falha com exit 1 se divergirem) |
| F18 | O fluxo v2 adota **squash-only** (o SHA de squash é o aprovado) | `PLANO-ADEQUACAO-V2.md` §2/Onda 3 item 15 e decisão **D4**; histórico da `main` do CMS já é squash (`…(#52)`) |

### 1.2. A tensão

**A 1.3.0 foi publicada com o número certo e o conteúdo errado.** O contrato do #15 (thread/resolução de comentários, diff rascunho × main, `prStatus`/`ciStatus`) entrou na `main` em `ae06b16` e no pacote em `033bf8c`, mas a tag — e portanto o tarball publicado — ficou no `d2e2ccc`, um commit da branch de release. Os consumidores pinados em `1.3.0` (F10) recebem um pacote **sem** os tipos que o CMS já usa: o pin diz "1.3.0" e o contrato não bate com a `main` que o consome.

**O estado não é reparável — só substituível.** O número `1.3.0` está gasto no GitHub Packages (re-publicar dá `409 Conflict`, `RECONSTRUCAO.md` §8.5) e a tag é declaradamente imutável (`README.md` L65). Logo a `main` que diz `version: 1.3.0` (F7) é um **rótulo falso**: existem dois artefatos distintos com o mesmo nome, e o único reparo possível é uma **versão nova** (1.4.0) cortada da `main`.

**A causa não é semver nem "tag" — é o desacoplamento entre a tag e o que foi revisado.** O processo só tem uma garantia a entregar: `tag = SHA revisado na main = bytes publicados`. Hoje essa garantia existe apenas em prosa (F11); **nenhuma checagem mecânica a impõe** — o workflow de release aceita qualquer tag (F14), a automação de tag carimba o HEAD em que foi disparada (F16) e o guia do próprio pacote ensina a apagar e re-taguear (F12), ou seja, oferece uma saída que destrói exatamente a garantia.

**O que já está decidido fora deste ADR:** a extração e a fronteira do pacote (ADR-0001), GitHub Actions como dono da publicação (ADR-0003), o semver estrito e a prosa "tag = release, em `main`, imutável" (schemas `README.md` L51–68) e o squash do fluxo v2 (D4). Este ADR decide **a mecânica que torna essa prosa verdadeira, verificável e irreversível**.

---

## 2. Decisão

Releases do `@estudemarxismo/shared` passam a seguir **cinco regras invioláveis**. Elas valem para **todo** release, sem a exceção "só desta vez" — a exceção é justamente o que produziu o estado da §1.

### 2.1. R1 — Release sempre cortado da `main`, depois do merge

1. **Não existe branch de release.** `release-X.Y.Z` está **proibida** (a `release-1.3.0` existente é encerrada: não recebe nada e é removida no card da 1.4.0). O artefato de release é um **PR para a `main`** contendo, em um único commit: `package.json` (`version`) + `package-lock.json`, a seção `## [X.Y.Z] - AAAA-MM-DD` do `CHANGELOG.md` e a linha correspondente no `RELEASES.md` (§2.4).
2. **O SHA aprovado é o commit de squash** desse PR já na `main` (fluxo v2, D4). Definição operacional de **SHA aprovado**: o commit que (a) está na `main`, (b) é o resultado do squash do PR de release e (c) tem árvore **idêntica** à revisada no gate G2. A igualdade é verificável, não presumida: `git diff <head-do-PR> <squash>` deve ser **vazio** antes de taguear.
3. **Hotfix não é exceção.** Correção urgente = PR de fix na `main` → squash → **nova versão patch** cortada do novo SHA. Nunca reaproveitar branch, nunca taguear um commit que não esteja na `main`.
4. Enquanto o squash-only não estiver ativo em todos os repositórios (D4 é da Onda 3), o release **espera**: não se tagueia merge-commit automático nem HEAD de branch. Se um merge não-squash for inevitável, o SHA tagueado continua sendo um commit **da `main`** cuja árvore foi revisada — na prática, o commit de squash.

### 2.2. R2 — A tag anotada aponta para o SHA aprovado (nunca para branch)

1. **Anotada, nunca leve:** `git tag -a vX.Y.Z <SHA_APROVADO> -m "Release vX.Y.Z — <resumo>"`. A tag leve não carrega tagger/data/mensagem e não serve de âncora auditável (F1 mostra que o repositório já usa anotada).
2. **SHA explícito no comando.** `git tag -a vX.Y.Z <SHA>` — nunca `git tag -a vX.Y.Z` sem argumento (que carimba o HEAD do momento) e nunca `-f`.
3. **Gate pré-tag (obrigatório, mecânico).** Antes do push da tag, um script (`scripts/release-tag.sh`, a criar no card da 1.4.0) verifica **todas** as condições e aborta na primeira falha:

   | # | Condição | Como é verificada |
   | :--- | :--- | :--- |
   | G1 | `SHA_APROVADO` é o tip atual da `main` remota | `git fetch origin main` + `[ "$SHA" = "$(git rev-parse origin/main)" ]` |
   | G2 | O SHA é o squash do PR de release, com árvore igual à revisada | `git diff <head-do-PR> <SHA>` vazio (registro no PR) |
   | G3 | `ci.yml` verde **nesse** SHA | `gh run list -R estudemarxismo/schemas --commit "$SHA"` → `CI` = `success` |
   | G4 | `package.json#version` == `X.Y.Z` | leitura do arquivo no SHA |
   | G5 | `CHANGELOG.md` tem `## [X.Y.Z] - AAAA-MM-DD` | `grep -F "## [$VER]"` |
   | G6 | `RELEASES.md` tem linha com `$VER`, a tag e o `$SHA` | `grep -F` da linha exata |
   | G7 | A tag `vX.Y.Z` não existe (local nem remota) | `git rev-parse -q --verify refs/tags/vX.Y.Z` + `git ls-remote --tags origin` |

4. **Assertiva no `release.yml` (defesa em profundidade).** Antes do `npm publish`, o workflow falha se o commit tagueado **não for ancestral da `main`** (`git fetch origin main` + `git merge-base --is-ancestor HEAD origin/main`) ou se o checkout não for o commit da tag. Isso é precisamente o gate que teria barrado a `v1.3.0` de publicar (F3/F4). O mesmo passo passa a rodar `npm run typecheck` e `npm test` antes do publish (o workflow hoje **não roda testes** — F14 —, o que é incompatível com uma tag imutável: um publish errado não tem conserto, só uma versão nova).
5. **Push só da tag:** `git push origin vX.Y.Z` (a `main` já foi pushada no merge do PR). Nunca `--force`, nunca `--tags` que empurre tags antigas por acidente.

### 2.3. R3 — Tag publicada é imutável

1. **Depois do push da tag, é proibido:** `git tag -f`, `git push --force origin vX.Y.Z`, `git push origin :vX.Y.Z` — **mesmo que o publish tenha falhado**. A imutabilidade começa no push da tag (o instante em que o `release.yml` dispara), não no fim do workflow.
2. **A única repetição permitida é *rerun* do mesmo workflow no mesmo SHA** (`gh run rerun <run-id>`), e apenas quando a falha for de infraestrutura (token, registry fora, runner) e a versão **ainda não** estiver no registry. Re-executar não move a tag: os bytes continuam os do SHA aprovado.
3. **Correção = nova versão.** Se os bytes precisam mudar (bug, schema errado, contrato faltando — o caso da `v1.3.0`), a resposta é **patch/minor/major** novo, com nova tag no novo SHA. Se a versão já foi publicada, `409 Conflict` é a lei do registry e o número está gasto.
4. **Isso revoga explicitamente** a saída de `RECONSTRUCAO.md` L490–492 e L504–506 ("remova a tag e re-tagueie"). O guia será corrigido no card de documentação (§6), mas a regra vale a partir da ratificação deste ADR.

### 2.4. R4 — Um commit de release com versão + CHANGELOG + `RELEASES.md`; publish só no `release.yml` do tag

1. **No mesmo commit de release** (o do PR, §2.1): `npm version <X.Y.Z> --no-git-tag-version` (a tag é criada depois, **no SHA da `main`**, por §2.2), a seção `## [X.Y.Z] - AAAA-MM-DD` do `CHANGELOG.md` e a linha nova do `RELEASES.md`.
2. **Publish só pelo `release.yml`**, disparado pelo push da tag. `npm publish` local/`npm login` na máquina do dono está **proibido** (contradiz a higiene de credenciais do achado C1 e não tem proveniência).
3. **`RELEASES.md` (ledger append-only), na raiz de `estudemarxismo/schemas`.** Uma linha por release, sem reescrita de linhas antigas:

   | Versão | Tag (objeto) | SHA (`main`) | Data | Issue/PR | Run |
   | :--- | :--- | :--- | :--- | :--- | :--- |
   | `X.Y.Z` | `vX.Y.Z` / `<sha-do-objeto-de-tag>` | `<sha-aprovado>` | `AAAA-MM-DD` | CMS `#N` | `<run-id>` / conclusão |

4. **Backfill obrigatório no card da 1.4.0** (dados já verificados aqui, para o ledger nascer verdadeiro): `1.3.0` → tag `v1.3.0` (`fec7442`) → `d2e2ccc` (branch, **fora da main**; publicada **sem** o contrato do #15); `1.2.0` → `48d3198` → `81bad71`; `1.1.0` → `062f720` → `02a3a9a`; `1.0.1` → `2fe8936` → `aa7dffc`; `1.0.0` → `1df8bf8` → `e4638f8`. A linha da `1.3.0` **registra a discrepância** em vez de escondê-la (ledger honesto é o que permite responder "qual SHA virou 1.3.0?").
5. **Release object no GitHub** (notas automáticas) é opcional e **derivado** da tag — não é fonte de verdade. Hoje não existe nenhum (F15) e o ledger passa a ser o registro canônico.

### 2.5. R5 — Breaking = major + ADR + migração dos 2 consumidores; pins no mesmo ciclo + guard

1. **Breaking mudou de contrato ⇒ major** + **ADR novo** em `estudemarxismo-cms/docs/adr/` + **plano de migração para os dois consumidores** (CMS e site). Regra já escrita em schemas `README.md` L63; este ADR a torna **gate**, não recomendação.
2. **Bump de pin no mesmo ciclo de release**, nos três pontos: CMS `apps/api/package.json`, CMS `apps/web/package.json`, site `package.json`. Pin **exato** (`X.Y.Z`, sem `^`/`~`).
3. **`check-shared-pin.mjs` verde nos dois repositórios** é critério de conclusão do ciclo (F17): o release só é considerado **adotado** quando os três pins batem. Entre a tag e o merge dos bumps, a versão nova existe e está publicada, mas o ciclo está aberto — o que é aceitável **apenas** como estado transitório registrado no PR de bump.
4. Consumidor que precise de um contrato ainda não lançado **não declara o tipo local** (foi o paliativo que gerou parte do problema): abre a release, não duplica o contrato.

### 2.6. Relação com o ADR-0001 e o ADR-0003 — por que ADR novo, e não supersessão

- O **ADR-0001** decide **onde** o código compartilhado vive (extração para `estudemarxismo/schemas`, fronteira de pacote) e está **Aprovado**. Ele não diz como uma versão é cortada, tagueada ou publicada — este ADR **não o contradiz** nem o substitui. Por isso `Supersedes:` fica vazio e o ADR-0001 **não** recebe "Superseded by".
- O **ADR-0003** decide que GitHub Actions é o modelo único de deploy; o `release.yml` é uma instância dele. Este ADR **especializa** o gatilho (tag no SHA aprovado) e acrescenta assertivas — relação de **complemento**.
- A convenção do `docs/adr/README.md` (L19–22) restringe "Errata"/supersessão a correção factual ou mudança de rumo. Aqui há **decisão nova** (mecânica de release + ledger + imutabilidade sancionada), então o instrumento correto é um ADR novo.

### 2.7. Estado atual (`v1.3.0`) — remediação e o que **não** se faz

| Item | Decisão |
| :--- | :--- |
| `v1.3.0` (tag e pacote) | **Permanece como está.** É imutável e já consumida pelos três pins (F10). Não se apaga, não se move, não se re-publica. |
| `version: 1.3.0` na `main` | **Não pode** ser tagueada como `1.3.0` — o número já está gasto por outros bytes. É corrigida pela **1.4.0** (que contém o #15), cortada da `main`. |
| Branch `release-1.3.0` | **Encerrada** (congelada). Nada de novo entra; remoção no card `t_c3256390`. |
| Consumidores | Continuam em `1.3.0` até o bump coordenado para `1.4.0` no mesmo ciclo (§2.5). Não se remove tipo local nem se antecipa consumo da `main`. |
| Contrato do #15 | Entra na 1.4.0 (é o conteúdo que faltou). Sem ele, o editor de revisão do CMS não tem tipos compartilhados. |

### 2.8. Fluxo de gates (visão)

```mermaid
flowchart TD
  A["PR de release<br/>version + CHANGELOG + RELEASES.md"] --> B["CI verde no PR<br/>(G2 base)"]
  B --> C["Merge squash na main<br/>= SHA APROVADO"]
  C --> D{"Gate pré-tag<br/>G1 SHA == origin/main<br/>G2 árvore == revisada<br/>G3 CI verde · G4 versão==tag<br/>G5 CHANGELOG · G6 ledger<br/>G7 tag inexistente"}
  D -- "falha" --> E["Aborta antes de existir tag<br/>corrige em novo PR"]
  D -- "ok" --> F["git tag -a vX.Y.Z SHA<br/>push somente da tag"]
  F --> G{"release.yml<br/>tag é ancestral da main?<br/>typecheck + test verde?"}
  G -- "não" --> H["Job falha ANTES do npm publish<br/>(tag não se move: rerun ou nova versão)"]
  G -- "sim" --> I["npm publish (GitHub Packages)"]
  I --> J["Ledger: run verde registrado"]
  J --> K["Bump de pin exato<br/>cms/api + cms/web + site"]
  K --> L{"check-shared-pin.mjs<br/>verde nos 2 repos?"}
  L -- "não" --> M["Ciclo aberto: alinhar pins"]
  L -- "sim" --> N["Ciclo de release concluído (adotado)"]
```

---

## 3. Alternativas consideradas

| Alternativa | Por que foi descartada |
| :--- | :--- |
| **Manter branch de release (`release-X.Y.Z`) e taguear nela** (status quo que produziu a `v1.3.0`) | É exatamente o defeito: a tag deixa de apontar para o que está na `main` e para o que o CI verificou; cria um segundo tronco com os mesmos números e permite taguear bytes que nunca passaram pelo gate de merge. Foi o que aconteceu (F3–F6). |
| **Taguear o merge-commit automático do PR (merge não-squash)** | O v2 é squash-only (D4) e a árvore revisada é a do PR; taguear o merge-commit cria um SHA que ninguém revisou e que só existe por causa da estratégia de merge. Além disso, quebra a regra de "um SHA = uma versão". |
| **`npm publish` local a partir da máquina do dono** | Sem proveniência, exige token de `write:packages` no laptop (contra o achado C1), ignora `release.yml` e não deixa run auditável. |
| **Permitir apagar/re-taguear quando o release falha** (`RECONSTRUCAO.md` §8.4/§8.5) | Destrói a garantia: consumidor que já resolveu a versão fica com bytes diferentes sob o mesmo número; `409 Conflict` impede republicar; e a trilha de auditoria some. Falha de infra se resolve com **rerun**; falha de bytes, com **nova versão**. |
| **Bump automático no CI no momento da tag** (`tag → npm version → commit → publish`) | Cria um commit **depois** do SHA revisado, ou seja, publica bytes que ninguém revisou — o mesmo pecado, com automação. Além disso, um commit que só existe em CI não está na `main`. |
| **Usar `dist-tags` do npm (`latest`/`next`) como "ponteiro de release"** | `dist-tag` é mutável e silencioso: aponta para a versão sem dizer qual SHA a produziu. Serve para canal de distribuição, não como registro. O ledger (`RELEASES.md`) é a fonte de verdade e o `dist-tag` é derivado. |
| **Vendorizar o shared dentro de cada consumidor** (elimina o problema de release) | Fora de escopo: o ADR-0001 decidiu a extração, com dois consumidores reais. Reverter a fronteira do pacote por causa de um erro de processo é trocar um problema de disciplina por um problema de duplicação. |
| **Só corrigir a documentação** (reforçar a prosa do `README.md`) | A prosa já existia e foi violada (F11/F12) porque nada a impunha. Sem gate mecânico e sem ledger, o próximo release repete o erro. |

---

## 4. Consequências

- **Positivas:**
  - **Identidade auditável:** todo número de versão publicado responde "qual SHA da `main` produziu isto?" em uma linha do `RELEASES.md` — e a resposta é verificável com `git`/`gh`.
  - **O erro de classe `v1.3.0` fica impossível**, não improvável: dois gates independentes (pré-tag e `release.yml`) barram tag fora da `main` antes de existir pacote publicado.
  - **Consumidores coerentes:** pins exatos iguais nos três pontos, com guard automático entre os dois repositórios, encerrando o "pin diz 1.3.0 mas o contrato não bate".
  - **Publish com testes:** o `release.yml` passa a rodar `typecheck` + `test`, fechando a brecha de publicar o que o CI não validou (F14).
  - **Rastreabilidade de decisão:** o "por que a 1.3.0 ficou sem o #15" deixa de depender de memória de chat.
- **Negativas / custos:**
  - **Um PR por release** (o commit de release também passa por G2), com o custo de CI correspondente — aceito em troca de não publicar bytes não revisados.
  - **Versão queimada em release falho:** se os bytes precisarem mudar depois do push da tag, o número é perdido (patch descartado). Custo aceito e explícito; é o preço de não mover tag.
  - **Script e assertivas a escrever** (`scripts/release-tag.sh`, gates no `release.yml`, `RELEASES.md`) — trabalho do card `t_c3256390`, não deste (docs-only).
  - **Ledger é arquivo manual:** pode divergir da realidade entre o publish e a atualização do `RELEASES.md`; mitigado por G6 (o gate exige a linha **antes** da tag).
- **Neutras / a observar:**
  - **Divergência documental declarada:** `RECONSTRUCAO.md` §8.4/§8.5 (L490–506) e §5.5 (L288–293) ficam **desatualizados** até o card de documentação (§6). Enquanto isso, este ADR prevalece.
  - **Release object no GitHub** continua inexistente (F15); criar notas automáticas por tag é melhoria de comunicação, não requisito deste ADR.
  - **Repositório `schemas` sem `docs/adr/`:** este ADR vive no `cms` (casa dos ADRs) e o ledger de `schemas` aponta para ele — assimetria consciente, mais barata que criar um segundo índice de ADRs.
  - **Tags flutuantes de Actions** no `release.yml`/`ci.yml` do `schemas` (registrado em `RECONSTRUCAO.md` L167–170) seguem como follow-up separado; fora do escopo deste ADR.

---

## 5. Riscos e mitigações

| # | Risco | Prob. | Impacto | Mitigação |
| :--- | :--- | :--- | :--- | :--- |
| R1 | Alguém taguear o HEAD de uma branch novamente (repetir a `v1.3.0`) | média | alto | Gate pré-tag G1 (SHA == `origin/main`) + assertiva de ancestralidade no `release.yml` (§2.2.4); automação de tag sem assertiva (F16) é proibida de cortar release do shared |
| R2 | O squash diferir do que foi revisado (árvore divergente do PR) | baixa | alto | G2 compara `git diff <head-do-PR> <squash>` = vazio **antes** da tag; CI verde no SHA (G3) |
| R3 | Release vermelho e alguém "consertar" apagando/re-tagueando | média | médio | §2.3 sanciona: rerun do mesmo SHA ou nova versão; `RECONSTRUCAO.md` corrigido no card de doc; G7 impede reaproveitar tag existente |
| R4 | Ledger (`RELEASES.md`) divergir da realidade | média | médio | G6 exige a linha com SHA exato **antes** da tag; append-only, sem reescrever linhas |
| R5 | Pins divergentes entre CMS e site (drift) | baixa | médio | `check-shared-pin.mjs` nos dois repos (F17) como gate de ciclo; bump no mesmo ciclo (§2.5) |
| R6 | Publicar sem CI verde (o `release.yml` não testava) | média | alto | G3 (CI verde no SHA) + `typecheck`/`test` dentro do `release.yml` antes do publish (§2.2.4) |
| R7 | Tag leve por engano (sem `-a`) | baixa | baixo | Script usa `-a` e o gate confere `git cat-file -t vX.Y.Z` == `tag` |
| R8 | Consumidor continuar consumindo `1.3.0` sem o contrato do #15 | alta (hoje) | médio | 1.4.0 + bump coordenado no mesmo ciclo; ledger registra a discrepância da 1.3.0; `check-shared-pin` garante que os três pins andem juntos |
| R9 | Número de versão "queimado" por release falho | baixa | baixo | Custo aceito e documentado (§4); rerun cobre falha de infraestrutura |
| R10 | Divergência entre este ADR e o guia (`RECONSTRUCAO.md`) confundir o próximo release | alta (transitória) | baixo | §2.3.4 declara a revogação explicitamente; card de doc no §6 atualiza o guia na mesma onda |

---

## 6. Plano de execução

**Este ADR é docs-only.** Nenhum código de aplicação, `package.json` ou workflow é alterado por este card.

1. **Este card (`t_dfa8bba5`):** persistir este ADR (`Status: Proposto`) + linha no índice `docs/adr/README.md`. Commit `docs(adr): …` com stage explícito dos **dois** arquivos. Gate: `npx -y markdownlint-cli2@0.24.2` nos arquivos tocados.
2. **Card `t_c3256390` (release 1.4.0, `@arq`+`@infra`):**
   - criar `RELEASES.md` em `schemas` com o backfill de §2.4.4 (incluindo a linha honesta da 1.3.0);
   - criar `scripts/release-tag.sh` implementando G1–G7;
   - adicionar ao `release.yml` as assertivas de ancestralidade da `main` + `typecheck`/`test` antes do publish;
   - cortar **1.4.0** da `main` (PR de release com `npm version` + CHANGELOG + ledger), tag anotada no squash, run verde, ledger fechado;
   - bump dos três pins (CMS `apps/api`, CMS `apps/web`, site) e `check-shared-pin` verde;
   - remover a branch `release-1.3.0` (congelada desde a ratificação).
3. **Documentação (`@documentador`):** corrigir `RECONSTRUCAO.md` §5.5 (L288–293), §8.4 (L490–492) e §8.5 (L504–506); linkar `RELEASES.md` e este ADR no `README.md`/`AGENTS.md` do `schemas`; ajustar o AGENTS v2 do `schemas` para citar o gate.
4. **Ratificação:** quando o PO ratificar este ADR, promover `Status` para `Aprovado (DD/MM/AAAA)` no card de entrega (não neste).

---

## 7. Decisões do dono

- **Já decidido (PO, 20/12/2026 — D2):** publicar `shared 1.4.0` a partir da `main`, com bump dos pins; a `v1.3.0` permanece **imutável**. É a base factual deste ADR.
- **A ratificar com este texto:**
  1. **Imutabilidade absoluta da tag** após o push — inclusive em release falho, revogando `RECONSTRUCAO.md` §8.4/§8.5 (L490–506). Custo aceito: versão queimada.
  2. **Fim das branches `release-*`** e o fechamento da `release-1.3.0` (remoção no card da 1.4.0).
  3. **Ledger obrigatório** (`RELEASES.md`) como fonte canônica, com a linha da 1.3.0 registrando a discrepância.
  4. **Publish só pelo `release.yml` no tag** — nunca local.
- **Pendente de ratificação explícita:** o `Status` deste ADR (permanece `Proposto` até o aval do PO, conforme `docs/adr/README.md` L23–24).
