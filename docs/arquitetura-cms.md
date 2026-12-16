# Plano de Arquitetura e Roadmap — `estudemarxismo/cms`

> **Visão:** Painel editorial e administrativo sob medida para o **Estude Marxismo — Atlas Dialético**, mantendo o site público (`estudemarxismo/site`) 100% estático na Cloudflare e o **GitHub como fonte da verdade** do conteúdo publicado.

---

## 1. Decisões Definidas

| Eixo | Decisão |
| :--- | :--- |
| **Repositório** | `estudemarxismo/cms` (**privado** na organização `estudemarxismo`) |
| **Hospedagem do CMS** | **VPS Oracle** (Docker Compose) exposta via **Cloudflare Tunnel (`cloudflared`)** em `https://admin.estudemarxismo.com.br` — sem abrir portas públicas no firewall |
| **Autenticação & RBAC** | **Cloudflare Access (Zero Trust)** com login por e-mail/OTP (gratuito até 50 usuários) + validação do JWT `Cf-Access-Jwt-Assertion` no backend + papéis (`escritor`, `revisor`, `webmaster`) no **SQLite** |
| **Escopo do MVP** | **Fluxo Editorial Completo** (`textos`, `analises`, `glossario`, `trilhas`, `timeline`) **+** **Painel do Webmaster** (cabeçalho, rodapé, menus, categorias/seções, FAQ) |

---

## 2. Arquitetura do Sistema

```mermaid
flowchart LR
    U["Escritor / Revisor / Webmaster"] -->|HTTPS| CF["Cloudflare Access (OTP / Zero Trust)"]
    CF -->|Cloudflare Tunnel + JWT| API["VPS Oracle: Backend Hono + React 19"]
    API -->|Rascunhos, Usuários, Logs| DB[("SQLite (Drizzle ORM)")]
    API -->|Validação Zod + Preview MDX| CLONE["Clone Local: estudemarxismo/site"]
    API -->|Branch / Commit / PR via GitHub App| GH["GitHub: estudemarxismo/site"]
    GH -->|CI Verde -> Wrangler Deploy| PROD["Cloudflare Workers: estudemarxismo.com.br"]
```

### Stack Técnica
- **Frontend:** React 19 + Vite + Tailwind CSS v4 (design system **Atlas Dialético**).
- **Backend:** Node.js 24 LTS + **Hono** (ou Fastify) + **Zod** (reutilizando os contratos de `src/lib/content-schemas.ts` do `site`).
- **Banco local na VPS:** **SQLite** com **Drizzle ORM** (armazenando apenas rascunhos, fila de revisão, usuários/papéis, comentários de revisão e trilha de auditoria).
- **Motor Git & Preview:** clone local sincronizado de `estudemarxismo/site` na VPS para:
  - Validar frontmatter e integridade com `Zod` + `astro check` antes de abrir Pull Request;
  - Renderizar **Live Preview** de MDX (incluindo blocos customizados como `<TextoParalelo>`);
  - Otimizar imagens enviadas (`sharp` → `.webp`/`.avif`) antes do commit.

---

## 3. Papéis e Fluxo Editorial

| Papel | Permissões |
| :--- | :--- |
| **`escritor`** | Cria e edita rascunhos próprios no SQLite; envia conteúdo para revisão. |
| **`revisor`** | Revisa fila editorial, solicita ajustes com notas, aprova e publica (abre/faz merge do PR no GitHub). |
| **`webmaster`** | Tudo acima + edição da estrutura do site (cabeçalho, rodapé, menus, categorias, FAQ e páginas institucionais) + gestão de usuários/papéis. |

### Ciclo de vida de um conteúdo
1. **Rascunho (`draft`)** — salvo apenas no SQLite da VPS (sem sujar o histórico do Git).
2. **Em revisão (`in_review`)** — revisor visualiza o *Live Preview* fiel e o diff contra `main`.
3. **Aprovado (`pr_open` / `published`)** — backend cria branch `editorial/<tipo>-<slug>`, gera os arquivos `.mdx`/`.json`, valida com Zod/`astro check` e abre Pull Request (ou realiza merge direto, se configurado para o papel) em `estudemarxismo/site`, acionando o CI + Deploy automático.

