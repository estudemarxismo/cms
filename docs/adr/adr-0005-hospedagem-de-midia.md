# ADR-0005 — Hospedagem de mídia: assets commitados no repositório do site (R2/CDN como evolução)

- **Status:** Aprovado (16/12/2026 — decisão do dono)
- **Data:** 16/12/2026
- **Aprovação:** o dono (Pedro) decidiu em 16/12/2026, registrado no `clarify` do card Kanban `t_afd4981c`: *"assets commitados no repo do site (versionado, zero credencial nova, licença CC BY-SA aplica) — R2 fica como evolução futura documentada."*
- **Card Kanban:** `t_afd4981c` (tenant `estudemarxismo`)
- **Issues relacionadas:** CMS `#44` (Etapa 0.9 — esta decisão e pipeline), CMS `#16` (Etapa 4 — backup/hardening)
- **Autores:** `@be` (Back-end) — a partir da decisão do dono (16/12/2026)
- **Modelo de referência:** `adr-0004-dominio-webmaster-workflow-editorial.md` (convenção do `docs/adr/README.md`)

---

## 1. Contexto

O CMS armazena os uploads de mídia no **disco local da VPS** (`data/uploads/`, `media_assets.storage_key` absoluto) e os serve pela rota **autenticada** `GET /api/media/files/:filename`. O site público (`estudemarxismo/site`) é **100% estático** na Cloudflare Workers (Static Assets) e **não possui** essa rota — logo, um asset referenciado no conteúdo publicado (`/api/media/files/<arquivo>`) **não resolveria** em produção, e nada era copiado para o repositório do site no publish.

Fatos verificados:

| Fato | Evidência |
| :--- | :--- |
| `media_assets` tem `sha256`, `width_px`/`height_px`, `storage_key`, `storage_provider` e `public_url` (nullable) | `apps/api/src/db/schema.ts:135` |
| O editor insere mídia no corpo MDX como Markdown apontando para `/api/media/files/<filename>` | `apps/api/src/services/content-repository.ts:327` (`extractMediaFilenames`), `apps/web/src/components/RichMdxEditor.tsx:1058` |
| O site é estático, sem remark/rehype que reescreva `/api/media/files/...` | `estudemarxismo-site/astro.config.mjs`; `public/` sem `media/` |
| O enum de provedor já previa `git_public` e `cloudflare_r2` | `@estudemarxismo/shared` `MediaStorageProviderSchema` |

Restrições que condicionam a decisão:

1. **Organização de 1 pessoa / simplicidade operacional.** Adicionar R2/CDN agora cria uma credencial de nuvem nova, um passo de upload fora do fluxo Git e um ponto de falha externo — atrito desproporcional ao volume atual.
2. **Versionamento e licença.** O conteúdo é **CC BY-SA 4.0**; manter a mídia no repositório do site preserva a trilha de autoria/licença e o histórico imutável do que foi publicado.
3. **Zero credencial nova.** O CMS já tem permissão de escrita no `estudemarxismo/site` via GitHub App (mesmo motor de PR). Commitar a mídia **reutiliza** essa via.

---

## 2. Decisão

**Hospedar os assets publicados no próprio repositório do site, em `public/media/<sha256-12-hex>.<ext>` (nome endereçado por conteúdo), no mesmo commit/PR do conteúdo — e documentar R2/CDN como evolução futura, não agora.**

1. **Cópia no publish.** Ao abrir/atualizar o PR, o CMS copia para o worktree cada asset referenciado pela revisão (`revision_media`) para `public/media/<sha256-12>.<ext>`, num único commit com o arquivo de conteúdo (`apps/api/src/git/site-repo.ts` → `commitAndPushBranch({ assets })`).
2. **Nome endereçado por conteúdo.** O nome do arquivo é o **prefixo de 12 hex do sha256** + extensão. Mesmo conteúdo ⇒ **mesmo arquivo** (dedupe natural e idempotente; recópia só quando o caminho de destino ainda não existe).
3. **CIDR de URL.** A Astro serve `public/` na raiz; logo a URL pública é **`/media/<sha256-12>.<ext>`**, gravada em `media_assets.public_url` (e `storage_provider = 'git_public'`) no publish.
4. **Reescrita das referências.** As referências internas `/api/media/files/<filename>` (frontmatter + corpo MDX) são reescritas para `/media/<sha256-12>.<ext>` antes do commit — sem isso o arquivo copiado ficaria órfão.
5. **Dimensões obrigatórias.** Imagens/GIFs precisam ter `widthPx`/`heightPx`; a ausência vira **erro claro no publish** (`400 MEDIA_VALIDATION_ERROR`), evitando `<img>` sem dimensões (CLS) no site.
6. **R2/CDN = evolução.** Documentada como opção futura (ver §6); sem ação nesta etapa.

