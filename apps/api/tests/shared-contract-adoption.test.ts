import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import ts from 'typescript';
import {
  CreateReviewCommentInputSchema,
  DraftDiffFieldSchema,
  DraftDiffLineSchema,
  DraftDiffSchema,
  DraftSchema,
  ReviewCommentSchema,
} from '@estudemarxismo/shared';
import { createApp } from '../src/app.js';
import { createDatabase } from '../src/db/client.js';

const WEBMASTER = 'webmaster@estudemarxismo.test';
const ESCRITOR = 'escritor@estudemarxismo.test';

interface Harness {
  req: (
    asEmail: string,
    path: string,
    init?: { method?: string; body?: unknown },
  ) => Promise<Response>;
  close: () => void;
}

/** Sobe a API em memória (produção: sem `dev-login`) com verifier por e-mail. */
function setupApp(): Harness {
  const { db, close } = createDatabase(':memory:', {
    initialWebmasterEmail: WEBMASTER,
    initialWebmasterName: 'Webmaster',
  });
  const app = createApp({
    db,
    nodeEnv: 'production',
    verifier: async (token) => ({ email: token.toLowerCase(), sub: `sub-${token.toLowerCase()}` }),
  });
  const req = async (
    asEmail: string,
    path: string,
    init: { method?: string; body?: unknown } = {},
  ): Promise<Response> =>
    app.request(path, {
      method: init.method ?? 'GET',
      headers: {
        'Cf-Access-Jwt-Assertion': asEmail,
        ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    });
  return { req, close };
}

/** Cria o escritor e um rascunho de `textos`; devolve o id da revisão. */
async function setupDraft(h: Harness): Promise<string> {
  const user = await h.req(WEBMASTER, '/api/users', {
    method: 'POST',
    body: { email: ESCRITOR, name: 'Escritor Um', role: 'escritor' },
  });
  expect(user.status).toBe(201);
  const draft = await h.req(ESCRITOR, '/api/drafts', {
    method: 'POST',
    body: {
      targetType: 'textos',
      slug: 'contrato-publicado',
      title: 'Título do rascunho',
      payload: { categoria: 'materialismo-historico' },
      bodyMdx: '## Intro',
    },
  });
  expect(draft.status).toBe(201);
  return ((await draft.json()) as { draft: { id: string } }).draft.id;
}

/** Formas publicadas que um tipo local não pode redeclarar (Issue #15-follow). */
const CONTRACT_SHAPES: Record<string, ReadonlySet<string>> = {
  Draft: new Set(Object.keys(DraftSchema.shape)),
  ReviewComment: new Set(Object.keys(ReviewCommentSchema.shape)),
  DraftDiff: new Set(Object.keys(DraftDiffSchema.shape)),
  DraftDiffField: new Set(Object.keys(DraftDiffFieldSchema.shape)),
  DraftDiffLine: new Set(Object.keys(DraftDiffLineSchema.shape)),
};

/** Nomes de membros de um `interface`/literal de tipo (index signature não tem nome). */
function memberNames(members: ts.NodeArray<ts.TypeElement>): Set<string> {
  const names = new Set<string>();
  for (const member of members) {
    if (member.name && ts.isIdentifier(member.name)) names.add(member.name.text);
  }
  return names;
}

/** Contrato publicado que o `interface` espelha — pelo nome ou por conter todos os campos. */
function mirroredInterface(stmt: ts.InterfaceDeclaration): string | null {
  if (CONTRACT_SHAPES[stmt.name.text]) return stmt.name.text;
  const members = memberNames(stmt.members);
  const base = Object.entries(CONTRACT_SHAPES).find(([, fields]) =>
    [...fields].every((field) => members.has(field)),
  );
  return base?.[0] ?? null;
}

/** Campos de `type X = Base & { ... }` já tipados pelo contrato publicado de `Base`. */
function mirroredAliasFields(stmt: ts.TypeAliasDeclaration): string[] {
  if (CONTRACT_SHAPES[stmt.name.text]) return [stmt.name.text];
  if (!ts.isIntersectionTypeNode(stmt.type)) return [];
  const hits: string[] = [];
  for (const part of stmt.type.types) {
    if (!ts.isTypeReferenceNode(part) || !ts.isIdentifier(part.typeName)) continue;
    const baseFields = CONTRACT_SHAPES[part.typeName.text];
    if (!baseFields) continue;
    for (const nested of stmt.type.types) {
      if (!ts.isTypeLiteralNode(nested)) continue;
      for (const name of memberNames(nested.members)) {
        if (baseFields.has(name)) hits.push(`${stmt.name.text}.${name}`);
      }
    }
  }
  return hits;
}

/**
 * Varre `apps/api/src/**` e devolve declarações locais que redeclaram o contrato
 * publicado do #15: `interface`s homônimas (ou com todos os campos) de um tipo do
 * pacote e aliases `X = Base & { ... }` com campo já tipado por `Base`.
 *
 * @returns Identificadores `arquivo:Tipo` (ou `arquivo:Tipo.campo`) re-declarados.
 * @throws Nenhum — leitura síncrona de arquivos locais do próprio `apps/api`.
 * @example
 * expect(findLocalContractMirrors()).toEqual([]);
 */
function findLocalContractMirrors(): string[] {
  const srcDir = fileURLToPath(new URL('../src', import.meta.url));
  const mirrored: string[] = [];
  for (const rel of readdirSync(srcDir, { recursive: true, encoding: 'utf8' })) {
    if (!rel.endsWith('.ts')) continue;
    const text = readFileSync(join(srcDir, rel), 'utf8');
    for (const stmt of ts.createSourceFile(rel, text, ts.ScriptTarget.ESNext).statements) {
      if (ts.isInterfaceDeclaration(stmt)) {
        const base = mirroredInterface(stmt);
        if (!base) continue;
        mirrored.push(`${rel}:${stmt.name.text}${base === stmt.name.text ? '' : ` (espelha ${base})`}`);
      } else if (ts.isTypeAliasDeclaration(stmt)) {
        for (const hit of mirroredAliasFields(stmt)) mirrored.push(`${rel}:${hit}`);
      }
    }
  }
  return mirrored;
}

describe('Issue #15-follow — adoção do contrato publicado (@estudemarxismo/shared)', () => {
  it('o pacote publicado traz os campos do #15 que substituem os tipos locais', () => {
    expect(Object.keys(ReviewCommentSchema.shape)).toEqual(
      expect.arrayContaining([
        'parentCommentId',
        'fieldPath',
        'resolvedAt',
        'resolvedBy',
        'resolvedByName',
      ]),
    );
    expect(Object.keys(DraftSchema.shape)).toEqual(
      expect.arrayContaining(['prStatus', 'ciStatus']),
    );
    expect(Object.keys(CreateReviewCommentInputSchema.shape)).toEqual(
      expect.arrayContaining(['parentCommentId', 'fieldPath']),
    );
    expect(
      DraftDiffSchema.safeParse({
        draftId: 'rev-1',
        baseRevisionId: null,
        hasBase: false,
        fields: [{ field: 'title', label: 'Título', before: null, after: 'x', changed: true }],
        lines: [{ type: 'added', beforeLine: null, afterLine: 1, text: 'x' }],
        summary: { fieldsChanged: 1, linesAdded: 1, linesRemoved: 0 },
      }).success,
    ).toBe(true);
  });

  it('apps/api/src não declara tipos locais espelhando o contrato do #15', () => {
    expect(findLocalContractMirrors()).toEqual([]);
  });

  it('valida âncora/thread pelo schema publicado (não aceita tipo errado em silêncio)', async () => {
    const h = setupApp();
    try {
      const draftId = await setupDraft(h);

      const numericParent = await h.req(ESCRITOR, `/api/drafts/${draftId}/comments`, {
        method: 'POST',
        body: { body: 'resposta', parentCommentId: 123 },
      });
      expect(numericParent.status).toBe(400);
      const parentBody = (await numericParent.json()) as {
        error: string;
        issues: Record<string, string[]>;
      };
      expect(parentBody.error).toBe('VALIDATION_ERROR');
      expect(parentBody.issues.parentCommentId).toBeTruthy();

      const objectField = await h.req(ESCRITOR, `/api/drafts/${draftId}/comments`, {
        method: 'POST',
        body: { body: 'âncora', fieldPath: { a: 1 } },
      });
      expect(objectField.status).toBe(400);
      const fieldBody = (await objectField.json()) as {
        error: string;
        issues: Record<string, string[]>;
      };
      expect(fieldBody.error).toBe('VALIDATION_ERROR');
      expect(fieldBody.issues.fieldPath).toBeTruthy();
    } finally {
      h.close();
    }
  });

  it('normaliza âncora vazia e espaços (sem gravar string vazia)', async () => {
    const h = setupApp();
    try {
      const draftId = await setupDraft(h);

      const blankParent = await h.req(ESCRITOR, `/api/drafts/${draftId}/comments`, {
        method: 'POST',
        body: { body: 'sem âncora', parentCommentId: '   ', fieldPath: '  bodyMdx  ' },
      });
      expect(blankParent.status).toBe(201);
      const comment = (
        (await blankParent.json()) as {
          comment: { parentCommentId: string | null; fieldPath: string | null };
        }
      ).comment;
      expect(comment.parentCommentId).toBeNull();
      expect(comment.fieldPath).toBe('bodyMdx');
    } finally {
      h.close();
    }
  });
});
