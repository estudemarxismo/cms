import { classifyHref, HREF_POLICY_MESSAGE, normalizeAndValidateInternal } from './site-routes.js';

/**
 * Serializador **seguro** entre o modelo do rodapé no CMS
 * (`navigation_menus.footer_columns` + `navigation_items` + `site_settings`) e o
 * módulo `src/data/footer.ts` do repositório `site` (issue #13 — editor de
 * Rodapé / Fase 3.2).
 *
 * - `buildFooterStructure` agrupa os itens visíveis do menu `footer_columns`
 *   (grupos = itens de topo; links = filhos) e combina os textos institucionais;
 * - `validateFooterStructure` valida títulos, rótulos, o destino dos links
 *   (allowlist de esquema do portal + registro de rotas internas do `site`) e os
 *   textos obrigatórios;
 * - `serializeFooterModule` gera o **texto do arquivo** de forma determinística,
 *   com um preâmbulo fixo (tipos + `FOOTER_LICENSE_LINKS`) que reproduz o
 *   contrato consumido por `src/components/SiteFooter.astro`.
 *
 * O publish (`routes/webmaster-footer.ts`) executa `astro check` no worktree
 * antes de abrir o PR, então um módulo gerado que não compile é barrado.
 */

/** Linha de `navigation_items` relevante para a serialização (subconjunto). */
export interface FooterItemRow {
  id: string;
  parentId: string | null;
  itemKind: string;
  label: string;
  href: string | null;
  isExternal: boolean;
  position: number;
  isVisible: boolean;
}

/** Link de uma coluna do rodapé. */
export interface FooterLinkNode {
  label: string;
  href: string;
}

/** Coluna (grupo) do rodapé: título + links ordenados. */
export interface FooterGroupNode {
  title: string;
  links: FooterLinkNode[];
}

/** Textos institucionais/licença/avisos do rodapé (chaves de `site_settings`). */
export interface FooterTexts {
  /** Texto institucional sob o logo (`brand.tagline`). */
  institutional: string;
  /** Texto antes do link do arquivo (`footer.copyright_lead`). */
  copyrightLead: string;
  /** Texto entre os dois links de licença (`footer.copyright_middle`). */
  copyrightMiddle: string;
  /** Rótulo do link do Marxists Internet Archive (`footer.archive_label`). */
  archiveLabel: string;
  /** Rótulo do link da licença (`footer.license_label`). */
  licenseLabel: string;
  /** Aviso de privacidade da barra inferior (`footer.privacy_notice`). */
  privacyNotice: string;
  /** Rótulo do link de contribuição (`footer.contribute_label`). */
  contributeLabel: string;
}

/** Estrutura completa do rodapé (colunas + textos). */
export interface FooterStructure {
  groups: FooterGroupNode[];
  texts: FooterTexts;
}

/** Problema de validação do rodapé (caminho + mensagem PT-BR). */
export interface FooterValidationError {
  path: string;
  message: string;
}

/** Chaves de `site_settings` que alimentam cada texto do rodapé. */
export const FOOTER_SETTING_KEYS: Readonly<Record<keyof FooterTexts, string>> = {
  institutional: 'brand.tagline',
  copyrightLead: 'footer.copyright_lead',
  copyrightMiddle: 'footer.copyright_middle',
  archiveLabel: 'footer.archive_label',
  licenseLabel: 'footer.license_label',
  privacyNotice: 'footer.privacy_notice',
  contributeLabel: 'footer.contribute_label',
};

/** Grupo de `site_settings` de cada chave do rodapé. */
export const FOOTER_SETTING_GROUPS: Readonly<Record<keyof FooterTexts, 'brand' | 'footer_legal'>> = {
  institutional: 'brand',
  copyrightLead: 'footer_legal',
  copyrightMiddle: 'footer_legal',
  archiveLabel: 'footer_legal',
  licenseLabel: 'footer_legal',
  privacyNotice: 'footer_legal',
  contributeLabel: 'footer_legal',
};

/** Textos padrão do rodapé — espelham o conteúdo vigente do site. */
export const DEFAULT_FOOTER_TEXTS: Readonly<FooterTexts> = {
  institutional:
    'Plataforma livre, gratuita e sem fins lucrativos para o estudo do Marxismo em língua portuguesa.',
  copyrightLead: 'Estude Marxismo. Textos curados a partir do',
  copyrightMiddle: 'sob licença',
  archiveLabel: 'Marxists Internet Archive',
  licenseLabel: 'CC BY-SA 4.0',
  privacyNotice: 'Sem cookies de rastreamento · Seu progresso fica apenas no seu navegador.',
  contributeLabel: 'Sugerir melhoria / contribuir (GitHub)',
};

/** Destinos fixos dos links de licença (não editáveis no CMS). */
export const FOOTER_LICENSE_LINKS = {
  archive: 'https://www.marxists.org/',
  license: 'https://creativecommons.org/licenses/by-sa/4.0/deed.pt-br',
} as const;

