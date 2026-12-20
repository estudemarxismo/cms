// Issue #15 (Fase 3.4) — regras puras da tela de Revisão Editorial.
//
// Testa, sem renderizar React, o que a UI deriva do contrato do backend:
// thread (raízes × respostas × resolvidos), diff (resumo) e PR/CI, além do
// *gate* do checklist que habilita "Aprovar e abrir PR". A regra de validação
// do conteúdo continua sendo a do `@estudemarxismo/shared` — aqui só testamos
// a **apresentação** dela.
import { describe, expect, it } from 'vitest';
import type { Draft, ReviewComment } from '@estudemarxismo/shared';
import {
  buildCommentTree,
  buildReviewChecklist,
  canResolveComments,
  describePrStatus,
  fieldPathLabel,
  formatCommentTimestamp,
  openComments,
  reviewApprovalBlocker,
} from '../src/lib/editorial-review.js';

function comment(overrides: Partial<ReviewComment> & Pick<ReviewComment, 'id'>): ReviewComment {
  return {
    draftId: 'd-1',
    authorId: 'u-rev',
    authorName: 'Rosa Revisora',
    body: 'Observação',
    createdAt: '2026-12-20T10:00:00Z',
    resolvedAt: null,
    resolvedBy: null,
    resolvedByName: null,
    parentCommentId: null,
    fieldPath: null,
    ...overrides,
  };
}

function draft(overrides: Partial<Draft> = {}): Draft {
  return {
    id: 'd-1',
    targetType: 'textos',
    slug: 'o-capital-cap-1',
    title: 'O Capital — Capítulo 1',
    payload: { titulo: 'O Capital — Capítulo 1' },
    bodyMdx: 'A riqueza das sociedades em que domina o modo capitalista.',
    status: 'in_review',
    authorId: 'u-1',
    authorName: 'Clara Escritora',
    reviewerId: null,
    prNumber: null,
    prUrl: null,
    createdAt: '2026-12-19T10:00:00Z',
    updatedAt: '2026-12-19T10:00:00Z',
    ...overrides,
  };
}

describe('editorial-review — thread de comentários (#15)', () => {
  it('openComments ignora os resolvidos', () => {
    const comments = [
      comment({ id: 'c-1' }),
      comment({ id: 'c-2', resolvedAt: '2026-12-20T11:00:00Z', resolvedBy: 'u-rev' }),
      comment({ id: 'c-3' }),
    ];

    expect(openComments(comments).map((c) => c.id)).toEqual(['c-1', 'c-3']);
    expect(openComments([])).toEqual([]);
  });

  it('buildCommentTree aninha respostas e separa os resolvidos', () => {
    const comments = [
      comment({ id: 'c-1', createdAt: '2026-12-20T10:00:00Z' }),
      comment({ id: 'c-2', parentCommentId: 'c-1', createdAt: '2026-12-20T10:05:00Z' }),
      comment({
        id: 'c-3',
        createdAt: '2026-12-20T10:10:00Z',
        resolvedAt: '2026-12-20T10:20:00Z',
        resolvedBy: 'u-rev',
        resolvedByName: 'Rosa Revisora',
      }),
    ];

    const tree = buildCommentTree(comments);

    expect(tree.roots).toHaveLength(1);
    expect(tree.roots[0].comment.id).toBe('c-1');
    expect(tree.roots[0].replies.map((c) => c.id)).toEqual(['c-2']);
    expect(tree.resolved.map((c) => c.id)).toEqual(['c-3']);
  });

  it('resposta de comentário resolvido sobe para a raiz (não some da thread)', () => {
    const comments = [
      comment({
        id: 'c-1',
        resolvedAt: '2026-12-20T10:20:00Z',
        resolvedBy: 'u-rev',
      }),
      comment({ id: 'c-2', parentCommentId: 'c-1', createdAt: '2026-12-20T10:30:00Z' }),
    ];

    const tree = buildCommentTree(comments);

    expect(tree.roots.map((r) => r.comment.id)).toEqual(['c-2']);
    expect(tree.resolved.map((c) => c.id)).toEqual(['c-1']);
  });

  it('ordena raízes e respostas por data de criação', () => {
    const tree = buildCommentTree([
      comment({ id: 'c-2', createdAt: '2026-12-20T12:00:00Z' }),
      comment({ id: 'c-1', createdAt: '2026-12-20T09:00:00Z' }),
      comment({ id: 'c-3', parentCommentId: 'c-1', createdAt: '2026-12-20T11:00:00Z' }),
      comment({ id: 'c-4', parentCommentId: 'c-1', createdAt: '2026-12-20T10:00:00Z' }),
    ]);

    expect(tree.roots.map((r) => r.comment.id)).toEqual(['c-1', 'c-2']);
    expect(tree.roots[0].replies.map((c) => c.id)).toEqual(['c-4', 'c-3']);
  });

  it('rótulo da âncora usa nome humano e nunca a chave crua quando conhecida', () => {
    expect(fieldPathLabel('title')).toBe('Título');
    expect(fieldPathLabel('bodyMdx')).toBe('Corpo');
    expect(fieldPathLabel('payload')).toBe('Metadados');
    expect(fieldPathLabel('payload.autor')).toBe('Metadados');
    expect(fieldPathLabel(null)).toBeNull();
    expect(fieldPathLabel('qualquer_coisa')).toBe('qualquer_coisa');
  });

  it('formata timestamp em pt-BR e devolve vazio para data inválida', () => {
    expect(formatCommentTimestamp('2026-12-20T12:00:00Z')).toMatch(
      /^\d{2}\/\d{2}\/\d{4},? \d{2}:\d{2}$/,
    );
    expect(formatCommentTimestamp('não-é-data')).toBe('');
    expect(formatCommentTimestamp(null)).toBe('');
  });

  it('canResolveComments espelha o backend: revisor/webmaster sempre, autor só no próprio', () => {
    const own = draft({ authorId: 'u-1' });
    expect(canResolveComments({ id: 'u-rev', role: 'revisor' }, own)).toBe(true);
    expect(canResolveComments({ id: 'u-wm', role: 'webmaster' }, own)).toBe(true);
    expect(canResolveComments({ id: 'u-1', role: 'escritor' }, own)).toBe(true);
    expect(canResolveComments({ id: 'u-9', role: 'escritor' }, own)).toBe(false);
  });
});

