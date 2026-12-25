// @vitest-environment jsdom
//
// UX 17/12 — feedback visual do "Publicar via PR".
//
// O `publish` é um único `POST` que pode levar 30–90s (npm ci + astro check no
// backend). Só trocar o texto do botão dava a sensação de travamento; este
// arquivo cobre o `PublishProgressBanner` (spinner + barra indeterminada +
// contador de tempo + `aria-busy`/`role=status`) e a sua integração nas duas
// telas que publicam (lista editorial e editor).
import '@testing-library/jest-dom/vitest';
import { useState } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { ROLE_PERMISSIONS, type Draft, type User } from '@estudemarxismo/shared';
import {
  PublishErrorBanner,
  PublishFeedbackBanner,
  PublishProgressBanner,
  type PublishFeedback,
} from '../src/components/SiteCatalogFeedback.js';
import { ApiError, describePublishError } from '../src/lib/api.js';
import { App } from '../src/App.js';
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
  if (typeof Text !== 'undefined' && !(Text.prototype as unknown as { getClientRects?: unknown }).getClientRects) {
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

/** Instala um `matchMedia` determinístico (jsdom não o implementa). */
function stubMatchMedia(matches: boolean) {
  const mediaQueryList = {
    matches,
    media: '(prefers-reduced-motion: reduce)',
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(() => false),
  } as unknown as MediaQueryList;
  vi.stubGlobal('matchMedia', vi.fn(() => mediaQueryList));
  return mediaQueryList;
}

const reviewer: User = {
  id: 'u-rev',
  email: 'revisor@estudemarxismo.test',
  name: 'Rosa Revisora',
  role: 'revisor',
  active: true,
  createdAt: '2026-12-15T00:00:00Z',
  updatedAt: '2026-12-15T00:00:00Z',
};

const reviewDraft: Draft = {
  id: 'd-rev-1',
  // ADR-0010a — o publish envia a versão da revisão carregada (`expectedVersion`);
  // a UI a lê do rascunho, então a fixture precisa trazê-la (como o backend faz).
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

const BYPASS_URL_STAGE_PR =
  'https://github.com/estudemarxismo/site/security/secret-scanning/unblock-secret/AbCdEfGhIjKlMnOpQrStUvWxYz012345';

describe('PublishErrorBanner — mensagem por stage do servidor e rodapé não absoluto (S1 do review do PR #186)', () => {
  /** `describePublishError` do 422 `stage: 'pr'` como as telas (App/editor/review) o produzem. */
  function stagePrFeedback(message: string): PublishFeedback {
    const error = new ApiError(422, 'PUBLISH_SECRET_SCANNING_BLOCKED', message, undefined, {
      error: 'PUBLISH_SECRET_SCANNING_BLOCKED',
      message,
      stage: 'pr',
      subcode: 'SECRET_SCANNING_BLOCKED',
      bypassUrl: BYPASS_URL_STAGE_PR,
    });
    return { tone: 'error', ...describePublishError(error) };
  }

  function renderStagePr(message: string) {
    render(
      <PublishFeedbackBanner
        feedback={stagePrFeedback(message)}
        retrying={false}
        onRetry={() => {}}
        onDismiss={() => {}}
      />,
    );
    return screen.getByTestId('publish-error-banner');
  }

  it('stage "pr" compensado: mostra "o CMS removeu a branch" e a URL rotulada nos detalhes', () => {
    const banner = renderStagePr(
      'O GitHub bloqueou a abertura do Pull Request porque o conteúdo contém algo com aparência de segredo (secret scanning push protection) depois que a branch editorial já tinha sido enviada ao repositório; o CMS removeu a branch e nenhum Pull Request foi aberto. Revise o conteúdo e remova o trecho que parece segredo.',
    );

    expect(banner).toHaveTextContent(/o CMS removeu a branch e nenhum Pull Request foi aberto/i);
    const details = screen.getByTestId('publish-error-details');
    expect(details).toHaveTextContent(/só abre para quem fez o push/);
    expect(details).toHaveTextContent(BYPASS_URL_STAGE_PR);
    expect(banner).not.toHaveTextContent(/Nada foi alterado no repositório/i);
    expect(banner).not.toHaveTextContent(/pode tentar de novo com segurança/i);
  });

  it('stage "pr" sem compensação: mostra que a branch NÃO foi removida e manda removê-la antes de republicar', () => {
    const banner = renderStagePr(
      'O GitHub bloqueou a abertura do Pull Request porque o conteúdo contém algo com aparência de segredo (secret scanning push protection) depois que a branch editorial já tinha sido enviada ao repositório — e ela NÃO foi removida: remova a branch editorial manualmente antes de republicar. Nenhum Pull Request foi aberto.',
    );

    expect(banner).toHaveTextContent(/ela NÃO foi removida: remova a branch editorial manualmente/);
    expect(banner).not.toHaveTextContent(/pode tentar de novo com segurança/i);
  });

  it('rodapé condicional: um 500 depois do PR criado não pode afirmar "Nenhum Pull Request foi aberto"', () => {
    render(
      <PublishErrorBanner
        message="Erro interno do servidor."
        onRetry={() => {}}
        onDismiss={() => {}}
      />,
    );

    const banner = screen.getByTestId('publish-error-banner');
    expect(banner).not.toHaveTextContent(/Nenhum Pull Request foi aberto/i);
    expect(banner).not.toHaveTextContent(/Nada foi alterado no repositório/i);
    expect(banner).toHaveTextContent(
      /Se o Pull Request já tiver sido aberto, confira-o no GitHub antes de tentar de novo\./,
    );
    expect(screen.getByTestId('publish-retry-button')).toHaveTextContent('Tentar de novo');
  });
});

describe('PublishProgressBanner — componente do estado publishing', () => {
  it('anuncia o progresso com role=status, aria-live, aria-busy e a fase honesta', () => {
    render(<PublishProgressBanner draftTitle="Teses sobre Feuerbach" />);

    const banner = screen.getByTestId('publish-progress-banner');
    expect(banner).toHaveAttribute('role', 'status');
    expect(banner).toHaveAttribute('aria-live', 'polite');
    expect(banner).toHaveAttribute('aria-busy', 'true');
    expect(banner).toHaveTextContent(
      'Publicando… enviando conteúdo e verificando o site (pode levar até 1 min)',
    );
    expect(banner).toHaveTextContent('Teses sobre Feuerbach');

    // Barra indeterminada exposta como progressbar acessível (sem valor falso).
    const track = screen.getByRole('progressbar', { name: /Progresso da publicação/i });
    expect(track).toHaveAttribute('aria-valuetext', 'Em andamento');
    expect(track).not.toHaveAttribute('aria-valuenow');
    expect(screen.getByTestId('publish-progress-bar')).toHaveClass('cms-progress-indeterminate');
  });

  it('avança o contador de tempo a cada segundo (fake timers)', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    render(<PublishProgressBanner />);

    expect(screen.getByTestId('publish-elapsed')).toHaveTextContent('0:00');

    await act(async () => {
      vi.advanceTimersByTime(2000);
    });

    expect(screen.getByTestId('publish-elapsed')).toHaveTextContent('0:02');
  });

  it('limpa o intervalo no unmount (sem vazamento de timer)', () => {
    vi.useFakeTimers();
    const clearIntervalSpy = vi.spyOn(window, 'clearInterval');
    const { unmount } = render(<PublishProgressBanner />);

    unmount();

    expect(clearIntervalSpy).toHaveBeenCalled();
    clearIntervalSpy.mockRestore();
  });

  it('respeita prefers-reduced-motion (matchMedia): barra estática e sem animação', async () => {
    stubMatchMedia(true);
    render(<PublishProgressBanner />);

    const banner = await screen.findByTestId('publish-progress-banner');
    await waitFor(() => expect(banner).toHaveAttribute('data-reduced-motion', 'true'));

    const bar = screen.getByTestId('publish-progress-bar');
    expect(bar).not.toHaveClass('cms-progress-indeterminate');
    expect(bar).toHaveClass('w-full');
  });

  it('com movimento normal mantém a barra animada (data-reduced-motion=false)', () => {
    stubMatchMedia(false);
    render(<PublishProgressBanner />);

    expect(screen.getByTestId('publish-progress-banner')).toHaveAttribute(
      'data-reduced-motion',
      'false',
    );
    expect(screen.getByTestId('publish-progress-bar')).toHaveClass('cms-progress-indeterminate');
  });
});

describe('Publicar via PR — integração na lista editorial (App)', () => {
  it('mostra progresso, bloqueia ações, ignora clique duplo e troca pelo banner de sucesso', async () => {
    const publishSpy = vi.fn();
    let resolvePublish!: (res: Response) => void;
    const pending = new Promise<Response>((resolve) => {
      resolvePublish = resolve;
    });

    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string | URL, init?: RequestInit) => {
        const s = String(url);
        if (s === '/api/health') return mockJson({ status: 'ok' });
        if (s === '/api/me') return mockJson({ user: reviewer, permissions: ROLE_PERMISSIONS.revisor });
        if (s === '/api/drafts/d-rev-1/publish' && init?.method === 'POST') {
          publishSpy();
          return pending;
        }
        if (s.startsWith('/api/drafts')) return mockJson({ drafts: [reviewDraft] });
        return mockJson({});
      }),
    );

    render(<App />);
    const nav = await screen.findByRole('navigation', { name: 'Seções do CMS' });
    fireEvent.click(within(nav).getByRole('button', { name: /^Rascunhos/ }));
    const row = await screen.findByTestId('draft-row-d-rev-1');
    fireEvent.click(
      within(row).getByRole('button', { name: 'Publicar via PR' }),
    );

    // Estado `publishing`: banner de progresso no lugar do resultado.
    const banner = await screen.findByTestId('publish-progress-banner');
    expect(banner).toHaveAttribute('role', 'status');
    expect(banner).toHaveAttribute('aria-live', 'polite');
    expect(banner).toHaveAttribute('aria-busy', 'true');
    expect(banner).toHaveTextContent('Publicando…');
    expect(screen.queryByTestId('publish-success-banner')).not.toBeInTheDocument();
    expect(screen.queryByTestId('publish-error-banner')).not.toBeInTheDocument();

    // Ações do rascunho bloqueadas (Publicar, Arquivar, Excluir).
    expect(
      within(row).getByRole('button', { name: 'Publicar via PR' }),
    ).toBeDisabled();
    expect(within(row).getByRole('button', { name: 'Arquivar' })).toBeDisabled();
    expect(within(row).getByRole('button', { name: 'Mover para a lixeira' })).toBeDisabled();

    // Clique duplo não dispara um segundo POST.
    fireEvent.click(
      within(row).getByRole('button', { name: 'Publicar via PR' }),
    );
    expect(publishSpy).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolvePublish(
        mockJson({
          published: true,
          branchName: 'editorial/textos-teses-sobre-feuerbach',
          relativePath: 'src/content/textos/pt-br/teses-sobre-feuerbach.mdx',
          commitSha: 'a'.repeat(40),
          pr: { number: 9007, url: 'https://github.com/estudemarxismo/site/pull/9007' },
        }),
      );
    });

    const success = await screen.findByTestId('publish-success-banner');
    expect(success).toHaveTextContent('Pull Request aberto no GitHub');
    expect(
      screen.getByRole('link', { name: /Abrir PR #9007 no GitHub/i }),
    ).toHaveAttribute('href', 'https://github.com/estudemarxismo/site/pull/9007');
    await waitFor(() =>
      expect(screen.queryByTestId('publish-progress-banner')).not.toBeInTheDocument(),
    );
  });
});

