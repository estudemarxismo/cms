#!/usr/bin/env node
// Guard de versão idêntica do @estudemarxismo/shared nos dois consumidores.
//
// Contrato (idêntico ao script do repositório `estudemarxismo/site` — não divergir):
//   - Lê o pin LOCAL de `pkg.dependencies['@estudemarxismo/shared']` do `package.json` do repo;
//     exige pin EXATO (`/^\d+\.\d+\.\d+$/`) — `^`/`~`/`*` = falha com mensagem clara.
//   - Determina o OUTRO consumidor via `process.env.GITHUB_REPOSITORY`
//     (`estudemarxismo/cms` → `estudemarxismo/site`; `estudemarxismo/site` → `estudemarxismo/cms`).
//   - Busca `https://api.github.com/repos/<outro>/contents/package.json?ref=main`
//     com `Authorization: Bearer ${SHARED_PIN_GUARD_TOKEN}` (Accept: application/vnd.github.raw+json).
//     Se a raiz do outro repo não declarar o pacote (monorepo, como o CMS), cai para os
//     `workspaces` remotos — garantindo que o MESMO script funcione nos dois sentidos.
//   - Iguais  → exit 0 com `✓ pin idêntico (<versao>) em <local> e <outro>`.
//   - Diferentes → exit 1 com mensagem PT-BR explicando o drift e como corrigir.
//   - Sem `SHARED_PIN_GUARD_TOKEN` → exit 1 com "secret SHARED_PIN_GUARD_TOKEN ausente".
//
// Observação CMS (monorepo): o pin não vive no `package.json` da raiz, e sim nos
// pacotes dos workspaces (`apps/api`, `apps/web`). A leitura local, portanto, usa o
// `package.json` da raiz quando ele declara o pacote e, caso contrário, cai para os
// `workspaces` declarados na raiz — exigindo que todas as declarações locais coincidam.
// No `estudemarxismo/site` (pacote único) esse fallback é inerte: o pin está na raiz.
//
// Node puro, sem dependências (usa `fetch` global do Node 24).

import { readFileSync, readdirSync, existsSync } from 'node:fs';
import path from 'node:path';

const DEP = '@estudemarxismo/shared';
const EXACT_PIN = /^\d+\.\d+\.\d+$/;
const OTHER_CONSUMER_BY_REPO = {
  'estudemarxismo/cms': 'estudemarxismo/site',
  'estudemarxismo/site': 'estudemarxismo/cms',
};

/** Encerra com falha (exit 1) imprimindo a mensagem em PT-BR. */
function fail(lines) {
  for (const line of [].concat(lines)) console.error(line);
  process.exit(1);
}

/** Lê e faz JSON.parse de um package.json; devolve null se o arquivo não existir. */
function readJson(file) {
  if (!existsSync(file)) return null;
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch (error) {
    fail(`❌ Não foi possível ler ${path.relative(process.cwd(), file)}: ${error.message}`);
  }
}

/** Extrai o pin declarado em `dependencies` de um objeto package.json. */
function pinOf(pkg) {
  return pkg?.dependencies?.[DEP];
}

/**
 * Resolve o pin local + a(s) origem(ns) onde ele foi declarado.
 * Prioriza o `package.json` da raiz; se ele não declarar o pacote, varre os
 * `workspaces` (ex.: `apps/*`) para o caso monorepo (CMS).
 */