describe('editorial-review — status do PR/CI (#15, UX §3.2)', () => {
  it('sem PR: texto honesto e sem link', () => {
    const info = describePrStatus({ prNumber: null, prUrl: null, prStatus: null, ciStatus: null });

    expect(info.hasPullRequest).toBe(false);
    expect(info.description).toBe('Nenhum PR aberto para este rascunho.');
    expect(info.tone).toBe('neutral');
    expect(info.ciLabel).toBe('');
  });

  it('PR aberto + CI enfileirado', () => {
    const info = describePrStatus({
      prNumber: 12,
      prUrl: 'https://github.com/estudemarxismo/site/pull/12',
      prStatus: 'open',
      ciStatus: 'queued',
    });

    expect(info.hasPullRequest).toBe(true);
    expect(info.prLabel).toBe('PR #12 aberto');
    expect(info.ciLabel).toBe('CI: aguardando veredito no GitHub');
    expect(info.tone).toBe('pending');
  });

  it('PR aberto + CI falhou vira tom de perigo', () => {
    const info = describePrStatus({
      prNumber: 12,
      prUrl: 'https://github.com/estudemarxismo/site/pull/12',
      prStatus: 'open',
      ciStatus: 'failure',
    });

    expect(info.ciLabel).toBe('CI: falhou');
    expect(info.tone).toBe('danger');
    expect(info.description).toContain('CI: falhou');
  });

  it('CI desconhecido e em execução têm rótulos próprios', () => {
    expect(
      describePrStatus({ prNumber: 7, prUrl: null, prStatus: 'open', ciStatus: 'unknown' }).ciLabel,
    ).toBe('CI: sem informação');
    expect(
      describePrStatus({ prNumber: 7, prUrl: null, prStatus: 'open', ciStatus: 'in_progress' })
        .ciLabel,
    ).toBe('CI: em execução');
  });

  it('PR mesclado e PR fechado sem merge', () => {
    const merged = describePrStatus({
      prNumber: 12,
      prUrl: null,
      prStatus: 'merged',
      ciStatus: 'success',
    });
    expect(merged.description).toBe('PR #12 mesclado · publicado');
    expect(merged.tone).toBe('success');

    const closed = describePrStatus({
      prNumber: 12,
      prUrl: null,
      prStatus: 'closed',
      ciStatus: null,
    });
    expect(closed.description).toBe('PR #12 fechado sem merge');
    expect(closed.tone).toBe('danger');
  });
});

