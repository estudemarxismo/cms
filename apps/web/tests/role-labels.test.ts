/**
 * Anti-drift do achado A13 do parecer `redesign-shell-dashboard` (issue #198):
 * o mapa de rótulo de papel (`{ escritor: 'Escritor', revisor: 'Editor',
 * webmaster: 'Webmaster' }`) tem uma única fonte em `apps/web/src/lib/role-labels.ts`.
 *
 * No head `96390d9` (PR #206) o mesmo mapa existia em 3 arquivos (`App.tsx`,
 * `components/shell/AppSidebar.tsx` e `components/LoginScreen.tsx`).
 */
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { USER_ROLES, type UserRole } from '@estudemarxismo/shared';
import { ROLE_LABELS, roleLabel } from '../src/lib/role-labels.js';

const WEB_SRC = path.resolve('apps/web/src');

/** Lê um arquivo de `apps/web/src` com EOL normalizado para `\n`. */
function readSrc(rel: string): string {
  return fs.readFileSync(path.join(WEB_SRC, rel), 'utf-8').replace(/\r\n/g, '\n');
}

/** Lista todos os arquivos de `apps/web/src` (recursivo, ordem estável). */
function listSrcFiles(dir = WEB_SRC): string[] {
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .flatMap((entry) => {
      const full = path.join(dir, entry.name);
      return entry.isDirectory() ? listSrcFiles(full) : [full];
    })
    .sort();
}

/** Caminho relativo a `apps/web/src` com separador POSIX. */
function rel(file: string): string {
  return path.relative(WEB_SRC, file).replace(/\\/g, '/');
}

describe('ROLE_LABELS / roleLabel — fonte única do rótulo de papel', () => {
  it('mapeia os três papéis para o rótulo de exibição', () => {
    expect(ROLE_LABELS).toEqual({
      escritor: 'Escritor',
      revisor: 'Editor',
      webmaster: 'Webmaster',
    });
  });

  it('cobre exatamente os papéis do contrato USER_ROLES', () => {
    expect(Object.keys(ROLE_LABELS).sort()).toEqual([...USER_ROLES].sort());
  });

  it('roleLabel devolve o rótulo de cada papel do contrato', () => {
    expect(USER_ROLES.map((role) => roleLabel(role))).toEqual(
      USER_ROLES.map((role) => ROLE_LABELS[role]),
    );
    expect(roleLabel('revisor')).toBe('Editor');
  });

  it('roleLabel cai no código cru quando o papel vem fora do contrato', () => {
    expect(roleLabel('desconhecido' as UserRole)).toBe('desconhecido');
  });

  it("o literal `revisor: 'Editor'` só existe em lib/role-labels.ts", () => {
    const hits = listSrcFiles()
      .filter((file) => /revisor\s*:\s*['"]Editor['"]/.test(fs.readFileSync(file, 'utf-8')))
      .map(rel);
    expect(hits).toEqual(['lib/role-labels.ts']);
  });

  it.each([
    ['App.tsx', './lib/role-labels.js'],
    ['components/LoginScreen.tsx', '../lib/role-labels.js'],
    ['components/shell/AppSidebar.tsx', '../../lib/role-labels.js'],
  ])('%s importa o rótulo de %s', (file, specifier) => {
    expect(readSrc(file)).toContain(`'${specifier}'`);
  });
});
