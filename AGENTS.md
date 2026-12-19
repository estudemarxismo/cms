# Guia de Orientação para Agentes de IA — Estude Marxismo (`AGENTS.md`)

Este documento orienta qualquer agente de IA (Antigravity, Claude Code, Codex, Cursor, Copilot ou chat assistido) a entender o ecossistema **Estude Marxismo**, seguir as regras inegociáveis do projeto e executar **Issues** com consistência arquitetural, visual e operacional.

---

## 1. Visão Geral do Ecossistema

O **Estude Marxismo** (`estudemarxismo.com.br`) é uma plataforma educacional livre, gratuita, sem fins lucrativos e sob licença **CC BY-SA 4.0**, dedicada ao estudo do Marxismo em língua portuguesa (**PT-BR** primeiro, com base preparada para **ES** e **EN**).

A organização no GitHub é [`github.com/estudemarxismo`](https://github.com/estudemarxismo) e possui **dois repositórios integrados**, gerenciados em um único **Kanban (Project `#1`)**:

| Repositório | Domínio / Função | Stack Principal | Hospedagem |
| :--- | :--- | :--- | :--- |
| **`estudemarxismo/cms`** | Painel editorial e administrativo (`central.estudemarxismo.com.br` / `admin.estudemarxismo.com.br`) | Monorepo npm workspaces: `apps/web` (**React 19 + Vite + Tailwind CSS 4**), `apps/api` (**Node.js 24/26 + Hono + `node:sqlite` + Drizzle ORM**), `packages/shared` (**Zod**) | Docker / Coolify + Cloudflare Tunnel + **Cloudflare Access (Zero Trust)** |
| **`estudemarxismo/site`** | Portal público estático (`estudemarxismo.com.br`) | **Astro 7.4 + React 19.3 (Islands) + Tailwind CSS 4.3 + TypeScript 6.0 + Pagefind** | **Cloudflare Workers (Static Assets)** |

### Como os dois repositórios se conectam

1. Escritores, revisores e webmasters criam e revisam rascunhos no **`cms`** (persistidos no SQLite).
2. Ao aprovar/publicar, o backend do **`cms`** serializa o conteúdo (`.mdx`, `.md`, `.json`), valida contra `packages/shared/src/site-schemas.ts` (espelho dos schemas Zod do `site`), cria um `git worktree` isolado a partir do clone local de `estudemarxismo/site` e abre/atualiza um **Pull Request via GitHub App**.
3. O merge do PR no **`site`** dispara o deploy estático automático na Cloudflare.

---

## 2. Leitura Obrigatória Antes de Qualquer Tarefa

**Regra de documentação viva:** antes de implementar novas funcionalidades, recursos ou refatorações, leia os documentos consolidados no repositório para garantir aderência às decisões já tomadas.

### No repositório `estudemarxismo/cms` (`docs/`)
- [`docs/README.md`](./docs/README.md) — índice geral da documentação do CMS.
- [`docs/arquitetura-cms.md`](./docs/arquitetura-cms.md) — arquitetura, stack, autenticação, Git/PR e infraestrutura.
- [`docs/modelagem-dados-der.md`](./docs/modelagem-dados-der.md) — modelagem relacional (DER), tabelas, chaves e relacionamentos no SQLite/Drizzle.
- [`docs/identidade-visual-estudio-modular.md`](./docs/identidade-visual-estudio-modular.md) — identidade visual do CMS (*Estúdio Modular* / Conceito 3).
- [`docs/auditoria-ux-formularios.md`](./docs/auditoria-ux-formularios.md) — diretrizes de UX de formulários, acessibilidade e validação.
- [`docs/padroes-componentes-e-decisoes.md`](./docs/padroes-componentes-e-decisoes.md) — inventário de `components/forms/*` e decisões consolidadas de fluxo, teclado (`Esc`), salvamento e autenticação.

### No repositório `estudemarxismo/site` (`docs/`)
- `docs/PRD_PRODUTO.md` — requisitos de produto e público-alvo.
- `docs/DESIGN_DIRECTION.md` e `docs/design-tokens.json` — identidade visual *Atlas Dialético* (3 temas: Claro, Sépia, Escuro; tipografia; tokens WCAG 2.2 AA).
- `docs/POLITICA_VERSOES_SEGURANCA.md` — política de versões LTS/pinagem/cooldowns e **Seção 9 (Direitos Autorais — Lei nº 9.610/1998 & MIA)**.
- `CONTRIBUTING.md` — estrutura das coleções em `src/content/` e regras editoriais.

---

## 3. Regras Inegociáveis de Trabalho (Guardrails)

Todo agente atuando neste projeto **deve seguir sem exceção**:

1. **Documentação viva no repositório:** toda nova decisão global de arquitetura, modelagem de dados (DER/schemas), UX/UI ou padrão de reaproveitamento de componentes deve ser persistida e atualizada em `docs/` (no CMS) ou `docs/` (no Site) — nunca apenas no histórico da conversa.
2. **Padronização e reaproveitamento de componentes (UI/UX):**
   - Mantenha consistência visual e comportamental entre telas equivalentes (tabelas, listas, cards, filtros, confirmações inline, barras de ações).
   - No CMS, **sempre reutilize** os primitivos de `apps/web/src/components/forms/`:
     `FormField`, `RequiredFieldsLegend`, `ValidationSummary`, `SegmentedRadioGroup`, `AutocompleteInput`, `TagAutocompleteField`, `InlineConfirm`, `RejectReasonPanel` e `FilterBar`.
   - Se um padrão aparecer em mais de um lugar, extraia e reutilize — evite duplicação e divergência de interface.
3. **Preservação estrita de escopo:**
   - **NUNCA** remova uma funcionalidade existente sem solicitação explícita do autor.
   - **NUNCA** modifique código ou funcionalidade que não esteja diretamente relacionada à Issue/solicitação atual.
   - **NUNCA** delete arquivos ou pastas não rastreados sem confirmação explícita.
4. **Qualidade obrigatória (`Lint` e verificações):**
   - **Sempre execute `npm run lint`** antes de considerar qualquer tarefa concluída.
   - Além do lint, rode a suíte completa de verificação (`typecheck`/`check`, `test` e `build`) antes de entregar para revisão.
5. **Rastreabilidade no GitHub e Kanban:**
   - Toda alteração, melhoria ou correção solicitada deve estar vinculada a uma **Issue** no repositório correspondente (`estudemarxismo/cms` ou `estudemarxismo/site`) e sincronizada no **Project `#1`**.
   - Todos os commits devem referenciar o número da Issue (ex.: `(#34)` ou `(closes #10)`).
   - **NUNCA** faça commit, push ou feche uma Issue antes da validação manual e aprovação explícita do autor (exceto quando o autor autorizar diretamente).
6. **Roteiro de validação manual obrigatório (Issues):**
   - Ao concluir a implementação de uma Issue, inclua na resposta um passo a passo objetivo e prático (comandos/URLs para subir o ambiente, ações exatas na UI/API e resultado esperado) para que o autor valide antes de aprovar o commit.
7. **Autoavaliação e transparência em toda resposta final:**
   - Inclua um **Accuracy Score (0–100)** avaliando o alinhamento com o pedido original (se `< 100`, liste exatamente o que falta para atingir 100).
   - Inclua uma seção curta confirmando **quais regras foram consideradas e aplicadas**.
   - Quando a ferramenta permitir troca de modelo, faça uma **indicação prévia de modelo (custo-benefício)** para a próxima tarefa:
     - **Modelo leve/rápido (ex.: Gemini 4 Hydrogen):** tarefas diretas, scripts curtos, ajustes de HTML/CSS, testes unitários, dúvidas rápidas e pequenas correções em 1 arquivo.
     - **Modelo intermediário (ex.: Gemini 4 Neon):** novas funcionalidades multi-arquivo, integrações de API, depuração de bugs que o modelo leve não resolveu e refatorações médias.
     - **Modelo de topo (ex.: Gemini 4 Carbon):** decisões complexas de arquitetura, bugs persistentes em loop ou reescritas grandes de código crítico.
8. **Direitos Autorais e Segurança:**
   - **CMS Auth (`#35`):** nenhum conteúdo interno pode ser renderizado sem sessão autenticada; respostas `401` ou `403` (`USER_INACTIVE` / `USER_NOT_PROVISIONED`) devem limpar a sessão via `onAuthFailure` e redirecionar para `/login`.
   - **Conteúdo editorial:** textos integrais somente em Domínio Público ou `CC BY-SA` do MIA com atribuição completa (`fonte_nome`, `fonte_url`, `tradutores`, `transcritores_mia`, `licenca`, `revisao_direitos_autorais: true`). Obras sob copyright de terceiros entram apenas como guia autoral (`tipo: 'guia'`).
9. **Versionamento a cada commit (Semver):** todo commit de mudança bumpa a versão (feat→minor, fix/perf/refactor→patch, breaking→major — em 0.x, minor; docs/chore/ci/test/style sem bump), no **mesmo commit** da mudança.

---

## 4. Decisões Consolidadas de UX/UI e Armadilhas a Evitar (CMS)

Antes de mexer no frontend ou nos schemas do CMS, respeite estas decisões já validadas em QA (`#31`, `#34`, `#35`):

- **Botão único de criação (`+ Novo Conteúdo`):** não criar botões separados por tipo no cabeçalho/home; a seleção de **Tipo de conteúdo** (`Texto Clássico` | `Análise & Dossiê`) e **Formato da Análise** acontece dentro da tela de criação.
- **Criação preguiçosa (*Lazy Draft*):** abrir `+ Novo Conteúdo` ou editar um item do acervo cria um rascunho virtual em memória (`virtual:...`). **Não** chamar `POST /api/drafts` até o usuário clicar explicitamente em salvar.
- **Salvamento estritamente manual (sem autosave):** o editor não faz autosave por debounce nem salva ao trocar de menu; salvar é bloqueado se houver campos obrigatórios vazios ou `revisao_direitos_autorais` desmarcado. Sair com alterações pendentes abre confirmação inline de descarte.
- **Hierarquia da tecla `Escape`:** `Esc` fecha primeiro o overlay mais interno (`RichMdxEditor`, popover de `MdxPreview`, `InlineConfirm`, `RejectReasonPanel`, histórico). Sem overlays abertos, `Esc` aciona o fechamento do editor e volta à listagem (ou abre confirmação de descarte se houver alterações). Fechar qualquer helper do `RichMdxEditor` limpa seus campos e erros.
- **Autocomplete sem remoção acidental:** em `TagAutocompleteField` (Autores, Tradutores, Transcritores, Tags), `Backspace` no campo vazio **não** remove chips; remoção ocorre apenas pelo botão `×`. Buscas em autocomplete ignoram acentos e maiúsculas/minúsculas.
- **Mensagens amigáveis vs. contratos de schema:** na UI, nunca exibir nomes crus de campo (ex.: traduzir `fonte_url` para `URL da Fonte`). **Atenção:** não altere as strings cruas de `packages/shared/src/site-schemas.ts` sem verificar `packages/shared/tests/schemas.test.ts` — faça o mapeamento amigável na camada de UI.

---

## 5. Fluxo de Trabalho Padrão em Issues

Siga este ciclo de ponta a ponta ao trabalhar em qualquer Issue:

### Passo 1 — Entender a Issue e o Contexto
1. Leia a descrição e comentários da Issue:
   ```bash
   gh issue view <NUMERO> -R estudemarxismo/cms --comments
   ```
2. Leia os arquivos relevantes em `docs/` (ou `docs/` no site).
3. Verifique se o working tree está limpo (`git status`) e se a Issue possui a label `acao-manual` (credenciais, DNS, Cloudflare, etc. que exigem intervenção do autor).

### Passo 2 — Marcar como `In Progress`
- Atualize o status da Issue para **`In Progress`** no Kanban Project `#1` antes de iniciar a codificação (veja a Seção 7 para os IDs do Project `#1`).
- Se a tarefa for complexa ou envolver decisões de UX/arquitetura em aberto, apresente um plano conciso e alinhe com o autor antes de editar código.

### Passo 3 — Implementar com Testes
- Siga a estrutura de módulos existente, reutilize os componentes de `apps/web/src/components/forms/` e mantenha tipos estritos.
- Sempre adicione ou atualize testes automatizados (`vitest` / `@testing-library/react` / `playwright` quando aplicável) cobrindo o fluxo principal e casos de borda.
- Se houver nova decisão global de arquitetura, DER ou padrão de componente, atualize o documento correspondente em `docs/`.

### Passo 4 — Gate de Verificação Local (Obrigatório)
Execute todos os checks do repositório antes de reportar:

**No `estudemarxismo/cms`:**
```bash
npm run lint
npm run typecheck
npm test
npm run build
```

**No `estudemarxismo/site`:**
```bash
npm run lint
npm run check
npm test
npm run build
# Quando alterar UI/navegação crítica:
npm run test:e2e
```

### Passo 5 — Colocar em `In Review` e Entregar Roteiro de Validação
1. Comente na Issue resumindo o que foi implementado e o resultado das verificações (`gh issue comment <NUMERO> -R estudemarxismo/<repo> --body "..."`).
2. Mova a Issue para **`In Review`** no Kanban Project `#1`.
3. Responda ao autor com:
   - Resumo objetivo das alterações e arquivos modificados.
   - Resultado de `lint`, `typecheck`, `test` e `build`.
   - **Roteiro de validação manual** (comandos, URLs, passos exatos e resultado esperado).
   - **Accuracy Score (0–100)**, **indicação de modelo** e **regras aplicadas**.
4. **Pare aqui e aguarde a validação/aprovação do autor.** Se o autor reportar ajustes no QA manual, corrija, rode novamente todo o Passo 4, atualize o comentário da Issue e repita a entrega.

### Passo 6 — Commit, Push e Fechamento (`Done`)
Somente após aprovação explícita do autor:
1. Revise `git status` para garantir que nenhum arquivo temporário ou fora de escopo seja incluído.
2. Faça o commit seguindo **Conventional Commits** em português com referência à Issue:
   ```bash
   git add <arquivos>
   git commit -m "feat(escopo): descricao clara e objetiva (closes #<NUMERO>)"
   git push
   ```
3. Confirme o fechamento da Issue no GitHub e mova o card para **`Done`** no Project `#1`.

---

## 6. Guia Técnico Rápido (Ambiente Local e Estrutura)

### Estrutura do `estudemarxismo/cms`
```text
estudemarxismo/estudemarxismo-cms/
├── apps/
│   ├── api/                 # Backend Hono + SQLite/Drizzle + Git/GitHub App PR
│   │   ├── src/
│   │   └── tests/
│   └── web/                 # Frontend React 19 + Vite + Tailwind CSS 4
│       ├── src/
│       │   ├── components/
│       │   │   └── forms/   # Primitivos reutilizáveis de formulário (OBRIGATÓRIO reutilizar)
│       │   └── lib/         # api.ts (onAuthFailure, chamadas REST)
│       └── tests/
├── packages/
│   └── shared/              # Contratos Zod (site-schemas.ts), roles e tipos compartilhados
└── docs/                    # Documentação viva (arquitetura, DER, UX/UI, decisões)
```

### Subir o CMS localmente (Windows / PowerShell)
Terminal 1 — API (`http://localhost:3000`):
```powershell
$env:DEV_AUTH_EMAIL="webmaster@estudemarxismo.com.br"
npm run dev:api
```

Terminal 2 — Web (`http://localhost:5173`, com proxy `/api` → `:3000`):
```powershell
npm run dev:web
```

> Em desenvolvimento local, `DEV_AUTH_EMAIL` habilita o login dev (`/api/auth/dev-login`) sem precisar do túnel do Cloudflare Access.

### Estrutura e Comandos do `estudemarxismo/site`
```text
estudemarxismo/estudemarxismo-site/
├── docs/                    # Documentação viva do portal (PRD, Design, Política LTS/Copyright)
├── src/
│   ├── components/          # Componentes Astro e islands React (src/components/islands/)
│   ├── content/             # Coleções editoriais (textos, analises, glossario, trilhas, timeline)
│   ├── data/                # Dados estruturais (navigation.ts, sections.ts, glossary.ts, tracks.ts)
│   ├── lib/                 # Schemas Zod (content-schemas.ts), grafo, busca, temas
│   └── pages/               # Rotas Astro
└── tests/                   # unit/ (Vitest) e e2e/ (Playwright + axe-core)
```

Comandos locais no site:
```bash
npm run dev      # servidor Astro local
npm run build    # astro build && pagefind --site dist
npm run preview  # pré-visualização do dist/
```

---

## 7. Referência do GitHub Kanban (Project `#1`)

- **URL do Project:** `https://github.com/orgs/estudemarxismo/projects/1`
- **Project ID (GraphQL):** `PVT_kwDOFgGmJM4Bv35o`
- **Status Field ID:** `PVTSSF_lADOFgGmJM4Bv35ozht2b2s`

| Coluna (Status) | `singleSelectOptionId` (Project V2) | `issueStatusId` (Nativo) | Quando usar |
| :--- | :--- | :--- | :--- |
| **Backlog** | `68d1fd97` | `IS_kgAC` | Ainda **não planejada** (fora de fase) |
| **Todo** | `e9a29436` | `IS_kgAD` | Planejada/faseada/priorizada, com dependências definidas — pronta para puxar |
| **In Progress** | `1ee9a792` | `IS_kgAE` | Em execução (card rodando) |
| **Blocked** | `9b771e0c` | — | Parado — aguardando ação/decisão do PO (o comentário na issue diz o quê) |
| **In Review** | `115bc479` | `IS_kgAI` | Entregue, aguardando revisão |
| **Done** | `543240f1` | `IS_kgAF` | Aprovada, commitada, com `push` e Issue fechada |

> ⚠️ Os IDs acima são **recriados sempre que o campo Status é editado** (verificado em 19/12/2026). Nunca hard-code um ID antigo: resolva **por nome** na hora (`gh project field-list 1 --owner estudemarxismo --format json`) ou pela UI do Project.

Comandos úteis com GitHub CLI (`gh`):
```bash
# Listar issues abertas do CMS ou do Site
gh issue list -R estudemarxismo/cms --state open
gh issue list -R estudemarxismo/site --state open

# Criar nova issue com labels
gh issue create -R estudemarxismo/cms --title "[Escopo] Título" --body "Descrição..."

# Adicionar issue ao Project #1
gh project item-add 1 --owner estudemarxismo --url https://github.com/estudemarxismo/cms/issues/<N>

# Atualizar status no Project #1 via GraphQL
gh api graphql -f query='mutation {
  updateProjectV2ItemFieldValue(input: {
    projectId: "PVT_kwDOFgGmJM4Bv35o"
    itemId: "<PROJECT_ITEM_ID>"
    fieldId: "PVTSSF_lADOFgGmJM4Bv35ozht2b2s"
    value: { singleSelectOptionId: "<OPTION_ID>" }
  }) { projectV2Item { id } }
}'
```

---

## 8. Mapa Atual do Roadmap do CMS (Referência de Entrada)

Para saber rapidamente de onde continuar, liste sempre as issues abertas (`gh issue list -R estudemarxismo/cms --state open`). Em 15/12/2026:

- **Concluídas:** Fase 0 (Infra/Cloudflare Access), Fase 1 (Auth JWKS, RBAC, SQLite/Drizzle, Motor Git/Zod/PR), Fase 2 (Estúdio Modular, Editor Rico MDX, Mídia, Revisão, Soft Delete, Histórico, Modelagem Relacional `#29`, Lazy Copy `#31`, Padronização UX/Formulários `#34`, Auth Gate `#35`).
- **Próximas frentes abertas:**
  - **Fase 2.4 (`#10`):** Editores estruturados de Glossário, Trilhas (quiz) e Linha do Tempo.
  - **Fase 3 (`#12`, `#13`, `#14`, `#15`, `#30`):** Editores do Webmaster (Cabeçalho, Rodapé, Categorias/FAQ/Páginas), Tela de Revisão Editorial com diff visual (`#15`) e Toggle de Modo Manutenção via Cloudflare (`#30`, `acao-manual`).
  - **Fase 4 (`#16`, `#17`):** Backup automático SQLite + R2, testes E2E (Playwright), hardening e Go-Live.
  - **Backlog (`#18`):** Avaliação de extração de `@estudemarxismo/shared` para `estudemarxismo/schemas`.
