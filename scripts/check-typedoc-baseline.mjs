#!/usr/bin/env node
// Gate de Autodoc (TypeDoc) com baseline versionado — metodologia v2, decisão D9.
//
// O QUE FAZ
//   1. Roda o TypeDoc em modo "só validação" (`--emit none`, config `typedoc.json`)
//      e captura cada linha `[warning] …` / `[error] …` da saída.
//   2. Compara o CONJUNTO de warnings com `docs/typedoc-baseline.txt`:
//        - warning que não está no baseline  → exit 1 (é o gate: nenhum warning novo);
//        - warning do baseline que não ocorre mais → exit 1 ("o baseline só encolhe" —
//          corrija o arquivo com `npm run docs:baseline`, senão a dívida quitada
//          continua registrada e o número deixa de ser verdade);
//        - erro do TypeDoc (exit != 0) → exit 1, sempre.
//   3. `--write` regenera o baseline a partir do estado atual do código.
//   4. `--strict` roda o TypeDoc com `--treatWarningsAsErrors` (qualquer warning vira
//      erro na origem, sem consultar o baseline). Use quando o baseline está vazio.
//
// POR QUE BASELINE
//   O TSDoc já é obrigatório em 100% dos exports públicos do CMS (`check:exports-doc`,
//   #66), mas o gate é de PRESENÇA de docblock, não de correção: sobrou dívida herdada
//   (por exemplo `@param` documentando campos de um objeto que é um único parâmetro).
//   O baseline registra o que existe HOJE e impede que cresça. Ele é um burndown,
//   nunca uma anistia — cada linha aponta o dono da correção.
//
// NORMALIZAÇÃO
//   O caminho absoluto do repositório é substituído por `<repo>` e o prefixo
//   `[warning] `/`[error] ` é removido, para o baseline ser estável entre máquinas e
//   entre os dois repositórios que usam este script (idêntico em `cms` e `schemas`).
//
// Node puro, sem dependências. O TypeDoc é executado a partir do `node_modules` local
// (nunca `npx` remoto): a versão do gate é a do lockfile.

import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const BASELINE_FILE = path.join('docs', 'typedoc-baseline.txt');
const TYPEDOC_BIN = path.join('node_modules', 'typedoc', 'bin', 'typedoc');
const SUMMARY_PREFIX = 'Found ';

const argv = process.argv.slice(2);
const writeMode = argv.includes('--write');
const strictMode = argv.includes('--strict');
const repoRoot = process.cwd();

/** Remove códigos ANSI (o TypeDoc colore a saída mesmo quando não há TTY). */
const ANSI = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, 'g');

/** Executa o TypeDoc e devolve { raw, exitCode }. */
function runTypedoc() {
  const args = [TYPEDOC_BIN, '--emit', 'none'];
  if (strictMode) args.push('--treatWarningsAsErrors');
  const result = spawnSync(process.execPath, args, {
    cwd: repoRoot,
    encoding: 'utf8',
    env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0' },
  });
  const raw = `${result.stdout ?? ''}${result.stderr ?? ''}`;
  return { raw, exitCode: result.status ?? 1 };
}

/** Normaliza uma linha de log do TypeDoc para comparação estável. */
function normalize(line) {
  return line
    .replace(ANSI, '')
    .replace(/\[(warning|error)\]\s*/, '')
    .replaceAll(repoRoot, '<repo>')
    .replaceAll(repoRoot.replaceAll('\\', '/'), '<repo>')
    .trim();
}

/** Extrai warnings e erros (fora a linha de resumo "Found N errors and M warnings"). */
function parseLog(raw) {
  const warnings = new Set();
  const errors = new Set();
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.replace(ANSI, '').trim();
    if (trimmed.startsWith('[warning]')) {
      const text = normalize(trimmed);
      if (!text.startsWith(SUMMARY_PREFIX)) warnings.add(text);
    } else if (trimmed.startsWith('[error]')) {
      const text = normalize(trimmed);
      if (!text.startsWith(SUMMARY_PREFIX)) errors.add(text);
    }
  }
  return { warnings: [...warnings].sort(), errors: [...errors].sort() };
}

/** Lê o baseline versionado (linhas `#` e vazias são comentários). */
function readBaseline() {
  if (!existsSync(BASELINE_FILE)) return null;
  return readFileSync(BASELINE_FILE, 'utf8')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith('#'));
}

/** Escreve o baseline com cabeçalho datado. */
function writeBaseline(warnings) {
  const head = [
    '# Baseline do Autodoc (TypeDoc) — dívida herdada de docblock, versionada.',
    '#',
    '# Gerado por `npm run docs:baseline`. NÃO edite à mão: o arquivo é a saída do',
    '# TypeDoc no estado atual do código.',
    '#',
    '# Regra: o baseline SÓ ENCOLHE. Ele existe para o gate falhar em warning NOVO;',
    '# corrigiu a dívida, rode `npm run docs:baseline` para registrar o número menor.',
    '# Cada linha abaixo é um warning real do TypeDoc no commit em que o gate foi adotado.',
    '#',
    `# warnings: ${warnings.length}`,
    '',
  ];
  mkdirSync(path.dirname(BASELINE_FILE), { recursive: true });
  writeFileSync(BASELINE_FILE, [...head, ...warnings, ''].join('\n'), 'utf8');
}

function main() {
  if (!existsSync(TYPEDOC_BIN)) {
    console.error(`❌ TypeDoc não encontrado em ${TYPEDOC_BIN}. Rode \`npm ci\`.`);
    process.exit(1);
  }

  const { raw, exitCode } = runTypedoc();
  const { warnings, errors } = parseLog(raw);

  if (errors.length > 0 || exitCode !== 0) {
    console.error('❌ TypeDoc falhou:');
    for (const error of errors) console.error(`   [error] ${error}`);
    if (errors.length === 0) console.error(raw.trim());
    process.exit(1);
  }

  if (writeMode) {
    writeBaseline(warnings);
    console.log(`✓ baseline regravado: ${BASELINE_FILE} (${warnings.length} warning(s))`);
    for (const warning of warnings) console.log(`   · ${warning}`);
    return;
  }

  if (strictMode) {
    console.log(`✓ TypeDoc em modo estrito (--treatWarningsAsErrors): 0 warning`);
    return;
  }

  const baseline = readBaseline();
  if (baseline === null) {
    console.error(`❌ baseline ausente: ${BASELINE_FILE}`);
    console.error('   Gere com `npm run docs:baseline` e versione o arquivo.');
    process.exit(1);
  }

  const known = new Set(baseline);
  const current = new Set(warnings);
  const added = warnings.filter((warning) => !known.has(warning));
  const removed = baseline.filter((warning) => !current.has(warning));

  if (added.length > 0) {
    console.error(`❌ ${added.length} warning(s) NOVO(S) do TypeDoc (o gate aceita apenas o baseline):`);
    for (const warning of added) console.error(`   + ${warning}`);
    console.error('   Corrija o docblock. Se for dívida herdada aprovada, `npm run docs:baseline`');
    console.error('   (e justifique no PR). Baseline não é anistia.');
    process.exit(1);
  }

  if (removed.length > 0) {
    console.error(`❌ baseline desatualizado: ${removed.length} warning(s) do arquivo não ocorrem mais.`);
    for (const warning of removed) console.error(`   - ${warning}`);
    console.error('   O baseline só encolhe: rode `npm run docs:baseline` para registrar o número menor.');
    process.exit(1);
  }

  console.log(`✓ Autodoc sem warning novo (${warnings.length} no baseline, ${warnings.length} no código).`);
}

main();
