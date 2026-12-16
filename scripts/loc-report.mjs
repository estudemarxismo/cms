#!/usr/bin/env node
// Relatório de LOC (lines of code) por área — Issue #71 (Fase 6).
//
// Informativo: NÃO é um gate. Gera `docs/loc.md` com a contagem de linhas por
// área (`apps/api`, `apps/web`, `e2e`, `scripts`, `docs`) e por extensão, para
// dar visibilidade do tamanho do código ao longo do tempo sem impor limite.
//
// Node puro (sem dependências): varre o repositório, ignora diretórios pesados
// (`node_modules`, `dist`, `coverage`, `.git`, relatórios) e conta linhas.
//
// Uso:
//   node scripts/loc-report.mjs           # escreve docs/loc.md
//   node scripts/loc-report.mjs --stdout  # imprime o relatório, não escreve

import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const IGNORED_DIRS = new Set([
  '.git',
  'node_modules',
  'dist',
  'coverage',
  'playwright-report',
  'test-results',
  '.husky',
]);

// Áreas rastreadas (caminhos relativos à raiz). Ordem = ordem de exibição.
const AREAS = ['apps/api', 'apps/web', 'e2e', 'scripts', 'docs'];

const TEXT_EXT = new Set([
  '.ts',
  '.tsx',
  '.mjs',
  '.js',
  '.cjs',
  '.json',
  '.jsonc',
  '.md',
  '.css',
  '.yml',
  '.yaml',
  '.sql',
  '.html',
]);

function walk(dir, files = []) {
  for (const name of readdirSync(dir)) {
    if (IGNORED_DIRS.has(name)) continue;
    const full = path.join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) walk(full, files);
    else files.push(full);
  }
  return files;
}

function countFile(file) {
  const ext = path.extname(file);
  if (!TEXT_EXT.has(ext)) return null;
  const text = readFileSync(file, 'utf8');
  const lines = text.length === 0 ? [] : text.split(/\r?\n/);
  // `split` de um arquivo terminado por newline gera um último elemento vazio.
  if (lines.length && lines[lines.length - 1] === '') lines.pop();
  let blank = 0;
  let comment = 0;
  for (const raw of lines) {
    const line = raw.trim();
    if (line === '') blank += 1;
    else if (line.startsWith('//') || line.startsWith('/*') || line.startsWith('*') || line.startsWith('#'))
      comment += 1;
  }
  return { total: lines.length, blank, comment, code: lines.length - blank - comment, ext };
}

const files = walk(ROOT);

function summarize(filter) {
  const acc = { files: 0, total: 0, blank: 0, comment: 0, code: 0, byExt: new Map() };
  for (const f of files) {
    if (!filter(f)) continue;
    const c = countFile(f);
    if (!c) continue;
    acc.files += 1;
    acc.total += c.total;
    acc.blank += c.blank;
    acc.comment += c.comment;
    acc.code += c.code;
    const e = acc.byExt.get(c.ext) ?? { files: 0, total: 0, code: 0 };
    e.files += 1;
    e.total += c.total;
    e.code += c.code;
    acc.byExt.set(c.ext, e);
  }
  return acc;
}

const areaRows = AREAS.map((area) => {
  const abs = path.join(ROOT, area);
  return { area, stats: summarize((f) => f === abs || f.startsWith(abs + path.sep)) };
});

const repoStats = summarize(() => true);

const fmt = (n) => n.toLocaleString('pt-BR');
const now = new Date().toISOString().slice(0, 10);

const lines = [];
lines.push('# LOC por área (informativo)');
lines.push('');
lines.push(
  '> Gerado por [`scripts/loc-report.mjs`](../scripts/loc-report.mjs) (Issue #71 / Fase 6) —',
);
lines.push(
  '> `npm run loc:report`. **Relatório informativo, sem gate**: não falha o CI; serve para',
);
lines.push('> acompanhar o tamanho do código. Última geração: ' + now + '.');
lines.push('');
lines.push(
  'Contagem de **linhas** (arquivos de texto rastreados, ignorando `node_modules`, `dist`,',
);
lines.push('`coverage`, `.git` e relatórios). `comentário` = linhas que começam por `//`, `/*`, `*` ou `#`.');
lines.push('');
lines.push('| Área | Arquivos | Linhas | Código | Comentários | Em branco |');
lines.push('| :--- | ---: | ---: | ---: | ---: | ---: |');
for (const { area, stats } of areaRows) {
  lines.push(
    `| \`${area}\` | ${fmt(stats.files)} | ${fmt(stats.total)} | ${fmt(stats.code)} | ${fmt(
      stats.comment,
    )} | ${fmt(stats.blank)} |`,
  );
}
lines.push(
  `| **Total (repo)** | **${fmt(repoStats.files)}** | **${fmt(repoStats.total)}** | **${fmt(
    repoStats.code,
  )}** | **${fmt(repoStats.comment)}** | **${fmt(repoStats.blank)}** |`,
);
lines.push('');
lines.push('## Por extensão (repo inteiro)');
lines.push('');
lines.push('| Extensão | Arquivos | Linhas | Código |');
lines.push('| :--- | ---: | ---: | ---: |');
const extRows = [...repoStats.byExt.entries()].sort((a, b) => b[1].total - a[1].total);
for (const [ext, e] of extRows) {
  lines.push(`| \`${ext || '(sem extensão)'}\` | ${fmt(e.files)} | ${fmt(e.total)} | ${fmt(e.code)} |`);
}
lines.push('');

const report = lines.join('\n');
const stdout = process.argv.includes('--stdout');
if (stdout) {
  process.stdout.write(report);
} else {
  const out = path.join(ROOT, 'docs', 'loc.md');
  writeFileSync(out, report, 'utf8');
  console.log(`✓ Relatório de LOC escrito em ${path.relative(ROOT, out).replace(/\\/g, '/')}`);
  console.log(`  Repo: ${fmt(repoStats.total)} linhas em ${fmt(repoStats.files)} arquivos.`);
}
