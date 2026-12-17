// @vitest-environment jsdom
//
// ADR-0010d — UX dos `409` do publish (concorrência).
//
// Cobre o `PublishConflictBanner` (STALE_DRAFT / PUBLISH_IN_PROGRESS /
// PUBLISH_BRANCH_CONFLICT) com role=alert e ações, e a integração no editor:
// o erro do POST vira o banner acionável e o botão "Recarregar rascunho"/
// "Atualizar status" dispara o refetch (`onReloadDraft`).
import '@testing-library/jest-dom/vitest';
import { useState } from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { type Draft, type User } from '@estudemarxismo/shared';
import {
  PublishConflictBanner,
  describePublishConflictContent,
  formatConflictTimestamp,
} from '../src/components/SiteCatalogFeedback.js';
import { ApiError, describePublishConflict } from '../src/lib/api.js';
import { TextAnalysisEditor } from '../src/components/TextAnalysisEditor.js';
import { ToastProvider } from '../src/components/ToastProvider.js';

beforeAll(() => {
  // jsdom não implementa getClientRects/getBoundingClientRect em Range/Text
  // (usado pelo ProseMirror no editor rico).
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
  if (
    typeof Text !== 'undefined' &&
    !(Text.prototype as unknown as { getClientRects?: unknown }).getClientRects
  ) {
    (Text.prototype as unknown as { getClientRects: () => DOMRectList }).getClientRects =
      () => emptyRectList;
  }
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function mockJson(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('PublishConflictBanner — componente', () => {
  it('STALE_DRAFT: role=alert com quem/quando e a ação "Recarregar rascunho"', () => {
    const onReload = vi.fn();
    const onDismiss = vi.fn();
    render(
      <PublishConflictBanner
        conflict={{
          kind: 'stale_draft',
          currentVersion: 3,
          lastEditedBy: 'Rosa Revisora',
          lastEditedAt: '2026-12-17T18:49:00Z',
        }}
        onReload={onReload}
        onDismiss={onDismiss}
      />,
    );

    const banner = screen.getByTestId('publish-conflict-banner');
    expect(banner).toHaveAttribute('role', 'alert');
    expect(banner).toHaveAttribute('aria-atomic', 'true');
    expect(banner).toHaveAttribute('data-conflict-kind', 'stale_draft');
    expect(screen.getByTestId('publish-conflict-title')).toHaveTextContent(
      'Rascunho desatualizado',
    );
    const message = screen.getByTestId('publish-conflict-message');
    expect(message).toHaveTextContent('Outra pessoa alterou este rascunho');
    expect(message).toHaveTextContent('Rosa Revisora');
    expect(message).toHaveTextContent('Recarregue para ver a versão atual antes de publicar');

    fireEvent.click(screen.getByRole('button', { name: /Recarregar rascunho/i }));
    expect(onReload).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTestId('publish-conflict-dismiss'));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('STALE_DRAFT: omite o "quem/quando" quando os campos vêm ausentes', () => {
    render(
      <PublishConflictBanner
        conflict={{ kind: 'stale_draft', currentVersion: null, lastEditedBy: null, lastEditedAt: null }}
        onReload={vi.fn()}
        onDismiss={vi.fn()}
      />,
    );
    const message = screen.getByTestId('publish-conflict-message');
    expect(message).toHaveTextContent('Outra pessoa alterou este rascunho.');
    expect(message).not.toHaveTextContent('às');
  });

  it('PUBLISH_IN_PROGRESS: anuncia "desde" e a ação "Atualizar status"', () => {
    const onReload = vi.fn();
    render(
      <PublishConflictBanner
        conflict={{ kind: 'publish_in_progress', startedAt: '2026-12-17T19:05:00Z' }}
        onReload={onReload}
        onDismiss={vi.fn()}
      />,
    );

    const banner = screen.getByTestId('publish-conflict-banner');
    expect(banner).toHaveAttribute('data-conflict-kind', 'publish_in_progress');
    const message = screen.getByTestId('publish-conflict-message');
    expect(message).toHaveTextContent('Já existe uma publicação em andamento para este rascunho');
    expect(message).toHaveTextContent('desde');
    expect(message).toHaveTextContent('Aguarde concluir');

    fireEvent.click(screen.getByRole('button', { name: /Atualizar status/i }));
    expect(onReload).toHaveBeenCalledTimes(1);
  });

  it('PUBLISH_IN_PROGRESS: com loading desabilita a ação e mostra "Atualizando…"', () => {
    render(
      <PublishConflictBanner
        conflict={{ kind: 'publish_in_progress', startedAt: null }}
        loading
        onReload={vi.fn()}
        onDismiss={vi.fn()}
      />,
    );
    const button = screen.getByTestId('publish-conflict-reload-button');
    expect(button).toBeDisabled();
    expect(button).toHaveTextContent('Atualizando…');
  });

  it('PUBLISH_BRANCH_CONFLICT: CTA "Republicar do zero" desabilitado com tooltip "em breve" por padrão', () => {
    render(
      <PublishConflictBanner
        conflict={{ kind: 'branch_conflict', subcode: 'BRANCH_CONFLICT' }}
        onReload={vi.fn()}
        onDismiss={vi.fn()}
      />,
    );

    const banner = screen.getByTestId('publish-conflict-banner');
    expect(banner).toHaveAttribute('data-conflict-kind', 'branch_conflict');
    expect(screen.getByTestId('publish-conflict-message')).toHaveTextContent(
      'O branch de publicação diverge no GitHub',
    );
    const cta = screen.getByTestId('publish-conflict-republish-button');
    expect(cta).toBeDisabled();
    expect(cta).toHaveAttribute('title', expect.stringContaining('em breve'));
  });

  it('PUBLISH_BRANCH_CONFLICT: habilita "Republicar do zero" quando o backend expõe a opção', () => {
    const onRepublish = vi.fn();
    render(
      <PublishConflictBanner
        conflict={{ kind: 'branch_conflict', subcode: 'BRANCH_CONFLICT' }}
        republishAvailable
        onRepublish={onRepublish}
        onReload={vi.fn()}
        onDismiss={vi.fn()}
      />,
    );
    const cta = screen.getByTestId('publish-conflict-republish-button');
    expect(cta).toBeEnabled();
    fireEvent.click(cta);
    expect(onRepublish).toHaveBeenCalledTimes(1);
  });
});

describe('describePublishConflict — normalização do 409', () => {
  it('extrai os campos do STALE_DRAFT', () => {
    const error = new ApiError(409, 'STALE_DRAFT', 'conflito', undefined, {
      currentVersion: 7,
      lastEditedBy: 'Carlos',
      lastEditedAt: '2026-12-17T19:10:00Z',
    });
    expect(describePublishConflict(error)).toEqual({
      kind: 'stale_draft',
      currentVersion: 7,
      lastEditedBy: 'Carlos',
      lastEditedAt: '2026-12-17T19:10:00Z',
    });
  });

  it('extrai o startedAt do PUBLISH_IN_PROGRESS', () => {
    const error = new ApiError(409, 'PUBLISH_IN_PROGRESS', 'em andamento', undefined, {
      startedAt: '2026-12-17T19:05:00Z',
    });
    expect(describePublishConflict(error)).toEqual({
      kind: 'publish_in_progress',
      startedAt: '2026-12-17T19:05:00Z',
    });
  });

  it('extrai o subcode do PUBLISH_BRANCH_CONFLICT', () => {
    const error = new ApiError(409, 'PUBLISH_BRANCH_CONFLICT', 'diverge', undefined, {
      subcode: 'BRANCH_CONFLICT',
    });
    expect(describePublishConflict(error)).toEqual({
      kind: 'branch_conflict',
      subcode: 'BRANCH_CONFLICT',
    });
  });

  it('devolve null para outros erros e para status ≠ 409', () => {
    expect(describePublishConflict(new ApiError(422, 'ASTRO_CHECK_FAILED', 'x'))).toBeNull();
    expect(describePublishConflict(new ApiError(400, 'STALE_DRAFT', 'x'))).toBeNull();
  });
});

describe('formatConflictTimestamp', () => {
  it('formata ISO válido e devolve null para ausente/inválido', () => {
    expect(formatConflictTimestamp(null)).toBeNull();
    expect(formatConflictTimestamp('não é data')).toBeNull();
    expect(formatConflictTimestamp('2026-12-17T19:10:00Z')).toMatch(/\d{2}\/\d{2}\/\d{4}/);
  });
});

describe('describePublishConflictContent', () => {
  it('usa o mesmo texto em qualquer consumidor (fonte única)', () => {
    const content = describePublishConflictContent({
      kind: 'publish_in_progress',
      startedAt: '2026-12-17T19:05:00Z',
    });
    expect(content.title).toBe('Publicação em andamento');
    expect(content.actionLabel).toBe('Atualizar status');
  });
});

const reviewer: User = {
  id: 'u-rev',
  email: 'revisor@estudemarxismo.test',
  name: 'Rosa Revisora',
  role: 'revisor',
  active: true,
  createdAt: '2026-12-15T00:00:00Z',
  updatedAt: '2026-12-15T00:00:00Z',
};

const validReviewDraft: Draft = {
  id: 'd-rev-conflict',
  version: 1,
  targetType: 'textos',
  slug: 'teses-sobre-feuerbach',
  title: 'Teses sobre Feuerbach',
  payload: {
    titulo: 'Teses sobre Feuerbach',
    resumo: 'Onze teses filosóficas redigidas por Karl Marx em 1845 sobre a práxis.',
    autor: 'Karl Marx',
    autor_slug: 'karl-marx',
    ano: 1845,
    categoria_principal: 'materialismo-historico',
    nivel_leitura: 'iniciante',
    tempo_leitura_min: 6,
    licenca: 'Dominio Publico',
    fonte_nome: 'Redação Estude Marxismo',
    revisao_direitos_autorais: true,
  },
  bodyMdx: 'Os filósofos apenas interpretaram o mundo.',
  status: 'in_review',
  authorId: 'u-writer',
  reviewerId: null,
  prNumber: null,
  prUrl: null,
  createdAt: '2026-12-15T00:00:00Z',
  updatedAt: '2026-12-15T00:00:00Z',
};

/** Monta um editor com um `fetch` que responde 409 no POST de publish. */
function renderEditorWithPublishError(
  body: Record<string, unknown>,
  onReloadDraft?: () => Promise<void> | void,
) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string | URL, init?: RequestInit) => {
      const s = String(url);
      if (s.includes('/api/site/content/')) return mockJson({ items: [] });
      if (s.includes('/api/media')) return mockJson({ assets: [] });
      if (s.endsWith('/publish') && init?.method === 'POST') return mockJson(body, 409);
      return mockJson({ draft: validReviewDraft });
    }),
  );

  function Harness() {
    const [current, setCurrent] = useState<Draft>(validReviewDraft);
    return (
      <ToastProvider>
        <TextAnalysisEditor
          draft={current}
          currentUser={reviewer}
          onBack={vi.fn()}
          onDraftUpdated={setCurrent}
          onReloadDraft={onReloadDraft}
        />
      </ToastProvider>
    );
  }

  render(<Harness />);
  fireEvent.click(screen.getByTestId('editor-publish-button'));
}