function resolveLocalPin(repoRoot) {
  const rootPkgPath = path.join(repoRoot, 'package.json');
  const rootPkg = readJson(rootPkgPath);
  if (!rootPkg) {
    fail(`❌ package.json da raiz não encontrado em ${repoRoot}.`);
  }

  const rootPin = pinOf(rootPkg);
  if (rootPin !== undefined) {
    return { pin: rootPin, sources: ['package.json'] };
  }

  const globs = Array.isArray(rootPkg.workspaces) ? rootPkg.workspaces : [];
  const sources = [];
  const pins = new Set();
  for (const glob of globs) {
    // Suporta o formato simples `<dir>/*` (suficiente para o layout atual).
    const starIdx = glob.indexOf('*');
    const baseDir = path.join(repoRoot, starIdx === -1 ? glob : glob.slice(0, starIdx));
    const dirs = starIdx === -1 ? [baseDir] : listDirs(baseDir);
    for (const dir of dirs) {
      const pkgPath = path.join(dir, 'package.json');
      const pin = pinOf(readJson(pkgPath));
      if (pin !== undefined) {
        pins.add(pin);
        sources.push(path.relative(repoRoot, pkgPath).split(path.sep).join('/'));
      }
    }
  }

  if (sources.length === 0) {
    fail([
      `❌ ${DEP} não está declarado em nenhum package.json do repositório.`,
      `   Adicione "${DEP}": "<versão exata>" em dependencies.`,
    ]);
  }
  if (pins.size !== 1) {
    fail([
      `❌ ${DEP} é declarado com versões divergentes DENTRO deste repositório:`,
      ...sources.map((s) => `   - ${s}`),
      `   Versões encontradas: ${[...pins].join(', ')}.`,
      `   Unifique o pin antes de comparar com o outro consumidor.`,
    ]);
  }

  return { pin: [...pins][0], sources };
}

/** Lista subdiretórios (não recursivo) de `dir`. */
function listDirs(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => path.join(dir, entry.name));
}

// --- Acesso ao GitHub Contents API (para o repositório do OUTRO consumidor) -------

const API_BASE = 'https://api.github.com';

function apiHeaders(token, accept) {
  return {
    Authorization: `Bearer ${token}`,
    Accept: accept,
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'estudemarxismo-shared-pin-guard',
  };
}

