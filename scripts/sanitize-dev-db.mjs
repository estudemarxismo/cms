#!/usr/bin/env node
/**
 * Sanitiza o SQLite de **desenvolvimento** do CMS para a política de fixtures do repo
 * (LGPD — achado A7 do review `autenticacao-rbac`).
 *
 * ## Por que existe
 * `apps/api/data/cms-dev.db` (gitignored) guardava e-mails **reais** de colaboradores
 * (`@estudemarxismo.com.br`, `@proton.me`), enquanto `docs/arquitetura-cms.md`
 * (§ Higiene de fixtures) exige o TLD reservado `.test` (RFC 2606) em qualquer dado de
 * teste — e o banco de dev é dado de teste. Apagar o arquivo resolveria o PII mas
 * perderia os rascunhos/mídia locais; este script reescreve **só** a identidade.
 *
 * ## Como (e por que assim)
 * - **Mapeamento derivado do papel, nunca do e-mail:** o alvo é
 *   `<role_code>@estudemarxismo.test` (com sufixo `2`, `3`… em colisão) e o nome vira
 *   `<Papel> de Teste`. Assim nenhum pedaço do endereço real (inclusive o local-part,
 *   que também é PII) precisa aparecer no código versionado.
 * - **Varredura genérica:** percorre todas as tabelas/colunas TEXT, então pega
 *   `users.email`, `audit_logs.actor_email_snapshot` **e** o e-mail embutido em
 *   `metadata_json` — não depende de uma lista de colunas que envelhece.
 * - **Fail-closed:** e-mail fora da política que não pertence a nenhum usuário não tem
 *   papel para gerar fixture → o script **aborta sem escrever nada** e manda mapear à mão.
 * - **Auditoria continua imutável:** as tabelas com trigger de imutabilidade
 *   (`audit_logs`, `revision_events`) têm o trigger derrubado e recriado **byte a byte**
 *   dentro da mesma transação; ao final, `UPDATE` nelas volta a abortar.
 * - **PII não sobrevive no arquivo:** após o commit roda `wal_checkpoint(TRUNCATE)` +
 *   `VACUUM` e confere os **bytes** do arquivo — `UPDATE` sozinho deixaria páginas livres
 *   com o texto antigo.
 * - **Backup antes:** cria (uma única vez) `<db>.bak-sanitize` com o estado anterior; nunca
 *   sobrescreve backup existente.
 *
 * ## Uso
 * ```bash
 * node scripts/sanitize-dev-db.mjs --dry-run        # só relata o que mudaria
 * node scripts/sanitize-dev-db.mjs                  # aplica no banco default de dev
 * node scripts/sanitize-dev-db.mjs --db /caminho/cms-dev.db --backup /caminho/x.bak
 * node scripts/sanitize-dev-db.mjs --json           # relatório legível por máquina
 * ```
 *
 * @module scripts/sanitize-dev-db
 */