describe('editorial-review — checklist e gate de aprovação (#15, UX §3.1)', () => {
  const okContent = { success: true as const };
  const okGraph = { ok: true, errors: [] };
  const diffWithBase = {
    hasBase: true,
    summary: { fieldsChanged: 3, linesAdded: 12, linesRemoved: 4 },
  };

  it('tudo verde: quatro itens OK e nenhum bloqueio', () => {
    const items = buildReviewChecklist({
      draft: draft(),
      contentCheck: okContent,
      graph: okGraph,
      openCommentsCount: 0,
      diff: diffWithBase,
    });

    expect(items.map((item) => item.key)).toEqual(['content', 'graph', 'comments', 'diff']);
    expect(items.every((item) => item.status === 'ok')).toBe(true);
    expect(reviewApprovalBlocker(items)).toBeNull();
  });

  it('pendência de conteúdo bloqueia com rótulos humanos (sem nome cru de campo)', () => {
    const items = buildReviewChecklist({
      draft: draft(),
      contentCheck: { success: false, fieldErrors: { titulo: ['Obrigatório'], autor: ['Obrigatório'] } },
      graph: okGraph,
      openCommentsCount: 0,
      diff: diffWithBase,
    });

    const content = items.find((item) => item.key === 'content');
    expect(content?.status).toBe('blocked');
    expect(content?.detail).toContain('2');
    expect(content?.issues?.map((issue) => issue.label)).toEqual(['Título completo', 'Autores da obra']);
    expect(reviewApprovalBlocker(items)).toBe('Resolva os itens do checklist para aprovar.');
  });

  it('grafo inválido bloqueia', () => {
    const items = buildReviewChecklist({
      draft: draft(),
      contentCheck: okContent,
      graph: {
        ok: false,
        errors: [{ code: 'BROKEN_REFERENCE', message: 'Referência quebrada', slug: 'karl-marx' }],
      },
      openCommentsCount: 0,
      diff: diffWithBase,
    });

    const graph = items.find((item) => item.key === 'graph');
    expect(graph?.status).toBe('blocked');
    expect(graph?.issues?.[0].message).toBe('Referência quebrada');
    expect(reviewApprovalBlocker(items)).toBe('Resolva os itens do checklist para aprovar.');
  });

  it('comentários abertos são aviso, não bloqueio (decisão U1)', () => {
    const items = buildReviewChecklist({
      draft: draft(),
      contentCheck: okContent,
      graph: okGraph,
      openCommentsCount: 2,
      diff: diffWithBase,
    });

    const comments = items.find((item) => item.key === 'comments');
    expect(comments?.status).toBe('warning');
    expect(comments?.detail).toBe('2 comentários abertos.');
    expect(reviewApprovalBlocker(items)).toBeNull();
  });

  it('sem versão publicada informa o diff como adições (sem bloquear)', () => {
    const items = buildReviewChecklist({
      draft: draft(),
      contentCheck: okContent,
      graph: okGraph,
      openCommentsCount: 0,
      diff: { hasBase: false, summary: { fieldsChanged: 0, linesAdded: 9, linesRemoved: 0 } },
    });

    const diff = items.find((item) => item.key === 'diff');
    expect(diff?.status).toBe('ok');
    expect(diff?.detail).toContain('tudo aqui é novo');
  });

  it('verificação do grafo em andamento segura a aprovação', () => {
    const items = buildReviewChecklist({
      draft: draft(),
      contentCheck: okContent,
      graph: null,
      openCommentsCount: 0,
      diff: null,
    });

    expect(items.find((item) => item.key === 'graph')?.status).toBe('checking');
    expect(items.find((item) => item.key === 'diff')?.status).toBe('checking');
    expect(reviewApprovalBlocker(items)).toBe('Aguardando a verificação do checklist…');
  });

  it('alvo estrutural do Webmaster não usa o checklist de conteúdo nem o grafo', () => {
    const items = buildReviewChecklist({
      draft: draft({ targetType: 'header', slug: 'header', payload: {}, bodyMdx: '' }),
      // `validateSiteContentPayload` não se aplica a alvos de página: nem é chamado.
      contentCheck: null,
      graph: null,
      openCommentsCount: 0,
      diff: { hasBase: true, summary: { fieldsChanged: 0, linesAdded: 0, linesRemoved: 0 } },
    });

    expect(items.find((item) => item.key === 'content')?.status).toBe('ok');
    expect(items.find((item) => item.key === 'graph')?.status).toBe('ok');
    expect(items.find((item) => item.key === 'diff')?.detail).toBe(
      'Sem diferenças em relação à versão publicada.',
    );
    expect(reviewApprovalBlocker(items)).toBeNull();
  });
});
