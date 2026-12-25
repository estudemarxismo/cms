// @vitest-environment jsdom
// Issue #15 (Fase 3.4) — Tela de Revisão Editorial (abas, thread, aprovação em
// 1 clique e status do PR/CI). Fluxo principal: comentar → resolver → solicitar
// ajustes; e aprovar → publicar via PR. Cobre também o *gate* do checklist e a
// aba Comparação consumindo o diff do servidor.
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  ROLE_PERMISSIONS,
  type Draft,
  type DraftDiff,
  type ReviewComment,
  type User,
} from '@estudemarxismo/shared';
import { App } from '../src/App.js';
import { ReviewWorkspace } from '../src/components/review/ReviewWorkspace.js';
import { ToastProvider } from '../src/components/ToastProvider.js';
import { auditA11y, formatViolations } from './helpers/a11y.js';

beforeAll(() => {
  const emptyRectList = {
    length: 0,
    item: () => null,
    [Symbol.iterator]: function* () {},
  } as unknown as DOMRectList;
  const emptyRect = {
    x: 0,
    y: 0,
    top: 0,
    left: 0,
    bottom: 0,
    right: 0,
    width: 0,
    height: 0,
    toJSON: () => ({}),
  } as DOMRect;
  if (!Range.prototype.getClientRects) Range.prototype.getClientRects = () => emptyRectList;
  if (!Range.prototype.getBoundingClientRect) Range.prototype.getBoundingClientRect = () => emptyRect;
  if (!HTMLElement.prototype.getClientRects) HTMLElement.prototype.getClientRects = () => emptyRectList;
  if (
    typeof Text !== 'undefined' &&
    !(Text.prototype as unknown as { getClientRects?: unknown }).getClientRects
  ) {
    (Text.prototype as unknown as { getClientRects: () => DOMRectList }).getClientRects = () =>
      emptyRectList;
  }
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const revisor: User = {
  id: 'u-rev',
  email: 'revisor@estudemarxismo.test',
  name: 'Rosa Revisora',
  role: 'revisor',
  active: true,
  createdAt: '2026-12-01T00:00:00Z',
  updatedAt: '2026-12-01T00:00:00Z',
};

const writer: User = {
  id: 'u-1',
  email: 'escritor@estudemarxismo.test',
  name: 'Clara Escritora',
  role: 'escritor',
  active: true,
  createdAt: '2026-12-01T00:00:00Z',
  updatedAt: '2026-12-01T00:00:00Z',
};

const VALID_PAYLOAD = {
  titulo: 'O Capital — Capítulo 1',
  resumo: 'A mercadoria e o dinheiro.',
  autor: 'Karl Marx',
  autor_slug: 'karl-marx',
  ano: 1867,
  categoria_principal: 'economia-politica',
  nivel_leitura: 'iniciante',
  tempo_leitura_min: 20,
  licenca: 'CC BY-SA 4.0',
  fonte_nome: 'Redação Estude Marxismo',
  fonte_origem: 'autoral',
  revisao_direitos_autorais: true,
};

function buildDraft(overrides: Partial<Draft> = {}): Draft {
  return {
    id: 'd-15',
    targetType: 'textos',
    slug: 'o-capital-cap-1',
    title: 'O Capital — Capítulo 1',
    payload: VALID_PAYLOAD,
    bodyMdx: 'A riqueza das sociedades em que domina o modo capitalista aparece como uma immensa coleção de mercadorias.',
    status: 'in_review',
    version: 3,
    authorId: writer.id,
    authorName: writer.name,
    reviewerId: null,
    prNumber: null,
    prUrl: null,
    prStatus: null,
    ciStatus: null,
    createdAt: '2026-12-19T10:00:00Z',
    updatedAt: '2026-12-19T10:00:00Z',
    ...overrides,
  };
}

const commentC1: ReviewComment = {
  id: 'c-1',
  draftId: 'd-15',
  authorId: 'u-2',
  authorName: 'Caio Comentarista',
  body: 'A introdução precisa citar a edição de 1867.',
  parentCommentId: null,
  fieldPath: 'bodyMdx',
  createdAt: '2026-12-19T12:00:00Z',
  resolvedAt: null,
  resolvedBy: null,
  resolvedByName: null,
};

const diffFixture: DraftDiff = {
  draftId: 'd-15',
  baseRevisionId: 'rev-pub',
  hasBase: true,
  fields: [
    {
      field: 'title',
      label: 'Título',
      before: 'O Capital — Capítulo 1 (rascunho)',
      after: 'O Capital — Capítulo 1',
      changed: true,
    },
    {
      field: 'summary',
      label: 'Resumo',
      before: 'A mercadoria e o dinheiro.',
      after: 'A mercadoria e o dinheiro.',
      changed: false,
    },
  ],
  lines: [
    { type: 'removed', beforeLine: 1, afterLine: null, text: 'Rascunho antigo da introdução.' },
    { type: 'added', beforeLine: null, afterLine: 1, text: 'A riqueza das sociedades.' },
    { type: 'unchanged', beforeLine: 2, afterLine: 2, text: 'Trecho preservado.' },
  ],
  summary: { fieldsChanged: 1, linesAdded: 1, linesRemoved: 1 },
};

const graphOk = {
  ok: true,
  errors: [],
  duplicateSlugs: [],
  brokenReferences: [],
  prerequisiteCycles: [],
};

function mockJson(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

interface FetchLog {
  method: string;
  path: string;
  body: unknown;
}

/**
 * Stub de `fetch` da tela de revisão: registra cada chamada e responde os
 * endpoints do contrato do backend (#15). `overrides` permite trocar uma
 * resposta pontual (ex.: draft inválido, publish com erro).
 */
function stubReviewFetch(options: {
  draft?: Draft;
  comments?: ReviewComment[];
  diff?: DraftDiff;
} = {}) {
  const calls: FetchLog[] = [];
  const draft = options.draft ?? buildDraft();
  let comments = options.comments ?? [commentC1];
  const diff = options.diff ?? diffFixture;

  const fetchMock = vi.fn(async (url: string | URL, init?: RequestInit) => {
    const path = String(url);
    const method = init?.method ?? 'GET';
    const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined;
    calls.push({ method, path, body });

    if (path === '/api/health') return mockJson({ status: 'ok' });
    if (path === '/api/auth/config') {
      return mockJson({ mode: 'cloudflare', logoutUrl: '/cdn-cgi/access/logout' });
    }
    if (path === '/api/me') return mockJson({ user: revisor, permissions: ROLE_PERMISSIONS.revisor });
    if (path === '/api/version') {
      return mockJson({ version: '0.13.0', commit: 'abc1234', builtAt: null, env: 'production' });
    }
    if (path.startsWith('/api/drafts/')) {
      if (path === `/api/drafts/${draft.id}` && method === 'GET') {
        return mockJson({ draft, comments });
      }
      if (path === `/api/drafts/${draft.id}/diff`) return mockJson(diff);
      if (path === `/api/drafts/${draft.id}/validate-graph`) return mockJson(graphOk);
      if (path === `/api/drafts/${draft.id}/comments` && method === 'POST') {
        const input = body as { body: string; fieldPath?: string; parentCommentId?: string };
        const created: ReviewComment = {
          id: `c-new-${comments.length + 1}`,
          draftId: draft.id,
          authorId: revisor.id,
          authorName: revisor.name,
          body: input.body,
          parentCommentId: input.parentCommentId ?? null,
          fieldPath: input.fieldPath ?? null,
          createdAt: '2026-12-20T09:00:00Z',
          resolvedAt: null,
          resolvedBy: null,
          resolvedByName: null,
        };
        comments = [...comments, created];
        return mockJson({ comment: created }, 201);
      }
      if (path.endsWith('/resolve') && method === 'POST') {
        const commentId = path.split('/').at(-2) as string;
        const resolved: ReviewComment = {
          ...(comments.find((c) => c.id === commentId) as ReviewComment),
          resolvedAt: '2026-12-20T09:30:00Z',
          resolvedBy: revisor.id,
          resolvedByName: revisor.name,
        };
        comments = comments.map((c) => (c.id === commentId ? resolved : c));
        return mockJson({ comment: resolved });
      }
      if (path === `/api/drafts/${draft.id}/status` && method === 'POST') {
        const input = body as { status: string; comment?: string };
        return mockJson({
          draft: { ...draft, status: input.status },
          comment: input.comment
            ? {
                id: 'c-reject',
                draftId: draft.id,
                authorId: revisor.id,
                authorName: revisor.name,
                body: input.comment,
                createdAt: '2026-12-20T09:45:00Z',
                resolvedAt: null,
              }
            : null,
        });
      }
      if (path === `/api/drafts/${draft.id}/publish` && method === 'POST') {
        return mockJson({
          published: true,
          branchName: `editorial/${draft.slug}`,
          relativePath: 'src/content/textos/pt-br/o-capital-cap-1.mdx',
          commitSha: 'deadbee',
          pr: { number: 41, url: 'https://github.com/estudemarxismo/site/pull/41' },
        });
      }
      if (path === `/api/drafts/${draft.id}/sync-pr` && method === 'POST') {
        return mockJson({
          pr: { number: 41, url: 'https://github.com/estudemarxismo/site/pull/41', merged: false },
          status: 'pr_open',
        });
      }
    }
    if (path.startsWith('/api/drafts')) {
      // A listagem (`GET /api/drafts`) é enxuta e não traz `bodyMdx` (Issue #70).
      const listItem: Record<string, unknown> = { ...draft };
      delete listItem.bodyMdx;
      return mockJson({ drafts: [listItem] });
    }
    return mockJson({});
  });

  vi.stubGlobal('fetch', fetchMock);
  return { calls, fetchMock };
}

function renderWorkspace(draft = buildDraft()) {
  const onClose = vi.fn();
  const onDraftChanged = vi.fn();
  render(
    <ToastProvider>
      <ReviewWorkspace
        draftId={draft.id}
        initialTitle={draft.title}
        currentUser={revisor}
        onClose={onClose}
        onDraftChanged={onDraftChanged}
      />
    </ToastProvider>,
  );
  return { onClose, onDraftChanged };
}

describe('Tela de Revisão Editorial — fluxo principal (#15)', () => {
  it('abre pela Fila de Revisão, comenta, resolve e solicita ajustes', async () => {
    const { calls } = stubReviewFetch();

    render(<App />);

    const navReview = await screen.findByRole('button', { name: 'Revisão' });
    fireEvent.click(navReview);

    // R9 (#198) — ações de linha são botões-ícone; o grupo da linha dá o contexto.
    const reviewRow = await screen.findByTestId('draft-row-d-15');
    fireEvent.click(within(reviewRow).getByRole('button', { name: 'Abrir revisão' }));

    const workspace = await screen.findByTestId('review-workspace');
    expect(within(workspace).getByTestId('review-title')).toHaveTextContent(
      'Revisão — O Capital — Capítulo 1',
    );

    // Thread carregada do GET /api/drafts/:id (autor, âncora de campo e data).
    const thread = await screen.findByTestId('review-thread');
    expect(thread).toHaveTextContent('Caio Comentarista');
    expect(thread).toHaveTextContent('A introdução precisa citar a edição de 1867.');
    expect(thread).toHaveTextContent('Corpo');

    // 1) Comentar com âncora de campo.
    fireEvent.change(within(thread).getByLabelText('Novo comentário'), {
      target: { value: 'Vale conferir a tradução do termo.' },
    });
    fireEvent.change(within(thread).getByLabelText('Vincular ao campo'), {
      target: { value: 'payload' },
    });
    fireEvent.click(within(thread).getByRole('button', { name: 'Comentar' }));

    await waitFor(() => {
      const post = calls.find(
        (call) => call.method === 'POST' && call.path === '/api/drafts/d-15/comments',
      );
      expect(post?.body).toEqual({ body: 'Vale conferir a tradução do termo.', fieldPath: 'payload' });
    });
    expect(await within(thread).findByText('Vale conferir a tradução do termo.')).toBeInTheDocument();
    // O texto do composer é limpo só depois do sucesso.
    expect(within(thread).getByLabelText('Novo comentário')).toHaveValue('');

    // 2) Resolver o comentário existente (idempotente no servidor).
    fireEvent.click(within(thread).getByRole('button', { name: /Resolver comentário de Caio/ }));

    await waitFor(() => {
      expect(
        calls.some(
          (call) => call.method === 'POST' && call.path === '/api/drafts/d-15/comments/c-1/resolve',
        ),
      ).toBe(true);
    });
    const resolvedBlock = await within(thread).findByTestId('review-thread-resolved');
    expect(resolvedBlock).toHaveTextContent('Resolvido por Rosa Revisora');
    // O resolvido sai da lista aberta e vai para o histórico (<details>), sem sumir.
    const openRegion = within(thread).getByTestId('review-thread-open');
    expect(within(openRegion).queryByText('A introdução precisa citar a edição de 1867.')).toBeNull();
    expect(within(resolvedBlock).getByText('A introdução precisa citar a edição de 1867.')).toBeInTheDocument();

    // 3) Solicitar ajustes → transição changes_requested com motivo.
    fireEvent.click(screen.getByRole('button', { name: 'Solicitar ajustes' }));
    const rejectPanel = await screen.findByTestId('review-reject-panel');
    fireEvent.change(within(rejectPanel).getByLabelText(/Motivo da recusa/i), {
      target: { value: 'Reescrever a introdução com a edição de 1867.' },
    });
    fireEvent.click(within(rejectPanel).getByRole('button', { name: 'Confirmar recusa' }));

    await waitFor(() => {
      const transition = calls.find(
        (call) => call.method === 'POST' && call.path === '/api/drafts/d-15/status',
      );
      expect(transition?.body).toEqual({
        status: 'changes_requested',
        comment: 'Reescrever a introdução com a edição de 1867.',
      });
    });

    // Volta para a fila (o rascunho sai de `in_review`).
    await waitFor(() =>
      expect(screen.queryByTestId('review-workspace')).not.toBeInTheDocument(),
    );
  }, 15000);

  it('aprova em 1 clique quando o checklist está verde e publica via PR', async () => {
    const { calls } = stubReviewFetch();
    renderWorkspace();

    const approve = await screen.findByRole('button', { name: 'Aprovar e abrir PR' });
    await waitFor(() => expect(approve).toBeEnabled(), { timeout: 5000 });
    expect(screen.queryByTestId('review-approve-reason')).not.toBeInTheDocument();

    fireEvent.click(approve);

    await waitFor(() => {
      const publish = calls.find(
        (call) => call.method === 'POST' && call.path === '/api/drafts/d-15/publish',
      );
      // ADR-0010a: envia a versão carregada (CAS) — nada de publicar às cegas.
      expect(publish?.body).toEqual({ expectedVersion: 3 });
    });

    const banner = await screen.findByTestId('publish-success-banner');
    expect(within(banner).getByRole('link', { name: /PR #41|Pull Request/i })).toHaveAttribute(
      'href',
      'https://github.com/estudemarxismo/site/pull/41',
    );
  }, 15000);

  it('bloqueia a aprovação com motivo visível quando a validação do conteúdo falha', async () => {
    const invalid = buildDraft({
      payload: { titulo: 'O Capital — Capítulo 1', categoria_principal: 'economia-politica' },
    });
    const { calls } = stubReviewFetch({ draft: invalid });
    renderWorkspace(invalid);

    const approve = await screen.findByRole('button', { name: 'Aprovar e abrir PR' });
    await waitFor(() => expect(approve).toBeDisabled(), { timeout: 5000 });

    const reason = screen.getByTestId('review-approve-reason');
    expect(reason).toHaveTextContent('Resolva os itens do checklist para aprovar.');
    expect(approve).toHaveAttribute('aria-describedby', reason.id);

    fireEvent.click(approve);
    expect(
      calls.some((call) => call.method === 'POST' && call.path === '/api/drafts/d-15/publish'),
    ).toBe(false);

    // O checklist aponta os campos com rótulos humanos (nunca o nome cru).
    fireEvent.click(screen.getByRole('tab', { name: 'Checklist' }));
    const checklist = await screen.findByTestId('review-checklist');
    await waitFor(() => expect(checklist).toHaveTextContent('Autores da obra'));
    expect(checklist).not.toHaveTextContent('autor_slug');
  }, 15000);

  it('aba Comparação renderiza o diff do servidor sem depender de cor', async () => {
    stubReviewFetch();
    renderWorkspace();

    fireEvent.click(await screen.findByRole('tab', { name: 'Comparação' }));

    const panel = await screen.findByTestId('review-tab-diff');
    await waitFor(() => expect(panel).toHaveTextContent('1 campo alterado · +1 linha · −1 linha'));

    // Campos: <dl> com rótulo humano e estado textual.
    const fields = within(panel).getByTestId('diff-fields');
    expect(within(fields).getByText('Título')).toBeInTheDocument();
    expect(within(fields).getAllByText('Alterado').length).toBeGreaterThan(0);
    expect(within(fields).getAllByText('Sem alteração').length).toBeGreaterThan(0);

    // Linhas: prefixo textual + aria-label por linha (WCAG 1.4.1).
    const lines = within(panel).getByTestId('diff-lines');
    expect(within(lines).getByLabelText('linha removida')).toHaveTextContent(
      'Rascunho antigo da introdução.',
    );
    expect(within(lines).getByLabelText('linha adicionada')).toHaveTextContent(
      'A riqueza das sociedades.',
    );
    expect(within(lines).getByLabelText('linha inalterada')).toHaveTextContent('Trecho preservado.');
  }, 15000);

  it('exibe o status do PR/CI do backend e permite atualizar', async () => {
    const withPr = buildDraft({
      status: 'pr_open',
      prNumber: 41,
      prUrl: 'https://github.com/estudemarxismo/site/pull/41',
      prStatus: 'open',
      ciStatus: 'queued',
    });
    const { calls } = stubReviewFetch({ draft: withPr });
    renderWorkspace(withPr);

    const card = await screen.findByTestId('pr-status-card');
    await waitFor(() =>
      expect(card).toHaveTextContent('PR #41 aberto · CI: aguardando veredito no GitHub'),
    );

    fireEvent.click(within(card).getByRole('button', { name: 'Atualizar status' }));
    await waitFor(() =>
      expect(
        calls.some(
          (call) => call.method === 'POST' && call.path === '/api/drafts/d-15/sync-pr',
        ),
      ).toBe(true),
    );
  }, 15000);

  it('não tem violações críticas/sérias de acessibilidade (WCAG A/AA)', async () => {
    stubReviewFetch();
    const { container } = render(
      <ToastProvider>
        <ReviewWorkspace
          draftId="d-15"
          initialTitle="O Capital — Capítulo 1"
          currentUser={revisor}
          onClose={vi.fn()}
        />
      </ToastProvider>,
    );

    await screen.findByTestId('review-checklist');
    const report = await auditA11y(container);
    expect(report.blocking, formatViolations(report.blocking)).toHaveLength(0);
  }, 30000);
});