import { DatabaseSync } from 'node:sqlite';
import { copyFileSync, existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

/** TLD reservado por RFC 2606 usado em toda fixture do repo. */
export const TEST_DOMAIN = 'estudemarxismo.test';

/** Rótulo humano do papel usado no nome de exibição da fixture. */
export const FIXTURE_ROLE_LABELS = {
  webmaster: 'Webmaster',
  escritor: 'Escritor',
  revisor: 'Revisor',
};

/**
 * Identidades de **máquina** (sem pessoa por trás) que podem manter o domínio real.
 * Não são PII: são atores técnicos que a API grava em auditoria.
 */
export const SERVICE_EMAILS = new Set(['github-webhook@estudemarxismo.com.br']);

/** Regex pragmática de e-mail (o suficiente para achar coluna TEXT com endereço). */
const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;

/**
 * Diz se o e-mail já respeita a política (TLD reservado `.test`).
 *
 * @param email Endereço a testar.
 * @returns `true` quando o domínio termina em `.test`.
 * @example
 * ```js
 * isFixtureEmail('webmaster@estudemarxismo.test'); // true
 * isFixtureEmail('webmaster@estudemarxismo.com.br'); // false
 * ```
 */
export function isFixtureEmail(email) {
  const at = email.lastIndexOf('@');
  return at !== -1 && email.slice(at + 1).toLowerCase().endsWith('.test');
}

/** Lista `{table, column}` de todas as colunas TEXT do banco (ignora tabelas internas). */
function textColumns(db) {
  const tables = db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
    .all();
  const columns = [];
  for (const { name } of tables) {
    for (const column of db.prepare(`PRAGMA table_info("${name}")`).all()) {
      if (String(column.type).toUpperCase() === 'TEXT') {
        columns.push({ table: name, column: column.name });
      }
    }
  }
  return columns;
}

/**
 * Coleta os e-mails que violam a política de fixtures (únicos, em ordem estável).
 *
 * @param dbPath Caminho do SQLite (aberto somente leitura).
 * @returns Lista de e-mails reais encontrados (sem duplicatas).
 * @throws {Error} Se o arquivo não existir.
 * @example
 * ```js
 * findOffendingEmails('apps/api/data/cms-dev.db'); // ['alguem@dominio-real.com']
 * ```
 */
export function findOffendingEmails(dbPath) {
  const db = new DatabaseSync(dbPath, { readOnly: true });
  try {
    return [...collectOffenders(db).keys()].sort();
  } finally {
    db.close();
  }
}

/** Varre todas as colunas TEXT e devolve `Map<emailReal, {table, column, count}>`. */
function collectOffenders(db) {
  const offenders = new Map();
  for (const { table, column } of textColumns(db)) {
    const rows = db
      .prepare(`SELECT "${column}" AS value FROM "${table}" WHERE "${column}" LIKE '%@%'`)
      .all();
    for (const { value } of rows) {
      if (typeof value !== 'string') continue;
      for (const email of value.match(EMAIL_RE) ?? []) {
        if (isFixtureEmail(email) || SERVICE_EMAILS.has(email.toLowerCase())) continue;
        const entry = offenders.get(email) ?? { table, column, count: 0 };
        entry.count += 1;
        offenders.set(email, entry);
      }
    }
  }
  return offenders;
}

/** Gera um e-mail de fixture livre para o papel (sufixo numérico em colisão). */
function fixtureFor(roleCode, taken) {
  const slug = String(roleCode || 'colaborador')
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '') || 'colaborador';
  for (let n = 1; ; n += 1) {
    const candidate = `${slug}${n === 1 ? '' : n}@${TEST_DOMAIN}`;
    if (!taken.has(candidate)) {
      taken.add(candidate);
      return candidate;
    }
  }
}

/**
 * Monta o plano `valorReal → fixture` (e-mail e nome de exibição) por usuário.
 *
 * O nome é trocado **por id** (não por replace textual): dois usuários podem
 * compartilhar o mesmo nome de exibição e um replace global cruzaria os papéis.
 *
 * @param db Conexão aberta do banco de dev.
 * @returns `{ users, emailMap, unmapped }` — `unmapped` são e-mails reais sem usuário.
 * @example
 * ```js
 * const plan = buildPlan(db);
 * plan.emailMap; // Map { 'webmaster@dominio-real' => 'webmaster@estudemarxismo.test' }
 * ```
 */
function buildPlan(db) {
  const rows = db
    .prepare('SELECT id, email, name, role_code FROM users ORDER BY created_at, id')
    .all();
  const taken = new Set(rows.map((u) => u.email.toLowerCase()).filter(isFixtureEmail));
  const emailMap = new Map();
  const users = [];

  for (const user of rows) {
    if (isFixtureEmail(user.email)) continue;
    const email = fixtureFor(user.role_code, taken);
    const label = FIXTURE_ROLE_LABELS[user.role_code] ?? 'Colaborador';
    emailMap.set(user.email, email);
    users.push({ id: user.id, from: { email: user.email, name: user.name }, to: { email, name: `${label} de Teste` } });
  }

  const unmapped = [...collectOffenders(db).keys()].filter((email) => !emailMap.has(email));
  return { users, emailMap, unmapped };
}

/** Executa as substituições de texto numa tabela/coluna, contando linhas tocadas. */
function applyReplacements(db, pairs) {
  let changed = 0;
  for (const { table, column } of textColumns(db)) {
    for (const [from, to] of pairs) {
      const result = db
        .prepare(`UPDATE "${table}" SET "${column}" = replace("${column}", ?, ?) WHERE instr("${column}", ?) > 0`)
        .run(from, to, from);
      changed += Number(result.changes ?? 0);
    }
  }
  return changed;
}

