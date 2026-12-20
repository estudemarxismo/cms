#!/usr/bin/env node
// Fase 4.7 (#57) — Budget do bundle do CMS web.
//
// O que este script mede (e por que assim):
//   - "Payload inicial" = o chunk de entrada (`index-*.js`, referenciado pelo
//     `<script type="module">` do `dist/index.html`) MAIS todos os chunks que ele
//     importa estaticamente (vendor de react, lucide, shared, runtime). São os bytes
//     que o navegador precisa baixar antes de a primeira tela do CMS ficar utilizável.
//   - Chunks carregados sob demanda (`React.lazy` → `import()` dinâmico) NÃO entram no
//     payload inicial: é exatamente o que o code-splitting da #57 comprou. Eles são
//     listados na tabela só para visibilidade/observação.
//   - O CSS é reportado à parte (o gate é sobre JS; ver LIMITES abaixo).
//
// Linha de base medida (16/12/2026, Node 24, Vite 8/Rolldown, `npm run build`):
//   ANTES (#57, chunk único) .......... 995,77 kB (gzip 292,10 kB) em um só chunk
//   DEPOIS (lazy + codeSplitting) ..... ver LIMITES — payload inicial ~412 kB
//
// LIMITES: definidos a partir do medido pós-split, arredondados PARA CIMA com margem
// (~10%) para não travar por ruído de minificador/dependência menor, mas ainda assim
// pegar regressão estrutural (ex.: alguém voltar a importar o tiptap estaticamente).
//   - Payload inicial (JS, bruto): 460 kB  (medido: ~412 kB em 16/12; 451,40 kB em 20/12; 456,52 kB em 20/12)
//   - Payload inicial (JS, gzip):  140 kB  (medido: ~123 kB em 16/12; 130,86 kB em 20/12; 132,31 kB em 20/12)
// Revisão de 20/12/2026 (issue #15 — tela de Revisão Editorial): o bruto subiu de
// 448,01 kB para 451,40 kB porque a **porta de entrada** da revisão (botão "Revisar"
// e a linha de PR/CI do rascunho) vive na listagem, isto é, no chunk inicial por
// desenho. Tudo o mais da #15 é lazy (ReviewWorkspace ≈ 35,5 kB + MdxPreview/
// structure-preview compartilhados); o gzip ficou em 130,86 kB de 140 kB.
// Revisão de 20/12/2026 (follow-ups da #153 — R2-3/N-1): o bruto foi de 455,49 kB para
// 456,52 kB porque o `TabErrorBoundary` (retry com foco, "Recarregar a página",
// mensagem de render e log mínimo) vive no chunk inicial por desenho — ele envolve as
// abas lazy do `WebmasterTabs`. Limite revisto 456 → 460 kB bruto (folga 3,48 kB); o
// gzip segue inalterado (132,31 / 140 kB, folga 7,69 kB). Próxima mudança no chunk
// inicial exige plano de orçamento ANTES de consumir a folga: mover código para chunk
// lazy ou rever o limite com justificativa (cabeçalho + arquitetura + CHANGELOG).
// Ajustar aqui exige atualizar este cabeçalho, o `docs/arquitetura-cms.md` e a linha
// do CHANGELOG — o número é um contrato de time, não um detalhe do script.
//
// Uso:
//   node scripts/check-bundle-budget.mjs            # gate (exit 1 se estourar)
//   node scripts/check-bundle-budget.mjs --json     # saída JSON (para CI/telemetria)
//   node scripts/check-bundle-budget.mjs --dist <dir>
//
// Node puro, sem dependências (usa `node:fs`/`node:zlib`/`node:path`).

import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import path from 'node:path';

/** Limites do gate (kB decimais de 1000 bytes, iguais aos do relatório do Vite). */
const LIMITS = {
  initialRawKb: 460,
  initialGzipKb: 140,
};

const kB = (bytes) => bytes / 1000;
const fmt = (bytes) => `${kB(bytes).toFixed(2)} kB`;
const fmtKb = (kb) => `${kb.toFixed(2)} kB`;

function fail(lines) {
  for (const line of [].concat(lines)) console.error(line);
  process.exit(1);
}

