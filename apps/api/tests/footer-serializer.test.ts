import { describe, expect, it } from 'vitest';
import {
  buildFooterStructure,
  serializeFooterModule,
  validateFooterStructure,
  DEFAULT_FOOTER_TEXTS,
  FOOTER_LICENSE_LINKS,
  FOOTER_MODULE_PATH,
  MAX_FOOTER_GROUPS,
  type FooterItemRow,
} from '../src/services/footer-serializer.js';

/**
 * Issue #13 — serializador do rodapé (`footer.ts`) do repositório `site`.
 *
 * Trava: (a) agrupamento/ordem/ocultação, (b) as regras de validação (links
 * internos contra o registro de rotas, colunas vazias, textos obrigatórios) e
 * (c) o determinismo do módulo gerado.
 */

function row(partial: Partial<FooterItemRow> & { id: string; label: string }): FooterItemRow {
  return {
    parentId: null,
    itemKind: 'group',
    href: null,
    isExternal: false,
    position: 0,
    isVisible: true,
    ...partial,
  };
}

const BASE_ROWS: FooterItemRow[] = [
  row({ id: 'estudar', label: 'Estudar', position: 0 }),
  row({ id: 'e1', parentId: 'estudar', itemKind: 'link', label: 'Início', href: '/', position: 0 }),
  row({
    id: 'e2',
    parentId: 'estudar',
    itemKind: 'link',
    label: 'Trilhas de estudo',
    href: '/trilhas/',
    position: 1,
  }),
  row({ id: 'projeto', label: 'Projeto', position: 1 }),
  row({
    id: 'p1',
    parentId: 'projeto',
    itemKind: 'link',
    label: 'Feed RSS',
    href: '/rss.xml',
    position: 0,
  }),
  row({
    id: 'p2',
    parentId: 'projeto',
    itemKind: 'link',
    label: 'Sobre',
    href: '/sobre/',
    position: 1,
  }),
];

const build = (rows: FooterItemRow[] = BASE_ROWS) =>
  buildFooterStructure(rows, { ...DEFAULT_FOOTER_TEXTS });

describe('Issue #13 — agrupamento das colunas do rodapé', () => {
  it('agrupa links nos grupos e mantém a ordem por position', () => {
    const structure = build();
    expect(structure.groups.map((g) => g.title)).toEqual(['Estudar', 'Projeto']);
    expect(structure.groups[0].links.map((l) => l.label)).toEqual(['Início', 'Trilhas de estudo']);
    expect(structure.groups[1].links.map((l) => l.href)).toEqual(['/rss.xml', '/sobre/']);
  });

  it('descarta itens ocultos e grupos sem nenhum item visível', () => {
    const rows = [
      ...BASE_ROWS,
      row({ id: 'oculto', label: 'Oculto', position: 2, isVisible: false }),
      row({
        id: 'o1',
        parentId: 'oculto',
        itemKind: 'link',
        label: 'Não aparece',
        href: '/sobre/',
        isVisible: false,
      }),
    ];
    const structure = build(rows);
    expect(structure.groups.map((g) => g.title)).toEqual(['Estudar', 'Projeto']);
    expect(JSON.stringify(structure.groups)).not.toContain('Oculto');
    expect(JSON.stringify(structure.groups)).not.toContain('Não aparece');
  });

  it('aclara os textos recebidos', () => {
    const structure = buildFooterStructure(BASE_ROWS, {
      ...DEFAULT_FOOTER_TEXTS,
      institutional: 'Texto novo',
    });
    expect(structure.texts.institutional).toBe('Texto novo');
    expect(structure.texts.privacyNotice).toBe(DEFAULT_FOOTER_TEXTS.privacyNotice);
  });
});