describe('Publicar via PR — integração no editor', () => {
  it('mostra o banner de progresso e desabilita Publicar/destrutivas até resolver', async () => {
    const validReviewDraft: Draft = {
      ...reviewDraft,
      id: 'd-rev-editor',
      payload: { ...reviewDraft.payload, revisao_direitos_autorais: true },
    };

    let resolvePublish!: (res: Response) => void;
    const pending = new Promise<Response>((resolve) => {
      resolvePublish = resolve;
    });

    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string | URL, init?: RequestInit) => {
        const s = String(url);
        if (s.includes('/api/site/content/')) return mockJson({ items: [] });
        if (s.includes('/api/media')) return mockJson({ assets: [] });
        if (s.endsWith('/publish') && init?.method === 'POST') return pending;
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
          />
        </ToastProvider>
      );
    }

    render(<Harness />);
    const publishButton = screen.getByTestId('editor-publish-button');
    fireEvent.click(publishButton);

    const banner = await screen.findByTestId('publish-progress-banner');
    expect(banner).toHaveAttribute('aria-busy', 'true');
    expect(banner).toHaveTextContent('Teses sobre Feuerbach');
    expect(publishButton).toBeDisabled();
    expect(publishButton).toHaveAttribute('aria-busy', 'true');
    expect(within(banner).getByText(/Tempo decorrido/)).toBeInTheDocument();

    // Ações destrutivas também bloqueadas durante o publish.
    expect(screen.getByRole('button', { name: 'Arquivar' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Excluir' })).toBeDisabled();

    await act(async () => {
      resolvePublish(
        mockJson({
          published: true,
          branchName: 'editorial/textos-teses-sobre-feuerbach',
          relativePath: 'src/content/textos/pt-br/teses-sobre-feuerbach.mdx',
          commitSha: 'a'.repeat(40),
          pr: { number: 9001, url: 'https://github.com/estudemarxismo/site/pull/9001' },
        }),
      );
    });

    expect(await screen.findByTestId('publish-success-banner')).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.queryByTestId('publish-progress-banner')).not.toBeInTheDocument(),
    );
  });
});