describe('Editor — STALE_DRAFT vira banner acionável', () => {
  it('mostra quem/quando e dispara onReloadDraft ao clicar em "Recarregar rascunho"', async () => {
    const onReloadDraft = vi.fn(async () => {});
    renderEditorWithPublishError(
      {
        error: 'STALE_DRAFT',
        message: 'Rascunho modificado.',
        currentVersion: 2,
        lastEditedBy: 'Carlos Colega',
        lastEditedAt: '2026-12-17T19:10:00Z',
      },
      onReloadDraft,
    );

    const banner = await screen.findByTestId('publish-conflict-banner');
    expect(banner).toHaveAttribute('data-conflict-kind', 'stale_draft');
    expect(screen.getByTestId('publish-conflict-message')).toHaveTextContent('Carlos Colega');
    // O banner genérico de erro NÃO aparece quando há conflito acionável.
    expect(screen.queryByTestId('publish-error-banner')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Recarregar rascunho/i }));
    await waitFor(() => expect(onReloadDraft).toHaveBeenCalledTimes(1));
  });
});

describe('Editor — PUBLISH_IN_PROGRESS vira banner acionável', () => {
  it('mostra "desde" e dispara onReloadDraft ao clicar em "Atualizar status"', async () => {
    const onReloadDraft = vi.fn(async () => {});
    renderEditorWithPublishError(
      {
        error: 'PUBLISH_IN_PROGRESS',
        message: 'Publicação em andamento.',
        startedAt: '2026-12-17T19:05:00Z',
      },
      onReloadDraft,
    );

    const banner = await screen.findByTestId('publish-conflict-banner');
    expect(banner).toHaveAttribute('data-conflict-kind', 'publish_in_progress');
    expect(screen.getByTestId('publish-conflict-message')).toHaveTextContent('desde');

    fireEvent.click(screen.getByRole('button', { name: /Atualizar status/i }));
    await waitFor(() => expect(onReloadDraft).toHaveBeenCalledTimes(1));
  });
});

