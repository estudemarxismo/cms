import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { afterEach, describe, expect, it } from 'vitest';
import {
  generateImageVariants,
  IMAGE_VARIANT_MAX_WIDTH_PX,
  IMAGE_VARIANT_MIME,
  IMAGE_VARIANT_QUALITY,
  mediaPublicFileName,
  type PublishableMediaAsset,
} from '../src/services/media-publish.js';

/**
 * Etapa 6 (#47 parte A) — variantes `avif`/`webp` geradas com `sharp`.
 *
 * As fixtures (`tests/fixtures/tiny.png` 40×30 e `tiny.jpg` 48×36) são imagens
 * **reais** (geradas com o próprio `sharp`), porque o gerador precisa decodificar
 * o arquivo — bytes falsos exercitam apenas o caminho de falha (coberto nos
 * testes de fallback e no fluxo de publish).
 */
const FIXTURE_DIR = fileURLToPath(new URL('./fixtures/', import.meta.url));

const tempDirs: string[] = [];

function temporaryDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

/** Descritor de asset equivalente ao que `resolveRevisionMediaForPublish` devolve. */
function assetFor(
  fileName: string,
  overrides: Partial<PublishableMediaAsset> = {},
): PublishableMediaAsset {
  const sourcePath = join(FIXTURE_DIR, fileName);
  const sha256 = createHash('sha256').update(readFileSync(sourcePath)).digest('hex');
  const extension = fileName.slice(fileName.lastIndexOf('.') + 1);
  return {
    id: `asset-${fileName}`,
    sha256,
    filename: fileName,
    kind: 'image',
    extension,
    sourcePath,
    publicUrl: `/media/${mediaPublicFileName(sha256, extension)}`,
    publicRelativePath: `public/media/${mediaPublicFileName(sha256, extension)}`,
    ...overrides,
  };
}

/** Logger de teste que acumula as chamadas de `warn`. */
function capturingLogger() {
  const warnings: Array<{ message: string; context?: Record<string, unknown> }> = [];
  return {
    warnings,
    logger: {
      warn: (message: string, context?: Record<string, unknown>) => {
        warnings.push({ message, context });
      },
    },
  };
}

