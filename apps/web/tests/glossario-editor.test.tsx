// @vitest-environment jsdom
//
// Issue #48 — editor estruturado de **glossário** (Fase 2.4.1).
//
// O verbete é formato `mdx` no site: os metadados são validados pelo schema Zod do
// `@estudemarxismo/shared` (nunca por regra duplicada na UI) e o
// *desenvolvimento* é o **corpo MDX** do arquivo (`draft.bodyMdx`), editado pelo
// bloco `body` do descritor. Estes testes travam o contrato do shell: lazy draft,
// bloqueio de save com schema inválido, payload + corpo enviados juntos e
// somente leitura em `pr_open`.
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Draft, User } from '@estudemarxismo/shared';
import { StructureDraftEditor } from '../src/components/StructureDraftEditor.js';
import { ToastProvider } from '../src/components/ToastProvider.js';
import { GLOSSARIO_STRUCTURE_SPEC } from '../src/lib/structure-specs.js';
import { auditA11y, formatViolations } from './helpers/a11y.js';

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

const GLOSSARIO_BODY =
  'Nas *Manuscritos Econômico-Filosóficos* (1844), Marx analisa o trabalho estranhado.';

const glossarioPayload: Record<string, unknown> = {
  termo: 'Mais-valia',
  definicao_curta: 'Valor excedente produzido pelo trabalho não pago e apropriado pelo capital.',
  idioma: 'pt-br',
  categoria_principal: 'economia-politica',
  nivel_leitura: 'intermediario',
  tempo_leitura_min: 5,
  pre_requisitos: [],
  conceitos_chave: ['fetichismo'],
  relacionados: ['o-capital-a-mercadoria'],
  licenca: 'CC BY-SA 4.0',
  fonte_nome: 'Autoral — Estude Marxismo',
  tradutores: [],
  transcritores_mia: [],
  revisao_direitos_autorais: true,
};

function makeDraft(
  payload: Record<string, unknown>,
  overrides: Partial<Draft> = {},
): Draft {
  return {
    id: 'virtual:new:glossario',
    targetType: 'glossario',
    slug: 'mais-valia',
    title: String(payload.termo ?? ''),
    payload,
    bodyMdx: GLOSSARIO_BODY,
    status: 'draft',
    authorId: 'u-1',
    reviewerId: null,
    prNumber: null,
    prUrl: null,
    createdAt: '2026-12-15T00:00:00Z',
    updatedAt: '2026-12-15T00:00:00Z',
    ...overrides,
  };
}

function renderEditor(
  payload: Record<string, unknown>,
  onDraftUpdated = vi.fn(),
  overrides: Partial<Draft> = {},
) {
  render(
    <ToastProvider>
      <StructureDraftEditor
        draft={makeDraft(payload, overrides)}
        currentUser={writer}
        isVirtualDraft
        virtualOrigin="new"
        onBack={vi.fn()}
        onDraftUpdated={onDraftUpdated}
        onVirtualDraftPromoted={onDraftUpdated}
      />
    </ToastProvider>,
  );
  return onDraftUpdated;
}

describe('descritor de glossário', () => {
  it('declara rótulo, chave de título e bloco de corpo MDX', () => {
    expect(GLOSSARIO_STRUCTURE_SPEC.label).toBe('Glossário');
    expect(GLOSSARIO_STRUCTURE_SPEC.titleKey).toBe('termo');
    expect(GLOSSARIO_STRUCTURE_SPEC.body?.label).toBe('Desenvolvimento do verbete');
    expect(GLOSSARIO_STRUCTURE_SPEC.body?.required).toBe(true);
    // Definição, termos relacionados e referências têm campo próprio no formulário.
    const keys = GLOSSARIO_STRUCTURE_SPEC.fields.map((field) => field.key);
    expect(keys).toEqual(
      expect.arrayContaining([
        'termo',
        'definicao_curta',
        'categoria_principal',
        'relacionados',
        'conceitos_chave',
        'fonte_nome',
        'licenca',
        'revisao_direitos_autorais',
      ]),
    );
  });
});

