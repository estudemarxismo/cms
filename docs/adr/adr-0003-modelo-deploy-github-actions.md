# ADR-0003 — GitHub Actions como modelo único de deploy do site

- **Status:** Aprovado (16/12/2026 — decisão do dono)
- **Data:** 16/12/2026
- **Aprovação:** o dono (Pedro) decidiu em 16/12/2026 que o **GitHub Actions** é o modelo **único** de deploy do site (`estudemarxismo/site`); o **Workers Builds** será desconectado no dashboard Cloudflare pelo próprio dono (ação manual registrada na §7).
- **Card Kanban:** `t_129b0220` (tenant `estudemarxismo`)
- **Issues relacionadas:** CMS `#47` (Etapa 0.12 — auditoria/decisão de deploy); achado **C8** da Auditoria Squad Tech (15/12/2026)
- **Autores:** `@infra` (Infra & DevOps) — a partir da Auditoria Squad Tech (15/12/2026) e decisão do dono (16/12/2026)
- **Escopo deste documento:** ADR (decisão + registro). Nada é implementado, commitado ou publicado nesta etapa pelo lado do CMS; a alteração de código no site é tratada em cards próprios.

---

## 1. Contexto

A Auditoria Squad Tech (15/12/2026) registrou o achado **C8 — Deploy do site com duas fontes em conflito**: *"Workers Builds (docs) vs GitHub Actions (`deploy.yml`) coexistem → risco de deploy duplicado/divergente."* (`SQUAD-TECH-SINTESE.md:68`, apontado por `@infra` R4 e `@ba` P0-1).

O problema central é a **ambiguidade de rota**: duas automações podiam publicar em produção (`estudemarxismo.com.br`) sem uma regra explícita de qual é a **canônica**. Isso implica risco de duas builds concorrentes publicarem versões diferentes do mesmo commit, e de o time instalar/observar o resultado de uma rota achando que observa a outra.

Fatos verificados no repositório `estudemarxismo/site` (`deploy.yml`, `ci.yml`, `.node-version`):

| Fato | Evidência |
| :--- | :--- |
| Já existe um workflow de deploy **gated por CI verde**: dispara por `workflow_run` do workflow de CI (`completed`, branch `main`) e só executa se `github.event.workflow_run.conclusion == 'success'` | `.github/workflows/deploy.yml:5-8,21` |
| Há **kill-switch** por *repository variable*: o job só roda com `vars.ENABLE_CLOUDFLARE_DEPLOY == 'true'` (permite também `workflow_dispatch` manual) | `.github/workflows/deploy.yml:4,21` |
| **`concurrency: deploy-production`** com `cancel-in-progress: true` evita corridas de deploy | `.github/workflows/deploy.yml:13-15` |
| Deploy feito com `wrangler` via **GitHub Actions** (não pela integração Git da Cloudflare) | `.github/workflows/deploy.yml:44-48` |
| **Actions pinadas por SHA** (não por tag flutuante) | `.github/workflows/deploy.yml:26,31`; `.github/workflows/ci.yml:24,27` |
| **Node fixado** por arquivo `.node-version` (LTS) consumido por `actions/setup-node@… # node-version-file: .node-version` | `.github/workflows/deploy.yml:30-33`; `.node-version` = `26` |
| CI cobre audit, lint, `astro check`, unit, build, E2E e Lighthouse antes de qualquer deploy | `.github/workflows/ci.yml` |
| Secrets da Cloudflare (`CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`) já residem no GitHub (secrets do repositório) | `.github/workflows/deploy.yml:46-47` |

Restrições/decidido fora deste ADR:

1. **Gate de qualidade é pré-requisito do deploy** — o site só publica o que passou por CI verde; a rota de produção não pode ser acionada "por fora" disso.
2. **Segurança de supply-chain** — a política do site (`POLITICA_VERSOES_SEGURANCA.md`) exige pinagem e Actions por SHA; a rota escolhida deve honrar essas regras.
3. **O `site` é um portal estático** (Cloudflare Workers Static Assets); não há servidor de aplicação em produção para "deployar" — apenas a publicação de assets versionados.

---

## 2. Decisão

**Adotar o GitHub Actions como a única rota de deploy do site.** O deploy de produção passa a acontecer **exclusivamente** pelo workflow `.github/workflows/deploy.yml`, com as seguintes garantias:

