import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { createDatabase } from '../src/db/client.js';

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

describe('API /api/media — Upload, listagem, streaming seguro e exclusão de arquivos', () => {
  it('aceita imagem, GIF, áudio, vídeo e PDF/DOCX, lista com filtros, serve arquivo e permite exclusão', async () => {
    const mediaDir = mkdtempSync(join(tmpdir(), 'cms-media-test-'));
    tempDirs.push(mediaDir);

    const { db, close } = createDatabase(':memory:', {
      initialWebmasterEmail: 'wm@estudemarxismo.com.br',
      initialWebmasterName: 'Webmaster',
    });

    const app = createApp({
      db,
      nodeEnv: 'development',
      devAuthEmail: 'wm@estudemarxismo.com.br',
      mediaDir,
    });

    // 1. Upload de documento PDF
    const pdfForm = new FormData();
    pdfForm.append(
      'file',
      new File([new Uint8Array([0x25, 0x50, 0x44, 0x46])], 'caderno-estudo.pdf', {
        type: 'application/pdf',
      }),
    );
    pdfForm.append('altText', 'Caderno de Estudo');
    const pdfRes = await app.request('/api/media', { method: 'POST', body: pdfForm });
    expect(pdfRes.status).toBe(201);
    const { asset: pdfAsset } = (await pdfRes.json()) as {
      asset: { id: string; filename: string; kind: string; url: string };
    };
    expect(pdfAsset.kind).toBe('document');
    expect(pdfAsset.url).toContain('/api/media/files/');

    // 2. Upload de GIF animado
    const gifForm = new FormData();
    gifForm.append('file', new File([new Uint8Array([71, 73, 70, 56])], 'mapa.gif', { type: 'image/gif' }));
    const gifRes = await app.request('/api/media', { method: 'POST', body: gifForm });
    expect(gifRes.status).toBe(201);
    const { asset: gifAsset } = (await gifRes.json()) as { asset: { kind: string } };
    expect(gifAsset.kind).toBe('gif');

    // 3. Rejeição de formato inseguro (.html)
    const badForm = new FormData();
    badForm.append('file', new File(['<script>alert(1)</script>'], 'xss.html', { type: 'text/html' }));
    const badRes = await app.request('/api/media', { method: 'POST', body: badForm });
    expect(badRes.status).toBe(400);

    // 4. Listagem filtrada por kind=document
    const listDocsRes = await app.request('/api/media?kind=document');
    expect(listDocsRes.status).toBe(200);
    const { assets: docAssets } = (await listDocsRes.json()) as { assets: { id: string }[] };
    expect(docAssets).toHaveLength(1);
    expect(docAssets[0].id).toBe(pdfAsset.id);

    // 5. Download / streaming seguro com nosniff e attachment para documento
    const fileRes = await app.request(pdfAsset.url);
    expect(fileRes.status).toBe(200);
    expect(fileRes.headers.get('x-content-type-options')).toBe('nosniff');
    expect(fileRes.headers.get('content-disposition')).toContain('attachment');

    // 6. Soft Delete: oculta da listagem/serving, mas PRESERVA o arquivo físico no disco e permite restaurar
    const delRes = await app.request(`/api/media/${pdfAsset.id}`, { method: 'DELETE' });
    expect(delRes.status).toBe(200);
    const delData = (await delRes.json()) as { deleted: boolean; softDeleted: boolean };
    expect(delData.softDeleted).toBe(true);
    expect(existsSync(join(mediaDir, pdfAsset.filename))).toBe(true);

    const afterDelRes = await app.request(pdfAsset.url);
    expect(afterDelRes.status).toBe(404);

    // Listagem da lixeira encontra o arquivo excluído logicamente
    const trashRes = await app.request('/api/media?onlyDeleted=true');
    expect(trashRes.status).toBe(200);
    const { assets: trashed } = (await trashRes.json()) as {
      assets: { id: string; deletedAt: string | null }[];
    };
    expect(trashed).toHaveLength(1);
    expect(trashed[0].id).toBe(pdfAsset.id);
    expect(trashed[0].deletedAt).toBeTruthy();

    // Restauração devolve acesso ao mesmo arquivo preservado no disco
    const restoreRes = await app.request(`/api/media/${pdfAsset.id}/restore`, { method: 'POST' });
    expect(restoreRes.status).toBe(200);
    const restoredFileRes = await app.request(pdfAsset.url);
    expect(restoredFileRes.status).toBe(200);

    close();
  });
});
