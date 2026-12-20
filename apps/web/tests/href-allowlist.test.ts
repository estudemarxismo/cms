/**
 * Allowlist de esquema dos hrefs na **UI do Webmaster** (achado W3 do review
 * `docs/reviews/webmaster-endpoints-review.md`, card `t_79fcfaea`).
 *
 * O espelho do cliente (`lib/navigation-editor.ts`, `lib/footer-editor.ts`,
 * `lib/faq-editor.ts`) usava o mesmo `isExternalHref` permissivo do backend e
 * dava `javascript:`/`data:` como "válido" na pré-visualização — o editor
 * deixava salvar e só o PR do site (ou nada) barrava. Estes casos travam a
 * política nos três editores e na função de classificação compartilhada.
 */
import { describe, expect, it } from 'vitest';
import {
  buildPreviewTree,
  classifyHref,
  isAllowedHref,
  isExternalHref,
  validatePreviewTree,
  type NavigationItemDto,
} from '../src/lib/navigation-editor.js';
import {
  DEFAULT_FOOTER_TEXTS,
  buildFooterPreview,
  validateFooterPreview,
} from '../src/lib/footer-editor.js';
import { buildFaqPreview, validateFaqPreview } from '../src/lib/faq-editor.js';

/** Fábrica de itens de `navigation_items` para as pré-visualizações. */
function item(
  partial: Partial<NavigationItemDto> & { id: string; label: string },
): NavigationItemDto {
  return {
    menuId: 'm1',
    parentId: null,
    itemKind: 'link',
    href: '/',
    isExternal: false,
    openInNewTab: false,
    position: 0,
    isVisible: true,
    workflowStatus: 'draft',
    ...partial,
  };
}

describe('classifyHref (espelho do cliente)', () => {
  it('aceita só https, http, mailto, tel, caminho interno e âncora', () => {
    for (const href of [
      'https://www.marxists.org/',
      'HTTPS://WWW.MARXISTS.ORG/',
      'http://localhost:4321/',
      'mailto:contato@estudemarxismo.com.br',
      'tel:+5511999999999',
      '/sobre/',
      '#conteudo',
    ]) {
      expect(classifyHref(href), href).not.toBeNull();
      expect(isAllowedHref(href), href).toBe(true);
    }
  });

  it('recusa javascript, data, protocol-relative e o bypass por caractere de controle', () => {
    for (const href of [
      'javascript:alert(1)',
      'JaVaScRiPt:alert(1)',
      'data:text/html,<script>alert(1)</script>',
      'vbscript:msgbox(1)',
      'java\tscript:alert(1)',
      'java\nscript:alert(1)',
      '//evil.example/x',
      'foo/bar',
      '',
      '#',
    ]) {
      expect(classifyHref(href), href).toBeNull();
      expect(isAllowedHref(href), href).toBe(false);
      expect(isExternalHref(href), href).toBe(false);
    }
  });
});

describe('validação do Cabeçalho', () => {
  it('acusa href fora da allowlist em item, subitem e CTA', () => {
    const tree = buildPreviewTree([
      item({ id: 'a', label: 'Clique', href: 'javascript:alert(1)' }),
      item({ id: 'g', label: 'Conteúdos', href: '/textos/', itemKind: 'group', position: 1 }),
      item({
        id: 'g1',
        label: 'Sub',
        href: 'data:text/html,<script>alert(1)</script>',
        parentId: 'g',
      }),
      item({ id: 'cta', label: 'Comece aqui', href: 'vbscript:msgbox(1)', itemKind: 'cta', position: 2 }),
    ]);

    const blocked = validatePreviewTree(tree).filter((i) => i.message.includes('não é permitido'));
    expect(blocked).toHaveLength(3);
    expect(blocked.map((i) => i.path)).toEqual(['cta', '0', '1.0']);
    expect(blocked[1].message).toContain('javascript:');
    expect(blocked[0].message).toContain('vbscript:');
  });

  it('aceita https, mailto, tel, rota interna e âncora', () => {
    const tree = buildPreviewTree([
      item({ id: 'a', label: 'MIA', href: 'https://www.marxists.org/' }),
      item({ id: 'b', label: 'E-mail', href: 'mailto:contato@estudemarxismo.com.br', position: 1 }),
      item({ id: 'c', label: 'Telefone', href: 'tel:+5511999999999', position: 2 }),
      item({ id: 'd', label: 'Sobre', href: '/sobre/', position: 3 }),
      item({ id: 'e', label: 'Atalho', href: '#conteudo', position: 4 }),
      item({ id: 'cta', label: 'Comece aqui', href: '/trilhas/', itemKind: 'cta', position: 5 }),
    ]);

    expect(validatePreviewTree(tree)).toEqual([]);
  });
});

