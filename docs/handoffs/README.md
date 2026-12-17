# Handoffs — Estude Marxismo CMS (`cms`)

Índice dos documentos de encerramento de fase do painel editorial
[`estudemarxismo/cms`](https://github.com/estudemarxismo/cms).

> Cada handoff registra, para o bloco correspondente: escopo **issue → entrega (SHA) → evidência**
> (run de CI, deploy, teste, artefato), decisões consolidadas (ADRs), operações de produção,
> pendências herdadas e **como verificar** o estado. Todas as referências (SHAs, issues,
> milestones, `path:line`, IDs de run e de deploy) são verificáveis no Git, no GitHub e na VPS.
>
> Onde não existe evidência rastreada, o texto diz explicitamente **"não rastreado"** — nada aqui
> é inferido ou inventado.

## Fases concluídas

| Fase | Handoff | Milestone | SHA final do bloco | Status |
| :--- | :--- | :--- | :--- | :--- |
| Fase 0 — Fundação & Infraestrutura | [`HANDOFF_FASE_0_FUNDACAO_E_INFRA.md`](HANDOFF_FASE_0_FUNDACAO_E_INFRA.md) | [`milestone/1`](https://github.com/estudemarxismo/cms/milestone/1) | `cdaa70e` | concluída (15/12/2026) |
| Etapa 0 — Contratos & Fundação | [`HANDOFF_ETAPA_0_CONTRATOS_E_FUNDACAO.md`](HANDOFF_ETAPA_0_CONTRATOS_E_FUNDACAO.md) | [`milestone/8`](https://github.com/estudemarxismo/cms/milestone/8) | `2bbc683` | 16/16 issues fechadas; resta a `#41` (herdada) |
| Fase 2.5 — Análise e Modelagem de Dados | [`HANDOFF_FASE_2_5_MODELAGEM_DE_DADOS.md`](HANDOFF_FASE_2_5_MODELAGEM_DE_DADOS.md) | [`milestone/6`](https://github.com/estudemarxismo/cms/milestone/6) | `b0c842e` | concluída (milestone fechado 17/12/2026) |
| Fase 2.6 — UX de Formulários | [`HANDOFF_FASE_2_6_UX_DE_FORMULARIOS.md`](HANDOFF_FASE_2_6_UX_DE_FORMULARIOS.md) | [`milestone/7`](https://github.com/estudemarxismo/cms/milestone/7) | `b826c57` | concluída (milestone fechado 17/12/2026) |
| Fase 4 — Hardening, Backups & Go-Live (parte concluída) | [`HANDOFF_FASE_4_HARDENING_E_GOLIVE.md`](HANDOFF_FASE_4_HARDENING_E_GOLIVE.md) | [`milestone/5`](https://github.com/estudemarxismo/cms/milestone/5) | `c03cd95` | 6 de 8 issues fechadas; `#16`/`#17` abertas (pendências) |
| Fase 6 — Excelência | [`HANDOFF_FASE_6_EXCELENCIA.md`](HANDOFF_FASE_6_EXCELENCIA.md) | [`milestone/9`](https://github.com/estudemarxismo/cms/milestone/9) | `be62b68` | concluída (milestone fechado 17/12/2026) |

## Onda de produção

| Bloco | Handoff | Janela | SHA final | Status |
| :--- | :--- | :--- | :--- | :--- |
| Onda de Produção 17/12 (sync/Coolify/App/Access/uptime/backup/publicar-via-PR + P0s) | [`HANDOFF_ONDA_PRODUCAO_17_12.md`](HANDOFF_ONDA_PRODUCAO_17_12.md) | 17/12/2026 | `9de24ee` | entregue; 3 pendências do dono abertas |

> A **Onda de Produção 17/12** não é um milestone do GitHub: é o bloco de trabalho de produção
> da madrugada/manhã de 17/12/2026 (commits `39eddde` → `9ac5d87`, mais os follow-ups de publish
> `5a74b9c` e `9de24ee`), que fechou o go-live do painel e os P0 de produção.

## Fases em andamento (sem handoff, por decisão)

Estas fases seguem abertas e **não** têm documento de encerramento — as pendências que vazam para
elas aparecem nos handoffs indicados:

| Fase | Milestone | Situação | Onde as pendências estão registradas |
| :--- | :--- | :--- | :--- |
| Fase 2 — Editores de Conteúdo & Live Preview | [`milestone/3`](https://github.com/estudemarxismo/cms/milestone/3) | 9 fechadas / 4 abertas (`#10`, `#48`, `#49`, `#50`) | [Fase 4](HANDOFF_FASE_4_HARDENING_E_GOLIVE.md) (pendências herdadas) |
| Fase 3 — Painel do Webmaster & Fluxo de Revisão | [`milestone/4`](https://github.com/estudemarxismo/cms/milestone/4) | 0 fechadas / 7 abertas (`#12`–`#15`, `#30`, `#51`, `#52`) | [Etapa 0](HANDOFF_ETAPA_0_CONTRATOS_E_FUNDACAO.md) (fundação `#41`) |
| Fase 4 — Hardening, Backups & Go-Live (2ª parte) | [`milestone/5`](https://github.com/estudemarxismo/cms/milestone/5) | `#16`, `#17` abertas | [Fase 4](HANDOFF_FASE_4_HARDENING_E_GOLIVE.md) §5 e [Onda 17/12](HANDOFF_ONDA_PRODUCAO_17_12.md) §6 |

## Referências cruzadas

- [`../README.md`](../README.md) — índice geral da documentação do CMS.
- [`../RECONSTRUCAO.md`](../RECONSTRUCAO.md) — guia de reconstrução (zero → deploy), Fase 6 / `#65`.
- [`../adr/README.md`](../adr/README.md) — índice dos ADRs (`adr-0001` … `adr-0009`).
- [`../../CHANGELOG.md`](../../CHANGELOG.md) — histórico curado por fase e política de releases.
- [`../runbooks/`](../runbooks/) — runbooks operacionais (deploy/rollback, backup/restore,
  incidentes, GitHub App, rotação de segredos) e [`../runbook-observabilidade.md`](../runbook-observabilidade.md).

## Como estes handoffs foram construídos

Fontes da verdade usadas (nesta ordem de precedência), todas verificáveis:

1. `git log` da `main` do repositório `estudemarxismo/cms` (SHAs e datas dos commits).
2. Issues e comentários do GitHub (`gh issue view <n> --comments`) e milestones (`milestone/1..9`).
3. Runs de CI do GitHub Actions (`gh run list`) e a fila de deploys do Coolify
   (`application_deployment_queues` no Postgres do `coolify-db`, via SSH na VPS).
4. Arquivos versionados: `CHANGELOG.md`, `docs/` (ADRs, DER, UX, runbooks, guias) e `path:line` do código.
5. Cards do Kanban (`.hermes/kanban.db`) — usados **apenas** para fatos operacionais que não vivem no
   repositório (ex.: credenciais do dono pendentes), sempre identificados pelo id do card.