### Gate de integridade do Grafo de Conhecimento (Etapa 0.8 / issue #43)
Antes de criar branch/PR no `site`, o backend roda o validador referencial do grafo
(`apps/api/src/services/graph-integrity.ts`) sobre o catálogo do SQLite + a revisão em edição.
As mesmas 4 regras do build do site (`site/src/lib/content-graph.ts` → `assertValidKnowledgeGraph`)
são aplicadas no CMS: referência para slug inexistente, `conceitos_chave` que não aponta para
`glossario`, slug duplicado entre as 5 coleções e ciclo de pré-requisitos (DFS de 3 cores,
inclui auto-referência A→A). Falha → **HTTP 409 `GRAPH_INTEGRITY`** com a lista de problemas e
**nada é enviado ao Git**. O editor consulta o mesmo payload via `POST /api/drafts/:id/validate-graph`
(somente leitura). `content_items` sem nenhuma revisão (stubs criados ao referenciar um slug) ficam
fora do catálogo — é o que torna uma referência "quebrada" detectável.

### Motor de publicação endurecido (Etapa 0.10 / issue #45)

1. **`astro check` ligado por padrão.** Antes de abrir/atualizar o PR, o motor Git roda
   `npx astro check` no worktree recém-populado (`apps/api/src/git/site-repo.ts`). Timeout
   configurável por `ASTRO_CHECK_TIMEOUT_MS` (default `120000` ms). Falha → **HTTP 422
   `ASTRO_CHECK_FAILED`** com `outputSummary` (resumo da saída), sem abrir PR e sem alterar o
   status editorial (permanece `in_review`/`pr_open`) + registro `draft.astro_check_failed` no
   `audit_log`. Desligar apenas em ambientes sem a toolchain do site com `RUN_ASTRO_CHECK=false`.
2. **Webhook GitHub → CMS** (`POST /api/webhooks/github`, rota **pública** — sem Cloudflare
   Access, autenticada por assinatura). Valida `X-Hub-Signature-256` (HMAC-SHA256 do corpo cru
   com `GITHUB_WEBHOOK_SECRET`; secret ausente → **503** e rota inativa). No evento
   `pull_request` `closed` + `merged: true`, localiza o `publish_requests` por `pr_number` (ou
   `branch_name`) e transita `pr_open → published` **pela máquina de estados**
   (`editorial-workflow`), gravando `revision_events` (`published`) e `audit_log`
   (`draft.pr_merged`, `source: github_webhook`). Idempotente: reenvio do GitHub é no-op
   (não duplica eventos).
3. **Mutex por `repoPath`** (`withRepoLock` em `site-repo.ts`): operações Git no mesmo clone
   (`sync`, `commitAndPushBranch`, `deleteRemoteBranch`) são serializadas por caminho, evitando
   corrida de `git worktree`/índice entre publishes concorrentes. Caminhos distintos seguem
   concorrentes.
4. **Prune de `editorial/*`**: após merge confirmado (webhook ou `POST /api/drafts/:id/sync-pr`),
   a branch remota `editorial/<slug>` é removida com `git push <remote> --delete`. Guarda de
   prefixo em `deleteRemoteBranch`; falha na limpeza é logada e não invalida o `published`.
5. **Token do GitHub fora da URL**: a autenticação Git usa `git -c http.extraHeader="AUTHORIZATION:
   basic <base64>"` (`buildGitAuthArgs`) por invocação, em vez de `https://x-access-token:***@…`.
   O token nunca é persistido em `.git/config` nem aparece em logs/argv da URL. A URL do remoto
   permanece limpa.

**Configuração no GitHub App (ação do dono):** em *Settings → Developer settings → GitHub Apps →
Webhook*, definir a **Webhook URL** `https://central.estudemarxismo.com.br/api/webhooks/github` e
um **Webhook secret** (o mesmo valor de `GITHUB_WEBHOOK_SECRET` no `.env` do CMS); habilitar os
eventos **Pull requests**. Enquanto o secret não existir, a rota responde 503 (com log claro) e o
`sync-pr` manual segue funcionando.

---

## 4. Módulos do MVP