> **Resumo:** mídia publicada = arquivo no repositório do site, nome por conteúdo, um commit, uma URL `/media/...`; R2 fica para quando o volume/entrega exigir.

---

## 3. Alternativas consideradas

| Alternativa | Por que foi descartada |
| :--- | :--- |
| **Cloudflare R2 / CDN desde já** | **Adiada (não rejeitada por completo).** Exige credencial de nuvem nova, upload fora do Git e um ponto de falha externo; atrito desproporcional ao volume atual. Fica como evolução documentada (§6). |
| **Servir a mídia pela API do CMS (`/api/media/files/...`) em produção** | **Rejeitada.** O site é estático e o domínio público não expõe a API autenticada; além disso acoplaria a disponibilidade do site à VPS do CMS. |
| **Nome por slug/`data`-hash aleatório (padrão antigo de upload)** | **Rejeitada.** Não deduplica (dois uploads idênticos → dois arquivos) nem é idempotente; o nome por conteúdo resolve ambos de graça. |
| **Terceiro provedor (S3/GCS/Imgix) já** | **Rejeitada (YAGNI).** Mesmas desvantagens do R2, com mais complexidade e custo antes de haver demanda. |
| **`git_public` só como flag no banco, sem cópia real** | **Rejeitada.** Não publica nada — o `public_url` apontaria para arquivo inexistente no site. |

---

## 4. Consequências

### 4.1. Consequências técnicas

| Área | Consequência |
| :--- | :--- |
| **Motor Git** (`site-repo.ts`) | `commitAndPushBranch` aceita `assets: { relativePath, sourcePath }[]`, copia para o worktree e faz `git add` de todos os caminhos num só commit. |
| **Service de mídia** (`media-publish.ts`) | Resolve `revision_media` → assets; valida dimensões e existência do arquivo; calcula nome/URL; reescreve referências. |
| **Rota de publish** (`routes/publish.ts`) | Resolve e valida a mídia **antes** de tocar o Git; grava `public_url`/`storage_provider='git_public'` na transação (`withTransaction`); audita `media.published`. |
| **Rota de mídia** (`routes/media.ts`) | Aceita `widthPx`/`heightPx` opcionais no upload, validando o formato; o **publish** é o gate autoritativo das dimensões. |
| **Banco** | Nenhuma tabela nova — usa colunas já existentes (`public_url`, `storage_provider`, `width_px`, `height_px`, `sha256`). |

### 4.2. Consequências gerais

- **Positivas:** mídia publicada é versionada (histórico Git), herda a licença CC BY-SA do repositório, deduplica por conteúdo, e não introduz credencial/serviço novo.
- **Negativas / custos:** o repositório do site cresce (binários no Git); imagens são servidas no tamanho original (sem compressão/resize → ver §5).
- **Neutras / a observar:** formato original é preservado (JPG→JPG, PNG→PNG); `gif` é tratado como imagem (dimensões obrigatórias); áudio/vídeo/documentos são copiados sem exigir dimensões.

---

## 5. Riscos e mitigações

