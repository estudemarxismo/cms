import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  generateImageVariants,
  loadSharp,
  resetSharpCacheForTests,
  type PublishableMediaAsset,
} from '../src/services/media-publish.js';

/**
 * Etapa 6 (#47A) — `sharp` indisponível (binário nativo/libvips ausente na
 * plataforma, ex.: container sem o prebuild correto) **não derruba** o publish:
 * a geração de variantes é desligada com um `warn` claro e os originais seguem.
 *
 * O módulo é mockado para rejeitar o import — em produção, é exatamente o que
 * acontece quando o binding nativo não carrega (`Could not load the "sharp"
 * module using the [platform] runtime`).
 */
vi.mock('sharp', () => {
  throw new Error('Could not load the "sharp" module using the linuxmusl-x64 runtime');
});

const FIXTURE_DIR = fileURLToPath(new URL('./fixtures/', import.meta.url));
const tempDirs: string[] = [];

afterEach(() => {
  resetSharpCacheForTests();
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

describe('Etapa 6 (#47A) — sharp indisponível', () => {
  it('loadSharp devolve null e emite warn, sem lançar', async () => {
    const warnings: Array<{ message: string; context?: Record<string, unknown> }> = [];
    const sharpModule = await loadSharp({
      warn: (message, context) => warnings.push({ message, context }),
    });

    expect(sharpModule).toBeNull();
    expect(warnings).toHaveLength(1);
    expect(warnings[0].message).toBe('media.sharp_unavailable');
    // O import rejeitado vira `reason` (a mensagem é embrulhada pelo próprio Vitest
    // ao mockar; em produção é o erro real do binding nativo).
    expect(typeof warnings[0].context?.reason).toBe('string');
    expect(String(warnings[0].context?.reason).length).toBeGreaterThan(0);
    expect(String(warnings[0].context?.hint)).toContain('originais');
  });

  it('generateImageVariants devolve [] (não-fatal): publish segue com o original', async () => {
    const outputDir = mkdtempSync(join(tmpdir(), 'estudemarxismo-variants-'));
    tempDirs.push(outputDir);
    const asset: PublishableMediaAsset = {
      id: 'asset-png',
      sha256: 'a'.repeat(64),
      filename: 'capa.png',
      kind: 'image',
      extension: 'png',
      sourcePath: join(FIXTURE_DIR, 'tiny.png'),
      publicUrl: '/media/aaaaaaaaaaaa.png',
      publicRelativePath: 'public/media/aaaaaaaaaaaa.png',
    };

    await expect(generateImageVariants([asset], { outputDir })).resolves.toEqual([]);
  });
});