1. **Gate de CI verde.** O deploy só é disparado após um `workflow_run` de CI **concluído com sucesso** na branch `main` (`github.event.workflow_run.conclusion == 'success'`), ou por `workflow_dispatch` manual. Nenhum deploy ocorre a partir de um CI que ainda não terminou ou que falhou.

2. **Serialização de deploys.** `concurrency: deploy-production` com `cancel-in-progress: true` impede corridas: um deploy em voo cancela o anterior, e nunca há duas publicações concorrentes em produção.

3. **Kill-switch de produção.** O job só executa quando a *repository variable* `ENABLE_CLOUDFLARE_DEPLOY == 'true'` (variável de repositório, não secret) — permite desligar deploys de produção sem alterar código, reaproveitando a rota manual `workflow_dispatch`.

4. **Ferramental pinado.**
   - **`wrangler` com pin exato (4.174.0)** — versão exata, não o *range* flutuante `@4`, para que o binário de deploy não mude sozinho entre execuções.
   - **Actions pinadas por SHA** (ex.: `actions/checkout@3d3c42e…  # v7.0.1`, `actions/setup-node@8fccf15…  # v7.2.0`), alinhado à política do site.
   - **Node via `.node-version`** (LTS), consumido por `actions/setup-node` com `node-version-file`.

5. **Segredos centralizados no GitHub.** `CLOUDFLARE_API_TOKEN` e `CLOUDFLARE_ACCOUNT_ID` vivem como **secrets do repositório `estudemarxismo/site`**, mantendo uma única fonte de credencial de deploy (a rota Cloudflare/Workers Builds deixa de ter credencial de publicação).

6. **Workers Builds desligado.** A integração Git do **Workers Builds** no dashboard Cloudflare é desconectada (ação manual do dono — §7), eliminando a segunda rota. Não se trata de "preferir" o Actions: trata-se de **haver uma só rota**.

> **Fallback.** Em caso de indisponibilidade do GitHub Actions, a retomada é pelo `workflow_dispatch` manual da mesma rota (não se reativa Workers Builds nem deploy manual ad-hoc por fora). O objetivo é manter **uma** rota canônica, com a operação manual dentro dela.

---

## 3. Alternativas consideradas

| Alternativa | Por que foi descartada |
| :--- | :--- |
| **Manter o Workers Builds como rota canônica** (e remover o Actions) | O Workers Builds não era observável nem gated no repositório: a lógica de build/deploy ficaria fora do versionamento (sem `deploy.yml`, sem gate de CI declarado, sem pin de Actions/SHA auditável). A auditoria pediu rastreabilidade; a rota declarada em código é auditável, a integração de dashboard não. |
| **Manter as duas rotas "ativas"** (status quo) | É exatamente o achado **C8**: risco de deploy duplicado/divergente e de observação ambígua. Sem regra de precedência, o time não consegue afirmar qual build está em produção. |
| **Deploy apenas manual pelo dashboard Cloudflare** | Perde o gate de CI verde e a reprodutibilidade; reintroduz risco de publicar commit não verificado. Contraria a diretriz de deploy só após CI verde. |
| **GitHub Actions sem gate de `workflow_run`** (disparo direto em `push`) | Publicaria em produção mesmo com CI falhando (o `push` em `main` dispara em paralelo ao CI). O gate `workflow_run` + `conclusion == success` é o que garante "verde antes de publicar". |
| **Rota alternativa de deploy (ex.: outro provedor/CI)** | Fora de escopo e sem ganho: o AAP já está no GitHub, o site já é estático na Cloudflare, e migrar rota só trocaria de risco sem resolver a ambiguidade — a decisão é *qualifica*r a rota existente, não trocá-la. |

---

## 4. Consequências

- **Positivas:**
  - **Rota única e explícita:** existe uma só automação de deploy, declarada em `.github/workflows/deploy.yml` e versionada no repositório — resolve o achado C8.
  - **Qualidade como pré-requisito:** nenhuma publicação sem CI verde (lint, check, unit, build, E2E, Lighthouse).
  - **Auditabilidade e supply-chain:** Actions por SHA, `wrangler` com pin exato, Node por `.node-version` — tudo inspecionável no código.
  - **Kill-switch e serialização:** parada de emergência por *repository variable* e ausência de corridas via `concurrency`.
  - **Credencial única:** secrets da Cloudflare concentrados no GitHub; a rota desligada deixa de deter credencial de publicação.
