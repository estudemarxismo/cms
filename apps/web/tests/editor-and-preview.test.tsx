// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { useState } from 'react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Draft, User } from '@estudemarxismo/shared';
import { TextAnalysisEditor } from '../src/components/TextAnalysisEditor.js';
import { ToastProvider } from '../src/components/ToastProvider.js';

beforeAll(() => {
  // jsdom não implementa getClientRects/getBoundingClientRect em Range/Text (usado pelo ProseMirror scrollIntoView)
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
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const writer: User = {
  id: 'u-1',
  email: 'escritor@estudemarxismo.test',
  name: 'Escritor Teste',
  role: 'escritor',
  active: true,
  createdAt: '2026-12-15T00:00:00Z',
  updatedAt: '2026-12-15T00:00:00Z',
};

/** Papel que atesta a revisão de direitos autorais (D1 — ADR-0016 §8). */
const publisher: User = {
  id: 'u-wm',
  email: 'webmaster@estudemarxismo.test',
  name: 'Webmaster Inicial',
  role: 'webmaster',
  active: true,
  createdAt: '2026-12-15T00:00:00Z',
  updatedAt: '2026-12-15T00:00:00Z',
};

const baseDraft: Draft = {
  id: 'd-edit-1',
  // ADR-0010a — o publish envia a versão da revisão carregada (`expectedVersion`).
  version: 1,
  targetType: 'textos',
  slug: 'a-guerra-civil-na-franca',
  title: 'A Guerra Civil na França',
  payload: {
    titulo: 'A Guerra Civil na França',
    resumo: 'Análise histórica de Karl Marx sobre a Comuna de Paris de 1871 e o Estado operário.',
    autor: 'Karl Marx',
    autor_slug: 'karl-marx',
    ano: 1871,
    categoria_principal: 'historia-movimentos',
    nivel_leitura: 'intermediario',
    tempo_leitura_min: 15,
    licenca: 'CC BY-SA 4.0',
    fonte_nome: 'Redação Estude Marxismo',
    revisao_direitos_autorais: false,
  },
  bodyMdx: [
    "import Termo from '../../../components/Termo.astro';",
    "import NotaRef from '../../../components/mdx/NotaRef.astro';",
    "import NotaItem from '../../../components/mdx/NotaItem.astro';",
    '',
    'Redigida após a repressão à <Termo id="comuna-de-paris">Comuna de Paris</Termo>, a obra analisa o Estado.<NotaRef n={1} />',
    '',
    '<section class="footnotes" aria-label="Notas de rodapé">',
    '  <ol class="list-decimal space-y-2 pl-5">',
    '    <NotaItem n={1}>',
    '      Nota original do prefácio de 1872 ao <em>Manifesto Comunista</em>.',
    '    </NotaItem>',
    '  </ol>',
    '</section>',
  ].join('\n'),
  status: 'draft',
  authorId: 'u-1',
  reviewerId: null,
  prNumber: null,
  prUrl: null,
  createdAt: '2026-12-15T00:00:00Z',
  updatedAt: '2026-12-15T00:00:00Z',
};

describe('Conceito 3 (Issues #8, #9, #19 e #20) — Estúdio Modular 50/50, Abas, Editor Rico e Preview MDX', () => {
  it('opera o estúdio 50/50, abas do documento, componentes MDX, Desktop/Mobile, 3 temas, XSS e validação Zod', async () => {
    const statusSpy = vi.fn();
    const updatePayloads: Record<string, unknown>[] = [];

    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string | URL, init?: RequestInit) => {
        const s = String(url);
        if (s.includes('/api/site/content/glossario')) {
          return new Response(
            JSON.stringify({
              items: [
                {
                  type: 'glossario',
                  slug: 'comuna-de-paris',
                  title: 'Comuna de Paris',
                  relativePath: 'src/content/glossario/pt-br/comuna-de-paris.mdx',
                  data: {
                    termo: 'Comuna de Paris',
                    categoria_principal: 'historia-movimentos',
                    definicao_curta: 'Primeiro governo operário da história, em Paris (1871).',
                  },
                },
              ],
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        }
        if (s.includes('/api/media') && init?.method === 'POST') {
          return new Response(
            JSON.stringify({
              asset: {
                id: 'm-pdf-1',
                filename: '2026-12-15-caderno.pdf',
                originalName: 'caderno.pdf',
                mimeType: 'application/pdf',
                extension: 'pdf',
                kind: 'document',
                sizeBytes: 102400,
                altText: 'Caderno de Estudo PDF',
                url: '/api/media/files/2026-12-15-caderno.pdf',
                uploadedBy: 'u-1',
                createdAt: '2026-12-15T12:00:00Z',
              },
            }),
            { status: 201, headers: { 'Content-Type': 'application/json' } },
          );
        }
        if (s.includes('/api/media')) {
          return new Response(JSON.stringify({ assets: [] }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        if (s.includes('/api/site/content/')) {
          return new Response(JSON.stringify({ items: [] }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        if (s.endsWith('/status') && init?.method === 'POST') {
          statusSpy(JSON.parse(String(init.body)));
          return new Response(JSON.stringify({ draft: { ...baseDraft, status: 'in_review' } }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        if (s.includes('/api/drafts/') && init?.method === 'PATCH') {
          updatePayloads.push(JSON.parse(String(init.body)));
          return new Response(JSON.stringify({ draft: baseDraft }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        return new Response(JSON.stringify({ draft: baseDraft }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }),
    );

    render(
      <ToastProvider>
        <TextAnalysisEditor
          draft={baseDraft}
          // D1 (ADR-0016 §8): a confirmação de direitos é ato de revisor/
          // webmaster — o fluxo de save com Ctrl+Enter usa o papel que atesta.
          currentUser={publisher}
          onBack={vi.fn()}
          onDraftUpdated={vi.fn()}
        />
      </ToastProvider>,
    );

    // Fase 4.7 (#57): o editor rico (tiptap) e o preview MDX chegam sob demanda
    // (`React.lazy` + `DeferredBoundary`) — espera os chunks resolverem antes das
    // asserções síncronas deste caso.
    await screen.findByRole(
      'textbox',
      { name: 'Editor rico do conteúdo' },
      // Sob a suíte completa em paralelo o default de 1000ms pode estourar
      // (~1.2s medido): timeout explícito evita flake de ambiente (#71).
      { timeout: 5000 },
    );
    await screen.findByTestId('mdx-preview-surface');

    // 1. Aba padrão "Editor & Preview" exibe Título + Editor Rico na esquerda e Live Preview na direita (sem metadados poluindo)
    expect(screen.getByRole('tab', { name: /Editor & Preview/i })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    // Issue #22: botões contextuais no editor (escritor em draft vê Salvar, Enviar, Arquivar e Excluir; não vê Aprovar nem Restaurar)
    expect(screen.getByRole('button', { name: 'Salvar' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Enviar para revisão' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Arquivar' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Excluir' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Publicar via PR' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Recusar' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Restaurar' })).not.toBeInTheDocument();
    const mainColumn = screen.getByTestId('editor-main-column');
    expect(within(mainColumn).getByLabelText('Título')).toBeInTheDocument();
    expect(
      within(mainColumn).getByRole('textbox', { name: 'Editor rico do conteúdo' }),
    ).toBeInTheDocument();
    expect(within(mainColumn).queryByLabelText('Slug (URL)')).not.toBeInTheDocument();
    expect(mainColumn.textContent).not.toContain('import Termo');

    // 2. Preview renderiza <Termo>, <NotaRef> e <NotaItem> sem avisos falsos e alterna Desktop / Mobile
    expect(screen.queryByText(/Avisos do compilador MDX/i)).not.toBeInTheDocument();
    const surface = screen.getByTestId('mdx-preview-surface');
    expect(surface).toHaveAttribute('data-preview-viewport', 'desktop');
    fireEvent.click(screen.getByTestId('preview-viewport-mobile'));
    expect(surface).toHaveAttribute('data-preview-viewport', 'mobile');
    fireEvent.click(screen.getByTestId('preview-viewport-desktop'));

    expect(within(surface).getByTestId('preview-termo')).toHaveTextContent('Comuna de Paris');
    expect(within(surface).getByTestId('preview-notaref')).toHaveTextContent('[1]');
    expect(within(surface).getByTestId('preview-footnotes')).toHaveTextContent(
      /Nota original do prefácio de 1872/i,
    );

    // Clicar no "?" do <Termo> exibe popover flutuante ancorado (absolute, sem deslocar texto) e fecha com Escape
    await waitFor(() =>
      expect(
        within(surface).getByRole('button', { name: /Ver significado de Comuna de Paris/i }),
      ).toBeInTheDocument(),
    );
    fireEvent.click(
      within(surface).getByRole('button', { name: /Ver significado de Comuna de Paris/i }),
    );
    const termoCard = screen.getByTestId('preview-termo-card');
    expect(termoCard).toHaveTextContent(/Primeiro governo operário da história/i);
    expect(termoCard.className).toContain('absolute');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByTestId('preview-termo-card')).not.toBeInTheDocument();

    // 3. Inserções guiadas de + Termo (e edição de termo já inserido!), + Nota e + Original
    fireEvent.click(screen.getByRole('button', { name: '+ Termo' }));
    fireEvent.change(screen.getByLabelText('Slug do verbete'), {
      target: { value: 'estado-operario' },
    });
    fireEvent.change(screen.getByLabelText('Texto exibido no parágrafo'), {
      target: { value: 'Estado operário' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Inserir termo' }));
    await waitFor(() => expect(within(surface).getByText('Estado operário')).toBeInTheDocument());

    // Clicar em um termo já inserido no editor permite editar slug e rótulo em tempo real
    const insertedChip = within(mainColumn)
      .getAllByTestId('editor-termo-chip')
      .find((el) => el.getAttribute('data-termo-id') === 'estado-operario');
    expect(insertedChip).toBeDefined();
    fireEvent.click(insertedChip!);
    expect(screen.getByText('Editar Termo do Glossário')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Texto exibido no parágrafo'), {
      target: { value: 'Estado operário e popular' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Atualizar termo' }));
    await waitFor(() =>
      expect(within(surface).getByText('Estado operário e popular')).toBeInTheDocument(),
    );

    fireEvent.click(screen.getByRole('button', { name: '+ Nota' }));
    fireEvent.change(screen.getByLabelText('Texto da nota de rodapé'), {
      target: { value: 'Segunda nota inserida no estúdio.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Inserir nota' }));
    await waitFor(() =>
      expect(within(surface).getByTestId('preview-footnotes')).toHaveTextContent(
        /Segunda nota inserida no estúdio/i,
      ),
    );

    fireEvent.click(screen.getByRole('button', { name: '+ Original' }));
    const parallelOriginalInput = screen.getByLabelText('Trecho no idioma original');
    fireEvent.change(parallelOriginalInput, {
      target: { value: 'Die Philosophen haben die Welt nur verschieden interpretiert.' },
    });
    const parallelTranslationInput = screen.getByLabelText('Tradução em português');
    fireEvent.change(parallelTranslationInput, {
      target: { value: 'Os filósofos apenas interpretaram o mundo de diferentes maneiras.' },
    });
    // Issue #24: Enter simples no textarea não fecha/insere; Ctrl+Enter aciona a ação principal do painel
    fireEvent.keyDown(parallelTranslationInput, { key: 'Enter' });
    expect(screen.getByTestId('editor-parallel-helper')).toBeInTheDocument();
    fireEvent.keyDown(parallelTranslationInput, { key: 'Enter', ctrlKey: true });
    expect(screen.queryByTestId('editor-parallel-helper')).not.toBeInTheDocument();

    // Inserção de arquivo para download (+ Arquivo) e mídia externa (+ Embutir YouTube)
    fireEvent.click(screen.getByRole('button', { name: '+ Arquivo' }));
    fireEvent.change(screen.getByLabelText('Legenda / texto alternativo (opcional)'), {
      target: { value: 'Caderno de Estudo PDF' },
    });
    const fileInput = screen.getByLabelText('Selecionar arquivo para upload');
    fireEvent.change(fileInput, {
      target: {
        files: [new File(['%PDF-1.4'], 'caderno.pdf', { type: 'application/pdf' })],
      },
    });
    await waitFor(() =>
      expect(within(surface).getByTestId('preview-media-document')).toHaveTextContent(
        /Caderno de Estudo PDF/i,
      ),
    );

    fireEvent.click(screen.getByRole('button', { name: '+ Embutir' }));
    fireEvent.change(screen.getByLabelText('Link da mídia'), {
      target: { value: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' },
    });
    fireEvent.change(screen.getByLabelText('Título / legenda (opcional)'), {
      target: { value: 'Aula sobre a Comuna' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Inserir mídia incorporada' }));
    await waitFor(() =>
      expect(within(surface).getByTestId('preview-embed-media')).toHaveAttribute(
        'data-embed-provider',
        'youtube',
      ),
    );

    // Switch acessível Exibir Original alterna exibição do original
    const parallelSwitch = screen.getByTestId('preview-parallel-toggle');
    await waitFor(() => expect(parallelSwitch).not.toBeDisabled());
    expect(parallelSwitch).toHaveAttribute('aria-checked', 'false');
    expect(within(surface).queryByText(/Die Philosophen haben die Welt/)).not.toBeInTheDocument();
    fireEvent.click(parallelSwitch);
    expect(parallelSwitch).toHaveAttribute('aria-checked', 'true');
    expect(within(surface).getByText(/Die Philosophen haben die Welt/)).toBeInTheDocument();

    // 4. Salvar via atalho Ctrl+Enter no campo de título exige campos obrigatórios válidos; após confirmar direitos autorais, salva e recombina imports ocultos + novo import TextoParalelo e dispara Toast
    fireEvent.keyDown(within(mainColumn).getByLabelText('Título'), {
      key: 'Enter',
      ctrlKey: true,
    });
    expect(updatePayloads.length).toBe(0);
    expect(screen.getByTestId('metadata-panel')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('tab', { name: /Editor & Preview/i }));
    fireEvent.keyDown(within(screen.getByTestId('editor-main-column')).getByLabelText('Título'), {
      key: 'Enter',
      ctrlKey: true,
    });
    await waitFor(() => expect(updatePayloads.length).toBeGreaterThan(0));
    const savedBody = String(updatePayloads[updatePayloads.length - 1].bodyMdx);
    expect(savedBody).toContain("import Termo from '../../../components/Termo.astro';");
    expect(savedBody).toContain("import NotaRef from '../../../components/mdx/NotaRef.astro';");
    expect(savedBody).toContain("import NotaItem from '../../../components/mdx/NotaItem.astro';");
    expect(savedBody).toContain(
      "import TextoParalelo from '../../../components/mdx/TextoParalelo.astro';",
    );

    const toastRegion = screen.getByRole('region', { name: 'Notificações' });
    expect(within(toastRegion).getByText(/Rascunho salvo com sucesso/i)).toBeInTheDocument();

    // Desmarca revisão de direitos autorais para validar o bloqueio de envio na etapa 8
    fireEvent.click(screen.getByRole('tab', { name: /Ficha & Metadados/i }));
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('tab', { name: /Editor & Preview/i }));

    // 5. Alternador dos 3 temas (Papel -> Arquivo Escuro -> Sépia)
    const refreshedSurface = screen.getByTestId('mdx-preview-surface');
    expect(refreshedSurface).toHaveAttribute('data-preview-theme', 'papel');
    fireEvent.click(screen.getByRole('button', { name: 'Arquivo Escuro' }));
    expect(refreshedSurface).toHaveAttribute('data-preview-theme', 'escuro');
    fireEvent.click(screen.getByRole('button', { name: 'Sépia' }));
    expect(refreshedSurface).toHaveAttribute('data-preview-theme', 'sepia');

    // 6. Aba Código MDX oculta imports da caixa editável e Preview bloqueia XSS
    fireEvent.click(screen.getByRole('tab', { name: /Código MDX/i }));
    const mdxInput = screen.getByLabelText(/Corpo do Texto \(MDX\)/i) as HTMLTextAreaElement;
    expect(mdxInput.value).not.toContain('import Termo');
    fireEvent.change(mdxInput, {
      target: { value: 'Texto seguro\n\n<script>window.__xss=1</script>' },
    });
    expect(screen.getByText(/Tags HTML\/script potencialmente inseguras/i)).toBeInTheDocument();
    expect(screen.getByTestId('mdx-preview-surface').querySelector('script')).toBeNull();

    // 7. Aba Conexões do Grafo exibe o Grafo visual interativo (#21)
    fireEvent.click(screen.getByRole('tab', { name: /Conexões do Grafo/i }));
    expect(screen.getByTestId('graph-panel')).toBeInTheDocument();
    // Fase 4.7 (#57): o grafo visual vive em um chunk carregado sob demanda.
    expect(await screen.findByTestId('connections-graph-visual')).toBeInTheDocument();

    // 8. Pílula Zod mostra pendência; enviar redireciona para Ficha & Metadados com blocos recolhíveis e lista de autores (#27)
    expect(screen.getByTestId('zod-schema-pill')).toHaveTextContent(/1 pendência/i);
    fireEvent.click(screen.getByRole('button', { name: 'Enviar para revisão' }));
    expect(screen.getByRole('alert')).toHaveTextContent(/Corrija os campos obrigatórios/i);
    expect(screen.getByTestId('metadata-panel')).toBeInTheDocument();
    expect(screen.getByTestId('meta-group-identificacao')).toBeInTheDocument();
    expect(screen.getByTestId('meta-group-resumo')).toBeInTheDocument();
    expect(screen.getByTestId('meta-group-proveniencia')).toBeInTheDocument();
    expect(statusSpy).not.toHaveBeenCalled();

    // Adicionar segundo autor na lista de autores da obra (#27)
    const authorsField = screen.getByTestId('authors-list-field');
    expect(within(authorsField).getByDisplayValue('Karl Marx')).toBeInTheDocument();
    fireEvent.change(within(authorsField).getByLabelText(/Autores da obra/i), {
      target: { value: 'Friedrich Engels' },
    });
    fireEvent.click(within(authorsField).getByRole('button', { name: 'Adicionar autor' }));
    expect(within(authorsField).getByDisplayValue('Friedrich Engels')).toBeInTheDocument();
    expect(authorsField).toHaveTextContent('Karl Marx e Friedrich Engels');

    // 9. Após marcar revisao_direitos_autorais, pílula muda para Schema Válido e envio grava lista de autores
    fireEvent.click(screen.getByRole('checkbox'));
    expect(screen.getByTestId('zod-schema-pill')).toHaveTextContent(/Pronto para revisão/i);
    fireEvent.click(screen.getByRole('button', { name: 'Enviar para revisão' }));
    await waitFor(() => expect(statusSpy).toHaveBeenCalledWith({ status: 'in_review' }));
    const lastSavedPayload = updatePayloads[updatePayloads.length - 1].payload as Record<string, unknown>;
    expect(lastSavedPayload.autor).toBe('Karl Marx e Friedrich Engels');
    expect(lastSavedPayload.autores).toEqual([
      { nome: 'Karl Marx', slug: 'karl-marx' },
      { nome: 'Friedrich Engels', slug: 'friedrich-engels' },
    ]);
    expect(
      within(toastRegion).getByText(/Rascunho enviado para a fila de revisão/i),
    ).toBeInTheDocument();
  });

  it('publica via PR no editor (link do PR + somente leitura) e mantém Arquivar, Restaurar e Excluir conforme papel/status (#22, #42)', async () => {
    const reviewer: User = {
      id: 'u-rev',
      email: 'revisor@estudemarxismo.test',
      name: 'Revisor Editorial',
      role: 'revisor',
      active: true,
      createdAt: '2026-12-15T00:00:00Z',
      updatedAt: '2026-12-15T00:00:00Z',
    };

    const validReviewDraft: Draft = {
      ...baseDraft,
      id: 'd-rev-editor',
      status: 'in_review',
      payload: {
        ...baseDraft.payload,
        revisao_direitos_autorais: true,
      },
    };

    const statusSpy = vi.fn();
    const publishSpy = vi.fn();
    const deleteSpy = vi.fn();
    const deletedCallback = vi.fn();

    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string | URL, init?: RequestInit) => {
        const s = String(url);
        if (s.includes('/api/site/content/')) {
          return new Response(JSON.stringify({ items: [] }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        if (s.includes('/api/media')) {
          return new Response(JSON.stringify({ assets: [] }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        if (s.endsWith('/publish') && init?.method === 'POST') {
          publishSpy();
          return new Response(
            JSON.stringify({
              published: true,
              branchName: `editorial/textos-${validReviewDraft.slug}`,
              relativePath: `src/content/textos/pt-br/${validReviewDraft.slug}.mdx`,
              commitSha: 'a'.repeat(40),
              pr: { number: 9001, url: 'https://github.com/estudemarxismo/site/pull/9001' },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        }
        if (s.endsWith('/status') && init?.method === 'POST') {
          const body = JSON.parse(String(init.body)) as { status: Draft['status'] };
          statusSpy(body);
          return new Response(JSON.stringify({ draft: { ...validReviewDraft, status: body.status } }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        if (s.includes('/api/drafts/') && init?.method === 'PATCH') {
          return new Response(JSON.stringify({ draft: validReviewDraft }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        if (s.includes('/api/drafts/') && init?.method === 'DELETE') {
          deleteSpy();
          return new Response(JSON.stringify({ deleted: true, id: validReviewDraft.id }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        return new Response(JSON.stringify({ draft: validReviewDraft }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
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
            onDraftDeleted={deletedCallback}
          />
        </ToastProvider>
      );
    }

    render(<Harness />);

    // Em in_review para revisor: Salvar, Publicar via PR, Recusar, Arquivar e Excluir visíveis; Enviar para revisão oculto
    expect(screen.getByRole('button', { name: 'Salvar' })).toBeInTheDocument();
    expect(screen.getByTestId('editor-publish-button')).toHaveTextContent('Publicar via PR');
    expect(screen.getByRole('button', { name: 'Recusar' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Arquivar' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Excluir' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Enviar para revisão' })).not.toBeInTheDocument();
    // O antigo "Aprovar" (publicava DIRETO no SQLite, fora do Git) deixa de existir.
    expect(screen.queryByRole('button', { name: 'Aprovar' })).not.toBeInTheDocument();

    // Publicar via PR → POST /publish + estado pr_open (link do PR, somente leitura)
    fireEvent.click(screen.getByTestId('editor-publish-button'));
    await waitFor(() => expect(publishSpy).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(screen.getByTestId('editor-pr-link')).toHaveAttribute(
        'href',
        'https://github.com/estudemarxismo/site/pull/9001',
      ),
    );
    expect(screen.getByTestId('publish-success-banner')).toBeInTheDocument();
    expect(screen.getByTestId('read-only-status-banner')).toHaveTextContent('Em PR — aguardando merge');
    // Em pr_open: edição bloqueada (Salvar some), Excluir indisponível; "Atualizar PR" + Arquivar presentes
    expect(screen.queryByRole('button', { name: 'Salvar' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Excluir' })).not.toBeInTheDocument();
    expect(screen.getByTestId('editor-publish-button')).toHaveTextContent('Atualizar PR');
    expect(screen.getByRole('button', { name: 'Arquivar' })).toBeInTheDocument();

    // Arquivar -> archived (Salvar e Arquivar somem; Restaurar e Excluir aparecem)
    fireEvent.click(screen.getByRole('button', { name: 'Arquivar' }));
    await waitFor(() => expect(statusSpy).toHaveBeenCalledWith({ status: 'archived' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Restaurar' })).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: 'Salvar' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Excluir' })).toBeInTheDocument();

    // Excluir com confirmação inline chama DELETE e onDraftDeleted
    fireEvent.click(screen.getByRole('button', { name: 'Excluir' }));
    expect(screen.getByText('Excluir?')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }));
    await waitFor(() => expect(deleteSpy).toHaveBeenCalledTimes(1));
    expect(deletedCallback).toHaveBeenCalledWith('d-rev-editor');
  });

  it('permite ao editor recusar com motivo no editor e exibe banner de orientação ao escritor (#23)', async () => {
    const reviewer: User = {
      id: 'u-rev',
      email: 'revisor@estudemarxismo.test',
      name: 'Rosa Revisora',
      role: 'revisor',
      active: true,
      createdAt: '2026-12-15T00:00:00Z',
      updatedAt: '2026-12-15T00:00:00Z',
    };

    const inReviewDraft: Draft = {
      ...baseDraft,
      id: 'd-reject-editor',
      status: 'in_review',
      payload: {
        ...baseDraft.payload,
        revisao_direitos_autorais: true,
      },
    };

    const statusSpy = vi.fn();
    const patchSpy = vi.fn();

    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string | URL, init?: RequestInit) => {
        const s = String(url);
        if (s.includes('/api/site/content/')) {
          return new Response(JSON.stringify({ items: [] }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        if (s.includes('/api/media')) {
          return new Response(JSON.stringify({ assets: [] }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        if (s.endsWith('/status') && init?.method === 'POST') {
          const body = JSON.parse(String(init.body)) as { status: Draft['status']; comment?: string };
          statusSpy(body);
          const comment = body.comment
            ? {
                id: 'c-ed-1',
                draftId: inReviewDraft.id,
                authorId: reviewer.id,
                authorName: reviewer.name,
                body: body.comment,
                createdAt: '2026-12-15T14:30:00Z',
              }
            : null;
          return new Response(
            JSON.stringify({
              draft: {
                ...inReviewDraft,
                status: body.status,
                latestReviewComment: comment,
              },
              comment,
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        }
        if (s.includes('/api/drafts/') && init?.method === 'PATCH') {
          patchSpy();
          return new Response(JSON.stringify({ draft: inReviewDraft }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        if (s.endsWith(`/api/drafts/${inReviewDraft.id}`)) {
          return new Response(JSON.stringify({ draft: inReviewDraft, comments: [] }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        return new Response(JSON.stringify({ draft: inReviewDraft }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }),
    );

    function Harness() {
      const [current, setCurrent] = useState<Draft>(inReviewDraft);
      const [actingUser, setActingUser] = useState<User>(reviewer);
      return (
        <ToastProvider>
          <button type="button" onClick={() => setActingUser(writer)}>
            Trocar para escritor
          </button>
          <TextAnalysisEditor
            draft={current}
            currentUser={actingUser}
            onBack={vi.fn()}
            onDraftUpdated={setCurrent}
          />
        </ToastProvider>
      );
    }

    render(<Harness />);

    // Revisor clica em Recusar, informa motivo; Enter simples não envia, Ctrl+Enter confirma recusa sem disparar Salvar (#24)
    fireEvent.click(screen.getByRole('button', { name: 'Recusar' }));
    const rejectPanel = screen.getByTestId('editor-reject-panel');
    const reasonInput = within(rejectPanel).getByLabelText(
      /Motivo da recusa \/ orientações para o escritor/i,
    );
    fireEvent.change(reasonInput, {
      target: { value: 'Favor citar a fonte da tradução\ne revisar o segundo parágrafo.' },
    });
    fireEvent.keyDown(reasonInput, { key: 'Enter' });
    expect(statusSpy).not.toHaveBeenCalled();

    fireEvent.keyDown(reasonInput, { key: 'Enter', ctrlKey: true });

    await waitFor(() =>
      expect(statusSpy).toHaveBeenCalledWith({
        status: 'changes_requested',
        comment: 'Favor citar a fonte da tradução\ne revisar o segundo parágrafo.',
      }),
    );
    expect(patchSpy).not.toHaveBeenCalled();

    // Banner destacado aparece com o motivo e nome da revisora; botão Recusar desaparece
    const banner = await screen.findByTestId('review-feedback-banner');
    expect(banner).toHaveTextContent(/Ajustes solicitados pela revisão/i);
    expect(banner).toHaveTextContent(/Por Rosa Revisora/i);
    expect(banner).toHaveTextContent(
      /Favor citar a fonte da tradução\s+e revisar o segundo parágrafo\./i,
    );
    expect(screen.queryByRole('button', { name: 'Recusar' })).not.toBeInTheDocument();

    // Na visão do escritor, o banner segue visível e os botões Salvar / Enviar para revisão ficam liberados
    fireEvent.click(screen.getByRole('button', { name: 'Trocar para escritor' }));
    expect(screen.getByTestId('review-feedback-banner')).toHaveTextContent(
      /Favor citar a fonte da tradução\s+e revisar o segundo parágrafo\./i,
    );
    expect(screen.getByRole('button', { name: 'Salvar' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Enviar para revisão' })).toBeInTheDocument();
  });

  it('abre item do acervo em modo virtual (lazy draft), fecha sem criar cópia e pede confirmação ao descartar alterações (#31)', async () => {
    const createSpy = vi.fn();
    const backSpy = vi.fn();

    const createdDraft: Draft = {
      ...baseDraft,
      id: 'd-created-from-virtual',
      title: 'A Guerra Civil na França (Revisada)',
      payload: {
        ...baseDraft.payload,
        titulo: 'A Guerra Civil na França (Revisada)',
      },
    };

    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string | URL, init?: RequestInit) => {
        const s = String(url);
        if (s.includes('/api/site/content/')) {
          return new Response(JSON.stringify({ items: [] }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        if (s === '/api/drafts' && init?.method === 'POST') {
          createSpy(JSON.parse(String(init.body)));
          return new Response(JSON.stringify({ draft: createdDraft }), {
            status: 201,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        return new Response(JSON.stringify({ draft: createdDraft, comments: [] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }),
    );

    const virtualDraft: Draft = {
      ...baseDraft,
      id: 'virtual:textos:a-guerra-civil-na-franca',
      payload: {
        ...baseDraft.payload,
        revisao_direitos_autorais: true,
      },
    };

    function VirtualHarness() {
      const [current, setCurrent] = useState<Draft>(virtualDraft);
      const [isVirtual, setIsVirtual] = useState(true);
      return (
        <ToastProvider>
          <TextAnalysisEditor
            draft={current}
            currentUser={writer}
            isVirtualDraft={isVirtual}
            onBack={backSpy}
            onDraftUpdated={setCurrent}
            onVirtualDraftPromoted={(created) => {
              setIsVirtual(false);
              setCurrent(created);
            }}
          />
        </ToastProvider>
      );
    }

    const { unmount } = render(<VirtualHarness />);

    // Fase 4.7 (#57): o editor rico é carregado sob demanda — aguarda o chunk.
    await screen.findByRole('textbox', { name: 'Editor rico do conteúdo' });

    // 1. Sem alterações: badge "Acervo Publicado", Salvar rascunho e Enviar desabilitados, Histórico oculto
    expect(screen.getByText('Acervo Publicado')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Salvar rascunho' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Enviar para revisão' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Abrir histórico do documento' })).not.toBeInTheDocument();

    // 2. Clicar em Fechar sem alterar nada fecha direto e não cria cópia no backend
    fireEvent.click(screen.getByTestId('editor-close-button'));
    expect(backSpy).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('editor-discard-panel')).not.toBeInTheDocument();
    expect(createSpy).not.toHaveBeenCalled();

    // 3. Alterar título muda estado para sujo; clicar em Fechar abre confirmação de descarte
    fireEvent.change(screen.getByLabelText('Título'), {
      target: { value: 'A Guerra Civil na França (Revisada)' },
    });
    expect(screen.getByText('Cópia não salva')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Salvar rascunho' })).toBeEnabled();

    fireEvent.click(screen.getByTestId('editor-close-button'));
    expect(backSpy).toHaveBeenCalledTimes(1);
    const discardPanel = screen.getByTestId('editor-discard-panel');
    expect(discardPanel).toHaveTextContent(/Deseja descartar as alterações/i);

    // 4. "Continuar editando" mantém o editor aberto sem fechar
    fireEvent.click(within(discardPanel).getByRole('button', { name: 'Continuar editando' }));
    expect(screen.queryByTestId('editor-discard-panel')).not.toBeInTheDocument();
    expect(backSpy).toHaveBeenCalledTimes(1);

    // 5. Confirmar descarte fecha sem chamar POST /api/drafts
    fireEvent.click(screen.getByTestId('editor-close-button'));
    fireEvent.click(screen.getByTestId('confirm-discard-close'));
    expect(backSpy).toHaveBeenCalledTimes(2);
    expect(createSpy).not.toHaveBeenCalled();

    // 6. Salvar rascunho após edição cria a cópia via POST /api/drafts e promove para rascunho real
    unmount();
    backSpy.mockClear();
    render(<VirtualHarness />);
    await screen.findByRole('textbox', { name: 'Editor rico do conteúdo' });
    fireEvent.change(screen.getByLabelText('Título'), {
      target: { value: 'A Guerra Civil na França (Revisada)' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar rascunho' }));

    await waitFor(() => expect(createSpy).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Abrir histórico do documento' })).toBeInTheDocument(),
    );
    expect(screen.getByRole('button', { name: 'Salvar' })).toBeInTheDocument();

    // Após salvo, Fechar não pede confirmação de descarte
    fireEvent.click(screen.getByTestId('editor-close-button'));
    expect(backSpy).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('editor-discard-panel')).not.toBeInTheDocument();
  });

  it('pede confirmação ao fechar rascunho persistido com alterações não salvas (#31)', async () => {
    const backSpy = vi.fn();

    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string | URL) => {
        if (String(url).includes('/api/site/content/')) {
          return new Response(JSON.stringify({ items: [] }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        return new Response(JSON.stringify({ draft: baseDraft, comments: [] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }),
    );

    render(
      <ToastProvider>
        <TextAnalysisEditor
          draft={baseDraft}
          currentUser={writer}
          onBack={backSpy}
          onDraftUpdated={vi.fn()}
        />
      </ToastProvider>,
    );

    // Fase 4.7 (#57): aguarda o chunk do editor rico (campo "Título" vive nele).
    await screen.findByRole('textbox', { name: 'Editor rico do conteúdo' });

    fireEvent.change(screen.getByLabelText('Título'), {
      target: { value: 'Título modificado sem salvar' },
    });
    fireEvent.click(screen.getByTestId('editor-close-button'));
    expect(screen.getByTestId('editor-discard-panel')).toBeInTheDocument();
    expect(backSpy).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId('confirm-discard-close'));
    expect(backSpy).toHaveBeenCalledTimes(1);
  });
});
describe('Issue #198 — Preview (U2), rodapé de contagem (U3/R8) e selo de prontidão', () => {
  function stubEditorFetch() {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string | URL) => {
        const s = String(url);
        if (s.includes('/api/site/content/')) {
          return new Response(JSON.stringify({ items: [] }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        if (s.includes('/api/media')) {
          return new Response(JSON.stringify({ assets: [] }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        return new Response(JSON.stringify({ draft: baseDraft }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }),
    );
  }

  function setViewportWidth(width: number) {
    Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: width });
  }

  async function renderEditorAt(width: number) {
    setViewportWidth(width);
    stubEditorFetch();
    render(
      <ToastProvider>
        <TextAnalysisEditor
          draft={baseDraft}
          currentUser={publisher}
          onBack={vi.fn()}
          onDraftUpdated={vi.fn()}
        />
      </ToastProvider>,
    );
    await screen.findByRole('textbox', { name: 'Editor rico do conteúdo' }, { timeout: 5000 });
  }

  it('U2 — Preview inicia ligado em ≥1024px e desligado em <1024px', async () => {
    await renderEditorAt(1024);
    const toggleWide = screen.getByTestId('toggle-split-preview');
    expect(toggleWide).toHaveAttribute('aria-pressed', 'true');
    expect(toggleWide).toHaveAccessibleName('Preview');
    expect(toggleWide).toHaveAttribute('title', 'Ocultar pré-visualização');
    expect(await screen.findByTestId('editor-preview-column')).toBeInTheDocument();

    cleanup();
    await renderEditorAt(800);
    const toggleNarrow = screen.getByTestId('toggle-split-preview');
    expect(toggleNarrow).toHaveAttribute('aria-pressed', 'false');
    expect(toggleNarrow).toHaveAttribute('title', 'Mostrar pré-visualização');
    expect(screen.queryByTestId('editor-preview-column')).not.toBeInTheDocument();
  });

  it('U2 — alternar Preview preserva o texto editado e o rodapé de contagem segue visível (U3)', async () => {
    await renderEditorAt(1280);
    const editor = screen.getByRole('textbox', { name: 'Editor rico do conteúdo' }) as HTMLElement;
    const bodyTextBefore = editor.textContent ?? '';
    expect(bodyTextBefore.length).toBeGreaterThan(0);

    const counterBefore = screen.getByTestId('editor-text-counter').textContent ?? '';
    // R8 — o rodapé conta o texto limpo (sem tags/imports) e formata "· " no padrão U3.
    expect(counterBefore).toMatch(/^\d+ palavras? · \d+ caracteres? · ~\d+ min de leitura$/);
    expect(counterBefore).not.toContain('<');
    expect(counterBefore).not.toContain('import');

    // Desliga o Preview: a coluna some, o editor e o texto continuam intactos.
    fireEvent.click(screen.getByTestId('toggle-split-preview'));
    expect(screen.getByTestId('toggle-split-preview')).toHaveAttribute('aria-pressed', 'false');
    expect(screen.queryByTestId('editor-preview-column')).not.toBeInTheDocument();
    expect(
      screen.getByRole('textbox', { name: 'Editor rico do conteúdo' }).textContent ?? '',
    ).toBe(bodyTextBefore);
    expect(screen.getByTestId('editor-text-counter')).toHaveTextContent(counterBefore);

    // Religa: a coluna volta e o rodapé continua no lugar.
    fireEvent.click(screen.getByTestId('toggle-split-preview'));
    expect(screen.getByTestId('toggle-split-preview')).toHaveAttribute('aria-pressed', 'true');
    expect(await screen.findByTestId('editor-preview-column')).toBeInTheDocument();
    expect(screen.getByTestId('editor-text-counter')).toHaveTextContent(counterBefore);
  });

  it('selo de validação: "Pronto para revisão · Direitos autorais confirmados" substitui "Schema Válido"', async () => {
    await renderEditorAt(1024);
    // Marca a confirmação de direitos autorais (checkbox do painel de metadados).
    fireEvent.click(screen.getByRole('tab', { name: /Ficha & Metadados/i }));
    fireEvent.click(screen.getByRole('checkbox'));
    await waitFor(() =>
      expect(screen.getByTestId('zod-schema-pill')).toHaveTextContent(
        'Pronto para revisão · Direitos autorais confirmados',
      ),
    );
    expect(screen.getByTestId('zod-schema-pill')).not.toHaveTextContent('Schema Válido');
  });
});
