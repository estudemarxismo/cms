# ADRs — Architecture Decision Records (`estudemarxismo/cms`)

Este diretório guarda os **ADRs** (*Architecture Decision Records*) do projeto **Estude Marxismo**.

> **Padrão de documentação exigido pelo dono (Pedro), 16/12/2026:** *"esse é o tipo de documentação que deve ser persistida no repo."* Toda **decisão global** — de arquitetura, modelagem de dados, UX/UI ou padrão de componentes — deve virar um ADR numerado neste diretório, e **não** ficar apenas no histórico de conversas, issues ou cards do Kanban.

## Por que ADRs

Os documentos em `docs/` descrevem o **estado atual** (arquitetura, DER, identidade visual, padrões). Um ADR descreve uma **decisão pontual no tempo**: por que foi tomada, o que se considerou e quais foram as consequências. Juntos, dão rastreabilidade completa ("por que isto é assim?").

## Convenção

- **Nome do arquivo:** `adr-NNNN-<slug>.md` (ex.: `adr-0001-extracao-shared.md`).
  - `NNNN` = número sequencial com 4 dígitos, começando em `0001`, **nunca reutilizado**.
  - `<slug>` = resumo curto em kebab-case.
- **Local:** sempre em `docs/adr/`.
- **Numeração:** o próximo número é o maior existente + 1. Consulte a tabela abaixo antes de criar.
- **Estrutura obrigatória:** `Status`, `Data`, `Contexto`, `Decisão`, `Alternativas consideradas`, `Consequências` (use `TEMPLATE.md`).
- **Imutabilidade:** um ADR **aprovado é imutável**. Não reescreva a decisão nem apague a seção de alternativas.
  - **Mudança de rumo** = criar um **novo ADR** e, no antigo, alterar o `Status` para
    `Superseded by adr-NNNN` (marcando também no novo: `Supersedes adr-NNNN`).
  - Correções factuais/typos são permitidas; **a decisão não muda**.
- **Status válidos:** `Proposto` · `Aceito (DD/MM/AAAA)` · `Aprovado (DD/MM/AAAA)` · `Rejeitado` · `Superseded by adr-NNNN`.
  - `Aceito (DD/MM/AAAA)` é a terminologia da metodologia v2 (ratificação pelo PO); `Aprovado (DD/MM/AAAA)` é mantido nos ADRs anteriores à v2 por **imutabilidade** — os dois significam "decisão vigente".
  - Um ADR só muda para `Aceito`/`Aprovado` após aprovação explícita do dono (guardrail do `AGENTS.md`: nada de commit/publicação sem aprovação).

## Índice de ADRs

**20 ADRs** (0001–0020). O próximo número livre é `0021`.

