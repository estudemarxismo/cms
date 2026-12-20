/**
 * Regressão de segurança — GHSA-rmxm-3fg6-px4f (CVE-2026-118663).
 *
 * O `serveStatic` do `@hono/node-server` decodificava o path uma SEGUNDA vez (o Hono
 * já o decodifica em `c.req.path`): com o path duplo-codificado `/%2570rivate/x` o
 * roteador enxergava `/%70rivate/x` — nenhum middleware de prefixo casava — e o disco
 * recebia `/private/x`, de modo que o arquivo era servido sem a guarda rodar (CWE-174,
 * "bypass de middleware em `serveStatic`"). Corrigido em `2.1.3`: sem
 * `allowPercentInPath` (o default, e o nosso caso) um path contendo `%` nunca resolve
 * para arquivo.
 *
 * O teste trava três camadas: (a) o piso da dependência declarada em
 * `apps/api/package.json`; (b) o mecanismo num app Hono com a MESMA ordem de montagem
 * do `createApp` (guarda de prefixo → `serveStatic` pega-tudo); (c) a superfície real
 * do CMS, em que o `createApp` serve a SPA a partir de `apps/web/dist`.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Hono } from 'hono';
import { serveStatic } from '@hono/node-server/serve-static';
import { createApp } from '../src/app.js';
import { createDatabase } from '../src/db/client.js';

const SECRET = 'TOP-SECRET-MARKER-9f2';
const SPA_MARKER = '<title>SPA de teste</title>';
const ASSET = 'console.log("spa-asset");';

/** Piso corrigido do advisory: o range vulnerável é `>=1.19.10 <2.1.3`. */
const PATCHED_FLOOR = [2, 1, 3] as const;

/**
 * Compara versões numéricas ponto a ponto (`2.1.13 >= 2.1.3`).
 *
 * @param version Versão medida, já dividida em componentes numéricos.
 * @param floor Piso mínimo aceitável.
 * @returns `true` quando `version` é igual ou superior a `floor`.
 */
function isAtLeast(version: readonly number[], floor: readonly number[]): boolean {
  const length = Math.max(version.length, floor.length);
  for (let index = 0; index < length; index += 1) {
    const left = version[index] ?? 0;
    const right = floor[index] ?? 0;
    if (left !== right) return left > right;
  }
  return true;
}

describe('dependência @hono/node-server (advisory GHSA-rmxm-3fg6-px4f)', () => {
  it('está pinada com save-exact e fora do range vulnerável', () => {
    const pkg = JSON.parse(
      readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
    ) as { dependencies: Record<string, string> };
    const declared = pkg.dependencies['@hono/node-server'];
    // `.npmrc` do repo usa `save-exact`: um range (`^`/`~`) deixaria o lockfile
    // resolver para dentro do range vulnerável sem ninguém notar.
    expect(declared).toMatch(/^\d+\.\d+\.\d+$/);
    expect(isAtLeast((declared as string).split('.').map(Number), PATCHED_FLOOR)).toBe(true);
  });
});

describe('serveStatic não contorna middleware de prefixo (cenário do advisory)', () => {
  let root: string;
  let app: Hono;

  beforeAll(() => {
    root = mkdtempSync(join(tmpdir(), 'cms-serve-static-'));
    mkdirSync(join(root, 'private'), { recursive: true });
    mkdirSync(join(root, 'assets'), { recursive: true });
    writeFileSync(join(root, 'private', 'secret.txt'), SECRET);
    writeFileSync(join(root, 'assets', 'app.js'), ASSET);
    writeFileSync(join(root, 'index.html'), SPA_MARKER);

    // Mesma ordem do createApp: a guarda por prefixo é registrada ANTES do
    // `serveStatic` pega-tudo, então ela só é pulada se o roteador não enxergar o
    // caminho que o disco vai abrir — exatamente a falha do advisory.
    app = new Hono();
    app.use('/private/*', async (c) => c.text('guarded', 403));
    app.use('/*', serveStatic({ root }));
    app.get('*', (c) => c.text('spa-fallback'));
  });

  afterAll(() => rmSync(root, { recursive: true, force: true }));

  it('serve o asset legítimo (baseline do harness)', async () => {
    const res = await app.request('/assets/app.js');
    expect(res.status).toBe(200);
    expect(await res.text()).toBe(ASSET);
  });

  it('roda a guarda de prefixo no caminho canônico', async () => {
    const res = await app.request('/private/secret.txt');
    expect(res.status).toBe(403);
    expect(await res.text()).toBe('guarded');
  });

  it.each([
    ['segmento duplo-codificado', '/%2570rivate/secret.txt'],
    ['traversal duplo-codificado', '/%252e%252e/%252e%252e/private/secret.txt'],
    ['barra codificada', '/private%2fsecret.txt'],
  ])('não abre arquivo guardado com path %s', async (_label, path) => {
    const res = await app.request(path);
    const body = await res.text();
    expect(body).not.toContain(SECRET);
    // `spa-fallback` = o `serveStatic` recusou o path e chamou `next()`; um 200 com o
    // conteúdo do arquivo significaria o bypass do advisory.
    expect(body).toBe('spa-fallback');
  });
});

describe('createApp: SPA por serveStatic e guarda de API intacta', () => {
  let dir: string;
  let ctx: ReturnType<typeof createDatabase>;
  let app: ReturnType<typeof createApp>;

  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'cms-web-dist-'));
    mkdirSync(join(dir, 'assets'), { recursive: true });
    mkdirSync(join(dir, 'api', 'drafts'), { recursive: true });
    writeFileSync(join(dir, 'index.html'), SPA_MARKER);
    writeFileSync(join(dir, 'assets', 'app.js'), ASSET);
    // Sentinela dentro de um caminho protegido por auth (`/api/drafts/*`): só sai do
    // disco se a dupla decodificação pular a guarda.
    writeFileSync(join(dir, 'api', 'drafts', 'leak.json'), JSON.stringify({ leak: SECRET }));

    ctx = createDatabase(':memory:', { initialWebmasterEmail: 'webmaster@x.test' });
    app = createApp({ db: ctx.db, nodeEnv: 'production', webDistDir: dir });
  });

  afterAll(() => {
    ctx.close();
    rmSync(dir, { recursive: true, force: true });
  });

  it('serve a SPA na raiz', async () => {
    const res = await app.request('/');
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type') ?? '').toContain('text/html');
    expect(await res.text()).toContain(SPA_MARKER);
  });

  it('serve asset estático do build', async () => {
    const res = await app.request('/assets/app.js');
    expect(res.status).toBe(200);
    expect(await res.text()).toBe(ASSET);
  });

  it('mantém o fallback da SPA em rota desconhecida', async () => {
    const res = await app.request('/editor/rascunho/42');
    expect(res.status).toBe(200);
    expect(await res.text()).toContain(SPA_MARKER);
  });

  it('não expõe arquivo de caminho protegido via path duplo-codificado', async () => {
    const res = await app.request('/%2561pi/drafts/leak.json');
    expect(await res.text()).not.toContain(SECRET);
  });

  it('mantém a guarda de auth no caminho canônico', async () => {
    const res = await app.request('/api/drafts');
    expect(res.status).toBe(401);
    expect(((await res.json()) as { error?: string }).error).toBe('MISSING_ACCESS_TOKEN');
  });
});