describe('Editor — sem onReloadDraft faz refetch local do rascunho', () => {
  it('busca a versão atual via GET e atualiza o rascunho', async () => {
    const onDraftUpdated = vi.fn();
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string | URL, init?: RequestInit) => {
        const s = String(url);
        if (s.includes('/api/site/content/')) return mockJson({ items: [] });
        if (s.includes('/api/media')) return mockJson({ assets: [] });
        if (s.endsWith('/publish') && init?.method === 'POST') {
          return mockJson(
            {
              error: 'STALE_DRAFT',
              message: 'Rascunho modificado.',
              currentVersion: 2,
              lastEditedBy: 'Carlos',
              lastEditedAt: '2026-12-17T19:10:00Z',
            },
            409,
          );
        }
        if (s.endsWith('/api/drafts/d-rev-conflict')) return mockJson({ draft: validReviewDraft });
        return mockJson({ draft: validReviewDraft });
      }),
    );

    function Harness() {
      const [current, setCurrent] = useState<Draft>(validReviewDraft);
      return (
        <ToastProvider>
          <TextAnalysisEditor
            draft={current}
            currentUser={reviewer}
            onBack={vi.fn()}
            onDraftUpdated={(updated) => {
              setCurrent(updated);
              onDraftUpdated(updated);
            }}
          />
        </ToastProvider>
      );
    }

    render(<Harness />);
    fireEvent.click(screen.getByTestId('editor-publish-button'));

    await screen.findByTestId('publish-conflict-banner');
    fireEvent.click(screen.getByRole('button', { name: /Recarregar rascunho/i }));

    await waitFor(() => expect(onDraftUpdated).toHaveBeenCalled());
  });
});
