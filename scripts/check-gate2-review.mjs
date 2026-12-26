#!/usr/bin/env node
// check-gate2-review.mjs — GATE 2 técnico (report-only | enforce)
//
// Exige, para um PR que NÃO é docs-only, um parecer do @sec já presente na base
// (`docs/reviews/<feature>-review.md`) com `verdict: APROVADO` cobrindo o head do
// PR. Substitui a trava puramente procedural do GATE 2 por uma verificação
// mecânica que o GitHub pode exigir como status check.
//
// Espelha a convenção documentada em `docs/reviews/README.md`:
//   - `range: <base>..<head>` (SHAs completos) e/ou `head: <sha>`;
//   - `verdict: APROVADO`;
//   - o parecer vive na base (entra por PR docs-only ANTES do PR de código).
//
// Anti-forja (P1 do parecer `gate2-base-ref-cms`; card `t_3625ab93`,
// estudemarxismo/site#113): o parecer é lido EXCLUSIVAMENTE do
// ref alvo (`GATE2_TARGET_REF`, ex.: `origin/main`) — nunca da árvore do PR. Um
// PR que inclua `docs/reviews/<x>-review.md` forjado no seu próprio diff (com
// `verdict: APROVADO`, `pr: "#N"` e `head:` de um commit anterior) NÃO conta como
// parecer: o gate só enxerga os pareceres que já estão na base, como a allowlist.
//
// Regras:
//   - isento: PR authored por bot (dependabot/renovate), draft, ou com um rótulo
//     de isenção (`GATE2_EXEMPT_LABELS`), ou PR cujos arquivos estejam TODOS na
//     allowlist `docs/release-paths.txt` (docs-only);
//   - aprovado: existe parecer APROVADO cujo head revisado é o head do PR — ou um
//     ancestral do head cujo drift (commits entre o review e o head) toca só a
//     allowlist (ex.: o @documentador sincroniza docs depois do review);
//   - parecer que declara `pr: "#N"` só vale para AQUELE PR (evita casar um review
//     antigo cujo range é ancestral de um PR novo).
//
// Modos: `report` (default) NUNCA falha o job — só reporta (annotation + summary);
//        `enforce` falha (exit 1) quando falta o parecer. Virar blocking = colocar
//        o job em `required_status_checks` do ruleset, com OK do PO.
//
// Uso local: node scripts/check-gate2-review.mjs --repo estudemarxismo/cms \
//   --pr 186 --base <sha> --head <sha> --author opedropontes --mode enforce

import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';

const argv = process.argv.slice(2);
const arg = (name, def) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && argv[i + 1] !== undefined ? argv[i + 1] : def;
};

const REPO = arg('repo', process.env.GITHUB_REPOSITORY || '');
const PR_NUMBER = String(arg('pr', process.env.PR_NUMBER || '')).trim();
const BASE_SHA = String(arg('base', process.env.BASE_SHA || '')).trim();
const HEAD_SHA = String(arg('head', process.env.HEAD_SHA || '')).trim();
const AUTHOR = String(arg('author', process.env.PR_AUTHOR || '')).trim();
const DRAFT = /^(true|1)$/i.test(String(arg('draft', process.env.PR_DRAFT || 'false')));
const LABELS = String(arg('labels', process.env.PR_LABELS || ''))
  .split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
const MODE = String(arg('mode', process.env.GATE2_MODE || 'report')).toLowerCase();
const TARGET_REF = String(arg('target', process.env.GATE2_TARGET_REF || 'origin/main')).trim();
const ALLOWLIST_PATH = String(arg('allowlist', process.env.GATE2_ALLOWLIST_PATH || 'docs/release-paths.txt')).trim();
const EXEMPT_LABELS = String(process.env.GATE2_EXEMPT_LABELS || 'gate2-exempt,skip-gate2')
  .split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
const BOT_AUTHORS = ['dependabot[bot]', 'dependabot', 'app/dependabot', 'renovate[bot]', 'github-actions[bot]'];
const DEFAULT_ALLOWLIST = ['docs/**', 'CHANGELOG.md'];