/** Argumentos: `--json` e `--dist <dir>` (default: <raiz>/apps/web/dist). */
function parseArgs(argv) {
  const options = { json: false, dist: null };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--json') options.json = true;
    else if (arg === '--dist') options.dist = argv[++i];
    else fail([`❌ Argumento desconhecido: ${arg}`, '   Use --json e/ou --dist <dir>.']);
  }
  return options;
}

/**
 * Coleta os chunks importados ESTATICAMENTE por `file`.
 * `from"./x.js"` e `import"./x.js"` são estáticos; `import("./x.js")` é dinâmico
 * (lazy) e por isso não é capturado por estes padrões.
 */
function staticImportsOf(file) {
  const source = readFileSync(file, 'utf8');
  const ids = new Set();
  for (const re of [/\bfrom\s*["'](\.\/[^"']+)["']/g, /\bimport\s*["'](\.\/[^"']+)["']/g]) {
    for (const match of source.matchAll(re)) ids.add(match[1]);
  }
  return [...ids];
}

/** Soma recursivamente o payload inicial (entry + imports estáticos). */
function collectInitialPayload(distDir, entryRelative) {
  const seen = new Set();
  const queue = [entryRelative];
  while (queue.length > 0) {
    const relative = queue.shift();
    if (seen.has(relative)) continue;
    const absolute = path.join(distDir, relative);
    if (!existsSync(absolute)) {
      fail([`❌ Chunk referenciado e não encontrado: ${relative}`, `   (em ${distDir})`]);
    }
    seen.add(relative);
    for (const next of staticImportsOf(absolute)) {
      // Import sempre relativo ao arquivo que o declara (ex.: "./vendor-x.js").
      const resolved = path
        .join(path.dirname(relative), next)
        .split(path.sep)
        .join('/');
      if (!seen.has(resolved)) queue.push(resolved);
    }
  }
  return [...seen];
}

