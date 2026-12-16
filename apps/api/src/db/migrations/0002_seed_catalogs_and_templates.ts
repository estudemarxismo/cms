import { ALLOWED_MEDIA_EXTENSIONS, MEDIA_LIMITS_BYTES } from '@estudemarxismo/shared';
import { generateUuidV7 } from '../uuid.js';
import type { MigrationDefinition } from './types.js';

const SEED_VERSION_SIGNATURE = 'seed_catalogs_templates_v1_2026_12_15';

const INITIAL_CATEGORIES = [
  {
    slug: 'materialismo-historico',
    code: '01',
    title: 'Materialismo Histórico',
    shortTitle: 'Materialismo',
    cssToken: 'materialismo',
    colorHex: '#8E1B2B',
    description: 'Como as condições materiais de vida moldam a sociedade, a política e as ideias.',
    position: 1,
  },
  {
    slug: 'economia-politica',
    code: '02',
    title: 'Economia Política',
    shortTitle: 'Economia',
    cssToken: 'economia',
    colorHex: '#1B4D8E',
    description: 'A crítica da economia política: mercadoria, valor, capital e crise.',
    position: 2,
  },
  {
    slug: 'filosofia-dialetica',
    code: '03',
    title: 'Filosofia & Dialética',
    shortTitle: 'Dialética',
    cssToken: 'filosofia',
    colorHex: '#B37A00',
    description: 'Da dialética hegeliana ao materialismo dialético: método e visão de mundo.',
    position: 3,
  },
  {
    slug: 'historia-movimentos',
    code: '04',
    title: 'História & Movimentos',
    shortTitle: 'História',
    cssToken: 'historia',
    colorHex: '#1F6A4A',
    description: 'Comuna, Internacionais, revoluções e experiências do movimento operário.',
    position: 4,
  },
  {
    slug: 'teoria-critica',
    code: '05',
    title: 'Teoria Crítica',
    shortTitle: 'Crítica',
    cssToken: 'teoria',
    colorHex: '#5A3278',
    description: 'Ideologia, cultura, hegemonia e as releituras do marxismo no século XX.',
    position: 5,
  },
  {
    slug: 'questao-nacional-colonial',
    code: '06',
    title: 'Questão Nacional & Colonial',
    shortTitle: 'Colonial',
    cssToken: 'nacional',
    colorHex: '#A34317',
    description: 'Imperialismo, colonialismo, dependência e o marxismo no Brasil e no Sul Global.',
    position: 6,
  },
] as const;

const INITIAL_CONTENT_TEMPLATES = [
  {
    code: 'classic-reading',
    contentType: 'textos',
    name: 'Leitura Clássica Padrão',
    description: 'Layout de leitura editorial com notas, glossário interativo e barra de progresso.',
    astroComponentKey: 'ClassicReadingLayout',
    isDefault: 1,
  },
  {
    code: 'classic-parallel',
    contentType: 'textos',
    name: 'Leitura Bilíngue (Com Original)',
    description: 'Layout para clássicos com alternância de trechos no idioma original (<TextoParalelo>).',
    astroComponentKey: 'ParallelBilingualLayout',
    isDefault: 0,
  },
  {
    code: 'analysis-essay',
    contentType: 'analises',
    name: 'Análise / Guia Padrão',
    description: 'Layout editorial para guias, ensaios e perfis biográficos.',
    astroComponentKey: 'AnalysisEssayLayout',
    isDefault: 1,
  },
  {
    code: 'analysis-dossier',
    contentType: 'analises',
    name: 'Dossiê Temático',
    description: 'Layout expandido para dossiês contemporâneos com destaques visuais.',
    astroComponentKey: 'AnalysisDossierLayout',
    isDefault: 0,
  },
  {
    code: 'glossary-verbete',
    contentType: 'glossario',
    name: 'Verbete de Glossário',
    description: 'Layout com definição curta, desenvolvimento conceitual e conexões no grafo.',
    astroComponentKey: 'GlossaryEntryLayout',
    isDefault: 1,
  },
  {
    code: 'track-guided',
    contentType: 'trilhas',
    name: 'Trilha Guiada com Quiz',
    description: 'Layout sequencial de etapas, perguntas de reflexão e verificação rápida.',
    astroComponentKey: 'TrackGuidedQuizLayout',
    isDefault: 1,
  },
  {
    code: 'timeline-milestone',
    contentType: 'timeline',
    name: 'Marco da Linha do Tempo',
    description: 'Layout cronológico com suporte opcional ao explorador visual ISOTYPE.',
    astroComponentKey: 'TimelineMilestoneLayout',
    isDefault: 1,
  },
] as const;

