import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { eq } from 'drizzle-orm';
import type { CmsDatabase } from '../db/client.js';
import { mediaAssets, mediaMimeTypes, revisionMedia } from '../db/schema.js';

/**
 * Etapa 0.9 (Issue #44) — Pipeline de mídia do publish.
 *
 * Decisão do dono (Pedro, 16/12/2026): os assets referenciados por uma revisão são
 * **commitados no próprio repositório do site** (versionados, CC BY-SA, zero
 * credencial nova). O CMS deixa de servir a imagem só em `/api/media/files/...`
 * (rota autenticada e efêmera) e passa a publicá-la em `public/media/` com
 * **nome endereçado por conteúdo** — `<sha256-12-hex>.<ext>` — que a Astro serve
 * estaticamente em `/media/<arquivo>`. R2/CDN fica documentado como evolução
 * futura (ver `docs/adr/adr-0005-hospedagem-de-midia.md`).
 */

/** Pasta, no worktree do site, onde os assets publicados são materializados. */
export const SITE_MEDIA_PUBLIC_DIR = 'public/media';

/** Prefixo de URL pública servida pela Astro (raiz de `public/`). */
export const SITE_MEDIA_PUBLIC_URL_PREFIX = '/media';

/** Tamanho (em caracteres hex) do prefixo de sha256 usado no nome do arquivo. */
export const SITE_MEDIA_SHA_PREFIX_LENGTH = 12;

/** Tipos de mídia que exigem dimensões (`widthPx`/`heightPx`) para publicar. */
const DIMENSION_REQUIRED_KINDS = new Set(['image', 'gif']);

/** `true` se o sha256 é hexadecimal válido. */
function isHexSha256(value: string): boolean {
  return /^[0-9a-f]{64}$/i.test(value);
}

/** Nome público canônico de um asset: `<sha256-12-hex>.<ext>`. */
export function mediaPublicFileName(sha256: string, extension: string): string {
  if (!isHexSha256(sha256)) {
    throw new Error(`sha256 inválido para nome público de mídia: "${sha256}".`);
  }
  const ext = extension.replace(/^\./, '').toLowerCase();
  return `${sha256.slice(0, SITE_MEDIA_SHA_PREFIX_LENGTH).toLowerCase()}.${ext}`;
}

/** URL pública (`/media/<arquivo>`) de um asset. */
export function mediaPublicUrl(sha256: string, extension: string): string {
  return `${SITE_MEDIA_PUBLIC_URL_PREFIX}/${mediaPublicFileName(sha256, extension)}`;
}

/** Caminho relativo (a partir da raiz do site) do arquivo publicado. */
export function mediaPublicRelativePath(sha256: string, extension: string): string {
  return `${SITE_MEDIA_PUBLIC_DIR}/${mediaPublicFileName(sha256, extension)}`;
}

/** Asset pronto para ser copiado para o worktree do site no publish. */
export interface PublishableMediaAsset {
  id: string;
  /** sha256 (hex, 64) do conteúdo — base do nome endereçado por conteúdo. */
  sha256: string;
  filename: string;
  kind: string;
  extension: string;
  /** Caminho absoluto no disco do CMS (origem da cópia). */
  sourcePath: string;
  /** URL pública servida pelo site (`/media/<arquivo>`). */
  publicUrl: string;
  /** Caminho relativo no repositório do site (`public/media/<arquivo>`). */
  publicRelativePath: string;
}

/**
 * Erro de validação do pipeline de mídia no publish. Carrega erros por campo no
 * mesmo formato do `ContentValidationError` para que a rota responda um payload
 * consistente (`fieldErrors`) e o editor possa exibir mensagens amigáveis.
 */
export class MediaPublishError extends Error {
  readonly fieldErrors: Record<string, string[]>;

  constructor(fieldErrors: Record<string, string[]>, message = 'Falha na validação da mídia a publicar.') {
    super(message);
    this.name = 'MediaPublishError';
    this.fieldErrors = fieldErrors;
  }
}

/** Extrai a extensão a partir do nome de arquivo armazenado, com fallback do MIME. */
function resolveExtension(filename: string, mimeDefaultExtension: string): string {
  const idx = filename.lastIndexOf('.');
  return (idx > 0 ? filename.slice(idx + 1) : mimeDefaultExtension).toLowerCase();
}

