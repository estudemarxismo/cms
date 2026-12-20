---
feature: webmaster-reorganizacao
status: aprovado
area: frontend
risco_provisorio: baixo
risco_efetivo: null
triagem:
  auth: false
  pii_menor: false
  contrato_cross_repo: false
  dinheiro: false
  migracao_destrutiva: false
contrato: nenhum
adr: []
issue: "153"
branch: feat/issue-153-webmaster-reorganizacao
data: 20/12/2026
---

# Spec — webmaster-reorganizacao (Área do Webmaster: painéis empilhados → navegação por abas)

## 1. Objetivo e escopo

- **Problema / motivação:** a seção `webmaster` renderiza os 5 módulos estruturais em sequência vertical, todos montados e abertos de uma vez (`apps/web/src/App.tsx:1296-1325`) — visualmente carregada e difícil de operar (é preciso rolar por editores longos para encontrar o que se quer). A carga é integral: mesmo quem só quer alternar o modo manutenção paga o custo de montar os 4 editores de estrutura.
- **Objetivo:** reorganizar a Área do Webmaster em **navegação por abas** com hierarquia clara, deep-link por URL e carregamento sob demanda — mais funcional, intuitiva e rápida de operar — **sem remover nenhuma capacidade** (guardrail §5.6 do `AGENTS.md`).
- **Dentro do escopo:**
  - Introduzir um container de **abas** (`tablist`/`tab`/`tabpanel`) no lugar da pilha vertical, agrupando os módulos em `Operação` (manutenção) × `Conteúdo do site` (cabeçalho, rodapé, categorias, FAQ).
  - Montar **apenas a aba ativa** na primeira pintura (mantendo `React.lazy` + `DeferredBoundary`; regra já existente em `apps/web/src/components/DeferredBoundary.tsx`).
  - **Deep-link** da aba ativa via URL (parâmetro `?wm=<slug>`), com fallback determinístico para aba inválida/ausente.
  - Estados de **loading/empty/error** por aba, reuso dos componentes atuais sem reescrever a lógica interna de cada editor.
  - Atualizar a cópia do cabeçalho da seção (o texto "Módulos estruturais planejados para a Fase 3" está desatualizado — já implementado).
  - Acessibilidade WCAG 2.2 AA para o padrão de abas (WAI-ARIA *Tabs*), teclado e deep-link.
- **Fora de escopo:**
  - Qualquer mudança de **backend/API**: as rotas `/api/webmaster/*`, `/api/catalog/categories` e `/api/maintenance/*` permanecem intactas (contrato formalizado na spec `estrutura-webmaster-workflow`).
  - Mudança de RBAC, sessão, tokens ou caminho de login.
  - Novo contrato `@estudemarxismo/shared` ou alteração nos arquivos gerados no repositório `site` (`navigation.ts`, `footer.ts`, `category-meta.ts`, `faq.ts`).
  - Reescrever a lógica interna dos 5 painéis (validação client-side, preview, publish) — apenas reacomodá-los sob abas.
  - Remoção de qualquer capacidade existente (guardrail §5.6).
  - Migrações de banco, novas envs ou novos segredos.
- **Usuários / papéis afetados:** `webmaster` (único que vê e opera a seção, via `permissions.canManageWebmaster`). `revisor` e `escritor` continuam **sem** acesso à seção (gate preservado).

## 2. Contratos (entrada, saída, erros)

> A feature é 100% de apresentação: **nenhum contrato novo de API/backend**. Os contratos consumidos são os já existentes, formalizados na spec `estrutura-webmaster-workflow` §2 e listados no inventário §1 abaixo. O único artefato novo de fronteira é o **parâmetro de deep-link** da URL, sem dados sensíveis.

### 2.1 Entrada

| Origem | Contrato (tipo/schema) | Validação na fronteira | Autorização |
| :--- | :--- | :--- | :--- |
| `?wm=<slug>` (query param da seção) | `enum { maintenance, header, footer, categories, faq }` (5 valores) | Slu recuperado de forma estrita; valor ausente/desconhecido ⇒ cai na primeira aba (`maintenance`), **sem** erro | Gate da seção (`permissions.canManageWebmaster`) é avaliado **antes** do parse do param — um URL com `?wm=` **não** concede acesso |

Os endpoints consumidos (sem alteração de contrato):