| ADR | Título | Status | Data |
| :--- | :--- | :--- | :--- |
| [adr-0001](./adr-0001-extracao-shared.md) | Extração de `@estudemarxismo/shared` para o repositório `estudemarxismo/schemas` | Aprovado (16/12/2026) | 16/12/2026 |
| [adr-0002](./adr-0002-transacoes-atomicas-escrita.md) | Transações atômicas (`withTransaction`) nos fluxos multi-escrita da API | Aceito (20/12/2026) | 16/12/2026 |
| [adr-0003](./adr-0003-modelo-deploy-github-actions.md) | GitHub Actions como modelo único de deploy do site | Aprovado (16/12/2026) | 16/12/2026 |
| [adr-0004](./adr-0004-dominio-webmaster-workflow-editorial.md) | Domínio Webmaster no workflow editorial — fluxo de 2 alvos + autopublicação auditada | Aprovado (16/12/2026 — decisão do dono) | 16/12/2026 |
| [adr-0005](./adr-0005-hospedagem-de-midia.md) | Hospedagem de mídia — assets commitados no repositório do site (R2/CDN como evolução) | Aprovado (16/12/2026 — decisão do dono) | 16/12/2026 |
| [adr-0006](./adr-0006-code-splitting-bundle-budget.md) | Code-splitting e orçamento de bundle do CMS web (`React.lazy` + boundary único + grupos de vendor + gate `npm run check:bundle`) | Aceito (20/12/2026) | 16/12/2026 |
| [adr-0007](./adr-0007-a11y-automatizada-teclado-husky.md) | Acessibilidade automatizada (axe-core no Vitest) + teclado (focus-trap e grafo) + gate de pré-commit (husky) | Aceito (20/12/2026) | 16/12/2026 |
| [adr-0008](./adr-0008-variantes-de-imagem-sharp.md) | Variantes de imagem `avif`/`webp` geradas com `sharp` no publish (não-fatal, sem upscale, teto de 1600px) | Aceito (20/12/2026) | 16/12/2026 |
| [adr-0009](./adr-0009-feedback-visual-sync-acervo.md) | Feedback visual de operações assíncronas — spinner inline, banner transitório (sucesso) e persistente (erro) + skeleton de primeira carga | Aceito (20/12/2026) | 17/12/2026 |
| [adr-0010](./adr-0010-publicacao-concorrencia.md) | Concorrência na publicação (multi-publisher) — concorrência otimista por revisão + single-flight lock + lease explícito | Aprovado (17/12/2026 — decisão do dono) | 17/12/2026 |
| [adr-0011](./adr-0011-dispatcher-editores-e-estrutura.md) | Dispatcher de editores por `targetType` + editor JSON estruturado reutilizável (descritor de campos × validação Zod do shared) | Aceito (20/12/2026) | 19/12/2026 |
| [adr-0012](./adr-0012-workflow-status-por-linha-itens-estruturais.md) | `workflow_status` por linha nos itens estruturais (`navigation_items`, `faq_groups`, `faq_items`, `site_settings`) — enum editorial canônico espelhado, transições por linha + auditoria em `audit_logs`; publish/PR fora do escopo (#12–#14) | Aprovado (19/12/2026 — decisão do PO) | 19/12/2026 |
| [adr-0013](./adr-0013-autenticacao-jwks-rbac.md) | Autenticação por Cloudflare Access (JWT/JWKS) e RBAC de 3 papéis (`escritor` · `revisor` · `webmaster`) | Proposto | 20/12/2026 |
| [adr-0014](./adr-0014-publicacao-via-pr.md) | Publicação do CMS via Pull Request no repositório do site (GitHub App · PR como gate · webhook de merge) — com **emenda §8/D2**: PII do aprovador fora das superfícies do repositório | Proposto | 20/12/2026 |
| [adr-0015](./adr-0015-backup-offsite-r2.md) | Backup automático do SQLite — snapshot consistente, cifra AES-256-GCM e cópia offsite no Cloudflare R2 | Proposto | 20/12/2026 |
| [adr-0016](./adr-0016-copyright-mia.md) | Copyright auditável — proveniência canônica (`fonte_origem`), `obra_terceiros` e revisão de direitos com responsável e data | Proposto | 20/12/2026 |
| [adr-0017](./adr-0017-revisao-editorial-thread-diff.md) | Revisão editorial no CMS — thread de comentários com resolução, diff rascunho × publicado e `prStatus`/`ciStatus` | Proposto | 20/12/2026 |
| [adr-0018](./adr-0018-release-shared-tag-no-sha-revisado.md) | Release do `@estudemarxismo/shared`: tag anotada no SHA aprovado da `main` (nunca em branch), tag imutável, ledger `RELEASES.md` e publish só pelo `release.yml` (não supersede o ADR-0001) | Proposto | 20/12/2026 |
| [adr-0019](./adr-0019-redesign-shell-sidebar-dashboard.md) | Redesign do shell do CMS: barra lateral colapsável, Home dashboard (híbrido A+C), fonte `Archivo` e toggle de manutenção na sidebar | Aceito (26/12/2026) | 24/12/2026 |
| [adr-0020](./adr-0020-faixa-de-conteudo-no-ci-cd.md) | Faixa de conteúdo no CI/CD do site: isenção content-only no GATE 2, escopo nos scans, preview único, deploy por artefato e auto-merge do PR do CMS | Aprovado (25/12/2026) | 25/12/2026 |

## Como criar um ADR

1. Copie `TEMPLATE.md` para `docs/adr/adr-NNNN-<slug>.md` (próximo número livre).
2. Preencha todas as seções. Registre as **alternativas realmente consideradas** e o **porquê** da escolha.
3. Abra a discussão/aprovação (Issue/card Kanban) e, após o aval do dono, ajuste o `Status` para `Aprovado (DD/MM/AAAA)`.
4. Adicione uma linha à tabela **Índice de ADRs** acima.
5. Referencie o ADR no `docs/README.md` e, quando pertinente, nos documentos de `docs/` afetados.
