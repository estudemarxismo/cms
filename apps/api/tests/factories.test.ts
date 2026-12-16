import { beforeEach, describe, expect, it } from 'vitest';
import { createDatabase } from '../src/db/client.js';
import {
  authors,
  categories,
  contentItems,
  contentRevisions,
  contributors,
  revisionAuthors,
  revisionContributors,
  revisionTextDetails,
  sources,
  users,
} from '../src/db/schema.js';
import {
  FIXED_NOW,
  TEST_EMAIL_DOMAIN,
  TEST_EMAILS,
  makeAuthor,
  makeRevisionWithChildren,
  makeUser,
  resetFactories,
  testEmail,
} from './factories/index.js';

describe('#55 (Fase 4.5) — factories determinísticas e higiene de fixtures', () => {
  beforeEach(() => {
    resetFactories();
  });

  it('gera IDs determinísticos e reiniciáveis (sem random/UUID)', () => {
    const authorA = makeAuthor();
    const userA = makeUser();

    resetFactories();
    const authorB = makeAuthor();
    const userB = makeUser();

    expect(authorA.id).toBe(authorB.id);
    expect(userA.id).toBe(userB.id);
    expect(authorA.id).toMatch(/^author-\d{6}$/);
    expect(userA.id).toMatch(/^user-\d{6}$/);
  });

  it('usa timestamps FIXOS — nunca Date.now()/new Date()', () => {
    expect(makeUser().createdAt).toBe(FIXED_NOW);
    expect(makeUser().updatedAt).toBe(FIXED_NOW);
    expect(makeAuthor().createdAt).toBe(FIXED_NOW);
  });

  it('makeRevisionWithChildren gera os mesmos IDs a cada reset (composição determinística)', () => {
    const input = { createdBy: 'user-000001', categoryId: 'cat-1', sourceId: 'src-1' };
    const first = makeRevisionWithChildren(input);
    resetFactories();
    const second = makeRevisionWithChildren(input);
    expect(first.contentItem.id).toBe(second.contentItem.id);
    expect(first.revision.id).toBe(second.revision.id);
    expect(first.revision.contentItemId).toBe(first.contentItem.id);
    expect(first.revisionAuthor.authorId).toBe(first.author.id);
    expect(first.revisionContributor.contributorId).toBe(first.contributor.id);
  });

  it('nunca emite e-mail fora do domínio reservado .test (regra LGPD)', () => {
    expect(makeUser().email.endsWith(`@${TEST_EMAIL_DOMAIN}`)).toBe(true);
    expect(testEmail('alguem')).toBe(`alguem@${TEST_EMAIL_DOMAIN}`);
    expect(TEST_EMAILS.webmaster.endsWith(`@${TEST_EMAIL_DOMAIN}`)).toBe(true);
    // O domínio real do projeto NUNCA pode aparecer numa fixture.
    for (const value of Object.values(TEST_EMAILS)) {
      expect(value).not.toContain('estudemarxismo.com.br');
    }
  });

  it('semeia item + revisão + filhos sem violar FKs (schema real)', async () => {
    const { db, close } = createDatabase(':memory:', {
      initialWebmasterEmail: TEST_EMAILS.webmaster,
    });
    try {
      const category = (await db.select().from(categories).limit(1).all())[0];
      const source = (await db.select().from(sources).limit(1).all())[0];
      const createdBy = (await db.select().from(users).limit(1).all())[0];
      expect(category).toBeDefined();
      expect(source).toBeDefined();
      expect(createdBy).toBeDefined();

      const fx = makeRevisionWithChildren({
        createdBy: createdBy.id,
        categoryId: category.id,
        sourceId: source.id,
        slug: 'fixture-deterministica',
        title: 'Fixture determinística',
      });

      // Ordem respeita as FKs: pais antes dos filhos.
      await db.insert(authors).values(fx.author).run();
      await db.insert(contributors).values(fx.contributor).run();
      await db.insert(contentItems).values(fx.contentItem).run();
      await db.insert(contentRevisions).values(fx.revision).run();
      await db.insert(revisionTextDetails).values(fx.textDetails).run();
      await db.insert(revisionAuthors).values(fx.revisionAuthor).run();
      await db.insert(revisionContributors).values(fx.revisionContributor).run();

      expect((await db.select().from(contentItems).all())).toHaveLength(1);
      expect((await db.select().from(contentRevisions).all())).toHaveLength(1);
      expect((await db.select().from(revisionTextDetails).all())).toHaveLength(1);
      expect((await db.select().from(revisionAuthors).all())).toHaveLength(1);
      expect((await db.select().from(revisionContributors).all())).toHaveLength(1);
    } finally {
      close();
    }
  });
});
