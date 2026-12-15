import { randomBytes, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { desc, eq, isNotNull, isNull } from 'drizzle-orm';
import { Hono } from 'hono';
import {
  detectMediaDescriptor,
  formatFileSize,
  MediaKindSchema,
  type MediaAsset,
  type MediaKind,
} from '@estudemarxismo/shared';
import { recordAuditLog, type CmsDatabase } from '../db/client.js';
import { mediaAssets, type MediaAssetRow } from '../db/schema.js';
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

function serializeAsset(row: MediaAssetRow): MediaAsset {
  return {
    id: row.id,
    filename: row.filename,
    originalName: row.originalName,
    mimeType: row.mimeType,
    extension: row.extension,
    kind: row.kind as MediaKind,
    sizeBytes: row.sizeBytes,
    altText: row.altText,
    url: `/api/media/files/${encodeURIComponent(row.filename)}`,
    uploadedBy: row.uploadedBy,
    deletedAt: row.deletedAt ?? null,
    deletedBy: row.deletedBy ?? null,
    createdAt: row.createdAt,
  };
}

export function createMediaRouter(db: CmsDatabase, mediaDir: string) {
  const router = new Hono<AppEnv>();
  const resolvedDir = resolve(mediaDir);

  router.get('/', async (c) => {
    const kindParam = c.req.query('kind');
    const q = c.req.query('q')?.trim().toLowerCase() ?? '';
    const onlyDeleted = c.req.query('onlyDeleted') === 'true';
    const includeDeleted = c.req.query('includeDeleted') === 'true';

    const baseQuery = db.select().from(mediaAssets);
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

    let assets = rows.map(serializeAsset);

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

    const now = new Date();
    const datePrefix = now.toISOString().slice(0, 10);
    const shortHash = randomBytes(4).toString('hex');
    const storedFilename = `${datePrefix}-${slugifyFilenameBase(originalName)}-${shortHash}.${descriptor.extension}`;

    mkdirSync(resolvedDir, { recursive: true });
    const fullPath = resolve(join(resolvedDir, storedFilename));
    if (!fullPath.startsWith(resolvedDir)) {
      return c.json({ error: 'INVALID_PATH', message: 'Caminho de arquivo inválido.' }, 400);
    }

    await writeFile(fullPath, buffer);

    const row: MediaAssetRow = {
      id: randomUUID(),
      filename: storedFilename,
      originalName,
      mimeType: descriptor.mimeType,
      extension: descriptor.extension,
      kind: descriptor.kind,
      sizeBytes: buffer.byteLength,
      altText,
      storagePath: fullPath,
      uploadedBy: user.id,
      deletedAt: null,
      deletedBy: null,
      createdAt: now.toISOString(),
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
        kind: row.kind,
        sizeBytes: row.sizeBytes,
      },
    });

    return c.json({ asset: serializeAsset(row) }, 201);
  });

  router.get('/files/:filename', async (c) => {
    const filename = c.req.param('filename');
    if (!SAFE_FILENAME_RE.test(filename)) {
      return c.json({ error: 'INVALID_FILENAME', message: 'Nome de arquivo inválido.' }, 400);
    }

    const row = await db
      .select()
      .from(mediaAssets)
      .where(eq(mediaAssets.filename, filename))
      .get();

    if (!row || row.deletedAt) {
      return c.json({ error: 'NOT_FOUND', message: 'Arquivo não encontrado.' }, 404);
    }

    const targetPath = resolve(row.storagePath);
    if (!targetPath.startsWith(resolvedDir) || !existsSync(targetPath)) {
      return c.json({ error: 'FILE_MISSING', message: 'Arquivo indisponível no armazenamento.' }, 404);
    }

    const content = await readFile(targetPath);
    const forceDownload = c.req.query('download') === '1' || row.kind === 'document';
    const safeDownloadName = row.originalName.replace(/["\\\r\n]/g, '_');

    return new Response(content, {
      status: 200,
      headers: {
        'Content-Type': row.mimeType,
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

    const existing = await db.select().from(mediaAssets).where(eq(mediaAssets.id, id)).get();
    if (!existing) {
      return c.json({ error: 'NOT_FOUND', message: 'Arquivo não encontrado.' }, 404);
    }

    if (!existing.deletedAt) {
      return c.json(
        { error: 'MEDIA_NOT_DELETED', message: 'Este arquivo não está na lixeira.' },
        400,
      );
    }

    const canRestore =
      existing.uploadedBy === user.id || user.role === 'revisor' || user.role === 'webmaster';
    if (!canRestore) {
      return c.json(
        { error: 'FORBIDDEN', message: 'Sem permissão para restaurar este arquivo.' },
        403,
      );
    }

    await db
      .update(mediaAssets)
      .set({
        deletedAt: null,
        deletedBy: null,
      })
      .where(eq(mediaAssets.id, id))
      .run();

    await recordAuditLog(db, {
      actorId: user.id,
      actorEmail: user.email,
      action: 'media.restore',
      entityType: 'media_asset',
      entityId: id,
      metadata: { filename: existing.filename },
    });

    const restored = (await db.select().from(mediaAssets).where(eq(mediaAssets.id, id)).get())!;
    return c.json({ asset: serializeAsset(restored) });
  });

  return router;
}
