import { describe, expect, it } from 'vitest';
import { ApiHealthSchema } from '@estudemarxismo/shared';
import { createApp } from '../src/app.js';

describe('CMS API Fase 0', () => {
  it('responde /api/health com contrato válido', async () => {
    const app = createApp();
    const res = await app.request('/api/health');
    expect(res.status).toBe(200);
    const json = await res.json();
    const parsed = ApiHealthSchema.parse(json);
    expect(parsed.status).toBe('ok');
    expect(parsed.service).toBe('estudemarxismo-cms');
  });

  it('expõe metadados editoriais e do Webmaster em /api/meta', async () => {
    const app = createApp();
    const res = await app.request('/api/meta');
    expect(res.status).toBe(200);
    const json = (await res.json()) as { webmasterAreas: string[]; contentTypes: string[] };
    expect(json.contentTypes).toContain('textos');
    expect(json.webmasterAreas).toEqual(['header', 'footer', 'navigation', 'categories', 'faq']);
  });
});
