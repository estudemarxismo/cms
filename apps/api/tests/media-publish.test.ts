import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Draft } from '@estudemarxismo/shared';
import { createApp } from '../src/app.js';
import { createDatabase } from '../src/db/client.js';
import type { GitHubPublisherClient } from '../src/git/github-app.js';
import { SiteRepoService } from '../src/git/site-repo.js';
import { mediaPublicFileName } from '../src/services/media-publish.js';

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

function createBareSiteRepoFixture() {
  const root = mkdtempSync(join(tmpdir(), 'estudemarxismo-media-fixture-'));
  tempDirs.push(root);
  const bareDir = join(root, 'remote.git');
  const seedDir = join(root, 'seed');
  const cloneDir = join(root, 'workspace-site');

  mkdirSync(bareDir, { recursive: true });
  execFileSync('git', ['init', '--bare', '--initial-branch=main', bareDir]);

  mkdirSync(join(seedDir, 'src', 'content', 'textos', 'pt-br'), { recursive: true });
  writeFileSync(join(seedDir, 'src', 'content', 'textos', 'pt-br', 'manifesto.mdx'), '# seed\n', 'utf-8');
  execFileSync('git', ['init', '--initial-branch=main'], { cwd: seedDir });
  execFileSync('git', ['add', '.'], { cwd: seedDir });
  execFileSync(
    'git',
    ['-c', 'user.name=Seed', '-c', 'user.email=seed@estudemarxismo.test', 'commit', '-m', 'seed'],
    { cwd: seedDir },
  );
  execFileSync('git', ['remote', 'add', 'origin', bareDir], { cwd: seedDir });
  execFileSync('git', ['push', '-u', 'origin', 'main'], { cwd: seedDir });

  return { bareDir, cloneDir };
}

const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4, 5, 6, 7, 8]);

/**
 * Fixture de imagem **real** (PNG 40×30) — necessária para o `sharp` decodificar e
 * gerar as variantes `avif`/`webp` (Etapa 6 / #47A). Bytes falsos só exercitam o
 * caminho de falha não-fatal do gerador.
 */
const TINY_PNG_BYTES = new Uint8Array(readFileSync(fileURLToPath(new URL('./fixtures/tiny.png', import.meta.url))));

function setup() {
  const fixture = createBareSiteRepoFixture();
  const mediaDir = mkdtempSync(join(tmpdir(), 'estudemarxismo-media-dir-'));
  tempDirs.push(mediaDir);

  const { db, close } = createDatabase(':memory:', {
    initialWebmasterEmail: 'webmaster@estudemarxismo.test',
    initialWebmasterName: 'Pedro Webmaster',
  });

  const githubClient: GitHubPublisherClient = {
    getInstallationToken: vi.fn().mockResolvedValue('mock-token'),
    createPullRequest: vi.fn().mockResolvedValue({
      number: 301,
      url: 'https://github.com/estudemarxismo/site/pull/301',
      state: 'open',
    }),
    getPullRequest: vi.fn(),
  };

  const siteRepo = new SiteRepoService({ repoPath: fixture.cloneDir, remoteUrl: fixture.bareDir });

  const app = createApp({
    db,
    nodeEnv: 'production',
    verifier: async (token) => ({ email: token, sub: token }),
    siteRepo,
    githubClient,
    mediaDir,
    runAstroCheck: false,
  });

  const req = async (path: string, email: string, method = 'GET', body?: unknown): Promise<Response> => {
    const isFormData = typeof FormData !== 'undefined' && body instanceof FormData;
    return app.request(path, {
      method,
      headers: {
        'Cf-Access-Jwt-Assertion': email,
        ...(body !== undefined && !isFormData ? { 'Content-Type': 'application/json' } : {}),
      },
      body:
        body === undefined ? undefined : isFormData ? body : JSON.stringify(body),
    });
  };

  return { fixture, mediaDir, db, close, req };
}