function main() {
  const options = parseArgs(process.argv.slice(2));
  const repoRoot = process.cwd();
  const distDir = path.resolve(repoRoot, options.dist ?? path.join('apps/web', 'dist'));
  const htmlPath = path.join(distDir, 'index.html');

  if (!existsSync(htmlPath)) {
    fail([
      `❌ ${path.relative(repoRoot, htmlPath)} não encontrado.`,
      '   Rode `npm run build` (ou `npm run build -w @estudemarxismo/web`) antes do budget.',
    ]);
  }

  const html = readFileSync(htmlPath, 'utf8');
  const entryMatch = html.match(/<script[^>]*type="module"[^>]*src="([^"]+)"/);
  if (!entryMatch) {
    fail(['❌ Não foi possível localizar o `<script type="module">` do entry no index.html.']);
  }
  const entryFile = entryMatch[1].replace(/^\/+/, '');

  const initialFiles = collectInitialPayload(distDir, entryFile);
  const initialSet = new Set(initialFiles.map((f) => path.basename(f)));

  const assetsDir = path.join(distDir, 'assets');
  const allAssets = readdirSync(assetsDir)
    .filter((name) => name.endsWith('.js') || name.endsWith('.css'))
    .map((name) => {
      const absolute = path.join(assetsDir, name);
      const raw = statSync(absolute).size;
      const gzip =
        name.endsWith('.js') === false
          ? null
          : gzipSync(readFileSync(absolute), { level: 9 }).length;
      return { name, raw, gzip, initial: initialSet.has(name) };
    })
    .sort((a, b) => b.raw - a.raw);

  const js = allAssets.filter((asset) => asset.name.endsWith('.js'));
  const initialJs = js.filter((asset) => asset.initial);
  const lazyJs = js.filter((asset) => !asset.initial);
  const css = allAssets.filter((asset) => asset.name.endsWith('.css'));

  const initialRaw = initialJs.reduce((total, asset) => total + asset.raw, 0);
  const initialGzip = initialJs.reduce((total, asset) => total + (asset.gzip ?? 0), 0);
  const lazyRaw = lazyJs.reduce((total, asset) => total + asset.raw, 0);

  const overBudget = [];
  if (kB(initialRaw) > LIMITS.initialRawKb) overBudget.push('raw');
  if (kB(initialGzip) > LIMITS.initialGzipKb) overBudget.push('gzip');

  const report = {
    entry: entryFile,
    limits: LIMITS,
    initial: {
      files: initialJs.map((asset) => asset.name),
      rawBytes: initialRaw,
      rawKb: Number(kB(initialRaw).toFixed(2)),
      gzipBytes: initialGzip,
      gzipKb: Number(kB(initialGzip).toFixed(2)),
    },
    lazy: {
      files: lazyJs.map((asset) => asset.name),
      rawBytes: lazyRaw,
      rawKb: Number(kB(lazyRaw).toFixed(2)),
    },
    css: css.map((asset) => ({ name: asset.name, rawKb: Number(kB(asset.raw).toFixed(2)) })),
    assets: allAssets.map((asset) => ({
      name: asset.name,
      rawKb: Number(kB(asset.raw).toFixed(2)),
      gzipKb: asset.gzip === null ? null : Number(kB(asset.gzip).toFixed(2)),
      initial: asset.initial,
    })),
    ok: overBudget.length === 0,
  };

  if (options.json) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log(`Bundle do CMS web — entry: ${entryFile}`);
    console.log('');
    console.log('  arquivo                                    bruto     gzip   origem');
    for (const asset of allAssets) {
      const gzipText = asset.gzip === null ? '     —' : fmtKb(kB(asset.gzip)).padStart(9);
      const origin = asset.name.endsWith('.css')
        ? 'css'
        : asset.initial
          ? 'inicial (síncrono)'
          : 'lazy (sob demanda)';
      console.log(`  ${asset.name.padEnd(40)} ${fmt(asset.raw).padStart(9)} ${gzipText}   ${origin}`);
    }
    console.log('');
    console.log(
      `⚖️  Payload inicial (JS, síncrono): ${initialJs.length} chunk(s) · ${fmt(initialRaw)} bruto · ${fmt(initialGzip)} gzip`,
    );
    console.log(`    Orçamento: ${fmtKb(LIMITS.initialRawKb)} bruto / ${fmtKb(LIMITS.initialGzipKb)} gzip`);
    console.log(`📦  Carga sob demanda (JS, lazy):   ${lazyJs.length} chunk(s) · ${fmt(lazyRaw)} bruto`);
    console.log(`🎨  CSS: ${css.map((asset) => `${asset.name} ${fmt(asset.raw)}`).join(' · ') || '—'}`);
    console.log('');
  }

  if (overBudget.length === 0) {
    if (!options.json) {
      console.log(
        `✓ bundle dentro do orçamento (${fmtKb(LIMITS.initialRawKb - kB(initialRaw))} de folga no bruto).`,
      );
    }
    process.exit(0);
  }

  fail([
    '❌ Bundle do CMS web estourou o orçamento do payload inicial:',
    `   - bruto: ${fmt(initialRaw)} (limite ${fmtKb(LIMITS.initialRawKb)})`,
    `   - gzip:  ${fmt(initialGzip)} (limite ${fmtKb(LIMITS.initialGzipKb)})`,
    '',
    `   Chunks no payload inicial: ${initialJs.map((asset) => `${asset.name} (${fmt(asset.raw)})`).join(', ')}`,
    '',
    '   Como resolver (Fase 4.7 / #57):',
    '   1. Verifique se algum módulo pesado voltou a ser importado estaticamente — o editor',
    '      rico (tiptap), o preview MDX e as telas de seção devem vir por `React.lazy`',
    '      (`apps/web/src/App.tsx`, `components/TextAnalysisEditor.tsx`).',
    '   2. Prefira `import()` dinâmico + `<DeferredBoundary>` em vez de `import` estático',
    '      para qualquer nova aba/tela/bloco que não seja necessário na primeira pintura.',
    '   3. Se a dependência for inevitável, ajuste os LIMITES neste script — mas atualize',
    '      também o cabeçalho, `docs/arquitetura-cms.md` e a entrada do CHANGELOG,',
    '      justificando o novo patamar.',
  ]);
}

main();