const INITIAL_PAGE_TEMPLATES = [
  {
    code: 'institutional-prose',
    name: 'Página Institucional (Prosa)',
    description: 'Layout limpo para páginas institucionais como /sobre/, /acessibilidade/ e /privacidade/.',
    astroComponentKey: 'InstitutionalProsePage',
    isDefault: 1,
    slots: [
      { slotKey: 'hero', label: 'Cabeçalho / Destaque', allowedBlockKind: 'rich_text', isRequired: 0, maxBlocks: 1, position: 1 },
      { slotKey: 'main_body', label: 'Conteúdo Principal', allowedBlockKind: 'rich_text', isRequired: 1, maxBlocks: null, position: 2 },
      { slotKey: 'cta_footer', label: 'Chamada Final (CTA)', allowedBlockKind: 'cta', isRequired: 0, maxBlocks: 1, position: 3 },
    ],
  },
  {
    code: 'support-campaign',
    name: 'Página de Apoio / Campanha',
    description: 'Layout voltado a páginas de apoio e colaboração (ex.: /apoie/) com cards e FAQ.',
    astroComponentKey: 'SupportCampaignPage',
    isDefault: 0,
    slots: [
      { slotKey: 'hero', label: 'Apresentação da Campanha', allowedBlockKind: 'rich_text', isRequired: 1, maxBlocks: 1, position: 1 },
      { slotKey: 'support_cards', label: 'Cards de Apoio', allowedBlockKind: 'card_grid', isRequired: 0, maxBlocks: 4, position: 2 },
      { slotKey: 'main_body', label: 'Transparência e Detalhes', allowedBlockKind: 'rich_text', isRequired: 0, maxBlocks: null, position: 3 },
      { slotKey: 'faq_callout', label: 'Bloco de Dúvidas Frequentes', allowedBlockKind: 'faq_embed', isRequired: 0, maxBlocks: 1, position: 4 },
    ],
  },
  {
    code: 'landing-modular',
    name: 'Landing Page Modular',
    description: 'Layout flexível com hero, grade de cards, mídia e chamadas para ação.',
    astroComponentKey: 'LandingModularPage',
    isDefault: 0,
    slots: [
      { slotKey: 'hero', label: 'Hero Principal', allowedBlockKind: 'rich_text', isRequired: 1, maxBlocks: 1, position: 1 },
      { slotKey: 'feature_grid', label: 'Grade de Destaques', allowedBlockKind: 'card_grid', isRequired: 0, maxBlocks: 6, position: 2 },
      { slotKey: 'media_showcase', label: 'Vitrine de Mídia', allowedBlockKind: 'media', isRequired: 0, maxBlocks: 3, position: 3 },
      { slotKey: 'cta_footer', label: 'CTA Final', allowedBlockKind: 'cta', isRequired: 0, maxBlocks: 1, position: 4 },
    ],
  },
  {
    code: 'webmaster-config',
    name: 'Área Estrutural do Webmaster',
    description: 'Template interno para rascunhos estruturais de cabeçalho, rodapé, menus, categorias e FAQ.',
    astroComponentKey: 'WebmasterConfigArea',
    isDefault: 0,
    slots: [
      { slotKey: 'config_body', label: 'Configuração Estrutural', allowedBlockKind: 'rich_text', isRequired: 0, maxBlocks: 1, position: 1 },
    ],
  },
] as const;

/**
 * Conteúdo (substância) da migração 0002, usado no checksum por conteúdo (#58).
 * Serializa os catálogos semeados a partir das constantes do módulo; os literais
 * embutidos em `up` são cobertos pelo próprio corpo da função no checksum.
 */