const git = (args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const tryGit = (args) => { try { return git(args); } catch { return null; } };

function globToRe(pat) {
  let out = '';
  for (let i = 0; i < pat.length;) {
    const c = pat[i];
    if (c === '*') {
      if (pat[i + 1] === '*') {
        if (pat[i + 2] === '/') { out += '(?:.*/)?'; i += 3; } else { out += '.*'; i += 2; }
      } else { out += '[^/]*'; i += 1; }
      continue;
    }
    if (c === '?') { out += '[^/]'; i += 1; continue; }
    out += /[.+^${}()|[\]\\]/.test(c) ? '\\' + c : c;
    i += 1;
  }
  return new RegExp('^' + out + '$');
}

function loadAllowlist() {
  // Lê EXCLUSIVAMENTE do ref alvo. Sem fallback para o cwd (árvore do PR):
  // um ref alvo sem a allowlist cai na default — nunca na allowlist do PR.
  const raw = tryGit(['show', `${TARGET_REF}:${ALLOWLIST_PATH}`]) ?? null;
  if (!raw) return { patterns: DEFAULT_ALLOWLIST.slice(), source: `default (${ALLOWLIST_PATH} ausente no ref alvo)` };
  const patterns = raw.split(/\r?\n/)
    .map((l) => l.replace(/#.*$/, '').trim())
    .filter(Boolean);
  return { patterns: patterns.length ? patterns : DEFAULT_ALLOWLIST.slice(), source: `${TARGET_REF}:${ALLOWLIST_PATH}` };
}

const isAllowlisted = (file, patterns) => patterns.some((p) => globToRe(p).test(file));

function parseFrontMatter(text) {
  if (!text || !text.startsWith('---')) return null;
  const end = text.indexOf('\n---', 3);
  if (end < 0) return null;
  const fm = {};
  for (const line of text.slice(3, end).split(/\r?\n/)) {
    const m = /^([A-Za-z_][A-Za-z0-9_]*):\s*(.*)$/.exec(line);
    if (!m) continue;
    let v = m[2].trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    fm[m[1]] = v;
  }
  return fm;
}

const reviewedHeadOf = (fm) => {
  if (fm.head && /^[0-9a-f]{7,64}$/i.test(fm.head)) return fm.head;
  if (fm.range && fm.range.includes('..')) {
    const right = fm.range.split('..').pop().trim();
    if (/^[0-9a-f]{7,64}$/i.test(right)) return right;
  }
  return null;
};

const prNumberOf = (fm) => {
  if (!fm.pr) return null;
  const m = /#?(\d+)/.exec(fm.pr);
  return m ? m[1] : null;
};

function listReviewDocs() {
  return (tryGit(['ls-tree', '-r', '--name-only', TARGET_REF, '--', 'docs/reviews']) || '')
    .split(/\r?\n/).filter((f) => f.endsWith('-review.md'));
}

function readDoc(path) {
  // Lê EXCLUSIVAMENTE do ref alvo (`GATE2_TARGET_REF:path`). Sem fallback para o
  // disco/cwd: o caminho vem de `ls-tree <ref alvo>` e um `git show` que falhe
  // devolve `null` (candidato descartado). A árvore do PR (cwd) nunca é
  // consultada — nem quando o `git show` do ref alvo falha.
  return tryGit(['show', `${TARGET_REF}:${path}`]) ?? null;
}

function isAncestorSafe(anc, desc) {
  try { execFileSync('git', ['merge-base', '--is-ancestor', anc, desc], { stdio: 'ignore' }); return true; }
  catch { return false; }
}

function main() {
  const out = { exempt: null, matched: null, candidates: [], problems: [] };

  if (DRAFT) { out.exempt = 'PR em draft'; }
  if (!out.exempt && BOT_AUTHORS.includes(AUTHOR.toLowerCase())) out.exempt = `autor bot (${AUTHOR})`;
  if (!out.exempt) {
    const hit = LABELS.filter((l) => EXEMPT_LABELS.includes(l));
    if (hit.length) out.exempt = `rótulo de isenção (${hit.join(', ')})`;
  }

  if (!HEAD_SHA || !BASE_SHA) out.problems.push('BASE_SHA/HEAD_SHA ausentes (evento não é pull_request?)');

  const allow = loadAllowlist();
  let changed = [];
  if (!out.exempt && BASE_SHA && HEAD_SHA) {
    const mb = tryGit(['merge-base', BASE_SHA, HEAD_SHA]) || BASE_SHA;
    changed = (tryGit(['diff', '--name-only', mb, HEAD_SHA]) || '').split(/\r?\n/).filter(Boolean);
    if (changed.length && changed.every((f) => isAllowlisted(f, allow.patterns))) {
      out.exempt = `docs-only (${changed.length} arquivo(s) na allowlist ${allow.source})`;
    }
  }

  if (!out.exempt && !out.problems.length && changed.length === 0) {
    out.problems.push('diff vazio — nada a verificar (isento de fato)');
    out.exempt = 'diff vazio';
  }

  const all = listReviewDocs();

  if (!out.exempt && !out.problems.length) {
    for (const path of all) {
      const text = readDoc(path);
      const fm = parseFrontMatter(text || '');
      if (!fm) { out.candidates.push({ path, skip: 'sem frontmatter' }); continue; }
      if (String(fm.verdict || '').trim().toUpperCase() !== 'APROVADO') {
        out.candidates.push({ path, skip: `verdict=${fm.verdict || '?'}` }); continue;
      }
      const docPr = prNumberOf(fm);
      if (docPr && docPr !== PR_NUMBER) { out.candidates.push({ path, skip: `pr=#${docPr} ≠ #${PR_NUMBER}` }); continue; }
      const rh = reviewedHeadOf(fm);
      if (!rh) { out.candidates.push({ path, skip: 'sem head/range utilizável' }); continue; }
      if (rh === HEAD_SHA) { out.matched = { path, why: `head ${rh.slice(0, 12)} = head do PR` }; break; }
      if (!docPr) { out.candidates.push({ path, skip: `head ${rh.slice(0, 12)} ≠ head do PR e sem pr:` }); continue; }
      if (!isAncestorSafe(rh, HEAD_SHA)) {
        out.candidates.push({ path, skip: `head ${rh.slice(0, 12)} não é ancestral do head do PR` }); continue;
      }
      const drift = (tryGit(['diff', '--name-only', rh, HEAD_SHA]) || '').split(/\r?\n/).filter(Boolean);
      const bad = drift.filter((f) => !isAllowlisted(f, allow.patterns));
      if (bad.length === 0) {
        out.matched = { path, why: `head ${rh.slice(0, 12)} é ancestral; drift pós-review docs-only (${drift.length} arquivo(s))` };
        break;
      }
      out.candidates.push({ path, skip: `drift pós-review toca código: ${bad.slice(0, 3).join(', ')}${bad.length > 3 ? '…' : ''}` });
    }
  }

  render(out, allow);
}

function render(out, allow) {
  const ok = Boolean(out.exempt || out.matched) && out.problems.length === 0;
  const lines = [];
  lines.push('# GATE 2 — parecer do @sec');
  lines.push('');
  lines.push(`- **Repositório:** \`${REPO || '(local)'}\` · **PR:** #${PR_NUMBER || '?'} · **head:** \`${HEAD_SHA || '?'}\``);
  lines.push(`- **Modo:** \`${MODE}\` · **Allowlist:** \`${allow.source}\` (${allow.patterns.join(', ')})`);
  lines.push('');
  if (ok) {
    lines.push(out.exempt ? `## ✅ Isento — ${out.exempt}` : `## ✅ Parecer APROVADO localizado — \`${out.matched.path}\` (${out.matched.why})`);
  } else {
    lines.push('## ❌ Sem parecer `APROVADO` cobrindo este head');
    lines.push('');
    lines.push('O GATE 2 exige `docs/reviews/<feature>-review.md` com `verdict: APROVADO` cujo');
    lines.push('`range`/`head` cubra o head deste PR (o parecer entra na `main` por PR docs-only');
    lines.push('**antes** do PR de código). Candidatos avaliados:');
    lines.push('');
    if (!out.candidates.length) lines.push('- _(nenhum arquivo `docs/reviews/*-review.md` visível em `' + TARGET_REF + '`)_');
    for (const c of out.candidates) lines.push(`- \`${c.path}\` — ${c.skip}`);
    for (const p of out.problems) lines.push(`- ⚠️ ${p}`);
  }
  const title = ok
    ? out.exempt ? `GATE 2: isento — ${out.exempt}` : `GATE 2: parecer APROVADO (${out.matched.path})`
    : 'GATE 2: falta parecer @sec APROVADO para este head';
  const text = lines.join('\n');

  console.log(text);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, text + '\n');
  if (process.env.GITHUB_ACTIONS === 'true') {
    const kind = ok ? 'notice' : (MODE === 'enforce' ? 'error' : 'warning');
    console.log(`::${kind} title=${JSON.stringify(title)}::${text.replace(/\n/g, '%0A')}`);
  }

  const fail = !ok && MODE === 'enforce';
  const rc = fail ? 1 : 0;
  if (!ok && MODE !== 'enforce') {
    console.log('\n[report-only] NÃO bloqueia: `GATE2_MODE=report`. Para tornar blocking, usar `enforce` + exigir este check no ruleset (OK do PO).');
  }
  console.log(`\nRESULT: ${ok ? 'PASS' : (fail ? 'FAIL' : 'REPORT')} (exit ${rc})`);
  process.exit(rc);
}

main();