/** GET `contents/<repoPath>?ref=main`; devolve null em 404. `raw`=true → texto cru. */
async function getContents(other, repoPath, token, raw) {
  const url = `${API_BASE}/repos/${other}/contents/${repoPath}?ref=main`;
  const res = await fetch(url, {
    headers: apiHeaders(token, raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json'),
  });
  if (res.status === 404) return null;
  if (!res.ok) {
    fail([
      `❌ Falha ao consultar ${url}: HTTP ${res.status} ${res.statusText}.`,
      `   Verifique se o SHARED_PIN_GUARD_TOKEN tem acesso de leitura a ${other}.`,
    ]);
  }
  return raw ? res.text() : res.json();
}

/** Lê e faz JSON.parse de `<other>/<repoPath>` (aceita o header raw); null se ausente. */
async function fetchPkgFromRepo(other, repoPath, token) {
  const raw = await getContents(other, repoPath, token, true);
  if (raw === null) return null;
  try {
    return JSON.parse(raw);
  } catch (error) {
    fail(`❌ Conteúdo remoto de ${other}/${repoPath} não é JSON válido: ${error.message}`);
  }
}

/**
 * Resolve o pin do outro consumidor. Rota primária: `package.json` da raiz
 * (contrato). Se a raiz não declarar o pacote — caso monorepo, como o CMS —
 * cai para os `workspaces` do repositório remoto, exigindo que coincidam.
 */
async function fetchRemotePin(other, token) {
  const rootPkg = await fetchPkgFromRepo(other, 'package.json', token);
  if (!rootPkg) {
    fail(`❌ package.json não encontrado na raiz de ${other} (ref main).`);
  }

  const rootPin = pinOf(rootPkg);
  if (rootPin !== undefined) return rootPin;

  const globs = Array.isArray(rootPkg.workspaces) ? rootPkg.workspaces : [];
  const pins = new Set();
  for (const glob of globs) {
    const starIdx = glob.indexOf('*');
    if (starIdx === -1) {
      const pin = pinOf(await fetchPkgFromRepo(other, `${glob}/package.json`, token));
      if (pin !== undefined) pins.add(pin);
      continue;
    }
    const base = glob.slice(0, starIdx).replace(/\/+$/, '');
    const listing = await getContents(other, base, token, false);
    if (!Array.isArray(listing)) continue;
    for (const entry of listing) {
      if (entry.type !== 'dir') continue;
      const pin = pinOf(await fetchPkgFromRepo(other, `${entry.path}/package.json`, token));
      if (pin !== undefined) pins.add(pin);
    }
  }

  if (pins.size === 0) {
    fail([
      `❌ ${DEP} não está declarado em nenhum package.json de ${other} (ref main).`,
      `   Confirme que o pacote é consumido no topo do manifesto ou em um workspace.`,
    ]);
  }
  if (pins.size > 1) {
    fail([
      `❌ ${DEP} está declarado com versões divergentes dentro de ${other}: ${[...pins].join(', ')}.`,
    ]);
  }
  return [...pins][0];
}

async function main() {
  const repoRoot = process.cwd();
  const { pin: localPin, sources } = resolveLocalPin(repoRoot);

  // 1) Exigir pin exato local.
  if (!EXACT_PIN.test(String(localPin))) {
    fail([
      `❌ Pin local de ${DEP} não é exato: "${localPin}" (em ${sources.join(', ')}).`,
      `   Use uma versão exata "X.Y.Z" — ${'`^`'}/${'`~`'}/${'`*`'} e ranges são proibidos`,
      `   para garantir que os dois consumidores rodem a MESMA versão do pacote.`,
    ]);
  }

  // 2) Determinar o outro consumidor.
  const self = process.env.GITHUB_REPOSITORY;
  const other = OTHER_CONSUMER_BY_REPO[self];
  if (!other) {
    fail([
      `❌ GITHUB_REPOSITORY="${self ?? ''}" não é reconhecido.`,
      `   Esperado "estudemarxismo/cms" ou "estudemarxismo/site".`,
      `   Em CI o GitHub define essa variável automaticamente; localmente, exporte-a.`,
    ]);
  }

  // 3) Exigir o token.
  const token = process.env.SHARED_PIN_GUARD_TOKEN;
  if (!token) {
    fail([
      `❌ secret SHARED_PIN_GUARD_TOKEN ausente.`,
      `   Configure o secret SHARED_PIN_GUARD_TOKEN no repositório (Settings → Secrets and`,
      `   variables → Actions) com um token que tenha leitura de conteúdo do repositório ${other}.`,
    ]);
  }

  // 4) Buscar o pin do outro consumidor (raiz; fallback p/ workspaces em monorepo).
  const remotePin = await fetchRemotePin(other, token);

  // 5) Exigir pin exato remoto.
  if (!EXACT_PIN.test(String(remotePin))) {
    fail([
      `❌ Pin remoto de ${DEP} não é exato: "${remotePin}" (em ${other}).`,
      `   O outro consumidor deve fixar uma versão exata "X.Y.Z".`,
    ]);
  }

  // 6) Comparar.
  if (localPin === remotePin) {
    console.log(`✓ pin idêntico (${localPin}) em ${self} e ${other}`);
    process.exit(0);
  }

  fail([
    `❌ Drift de versão de ${DEP}: os consumidores estão dessincronizados.`,
    `   - ${self}: ${localPin}`,
    `   - ${other}: ${remotePin}`,
    ``,
    `   Como corrigir: alinhe o pin exato "${DEP}" nos dois repositórios.`,
    `   1. Escolha a versão publicada no GitHub Packages que ambos devem consumir.`,
    `   2. Atualize "${DEP}": "<versão>" em ${self} e ${other}.`,
    `   3. Abra/merge PRs de forma coordenada para que os CIs fiquem verdes simultaneamente.`,
  ]);
}

main().catch((error) => {
  fail([`❌ Erro inesperado no guard: ${error?.stack || error}`]);
});