const SEED_CONTENT = JSON.stringify({
  signature: SEED_VERSION_SIGNATURE,
  categories: INITIAL_CATEGORIES,
  contentTemplates: INITIAL_CONTENT_TEMPLATES,
  pageTemplates: INITIAL_PAGE_TEMPLATES,
});

/** Migração 0002: semeia papéis, idiomas, licenças, fontes, categorias, MIME types, templates e menus. */
export const migration0002SeedCatalogsAndTemplates: MigrationDefinition = {
  version: '0002',
  name: 'seed_catalogs_roles_mime_types_and_templates',
  source: SEED_CONTENT,
  legacySource: SEED_VERSION_SIGNATURE,
  up(sqlite) {
    const now = new Date().toISOString();

    // 1. Papéis e Permissões (RBAC)
    const insertRole = sqlite.prepare(
      'INSERT OR IGNORE INTO roles (code, label, description, hierarchy_rank, created_at) VALUES (?, ?, ?, ?, ?)',
    );
    insertRole.run('escritor', 'Escritor', 'Cria e edita rascunhos próprios e envia para revisão.', 10, now);
    insertRole.run('revisor', 'Revisor', 'Revisa fila editorial, solicita ajustes, aprova e publica conteúdos.', 20, now);
    insertRole.run('webmaster', 'Webmaster', 'Acesso completo ao CMS, páginas, templates, estrutura do site e usuários.', 30, now);

    const insertPerm = sqlite.prepare(
      'INSERT OR IGNORE INTO role_permissions (role_code, permission_code) VALUES (?, ?)',
    );
    for (const [role, perms] of [
      ['escritor', ['draft.write']],
      ['revisor', ['draft.write', 'review.perform', 'content.publish']],
      [
        'webmaster',
        [
          'draft.write',
          'review.perform',
          'content.publish',
          'pages.manage',
          'webmaster.manage',
          'users.manage',
          'backups.manage',
        ],
      ],
    ] as const) {
      for (const perm of perms) {
        insertPerm.run(role, perm);
      }
    }

    // 2. Idiomas
    const insertLang = sqlite.prepare(
      'INSERT OR IGNORE INTO languages (code, name, is_default, is_active) VALUES (?, ?, ?, ?)',
    );
    insertLang.run('pt-br', 'Português (Brasil)', 1, 1);
    insertLang.run('es', 'Español', 0, 1);
    insertLang.run('en', 'English', 0, 1);

    // 3. Licenças
    const insertLic = sqlite.prepare(
      'INSERT OR IGNORE INTO licenses (code, display_name, spdx_id, url, is_active) VALUES (?, ?, ?, ?, ?)',
    );
    insertLic.run('Dominio Publico', 'Domínio Público', 'CC0-1.0', null, 1);
    insertLic.run(
      'CC BY-SA 4.0',
      'Creative Commons Atribuição-CompartilhaIgual 4.0 Internacional',
      'CC-BY-SA-4.0',
      'https://creativecommons.org/licenses/by-sa/4.0/deed.pt-br',
      1,
    );

    // 4. Fontes Canônicas (Proveniência)
    const insertSource = sqlite.prepare(
      'INSERT OR IGNORE INTO sources (id, slug, name, base_url, requires_entry_url, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    );
    insertSource.run(
      generateUuidV7(),
      'editorial-proprio',
      'Redação Estude Marxismo',
      'https://estudemarxismo.com.br/',
      0,
      now,
      now,
    );
    insertSource.run(
      generateUuidV7(),
      'mia',
      'Marxists Internet Archive',
      'https://www.marxists.org/',
      1,
      now,
      now,
    );

    // 5. Categorias do Atlas Dialético
    const insertCat = sqlite.prepare(
      'INSERT OR IGNORE INTO categories (id, slug, code, title, short_title, css_token, color_hex, description, position, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    );
    for (const cat of INITIAL_CATEGORIES) {
      insertCat.run(
        generateUuidV7(),
        cat.slug,
        cat.code,
        cat.title,
        cat.shortTitle,
        cat.cssToken,
        cat.colorHex,
        cat.description,
        cat.position,
        now,
        now,
      );
    }

    // 6. Catálogo de MIME Types permitidos (3FN para media_assets)
    const insertMime = sqlite.prepare(
      'INSERT OR IGNORE INTO media_mime_types (mime_type, kind, default_extension, max_size_bytes, is_active) VALUES (?, ?, ?, ?, ?)',
    );
    const seenMimes = new Set<string>();
    for (const [ext, rule] of Object.entries(ALLOWED_MEDIA_EXTENSIONS)) {
      if (seenMimes.has(rule.defaultMime)) continue;
      seenMimes.add(rule.defaultMime);
      insertMime.run(rule.defaultMime, rule.kind, ext, MEDIA_LIMITS_BYTES[rule.kind], 1);
    }

    // 7. Templates de Conteúdo Editorial (content_templates)
    const insertContentTpl = sqlite.prepare(
      'INSERT OR IGNORE INTO content_templates (id, code, content_type, name, description, astro_component_key, is_default, is_active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)',
    );
    for (const tpl of INITIAL_CONTENT_TEMPLATES) {
      insertContentTpl.run(
        generateUuidV7(),
        tpl.code,
        tpl.contentType,
        tpl.name,
        tpl.description,
        tpl.astroComponentKey,
        tpl.isDefault,
        now,
        now,
      );
    }

    // 8. Templates de Página & Slots (page_templates + page_template_slots)
    const insertPageTpl = sqlite.prepare(
      'INSERT OR IGNORE INTO page_templates (id, code, name, description, astro_component_key, is_default, is_active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)',
    );
    const findPageTplByCode = sqlite.prepare(
      'SELECT id FROM page_templates WHERE code = ? AND deleted_at IS NULL',
    );
    const insertSlot = sqlite.prepare(
      'INSERT OR IGNORE INTO page_template_slots (id, page_template_id, slot_key, label, allowed_block_kind, is_required, max_blocks, position) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    );
    for (const tpl of INITIAL_PAGE_TEMPLATES) {
      insertPageTpl.run(
        generateUuidV7(),
        tpl.code,
        tpl.name,
        tpl.description,
        tpl.astroComponentKey,
        tpl.isDefault,
        now,
        now,
      );
      const row = findPageTplByCode.get(tpl.code) as { id: string } | undefined;
      if (row) {
        for (const slot of tpl.slots) {
          insertSlot.run(
            generateUuidV7(),
            row.id,
            slot.slotKey,
            slot.label,
            slot.allowedBlockKind,
            slot.isRequired,
            slot.maxBlocks,
            slot.position,
          );
        }
      }
    }

    // 9. Menus estruturais iniciais do Webmaster
    const insertMenu = sqlite.prepare(
      'INSERT OR IGNORE INTO navigation_menus (id, code, title, description, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
    );
    insertMenu.run(generateUuidV7(), 'header_main', 'Cabeçalho Principal', 'Links de navegação do topo do portal.', now, now);
    insertMenu.run(generateUuidV7(), 'header_cta', 'CTA do Cabeçalho', 'Botão principal de chamada inicial.', now, now);
    insertMenu.run(generateUuidV7(), 'footer_columns', 'Colunas do Rodapé', 'Grupos de links exibidos no rodapé.', now, now);

    // 10. Configurações institucionais iniciais
    const insertSetting = sqlite.prepare(
      'INSERT OR IGNORE INTO site_settings (key, group_code, value_type, value_text, description, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
    );
    insertSetting.run(
      'brand.tagline',
      'brand',
      'text',
      'Plataforma livre, gratuita e sem fins lucrativos para o estudo do Marxismo em língua portuguesa.',
      'Texto descritivo institucional exibido no rodapé.',
      now,
    );
    insertSetting.run(
      'footer.privacy_notice',
      'footer_legal',
      'string',
      'Sem cookies de rastreamento · Seu progresso fica apenas no seu navegador.',
      'Aviso de privacidade exibido na barra inferior do rodapé.',
      now,
    );
  },
};
