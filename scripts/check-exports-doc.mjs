#!/usr/bin/env node
// Gate de documentação dos exports públicos — Issue #66 (Fase 6).
//
// O que verifica (e por quê):
//   - Percorre os diretórios-alvo (`apps/api/src` e `apps/web/src/lib` por padrão),
//     parseando cada `.ts`/`.tsx` com a API do TypeScript e localizando as
//     declarações EXPORTADAS de nível de módulo (funções, classes, interfaces,
//     tipos, enums, constantes/variáveis e re-exports nomeados).
//   - Para cada export, checa se há um bloco TSDoc/JSDoc (`/** ... */`) imediatamente
//     como comentário líder da declaração. Sem ele, o export é "sem doc".
//   - Sai com código 1 listando os arquivos/exports faltantes; 0 quando 100% documentados.
//
// Por que um script e não `eslint-plugin-jsdoc`: mantém o enforcement LEVE — zero
// dependência nova no `package.json` e nenhuma alteração no `eslint.config.mjs`
// (o gate global de lint é a Issue #71). Roda igual em CI e local, sem build.
//
// Fora de escopo (não contam): arquivos de teste (`*.test.ts`, `*.spec.ts`),
// declarações `.d.ts` e qualquer caminho sob `e2e/`.
//
// Uso:
//   node scripts/check-exports-doc.mjs                       # gate (exit 1 se faltar)
//   node scripts/check-exports-doc.mjs --list                # só lista, sempre exit 0
//   node scripts/check-exports-doc.mjs --json                # saída JSON
//   node scripts/check-exports-doc.mjs apps/api/src          # restringe o(s) alvo(s)
//
// Node puro + `typescript` (já é devDependency). Sem efeitos colaterais.

import ts from 'typescript';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';

const DEFAULT_TARGETS = ['apps/api/src', 'apps/web/src/lib'];

function parseArgs(argv) {
  const options = { json: false, list: false, targets: [] };
  for (const arg of argv) {
    if (arg === '--json') options.json = true;
    else if (arg === '--list') options.list = true;
    else if (arg.startsWith('--')) {
      console.error(`❌ Argumento desconhecido: ${arg}`);
      console.error('   Use --json, --list e/ou caminhos-alvo.');
      process.exit(2);
    } else options.targets.push(arg);
  }
  if (options.targets.length === 0) options.targets = DEFAULT_TARGETS;
  return options;
}

/** Caminho é de teste ou fora de escopo? */
function isExcluded(relativePath) {
  const p = relativePath.replace(/\\/g, '/');
  if (/(^|\/)e2e\//.test(p)) return true;
  if (/\.d\.ts$/.test(p)) return true;
  if (/\.(test|spec)\.tsx?$/.test(p)) return true;
  if (/(^|\/)(__tests__|tests)\//.test(p)) return true;
  return false;
}

function collectFiles(target) {
  const files = [];
  if (statSync(target).isFile()) {
    return /\.tsx?$/.test(target) && !isExcluded(target) ? [target] : [];
  }
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const full = path.join(dir, name);
      const st = statSync(full);
      if (st.isDirectory()) walk(full);
      else if (/\.tsx?$/.test(name) && !isExcluded(full)) files.push(full);
    }
  };
  walk(target);
  return files;
}

/** Há um bloco TSDoc/JSDoc como comentário líder da declaração? */
function hasJsDoc(node, sf) {
  const ranges = ts.getLeadingCommentRanges(sf.text, node.getFullStart()) ?? [];
  return ranges.some((r) => sf.text.slice(r.pos, r.end).startsWith('/**'));
}

/** Nomes exportados por uma declaração de nível de módulo. */
function exportedNames(stmt, isDefault) {
  if (ts.isVariableStatement(stmt)) {
    return stmt.declarationList.declarations
      .filter((d) => ts.isIdentifier(d.name))
      .map((d) => d.name.text);
  }
  if (
    ts.isFunctionDeclaration(stmt) ||
    ts.isClassDeclaration(stmt) ||
    ts.isInterfaceDeclaration(stmt) ||
    ts.isTypeAliasDeclaration(stmt) ||
    ts.isEnumDeclaration(stmt)
  ) {
    return [stmt.name ? stmt.name.text : isDefault ? '<default>' : '<anonymous>'];
  }
  if (ts.isExportDeclaration(stmt) && stmt.exportClause && ts.isNamedExports(stmt.exportClause)) {
    return stmt.exportClause.elements.map((e) => e.name.text);
  }
  return [];
}

function scanFile(file) {
  const text = readFileSync(file, 'utf8');
  const scriptKind = file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, scriptKind);
  const missing = [];
  let total = 0;

  for (const stmt of sf.statements) {
    const mods = ts.canHaveModifiers(stmt) ? ts.getModifiers(stmt) : undefined;
    const isExport = mods?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword);
    if (!isExport) continue;
    const isDefault = mods?.some((m) => m.kind === ts.SyntaxKind.DefaultKeyword);
    const names = exportedNames(stmt, isDefault);
    total += names.length;
    if (!hasJsDoc(stmt, sf)) missing.push(...names);
  }
  return { file, total, missing };
}

function main() {
  const options = parseArgs(process.argv.slice(2));

  const files = options.targets.flatMap((t) => collectFiles(t));
  const scans = files.map(scanFile);
  const results = scans.filter((r) => r.missing.length > 0);
  const totalExports = scans.reduce((sum, r) => sum + r.total, 0);
  const missingTotal = scans.reduce((sum, r) => sum + r.missing.length, 0);

  const report = {
    targets: options.targets,
    filesScanned: files.length,
    totalExports,
    documented: totalExports - missingTotal,
    missingTotal,
    missingByFile: results.map((r) => ({ file: r.file.replace(/\\/g, '/'), names: r.missing })),
  };

  if (options.json) {
    console.log(JSON.stringify(report, null, 2));
  } else if (missingTotal === 0) {
    console.log(
      `✓ Todos os ${totalExports} exports públicos dos alvos estão documentados ` +
        `(${files.length} arquivos varridos).`,
    );
  } else {
    console.error(`❌ ${missingTotal} de ${totalExports} export(s) público(s) sem TSDoc/JSDoc:`);
    for (const r of results) {
      console.error(`  ${r.file.replace(/\\/g, '/')}`);
      for (const name of r.missing) console.error(`    - ${name}`);
    }
    console.error('');
    console.error(
      'Adicione um bloco `/** … */` (descrição + @param/@returns/@throws quando aplicável,',
    );
    console.error('e exemplo request/response nas rotas principais) acima de cada export.');
  }

  if (options.list) return;
  process.exitCode = missingTotal === 0 ? 0 : 1;
}

main();