/**
 * Resolve os assets de mídia referenciados por uma revisão (`revision_media`),
 * validando as pré-condições do publish:
 *
 * 1. O arquivo físico precisa existir no armazenamento do CMS (senão não há o que copiar).
 * 2. Imagens/GIFs precisam ter `widthPx`/`heightPx` preenchidos (evita layout shift e
 *    quebra de `<img>` sem dimensões no site). A validação roda ANTES de tocar o Git.
 *
 * @throws MediaPublishError quando há asset sem dimensões ou arquivo ausente.
 */
export async function resolveRevisionMediaForPublish(
  db: CmsDatabase,
  revisionId: string,
): Promise<PublishableMediaAsset[]> {
  const rows = await db
    .select({ asset: mediaAssets, mime: mediaMimeTypes })
    .from(revisionMedia)
    .innerJoin(mediaAssets, eq(revisionMedia.mediaAssetId, mediaAssets.id))
    .innerJoin(mediaMimeTypes, eq(mediaAssets.mimeType, mediaMimeTypes.mimeType))
    .where(eq(revisionMedia.revisionId, revisionId))
    .all();

  const assets: PublishableMediaAsset[] = [];
  const seen = new Set<string>();
  const fieldErrors: Record<string, string[]> = {};

  for (const { asset, mime } of rows) {
    if (seen.has(asset.id)) continue;
    seen.add(asset.id);

    const extension = resolveExtension(asset.filename, mime.defaultExtension);

    if (DIMENSION_REQUIRED_KINDS.has(mime.kind)) {
      const hasDims =
        typeof asset.widthPx === 'number' &&
        asset.widthPx > 0 &&
        typeof asset.heightPx === 'number' &&
        asset.heightPx > 0;
      if (!hasDims) {
        const key = `${asset.id}.dimensions`;
        fieldErrors[key] = [
          `A mídia "${asset.originalName}" não possui largura/altura cadastradas (widthPx/heightPx). ` +
            'Informe as dimensões antes de publicar.',
        ];
        continue;
      }
    }

    if (!existsSync(asset.storageKey)) {
      const key = `${asset.id}.storage`;
      fieldErrors[key] = [
        `O arquivo da mídia "${asset.originalName}" não está disponível no armazenamento do CMS.`,
      ];
      continue;
    }

    assets.push({
      id: asset.id,
      sha256: asset.sha256,
      filename: asset.filename,
      kind: mime.kind,
      extension,
      sourcePath: asset.storageKey,
      publicUrl: mediaPublicUrl(asset.sha256, extension),
      publicRelativePath: mediaPublicRelativePath(asset.sha256, extension),
    });
  }

  if (Object.keys(fieldErrors).length > 0) {
    throw new MediaPublishError(fieldErrors);
  }

  return assets;
}

/**
 * Regex das referências internas de mídia inseridas pelo editor rico
 * (`/api/media/files/<filename>`). O nome do arquivo é restrito ao alfabeto
 * seguro usado no upload (`[a-z0-9._-]`, podendo vir percent-encoded), sem
 * engolir `)`, `'` ou `"` dos delimitadores do Markdown/YAML.
 */
const MEDIA_REFERENCE_RE = /\/api\/media\/files\/([A-Za-z0-9._~%!$&*+,;=:@-]+)/g;

/**
 * Reescreve as referências `/api/media/files/<filename>` do conteúdo serializado
 * (frontmatter + corpo MDX) para a URL pública do site (`/media/<sha256-12>.<ext>`).
 *
 * Sem esta reescrita, o arquivo copiado para `public/media/` ficaria órfão: o
 * site é estático e não possui a rota autenticada `/api/media/files/...`.
 */
export function rewriteMediaReferences(
  content: string,
  urlByFilename: Map<string, string>,
): string {
  if (urlByFilename.size === 0) return content;
  return content.replace(MEDIA_REFERENCE_RE, (match, rawName: string) => {
    let decoded = rawName;
    try {
      decoded = decodeURIComponent(rawName);
    } catch {
      // nome malformado: usa a forma bruta
    }
    return urlByFilename.get(decoded) ?? urlByFilename.get(rawName) ?? match;
  });
}

/** Mapa `filename -> publicUrl` para a reescrita das referências. */
export function buildMediaUrlMap(assets: PublishableMediaAsset[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const asset of assets) {
    map.set(asset.filename, asset.publicUrl);
    map.set(encodeURIComponent(asset.filename), asset.publicUrl);
  }
  return map;
}