async function uploadImage(
  req: (path: string, email: string, method?: string, body?: unknown) => Promise<Response>,
  opts: {
    name: string;
    dims?: { width: number; height: number };
    bytes?: Uint8Array<ArrayBuffer>;
    mime?: string;
  },
): Promise<{ id: string; filename: string; sha256: string; publicUrl: string | null }> {
  const form = new FormData();
  form.append(
    'file',
    new File([opts.bytes ?? PNG_BYTES], opts.name, { type: opts.mime ?? 'image/png' }),
  );
  form.append('altText', opts.name);
  if (opts.dims) {
    form.append('widthPx', String(opts.dims.width));
    form.append('heightPx', String(opts.dims.height));
  }
  const res = await req('/api/media', 'webmaster@estudemarxismo.test', 'POST', form);
  expect(res.status).toBe(201);
  const { asset } = (await res.json()) as {
    asset: { id: string; filename: string; sha256: string; publicUrl: string | null };
  };
  return asset;
}

const GLOSSARIO_PAYLOAD = {
  termo: 'Mídia',
  definicao_curta: 'Rascunho usado para exercitar o pipeline de mídia no publish.',
  categoria_principal: 'teoria-critica',
  status: 'publicado',
  licenca: 'CC BY-SA 4.0',
  fonte_nome: 'Redação Estude Marxismo',
  revisao_direitos_autorais: true,
};

