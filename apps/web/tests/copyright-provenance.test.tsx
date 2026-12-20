// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Draft, User } from '@estudemarxismo/shared';
import { TextAnalysisEditor } from '../src/components/TextAnalysisEditor.js';
import { ToastProvider } from '../src/components/ToastProvider.js';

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
  if (typeof Text !== 'undefined' && !(Text.prototype as unknown as { getClientRects?: unknown }).getClientRects) {
    (Text.prototype as unknown as { getClientRects: () => DOMRectList }).getClientRects = () =>
      emptyRectList;
  }
  if (!Element.prototype.scrollIntoView) {
    Element.prototype.scrollIntoView = () => {};
  }
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function mockJson(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const writer: User = {
  id: 'u-1',
  email: 'escritor@estudemarxismo.test',
  name: 'Escritor Teste',
  role: 'escritor',
  active: true,
  createdAt: '2026-12-15T00:00:00Z',
  updatedAt: '2026-12-15T00:00:00Z',
};

const textosDraft: Draft = {
  id: 'd-copy-1',
  targetType: 'textos',
  slug: 'manifesto-comunista',
  title: 'Manifesto Comunista',
  payload: {
    titulo: 'Manifesto Comunista',
    resumo:
      'Documento programático escrito por Karl Marx e Friedrich Engels e publicado em 1848.',
    autor: 'Karl Marx',
    autor_slug: 'karl-marx',
    ano: 1848,
    categoria_principal: 'materialismo-historico',
    nivel_leitura: 'iniciante',
    tempo_leitura_min: 20,
    idioma: 'pt-br',
    licenca: 'Dominio Publico',
    fonte_nome: 'Redação Estude Marxismo',
    tradutores: [],
    transcritores_mia: [],
    revisao_direitos_autorais: true,
  },
  bodyMdx: 'Um espectro ronda a Europa — o espectro do comunismo. '.repeat(40).trim(),
  status: 'draft',
  authorId: 'u-1',
  reviewerId: null,
  prNumber: null,
  prUrl: null,
  createdAt: '2026-12-15T00:00:00Z',
  updatedAt: '2026-12-15T00:00:00Z',
};

const analisesDraft: Draft = {
  ...textosDraft,
  id: 'd-copy-2',
  targetType: 'analises',
  slug: 'sobre-o-fascismo',
  title: 'Sobre o Fascismo',
  payload: {
    ...textosDraft.payload,
    titulo: 'Sobre o Fascismo',
    tipo: 'ensaio',
  },
};

function stubFetch(onPatch: (body: Record<string, unknown>) => void) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string | URL, init?: RequestInit) => {
      const s = String(url);
      if (s === '/api/site/content/glossario') return mockJson({ items: [] });
      if (s === '/api/site/content/textos') return mockJson({ items: [] });
      if (s === '/api/site/content/analises') return mockJson({ items: [] });
      if (init?.method === 'PATCH') {
        onPatch(JSON.parse(String(init.body)) as Record<string, unknown>);
        return mockJson({ draft: textosDraft });
      }
      return mockJson({ draft: textosDraft });
    }),
  );
}

function openMetadataTab() {
  fireEvent.click(screen.getByRole('tab', { name: /Metadados/i }));
}

