import { generateUuidV7 } from '../uuid.js';
import type { MigrationDefinition } from './types.js';

/**
 * Migração 0012 (Issue #13 / Fase 3.2) — semeia a estrutura do **rodapé** do CMS
 * com o conteúdo vigente do `src/components/SiteFooter.astro`:
 *
 * - itens do menu `footer_columns` (`navigation_menus.code` semeado na 0002):
 *   colunas = itens de topo (`item_kind = 'group'`), links = filhos;
 * - textos institucionais/licença/avisos em `site_settings` (grupo `footer_legal`,
 *   exceto o institucional, que reusa `brand.tagline` já semeado).
 *
 * Sem isso o editor de Rodapé começaria vazio e a primeira publicação apagaria as
 * colunas do site. Idempotente: só insere quando o menu ainda não tem itens
 * (nenhuma coluna) e usa `INSERT OR IGNORE` para as chaves de `site_settings`.
 *
 * Puramente **aditivo** do ponto de vista de contrato — nenhuma coluna/tabela nova.
 */

/** Colunas do rodapé vigentes (título + links na ordem exibida pelo site). */
const FOOTER_SEED_COLUMNS = [
  {
    title: 'Estudar',
    links: [
      { label: 'Início', href: '/' },
      { label: 'Acervo de textos', href: '/textos/' },
      { label: 'Guias, dossiês e perfis', href: '/analises/' },
      { label: 'Trilhas de estudo', href: '/trilhas/' },
      { label: 'Glossário crítico', href: '/glossario/' },
      { label: 'Linha do Tempo', href: '/linha-do-tempo/' },
      { label: 'Mapa do Conhecimento', href: '/mapa-do-conhecimento/' },
    ],
  },
  {
    title: 'Projeto',
    links: [
      { label: 'Sobre', href: '/sobre/' },
      { label: 'Apoie', href: '/apoie/' },
      { label: 'Guia do estudante', href: '/estudantes/' },
      { label: 'Perguntas frequentes (FAQ)', href: '/estudantes/faq/' },
      { label: 'Acessibilidade', href: '/acessibilidade/' },
      { label: 'Privacidade', href: '/privacidade/' },
      { label: 'Feed RSS', href: '/rss.xml' },
    ],
  },
] as const;

/** Textos do rodapé semeados (espelham `DEFAULT_FOOTER_TEXTS` do serializador). */
const FOOTER_SEED_SETTINGS = [
  {
    key: 'footer.copyright_lead',
    valueText: 'Estude Marxismo. Textos curados a partir do',
    description: 'Texto antes do link do Marxists Internet Archive no rodapé.',
  },
  {
    key: 'footer.copyright_middle',
    valueText: 'sob licença',
    description: 'Texto entre os dois links de licença do rodapé.',
  },
  {
    key: 'footer.archive_label',
    valueText: 'Marxists Internet Archive',
    description: 'Rótulo do link do acervo Marxists Internet Archive no rodapé.',
  },
  {
    key: 'footer.license_label',
    valueText: 'CC BY-SA 4.0',
    description: 'Rótulo do link da licença Creative Commons do rodapé.',
  },
  {
    key: 'footer.contribute_label',
    valueText: 'Sugerir melhoria / contribuir (GitHub)',
    description: 'Rótulo do link de contribuição (issues do GitHub) no rodapé.',
  },
] as const;

/** Migração 0012: seed da estrutura do rodapé (menu `footer_columns` + textos). */
export const migration0012FooterStructureSeed: MigrationDefinition = {
  version: '0012',
  name: 'footer_structure_seed',
  source: 'INSERT footer_columns navigation_items + footer_legal site_settings (issue #13)',
  legacySource: 'footer_structure_seed_v1_2026_12_19',
  up(sqlite) {
    const menuRow = sqlite
      .prepare('SELECT id FROM navigation_menus WHERE code = ?')
      .get('footer_columns') as { id: string } | undefined;
    if (!menuRow) return;

    const existingItems = sqlite
      .prepare('SELECT COUNT(*) AS total FROM navigation_items WHERE menu_id = ?')
      .get(menuRow.id) as { total: number };
    if (existingItems.total > 0) return;

    const now = new Date().toISOString();
    const insertItem = sqlite.prepare(
      `INSERT INTO navigation_items (
        id, menu_id, parent_id, item_kind, label, href, is_external, open_in_new_tab,
        position, is_visible, workflow_status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, 0, 0, ?, 1, 'draft', ?, ?)`,
    );
    const insertSetting = sqlite.prepare(
      `INSERT OR IGNORE INTO site_settings (
        key, group_code, value_type, value_text, description, workflow_status, updated_at
      ) VALUES (?, 'footer_legal', 'text', ?, ?, 'draft', ?)`,
    );

    FOOTER_SEED_COLUMNS.forEach((column, columnIndex) => {
      const groupId = generateUuidV7();
      insertItem.run(groupId, menuRow.id, null, 'group', column.title, null, columnIndex, now, now);
      column.links.forEach((link, linkIndex) => {
        insertItem.run(
          generateUuidV7(),
          menuRow.id,
          groupId,
          'link',
          link.label,
          link.href,
          linkIndex,
          now,
          now,
        );
      });
    });

    for (const setting of FOOTER_SEED_SETTINGS) {
      insertSetting.run(setting.key, setting.valueText, setting.description, now);
    }
  },
};