| # | Risco | Prob. | Impacto | Mitigação |
| :--- | :--- | :--- | :--- | :--- |
| R1 | Imagem sem `widthPx`/`heightPx` quebra o layout do site | média | médio | Publish rejeita com `400 MEDIA_VALIDATION_ERROR` (gate autoritativo) |
| R2 | Binários inflarem o repositório do site | média | médio | Dedupe por sha256; política de tamanho já limita uploads por tipo; R2 é a válvula de escape (§6) |
| R3 | Asserção de que o arquivo existe mas storage ausente | baixa | alto | `resolveRevisionMediaForPublish` valida `existsSync(storage_key)` antes do commit |
| R4 | Referência reescrita corromper o MDX/frontmatter | baixa | médio | Reescrita restrita ao padrão `/api/media/files/<nome-seguro>`; testes cobrem a URL final |
| R5 | Divergência DB ↔ arquivo no repo | baixa | médio | Cópia, commit e gravação de `public_url` ocorrem no mesmo fluxo; gravação de banco na transação |

---

## 6. Otimização de imagens (avaliar, não implementar nesta etapa)

> Nota: o `docs/arquitetura-cms.md` (§Stack) já previa, de forma aspiracional, `sharp` → `.webp`/`.avif` antes do commit. **Isso não é implementado agora** — este ADR registra o estado.

- **O que muda se adotado:** no `commitAndPushBinary` do motor Git, após copiar o original, gerar variantes otimizadas (`.webp`/`.avif`) e/ou redimensionar para larguras de uso; o `public_url` passaria a apontar para a variante e o conteúdo usaria `<picture>`/`srcset`.
- **Custo:** dependência nativa (`sharp`, com binários por plataforma) no container do CMS; CPU/tempo por publish; mais complexidade no dedupe (nome derivado do conteúdo **gerado**, não do original).
- **Quando vale:** quando o peso/entrega de imagem virar gargalo real (Lighthouse/LCP piorando, orçamento de bytes estourando) ou o repositório crescer a ponto de incomodar.
- **Alternativa mais barata (avaliar depois):** empurrar o trabalho para o edge/build do site (ex.: transformação de imagem no pipeline do Astro/Cloudflare) em vez do CMS.

---

## 7. Plano de execução

1. **Agora (Etapa 0.9 / #44):** cópia no publish + `public_url` + dedupe + dimensões obrigatórias + reescrita de referências + testes (`apps/api/tests/media-publish.test.ts`). *(este card)*
2. **Futuro (R2/CDN):** quando o volume/entrega exigir, um **novo ADR** revoga/estende este e implementa o provedor `cloudflare_r2` (upload na VPS + URL de CDN), reusando o mesmo `media-publish` como ponto de extensão por provedor.
3. **Futuro (otimização de imagem):** conforme §6, reavaliado quando houver gargalo mensurável.

---

## 8. Decisões do dono

- **Decisão tomada (Pedro, 16/12/2026, registro no `clarify` do card `t_afd4981c`):** assets commitados no repositório do site agora; R2/CDN como evolução futura documentada.
- **Status deste ADR ajustado para `Aprovado (16/12/2026 — decisão do dono)`** com base nessa decisão.
- **Commit/push:** feito no card do `@pm` (guardrail: nada é commitado sem aval/etapa do dono).

---

## 9. Nota de status (pós-implementação — 16/12/2026)

> Nota de rodapé, **sem alterar a decisão acima** (ADR aprovado é imutável). O item que o §6 deixou como *"avaliar, não implementar nesta etapa"* foi **implementado** no card `t_5677c105` (issue CMS `#47` parte A), em conjunto com a parte B do `site` (que já renderiza `<picture>` avif→webp→original).

- As variantes `.avif`/`.webp` passam a ser geradas **no publish** com `sharp` (pin exato `0.35.6`), ao lado do original, num staging temporário copiado ao worktree no mesmo commit.
- Qualidade `avif` 60 / `webp` 80, teto de **1600px** de largura **sem upscale**, apenas imagens `jpg/jpeg/png` (GIF fora), e **não-fatal**: falha do `sharp` loga `warn` e o publish segue com o original.
- A decisão em si (mídia commitada no repo do site; R2/CDN como evolução) **permanece** — este ADR não é superseded. A decisão de **qualidade/limites/não-fatalidade** está registrada no [ADR-0008](./adr-0008-variantes-de-imagem-sharp.md).
- Código: `apps/api/src/services/media-publish.ts` (`generateImageVariants`, `loadSharp`), `apps/api/src/routes/publish.ts`.