/** Caminho relativo, no repositório `site`, do módulo do rodapé. */
export const FOOTER_MODULE_PATH = 'src/data/footer.ts';

/** Prefixo de branch editorial para publicações estruturais do rodapé. */
export const FOOTER_BRANCH_PREFIX = 'editorial/footer-';

/** Código do menu de colunas do rodapé semeado (`navigation_menus.code`). */
export const FOOTER_MENU_CODE = 'footer_columns';

/** Guarda de UX: máximo de colunas do rodapé. */
export const MAX_FOOTER_GROUPS = 4;

/** Guarda de UX: máximo de links por coluna. */
export const MAX_FOOTER_LINKS_PER_GROUP = 12;

/**
 * Monta a estrutura do rodapé a partir das linhas do menu `footer_columns`:
 * descarta itens invisíveis, ordena por `position` e anexa os links aos grupos.
 *
 * @param rows Linhas de `navigation_items` do menu de rodapé.
 * @param texts Textos institucionais (de `site_settings`).
 * @returns `{ groups, texts }`.
 */
export function buildFooterStructure(
  rows: readonly FooterItemRow[],
  texts: FooterTexts,
): FooterStructure {
  const visible = rows.filter((row) => row.isVisible);
  const byId = new Map<string, FooterGroupNode>();

  for (const row of visible) {
    if (row.parentId === null) {
      byId.set(row.id, { title: row.label.trim(), links: [] });
    }
  }

  const ordered = [...visible].sort((a, b) => a.position - b.position || a.id.localeCompare(b.id));
  for (const row of ordered) {
    const parent = row.parentId ? byId.get(row.parentId) : undefined;
    if (!parent) continue;
    parent.links.push({ label: row.label.trim(), href: (row.href ?? '').trim() });
  }

  // Grupos na ordem dos itens de topo (o Map preserva a ordem de inserção das
  // linhas já ordenadas? Não — inserimos na ordem de `visible`; reordenamos).
  const groups = ordered
    .filter((row) => row.parentId === null && byId.has(row.id))
    .map((row) => byId.get(row.id)!);

  return { groups, texts };
}

/** Valida o href de um link; devolve a mensagem de erro ou `null`. */
function validateHref(href: string, label: string): string | null {
  if (href === '') {
    return `O link "${label}" não tem destino (href).`;
  }
  const target = classifyHref(href);
  if (target === null) {
    return `O destino "${href}" do link "${label}" não é permitido. ${HREF_POLICY_MESSAGE}`;
  }
  if (target !== 'internal') return null;
  if (normalizeAndValidateInternal(href) === null) {
    return `O link interno "${href}" de "${label}" não corresponde a nenhuma rota do portal.`;
  }
  return null;
}

/**
 * Valida a estrutura completa do rodapé. Regras:
 *
 * - pelo menos **uma** coluna e no máximo {@link MAX_FOOTER_GROUPS};
 * - título da coluna não vazio e único;
 * - cada coluna tem entre 1 e {@link MAX_FOOTER_LINKS_PER_GROUP} links;
 * - rótulo de cada link não vazio e destino válido (interno ⇒ rota do portal);
 * - todos os textos obrigatórios não vazios.
 *
 * @param structure Estrutura montada por `buildFooterStructure`.
 * @returns Lista de problemas (vazia quando válida).
 */
export function validateFooterStructure(structure: FooterStructure): FooterValidationError[] {
  const errors: FooterValidationError[] = [];

  if (structure.groups.length === 0) {
    errors.push({ path: 'groups', message: 'O rodapé precisa de pelo menos uma coluna de links.' });
  }
  if (structure.groups.length > MAX_FOOTER_GROUPS) {
    errors.push({
      path: 'groups',
      message: `O rodapé aceita no máximo ${MAX_FOOTER_GROUPS} colunas.`,
    });
  }

  const titles = new Set<string>();
  structure.groups.forEach((group, groupIndex) => {
    const path = `groups.${groupIndex}`;
    if (group.title === '') {
      errors.push({ path: `${path}.title`, message: 'Há uma coluna sem título.' });
    } else if (titles.has(group.title)) {
      errors.push({
        path: `${path}.title`,
        message: `A coluna "${group.title}" está duplicada — use títulos únicos.`,
      });
    }
    titles.add(group.title);

    if (group.links.length === 0) {
      errors.push({
        path: `${path}.links`,
        message: `A coluna "${group.title || path}" precisa de pelo menos um link.`,
      });
    }
    if (group.links.length > MAX_FOOTER_LINKS_PER_GROUP) {
      errors.push({
        path: `${path}.links`,
        message: `A coluna "${group.title || path}" aceita no máximo ${MAX_FOOTER_LINKS_PER_GROUP} links.`,
      });
    }

    const seen = new Set<string>();
    group.links.forEach((link, linkIndex) => {
      const linkPath = `${path}.links.${linkIndex}`;
      if (link.label === '') {
        errors.push({ path: `${linkPath}.label`, message: 'Há um link sem rótulo no rodapé.' });
        return;
      }
      const hrefError = validateHref(link.href, link.label);
      if (hrefError) {
        errors.push({ path: `${linkPath}.href`, message: hrefError });
        return;
      }
      const key = link.href.trim();
      if (seen.has(key)) {
        errors.push({
          path: `${linkPath}.href`,
          message: `O link "${link.label}" aponta para "${key}", já usado na mesma coluna.`,
        });
      }
      seen.add(key);
    });
  });

  (Object.keys(FOOTER_SETTING_KEYS) as (keyof FooterTexts)[]).forEach((field) => {
    if (structure.texts[field].trim() === '') {
      errors.push({
        path: `texts.${field}`,
        message: `O texto "${field}" (${FOOTER_SETTING_KEYS[field]}) não pode ficar vazio.`,
      });
    }
  });

  return errors;
}