// ---------------------------------------------------------------------------
// Etapa 6 (#47 parte A) — variantes de imagem (`webp`/`avif`) geradas com `sharp`
// ---------------------------------------------------------------------------

/**
 * Formatos de variante gerados **ao lado do original** (mesmo basename, outra
 * extensão), na ordem de preferência do `<picture>` do site: `avif` → `webp` →
 * original. O original permanece como fallback incondicional.
 */
export const IMAGE_VARIANT_FORMATS = ['avif', 'webp'] as const;

/** Formato de variante suportado. */
export type ImageVariantFormat = (typeof IMAGE_VARIANT_FORMATS)[number];

/**
 * Qualidade de codificação por formato (escala `sharp` 0–100, sem perdas
 * perceptível nas duas):
 *
 * - `avif` 60 — melhor razão compressão/qualidade, encode mais caro;
 * - `webp` 80 — encode rápido, ótimo suporte.
 *
 * Valores conservadores (evitam artefato em fotografia de página) alinhados à
 * nota de otimização do ADR-0005 §6.
 */
export const IMAGE_VARIANT_QUALITY: Record<ImageVariantFormat, number> = {
  avif: 60,
  webp: 80,
};

/**
 * Largura máxima (px) de uma variante. Imagens mais largas que isso são
 * **reduzidas** mantendo a proporção (`withoutEnlargement` evita ampliar as
 * menores — nunca há upscale).
 */
export const IMAGE_VARIANT_MAX_WIDTH_PX = 1600;

/** MIME canônico de cada variante (usado na resposta/auditoria e em testes). */
export const IMAGE_VARIANT_MIME: Record<ImageVariantFormat, string> = {
  avif: 'image/avif',
  webp: 'image/webp',
};

/** `kinds` de MIME elegíveis a variantes (GIF fica de fora: animação). */
const VARIANT_ELIGIBLE_KINDS = new Set(['image']);

/** Extensões de origem suportadas pelo gerador (`sharp` lê JPEG/PNG com segurança). */
const VARIANT_SOURCE_EXTENSIONS = new Set(['jpg', 'jpeg', 'png']);

/** Contrato mínimo de log usado pelo gerador (compatível com `Logger`). */
export interface MediaVariantLogger {
  warn(message: string, context?: Record<string, unknown>): void;
}

/** Variante de imagem gerada no staging do CMS, pronta para o commit. */
export interface MediaVariantFile {
  /** Asset de origem (o nome do arquivo é derivado do sha256 dele). */
  assetId: string;
  format: ImageVariantFormat;
  mimeType: string;
  /** Caminho absoluto no staging do CMS (origem da cópia para o worktree). */
  sourcePath: string;
  /** Caminho relativo no repositório do site (`public/media/<sha-12>.<fmt>`). */
  relativePath: string;
  /** URL pública servida pela Astro (`/media/<sha-12>.<fmt>`). */
  publicUrl: string;
  /** Largura da variante — igual à do original quando não houve downscale. */
  widthPx: number;
  /** Altura da variante — preserva a proporção do original. */
  heightPx: number;
  /** Tamanho do arquivo gerado, em bytes. */
  bytes: number;
}

/** Opções de {@link generateImageVariants}. */
export interface GenerateImageVariantsOptions {
  /** Diretório (staging, criado se ausente) onde as variantes são escritas. */
  outputDir: string;
  /** Logger para o caminho não-fatal (`warn`). Ausente → silencioso. */
  logger?: MediaVariantLogger;
}

/** Fábrica exportada por `sharp` (`import('sharp').default`) — ver {@link loadSharp}. */
type SharpFactory = typeof import('sharp').default;

/** Cache do import dinâmico: carrega `sharp` uma única vez por processo. */
let sharpModulePromise: Promise<SharpFactory | null> | undefined;

/**
 * Carrega o módulo nativo `sharp` sob demanda, **sem derrubar** o processo quando
 * o binário/libvips não estiver disponível na plataforma (ex.: imagem Docker sem
 * o prebuild correto): a falha vira `warn` e a geração de variantes é desligada.
 *
 * O resultado (módulo ou `null`) é memoizado — uma vez ausente, não há nova
 * tentativa de import a cada publish.
 *
 * @param logger Logger opcional para o `warn` do caminho de erro.
 * @returns Módulo `sharp` ou `null` quando indisponível.
 */