describe('Etapa 0.9 (#44) — Pipeline de mídia no publish', () => {
  it('copia assets para public/media, deduplica por sha256, reescreve refs e grava publicUrl', async () => {
    const { fixture, req, close } = setup();
    try {
      // 1. Dois uploads IDÊNTICOS (mesmos bytes) → mesmo sha256, arquivos distintos.
      const first = await uploadImage(req, { name: 'capa-a.png', dims: { width: 1200, height: 630 } });
      const second = await uploadImage(req, { name: 'capa-b.png', dims: { width: 1200, height: 630 } });
      expect(first.sha256).toBe(second.sha256);
      expect(first.filename).not.toBe(second.filename);

      const publicName = mediaPublicFileName(first.sha256, 'png');
      expect(publicName).toBe(`${first.sha256.slice(0, 12)}.png`);

      // 2. Rascunho referenciando as DUAS mídias no corpo MDX.
      const createRes = await req('/api/drafts', 'webmaster@estudemarxismo.test', 'POST', {
        targetType: 'glossario',
        slug: 'midia-pipeline',
        title: 'Mídia Pipeline',
        payload: GLOSSARIO_PAYLOAD,
        bodyMdx: `![capa A](/api/media/files/${first.filename})\n\n![capa B](/api/media/files/${second.filename})`,
      });
      expect(createRes.status).toBe(201);
      const { draft } = (await createRes.json()) as { draft: Draft };

      await req(`/api/drafts/${draft.id}/status`, 'webmaster@estudemarxismo.test', 'POST', {
        status: 'in_review',
      });

      // 3. Publica (abre PR / cria branch no bare repo).
      const pubRes = await req(`/api/drafts/${draft.id}/publish`, 'webmaster@estudemarxismo.test', 'POST', {
        expectedVersion: 1,
      });
      expect(pubRes.status).toBe(200);
      const pubJson = (await pubRes.json()) as {
        branchName: string;
        relativePath: string;
        media: { id: string; publicUrl: string }[];
      };
      expect(pubJson.branchName).toBe('editorial/glossario-midia-pipeline');

      // 4. O arquivo endereçado por conteúdo existe no commit do worktree.
      const committedMedia = execFileSync(
        'git',
        ['--git-dir', fixture.bareDir, 'show', `refs/heads/${pubJson.branchName}:public/media/${publicName}`],
        { encoding: 'utf-8' },
      );
      expect(committedMedia.length).toBeGreaterThan(0);

      // 5. Dedupe: public/media contém EXATAMENTE um arquivo, apesar de 2 uploads/refs.
      const mediaTree = execFileSync(
        'git',
        ['--git-dir', fixture.bareDir, 'ls-tree', '--name-only', `refs/heads/${pubJson.branchName}:public/media`],
        { encoding: 'utf-8' },
      )
        .trim()
        .split('\n')
        .filter(Boolean);
      expect(mediaTree).toEqual([publicName]);

      // 6. O MDX commitado referencia a URL pública, não a rota interna.
      const committedMdx = execFileSync(
        'git',
        ['--git-dir', fixture.bareDir, 'show', `refs/heads/${pubJson.branchName}:${pubJson.relativePath}`],
        { encoding: 'utf-8' },
      );
      expect(committedMdx).toContain(`/media/${publicName}`);
      expect(committedMdx).not.toContain('/api/media/files/');

      // 7. publicUrl gravada na listagem da API (ambos os assets → mesma URL).
      const listRes = await req('/api/media', 'webmaster@estudemarxismo.test');
      const { assets } = (await listRes.json()) as { assets: { id: string; publicUrl: string | null }[] };
      const byId = new Map(assets.map((a) => [a.id, a.publicUrl]));
      expect(byId.get(first.id)).toBe(`/media/${publicName}`);
      expect(byId.get(second.id)).toBe(`/media/${publicName}`);
      expect(pubJson.media).toHaveLength(2);
    } finally {
      close();
    }
  });

  it('Etapa 6 (#47A) — gera variantes avif/webp ao lado do original e as publica no commit', async () => {
    const { fixture, req, close } = setup();
    try {
      // Imagem REAL (PNG 40×30) para que o `sharp` decode e gere as variantes.
      const asset = await uploadImage(req, {
        name: 'capa-variantes.png',
        dims: { width: 40, height: 30 },
        bytes: TINY_PNG_BYTES,
      });
      const originalName = mediaPublicFileName(asset.sha256, 'png');
      const avifName = mediaPublicFileName(asset.sha256, 'avif');
      const webpName = mediaPublicFileName(asset.sha256, 'webp');

      const createRes = await req('/api/drafts', 'webmaster@estudemarxismo.test', 'POST', {
        targetType: 'glossario',
        slug: 'midia-variantes',
        title: 'Mídia Variantes',
        payload: GLOSSARIO_PAYLOAD,
        bodyMdx: `![capa](/api/media/files/${asset.filename})`,
      });
      expect(createRes.status).toBe(201);
      const { draft } = (await createRes.json()) as { draft: Draft };
      await req(`/api/drafts/${draft.id}/status`, 'webmaster@estudemarxismo.test', 'POST', {
        status: 'in_review',
      });

      const pubRes = await req(`/api/drafts/${draft.id}/publish`, 'webmaster@estudemarxismo.test', 'POST', {
        expectedVersion: 1,
      });
      expect(pubRes.status).toBe(200);
      const pubJson = (await pubRes.json()) as {
        branchName: string;
        variants: Array<{
          format: string;
          mimeType: string;
          publicUrl: string;
          relativePath: string;
          widthPx: number;
          heightPx: number;
          bytes: number;
        }>;
      };

      // 1. Resposta: avif primeiro (ordem do `<picture>`), com mime/dimensões corretos.
      expect(pubJson.variants.map((variant) => variant.format)).toEqual(['avif', 'webp']);
      expect(pubJson.variants.map((variant) => variant.mimeType)).toEqual(['image/avif', 'image/webp']);
      for (const variant of pubJson.variants) {
        expect(variant.publicUrl).toBe(`/media/${asset.sha256.slice(0, 12)}.${variant.format}`);
        expect(variant.relativePath).toBe(`public/media/${asset.sha256.slice(0, 12)}.${variant.format}`);
        // Sem upscale: dimensões idênticas às do original (40×30).
        expect(variant.widthPx).toBe(40);
        expect(variant.heightPx).toBe(30);
        expect(variant.bytes).toBeGreaterThan(0);
      }

      // 2. O commit do worktree tem os TRÊS arquivos: original + as duas variantes.
      const mediaTree = execFileSync(
        'git',
        ['--git-dir', fixture.bareDir, 'ls-tree', '--name-only', `refs/heads/${pubJson.branchName}:public/media`],
        { encoding: 'utf-8' },
      )
        .trim()
        .split('\n')
        .filter(Boolean)
        .sort();
      expect(mediaTree).toEqual([avifName, originalName, webpName].sort());

      // 3. Cada variante é um container válido (magic bytes) e o original segue intacto.
      const avifBytes = execFileSync(
        'git',
        ['--git-dir', fixture.bareDir, 'show', `refs/heads/${pubJson.branchName}:public/media/${avifName}`],
        { maxBuffer: 10 * 1024 * 1024 },
      );
      const webpBytes = execFileSync(
        'git',
        ['--git-dir', fixture.bareDir, 'show', `refs/heads/${pubJson.branchName}:public/media/${webpName}`],
        { maxBuffer: 10 * 1024 * 1024 },
      );
      expect(avifBytes.subarray(4, 12).toString('ascii')).toBe('ftypavif');
      expect(webpBytes.subarray(0, 4).toString('ascii')).toBe('RIFF');
      expect(webpBytes.subarray(8, 12).toString('ascii')).toBe('WEBP');
    } finally {
      close();
    }
  });

  it('rejeita o publish quando a imagem referenciada não tem dimensões (widthPx/heightPx)', async () => {
    const { fixture, req, close } = setup();
    try {
      const asset = await uploadImage(req, { name: 'sem-dimensoes.png' }); // sem dims

      const createRes = await req('/api/drafts', 'webmaster@estudemarxismo.test', 'POST', {
        targetType: 'glossario',
        slug: 'midia-sem-dimensoes',
        title: 'Mídia sem dimensões',
        payload: GLOSSARIO_PAYLOAD,
        bodyMdx: `![capa](/api/media/files/${asset.filename})`,
      });
      expect(createRes.status).toBe(201);
      const { draft } = (await createRes.json()) as { draft: Draft };
      await req(`/api/drafts/${draft.id}/status`, 'webmaster@estudemarxismo.test', 'POST', {
        status: 'in_review',
      });

      const pubRes = await req(`/api/drafts/${draft.id}/publish`, 'webmaster@estudemarxismo.test', 'POST', {
        expectedVersion: 1,
      });
      expect(pubRes.status).toBe(400);
      const pubJson = (await pubRes.json()) as { error: string; fieldErrors: Record<string, string[]> };
      expect(pubJson.error).toBe('MEDIA_VALIDATION_ERROR');
      expect(Object.values(pubJson.fieldErrors).flat().join(' ')).toContain('largura/altura');

      // Nenhuma branch foi criada (nada tocou o Git).
      const branches = execFileSync('git', ['--git-dir', fixture.bareDir, 'branch', '--list'], {
        encoding: 'utf-8',
      });
      expect(branches).not.toContain('editorial/glossario-midia-sem-dimensoes');
    } finally {
      close();
    }
  });

  it('valida dimensões malformadas no upload (INVALID_DIMENSIONS)', async () => {
    const { req, close } = setup();
    try {
      const form = new FormData();
      form.append('file', new File([PNG_BYTES], 'bad.png', { type: 'image/png' }));
      form.append('widthPx', '-10');
      form.append('heightPx', '200');
      const res = await req('/api/media', 'webmaster@estudemarxismo.test', 'POST', form);
      expect(res.status).toBe(400);
      const data = (await res.json()) as { error: string };
      expect(data.error).toBe('INVALID_DIMENSIONS');
    } finally {
      close();
    }
  });
});