| Painel | Endpoints consumidos (GET) | Endpoints (escrita) |
| :--- | :--- | :--- |
| Manutenção | `GET /api/webmaster/maintenance` | `POST /api/webmaster/maintenance/toggle` |
| Cabeçalho/Menus | `GET /api/webmaster/navigation/menus`, `GET /api/webmaster/navigation/items?menuId=` | `POST/PATCH/DELETE /api/webmaster/navigation/items[/:id]`, `POST /api/webmaster/navigation/publish` |
| Rodapé | `GET /api/webmaster/navigation/menus`, `GET /api/webmaster/navigation/items?menuId=`, `GET /api/webmaster/settings?group=` | `POST/PATCH/DELETE /api/webmaster/navigation/items[/:id]`, `PUT /api/webmaster/settings/:key`, `POST /api/webmaster/footer/publish` |
| Categorias | `GET /api/catalog/categories` | `PATCH/DELETE /api/catalog/categories/:id`, `POST /api/webmaster/categories/publish` |
| FAQ | `GET /api/webmaster/faq/groups`, `GET /api/webmaster/faq/items?groupId=` | `POST/PATCH/DELETE /api/webmaster/faq/groups[/:id]`, `POST/PATCH/DELETE /api/webmaster/faq/items[/:id]`, `POST /api/webmaster/faq/publish` |

### 2.2 Saída

| Saída | Contrato | Observações |
| :--- | :--- | :--- |
| Aba ativa + painel montado | Componente React do painel correspondente, montado sob demanda | A resposta dos endpoints é inalterada (DTOs do `@estudemarxismo/shared` 1.4.0) |
| Estado por aba | `loading` · `ready` · `error` (fase já existente em cada painel) + `empty` (nenhum item) | Reuso dos estados internos; o container só adiciona o estado "aba ativa" |

### 2.3 Erros padronizados

Nenhum erro novo é introduzido pela UI. Os erros exibidos continuam vindo do backend no formato já padronizado `{ "error": "<CODE>", "message": "<pt-BR>", "details"?: {...} }`, mapeados nos painéis atuais (ex.: `503 MAINTENANCE_NOT_CONFIGURED`, `400 NAVIGATION_VALIDATION_ERROR`, `400 FAQ_VALIDATION_ERROR`, `409 CATEGORY_IN_USE`, `502 CLOUDFLARE_API_ERROR`). O container de abas só adiciona um caso: **aba desconhecida na URL → fallback silencioso** para a primeira aba (sem banner de erro, pois não é condição de falha).

## 3. Regras de negócio e requisitos de performance

### 3.1 Regras de negócio

| # | Regra (testável) | Justificativa | Evidência / teste |
| :--- | :--- | :--- | :--- |
| R1 | A seção `webmaster` apresenta os 5 módulos em **abas**; somente a aba ativa monta o painel na primeira pintura | Reduzir carga visual e de bundle; foco em uma tarefa por vez | suíte nova `webmaster-tabs.test.tsx` (a criar) |
| R2 | Deep-link `?wm=<slug>` seleciona a aba; valor ausente/desconhecido cai em `maintenance` (determinístico, sem erro) | Bookmark/compartilhamento de sub-área; resiliência a URL mal-formada | caso B1; teste de tab default + URL inválida |
| R3 | O gate `activeSection === 'webmaster' && permissions.canManageWebmaster` é avaliado **antes** do parse de `?wm=`; sem permissão, a seção inteira não renderiza | Deep-link **não** concede acesso; menor privilégio na UI (defesa em profundidade — o backend é autoritativo nas **escritas**: `requireRole('webmaster')`; nas **leituras** de `/api/webmaster/*` vale a sessão autenticada de qualquer papel — ver §5.1) | `apps/api/src/app.ts:293` (authMiddleware) + regressão em `apps/web/tests/app.test.tsx` (RBAC) |
| R4 | **Nenhuma capacidade é removida**: há paridade 1:1 entre os 5 painéis atuais e as 5 abas (manutenção, cabeçalho/menus, rodapé, categorias, FAQ) | Guardrail §5.6 — "nada pode ser removido" | inventário §1 + suítes dos painéis |
| R5 | Ordem das abas segue a frequência de uso: `maintenance` (Operação) → `header` → `footer` → `categories` → `faq` (Conteúdo do site), com separação visual entre os dois grupos | Toggle de manutenção é consulta/operação curta e frequente; os 4 editores formam unidade de "conteúdo do site" | teste de ordem/agrupamento |
| R6 | Trocar de aba **não** descarta edição em andamento: painéis já visitados permanecem montados (keep-alive) ou o estado é preservado/descartado com `InlineConfirm` | Os editores de estrutura persistem `onBlur` (CRUD imediato), mas um campo em foco sem blur perderia o valor se desmontado | caso B5; decisão de mecanismo em §9 (D2) |
| R7 | Deep-link via URL **não** exige mudança de rota nem estado de servidor: é param de leitura dentro da seção já autenticada | Minimalismo; sem nova rota SPA/backend | — |

