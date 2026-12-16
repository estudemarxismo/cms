import { existsSync } from 'node:fs';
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
 * Resolve os assets a partir de uma lista de nomes de arquivo (usado em conjunto com
 * `extractMediaFilenames` do conteúdo serializado). Mantido para testes/uso direto.
 */
export async function resolveMediaByFilenames(
  db: CmsDatabase,
  filenames: string[],
): Promise<PublishableMediaAsset[]> {
  const result: PublishableMediaAsset[] = [];
  for (const filename of filenames) {
    const entry = await db
      .select({ asset: mediaAssets, mime: mediaMimeTypes })
      .from(mediaAssets)
      .innerJoin(mediaMimeTypes, eq(mediaAssets.mimeType, mediaMimeTypes.mimeType))
      .where(eq(mediaAssets.filename, filename))
      .get();
    if (!entry) continue;
    const extension = resolveExtension(entry.asset.filename, entry.mime.defaultExtension);
    result.push({
      id: entry.asset.id,
      filename: entry.asset.filename,
      kind: entry.mime.kind,
      extension,
      sourcePath: entry.asset.storageKey,
      publicUrl: mediaPublicUrl(entry.asset.sha256, extension),
      publicRelativePath: mediaPublicRelativePath(entry.asset.sha256, extension),
    });
  }
  return result;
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
