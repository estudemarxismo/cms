/**
 * Regressão de segurança — GHSA-rmxm-3fg6-px4f / CVE-2026-118663.
 *
 * O `serveStatic` do `@hono/node-server` decodificava o path uma **segunda** vez
 * depois que o Hono já o havia decodificado para rotear. Com uma sequência
 * percent-encoded malformada o roteador enxergava um caminho e o resolvedor de
 * arquivo abria outro: o middleware montado no prefixo **não rodava** e o arquivo
 * era servido do mesmo jeito (CWE-174). Não há travessia para fora do `root`.
 *
 * ## Por que a prova é no middleware e não por HTTP
 *
 * O `getPath` do `hono` (>= 4.13.x) preserva `%25` ao decodificar, então o
 * roteador e o resolvedor **concordam** mesmo com um adaptador vulnerável — o
 * ataque deixa de ser observável pela superfície HTTP. O estado que o roteador
 * entrega ao middleware (`/%70rivate/…`, decodificado exatamente uma vez) é o
 * único ponto em que a diferença aparece. Medido no `@hono/node-server`:
 *
 * | versão | `/%70rivate/secret.txt` |
 * | :--- | :--- |
 * | 1.19.10 / 1.19.18 | abre o arquivo, `next()` **não** é chamado |
 * | 1.19.19 / 1.19.20 / 2.1.3 / 2.1.13 | recusa e chama `next()` |
 *
 * O backport da linha 1.x saiu em **1.19.19**, mas o advisory declara
 * `first_patched_version: 2.1.3` e o range `>=1.19.10, <2.1.3` (aritmético, sem
 * noção de linha): scanners seguem acusando `1.19.19`/`1.19.20` como vulneráveis
 * mesmo com o guard presente. O pin fica em `2.1.3`+ para sair do range.
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Context } from 'hono';
import { Hono } from 'hono';
import { serveStatic } from '@hono/node-server/serve-static';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const SECRET = 'TOP-SECRET-MARKER-9f2';

/** Piso corrigido declarado pelo advisory; o range vulnerável é `< 2.1.3`. */
const PATCHED_FLOOR = '2.1.3';

/**
 * Compara versões numéricas ponto a ponto, sem depender de `semver`.
 *
 * @param version Versão medida (`'2.1.13'`).
 * @param floor Piso mínimo aceitável (`'2.1.3'`).
 * @returns `true` quando `version` é igual ou superior a `floor`.
 * @example
 * isAtLeast('2.1.13', '2.1.3'); // true
 * isAtLeast('1.19.20', '2.1.3'); // false
 */
function isAtLeast(version: string, floor: string): boolean {
  const parse = (value: string) => value.split('.').map(Number);
  const left = parse(version);
  const right = parse(floor);
  for (let index = 0; index < Math.max(left.length, right.length); index += 1) {
    const a = left[index] ?? 0;
    const b = right[index] ?? 0;
    if (a !== b) return a > b;
  }
  return true;
}

describe('pin de @hono/node-server (advisory GHSA-rmxm-3fg6-px4f)', () => {
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as {
    dependencies: Record<string, string>;
  };
  const lock = JSON.parse(
    readFileSync(new URL('../../../package-lock.json', import.meta.url), 'utf8'),
  ) as { packages: Record<string, { version?: string; dependencies?: Record<string, string> }> };
  const declared = pkg.dependencies['@hono/node-server'];

  it('está pinada exatamente (save-exact) e acima do piso corrigido', () => {
    // Range (`^`/`~`) deixaria o lockfile resolver para dentro do range
    // vulnerável numa instalação futura sem ninguém notar.
    expect(declared).toMatch(/^\d+\.\d+\.\d+$/);
    expect(isAtLeast(declared, PATCHED_FLOOR)).toBe(true);
  });

  it('o lockfile resolve a MESMA versão que o manifesto declara', () => {
    expect(lock.packages['apps/api'].dependencies?.['@hono/node-server']).toBe(declared);
    expect(lock.packages['node_modules/@hono/node-server'].version).toBe(declared);
  });
});

describe('serveStatic recusa path que chega com `%` (cenário do advisory)', () => {
  let root: string;
  let guard: ReturnType<typeof serveStatic>;

  beforeAll(() => {
    root = mkdtempSync(join(tmpdir(), 'cms-serve-static-'));
    mkdirSync(join(root, 'private'), { recursive: true });
    writeFileSync(join(root, 'private', 'secret.txt'), SECRET);
    guard = serveStatic({ root });
  });

  afterAll(() => rmSync(root, { recursive: true, force: true }));

  /**
   * Invoca o middleware com o path que o roteador entrega (`c.req.path`) e
   * informa se ele delegou adiante ou resolveu um arquivo.
   *
   * @param path Caminho como o roteador o entrega ao middleware.
   * @returns `nextCalled` (`true` = recusou) e o corpo que tentou servir.
   * @example
   * const { nextCalled } = await run('/private/secret.txt'); // nextCalled === false
   */
  async function run(path: string) {
    let nextCalled = false;
    let body: unknown = null;
    // `Context` mínimo: o caminho de recusa só toca `finalized`, `req.method`,
    // `req.path` e `next` — o restante existe para o caminho de sucesso.
    const fake = {
      finalized: false,
      req: { method: 'GET', path, header: () => undefined },
      header: () => fake,
      status: () => fake,
      body: (value: unknown) => {
        body = value ?? 'empty';
        return new Response('stub');
      },
    } as unknown as Context;

    await guard(fake, async () => {
      nextCalled = true;
    });
    return { nextCalled, body };
  }

  it.each([
    ['decodificado uma vez pelo roteador', '/%70rivate/secret.txt'],
    ['ainda duplo-codificado', '/%2570rivate/secret.txt'],
  ])('não resolve arquivo quando o path chegou %s', async (_label, path) => {
    const { nextCalled, body } = await run(path);
    expect(nextCalled).toBe(true);
    expect(body).toBeNull();
  });

  it('continua servindo o caminho canônico (a guarda não superbloqueia)', async () => {
    const { nextCalled, body } = await run('/private/secret.txt');
    expect(nextCalled).toBe(false);
    expect(body).not.toBeNull();
  });
});

describe('ordem de montagem do createApp: guarda de prefixo antes do serveStatic', () => {
  let root: string;
  let app: Hono;

  beforeAll(() => {
    root = mkdtempSync(join(tmpdir(), 'cms-serve-static-order-'));
    mkdirSync(join(root, 'private'), { recursive: true });
    writeFileSync(join(root, 'private', 'secret.txt'), SECRET);

    // Mesma ordem do `createApp`: a guarda por prefixo é registrada ANTES do
    // `serveStatic` pega-tudo, então ela só é pulada se o roteador não enxergar
    // o caminho que o disco vai abrir — exatamente a falha do advisory.
    app = new Hono();
    app.use('/private/*', async (c) => c.text('guarded', 403));
    app.use('/*', serveStatic({ root }));
    app.get('*', (c) => c.text('spa-fallback'));
  });

  afterAll(() => rmSync(root, { recursive: true, force: true }));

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
    const body = await (await app.request(path)).text();
    expect(body).not.toContain(SECRET);
    // `spa-fallback` = o `serveStatic` recusou o path e chamou `next()`.
    expect(body).toBe('spa-fallback');
  });
});