/**
 * Aplica o plano numa transação, contornando a imutabilidade da auditoria.
 *
 * Os triggers são derrubados com o SQL original guardado e recriados **byte a byte**
 * antes do commit — e um novo scan prova que não sobrou e-mail fora da política.
 *
 * @param db Conexão aberta do banco de dev.
 * @param plan Plano vindo de `buildPlan`.
 * @param report Relatório em construção (recebe `triggersRestored`).
 * @returns Número de linhas alteradas.
 * @throws {Error} Se ainda restar e-mail fora da política (faz ROLLBACK).
 * @example
 * ```js
 * rewriteIdentity(db, plan, report); // 140
 * ```
 */
function rewriteIdentity(db, plan, report) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const triggers = db
      .prepare("SELECT name, sql FROM sqlite_master WHERE type = 'trigger' AND sql IS NOT NULL")
      .all();
    for (const trigger of triggers) db.exec(`DROP TRIGGER "${trigger.name}"`);

    let changed = applyReplacements(db, [...plan.emailMap]);
    const updateUser = db.prepare('UPDATE users SET email = ?, name = ? WHERE id = ?');
    for (const user of plan.users) {
      updateUser.run(user.to.email, user.to.name, user.id);
      changed += 1;
    }

    for (const trigger of triggers) db.exec(trigger.sql);
    report.triggersRestored = triggers.map((t) => t.name);

    const remaining = [...collectOffenders(db).keys()];
    if (remaining.length > 0) {
      throw new Error(`Sobraram e-mails fora da política: ${remaining.join(', ')}`);
    }
    db.exec('COMMIT');
    return changed;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

/**
 * Conta quantas vezes cada string proibida ainda aparece **nos bytes** do arquivo.
 *
 * `UPDATE` deixa o valor antigo em páginas livres até o `VACUUM`; esta contagem é a
 * prova de que o PII saiu do arquivo, não só da tabela lógica.
 *
 * @param dbPath Caminho do SQLite já fechado (leitura crua do arquivo).
 * @param needles Strings que não podem mais existir.
 * @returns Mapa `string → ocorrências` (todas devem ser 0).
 * @example
 * ```js
 * countResidualBytes('apps/api/data/cms-dev.db', ['alguem@dominio-real']); // { 'alguem@dominio-real': 0 }
 * ```
 */
function countResidualBytes(dbPath, needles) {
  const raw = readFileSync(dbPath);
  return Object.fromEntries(
    needles.map((needle) => {
      const buffer = Buffer.from(needle, 'utf8');
      let count = 0;
      for (let at = raw.indexOf(buffer); at !== -1; at = raw.indexOf(buffer, at + 1)) count += 1;
      return [needle, count];
    }),
  );
}

/**
 * Sanitiza o banco de desenvolvimento: e-mails/nomes reais → fixtures `.test`.
 *
 * @param options `dbPath` (obrigatório), `backupPath`, `dryRun`.
 * @returns Relatório com e-mails antes/depois, linhas alteradas e triggers restaurados.
 * @throws {Error} Banco inexistente, API ainda escrevendo (WAL ocupado), e-mail real sem
 *   usuário correspondente (fail-closed) ou resíduo de PII após o VACUUM.
 * @example
 * ```js
 * const report = sanitizeDevDb({ dbPath: 'apps/api/data/cms-dev.db' });
 * report.after; // [] — nenhum e-mail fora da política
 * ```
 */
