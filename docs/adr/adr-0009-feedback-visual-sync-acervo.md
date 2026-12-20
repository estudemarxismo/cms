# ADR-0009 — Feedback visual de operações assíncronas: spinner inline, banner transitório (sucesso) e persistente (erro) + skeleton de primeira carga

- **Status:** Aceito (20/12/2026)
- **Data:** 17/12/2026
- **Aprovação:** PO (Pedro) — ratificação em bloco do plano v2 (decisões D2–D11, 20/12/2026); card Kanban `t_81230f51`.
- **Evidência (implementado):** `apps/web/src/components/SiteCatalogFeedback.tsx:59` (`SyncSuccessBanner`) e `:186` (`CatalogLoadingSkeleton`).
- **Card Kanban:** `t_5c9487c7` (tenant `estudemarxismo`)
- **Issues relacionadas:** CMS `#72` (hardening do catálogo do site, `502` mapeado), incidente de 16/12 (catálogo não sincronizado)
- **Autores:** squad FE (`@fe`), a partir de pedido do dono no teste em produção (17/12/2026)

---

## 1. Contexto

No teste em produção de 17/12/2026, clicar em **"Sincronizar com GitHub"** no *Acervo Publicado* não produzia nenhum feedback visual: sem spinner, sem estado de carregamento e sem indicação de conclusão. O usuário não sabia se o sync estava em andamento (ele leva ~2s), se havia concluído ou se havia falhado — e podia clicar várias vezes, disparando requisições concorrentes.

Fatos verificados no código antes da decisão:

- `apps/web/src/components/SiteCatalogView.tsx` já tinha o estado `syncing`, mas só usava `disabled` + troca de rótulo; o sucesso/erro saía por **toast** (`ToastProvider`), efêmero e fora do fluxo da lista.
- `apps/api/src/routes/site-content.ts` devolve, no sucesso, `{ synced, headSha, catalog? }` (`catalog = { syncedItems, byType }`, calculado por `syncSiteCatalogToDatabase`) e, na falha do clone, **`502` com `message` acionável** (credenciais do GitHub App ou genérica). Nada disso era exibido com a contagem real.
- A primeira carga da lista caía direto no texto solto "Carregando…", sem esqueleto e sem anúncio para leitor de tela.
- Restrição do card: **não alterar o contrato do endpoint**; apenas UX/estado. Sem dependência nova.

## 2. Decisão

1. **Estado `syncing` explícito e bloqueante:** o botão fica `disabled` + `aria-busy="true"` com spinner inline e rótulo **"Sincronizando…"**; o card do acervo recebe `aria-busy` e ganha um **overlay leve** (`bg` translúcido + `backdrop-blur` + spinner + "Sincronizando acervo…") cobrindo abas, filtros e lista, de modo que o conteúdo visível seja reconhecido como o antigo. Um guard `if (syncing) return` no handler garante que clique duplo não dispare dois `POST /api/site/sync`.
2. **Sucesso = banner verde transitório.** Banner `role="status"` + `aria-live="polite"` com a contagem real da resposta (`Acervo atualizado — N itens`), detalhamento por coleção quando `catalog.byType` vier (coleções zeradas são omitidas) e SHA curto; **some sozinho em 5s** (`SYNC_SUCCESS_DISMISS_MS`) ou ao fechar. Sem `catalog` (backend sem banco), cai no fallback "Acervo sincronizado com GitHub (`<sha7>`)".
3. **Erro = banner vermelho persistente.** Banner `role="alert"` com a `message` do `502` **como veio do backend** (já acionável), aviso de que nada foi alterado e ação **"Tentar de novo"** que reexecuta o sync; só desaparece ao fechar ou ao sincronizar novamente.
4. **Primeira carga com skeleton anunciado:** `role="status"` + `aria-live="polite"`, texto "Carregando acervo…" e linhas `animate-pulse`; falha de leitura da lista ganha banner de erro com "Tentar de novo" (recarrega a listagem).
5. **Componentização:** os blocos acima vivem em `apps/web/src/components/SiteCatalogFeedback.tsx` (`SyncSuccessBanner`, `SyncErrorBanner`, `SyncFeedbackBanner`, `CatalogLoadingSkeleton`, `SyncInProgressOverlay`, tipo `SyncFeedback` e `BANNER_BUTTON_CLASS`), reutilizáveis por qualquer tela futura que sincronize o acervo. Spinners/preenchimentos usam `motion-reduce:animate-none` e os tokens de tema (`var(--accent)`, `var(--border-hairline)`, `var(--ink-muted)`, `var(--surface-card)`).
6. **Regra geral adotada:** feedback de operação assíncrona do CMS é **inline e no contexto do dado afetado** — sucesso por banner **transitório** com o número real do resultado; erro por banner **persistente** com a mensagem acionável do backend e ação de repetição. Toast permanece para avisos de fluxo (abertura de rascunho, cópia virtual), não para o resultado de sync.

