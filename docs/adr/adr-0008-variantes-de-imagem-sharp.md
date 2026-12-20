# ADR-0008 — Variantes de imagem `avif`/`webp` geradas com `sharp` no publish (não-fatal, sem upscale)

- **Status:** Aceito (20/12/2026)
- **Data:** 16/12/2026
- **Aprovação:** PO (Pedro) — ratificação em bloco do plano v2 (decisões D2–D11, 20/12/2026); card Kanban `t_81230f51`. Implementação já pré-aprovada no card `t_5677c105`.
- **Evidência (implementado):** `apps/api/src/services/media-publish.ts:356` (`generateImageVariants`), teto `IMAGE_VARIANT_MAX_WIDTH_PX` em `:242`.
- **Card Kanban:** `t_5677c105` (tenant `estudemarxismo`)
- **Issues relacionadas:** CMS `#47` (parte A — geração das variantes), site `#47` (parte B — `<picture>` avif→webp→original, commit `ff8b7f5`)
- **Autores:** `@be` (Back-end)
- **Modelo de referência:** `adr-0005-hospedagem-de-midia.md` §6 (nota de evolução que este ADR implementa)

---

## 1. Contexto

O [ADR-0005](./adr-0005-hospedagem-de-midia.md) decidiu publicar a mídia **commitada no repositório do site** (`public/media/<sha256-12>.<ext>`), deixando a **otimização de imagem** (`sharp` → `.webp`/`.avif`) explicitamente para depois (§6): *"avaliar, não implementar nesta etapa"*.

Fatos que mudaram o estado:

| Fato | Evidência |
| :--- | :--- |
| O site **já sabe** renderizar `<picture>` com as variantes ao lado do basename (`avif` → `webp` → original) | parte B da issue `#47` (site, commit `ff8b7f5`-era) |
| O publish já copia os assets para o worktree num único commit | `apps/api/src/routes/publish.ts` (`commitAndPushBranch({ assets })`) |
| As dimensões das imagens já são obrigatórias e persistidas | `apps/api/src/services/media-publish.ts` (`DIMENSION_REQUIRED_KINDS`), `media_assets.width_px/height_px` (#44) |
| O container do CMS é Alpine | `Dockerfile` (`FROM node:24-alpine`) |
| `sharp` publica **prebuilds musl** por plataforma como dependências opcionais | `package-lock.json` (`@img/sharp-linuxmusl-x64`, `@img/sharp-libvips-linuxmusl-x64`) |

O que estava em jogo: gerar as variantes no CMS (custo de CPU por publish, dependência nativa) **ou** empurrar a transformação para o build do site; e escolher a **qualidade** e o **teto de dimensão** sem degradar fotografia nem inflar o repositório.

---

## 2. Decisão

**Gerar, no publish do CMS, uma variante `.avif` e uma `.webp` de cada imagem publicada (JPEG/PNG), ao lado do original e com o mesmo basename; o original permanece como fallback. A geração é não-fatal e nunca faz upscale.**

1. **Onde roda.** `apps/api/src/services/media-publish.ts` (`generateImageVariants`), chamado por `routes/publish.ts` **antes** do `commitAndPushBranch`. As variantes são escritas num **staging temporário** do CMS (`mkdtemp` em `os.tmpdir()`), copiadas ao worktree junto dos originais e descartadas num `finally` — o staging nunca sobrevive ao publish.
2. **Nomes e URLs.** Mesmo nome endereçado por conteúdo do ADR-0005, só muda a extensão: `public/media/<sha256-12>.avif` e `.webp` → URLs `/media/<sha256-12>.avif` e `.webp`. O original (`/media/<sha256-12>.<ext>`) **continua** publicado — o `<picture>` do site cai nele quando o navegador não suporta AVIF/WebP.
3. **Qualidade (escala `sharp` 0–100).** `avif` **60** · `webp` **80** (`IMAGE_VARIANT_QUALITY`). Conservador de propósito: prioriza fidelidade de fotografia de página sobre o menor byte possível.
4. **Sem upscale / teto de 1600px.** Imagens com largura ≤ `IMAGE_VARIANT_MAX_WIDTH_PX` (**1600**) mantêm as dimensões; acima disso, a variante é reduzida a **1600px de largura preservando a proporção** (`withoutEnlargement: true` — nada é ampliado).
5. **Elegibilidade.** Apenas `kind = image` com extensão de origem `jpg`/`jpeg`/`png`. **GIF fica de fora** (animação: recodificar mudaria o conteúdo percebido) e áudio/vídeo/documento não geram variantes.
6. **Não-fatal (regra dura).** Falha em **um** asset/variante nunca quebra o publish: `warn` estruturado (`media.variant_skipped`, `media.variant_failed`, `media.sharp_unavailable`) e o publish segue com o original. `sharp` é carregado por **import dinâmico memoizado**: se o binding nativo/libvips não carregar na plataforma, a geração é desligada **com log claro** em vez de derrubar o boot/processo.
7. **Rastreio.** As dimensões/bytes das variantes vão no **log** (`media.variants_generated`), no **audit log** (`media.published.variants`) e na **resposta** do publish (`variants[]`).
8. **Dependência.** `sharp` passa a ser dependência **de produção** da API, com **pin exato** (`sharp: "0.35.6"`, `save-exact=true`).

> **Resumo:** cada imagem publicada vira 3 arquivos (original + avif + webp) no mesmo commit/PR; qualidades 60/80, teto de 1600px sem upscale, e qualquer problema com `sharp` degrada para "só o original".

---

## 3. Alternativas consideradas

| Alternativa | Por que foi descartada |
| :--- | :--- |
| **Não gerar variantes no CMS** (deixar só o `<picture>` do site à espera) | As variantes nunca apareceriam: o site é estático e não transforma imagem em runtime. Seria manter a nota do ADR-0005 §6 como dívida permanente. |
| **Transformar no build do site / edge (Cloudflare)** | Continua em avaliação como evolução (§6 do ADR-0005), mas exigiria o mesmo decode/encode no CI do site **ou** recurso pago de Image Resizing; o CMS já tem os arquivos, o `sharp` e o ponto de extensão (`media-publish`). |
| **`public_url` apontar para a variante** (substituindo o original) | Quebraria o fallback: navegador sem AVIF/WebP não teria o que renderizar. O original precisa sobreviver no mesmo diretório. |
| **Só `webp`** (sem `avif`) | Perde o melhor formato: o site já foi construído com `<picture>` avif→webp→original; gerar apenas um deles ignoraria a parte B da issue. |
| **Qualidade alta (avif 80 / webp 90)** | Bytes maiores por quase nenhum ganho visual; o alvo é entrega de página, não arquivo de impressão. |
| **Reduzir sempre para 1600px (mesmo imagens menores)** | Upscale implícito / reamostragem desnecessária: pioraria a qualidade das imagens pequenas. Daí `withoutEnlargement`. |
| **Falha do `sharp` abortar o publish** | Imagem não é conteúdo editorial: um bug de encoder não pode impedir a publicação de um texto. Regra: degrada, loga e segue. |

---

## 4. Consequências

### 4.1. Consequências técnicas

| Área | Consequência |
| :--- | :--- |
| **Service de mídia** (`media-publish.ts`) | Novo módulo exportado: `generateImageVariants`, `loadSharp`, constantes `IMAGE_VARIANT_FORMATS`/`IMAGE_VARIANT_QUALITY`/`IMAGE_VARIANT_MAX_WIDTH_PX`/`IMAGE_VARIANT_MIME`. `PublishableMediaAsset` ganha `sha256` (base do nome da variante). |
| **Rota de publish** (`routes/publish.ts`) | Gera as variantes num staging temporário, copia ao worktree junto dos originais, limpa o staging no `finally`; loga `media.variants_generated`; audita e responde `variants[]`. Ganha `logger` injetável. |
| **Motor Git** (`site-repo.ts`) | **Nenhuma mudança**: as variantes entram pelo mesmo `assets: { relativePath, sourcePath }[]` (dedupe/idempotência preservados). |
| **Banco** | **Nenhuma migração**: as variantes não têm linha em `media_assets` (são arquivos derivados do asset original). |
| **Build/Docker** | `sharp` traz prebuilds musl no `package-lock.json` → o `Dockerfile` (Alpine) **não muda** e não exige libvips do sistema. |
| **Testes** | Fixtures de imagem **reais** em `apps/api/tests/fixtures/` (`tiny.png` 40×30, `tiny.jpg` 48×36) + suíte nova (`media-variants.test.ts`, `media-variants-sharp-unavailable.test.ts`) e caso de publish end-to-end no `media-publish.test.ts`. |

### 4.2. Consequências gerais

- **Positivas:** entrega de imagem dramaticamente menor para navegadores modernos (com fallback real), repositório do site só cresce com arquivos que serão baixados, zero credencial/serviço novo, e `webp`/`avif` nascem versionados no mesmo PR do conteúdo.
- **Negativas / custos:** CPU/tempo por publish (encode AVIF é o mais caro) e imagem nativa adicional na cadeia de build — mitigados pelo caráter não-fatal e pelo teto de 1600px.
- **Neutras / a observar:** o dedupe continua por **original** (mesmo sha256 ⇒ mesmos 3 arquivos); o repositório cresce ~3 arquivos por imagem, mas o total de bytes costuma cair por causa da compressão.

---

## 5. Riscos e mitigações

| # | Risco | Prob. | Impacto | Mitigação |
| :--- | :--- | :--- | :--- | :--- |
| R1 | `sharp` não carrega na plataforma (binding/libvips) e derruba o publish | baixa | alto | Import **dinâmico** memoizado + `warn media.sharp_unavailable`: a geração é desligada e os originais seguem publicando |
| R2 | Encoder falha num asset/num formato e perde o publish | média | alto | `try/catch` por asset e por variante → `warn` e segue; o original está sempre no commit |
| R3 | Upscale/reamostragem degradando imagens pequenas | média | médio | `withoutEnlargement: true` + teste dedicado (2000×1000 → 1600×800; 40×30 → 40×30) |
| R4 | Variante sem as dimensões corretas → CLS no site | baixa | médio | Dimensões vêm do `sharp` (`info.width/height`), são logadas/auditadas e o site reusa `widthPx`/`heightPx` do original |
| R5 | Staging temporário vazando em disco | baixa | baixo | `mkdtemp` por publish + `rmSync` no `finally` (inclusive nos caminhos de erro) |
| R6 | Reencode de GIF animado perdendo animação | baixa | médio | GIF **não é elegível** (apenas `kind = image` com `jpg/jpeg/png`) |
| R7 | `npm ci` no Alpine não baixar o prebuild musl | baixa | alto | Confirmado `@img/sharp-linuxmusl-x64` + `@img/sharp-libvips-linuxmusl-x64` no `package-lock.json`; validar no primeiro build do deploy |

---

## 6. Plano de execução

1. **Agora (card `t_5677c105` / parte A):** gerador + staging + integração no publish + testes + docs + CHANGELOG. *(este ADR)*
2. **Validação manual:** publish de um rascunho com imagem real e conferência dos 3 arquivos no PR do `site` (`public/media/<sha>.png|webp|avif`) + render do `<picture>` no preview.
3. **Futuro:** rever qualidades/teto quando houver números reais de LCP/bytes; R2/CDN continua como evolução do ADR-0005 §6.

---

## 7. Decisões do dono

- **Pré-aprovação (Pedro, card `t_5677c105`):** implementar as variantes `avif`/`webp` no publish, com `sharp` pinado, **não-fatal** e sem upscale — *"Pedro pré-aprovou — commit/push em card do @pm (NÃO commitar)"*.
- **Pendente:** validação manual + aprovação formal deste ADR (ajustar `Status` para `Aprovado (DD/MM/AAAA)`).
