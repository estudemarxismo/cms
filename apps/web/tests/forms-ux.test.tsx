// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { ROLE_PERMISSIONS, type Draft, type User } from '@estudemarxismo/shared';
import { App } from '../src/App.js';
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

const webmaster: User = {
  id: 'u-wm',
  email: 'webmaster@estudemarxismo.test',
  name: 'Webmaster Inicial',
  role: 'webmaster',
  active: true,
  createdAt: '2026-12-15T00:00:00Z',
  updatedAt: '2026-12-15T00:00:00Z',
};

const sampleDraft: Draft = {
  id: 'd-ux-1',
  targetType: 'textos',
  slug: 'manifesto-comunista',
  title: 'Manifesto Comunista',
  payload: {
    titulo: 'Manifesto Comunista',
    resumo: 'Documento programático de Karl Marx e Friedrich Engels publicado originalmente em 1848.',
    autor: 'Karl Marx',
    autor_slug: 'karl-marx',
    ano: 1848,
    categoria_principal: 'materialismo-historico',
    nivel_leitura: 'iniciante',
    tempo_leitura_min: 20,
    idioma: 'pt-br',
    licenca: 'Dominio Publico',
    fonte_nome: 'Redação Estude Marxismo',
    revisao_direitos_autorais: false,
  },
  bodyMdx: 'Um espectro ronda a Europa — o espectro do comunismo. '.repeat(60).trim(),
  status: 'draft',
  authorId: 'u-1',
  reviewerId: null,
  prNumber: null,
  prUrl: null,
  createdAt: '2026-12-15T00:00:00Z',
  updatedAt: '2026-12-15T00:00:00Z',
};

