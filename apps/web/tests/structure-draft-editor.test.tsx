// @vitest-environment jsdom
//
// Issue #41 — shell de rascunho do editor estruturado (`StructureDraftEditor`).
//
// Garante o contrato que o dispatcher repassa: validação pelo schema antes de
// salvar (bloqueia POST), *lazy draft* (o POST só acontece no clique em Salvar) e
// payload enviado com os campos da trilha intactos.
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Draft, User } from '@estudemarxismo/shared';
import { StructureDraftEditor } from '../src/components/StructureDraftEditor.js';
import { ToastProvider } from '../src/components/ToastProvider.js';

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

const trilhaPayload: Record<string, unknown> = {
  titulo: 'Introdução ao Materialismo Histórico',
  resumo: 'Trilha introdutória com três leituras comentadas.',
  perfil: 'total-iniciante',
  ritmo_sugerido: '2 encontros de 40 minutos por semana',
  tempo_total_min: 120,
  idioma: 'pt-br',
  categoria_principal: 'materialismo-historico',
  pre_requisitos: [],
  etapas: [
    {
      ordem: 1,
      titulo: 'O que é materialismo histórico',
      ref: 'manifesto-comunista',
      tempo_min: 40,
      objetivo: 'Situar a leitura.',
      quiz: {
        pergunta: 'Qual é a base material da história?',
        opcoes: ['As condições materiais de produção', 'As ideias dominantes'],
        resposta_correta: 0,
        explicacao: 'A produção material antecede as formas de consciência.',
      },
    },
  ],
  licenca: 'CC BY-SA 4.0',
  fonte_nome: 'Redação Estude Marxismo',
  tradutores: [],
  revisao_direitos_autorais: true,
};

function makeDraft(payload: Record<string, unknown>): Draft {
  return {
    id: 'virtual:new:trilha',
    targetType: 'trilhas',
    slug: 'trilha-materialismo-historico',
    title: String(payload.titulo ?? ''),
    payload,
    bodyMdx: '',
    status: 'draft',
    authorId: 'u-1',
    reviewerId: null,
    prNumber: null,
    prUrl: null,
    createdAt: '2026-12-15T00:00:00Z',
    updatedAt: '2026-12-15T00:00:00Z',
  };
}

function renderEditor(payload: Record<string, unknown>, onDraftUpdated = vi.fn()) {
  render(
    <ToastProvider>
      <StructureDraftEditor
        draft={makeDraft(payload)}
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

describe('StructureDraftEditor (trilhas)', () => {
  it('bloqueia o salvamento e mostra o resumo de validação quando o schema está inválido', async () => {
    const fetchMock = vi.fn(async () => mockJson({}));
    vi.stubGlobal('fetch', fetchMock);

    renderEditor({});

    fireEvent.click(screen.getByTestId('structure-save-button'));

    expect(await screen.findByTestId('validation-summary')).toBeInTheDocument();
    // Nenhum POST: o lazy draft continua virtual até o conteúdo ser válido.
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.getByTestId('structure-schema-pill')).toHaveTextContent(/pendência/i);
  });

  it('cria o rascunho com o payload da trilha quando o schema está válido', async () => {
    let capturedBody: Record<string, unknown> | null = null;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        if (String(url) === '/api/drafts' && init?.method === 'POST') {
          capturedBody = JSON.parse(String(init.body)) as Record<string, unknown>;
          return mockJson({ draft: { ...makeDraft(trilhaPayload), id: 'd-real' } }, 201);
        }
        return mockJson({ items: [], comments: [] });
      }),
    );

    const onDraftUpdated = renderEditor(trilhaPayload);

    expect(screen.getByTestId('structure-schema-pill')).toHaveTextContent('Sem pendências');
    fireEvent.click(screen.getByTestId('structure-save-button'));

    await waitFor(() => expect(onDraftUpdated).toHaveBeenCalled());

    expect(capturedBody).not.toBeNull();
    const body = capturedBody as unknown as Record<string, unknown>;
    expect(body.targetType).toBe('trilhas');
    expect(body.slug).toBe('trilha-materialismo-historico');
    const payload = body.payload as Record<string, unknown>;
    expect(payload.etapas).toHaveLength(1);
    // Campo fora do descritor continua no payload enviado (sem perda de dados).
    expect((payload.etapas as Record<string, unknown>[])[0].quiz).toBeTruthy();
    expect(payload.revisao_direitos_autorais).toBe(true);
  });
});