### 3.2 Performance

| Métrica | Alvo | Como medir |
| :--- | :--- | :--- |
| Custo de abrir a seção `webmaster` | Montar **1/5** dos painéis na primeira pintura (vs. 5 hoje); os demais via `lazy` sob demanda | Prova por contagem de GET em `apps/web/tests/webmaster-tabs.test.tsx` (a abertura só consulta `/api/webmaster/maintenance`; nenhum GET de editor nem de `/api/catalog/categories`) + inspeção de bundle (`npm run check:bundle`) |
| Tempo até a aba ativa interativa | Não regredir em relação ao painel equivalente hoje (sem testes de perf numéricos; baseline é estrutural) | Loading skeleton / DeferredBoundary existente + smoke manual |
| TTFB/network | Inalterado (nenhuma chamada de API nova; os painéis já buscam sob demanda ao montar) | Contratos §2 intactos |

> Sem requisito numérico específico do PO; o ganho é **estrutural** (menos montagem + code-splitting preservado), não medido por benchmark. Registre o baseline observado no PR se quiser quantificar.

## 4. Casos de borda

| # | Cenário | Comportamento esperado | Coberto por |
| :--- | :--- | :--- | :--- |
| B1 | URL com `?wm=` ausente, vazio ou com valor desconhecido | Seleciona a primeira aba (`maintenance`) sem erro nem banner | teste unitário de parse do param |
| B2 | Usuário **sem** `canManageWebmaster` acessa URL com `?wm=categories` | A seção não renderiza (gate anterior ao parse); cai na rota que o gate permitir | regressão RBAC em `apps/web/tests/app.test.tsx` |
| B3 | Troca de aba enquanto a aba alvo está em `loading` ou `error` | Aba alvo mostra seu estado (`DeferredBoundary`/skeleton ou banner de erro com retry); estado da aba de origem é preservado (keep-alive) | teste de troca de aba |
| B4 | Painel entra em fase `error` (ex.: `503` de manutenção não configurada) | Mesmo comportamento atual do painel (banner persistente acionável); independe da aba | suítes dos painéis (`webmaster-*.test.tsx`) |
| B5 | Aba ativa em `publishing` (publicação via PR em andamento) e o usuário troca de aba | O banner de progresso (`PublishProgressBanner`) permanece visível na aba de origem (keep-alive) ou a troca é bloqueada/avisada — nunca perde o estado silenciosamente | caso D2 + teste de publish em andamento |
| B6 | Navegação por **teclado** entre abas (roving tabindex, setas ←/→, Home/End, Enter/Espaço) | Segue o padrão WAI-ARIA Tabs; foco correto e anúncio da aba selecionada | `apps/web/tests/a11y-keyboard.test.tsx` (ou suíte de abas) |

## 5. Modelagem de ameaças (STRIDE)

> **Triagem:** 5 perguntas com `false` ⇒ `risco_provisorio: baixo`. Ainda assim, registra-se um STRIDE **simplificado** porque a seção é a superfície de maior privilégio do CMS (`webmaster`) e a reorganização mexe nessa tela. Nenhuma mitigação nova é necessária: o backend e o RBAC atuais **já** cobrem cada ameaça, e a reorganização **preserva** esses controles (o objetivo desta seção é deixar explícito o que a UI não pode enfraquecer).

