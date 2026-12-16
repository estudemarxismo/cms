import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { desc, eq, inArray, isNotNull, isNull } from 'drizzle-orm';
import { Hono } from 'hono';
import {
  detectMediaDescriptor,
  formatFileSize,
  MediaKindSchema,
  type MediaAsset,
  type MediaKind,
  type MediaStorageProvider,
} from '@estudemarxismo/shared';
import { recordAuditLog, type CmsDatabase } from '../db/client.js';
import {
  mediaAssets,
  mediaMimeTypes,
  pageRevisionMedia,
  revisionMedia,
  type MediaAssetRow,
  type MediaMimeTypeRow,
} from '../db/schema.js';
import { generateUuidV7 } from '../db/uuid.js';
import type { AppEnv } from '../types.js';

const SAFE_FILENAME_RE = /^[a-z0-9][a-z0-9._-]{0,180}$/i;

function slugifyFilenameBase(rawName: string): string {
  const withoutExt = rawName.replace(/\.[^.]+$/, '');
  const slug = withoutExt
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return slug || 'arquivo';
}

function extractExtension(filename: string, fallback: string): string {
  const idx = filename.lastIndexOf('.');
  return idx > 0 ? filename.slice(idx + 1).toLowerCase() : fallback;
}

function serializeAsset(
  row: MediaAssetRow,
  mime: MediaMimeTypeRow,
  usageCount = 0,
): MediaAsset {
  return {
    id: row.id,
    sha256: row.sha256,
    filename: row.filename,
    originalName: row.originalName,
    mimeType: row.mimeType,
    extension: extractExtension(row.filename, mime.defaultExtension),
    kind: mime.kind as MediaKind,
    sizeBytes: row.sizeBytes,
    altText: row.defaultAltText,
    url: row.publicUrl ?? `/api/media/files/${encodeURIComponent(row.filename)}`,
    storageProvider: row.storageProvider as MediaStorageProvider,
    publicUrl: row.publicUrl,
    usageCount,
    uploadedBy: row.uploadedBy,
    deletedAt: row.deletedAt ?? null,
    deletedBy: row.deletedBy ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

async function computeUsageCounts(db: CmsDatabase, assetIds: string[]): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  if (assetIds.length === 0) return counts;

  const [revRefs, pageRefs] = await Promise.all([
    db
      .select({ mediaAssetId: revisionMedia.mediaAssetId })
      .from(revisionMedia)
      .where(inArray(revisionMedia.mediaAssetId, assetIds))
      .all(),
    db
      .select({ mediaAssetId: pageRevisionMedia.mediaAssetId })
      .from(pageRevisionMedia)
      .where(inArray(pageRevisionMedia.mediaAssetId, assetIds))
      .all(),
  ]);

  for (const r of [...revRefs, ...pageRefs]) {
    counts.set(r.mediaAssetId, (counts.get(r.mediaAssetId) ?? 0) + 1);
  }
  return counts;
}

/**
 * Router de mídia montado em `/api/media` (autenticado).
 *
 * Rotas: `GET /` (lista), `POST /` (upload multipart), `GET /files/:filename`,
 * `DELETE /:id` (soft delete), `POST /:id/restore`. Assets deduplicados por `sha256`.
 *
 * @param db Banco do CMS.
 * @param mediaDir Diretório onde os arquivos são gravados.
 * @returns Hono router de assets de mídia.
 * @example
 * ```http
 * GET  /api/media                   → 200 { "assets": [ { "id": "…", "kind": "image" } ] }
 * POST /api/media (multipart file)  → 201 { "asset": { "sha256": "…", "url": "/api/media/files/…" } }
 * ```
 */
export function createMediaRouter(db: CmsDatabase, mediaDir: string) {
  const router = new Hono<AppEnv>();
  const resolvedDir = resolve(mediaDir);

  router.get('/', async (c) => {
    const kindParam = c.req.query('kind');
    const q = c.req.query('q')?.trim().toLowerCase() ?? '';
    const onlyDeleted = c.req.query('onlyDeleted') === 'true';
    const includeDeleted = c.req.query('includeDeleted') === 'true';

    const baseQuery = db
      .select({ asset: mediaAssets, mime: mediaMimeTypes })
      .from(mediaAssets)
      .innerJoin(mediaMimeTypes, eq(mediaAssets.mimeType, mediaMimeTypes.mimeType));

    const rows = onlyDeleted
      ? await baseQuery
          .where(isNotNull(mediaAssets.deletedAt))
          .orderBy(desc(mediaAssets.deletedAt))
          .all()
      : includeDeleted
        ? await baseQuery.orderBy(desc(mediaAssets.createdAt)).all()
        : await baseQuery
            .where(isNull(mediaAssets.deletedAt))
            .orderBy(desc(mediaAssets.createdAt))
            .all();

    const usageMap = await computeUsageCounts(
      db,
      rows.map((r) => r.asset.id),
    );

    let assets = rows.map((entry) =>
      serializeAsset(entry.asset, entry.mime, usageMap.get(entry.asset.id) ?? 0),
    );

    if (kindParam && kindParam !== 'all') {
      const parsedKind = MediaKindSchema.safeParse(kindParam);
      if (parsedKind.success) {
        assets = assets.filter((item) => item.kind === parsedKind.data);
      }
    }

    if (q) {
      assets = assets.filter(
        (item) =>
          item.originalName.toLowerCase().includes(q) ||
          item.filename.toLowerCase().includes(q) ||
          item.altText.toLowerCase().includes(q) ||
          item.extension.toLowerCase().includes(q),
      );
    }

    return c.json({ assets });
  });

  router.post('/', async (c) => {
    const user = c.get('user');

    let body: Record<string, string | File | (string | File)[]>;
    try {
      body = await c.req.parseBody();
    } catch {
      return c.json(
        { error: 'INVALID_MULTIPART', message: 'Envie o arquivo usando multipart/form-data.' },
        400,
      );
    }

    const rawFile = Array.isArray(body.file) ? body.file[0] : body.file;
    if (!rawFile || typeof rawFile === 'string' || typeof rawFile.arrayBuffer !== 'function') {
      return c.json(
        { error: 'MISSING_FILE', message: 'Nenhum arquivo foi enviado no campo "file".' },
        400,
      );
    }

    const originalName = rawFile.name || 'arquivo';
    const descriptor = detectMediaDescriptor(originalName, rawFile.type);
    if (!descriptor) {
      return c.json(
        {
          error: 'UNSUPPORTED_MEDIA_TYPE',
          message:
            'Formato de arquivo não permitido. Use imagens (JPG, PNG, WebP, AVIF), GIF, áudio (MP3, OGG, WAV, M4A), vídeo (MP4, WebM, MOV) ou documentos (PDF, PPT/PPTX, DOC/DOCX, XLS/XLSX, ODT, EPUB, ZIP).',
        },
        400,
      );
    }

    const arrayBuffer = await rawFile.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    if (buffer.byteLength === 0) {
      return c.json({ error: 'EMPTY_FILE', message: 'O arquivo enviado está vazio.' }, 400);
    }

    if (buffer.byteLength > descriptor.maxBytes) {
      return c.json(
        {
          error: 'FILE_TOO_LARGE',
          message: `Arquivo excede o limite de ${formatFileSize(descriptor.maxBytes)} para este tipo de mídia.`,
        },
        413,
      );
    }

    const altRaw = Array.isArray(body.altText) ? body.altText[0] : body.altText;
    const altText = typeof altRaw === 'string' ? altRaw.trim().slice(0, 300) : '';

    // Etapa 0.9 (#44) — Dimensões (opcionais no upload, validadas quando informadas).
    // Imagens/GIFs sem dimensões são aceitas aqui, mas o PUBLISH as exige
    // (`resolveRevisionMediaForPublish` → 400 MEDIA_VALIDATION_ERROR), evitando
    // `<img>` sem width/height no site. O gate autoritativo é o publish.
    const readDimension = (raw: string | File | (string | File)[] | undefined): number | null | 'invalid' => {
      const value = Array.isArray(raw) ? raw[0] : raw;
      if (typeof value !== 'string' || value.trim() === '') return null;
      const parsed = Number(value);
      if (!Number.isInteger(parsed) || parsed <= 0) return 'invalid';
      return parsed;
    };
    const widthPx = readDimension(body.widthPx);
    const heightPx = readDimension(body.heightPx);
    if (widthPx === 'invalid' || heightPx === 'invalid') {
      return c.json(
        {
          error: 'INVALID_DIMENSIONS',
          message: 'As dimensões da imagem (widthPx/heightPx) devem ser números inteiros positivos.',
        },
        400,
      );
    }
    if ((widthPx === null) !== (heightPx === null)) {
      return c.json(
        {
          error: 'INVALID_DIMENSIONS',
          message: 'Informe largura e altura juntas (widthPx e heightPx).',
        },
        400,
      );
    }

    const now = new Date();
    const nowIso = now.toISOString();
    const datePrefix = nowIso.slice(0, 10);
    const shortHash = randomBytes(4).toString('hex');
    const storedFilename = `${datePrefix}-${slugifyFilenameBase(originalName)}-${shortHash}.${descriptor.extension}`;
    const sha256 = createHash('sha256').update(buffer).digest('hex');

    mkdirSync(resolvedDir, { recursive: true });
    const fullPath = resolve(join(resolvedDir, storedFilename));
    if (!fullPath.startsWith(resolvedDir)) {
      return c.json({ error: 'INVALID_PATH', message: 'Caminho de arquivo inválido.' }, 400);
    }

    await writeFile(fullPath, buffer);

    // Garante existência do MIME no catálogo 3FN
    let mimeRow = await db
      .select()
      .from(mediaMimeTypes)
      .where(eq(mediaMimeTypes.mimeType, descriptor.mimeType))
      .get();
    if (!mimeRow) {
      await db
        .insert(mediaMimeTypes)
        .values({
          mimeType: descriptor.mimeType,
          kind: descriptor.kind,
          defaultExtension: descriptor.extension,
          maxSizeBytes: descriptor.maxBytes,
          isActive: true,
        })
        .run();
      mimeRow = (await db
        .select()
        .from(mediaMimeTypes)
        .where(eq(mediaMimeTypes.mimeType, descriptor.mimeType))
        .get())!;
    }

    const row: MediaAssetRow = {
      id: generateUuidV7(),
      sha256,
      filename: storedFilename,
      originalName,
      mimeType: descriptor.mimeType,
      sizeBytes: buffer.byteLength,
      widthPx,
      heightPx,
      durationSec: null,
      defaultAltText: altText,
      storageProvider: 'local',
      storageKey: fullPath,
      publicUrl: null,
      uploadedBy: user.id,
      deletedAt: null,
      deletedBy: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    await db.insert(mediaAssets).values(row).run();
    await recordAuditLog(db, {
      actorId: user.id,
      actorEmail: user.email,
      action: 'media.upload',
      entityType: 'media_asset',
      entityId: row.id,
      metadata: {
        filename: row.filename,
        kind: mimeRow.kind,
        sizeBytes: row.sizeBytes,
        sha256,
      },
    });

    return c.json({ asset: serializeAsset(row, mimeRow, 0) }, 201);
  });

  router.get('/files/:filename', async (c) => {
    const filename = c.req.param('filename');
    if (!SAFE_FILENAME_RE.test(filename)) {
      return c.json({ error: 'INVALID_FILENAME', message: 'Nome de arquivo inválido.' }, 400);
    }

    const entry = await db
      .select({ asset: mediaAssets, mime: mediaMimeTypes })
      .from(mediaAssets)
      .innerJoin(mediaMimeTypes, eq(mediaAssets.mimeType, mediaMimeTypes.mimeType))
      .where(eq(mediaAssets.filename, filename))
      .get();

    if (!entry || entry.asset.deletedAt) {
      return c.json({ error: 'NOT_FOUND', message: 'Arquivo não encontrado.' }, 404);
    }

    const targetPath = resolve(entry.asset.storageKey);
    if (!targetPath.startsWith(resolvedDir) || !existsSync(targetPath)) {
      return c.json({ error: 'FILE_MISSING', message: 'Arquivo indisponível no armazenamento.' }, 404);
    }

    const content = await readFile(targetPath);
    const forceDownload = c.req.query('download') === '1' || entry.mime.kind === 'document';
    const safeDownloadName = entry.asset.originalName.replace(/["\\\r\n]/g, '_');

    return new Response(content, {
      status: 200,
      headers: {
        'Content-Type': entry.asset.mimeType,
        'Content-Length': String(content.byteLength),
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'private, max-age=3600',
        'Content-Disposition': `${forceDownload ? 'attachment' : 'inline'}; filename="${safeDownloadName}"`,
      },
    });
  });

  router.delete('/:id', async (c) => {
    const user = c.get('user');
    const id = c.req.param('id');

    const existing = await db.select().from(mediaAssets).where(eq(mediaAssets.id, id)).get();
    if (!existing || existing.deletedAt) {
      return c.json({ error: 'NOT_FOUND', message: 'Arquivo não encontrado.' }, 404);
    }

    const canDelete =
      existing.uploadedBy === user.id || user.role === 'revisor' || user.role === 'webmaster';
    if (!canDelete) {
      return c.json(
        { error: 'FORBIDDEN', message: 'Você só pode excluir arquivos enviados por você.' },
        403,
      );
    }

    // Soft Delete obrigatório: preserva arquivo físico no disco e registro no SQLite
    const now = new Date().toISOString();
    await db
      .update(mediaAssets)
      .set({
        deletedAt: now,
        deletedBy: user.id,
        updatedAt: now,
      })
      .where(eq(mediaAssets.id, id))
      .run();

    await recordAuditLog(db, {
      actorId: user.id,
      actorEmail: user.email,
      action: 'media.delete',
      entityType: 'media_asset',
      entityId: id,
      metadata: { filename: existing.filename, softDelete: true, deletedAt: now },
    });

    return c.json({ deleted: true, softDeleted: true, id, deletedAt: now });
  });

  router.post('/:id/restore', async (c) => {
    const user = c.get('user');
    const id = c.req.param('id');

    const entry = await db
      .select({ asset: mediaAssets, mime: mediaMimeTypes })
      .from(mediaAssets)
      .innerJoin(mediaMimeTypes, eq(mediaAssets.mimeType, mediaMimeTypes.mimeType))
      .where(eq(mediaAssets.id, id))
      .get();

    if (!entry) {
      return c.json({ error: 'NOT_FOUND', message: 'Arquivo não encontrado.' }, 404);
    }

    if (!entry.asset.deletedAt) {
      return c.json(
        { error: 'MEDIA_NOT_DELETED', message: 'Este arquivo não está na lixeira.' },
        400,
      );
    }

    const canRestore =
      entry.asset.uploadedBy === user.id || user.role === 'revisor' || user.role === 'webmaster';
    if (!canRestore) {
      return c.json(
        { error: 'FORBIDDEN', message: 'Sem permissão para restaurar este arquivo.' },
        403,
      );
    }

    const now = new Date().toISOString();
    await db
      .update(mediaAssets)
      .set({
        deletedAt: null,
        deletedBy: null,
        updatedAt: now,
      })
      .where(eq(mediaAssets.id, id))
      .run();

    await recordAuditLog(db, {
      actorId: user.id,
      actorEmail: user.email,
      action: 'media.restore',
      entityType: 'media_asset',
      entityId: id,
      metadata: { filename: entry.asset.filename },
    });

    const restored = (await db.select().from(mediaAssets).where(eq(mediaAssets.id, id)).get())!;
    const usage = await computeUsageCounts(db, [id]);
    return c.json({ asset: serializeAsset(restored, entry.mime, usage.get(id) ?? 0) });
  });

  return router;
}