describe('Issue #13 — validação do rodapé', () => {
  it('aceita a estrutura semeada (links internos válidos, inclusive /rss.xml)', () => {
    expect(validateFooterStructure(build())).toEqual([]);
  });

  it('recusa link interno que não existe no portal', () => {
    const rows = BASE_ROWS.map((r) =>
      r.id === 'p2' ? { ...r, href: '/rota-inexistente/' } : r,
    );
    const errors = validateFooterStructure(build(rows));
    expect(errors.some((e) => e.message.includes('não corresponde a nenhuma rota'))).toBe(true);
    expect(errors.some((e) => e.path === 'groups.1.links.1.href')).toBe(true);
  });

  it('recusa link sem destino e rótulo vazio', () => {
    const rows = [
      ...BASE_ROWS.map((r) => (r.id === 'p2' ? { ...r, href: '' } : r)),
      row({ id: 'p3', parentId: 'projeto', itemKind: 'link', label: '', href: '/faq/', position: 2 }),
    ];
    const errors = validateFooterStructure(build(rows));
    expect(errors.some((e) => e.message.includes('não tem destino'))).toBe(true);
    expect(errors.some((e) => e.message.includes('sem rótulo'))).toBe(true);
  });

  it('recusa coluna sem links, título duplicado e rodapé vazio', () => {
    const semLinks = build([
      ...BASE_ROWS,
      row({ id: 'vazio', label: 'Vazia', position: 2 }),
    ]);
    expect(validateFooterStructure(semLinks).some((e) => e.message.includes('pelo menos um link'))).toBe(
      true,
    );

    const duplicado = build([
      ...BASE_ROWS,
      row({ id: 'dup', label: 'Projeto', position: 2 }),
      row({ id: 'd1', parentId: 'dup', itemKind: 'link', label: 'Sobre', href: '/sobre/', position: 0 }),
    ]);
    expect(validateFooterStructure(duplicado).some((e) => e.message.includes('duplicada'))).toBe(true);

    expect(validateFooterStructure(build([])).some((e) => e.path === 'groups')).toBe(true);
  });

  it('recusa mais colunas que o teto', () => {
    const rows: FooterItemRow[] = [];
    for (let i = 0; i <= MAX_FOOTER_GROUPS; i += 1) {
      rows.push(row({ id: `g${i}`, label: `Grupo ${i}`, position: i }));
      rows.push(row({ id: `g${i}-l`, parentId: `g${i}`, itemKind: 'link', label: 'Ín', href: '/', position: 0 }));
    }
    expect(validateFooterStructure(build(rows)).some((e) => e.message.includes('máximo'))).toBe(true);
  });

  it('recusa texto obrigatório vazio', () => {
    const structure = build();
    structure.texts.copyrightLead = '   ';
    const errors = validateFooterStructure(structure);
    expect(errors.some((e) => e.path === 'texts.copyrightLead')).toBe(true);
  });
});

describe('Issue #13 — serialização de footer.ts', () => {
  it('é determinística e gera os blocos consumidos pelo SiteFooter', () => {
    const a = serializeFooterModule(build());
    const b = serializeFooterModule(build());
    expect(a).toBe(b);
    expect(a).toContain('export interface FooterGroup');
    expect(a).toContain('export const FOOTER_GROUPS: readonly FooterGroup[] = [');
    expect(a).toContain("title: 'Estudar',");
    expect(a).toContain("{ label: 'Feed RSS', href: '/rss.xml' },");
    expect(a).toContain('export const FOOTER_TEXTS: FooterTexts = {');
    expect(a).toContain(`institutional: '${DEFAULT_FOOTER_TEXTS.institutional}',`);
    expect(a).toContain(`archive: '${FOOTER_LICENSE_LINKS.archive}',`);
    expect(a.endsWith('} as const;\n')).toBe(true);
  });

  it('escapa aspas simples nos textos e rótulos', () => {
    const structure = buildFooterStructure(
      [
        row({ id: 'g', label: "Coluna d'água" }),
        row({ id: 'l', parentId: 'g', itemKind: 'link', label: "Link d'água", href: '/' }),
      ],
      { ...DEFAULT_FOOTER_TEXTS, copyrightMiddle: "sob licença d'água" },
    );
    const out = serializeFooterModule(structure);
    expect(out).toContain("title: 'Coluna d\\'água',");
    expect(out).toContain("copyrightMiddle: 'sob licença d\\'água',");
  });

  it('aponta para o caminho canônico do módulo no repo site', () => {
    expect(FOOTER_MODULE_PATH).toBe('src/data/footer.ts');
  });
});

describe('achado W3 — allowlist de esquema nos hrefs do rodapé', () => {
  /** Monta uma coluna única com os links informados. */
  function withLinks(links: { id: string; label: string; href: string }[]) {
    return buildFooterStructure(
      [
        row({ id: 'projeto', label: 'Projeto' }),
        ...links.map((link, index) =>
          row({ ...link, parentId: 'projeto', itemKind: 'link', position: index }),
        ),
      ],
      DEFAULT_FOOTER_TEXTS,
    );
  }

  it('recusa javascript:, data: e o bypass por caractere de controle', () => {
    const structure = withLinks([
      { id: 'p1', label: 'Clique', href: 'javascript:alert(1)' },
      { id: 'p2', label: 'Dados', href: 'data:text/html,<script>alert(1)</script>' },
      { id: 'p3', label: 'Controle', href: 'java\tscript:alert(1)' },
    ]);

    const blocked = validateFooterStructure(structure).filter((e) =>
      e.message.includes('não é permitido'),
    );
    expect(blocked.map((e) => e.path)).toEqual([
      'groups.0.links.0.href',
      'groups.0.links.1.href',
      'groups.0.links.2.href',
    ]);
    expect(blocked[0].message).toContain('javascript:');
  });

  it('aceita https, mailto, tel, rota interna e âncora', () => {
    const structure = withLinks([
      { id: 'p1', label: 'MIA', href: 'https://www.marxists.org/' },
      { id: 'p2', label: 'E-mail', href: 'mailto:contato@estudemarxismo.com.br' },
      { id: 'p3', label: 'Telefone', href: 'tel:+5511999999999' },
      { id: 'p4', label: 'Sobre', href: '/sobre/' },
      { id: 'p5', label: 'Atalho', href: '#conteudo' },
    ]);

    expect(validateFooterStructure(structure)).toEqual([]);
  });
});