| Categoria | Ameaça (como o ataque ou erro explora) | Mitigação obrigatória | Evidência (`path:line`) ou teste |
| :--- | :--- | :--- | :--- |
| **S** — Falsificação | Acessar a seção sem identidade/sessão válida, ou forjar `?wm=` | Sessão autenticada + `permissions.canManageWebmaster`; o gate da seção precede o deep-link | `apps/api/src/app.ts:293` (authMiddleware) e `apps/web/src/App.tsx:1296` (gate da seção) |
| **T** — Adulteração | Alternar o painel para enviar payload adulterado aos endpoints | Escritas validadas por Zod no servidor; UI nunca é autoritativa; publish gera arquivo + PR validado | `apps/api/src/routes/webmaster-structure.ts:658` (POST de item com `webmasterOnly` + schema) |
| **R** — Repúdio | Webmaster nega ter alterado/ publicado | `audit_logs` em toda mutação (ator, entidade, ação) — não é tocado pela UI | `apps/api/src/routes/webmaster-structure.ts:710` (recordAuditLog em item criado) |
| **I** — Vazamento de dados | Aba revelar PII, segredo ou valor de env | Reorganização não adiciona fluxo de dado novo; o painel de manutenção exibe **nomes** de env (não valores) e instrução | `apps/web/src/components/WebmasterMaintenancePanel.tsx:30` (ENV_HINT com nomes apenas) |
| **D** — Negação de serviço | Montar os 5 painéis pesados de uma vez degradar a tela | Aba ativa única + `React.lazy`/`DeferredBoundary` (o reorg **reduz** o trabalho de abertura); limites de tamanho persistem no backend | `apps/web/src/App.tsx:1312` (DeferredBoundary do editor de cabeçalho) |
| **E** — Elevação de privilégio | Deep-link `?wm=` burlar o RBAC para alcançar módulo de webmaster | Escritas exigem `requireRole('webmaster')` no servidor; o param `?wm=` é lido **só** dentro da seção já gateada | `apps/api/src/routes/webmaster-structure.ts:472` (webmasterOnly) e `apps/api/src/routes/webmaster.ts:141` (requireRole no toggle) |

### 5.1 Escopo de leitura de `/api/webmaster/*` (achado O1 do review `t_5e1ebecf`)

**Decisão vigente, ratificada pelo PO em 19/12/2026:** escrita `webmaster`, leitura autenticada (`docs/adr/adr-0012-workflow-status-por-linha-itens-estruturais.md` §2.1.3 e §7; `docs/adr/adr-0013-autenticacao-jwks-rbac.md` §2.5; formalizada em `docs/specs/estrutura-webmaster-workflow.md` R14 e `docs/arquitetura-cms.md` § API webmaster).

As leituras de `/api/webmaster/*` **não** têm `requireRole`: `GET /maintenance`, `GET /navigation/menus`, `GET /navigation/items`, `GET /faq/groups`, `GET /faq/items`, `GET /settings` e `GET /settings/:key` respondem **200** a `escritor`, `revisor` e `webmaster` e **401** sem sessão. O gate `canManageWebmaster` desta feature é, portanto, defesa em profundidade da UI — a autoridade do backend sobre a área cobre as **escritas** (`requireRole('webmaster')` ⇒ `403 FORBIDDEN_ROLE` a escritor/revisor) e o `401` para anônimo em todas as leituras. `/api/catalog/categories` fica **fora** desta lista (leitura usada no fluxo de rascunhos). Matriz travada por `apps/api/tests/webmaster-read-scope.test.ts`.

## 6. Fluxos e máquina de estados

O deep-link + gate de autorização introduz uma transição crítica de UI (qual aba montar a partir da URL, sem vazar acesso).

```mermaid
stateDiagram-v2
    [*] --> autenticado
    autenticado --> webmaster: navega para "Webmaster"\n(permissions.canManageWebmaster)
    autenticado --> outras_secoes: sem canManageWebmaster\n(seção não renderiza; ?wm= ignorado)
    webmaster --> parse_url: lê ?wm=<slug>
    parse_url --> aba_default: ausente/vazio/desconhecido
    parse_url --> aba_alvo: slug válido (maintenance|header|footer|categories|faq)
    aba_default --> painel_montado: maintenance (lazy + DeferredBoundary)
    aba_alvo --> painel_montado: painel correspondente
    painel_montado --> painel_montado: troca de aba (setas / clique / URL)
```

## 7. Especificação de integração

| Integração | Direção | Contrato / protocolo | Versão / pin | Permissões / segredo | Tratamento de falha |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `@estudemarxismo/shared` | consumidor (tipos/DTOs já usados pelos painéis) | `WEBMASTER_AREAS`, DTOs de navegação/FAQ/categorias/settings | `1.4.0` (pin atual do CMS) | nenhum | guarda de pin no CI (existente) |
| `site` (repositório público) | produtor (via publish) | `navigation.ts`, `footer.ts`, `category-meta.ts`, `faq.ts` gerados + PR | `—` | GitHub App (installation token) | retry / `409` — **inalterado** pela UI |

- **Envs novas:** `nenhuma`.
- **Migrações:** `nenhuma`.
- **Contrato cross-repo:** `nenhum` (a reorganização não muda nenhum tipo publicado nem o formato dos arquivos do `site`).