describe('Issue #52 — proveniência auditável no editor (fonte_origem, obra_terceiros, créditos MIA)', () => {
  it('declara fonte_origem via select (enum FONTE_ORIGEM) e envia o valor no payload', async () => {
    let savedBody: Record<string, unknown> | null = null;
    stubFetch((body) => {
      savedBody = body;
    });

    render(
      <ToastProvider>
        <TextAnalysisEditor
          draft={textosDraft}
          currentUser={writer}
          onBack={() => {}}
          onDraftUpdated={() => {}}
        />
      </ToastProvider>,
    );

    openMetadataTab();

    // Rascunho legado sem fonte_origem semeia "autoral" (fonte é a redação).
    const origemSelect = screen.getByLabelText('Origem da Fonte') as HTMLSelectElement;
    expect(origemSelect.value).toBe('autoral');

    // URL da Fonte não é obrigatória para origem autoral.
    expect(screen.getByLabelText('URL da Fonte')).not.toBeRequired();

    fireEvent.change(origemSelect, { target: { value: 'outro' } });

    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(savedBody).not.toBeNull());
    const payload = (savedBody as unknown as { payload: Record<string, unknown> }).payload;
    expect(payload.fonte_origem).toBe('outro');
  });

  it('exige créditos (tradutores/transcritores) para MIA + CC BY-SA 4.0 e mostra o erro do schema sobre os campos', async () => {
    let savedBody: Record<string, unknown> | null = null;
    const miaDraft: Draft = {
      ...textosDraft,
      id: 'd-copy-mia',
      payload: {
        ...textosDraft.payload,
        licenca: 'CC BY-SA 4.0',
        fonte_origem: 'mia',
        fonte_nome: 'Marxists Internet Archive (MIA)',
        fonte_url: 'https://www.marxists.org/portugues/marx/1848/manifesto/index.htm',
        tradutores: [],
        transcritores_mia: [],
      },
    };
    stubFetch((body) => {
      savedBody = body;
    });

    render(
      <ToastProvider>
        <TextAnalysisEditor
          draft={miaDraft}
          currentUser={writer}
          onBack={() => {}}
          onDraftUpdated={() => {}}
        />
      </ToastProvider>,
    );

    openMetadataTab();

    // Aviso proativo da regra de crédito aparece com a combinação MIA + CC BY-SA.
    expect(screen.getByTestId('mia-creditos-notice')).toBeInTheDocument();

    // Salvar bloqueia e o erro do schema (créditos) aparece nos campos.
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(savedBody).toBeNull();
    expect(await screen.findByTestId('validation-summary')).toBeInTheDocument();
    const tradutoresField = screen.getByLabelText('Tradutores');
    expect(tradutoresField).toHaveAttribute('aria-invalid', 'true');
    expect(tradutoresField.getAttribute('aria-describedby')).toMatch(/ed-tradutores-error/);
    expect(screen.getAllByText(/exige crédito/i).length).toBeGreaterThan(0);

    // Informar um tradutor libera o salvamento.
    fireEvent.change(tradutoresField, { target: { value: 'José Barata-Moura' } });
    fireEvent.keyDown(tradutoresField, { key: 'Enter' });

    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(savedBody).not.toBeNull());
    const payload = (savedBody as unknown as { payload: Record<string, unknown> }).payload;
    expect(payload.fonte_origem).toBe('mia');
    expect(payload.tradutores).toEqual(['José Barata-Moura']);
  });

  it('obra_terceiros trava o Formato em Guia de leitura e grava tipo=guia no payload', async () => {
    let savedBody: Record<string, unknown> | null = null;
    stubFetch((body) => {
      savedBody = body;
    });

    render(
      <ToastProvider>
        <TextAnalysisEditor
          draft={analisesDraft}
          currentUser={writer}
          onBack={() => {}}
          onDraftUpdated={() => {}}
        />
      </ToastProvider>,
    );

    openMetadataTab();

    const tipoGroup = screen.getByRole('radiogroup', { name: 'Formato da Análise' });
    expect(within(tipoGroup).getByRole('radio', { name: 'Ensaio' })).toBeChecked();

    const obraTerceirosCheckbox = screen.getByRole('checkbox', {
      name: /reproduz integralmente uma obra de terceiros/i,
    });
    fireEvent.click(obraTerceirosCheckbox);

    // Trava o Formato em Guia de leitura (radios desabilitados).
    expect(within(tipoGroup).getByRole('radio', { name: 'Guia de leitura' })).toBeChecked();
    expect(within(tipoGroup).getByRole('radio', { name: 'Ensaio' })).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(savedBody).not.toBeNull());
    const payload = (savedBody as unknown as { payload: Record<string, unknown> }).payload;
    expect(payload.obra_terceiros).toBe(true);
    expect(payload.tipo).toBe('guia');
  });
});

describe('Issue #52 (item 4) — revisor e data da revisão de direitos autorais em modo leitura', () => {
  const reviewedAt = '2026-12-18T15:30:00Z';
  // Mesmo formatador do componente (`formatReviewDate`): comparar pelo texto
  // formatado no runtime evita fragilidade de fuso horário no CI.
  const formattedReviewedAt = new Date(reviewedAt).toLocaleString('pt-BR', {
    dateStyle: 'short',
    timeStyle: 'short',
  });

  function renderEditor(draft: Draft) {
    stubFetch(() => {});
    render(
      <ToastProvider>
        <TextAnalysisEditor
          draft={draft}
          currentUser={writer}
          onBack={() => {}}
          onDraftUpdated={() => {}}
        />
      </ToastProvider>,
    );
    openMetadataTab();
  }

  it('exibe nome do revisor e data quando o conteúdo está em modo leitura', () => {
    renderEditor({
      ...textosDraft,
      status: 'published',
      copyrightReviewedByName: 'Revisora Chefe',
      copyrightReviewedAt: reviewedAt,
    });

    expect(screen.getByTestId('copyright-review-audit')).toHaveTextContent(
      `Revisado por Revisora Chefe em ${formattedReviewedAt}`,
    );
  });

  it('exibe somente a data quando o nome do revisor não foi resolvido', () => {
    renderEditor({
      ...textosDraft,
      status: 'pr_open',
      copyrightReviewedByName: null,
      copyrightReviewedAt: reviewedAt,
    });

    expect(screen.getByTestId('copyright-review-audit')).toHaveTextContent(
      `Revisado em ${formattedReviewedAt}`,
    );
  });

  it('oculta o bloco quando a revisão de direitos ainda não foi registrada', () => {
    renderEditor({
      ...textosDraft,
      status: 'published',
      copyrightReviewedByName: null,
      copyrightReviewedAt: null,
    });

    expect(screen.queryByTestId('copyright-review-audit')).not.toBeInTheDocument();
  });

  it('não exibe o bloco fora do modo leitura, mesmo com auditoria presente', () => {
    renderEditor({
      ...textosDraft,
      status: 'in_review',
      copyrightReviewedByName: 'Revisora Chefe',
      copyrightReviewedAt: reviewedAt,
    });

    expect(screen.queryByTestId('copyright-review-audit')).not.toBeInTheDocument();
  });
});