/** Escapa um literal de string TypeScript (aspas simples). */
function quote(value: string): string {
  return `'${value.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
}

/** Formata uma coluna como objeto TS multi-linha. */
function formatGroup(group: FooterGroupNode): string {
  const links = group.links
    .map((link) => `      { label: ${quote(link.label)}, href: ${quote(link.href)} },`)
    .join('\n');
  return [
    '  {',
    `    title: ${quote(group.title)},`,
    '    links: [',
    links,
    '    ],',
    '  },',
  ].join('\n');
}

/** Preâmbulo fixo do módulo gerado (tipos consumidos pelo `SiteFooter`). */
const MODULE_PREAMBLE = `/**
 * Estrutura do rodapé do portal (\`SiteFooter\`).
 *
 * ARQUIVO GERADO PELO CMS (issue #13 — editor de Rodapé). Edite as colunas,
 * links e textos na Área do Webmaster do CMS; alterações manuais aqui serão
 * sobrepostas na próxima publicação estrutural.
 *
 * O botão de instalação do PWA é exibido sob o **último** grupo de links.
 */

export interface FooterLink {
  label: string;
  href: string;
}

export interface FooterGroup {
  title: string;
  links: readonly FooterLink[];
}
`;

/** Textos fixos do módulo gerado (interface + constantes de licença). */
const MODULE_TEXT_TYPES = `/** Textos institucionais, licença e avisos do rodapé (editáveis no CMS). */
export interface FooterTexts {
  /** Texto institucional exibido sob o logo (chave \`brand.tagline\`). */
  institutional: string;
  /** Texto antes do link do arquivo (\`footer.copyright_lead\`). */
  copyrightLead: string;
  /** Texto entre os dois links de licença (\`footer.copyright_middle\`). */
  copyrightMiddle: string;
  /** Rótulo do link do Marxists Internet Archive (\`footer.archive_label\`). */
  archiveLabel: string;
  /** Rótulo do link da licença (\`footer.license_label\`). */
  licenseLabel: string;
  /** Aviso de privacidade da barra inferior (\`footer.privacy_notice\`). */
  privacyNotice: string;
  /** Rótulo do link de contribuição (\`footer.contribute_label\`). */
  contributeLabel: string;
}
`;

/** Rodapé fixo do módulo gerado (`FOOTER_LICENSE_LINKS` — destinos fixos). */
const MODULE_FOOTER = `/** Destinos fixos dos links de licença do rodapé (não editáveis no CMS). */
export const FOOTER_LICENSE_LINKS = {
  archive: 'https://www.marxists.org/',
  license: 'https://creativecommons.org/licenses/by-sa/4.0/deed.pt-br',
} as const;
`;

/**
 * Serializa a estrutura do rodapé no **texto completo** de
 * `src/data/footer.ts`, determinístico (mesma estrutura → mesmo arquivo).
 *
 * @param structure Estrutura montada por `buildFooterStructure`.
 * @returns Conteúdo do arquivo (termina com uma quebra de linha).
 */
export function serializeFooterModule(structure: FooterStructure): string {
  const groups = structure.groups.map(formatGroup).join('\n');
  const texts = (Object.keys(FOOTER_SETTING_KEYS) as (keyof FooterTexts)[])
    .map((field) => `  ${field}: ${quote(structure.texts[field])},`)
    .join('\n');

  return [
    MODULE_PREAMBLE,
    `export const FOOTER_GROUPS: readonly FooterGroup[] = [\n${groups}\n];\n`,
    MODULE_TEXT_TYPES,
    `export const FOOTER_TEXTS: FooterTexts = {\n${texts}\n};\n`,
    MODULE_FOOTER,
  ].join('\n');
}