describe('validação do Rodapé', () => {
  /** Coluna única com os links informados. */
  function preview(links: { id: string; label: string; href: string }[]) {
    return buildFooterPreview(
      [
        item({ id: 'g', label: 'Projeto' }),
        ...links.map((link, index) => item({ ...link, parentId: 'g', position: index })),
      ],
      DEFAULT_FOOTER_TEXTS,
    );
  }

  it('acusa href fora da allowlist nos links da coluna', () => {
    const issues = validateFooterPreview(
      preview([
        { id: 'l1', label: 'Clique', href: 'javascript:alert(1)' },
        { id: 'l2', label: 'Dados', href: 'data:text/html,<script>alert(1)</script>' },
      ]),
    );
    const blocked = issues.filter((i) => i.message.includes('não é permitido'));
    expect(blocked.map((i) => i.path)).toEqual([
      'groups.0.links.0.href',
      'groups.0.links.1.href',
    ]);
  });

  it('aceita https, mailto, tel, rota interna e âncora', () => {
    expect(
      validateFooterPreview(
        preview([
          { id: 'l1', label: 'MIA', href: 'https://www.marxists.org/' },
          { id: 'l2', label: 'E-mail', href: 'mailto:contato@estudemarxismo.com.br' },
          { id: 'l3', label: 'Telefone', href: 'tel:+5511999999999' },
          { id: 'l4', label: 'Sobre', href: '/sobre/' },
          { id: 'l5', label: 'Atalho', href: '#conteudo' },
        ]),
      ),
    ).toEqual([]);
  });
});

describe('validação do FAQ', () => {
  it('acusa linkHref fora da allowlist', () => {
    const groups = buildFaqPreview(
      [{ id: 'g1', slug: 'comecar', eyebrow: '01', title: 'Começo', position: 0, workflowStatus: 'draft' }],
      [
        {
          id: 'i1',
          groupId: 'g1',
          question: 'Como?',
          answer: 'Assim.',
          linkLabel: 'Clique',
          linkHref: 'javascript:alert(1)',
          position: 0,
          workflowStatus: 'draft',
        },
      ],
    );

    const issues = validateFaqPreview(groups);
    const blocked = issues.filter((i) => i.message.includes('não é permitido'));
    expect(blocked.map((i) => i.path)).toEqual(['groups.0.items.0.linkHref']);
  });

  it('aceita https, mailto, tel, rota interna e âncora', () => {
    const hrefs = [
      'https://www.marxists.org/',
      'mailto:contato@estudemarxismo.com.br',
      'tel:+5511999999999',
      '/sobre/',
      '#conteudo',
    ];
    const groups = buildFaqPreview(
      [{ id: 'g1', slug: 'comecar', eyebrow: '01', title: 'Começo', position: 0, workflowStatus: 'draft' }],
      hrefs.map((linkHref, index) => ({
        id: `i${index}`,
        groupId: 'g1',
        question: `Pergunta ${index}?`,
        answer: 'Resposta.',
        linkLabel: 'Abrir',
        linkHref,
        position: index,
        workflowStatus: 'draft',
      })),
    );

    expect(validateFaqPreview(groups)).toEqual([]);
  });
});