export async function loadSharp(logger?: MediaVariantLogger): Promise<SharpFactory | null> {
  sharpModulePromise ??= import('sharp')
    .then((mod) => mod.default)
    .catch((error: unknown) => {
      logger?.warn('media.sharp_unavailable', {
        reason: error instanceof Error ? error.message : String(error),
        hint: 'Variantes avif/webp desativadas; os originais seguem sendo publicados.',
      });
      return null;
    });
  return sharpModulePromise;
}

/** Reset do cache de `sharp` — **apenas para testes**. */
export function resetSharpCacheForTests(): void {
  sharpModulePromise = undefined;
}

/** `true` quando o asset é um JPEG/PNG elegível a variantes. */
function isVariantEligible(asset: PublishableMediaAsset): boolean {
  return (
    VARIANT_ELIGIBLE_KINDS.has(asset.kind) &&
    VARIANT_SOURCE_EXTENSIONS.has(asset.extension.toLowerCase())
  );
}

/**
 * Gera as variantes `avif`/`webp` de cada asset de imagem **ao lado do original**
 * (`public/media/<sha256-12>.<fmt>`) para o site renderizar `<picture>`.
 *
 * Regras:
 *
 * 1. **Originais preservados** — a variante é um arquivo adicional; o original
 *    continua publicado como fallback.
 * 2. **Sem upscale** — imagens com largura ≤ {@link IMAGE_VARIANT_MAX_WIDTH_PX}
 *    mantêm as dimensões; as maiores são reduzidas a 1600px de largura com a
 *    proporção preservada (`withoutEnlargement`).
 * 3. **Não-fatal** — qualquer falha (arquivo corrompido, formato não suportado,
 *    `sharp` indisponível) vira `warn` e aquele asset/variante é **pulado**; o
 *    publish segue com o original (nunca quebra por imagem).
 *
 * @param assets Assets resolvidos para o publish (`resolveRevisionMediaForPublish`).
 * @param options Diretório de staging e logger opcional.
 * @returns Variantes efetivamente geradas (pode ser vazio; nunca lança).
 * @example
 * ```ts
 * const variants = await generateImageVariants(assets, { outputDir: staging, logger });
 * // → [{ format: 'avif', publicUrl: '/media/ab12cd34ef56.avif', widthPx: 1200, … }]
 * ```
 */
export async function generateImageVariants(
  assets: PublishableMediaAsset[],
  options: GenerateImageVariantsOptions,
): Promise<MediaVariantFile[]> {
  const eligible = assets.filter(isVariantEligible);
  if (eligible.length === 0) return [];

  const sharp = await loadSharp(options.logger);
  if (!sharp) return [];

  mkdirSync(options.outputDir, { recursive: true });
  const variants: MediaVariantFile[] = [];

  for (const asset of eligible) {
    try {
      const pipeline = sharp(asset.sourcePath);
      const metadata = await pipeline.metadata();
      const width = metadata.width ?? 0;

      // Sem upscale: só reduz (largura > 1600) e sempre preservando a proporção.
      const resized =
        width > IMAGE_VARIANT_MAX_WIDTH_PX
          ? pipeline.resize({ width: IMAGE_VARIANT_MAX_WIDTH_PX, withoutEnlargement: true })
          : pipeline;

      for (const format of IMAGE_VARIANT_FORMATS) {
        try {
          const fileName = mediaPublicFileName(asset.sha256, format);
          const sourcePath = join(options.outputDir, fileName);
          const encoder =
            format === 'avif'
              ? resized.clone().avif({ quality: IMAGE_VARIANT_QUALITY.avif })
              : resized.clone().webp({ quality: IMAGE_VARIANT_QUALITY.webp });

          const info = await encoder.toFile(sourcePath);
          variants.push({
            assetId: asset.id,
            format,
            mimeType: IMAGE_VARIANT_MIME[format],
            sourcePath,
            relativePath: mediaPublicRelativePath(asset.sha256, format),
            publicUrl: mediaPublicUrl(asset.sha256, format),
            widthPx: info.width,
            heightPx: info.height,
            bytes: info.size,
          });
        } catch (error) {
          // Não-fatal por variante: o site só perde aquele `<source>`.
          options.logger?.warn('media.variant_failed', {
            assetId: asset.id,
            format,
            reason: error instanceof Error ? error.message : String(error),
          });
        }
      }
    } catch (error) {
      // Não-fatal por asset: segue com o original.
      options.logger?.warn('media.variant_skipped', {
        assetId: asset.id,
        reason: error instanceof Error ? error.message : String(error),
      });
    }
  }

  return variants;
}