### A. Área Editorial (Escritores e Editores)
1. **Textos Clássicos & Análises (`textos` / `analises`):**
   - Editor de frontmatter tipado (título, autor, ano, categoria, nível, leitura estimada, conceitos-chave, referências).
   - Editor MDX com barra de atalhos para componentes do projeto (ex.: `<TextoParalelo original="..." />` para o toggle *Exibir Original*) e seletor de termos do glossário.
   - Live Preview lado a lado nos temas *Papel*, *Escuro* e *Sépia*.
2. **Glossário (`glossario`):**
   - Formulário estruturado com definição curta, desenvolvimento, termos relacionados (alimentando o grafo) e referências.
3. **Trilhas de Estudo (`trilhas`):**
   - Construtor visual drag-and-drop para ordenar etapas e montar os **quizzes** (perguntas, alternativas, resposta correta e explicação) sem editar JSON/YAML manualmente.
4. **Linha do Tempo Dialética (`timeline`):**
   - Gestor de marcos históricos com ano/período, categoria, síntese visual e vínculos com obras/conceitos.

### B. Área do Webmaster (Estrutura do Site)
1. **Cabeçalho (`SiteHeader`) e Menus de Navegação:** editor visual conectado a `src/data/navigation.ts` e `src/components/SiteHeader.astro` (itens principais, submenus, ordem, rótulos e botão CTA inicial).
2. **Rodapé (`SiteFooter`):** editor das colunas/grupos de links (`Estudar`, `Explorar`, `Projeto`, etc.), textos institucionais, links de contribuição/licença e selo/descrição em `src/components/SiteFooter.astro` (eventualmente extraindo os grupos de links para um arquivo estruturado de dados para edição segura sem quebrar JSX/Astro).
3. **Categorias e Metadados:** gestão de `CATEGORY_META`, descrições e cores/tokens semânticos.
4. **FAQ e Páginas Institucionais:** editor estruturado para perguntas frequentes (`/estudantes/faq/`) e blocos editáveis de `/sobre/` e `/apoie/`.

---

## 5. Roadmap de Execução em Fases

1. **Fase 0 — Fundação & Infraestrutura (`estudemarxismo/cms`):**
   - Criar repositório privado `estudemarxismo/cms`, setup Monorepo/App (`web` + `api` + `shared`), ESLint, Vitest, Playwright.
   - Configurar `Dockerfile` + `docker-compose.yml` + serviço `cloudflared` + política do Cloudflare Access (`admin.estudemarxismo.com.br`).
   - Configurar GitHub App da organização `estudemarxismo` com permissão de leitura/escrita apenas em `estudemarxismo/site`.
2. **Fase 1 — Auth, SQLite & Motor Git/Zod:**
   - Middleware de verificação do JWT do Cloudflare Access + tabela de usuários/papéis (`escritor`, `revisor`, `webmaster`).
   - Clone local gerenciado de `estudemarxismo/site`, leitor de coleções atuais e sincronização automática dos schemas Zod.
   - Pipeline de publicação: geração de arquivo, validação (`Zod` + `astro check`), branch, commit e abertura de PR.
3. **Fase 2 — Editores de Conteúdo & Live Preview:**
   - Dashboard editorial (meus rascunhos, fila de revisão, publicados).
   - Editores completos para `textos`, `analises`, `glossario`, `trilhas` (com construtor de quiz) e `timeline`, mais upload/compressão de imagens.
4. **Fase 3 — Painel do Webmaster & Fluxo de Revisão:**
   - Editores estruturados de **cabeçalho** (`navigation.ts` / `SiteHeader`), **rodapé** (`SiteFooter`), categorias e FAQ.
   - Tela de revisão com diff visual, comentários internos no rascunho e aprovação com 1 clique.
5. **Fase 4 — Hardening, Backups & Go-Live:**
   - Backup automático diário do SQLite na VPS (ex.: snapshot local + envio criptografado para Cloudflare R2 gratuito).
   - Auditoria de segurança, testes E2E completos e treinamento com os guias já criados.

---

## 6. Pré-requisitos na VPS Oracle (para quando formos subir)
- Docker + Docker Compose instalados na VPS.
- Token do **Cloudflare Tunnel** criado em Zero Trust → Networks → Tunnels.
- **GitHub App** criado na organização `estudemarxismo` (ou Fine-grained PAT) para `estudemarxismo/site`.