export function sanitizeDevDb({ dbPath, backupPath, dryRun = false }) {
  if (!existsSync(dbPath)) throw new Error(`Banco não encontrado: ${dbPath}`);
  const resolvedBackup = backupPath ?? `${dbPath}.bak-sanitize`;

  const db = new DatabaseSync(dbPath);
  const report = {
    dbPath,
    backupPath: resolvedBackup,
    backupCreated: false,
    backupReused: existsSync(resolvedBackup),
    dryRun,
    before: [],
    after: [],
    emailMap: {},
    namesChanged: [],
    changed: 0,
    triggersRestored: [],
    vacuumed: false,
    residualBytes: {},
  };

  try {
    // Snapshot consistente: sem WAL pendente o arquivo principal está completo.
    const checkpoint = db.prepare('PRAGMA wal_checkpoint(TRUNCATE)').get();
    if (checkpoint && Number(checkpoint.busy) !== 0) {
      throw new Error('O WAL está em uso (API rodando?). Pare o `dev:api` e rode de novo.');
    }

    const plan = buildPlan(db);
    report.before = [...collectOffenders(db).keys()].sort();
    report.emailMap = Object.fromEntries(plan.emailMap);
    report.namesChanged = plan.users.map((user) => ({ from: user.from.name, to: user.to.name }));

    if (plan.unmapped.length > 0) {
      throw new Error(
        `E-mail real sem usuário correspondente (não mapeado): ${plan.unmapped.join(', ')}. ` +
          'Cadastre a fixture à mão antes de resetar.',
      );
    }

    if (plan.users.length === 0) {
      report.after = [];
      return report;
    }
    if (dryRun) return report;

    if (!existsSync(resolvedBackup)) {
      copyFileSync(dbPath, resolvedBackup);
      report.backupCreated = true;
    }

    report.changed = rewriteIdentity(db, plan, report);

    // Reescreve o arquivo: páginas livres não podem guardar o texto antigo.
    db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
    db.exec('VACUUM');
    db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
    report.vacuumed = true;
    report.after = findOffendingEmails(dbPath);
    report.residualBytes = countResidualBytes(dbPath, [...plan.emailMap.keys()]);
    const residual = Object.entries(report.residualBytes).filter(([, count]) => count > 0);
    if (residual.length > 0) {
      throw new Error(`Resíduo no arquivo após o VACUUM: ${residual.map(([email]) => email).join(', ')}`);
    }
    return report;
  } finally {
    db.close();
  }
}

/** Resolve o caminho default do banco de dev a partir da raiz do monorepo. */
function defaultDbPath() {
  return path.resolve(process.cwd(), 'apps/api/data/cms-dev.db');
}

/** Ponto de entrada da CLI: aplica o reset e imprime o relatório. */
function main(argv) {
  if (argv.includes('--help') || argv.includes('-h')) {
    console.log('Uso: node scripts/sanitize-dev-db.mjs [--db <arquivo>] [--backup <arquivo>] [--dry-run] [--json]');
    return 0;
  }
  const option = (name) => {
    const at = argv.indexOf(name);
    return at !== -1 ? argv[at + 1] : undefined;
  };
  const dbPath = option('--db') ?? defaultDbPath();
  if (!existsSync(dbPath)) {
    console.error(`Banco não encontrado: ${dbPath}`);
    return 1;
  }
  const report = sanitizeDevDb({
    dbPath,
    backupPath: option('--backup'),
    dryRun: argv.includes('--dry-run'),
  });

  if (argv.includes('--json')) {
    console.log(JSON.stringify(report, null, 2));
    return 0;
  }
  const backupState = report.backupCreated ? 'criado agora' : report.backupReused ? 'reaproveitado' : 'será criado';
  console.log(`banco: ${report.dbPath}`);
  console.log(`backup: ${report.backupPath} (${backupState})`);
  console.log(`e-mails fora da política antes: ${report.before.length ? report.before.join(', ') : 'nenhum'}`);
  for (const [from, to] of Object.entries(report.emailMap)) console.log(`  ${from} -> ${to}`);
  for (const name of report.namesChanged) console.log(`  nome: ${name.from} -> ${name.to}`);
  console.log(`linhas alteradas: ${report.changed}${report.dryRun ? ' (dry-run: nada foi escrito)' : ''}`);
  if (report.dryRun) return 0;
  console.log(`triggers restaurados: ${report.triggersRestored.join(', ') || 'nenhum'}`);
  console.log(`e-mails fora da política depois: ${report.after.length ? report.after.join(', ') : 'nenhum'}`);
  console.log(
    `bytes residuais: ${statSync(dbPath).size} lidos, resíduo ${Object.values(report.residualBytes).reduce((a, b) => a + b, 0)}`,
  );
  return 0;
}

if (import.meta.url === `file:///${process.argv[1]?.replace(/\\/g, '/')}` || process.argv[1]?.endsWith('sanitize-dev-db.mjs')) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (error) {
    console.error(`[sanitize-dev-db] ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  }
}
