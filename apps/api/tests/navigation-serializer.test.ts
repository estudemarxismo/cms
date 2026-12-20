import { describe, expect, it } from 'vitest';
import ts from 'typescript';
import {
  buildNavigationTree,
  serializeNavigationModule,
  validateNavigationTree,
  NAVIGATION_MODULE_PATH,
  type NavigationItemRow,
} from '../src/services/navigation-serializer.js';
import { STATIC_SITE_ROUTES } from '../src/services/site-routes.js';

/** Fábrica de linhas de `navigation_items` para os testes. */
function row(partial: Partial<NavigationItemRow> & { id: string; label: string }): NavigationItemRow {
  return {
    parentId: null,
    itemKind: 'link',
    href: null,
    isExternal: false,
    position: 0,
    isVisible: true,
    ...partial,
  };
}

describe('Issue #12 — serializador de navegação: árvore', () => {
  it('monta a árvore por position, com submenus e o CTA separado', () => {
    const tree = buildNavigationTree([
      row({ id: 'a', label: 'Sobre', href: '/sobre/', position: 2 }),
      row({ id: 'h', label: 'Início', href: '/', position: 0 }),
      row({ id: 'c', label: 'Conteúdos', href: '/textos/', position: 1, itemKind: 'group' }),
      row({ id: 'c1', label: 'Autores', href: '/textos/autores/', parentId: 'c', position: 0 }),
      row({ id: 'cta', label: 'Comece aqui', href: '/trilhas/', itemKind: 'cta', position: 3 }),
      row({ id: 'hidden', label: 'Oculto', href: '/x/', isVisible: false }),
    ]);

    expect(tree.items.map((i) => i.label)).toEqual(['Início', 'Conteúdos', 'Sobre']);
    expect(tree.items[1].children.map((c) => c.label)).toEqual(['Autores']);
    expect(tree.cta?.label).toBe('Comece aqui');
    expect(tree.items.every((i) => i.id !== 'hidden')).toBe(true);
  });
});

describe('Issue #12 — serializador de navegação: validação', () => {
  it('acusa link interno inválido, CTA ausente e item sem rótulo', () => {
    const tree = buildNavigationTree([
      row({ id: 'a', label: 'Inexistente', href: '/pagina-que-nao-existe/' }),
      row({ id: 'b', label: '', href: '/sobre/' }),
    ]);
    const errors = validateNavigationTree(tree);
    const messages = errors.map((e) => e.message).join(' | ');
    expect(messages).toContain('não corresponde a nenhuma rota');
    expect(errors.some((e) => e.path === 'cta')).toBe(true);
    expect(messages).toContain('sem rótulo');
  });

  it('aceita link externo e rota dinâmica válida', () => {
    const tree = buildNavigationTree([
      row({ id: 'a', label: 'MIA', href: 'https://www.marxists.org', isExternal: true }),
      row({ id: 'b', label: 'Estudo', href: '/estudo/o-capital/' }),
      row({ id: 'cta', label: 'Comece aqui', href: '/trilhas/#diagnostico', itemKind: 'cta' }),
    ]);
    expect(validateNavigationTree(tree)).toEqual([]);
  });

  it('bloqueia submenu com dois níveis', () => {
    const tree = buildNavigationTree([
      row({ id: 'a', label: 'A', href: '/textos/', itemKind: 'group' }),
      row({ id: 'b', label: 'B', href: '/textos/autores/', parentId: 'a', itemKind: 'group' }),
      row({ id: 'c', label: 'C', href: '/sobre/', parentId: 'b' }),
      row({ id: 'cta', label: 'CTA', href: '/', itemKind: 'cta' }),
    ]);
    const errors = validateNavigationTree(tree);
    expect(errors.some((e) => e.message.includes('apenas um nível de submenu'))).toBe(true);
  });
});