describe('StructureDraftEditor (glossário)', () => {
  it('renderiza o verbete completo com a definição e o corpo MDX preenchidos', () => {
    renderEditor(glossarioPayload);

    expect(screen.getByLabelText(/Termo \(verbete\)/i)).toHaveValue('Mais-valia');
    expect(screen.getByLabelText(/Definição curta/i)).toHaveValue(
      glossarioPayload.definicao_curta as string,
    );
    expect(screen.getByLabelText(/Desenvolvimento do verbete/i)).toHaveValue(GLOSSARIO_BODY);
    // Campo fora do descritor de controle (tags) presente com o slug relacionado.
    expect(screen.getByText('o-capital-a-mercadoria')).toBeInTheDocument();
    expect(screen.getByTestId('structure-schema-pill')).toHaveTextContent('Sem pendências');
  });

  it('bloqueia o salvamento quando o desenvolvimento do verbete está vazio', async () => {
    const fetchMock = vi.fn(async () => mockJson({}));
    vi.stubGlobal('fetch', fetchMock);

    renderEditor(glossarioPayload, vi.fn(), { bodyMdx: '' });

    fireEvent.click(screen.getByTestId('structure-save-button'));

    const summary = await screen.findByTestId('validation-summary');
    expect(summary).toHaveTextContent(/Escreva o desenvolvimento do verbete/i);
    // Lazy draft: nada é criado no servidor enquanto o conteúdo estiver incompleto.
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.getByTestId('structure-schema-pill')).toHaveTextContent(/pendência/i);
    expect(screen.getByLabelText(/Desenvolvimento do verbete/i)).toHaveAttribute(
      'aria-invalid',
      'true',
    );
  });

  it('cria o rascunho enviando metadados do schema + corpo MDX (lazy draft)', async () => {
    let capturedBody: Record<string, unknown> | null = null;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        if (String(url) === '/api/drafts' && init?.method === 'POST') {
          capturedBody = JSON.parse(String(init.body)) as Record<string, unknown>;
          return mockJson({ draft: { ...makeDraft(glossarioPayload), id: 'd-real' } }, 201);
        }
        return mockJson({ items: [], comments: [] });
      }),
    );

    const onDraftUpdated = renderEditor(glossarioPayload);

    fireEvent.click(screen.getByTestId('structure-save-button'));
    await waitFor(() => expect(onDraftUpdated).toHaveBeenCalled());

    expect(capturedBody).not.toBeNull();
    const body = capturedBody as unknown as Record<string, unknown>;
    expect(body.targetType).toBe('glossario');
    expect(body.slug).toBe('mais-valia');
    // Título do rascunho vem da chave declarada no descritor (`termo`), não de `titulo`.
    expect(body.title).toBe('Mais-valia');
    expect(body.bodyMdx).toBe(GLOSSARIO_BODY);

    const payload = body.payload as Record<string, unknown>;
    expect(payload.termo).toBe('Mais-valia');
    expect(payload.relacionados).toEqual(['o-capital-a-mercadoria']);
    expect(payload.revisao_direitos_autorais).toBe(true);
  });

  it('deriva o slug do termo no botão Auto', () => {
    renderEditor(glossarioPayload, vi.fn(), { slug: '' });

    fireEvent.click(screen.getByRole('button', { name: /^Auto$/i }));

    expect(screen.getByLabelText(/Slug \(URL\)/i)).toHaveValue('mais-valia');
  });

  it('mostra a pré-visualização do corpo ao alternar o botão', async () => {
    renderEditor(glossarioPayload);

    const toggle = screen.getByTestId('structure-body-preview-toggle');
    expect(toggle).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(toggle);

    expect(screen.getByTestId('structure-body-preview-toggle')).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    expect(await screen.findByTestId('structure-body-preview')).toBeInTheDocument();
  });

  it('mostra o erro do slug inválido em Termos relacionados (campo + resumo)', async () => {
    const fetchMock = vi.fn(async () => mockJson({}));
    vi.stubGlobal('fetch', fetchMock);

    renderEditor({ ...glossarioPayload, relacionados: ['O Capital'] });

    fireEvent.click(screen.getByTestId('structure-save-button'));

    const summary = await screen.findByTestId('validation-summary');
    expect(summary).toHaveTextContent('Termos relacionados');
    expect(summary).toHaveTextContent(/Use apenas slug em minúsculas com hífens/i);
    // O erro também aparece junto ao campo (marcado como inválido para leitores de tela).
    expect(document.getElementById('structure-relacionados-error')).toHaveTextContent(
      /Use apenas slug em minúsculas com hífens/i,
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('bloqueia a edição quando o rascunho está em PR aberto (somente leitura)', () => {
    render(
      <ToastProvider>
        <StructureDraftEditor
          draft={makeDraft(glossarioPayload, { id: 'd-pr', status: 'pr_open' })}
          currentUser={writer}
          onBack={vi.fn()}
          onDraftUpdated={vi.fn()}
        />
      </ToastProvider>,
    );

    expect(screen.getByTestId('structure-read-only-banner')).toHaveTextContent(/Em PR/i);
    expect(screen.getByLabelText(/Desenvolvimento do verbete/i)).toBeDisabled();
    expect(screen.queryByTestId('structure-save-button')).not.toBeInTheDocument();
  });
});

describe('StructureDraftEditor (glossário) — acessibilidade', () => {
  it('não tem violações WCAG A/AA críticas (axe) com erros visíveis', async () => {
    const { container } = render(
      <ToastProvider>
        <StructureDraftEditor
          draft={makeDraft(glossarioPayload, { bodyMdx: '' })}
          currentUser={writer}
          onBack={vi.fn()}
          onDraftUpdated={vi.fn()}
        />
      </ToastProvider>,
    );

    fireEvent.click(screen.getByTestId('structure-schema-pill'));

    const report = await auditA11y(container);
    expect(report.blocking, formatViolations(report.blocking)).toHaveLength(0);
  });
});