## 8. Critérios de aceite (testes obrigatórios)

- [ ] Novo container de abas renderiza a seção Webmaster com **paridade 1:1** com os 5 painéis atuais (manutenção, cabeçalho/menus, rodapé, categorias, FAQ) — suíte `apps/web/tests/webmaster-tabs.test.tsx`.
- [ ] Apenas a aba ativa monta o painel na primeira pintura; os demais continuam `lazy` + `DeferredBoundary` — prova por contagem de GET em `apps/web/tests/webmaster-tabs.test.tsx` (a abertura só consulta a manutenção, nenhum GET de editor; `apps/web/tests/lazy-code-splitting.test.tsx` cobre só o editor rico).
- [ ] Deep-link `?wm=<slug>` seleciona a aba correta; valor ausente/desconhecido cai em `maintenance` (caso B1) — teste unitário do parse (`parseWebmasterTab`/`readWmParam` em `apps/web/tests/webmaster-tab-parse.test.ts`) e integração em `apps/web/tests/webmaster-tabs.test.tsx`.
- [ ] Gate RBAC preservado: sem `canManageWebmaster`, nem o `?wm=` renderiza a seção (caso B2) — regressão `apps/web/tests/app.test.tsx` (assert atual `Cabeçalho (SiteHeader)` ausente para não-webmaster permanece verde).
- [ ] Trocar de aba com a origem em `publishing`/campo em foco **não** perde estado silenciosamente (caso B5) — teste de troca de aba com estado ativo.
- [ ] Acessibilidade: `tablist`/`tab`/`tabpanel` com `aria-selected`/`aria-controls`, roving tabindex e navegação por setas — `apps/web/tests/a11y-keyboard.test.tsx`.
- [ ] As 5 suítes existentes (`webmaster-maintenance`, `-navigation`, `-footer`, `-categories`, `-faq`) seguem verdes sem alteração de lógica interna de painel.

## 9. Premissas, ambiguidades e decisões abertas

| # | Tipo | Descrição | Decisão adotada / quem decide |
| :--- | :--- | :--- | :--- |
| P1 | Premissa | O grid estático `WEBMASTER_AREAS`/`WEBMASTER_LABELS` hoje renderizado no fim da seção (`apps/web/src/App.tsx:1326-1341`) é **informativo** e redundante com as abas; propõe-se dobrá-lo no próprio `tablist` (os rótulos viram rótulos de aba, mantendo `WEBMASTER_LABELS` como fonte única). Não é "remoção de funcionalidade" (não havia ação ali). | `@arq` — confirmar com o `@ui-ux` no GATE 1 |
| P2 | Premissa | A cópia "Módulos estruturais planejados para a Fase 3" está desatualizada (já implementado); a spec assume atualizá-la junto da reorganização. | `@arq` |
| P3 | Premissa | `WEBMASTER_AREAS` = `['header','footer','navigation','categories','faq']` (`@estudemarxismo/shared`) é sobre **target de rascunho**, não sobre navegação de UI; as abas espelham os **5 painéis renderizados**, não o enum (o editor de Cabeçalho cobre `header`+`navigation` e a Manutenção não é um `webmasterArea`). | `@arq` (fato do código) |
| D1 | Aberta | Nome exato do parâmetro de deep-link (`?wm=` proposto) e se usa `query` ou `hash`. | `@ui-ux`/`@dev` — GATE 1 |
| D2 | Aberta | Mecanismo de preservação de estado entre abas: keep-alive (manter montado após primeiro acesso) × descarte com `InlineConfirm`. Recomenda-se **keep-alive** (estado `publishing` não é interrompido). | `@ui-ux`/`@dev` |
| D3 | Aberta | Agrupamento visual `Operação × Conteúdo do site` em uma única linha de abas (com divisor) × sub-navegação aninhada. Recomenda-se **linha única com divisor** (5 abas não justificam 2 níveis). | PO — GATE 1 |

## 10. Histórico

| Data | Status | Evento | Ref |
| :--- | :--- | :--- | :--- |
| 20/12/2026 | draft | Spec criada pelo `@arq` | `t_de6b54c5` |
| 20/12/2026 | aprovado | GATE 1 aprovado pelo PO — D1 ?wm= query string · D2 keep-alive · D3 barra única com divisor · P1 lista dobrada no tablist · U6 empty states fora do escopo | GATE 1 |