- **Negativas / custos:**
  - **Previews de PR deixam de ser nativos.** O Workers Builds gerava *preview deployments* por PR de graça; com ele desconectado, esse recurso **não** vem "de brinde". **Decisão registrada:** implementar previews de PR via **`wrangler versions upload`** (upload de versão, sem promover a produção) em **card follow-up próprio, priorizado pelo dono** — não neste ADR.
  - **Dependência do GitHub.** O caminho de deploy passa a depender integralmente da disponibilidade do GitHub/Actions; uma indisponibilidade do Actions bloqueia publicação (mitigação: `workflow_dispatch` manual — §5/R2).
  - **`wrangler` deixa de auto-atualizar** (efeito do pin exato): atualizações viram PRs conscientes, com custo de manutenção.
- **Neutras / a observar:**
  - Exige convenção de que **ninguém** reative o Workers Builds nem publique "por fora"; a garantia real vem da desconexão da integração (§7), não só da documentação.
  - O `wrangler` **exato (4.174.0)** e quaisquer ajustes de workflow são alterações no repositório **`estudemarxismo/site`** (não no CMS); esta ADR registra a decisão, a execução ocorre nos cards do site.
  - A rota de preview (`wrangler versions upload`) pode reutilizar o mesmo segredo e o mesmo gate; decisões de UX de preview ficam para o card follow-up.

---

## 5. Riscos e mitigações

| # | Risco | Prob. | Impacto | Mitigação |
| :--- | :--- | :--- | :--- | :--- |
| R1 | Reativação acidental do Workers Builds gerando deploy duplicado | baixa | alto | Desconectar a integração Git no dashboard (ação do dono, §7); documentar aqui que só existe uma rota; a segunda rota sem credencial de publicação |
| R2 | Indisponibilidade do GitHub Actions bloqueia deploys | média | médio | `workflow_dispatch` manual como retomada dentro da própria rota; acompanhar status do Actions; deploys são de site estático (sem janela crítica de uptime) |
| R3 | `wrangler@4` (range) resolver para versão inesperada e mudar o comportamento de deploy | média | médio | Pin exato (**4.174.0**) em vez de `@4`; atualização só por PR consciente |
| R4 | Publicar commit que não passou por CI (bypass do gate) | baixa | alto | Gate `workflow_run` + `conclusion == 'success'`; nenhum `push` dispara deploy direto; `workflow_dispatch` é a única exceção e é manual/consciente |
| R5 | Perda dos previews de PR (regressão de fluxo de revisão) | alta (certo) | baixo | **Decisão registrada** de reimplementar via `wrangler versions upload` em card follow-up priorizado pelo dono |
| R6 | Corrida entre dois deploys no mesmo instante | baixa | médio | `concurrency: deploy-production` com `cancel-in-progress: true` |
| R7 | Segredo de deploy exposto/duplicado em dois lugares | baixa | alto | Credencial de deploy só no GitHub (secrets do repo); rota desligada não retém token de publicação |

---

## 6. Plano de execução

No **CMS** (este card): apenas esta ADR + a linha no índice `docs/adr/README.md`. Gate docs-only: `npm run lint` da raiz como *sanity*.

No **`estudemarxismo/site`** (cards próprios, fora deste escopo):

1. Ajustar `.github/workflows/deploy.yml` para o **pin exato do `wrangler` (4.174.0)** em vez de `wrangler@4`.
2. (Card follow-up priorizado pelo dono) Implementar **previews de PR** via `wrangler versions upload`.
3. **Ação manual do dono:** desconectar a integração Git do **Workers Builds** no dashboard Cloudflare.

Ordem: ADR (aqui) → ajuste do pin no site → desconexão do Workers Builds → previews (follow-up).

---

## 7. Decisões do dono

- **Decisão de 16/12/2026 (registrada):** o **GitHub Actions** é o **modelo único** de deploy do site; o **Workers Builds** será desconectado.
- **Ação manual registrada (dono):** desconectar a integração Git do **Workers Builds** no dashboard Cloudflare.
- **Decisão registrada (dono):** os **previews de PR** (antes gerados pelo Workers Builds) serão reimplementados via `wrangler versions upload` em **card follow-up próprio, priorizado pelo dono**.
- Ajustar o `Status` deste ADR para `Aprovado` já consta no topo (decisão do dono de 16/12/2026); um ADR aprovado é **imutável** — mudança de rumo gera ADR novo que marca este como `Superseded by adr-NNNN`.