describe('Issue #12 — serializador de navegação: módulo gerado', () => {
  it('gera um módulo TypeScript sintaticamente válido com itens, submenu e CTA', () => {
    const tree = buildNavigationTree([
      row({ id: 'h', label: 'Início', href: '/', position: 0 }),
      row({ id: 'c', label: 'Conteúdos', href: '/textos/', position: 1, itemKind: 'group' }),
      row({ id: 'c1', label: 'Autores', href: '/textos/autores/', parentId: 'c' }),
      row({ id: 'cta', label: 'Por onde começar?', href: '/trilhas/#diagnostico', itemKind: 'cta', position: 2 }),
    ]);

    const source = serializeNavigationModule(tree);

    // Sintaxe TS válida (sem erros de parser).
    const file = ts.createSourceFile('navigation.ts', source, ts.ScriptTarget.Latest, true);
    const diagnostics = (file as unknown as { parseDiagnostics: ts.Diagnostic[] }).parseDiagnostics;
    expect(diagnostics.map((d) => d.messageText)).toEqual([]);

    // Contratos esperados pelo `SiteHeader`.
    expect(source).toContain('export interface NavItem');
    expect(source).toContain("label: 'Início', href: '/'");
    expect(source).toContain('children: [');
    expect(source).toContain("label: 'Autores', href: '/textos/autores/'");
    expect(source).toContain("export const START_CTA: NavItem = { label: 'Por onde começar?', href: '/trilhas/#diagnostico' };");
    expect(source).toContain('export function isCurrent');
  });

  it('é determinístico (mesma árvore → mesmo arquivo)', () => {
    const rows = [row({ id: 'h', label: 'Início', href: '/', position: 0 }), row({ id: 'cta', label: 'CTA', href: '/sobre/', itemKind: 'cta' })];
    expect(serializeNavigationModule(buildNavigationTree(rows))).toBe(
      serializeNavigationModule(buildNavigationTree(rows)),
    );
    expect(NAVIGATION_MODULE_PATH).toBe('src/data/navigation.ts');
  });
});

describe('Issue #12 — espelho de rotas do site (anti-drift)', () => {
  it('o registro de rotas estáticas tem os caminhos canônicos esperados', () => {
    for (const route of ['/', '/textos/', '/textos/autores/', '/linha-do-tempo/', '/sobre/', '/trilhas/']) {
      expect(STATIC_SITE_ROUTES).toContain(route);
    }
    // `/rss.xml` entrou pela #13 (link "Feed RSS" do rodapé é uma rota de build
    // pública, validada como interna mas sem barra final).
    expect(STATIC_SITE_ROUTES).toHaveLength(23);
    expect(STATIC_SITE_ROUTES).toContain('/rss.xml');
  });
});

describe('achado W3 — allowlist de esquema nos hrefs do cabeçalho', () => {
  it('recusa javascript: e data: no item, no subitem e no CTA', () => {
    const tree = buildNavigationTree([
      row({ id: 'a', label: 'Clique', href: 'javascript:alert(1)' }),
      row({ id: 'g', label: 'Conteúdos', href: '/textos/', itemKind: 'group' }),
      row({
        id: 'g1',
        label: 'Sub',
        href: 'data:text/html,<script>alert(1)</script>',
        parentId: 'g',
      }),
      row({ id: 'cta', label: 'Comece aqui', href: 'vbscript:msgbox(1)', itemKind: 'cta' }),
    ]);

    const errors = validateNavigationTree(tree);
    const blocked = errors.filter((e) => e.message.includes('não é permitido'));
    expect(blocked).toHaveLength(3);
    expect(blocked.map((e) => e.path)).toEqual(['cta', '0', '1.0']);
    expect(blocked[1].message).toContain('javascript:');
    expect(blocked[2].message).toContain('data:text/html');
  });

  it('aceita https, mailto, tel, rota interna e âncora', () => {
    const tree = buildNavigationTree([
      row({ id: 'a', label: 'MIA', href: 'https://www.marxists.org/' }),
      row({ id: 'b', label: 'E-mail', href: 'mailto:contato@estudemarxismo.com.br' }),
      row({ id: 'c', label: 'Telefone', href: 'tel:+5511999999999' }),
      row({ id: 'd', label: 'Sobre', href: '/sobre/' }),
      row({ id: 'e', label: 'Atalho', href: '#conteudo' }),
      row({ id: 'cta', label: 'Comece aqui', href: '/trilhas/', itemKind: 'cta' }),
    ]);

    expect(validateNavigationTree(tree)).toEqual([]);
  });
});
