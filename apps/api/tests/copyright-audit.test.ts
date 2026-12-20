import { describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { DatabaseSync } from 'node:sqlite';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as ts from 'typescript';
import { DraftSchema, FONTES_ORIGEM, type Draft } from '@estudemarxismo/shared';
import { createApp } from '../src/app.js';
import { createDatabase } from '../src/db/client.js';
import { migration0011CopyrightAudit } from '../src/db/migrations/0011_copyright_audit.js';
import { auditLogs, contentRevisions, sources, users } from '../src/db/schema.js';
import { ContentValidationError, serializeContentEntry } from '../src/git/serializer.js';
import { COPYRIGHT_REVIEWED_ACTION, resolveCopyrightAuditFields } from '../src/routes/drafts.js';
import {
  normalizeFonteOrigemCms,
  resolveOrCreateSourceId,
} from '../src/services/content-repository.js';

const WEBMASTER = 'webmaster@estudemarxismo.test';

function setupApp() {
  const { db, sqlite, close } = createDatabase(':memory:', {
    initialWebmasterEmail: WEBMASTER,
    initialWebmasterName: 'Webmaster',
  });
  const app = createApp({
    db,
    nodeEnv: 'production',
    verifier: async (token) => ({ email: token.toLowerCase(), sub: `sub-${token.toLowerCase()}` }),
  });

  async function req(
    path: string,
    init: { method?: string; body?: unknown; as?: string } = {},
  ): Promise<Response> {
    return app.request(path, {
      method: init.method ?? 'GET',
      headers: {
        'Cf-Access-Jwt-Assertion': init.as ?? WEBMASTER,
        ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    });
  }

  return { db, sqlite, close, req };
}

async function createGlossarioDraft(
  req: ReturnType<typeof setupApp>['req'],
  payload: Record<string, unknown>,
): Promise<Draft> {
  const res = await req('/api/drafts', {
    method: 'POST',
    body: {
      targetType: 'glossario',
      slug: 'mais-valia',
      title: 'Mais-valia',
      bodyMdx: '## Definição\nValor excedente apropriado pelo capital.',
      payload: {
        categoria_principal: 'economia-politica',
        ...payload,
      },
    },
  });
  expect(res.status).toBe(201);
  const { draft } = (await res.json()) as { draft: Draft };
  return draft;
}

/**
 * Varre `apps/api/src/**` e devolve os campos de `Draft` que tipos locais
 * redeclaram via `type X = Draft & { ... }`. A fonte única do contrato é o
 * `DraftSchema` publicado em `@estudemarxismo/shared` (Issue #52-follow).
 *
 * @returns Identificadores `arquivo:Tipo.campo` duplicados (vazio quando não há dívida).
 * @throws Nenhum — leitura síncrona de arquivos locais do próprio `apps/api`.
 * @example
 * expect(findDraftFieldsDuplicatedByLocalTypes()).toEqual([]);
 */
function findDraftFieldsDuplicatedByLocalTypes(): string[] {
  const published = new Set(Object.keys(DraftSchema.shape));
  const srcDir = fileURLToPath(new URL('../src', import.meta.url));
  const duplicated: string[] = [];
  for (const rel of readdirSync(srcDir, { recursive: true, encoding: 'utf8' })) {
    if (!rel.endsWith('.ts')) continue;
    const text = readFileSync(join(srcDir, rel), 'utf8');
    const source = ts.createSourceFile(rel, text, ts.ScriptTarget.ESNext);
    for (const stmt of source.statements) {
      // Só interessa alias que ESTENDE o `Draft` do pacote (a dívida do #52-follow).
      if (!ts.isTypeAliasDeclaration(stmt) || !ts.isIntersectionTypeNode(stmt.type)) continue;
      const extendsDraft = stmt.type.types.some(
        (part) => ts.isTypeReferenceNode(part) && ts.isIdentifier(part.typeName) && part.typeName.text === 'Draft',
      );
      if (!extendsDraft) continue;
      for (const part of stmt.type.types) {
        if (!ts.isTypeLiteralNode(part)) continue;
        for (const member of part.members) {
          const name = member.name && ts.isIdentifier(member.name) ? member.name.text : null;
          if (name && published.has(name)) duplicated.push(`${rel}:${stmt.name.text}.${name}`);
        }
      }
    }
  }
  return duplicated;
}

describe('Issue #52 — migração 0011 (copyright auditável)', () => {
  it('adiciona as colunas de proveniência/revisão no content_revisions (base nova)', () => {
    const dbPath = ':memory:';
    const ctx = createDatabase(dbPath);
    try {
      const cols = (
        ctx.sqlite.prepare('PRAGMA table_info(content_revisions)').all() as { name: string }[]
      ).map((c) => c.name);
      expect(cols).toEqual(
        expect.arrayContaining([
          'fonte_origem',
          'obra_terceiros',
          'copyright_reviewed_by',
          'copyright_reviewed_at',
        ]),
      );
      const versions = (
        ctx.sqlite.prepare('SELECT version FROM schema_migrations ORDER BY version').all() as {
          version: string;
        }[]
      ).map((m) => m.version);
      expect(versions).toContain('0011');
      const index = ctx.sqlite
        .prepare(
          "SELECT name FROM sqlite_master WHERE type = 'index' AND name = 'idx_content_revisions_fonte_origem'",
        )
        .get();
      expect(index).toEqual({ name: 'idx_content_revisions_fonte_origem' });
    } finally {
      ctx.close();
    }
  });

  it('é idempotente na reexecução direta', () => {
    const db = new DatabaseSync(':memory:');
    try {
      db.exec(`CREATE TABLE content_revisions (id TEXT PRIMARY KEY) STRICT;`);
      expect(() => migration0011CopyrightAudit.up(db)).not.toThrow();
      expect(() => migration0011CopyrightAudit.up(db)).not.toThrow();
    } finally {
      db.close();
    }
  });

  it('o CHECK rejeita fonte_origem fora do enum canônico', async () => {
    const { sqlite, close, req } = setupApp();
    try {
      const draft = await createGlossarioDraft(req, {
        licenca: 'CC BY-SA 4.0',
        fonte_nome: 'Redação Estude Marxismo',
        fonte_origem: 'autoral',
        revisao_direitos_autorais: true,
      });
      expect(() =>
        sqlite
          .prepare('UPDATE content_revisions SET fonte_origem = ? WHERE id = ?')
          .run('arquivo-marxista', draft.id),
      ).toThrow(/CHECK constraint failed/i);
      // Valor válido passa normalmente.
      expect(() =>
        sqlite
          .prepare('UPDATE content_revisions SET fonte_origem = ? WHERE id = ?')
          .run('outro', draft.id),
      ).not.toThrow();
    } finally {
      close();
    }
  });
});

describe('Issue #52 — resolução de fonte dirigida pela origem declarada', () => {
  it('normaliza valores válidos e rejeita inválidos/ausentes', () => {
    expect(FONTES_ORIGEM).toEqual(['mia', 'autoral', 'outro']);
    expect(normalizeFonteOrigemCms('mia')).toBe('mia');
    expect(normalizeFonteOrigemCms('autoral')).toBe('autoral');
    expect(normalizeFonteOrigemCms('outro')).toBe('outro');
    expect(normalizeFonteOrigemCms('arquivo-marxista')).toBeNull();
    expect(normalizeFonteOrigemCms(undefined)).toBeNull();
    expect(normalizeFonteOrigemCms(42)).toBeNull();
  });

  it('origem "autoral" com "MIA" no nome NÃO resolve para a fonte MIA', async () => {
    const { db, close } = setupApp();
    try {
      const id = await resolveOrCreateSourceId(
        db,
        'Autoral — Estude Marxismo (com referência ao MIA)',
        new Date().toISOString(),
        'autoral',
      );
      const row = (await db.select().from(sources).where(eq(sources.id, id)).get())!;
      expect(row.slug).not.toBe('mia');
      expect(row.requiresEntryUrl).toBe(false);
    } finally {
      close();
    }
  });

  it('origem "mia" resolve para a fonte canônica do acervo MIA', async () => {
    const { db, close } = setupApp();
    try {
      const id = await resolveOrCreateSourceId(
        db,
        'Qualquer nome sem a sigla',
        new Date().toISOString(),
        'mia',
      );
      const row = (await db.select().from(sources).where(eq(sources.id, id)).get())!;
      expect(row.slug).toBe('mia');
      expect(row.requiresEntryUrl).toBe(true);
      expect(row.baseUrl).toBe('https://www.marxists.org/');
    } finally {
      close();
    }
  });

  it('sem origem declarada, a heurística por regex continua valendo (acervo legado)', async () => {
    const { db, close } = setupApp();
    try {
      const id = await resolveOrCreateSourceId(
        db,
        'Marxists Internet Archive (MIA)',
        new Date().toISOString(),
      );
      const row = (await db.select().from(sources).where(eq(sources.id, id)).get())!;
      expect(row.slug).toBe('mia');
    } finally {
      close();
    }
  });
});

describe('Issue #52 — persistência e auditoria da revisão de direitos autorais', () => {
  it('grava fonte_origem, revisor e data na criação e registra auditoria', async () => {
    const { db, close, req } = setupApp();
    try {
      const draft = await createGlossarioDraft(req, {
        licenca: 'CC BY-SA 4.0',
        fonte_nome: 'Autoral — Estude Marxismo (com referência ao MIA)',
        fonte_origem: 'autoral',
        revisao_direitos_autorais: true,
      });

      const actor = (await db.select().from(users).where(eq(users.email, WEBMASTER)).get())!;
      const row = (
        await db.select().from(contentRevisions).where(eq(contentRevisions.id, draft.id)).get()
      )!;

      expect(row.fonteOrigem).toBe('autoral');
      expect(row.copyrightReviewed).toBe(true);
      expect(row.copyrightReviewedBy).toBe(actor.id);
      expect(row.copyrightReviewedAt).toBeTruthy();

      // Payload hidratado devolve a origem declarada (auditável de ponta a ponta).
      const detail = (await (await req(`/api/drafts/${draft.id}`)).json()) as {
        draft: Draft;
      };
      expect(detail.draft.payload.fonte_origem).toBe('autoral');
      expect(detail.draft.payload.revisao_direitos_autorais).toBe(true);

      // O `Draft` hidratado expõe revisor + nome + data (Issue #52, follow-up BE).
      expect(detail.draft.copyrightReviewedBy).toBe(actor.id);
      expect(detail.draft.copyrightReviewedByName).toBe('Webmaster');
      expect(detail.draft.copyrightReviewedAt).toBeTruthy();
      expect(detail.draft.copyrightReviewedAt).toBe(row.copyrightReviewedAt);

      const logs = await db
        .select()
        .from(auditLogs)
        .where(and(eq(auditLogs.entityId, draft.id), eq(auditLogs.action, COPYRIGHT_REVIEWED_ACTION)))
        .all();
      expect(logs).toHaveLength(1);
      expect(JSON.parse(logs[0].metadataJson)).toMatchObject({ reviewedBy: actor.id });
    } finally {
      close();
    }
  });

  it('carimba revisor+data na transição false→true e limpa ao desmarcar', async () => {
    const { db, close, req } = setupApp();
    try {
      const draft = await createGlossarioDraft(req, {
        licenca: 'CC BY-SA 4.0',
        fonte_nome: 'Autoral — Estude Marxismo',
        fonte_origem: 'autoral',
        revisao_direitos_autorais: false,
      });
      const getDraft = async (): Promise<Draft> =>
        (
          (await (await req(`/api/drafts/${draft.id}`)).json()) as {
            draft: Draft;
          }
        ).draft;
      let row = (
        await db.select().from(contentRevisions).where(eq(contentRevisions.id, draft.id)).get()
      )!;
      expect(row.copyrightReviewed).toBe(false);
      expect(row.copyrightReviewedBy).toBeNull();
      expect(row.copyrightReviewedAt).toBeNull();

      // GET antes da revisão: o par sai nulo no Draft hidratado.
      let hydrated = await getDraft();
      expect(hydrated.copyrightReviewedBy).toBeNull();
      expect(hydrated.copyrightReviewedByName).toBeNull();
      expect(hydrated.copyrightReviewedAt).toBeNull();

      // PATCH: marca revisados → carimba responsável+data
      const patchOn = await req(`/api/drafts/${draft.id}`, {
        method: 'PATCH',
        body: {
          payload: {
            licenca: 'CC BY-SA 4.0',
            fonte_nome: 'Autoral — Estude Marxismo',
            fonte_origem: 'autoral',
            revisao_direitos_autorais: true,
          },
        },
      });
      expect(patchOn.status).toBe(200);
      row = (
        await db.select().from(contentRevisions).where(eq(contentRevisions.id, draft.id)).get()
      )!;
      expect(row.copyrightReviewed).toBe(true);
      expect(row.copyrightReviewedBy).toBeTruthy();
      expect(row.copyrightReviewedAt).toBeTruthy();

      // GET após a transição false→true: revisor + nome + data no Draft hidratado.
      hydrated = await getDraft();
      expect(hydrated.copyrightReviewedBy).toBe(row.copyrightReviewedBy);
      expect(hydrated.copyrightReviewedByName).toBe('Webmaster');
      expect(hydrated.copyrightReviewedAt).toBe(row.copyrightReviewedAt);

      const logs = await db
        .select()
        .from(auditLogs)
        .where(and(eq(auditLogs.entityId, draft.id), eq(auditLogs.action, COPYRIGHT_REVIEWED_ACTION)))
        .all();
      expect(logs).toHaveLength(1);

      // PATCH: desmarca → limpa responsável+data
      const patchOff = await req(`/api/drafts/${draft.id}`, {
        method: 'PATCH',
        body: {
          payload: {
            licenca: 'CC BY-SA 4.0',
            fonte_nome: 'Autoral — Estude Marxismo',
            fonte_origem: 'autoral',
            revisao_direitos_autorais: false,
          },
        },
      });
      expect(patchOff.status).toBe(200);
      row = (
        await db.select().from(contentRevisions).where(eq(contentRevisions.id, draft.id)).get()
      )!;
      expect(row.copyrightReviewed).toBe(false);
      expect(row.copyrightReviewedBy).toBeNull();
      expect(row.copyrightReviewedAt).toBeNull();

      // GET após desmarcar: o par volta a nulo no Draft hidratado.
      hydrated = await getDraft();
      expect(hydrated.copyrightReviewedBy).toBeNull();
      expect(hydrated.copyrightReviewedByName).toBeNull();
      expect(hydrated.copyrightReviewedAt).toBeNull();
    } finally {
      close();
    }
  });

  it('preserva o responsável/data em reconfirmações (auditoria imutável)', () => {
    const first = resolveCopyrightAuditFields({
      payload: { revisao_direitos_autorais: true },
      previous: { copyrightReviewed: false, copyrightReviewedBy: null, copyrightReviewedAt: null },
      actorId: 'user-a',
      now: '2026-12-19T10:00:00.000Z',
    });
    expect(first).toMatchObject({
      copyrightReviewed: true,
      copyrightReviewedBy: 'user-a',
      copyrightReviewedAt: '2026-12-19T10:00:00.000Z',
      transitionedToReviewed: true,
    });

    const reconfirm = resolveCopyrightAuditFields({
      payload: { revisao_direitos_autorais: true },
      previous: {
        copyrightReviewed: true,
        copyrightReviewedBy: first.copyrightReviewedBy,
        copyrightReviewedAt: first.copyrightReviewedAt,
      },
      actorId: 'user-b',
      now: '2026-12-19T11:00:00.000Z',
    });
    expect(reconfirm).toMatchObject({
      copyrightReviewedBy: 'user-a',
      copyrightReviewedAt: '2026-12-19T10:00:00.000Z',
      transitionedToReviewed: false,
    });

    const unset = resolveCopyrightAuditFields({
      payload: { revisao_direitos_autorais: false },
      previous: {
        copyrightReviewed: true,
        copyrightReviewedBy: 'user-a',
        copyrightReviewedAt: '2026-12-19T10:00:00.000Z',
      },
      actorId: 'user-b',
      now: '2026-12-19T12:00:00.000Z',
    });
    expect(unset).toMatchObject({
      copyrightReviewed: false,
      copyrightReviewedBy: null,
      copyrightReviewedAt: null,
      transitionedToReviewed: false,
    });
  });
});

describe('Issue #52 — regras de contrato aplicadas no publish (serializeContentEntry → validateSiteContentPayload do pacote)', () => {
  it('o enum do pacote é a fonte única do helper do CMS (sem duplicação)', () => {
    for (const origem of FONTES_ORIGEM) {
      expect(normalizeFonteOrigemCms(origem)).toBe(origem);
    }
    expect(normalizeFonteOrigemCms('arquivo-marxista')).toBeNull();
    expect(normalizeFonteOrigemCms(undefined)).toBeNull();
  });

  it('MIA + CC BY-SA 4.0 sem crédito de tradutor/transcritor é BLOQUEADO no publish', () => {
    const payload = {
      termo: 'Mais-valia',
      definicao_curta: 'Valor excedente apropriado pelo capitalista.',
      categoria_principal: 'economia-politica',
      licenca: 'CC BY-SA 4.0',
      fonte_origem: 'mia',
      fonte_nome: 'Marxists Internet Archive',
      fonte_url: 'https://www.marxists.org/portugues/marx/1867/capital/index.htm',
      tradutores: [],
      transcritores_mia: [],
      revisao_direitos_autorais: true,
    };

    let fieldErrors: Record<string, string[]> | undefined;
    try {
      serializeContentEntry('glossario', payload);
    } catch (error) {
      expect(error).toBeInstanceOf(ContentValidationError);
      fieldErrors = (error as ContentValidationError).fieldErrors;
    }
    expect(fieldErrors?.tradutores?.[0]).toMatch(/CC BY-SA 4.0 exige crédito/);

    // Com ao menos um crédito, o mesmo payload publica.
    const { validated } = serializeContentEntry('glossario', {
      ...payload,
      tradutores: ['Tradutor do MIA'],
    });
    expect(validated.fonte_origem).toBe('mia');
  });

  it("obra_terceiros: true força tipo: 'guia' no publish (análise)", () => {
    const payload = {
      titulo: 'Manifesto do Partido Comunista',
      tipo: 'dossie',
      resumo: 'Reprodução comentada de uma obra de terceiros.',
      autor: 'Karl Marx',
      autor_slug: 'karl-marx',
      ano: 1848,
      categoria_principal: 'historia-movimentos',
      nivel_leitura: 'intermediario',
      tempo_leitura_min: 15,
      licenca: 'CC BY-SA 4.0',
      fonte_origem: 'autoral',
      fonte_nome: 'Estude Marxismo',
      obra_terceiros: true,
      revisao_direitos_autorais: true,
    };

    let fieldErrors: Record<string, string[]> | undefined;
    try {
      serializeContentEntry('analises', payload);
    } catch (error) {
      expect(error).toBeInstanceOf(ContentValidationError);
      fieldErrors = (error as ContentValidationError).fieldErrors;
    }
    expect(fieldErrors?.tipo?.[0]).toMatch(/obra_terceiros: true exige tipo 'guia'/);

    // Como guia de leitura, o mesmo conteúdo é aceito no publish.
    const { validated } = serializeContentEntry('analises', { ...payload, tipo: 'guia' });
    expect(validated.tipo).toBe('guia');
    expect(validated.obra_terceiros).toBe(true);
  });
});

describe('Issue #52 / D1 — atestação da revisão de direitos por papel (ADR-0016 §8)', () => {
  const ESCRITOR = 'escritor@estudemarxismo.test';
  const REVISOR = 'revisor@estudemarxismo.test';

  /** Cria os atores não-webmaster do cenário (a rota exige webmaster). */
  async function seedActors(req: ReturnType<typeof setupApp>['req']): Promise<void> {
    for (const body of [
      { email: ESCRITOR, name: 'Escritor Um', role: 'escritor' },
      { email: REVISOR, name: 'Revisor Chefe', role: 'revisor' },
    ]) {
      const res = await req('/api/users', { method: 'POST', body });
      expect(res.status).toBe(201);
    }
  }

  /** `POST /api/drafts` de um glossário mínimo, assinado por `as`. */
  async function postGlossario(
    req: ReturnType<typeof setupApp>['req'],
    as: string,
    payload: Record<string, unknown>,
  ): Promise<Response> {
    return req('/api/drafts', {
      method: 'POST',
      as,
      body: {
        targetType: 'glossario',
        slug: 'mais-valia',
        title: 'Mais-valia',
        bodyMdx: '## Definição\nValor excedente apropriado pelo capital.',
        payload: {
          categoria_principal: 'economia-politica',
          licenca: 'CC BY-SA 4.0',
          fonte_nome: 'Autoral — Estude Marxismo',
          fonte_origem: 'autoral',
          ...payload,
        },
      },
    });
  }

  it('escritor não cria rascunho já atestado (403) e nada é persistido', async () => {
    const { db, close, req } = setupApp();
    try {
      await seedActors(req);
      const res = await postGlossario(req, ESCRITOR, { revisao_direitos_autorais: true });
      expect(res.status).toBe(403);
      expect(((await res.json()) as { error: string }).error).toBe('FORBIDDEN_COPYRIGHT_REVIEW');

      const revisions = await db.select().from(contentRevisions).all();
      expect(revisions).toHaveLength(0);
    } finally {
      close();
    }
  });

  it('escritor não transiciona false→true no próprio rascunho (403) e o carimbo fica nulo', async () => {
    const { db, close, req } = setupApp();
    try {
      await seedActors(req);
      const created = await postGlossario(req, ESCRITOR, { revisao_direitos_autorais: false });
      expect(created.status).toBe(201);
      const { draft } = (await created.json()) as { draft: Draft };

      const patch = await req(`/api/drafts/${draft.id}`, {
        method: 'PATCH',
        as: ESCRITOR,
        body: {
          payload: {
            licenca: 'CC BY-SA 4.0',
            fonte_nome: 'Autoral — Estude Marxismo',
            fonte_origem: 'autoral',
            revisao_direitos_autorais: true,
          },
        },
      });
      expect(patch.status).toBe(403);
      expect(((await patch.json()) as { error: string }).error).toBe('FORBIDDEN_COPYRIGHT_REVIEW');

      const row = (
        await db.select().from(contentRevisions).where(eq(contentRevisions.id, draft.id)).get()
      )!;
      expect(row.copyrightReviewed).toBe(false);
      expect(row.copyrightReviewedBy).toBeNull();
      expect(row.copyrightReviewedAt).toBeNull();

      const logs = await db
        .select()
        .from(auditLogs)
        .where(and(eq(auditLogs.entityId, draft.id), eq(auditLogs.action, COPYRIGHT_REVIEWED_ACTION)))
        .all();
      expect(logs).toHaveLength(0);
    } finally {
      close();
    }
  });

  it('escritor continua salvando o rascunho com o campo desmarcado (fluxo do autor intacto)', async () => {
    const { close, req } = setupApp();
    try {
      await seedActors(req);
      const created = await postGlossario(req, ESCRITOR, { revisao_direitos_autorais: false });
      expect(created.status).toBe(201);
      const { draft } = (await created.json()) as { draft: Draft };

      const patch = await req(`/api/drafts/${draft.id}`, {
        method: 'PATCH',
        as: ESCRITOR,
        body: {
          payload: {
            licenca: 'CC BY-SA 4.0',
            fonte_nome: 'Autoral — Estude Marxismo',
            fonte_origem: 'autoral',
            revisao_direitos_autorais: false,
          },
        },
      });
      expect(patch.status).toBe(200);
    } finally {
      close();
    }
  });

  it('revisor atesta a transição false→true e o carimbo é o dele', async () => {
    const { db, close, req } = setupApp();
    try {
      await seedActors(req);
      const created = await postGlossario(req, ESCRITOR, { revisao_direitos_autorais: false });
      expect(created.status).toBe(201);
      const { draft } = (await created.json()) as { draft: Draft };

      const patch = await req(`/api/drafts/${draft.id}`, {
        method: 'PATCH',
        as: REVISOR,
        body: {
          payload: {
            licenca: 'CC BY-SA 4.0',
            fonte_nome: 'Autoral — Estude Marxismo',
            fonte_origem: 'autoral',
            revisao_direitos_autorais: true,
          },
        },
      });
      expect(patch.status).toBe(200);

      const revisor = (await db.select().from(users).where(eq(users.email, REVISOR)).get())!;
      const row = (
        await db.select().from(contentRevisions).where(eq(contentRevisions.id, draft.id)).get()
      )!;
      expect(row.copyrightReviewed).toBe(true);
      expect(row.copyrightReviewedBy).toBe(revisor.id);
      expect(row.copyrightReviewedAt).toBeTruthy();
    } finally {
      close();
    }
  });

  it('escritor salva rascunho já atestado por revisor sem sobrescrever o carimbo (B12)', async () => {
    const { db, close, req } = setupApp();
    try {
      await seedActors(req);
      const created = await postGlossario(req, ESCRITOR, { revisao_direitos_autorais: false });
      expect(created.status).toBe(201);
      const { draft } = (await created.json()) as { draft: Draft };

      const atestado = await req(`/api/drafts/${draft.id}`, {
        method: 'PATCH',
        as: REVISOR,
        body: {
          payload: {
            licenca: 'CC BY-SA 4.0',
            fonte_nome: 'Autoral — Estude Marxismo',
            fonte_origem: 'autoral',
            revisao_direitos_autorais: true,
          },
        },
      });
      expect(atestado.status).toBe(200);
      const revisor = (await db.select().from(users).where(eq(users.email, REVISOR)).get())!;

      const patch = await req(`/api/drafts/${draft.id}`, {
        method: 'PATCH',
        as: ESCRITOR,
        body: {
          payload: {
            licenca: 'CC BY-SA 4.0',
            fonte_nome: 'Autoral — Estude Marxismo',
            fonte_origem: 'autoral',
            revisao_direitos_autorais: true,
          },
        },
      });
      expect(patch.status).toBe(200);

      const row = (
        await db.select().from(contentRevisions).where(eq(contentRevisions.id, draft.id)).get()
      )!;
      expect(row.copyrightReviewed).toBe(true);
      expect(row.copyrightReviewedBy).toBe(revisor.id);
    } finally {
      close();
    }
  });
});

describe('Issue #52-follow — copyright auditável vem do pacote (fonte única)', () => {
  const COPYRIGHT_AUDIT_FIELDS = [
    'copyrightReviewedBy',
    'copyrightReviewedByName',
    'copyrightReviewedAt',
  ] as const;

  it('o DraftSchema publicado tipa o trio revisor/nome/data', () => {
    for (const field of COPYRIGHT_AUDIT_FIELDS) {
      expect(Object.keys(DraftSchema.shape)).toContain(field);
    }
  });

  it('nenhum tipo local de apps/api/src redeclara campos já tipados pelo DraftSchema', () => {
    expect(findDraftFieldsDuplicatedByLocalTypes()).toEqual([]);
  });
});