## 3. Alternativas consideradas

| Alternativa | Por que foi descartada |
| :--- | :--- |
| Manter somente o toast existente (sucesso/erro) | É efêmero, desconectado da lista afetada e não permite "Tentar de novo"; foi exatamente o que o dono reportou como "nenhum feedback". |
| Barra de progresso percentual no botão | A operação não reporta progresso (é um `POST` único de ~2s); inventar percentual seria sinal falso. |
| Bloquear a tela inteira com modal de carregamento | Degrada a percepção (a lista continua válida durante o sync) e trava navegação/foco sem necessidade. |
| Banner de sucesso permanente até nova ação | Polui a tela e obriga o usuário a fechá-lo manualmente a cada sync; a contagem é informação de passagem. |
| Alterar o endpoint para devolver progresso/stream | Fora do escopo autorizado (proibido tocar no contrato) e desproporcional para 2s. |
| Dependência nova de UI/ícones | Desnecessária: `lucide-react` e Tailwind já cobrem spinner, skeleton e banners. |

## 4. Consequências

- **Positivas:** o usuário entende os três estados (andamento, sucesso com número real, falha acionável); clique duplo deixa de gerar syncs concorrentes; a primeira carga anuncia o carregamento a leitores de tela; o padrão de feedback fica documentado e reaproveitável.
- **Negativas / custos:** mais superfície de estado na tela (dois estados de carregamento distintos: `loading` da lista e `syncing` do sync) e um novo módulo a manter; os textos de sucesso passam a depender do formato de `catalog` devolvido pelo backend (mitigado pelo fallback SEM `catalog`).
- **Neutras / a observar:** o banner de sucesso tem auto-dismiss de 5s — se o dono preferir tempo maior ou fechamento manual, é um ajuste de constante (`SYNC_SUCCESS_DISMISS_MS`). O toast deixa de ser usado para sync; um futuro `sync` em lote (trilhas/backup) deve seguir o mesmo padrão inline.

## 5. Riscos e mitigações

| # | Risco | Prob. | Impacto | Mitigação |
| :--- | :--- | :--- | :--- | :--- |
| R1 | `aria-live` duplicado/verboso (overlay + skeleton + banner anunciando junto) | baixa | baixo | Estados são mutuamente exclusivos na prática (o overlay cobre a lista) e os textos são curtos; coberto por teste que verifica `aria-live="polite"` no banner de sucesso. |
| R2 | Backend sem `catalog` deixar o banner verde sem contagem | média | baixo | Fallback explícito para o SHA curto (`describeSyncResult`), coberto por teste dedicado. |
| R3 | Mensagem do `502` mudar de redação | baixa | baixo | A UI exibe a `message` recebida, sem reescrever nem parsear o texto; o teste usa a constante real da rota. |
| R4 | Auto-dismiss esconder informação que o usuário ainda leria | baixa | baixo | 5s + `role="status"` (`polite`, sem roubar foco) + botão `×`; conteúdo repetível por novo sync. |

## 6. Plano de execução

- **Etapa 1 (este card, `t_5c9487c7`):** estados + componentes + skeleton + testes (`apps/web/tests/site-catalog-sync-feedback.test.tsx`), mantendo o contrato do endpoint intacto. Gates: `lint`, `typecheck`, `typecheck:e2e`, `test`, `build` (nice-to-have: `check:bundle`).
- **Etapa 2 (futuro, se o dono quiser):** estender o mesmo padrão inline a outras operações de acervo (backup, manutenção) e avaliar extrair `SyncFeedbackBanner`/`CatalogLoadingSkeleton` para `components/forms/` se um terceiro consumidor aparecer.

## 7. Decisões do dono

- **Aguardando:** aprovação do padrão (banner verde transitório de 5s com a contagem real do sync + banner vermelho persistente com "Tentar de novo") durante a validação manual do card `t_5c9487c7`.