describe('Fase 2.6 (#34) — UX de Formulários, Validação Progressiva e Componentes Padronizados', () => {
  it('exibe ValidationSummary humano (sem chave técnica), abre details recolhido, valida on-blur e evita 0 ao limpar ano/tempo', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string | URL) => {
        const s = String(url);
        if (s === '/api/site/content/glossario') return mockJson({ items: [] });
        if (s === '/api/site/content/textos') {
          return mockJson({
            items: [
              {
                type: 'textos',
                slug: 'o-capital',
                title: 'O Capital',
                relativePath: 'src/content/textos/pt-br/o-capital.mdx',
                data: {
                  fonte_nome: 'Boitempo Editorial',
                  tradutores: ['José Barata-Moura'],
                },
              },
            ],
          });
        }
        if (s === '/api/site/content/analises') return mockJson({ items: [] });
        return mockJson({ draft: sampleDraft });
      }),
    );

    render(
      <ToastProvider>
        <TextAnalysisEditor
          draft={sampleDraft}
          // D1 (ADR-0016 §8): só revisor/webmaster confirmam a revisão de
          // direitos — o teste do requisito usa o papel que pode atestá-lo.
          currentUser={webmaster}
          onBack={() => {}}
          onDraftUpdated={() => {}}
          onDraftDeleted={() => {}}
        />
      </ToastProvider>,
    );

    // Vai para Metadados & Fonte
    fireEvent.click(screen.getByRole('tab', { name: /Metadados/i }));
    expect(screen.getByText(/Campos obrigatórios/i)).toBeInTheDocument();

    // Limpar Ano e Tempo de leitura mantém string vazia (não vira 0) e valida on-blur
    const anoInput = screen.getByLabelText('Ano original') as HTMLInputElement;
    expect(anoInput.type).toBe('text');
    expect(anoInput.getAttribute('inputmode')).toBe('numeric');
    fireEvent.change(anoInput, { target: { value: '' } });
    expect(anoInput.value).toBe('');
    fireEvent.blur(anoInput);
    expect(anoInput).toHaveAttribute('aria-invalid', 'true');

    // Corrigir imediatamente limpa o erro on-input
    fireEvent.change(anoInput, { target: { value: '1848' } });
    expect(anoInput).toHaveAttribute('aria-invalid', 'false');

    // Slug e Nome da Fonte validam on-blur
    const slugInput = screen.getByLabelText('Slug (URL)') as HTMLInputElement;
    fireEvent.change(slugInput, { target: { value: 'Slug Inválido!' } });
    fireEvent.blur(slugInput);
    expect(slugInput).toHaveAttribute('aria-invalid', 'true');
    fireEvent.change(slugInput, { target: { value: 'manifesto-comunista' } });
    expect(slugInput).toHaveAttribute('aria-invalid', 'false');

    // Botão "Estimar pelo texto" calcula tempo de leitura a partir do corpo (~540 palavras -> 3 min)
    const tempoInput = screen.getByLabelText('Tempo de leitura (min)') as HTMLInputElement;
    fireEvent.change(tempoInput, { target: { value: '' } });
    expect(tempoInput.value).toBe('');
    fireEvent.click(screen.getByRole('button', { name: 'Estimar pelo texto' }));
    expect(Number(tempoInput.value)).toBeGreaterThanOrEqual(2);

    // Submeter revisão sem marcar revisão de direitos autorais gera ValidationSummary humano e erro inline (inclusive em rascunho novo com payload.status = 'rascunho')
    const provDetails = screen.getByTestId('meta-group-proveniencia') as HTMLDetailsElement;
    provDetails.open = false;
    fireEvent.click(screen.getByRole('button', { name: 'Enviar para revisão' }));
    const summary = await screen.findByTestId('validation-summary');
    expect(summary).toHaveTextContent(/Revisão de direitos autorais/i);
    expect(summary).not.toHaveTextContent('revisao_direitos_autorais');

    // Clicar no link do resumo reabre o <details> recolhido, foca o checkbox e exibe erro inline
    fireEvent.click(within(summary).getByRole('link', { name: /Revisão de direitos autorais/i }));
    expect(provDetails.open).toBe(true);
    expect(document.activeElement?.id).toBe('ed-direitos');
    expect(document.activeElement).toHaveAttribute('aria-invalid', 'true');
    expect(
      within(provDetails).getByText(/Confirme a revisão de direitos autorais e proveniência/i),
    ).toBeInTheDocument();
  });

  it('valida Revisão de direitos autorais no ValidationSummary e inline mesmo quando payload.status é rascunho', async () => {
    const newDraftWithRascunhoStatus: Draft = {
      ...sampleDraft,
      id: 'd-ux-rascunho-status',
      payload: {
        ...sampleDraft.payload,
        status: 'rascunho',
        revisao_direitos_autorais: false,
      },
    };
    const otherDraftWithTranslator: Draft = {
      ...sampleDraft,
      id: 'd-ux-other',
      payload: {
        ...sampleDraft.payload,
        tradutores: ['Rubens Enderle'],
      },
    };

    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string | URL) => {
        const s = String(url);
        if (s.includes('/api/site/content/')) return mockJson({ items: [] });
        return mockJson({ draft: newDraftWithRascunhoStatus });
      }),
    );

    render(
      <ToastProvider>
        <TextAnalysisEditor
          draft={newDraftWithRascunhoStatus}
          currentUser={webmaster}
          existingDrafts={[otherDraftWithTranslator]}
          onBack={() => {}}
          onDraftUpdated={() => {}}
        />
      </ToastProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Enviar para revisão' }));

    const summary = await screen.findByTestId('validation-summary');
    expect(summary).toHaveTextContent(/Revisão de direitos autorais/i);

    const provDetails = screen.getByTestId('meta-group-proveniencia');
    const direitosCheckbox = within(provDetails).getByRole('checkbox', {
      name: /Confirmo que o conteúdo está em domínio público/i,
    });
    expect(direitosCheckbox).toHaveAttribute('aria-invalid', 'true');
    expect(
      within(provDetails).getByText(/Confirme a revisão de direitos autorais e proveniência/i),
    ).toBeInTheDocument();

    // Tradutores também sugere nomes vindos de rascunhos existentes
    const tradutoresInput = screen.getByLabelText('Tradutores');
    fireEvent.focus(tradutoresInput);
    const listbox = await screen.findByRole('listbox');
    expect(within(listbox).getByRole('option', { name: 'Rubens Enderle' })).toBeInTheDocument();
  });

  it('usa SegmentedRadioGroup para Nível/Idioma/Formato, chips para Tradutores/Transcritores MIA e obrigatoriedade dinâmica da URL da Fonte', async () => {
    let lastSavedBody: Record<string, unknown> | null = null;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string | URL, init?: RequestInit) => {
        const s = String(url);
        if (s === '/api/site/content/glossario') return mockJson({ items: [] });
        if (s === '/api/site/content/textos') {
          return mockJson({
            items: [
              {
                type: 'textos',
                slug: 'o-capital',
                title: 'O Capital',
                relativePath: 'src/content/textos/pt-br/o-capital.mdx',
                data: {
                  fonte_nome: 'Boitempo Editorial',
                  tradutores: ['José Barata-Moura'],
                },
              },
            ],
          });
        }
        if (s === '/api/site/content/analises') return mockJson({ items: [] });
        if (s === '/api/drafts/d-ux-1' && init?.method === 'PATCH') {
          lastSavedBody = JSON.parse(String(init.body)) as Record<string, unknown>;
          return mockJson({ draft: sampleDraft });
        }
        return mockJson({ draft: sampleDraft });
      }),
    );

    render(
      <ToastProvider>
        <TextAnalysisEditor
          draft={sampleDraft}
          currentUser={writer}
          onBack={() => {}}
          onDraftUpdated={() => {}}
          onDraftDeleted={() => {}}
        />
      </ToastProvider>,
    );

    fireEvent.click(screen.getByRole('tab', { name: /Metadados/i }));

    // Nível de leitura e Idioma como radiogroup com rótulos humanos
    const nivelGroup = screen.getByRole('radiogroup', { name: 'Nível de leitura' });
    fireEvent.click(within(nivelGroup).getByRole('radio', { name: 'Avançado' }));
    expect(within(nivelGroup).getByRole('radio', { name: 'Avançado' })).toBeChecked();

    const idiomaGroup = screen.getByRole('radiogroup', { name: 'Idioma' });
    expect(within(idiomaGroup).getByRole('radio', { name: 'Português (BR)' })).toBeChecked();
    fireEvent.click(within(idiomaGroup).getByRole('radio', { name: 'Espanhol' }));
    expect(within(idiomaGroup).getByRole('radio', { name: 'Espanhol' })).toBeChecked();

    // Contador de caracteres do resumo
    expect(screen.getByTestId('ed-resumo-counter')).toHaveTextContent(/caracteres/i);

    // Nome da Fonte usa Autocomplete com fontes existentes do acervo e padrões canônicos
    const fonteNomeInput = screen.getByLabelText('Nome da Fonte');
    fireEvent.focus(fonteNomeInput);
    const sourceList = await screen.findByRole('listbox');
    expect(within(sourceList).getByRole('option', { name: 'Boitempo Editorial' })).toBeInTheDocument();
    expect(
      within(sourceList).getByRole('option', { name: 'Marxists Internet Archive (MIA)' }),
    ).toBeInTheDocument();
    // Fecha a lista de sugestões da fonte antes de seguir (evita dois listboxes abertos).
    fireEvent.keyDown(fonteNomeInput, { key: 'Escape' });

    // Origem da Fonte é declarada via select (enum FONTES_ORIGEM) e governa a
    // obrigatoriedade da URL da Fonte — não mais a heurística sobre o nome.
    const urlFonteInput = screen.getByLabelText('URL da Fonte');
    expect(urlFonteInput).not.toBeRequired();
    fireEvent.change(screen.getByLabelText('Origem da Fonte'), { target: { value: 'mia' } });
    expect(urlFonteInput).toBeRequired();
    fireEvent.blur(urlFonteInput);
    expect(
      screen.getByText(/A URL da Fonte é obrigatória quando a fonte for o Marxists Internet Archive/i),
    ).toBeInTheDocument();
    expect(screen.queryByText(/\bfonte_url\b/i)).not.toBeInTheDocument();

    // Usa chips (TagAutocompleteField) para Tradutores (com autocomplete ao focar e sem apagar com Backspace) e Transcritores MIA
    const tradutoresInput = screen.getByLabelText('Tradutores');
    fireEvent.focus(tradutoresInput);
    const tradutoresList = await screen.findByRole('listbox');
    expect(
      within(tradutoresList).getByRole('option', { name: 'José Barata-Moura' }),
    ).toBeInTheDocument();
    fireEvent.mouseDown(within(tradutoresList).getByRole('button', { name: 'José Barata-Moura' }));
    expect(
      screen.getByRole('button', { name: 'Remover tradutor José Barata-Moura' }),
    ).toBeInTheDocument();

    fireEvent.change(tradutoresInput, { target: { value: 'Álvaro Pina' } });
    fireEvent.keyDown(tradutoresInput, { key: 'Enter' });
    fireEvent.change(tradutoresInput, { target: { value: 'Ivana Jinkings' } });
    fireEvent.keyDown(tradutoresInput, { key: ',' });
    expect(screen.getByRole('button', { name: 'Remover tradutor Álvaro Pina' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Remover tradutor Ivana Jinkings' })).toBeInTheDocument();

    // Backspace no campo vazio NÃO remove chips já adicionados
    fireEvent.keyDown(tradutoresInput, { key: 'Backspace' });
    expect(screen.getByRole('button', { name: 'Remover tradutor Ivana Jinkings' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Remover tradutor Álvaro Pina' })).toBeInTheDocument();

    const transcritoresInput = screen.getByLabelText('Transcritores MIA');
    fireEvent.change(transcritoresInput, { target: { value: 'Nuno Martins' } });
    fireEvent.keyDown(transcritoresInput, { key: 'Enter' });

    // Tentar salvar com campos obrigatórios faltando (URL da Fonte MIA + revisão de direitos) bloqueia o PATCH e mostra ValidationSummary
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(lastSavedBody).toBeNull();
    expect(await screen.findByTestId('validation-summary')).toBeInTheDocument();

    // Preenche URL da Fonte MIA e confirma revisão de direitos autorais para liberar o salvamento
    fireEvent.change(urlFonteInput, {
      target: { value: 'https://www.marxists.org/portugues/marx/1848/ManifestoDoPartidoComunista/index.htm' },
    });
    fireEvent.click(
      screen.getByRole('checkbox', { name: /Confirmo que o conteúdo está em domínio público/i }),
    );

    // Salva e verifica que o payload envia arrays de strings (string[])
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(lastSavedBody).not.toBeNull());
    const savedPayload = (lastSavedBody as unknown as { payload: Record<string, unknown> }).payload;
    expect(savedPayload.nivel_leitura).toBe('avancado');
    expect(savedPayload.idioma).toBe('es');
    expect(savedPayload.tradutores).toEqual(['José Barata-Moura', 'Álvaro Pina', 'Ivana Jinkings']);
    expect(savedPayload.transcritores_mia).toEqual(['Nuno Martins']);
  });

  it('elimina falhas silenciosas nos helpers do RichMdxEditor e valida + Embutir sem erro prematuro', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string | URL) => {
        const s = String(url);
        if (s === '/api/site/content/glossario') return mockJson({ items: [] });
        if (s === '/api/site/content/textos') {
          return mockJson({
            items: [
              {
                type: 'textos',
                slug: 'o-capital',
                title: 'O Capital',
                relativePath: 'src/content/textos/pt-br/o-capital.mdx',
                data: {
                  fonte_nome: 'Boitempo Editorial',
                  tradutores: ['José Barata-Moura'],
                },
              },
            ],
          });
        }
        if (s === '/api/site/content/analises') return mockJson({ items: [] });
        return mockJson({ draft: sampleDraft });
      }),
    );

    render(
      <ToastProvider>
        <TextAnalysisEditor
          draft={sampleDraft}
          currentUser={writer}
          onBack={() => {}}
          onDraftUpdated={() => {}}
          onDraftDeleted={() => {}}
        />
      </ToastProvider>,
    );

    // Fase 4.7 (#57): os helpers do editor rico vivem no chunk carregado sob demanda.
    await screen.findByRole('textbox', { name: 'Editor rico do conteúdo' });

    // + Link: URL insegura exibe erro inline em vez de falhar silenciosamente; Escape fecha e limpa campos ao reabrir
    fireEvent.click(screen.getByRole('button', { name: 'Link' }));
    const linkInput = screen.getByLabelText('URL do link') as HTMLInputElement;
    fireEvent.change(linkInput, { target: { value: 'javascript:alert(1)' } });
    fireEvent.click(screen.getByRole('button', { name: 'Aplicar' }));
    expect(screen.getByRole('alert')).toHaveTextContent(/URL inválida/i);
    fireEvent.keyDown(linkInput, { key: 'Escape' });
    expect(screen.queryByLabelText('URL do link')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Link' }));
    expect((screen.getByLabelText('URL do link') as HTMLInputElement).value).toBe('');
    fireEvent.keyDown(document, { key: 'Escape' });

    // + Termo: submeter vazio exibe erro inline; preencher e dar Escape limpa ao reabrir
    fireEvent.click(screen.getByRole('button', { name: '+ Termo' }));
    fireEvent.click(screen.getByRole('button', { name: 'Inserir termo' }));
    expect(screen.getByRole('alert')).toHaveTextContent(/Informe o texto exibido/i);
    fireEvent.change(screen.getByLabelText('Buscar no glossário'), { target: { value: 'Mais-valia' } });
    fireEvent.change(screen.getByLabelText('Slug do verbete'), { target: { value: 'mais-valia' } });
    fireEvent.change(screen.getByLabelText('Texto exibido no parágrafo'), {
      target: { value: 'mais-valia' },
    });
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByTestId('editor-termo-helper')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '+ Termo' }));
    expect((screen.getByLabelText('Buscar no glossário') as HTMLInputElement).value).toBe('');
    expect((screen.getByLabelText('Slug do verbete') as HTMLInputElement).value).toBe('');
    expect((screen.getByLabelText('Texto exibido no parágrafo') as HTMLInputElement).value).toBe('');
    fireEvent.keyDown(document, { key: 'Escape' });

    // + Nota: preencher e dar Escape limpa texto ao reabrir
    fireEvent.click(screen.getByRole('button', { name: '+ Nota' }));
    fireEvent.change(screen.getByLabelText('Texto da nota de rodapé'), {
      target: { value: 'Nota descartada' },
    });
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByTestId('editor-nota-helper')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '+ Nota' }));
    expect((screen.getByLabelText('Texto da nota de rodapé') as HTMLInputElement).value).toBe('');
    fireEvent.keyDown(document, { key: 'Escape' });

    // + Original: possui labels visíveis, exibe erros inline e limpa tudo ao fechar com Escape
    fireEvent.click(screen.getByRole('button', { name: '+ Original' }));
    expect(screen.getByLabelText('Idioma original')).toBeInTheDocument();
    expect(screen.getByLabelText('Código do idioma')).toBeInTheDocument();
    expect(screen.getByLabelText('Referência da edição original')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Inserir no texto' }));
    expect(screen.getByText(/Informe o trecho no idioma original/i)).toBeInTheDocument();
    expect(screen.getByText(/Informe a tradução em português/i)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Referência da edição original'), {
      target: { value: 'MEW 23' },
    });
    fireEvent.change(screen.getByLabelText('Trecho no idioma original'), {
      target: { value: 'Trecho temporário' },
    });
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByTestId('editor-parallel-helper')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '+ Original' }));
    expect((screen.getByLabelText('Referência da edição original') as HTMLInputElement).value).toBe('');
    expect((screen.getByLabelText('Trecho no idioma original') as HTMLTextAreaElement).value).toBe('');
    fireEvent.keyDown(document, { key: 'Escape' });

    // + Arquivo: legenda preenchida é limpa ao fechar com Escape
    fireEvent.click(screen.getByRole('button', { name: '+ Arquivo' }));
    fireEvent.change(screen.getByLabelText('Legenda / texto alternativo (opcional)'), {
      target: { value: 'Legenda descartada' },
    });
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByTestId('editor-media-helper')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '+ Arquivo' }));
    expect(
      (screen.getByLabelText('Legenda / texto alternativo (opcional)') as HTMLInputElement).value,
    ).toBe('');
    fireEvent.keyDown(document, { key: 'Escape' });

    // + Embutir: não mostra erro prematuro ao digitar os primeiros caracteres, mostra no blur e limpa no Escape
    fireEvent.click(screen.getByRole('button', { name: '+ Embutir' }));
    const embedInput = screen.getByLabelText('Link da mídia');
    fireEvent.change(embedInput, { target: { value: 'https://y' } });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    fireEvent.blur(embedInput);
    expect(screen.getByRole('alert')).toHaveTextContent(/URL válida do YouTube/i);

    // URL válida limpa o erro imediatamente e exibe feedback positivo
    fireEvent.change(embedInput, {
      target: { value: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' },
    });
    fireEvent.change(screen.getByLabelText('Título / legenda (opcional)'), {
      target: { value: 'Vídeo temporário' },
    });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByText(/Provedor reconhecido: YouTube/i)).toBeInTheDocument();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByTestId('editor-embed-helper')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '+ Embutir' }));
    expect((screen.getByLabelText('Link da mídia') as HTMLInputElement).value).toBe('');
    expect((screen.getByLabelText('Título / legenda (opcional)') as HTMLInputElement).value).toBe('');
  });

  it('protege navegação superior contra perda de alterações no editor, exibe FilterBar, envia altText no FilesView e valida UsersView', async () => {
    let uploadedAltText: FormDataEntryValue | null = null;
    let uploadedDims: { widthPx: FormDataEntryValue | null; heightPx: FormDataEntryValue | null } = {
      widthPx: null,
      heightPx: null,
    };
    let draftPatchCalls = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string | URL, init?: RequestInit) => {
        const s = String(url);
        if (s === '/api/me') {
          return mockJson({ user: webmaster, permissions: ROLE_PERMISSIONS.webmaster });
        }
        if (s === '/api/health') return mockJson({ status: 'ok' });
        if (s === '/api/users') return mockJson({ users: [webmaster] });
        if (s.startsWith('/api/drafts/') && init?.method === 'PATCH') {
          draftPatchCalls += 1;
          return mockJson({ draft: sampleDraft });
        }
        if (s.startsWith('/api/drafts')) {
          return mockJson({
            drafts: [
              sampleDraft,
              {
                ...sampleDraft,
                id: 'd-ux-archived',
                slug: 'rascunho-arquivado',
                title: 'Rascunho Arquivado',
                status: 'archived',
              },
            ],
          });
        }
        if (s === '/api/site/content/textos') return mockJson({ items: [] });
        if (s === '/api/site/content/analises') return mockJson({ items: [] });
        if (s === '/api/site/content/glossario') return mockJson({ items: [] });
        if (s === '/api/media' && init?.method === 'POST') {
          const fd = init.body as FormData;
          uploadedAltText = fd.get('altText');
          uploadedDims = { widthPx: fd.get('widthPx'), heightPx: fd.get('heightPx') };
          return mockJson(
            {
              asset: {
                id: 'm-new',
                filename: '2026-12-15-barricada.png',
                originalName: 'barricada.png',
                mimeType: 'image/png',
                extension: 'png',
                kind: 'image',
                sizeBytes: 12345,
                altText: String(uploadedAltText ?? ''),
                url: '/api/media/files/2026-12-15-barricada.png',
                uploadedBy: 'u-wm',
                createdAt: '2026-12-15T12:00:00Z',
              },
            },
            201,
          );
        }
        if (s.startsWith('/api/media')) return mockJson({ assets: [] });
        return mockJson({});
      }),
    );

    // jsdom não decodifica imagens; o uploader lê as dimensões via
    // `createImageBitmap` (disponível nos navegadores reais). Shim para o teste.
    vi.stubGlobal(
      'createImageBitmap',
      async () => ({ width: 1024, height: 768, close: () => {} }),
    );

    render(<App />);
    const nav = await screen.findByRole('navigation', { name: 'Seções do CMS' });
    fireEvent.click(within(nav).getByRole('button', { name: /^Rascunhos/ }));

    // FilterBar na lista de rascunhos: conta apenas o escopo ativo (1 de 1) e sinaliza arquivados ocultos com atalho
    await screen.findByRole('button', { name: 'Manifesto Comunista' });
    const searchRegion = screen.getByRole('search', { name: 'Filtrar rascunhos' });
    expect(within(searchRegion).getByText(/Exibindo/i)).toHaveTextContent('Exibindo 1 de 1 rascunho');
    expect(within(searchRegion).getByText(/1 arquivado oculto/i)).toBeInTheDocument();
    expect(within(searchRegion).getByRole('button', { name: 'Ver arquivados' })).toBeInTheDocument();
    fireEvent.change(within(searchRegion).getByLabelText('Buscar'), {
      target: { value: 'inexistente' },
    });
    expect(within(searchRegion).getByText(/Exibindo/i)).toHaveTextContent('Exibindo 0 de 1 rascunho');
    fireEvent.click(within(searchRegion).getByRole('button', { name: 'Limpar filtros' }));
    expect(within(searchRegion).getByText(/Exibindo/i)).toHaveTextContent('Exibindo 1 de 1 rascunho');

    // Abre o rascunho no editor, faz uma alteração (sem autosave) e tenta navegar pelo menu superior
    fireEvent.click(screen.getByRole('button', { name: 'Manifesto Comunista' }));
    const titleInput = await screen.findByLabelText('Título');
    fireEvent.change(titleInput, { target: { value: 'Manifesto Comunista (editado)' } });
    expect(screen.getByTestId('autosave-status')).toHaveTextContent(/Alterações não salvas/i);
    expect(draftPatchCalls).toBe(0);

    fireEvent.click(within(nav).getByRole('button', { name: 'Arquivos' }));
    const guardBanner = await screen.findByTestId('editor-discard-panel');
    expect(guardBanner).toHaveTextContent(/Há alterações não salvas/i);
    expect(draftPatchCalls).toBe(0);

    // Cancelar mantém o usuário no editor
    fireEvent.click(within(guardBanner).getByRole('button', { name: 'Continuar editando' }));
    expect(screen.getByLabelText('Título')).toBeInTheDocument();

    // Tentar novamente e confirmar navega para Arquivos
    fireEvent.click(within(nav).getByRole('button', { name: 'Arquivos' }));
    fireEvent.click(
      within(await screen.findByTestId('editor-discard-panel')).getByRole('button', {
        name: 'Descartar alterações e sair',
      }),
    );

    // Em Arquivos, informa legenda/altText antes de enviar o arquivo
    const altInput = await screen.findByLabelText('Legenda / texto alternativo para o próximo envio');
    fireEvent.change(altInput, { target: { value: 'Barricada da Comuna de Paris' } });
    fireEvent.change(screen.getByLabelText('Enviar arquivo para a biblioteca'), {
      target: {
        files: [new File(['png'], 'barricada.png', { type: 'image/png' })],
      },
    });
    await waitFor(() => expect(uploadedAltText).toBe('Barricada da Comuna de Paris'));
    expect(await screen.findByText('Barricada da Comuna de Paris')).toBeInTheDocument();
    // Upload pela UI envia as dimensões da imagem (#44) para o gate do publish.
    expect(uploadedDims.widthPx).toBe('1024');
    expect(uploadedDims.heightPx).toBe('768');

    // Abrir confirmação inline de exclusão e fechar com Escape em document
    const fileActions = await screen.findByRole('group', { name: 'Ações para barricada.png' });
    fireEvent.click(within(fileActions).getByRole('button', { name: 'Mover para a lixeira' }));
    expect(screen.getByText('Mover para lixeira?')).toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByText('Mover para lixeira?')).not.toBeInTheDocument();

    // Em Equipe, testa validação on-blur e foco no primeiro campo inválido ao submeter
    fireEvent.click(within(nav).getByRole('button', { name: 'Equipe' }));
    await waitFor(() => expect(screen.getByText('Equipe cadastrada')).toBeInTheDocument());
    expect(screen.getByText(/Campos obrigatórios/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar usuário' }));
    expect(screen.getByText(/Informe um e-mail válido/i)).toBeInTheDocument();
    expect(document.activeElement?.id).toBe('cms-user-email');
  });

  it('unifica criação em + Novo Conteúdo, fecha com Escape e só cria o rascunho ao salvar com campos obrigatórios preenchidos', async () => {
    const createDraftSpy = vi.fn();
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string | URL, init?: RequestInit) => {
        const s = String(url);
        if (s === '/api/me') {
          return mockJson({ user: webmaster, permissions: ROLE_PERMISSIONS.webmaster });
        }
        if (s === '/api/health') return mockJson({ status: 'ok' });
        if (s === '/api/drafts' && init?.method === 'POST') {
          const body = JSON.parse(String(init.body)) as Record<string, unknown>;
          createDraftSpy(body);
          return mockJson(
            {
              draft: {
                ...sampleDraft,
                id: 'd-created-lazy',
                targetType: (body.targetType as Draft['targetType']) ?? 'textos',
                slug: String(body.slug ?? 'novo-conteudo'),
                title: String(body.title ?? ''),
                payload: (body.payload as Record<string, unknown>) ?? sampleDraft.payload,
              },
            },
            201,
          );
        }
        if (s.startsWith('/api/drafts')) return mockJson({ drafts: [] });
        if (s.includes('/api/site/content/')) return mockJson({ items: [] });
        return mockJson({});
      }),
    );

    render(<App />);
    const newBtn = await screen.findByRole('button', { name: /Novo Conteúdo/i });
    expect(screen.queryByRole('button', { name: /Novo Texto Clássico/i })).not.toBeInTheDocument();
    // #198 — os atalhos `+ Novo Clássico` / `+ Nova Análise` vivem SÓ na Home (Acesso rápido).
    expect(screen.queryByRole('button', { name: /Novo Texto Clássico/i })).not.toBeInTheDocument();
    expect(await screen.findByRole('button', { name: /\+ Nova Análise/ })).toBeInTheDocument();

    // 1. Abrir + Novo Conteúdo NÃO chama POST /api/drafts; pressionar Escape sem alterar volta para a listagem
    fireEvent.click(newBtn);
    expect(await screen.findByText('Novo rascunho (não salvo)')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /\+ Nova Análise/ })).not.toBeInTheDocument();
    expect(createDraftSpy).not.toHaveBeenCalled();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(await screen.findByRole('button', { name: /Novo Conteúdo/i })).toBeInTheDocument();
    expect(createDraftSpy).not.toHaveBeenCalled();

    // 2. Abrir novamente, definir Tipo de conteúdo = Análise & Dossiê e Formato = Dossiê temático
    fireEvent.click(screen.getByRole('button', { name: /Novo Conteúdo/i }));
    const kindGroup = await screen.findByRole('radiogroup', { name: 'Tipo de conteúdo' });
    fireEvent.click(within(kindGroup).getByRole('radio', { name: 'Análise & Dossiê' }));
    const formatoGroup = screen.getByRole('radiogroup', { name: 'Formato da Análise' });
    fireEvent.click(within(formatoGroup).getByRole('radio', { name: 'Dossiê temático' }));

    // 3. Escape com alterações não salvas abre banner de confirmação; segundo Escape fecha apenas o banner
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(await screen.findByTestId('editor-discard-panel')).toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByTestId('editor-discard-panel')).not.toBeInTheDocument();

    // 4. Tentar salvar com campos obrigatórios vazios é bloqueado e abre ValidationSummary
    fireEvent.click(screen.getByRole('button', { name: 'Salvar rascunho' }));
    expect(createDraftSpy).not.toHaveBeenCalled();
    expect(await screen.findByTestId('validation-summary')).toBeInTheDocument();

    // 5. Preencher campos obrigatórios e salvar cria o rascunho via POST com targetType 'analises' e tipo 'dossie'
    fireEvent.change(screen.getByLabelText('Título completo'), {
      target: { value: 'Dossiê sobre a Comuna de Paris' },
    });
    const authorsField = screen.getByTestId('authors-list-field');
    fireEvent.change(within(authorsField).getByLabelText(/Autores da obra/i), {
      target: { value: 'Karl Marx' },
    });
    fireEvent.click(within(authorsField).getByRole('button', { name: 'Adicionar autor' }));
    fireEvent.change(screen.getByLabelText('Resumo editorial'), {
      target: { value: 'Resumo editorial completo com mais de vinte caracteres para validação.' },
    });
    fireEvent.click(
      screen.getByRole('checkbox', { name: /Confirmo que o conteúdo está em domínio público/i }),
    );

    fireEvent.click(screen.getByRole('button', { name: 'Salvar rascunho' }));
    await waitFor(() => expect(createDraftSpy).toHaveBeenCalledTimes(1));
    expect(createDraftSpy.mock.calls[0][0]).toMatchObject({
      targetType: 'analises',
      title: 'Dossiê sobre a Comuna de Paris',
      payload: expect.objectContaining({ tipo: 'dossie' }),
    });
  });
});