describe('Etapa 6 (#47A) — generateImageVariants', () => {
  it('gera .avif e .webp ao lado do original, preservando dimensões e proporção (PNG 40×30)', async () => {
    const outputDir = temporaryDir('estudemarxismo-variants-');
    const asset = assetFor('tiny.png');

    const variants = await generateImageVariants([asset], { outputDir });

    expect(variants).toHaveLength(2);
    const byFormat = new Map(variants.map((variant) => [variant.format, variant]));
    // Ordem canônica do `<picture>`: avif antes de webp.
    expect(variants.map((variant) => variant.format)).toEqual(['avif', 'webp']);

    for (const format of ['avif', 'webp'] as const) {
      const variant = byFormat.get(format);
      expect(variant).toBeDefined();
      if (!variant) continue;
      // Nome endereçado por conteúdo: mesmo basename do original, extensão da variante.
      expect(variant.relativePath).toBe(`public/media/${asset.sha256.slice(0, 12)}.${format}`);
      expect(variant.publicUrl).toBe(`/media/${asset.sha256.slice(0, 12)}.${format}`);
      expect(variant.mimeType).toBe(IMAGE_VARIANT_MIME[format]);
      // Sem upscale e sem crop: 40×30 exatos (o original tem 40×30).
      expect(variant.widthPx).toBe(40);
      expect(variant.heightPx).toBe(30);
      // O arquivo existe no staging e é servível (cabeçalho do container correto).
      expect(existsSync(variant.sourcePath)).toBe(true);
      const bytes = readFileSync(variant.sourcePath);
      expect(bytes.length).toBe(variant.bytes);
      expect(bytes.length).toBeGreaterThan(0);
      if (format === 'webp') {
        expect(bytes.subarray(0, 4).toString('ascii')).toBe('RIFF');
        expect(bytes.subarray(8, 12).toString('ascii')).toBe('WEBP');
      } else {
        expect(bytes.subarray(4, 12).toString('ascii')).toBe('ftypavif');
      }
    }
    // Qualidades documentadas (ADR/constantes): avif 60 · webp 80.
    expect(IMAGE_VARIANT_QUALITY).toEqual({ avif: 60, webp: 80 });
  });

  it('gera variantes de JPEG com as dimensões do original (48×36)', async () => {
    const outputDir = temporaryDir('estudemarxismo-variants-');
    const asset = assetFor('tiny.jpg');

    const variants = await generateImageVariants([asset], { outputDir });

    expect(variants.map((variant) => variant.format)).toEqual(['avif', 'webp']);
    for (const variant of variants) {
      expect(variant.widthPx).toBe(48);
      expect(variant.heightPx).toBe(36);
      expect(existsSync(variant.sourcePath)).toBe(true);
    }
  });

  it('NUNCA faz upscale e reduz para 1600px de largura mantendo a proporção (2000×1000 → 1600×800)', async () => {
    const outputDir = temporaryDir('estudemarxismo-variants-');
    const sourceDir = temporaryDir('estudemarxismo-wide-');
    const sourcePath = join(sourceDir, 'wide.png');
    await sharp({
      create: {
        width: 2000,
        height: 1000,
        channels: 3,
        background: { r: 10, g: 120, b: 90 },
      },
    })
      .png()
      .toFile(sourcePath);
    const asset = assetFor('tiny.png', { id: 'asset-wide', sourcePath, extension: 'png' });

    const variants = await generateImageVariants([asset], { outputDir });

    expect(variants).toHaveLength(2);
    for (const variant of variants) {
      expect(variant.widthPx).toBe(IMAGE_VARIANT_MAX_WIDTH_PX);
      expect(variant.heightPx).toBe(800);
      // Cada variante é menor que a imagem de origem (compressão real).
      expect(variant.bytes).toBeLessThan(readFileSync(sourcePath).length);
    }
  });

  it('pula assets não elegíveis (GIF e documentos) sem tocar no disco', async () => {
    const outputDir = temporaryDir('estudemarxismo-variants-');
    const dir = join(outputDir, 'nao-criado');
    const gif = assetFor('tiny.png', { id: 'asset-gif', kind: 'gif' });
    const doc = assetFor('tiny.png', { id: 'asset-doc', kind: 'document', extension: 'pdf' });

    const variants = await generateImageVariants([gif, doc], { outputDir: dir });

    expect(variants).toEqual([]);
    expect(existsSync(dir)).toBe(false);
  });
});

describe('Etapa 6 (#47A) — fallback não-fatal', () => {
  it('arquivo corrompido → warn e publish segue sem variantes daquele asset', async () => {
    const outputDir = temporaryDir('estudemarxismo-variants-');
    const brokenDir = temporaryDir('estudemarxismo-broken-');
    const brokenPath = join(brokenDir, 'corrompido.png');
    writeFileSync(brokenPath, 'isto não é uma imagem', 'utf-8');
    const broken = assetFor('tiny.png', { id: 'asset-broken', sourcePath: brokenPath });
    const healthy = assetFor('tiny.jpg', { id: 'asset-ok' });
    const { warnings, logger } = capturingLogger();

    const variants = await generateImageVariants([broken, healthy], { outputDir, logger });

    // O asset saudável continua gerando; o corrompido é apenas registrado.
    expect(variants.map((variant) => variant.assetId)).toEqual(['asset-ok', 'asset-ok']);
    expect(warnings.some((entry) => entry.message === 'media.variant_skipped')).toBe(true);
    const skip = warnings.find((entry) => entry.message === 'media.variant_skipped');
    expect(skip?.context?.assetId).toBe('asset-broken');
  });

  it('falha por variante é isolada: um formato a menos, o outro segue', async () => {
    const outputDir = temporaryDir('estudemarxismo-variants-');
    const asset = assetFor('tiny.png');
    // Cria um DIRETÓRIO no caminho de destino do `.avif`: o encoder avif falha ao
    // escrever (EISDIR) e o webp (caminho livre) segue normalmente.
    mkdirSync(join(outputDir, mediaPublicFileName(asset.sha256, 'avif')), { recursive: true });
    const { warnings, logger } = capturingLogger();

    const variants = await generateImageVariants([asset], { outputDir, logger });

    expect(variants.map((variant) => variant.format)).toEqual(['webp']);
    const failure = warnings.find((entry) => entry.message === 'media.variant_failed');
    expect(failure?.context?.format).toBe('avif');
    expect(failure?.context?.assetId).toBe(asset.id);
  });
});
