/**
 * Modelo/auxiliares do editor de **Rodapé** do Webmaster (issue #13 / Fase 3.2).
 *
 * Espelha, no cliente, o contrato do serializador do backend
 * (`apps/api/src/services/footer-serializer.ts`): monta as colunas a partir dos
 * itens do menu `footer_columns`, combina os textos de `site_settings` e valida
 * tudo **antes** de publicar, para feedback imediato na UI (o gate autoritativo
 * continua sendo a API + o PR do site). O registro de rotas internas é o mesmo
 * espelho usado pelo editor de cabeçalho (`navigation-editor.ts`).
 */
import {
  HREF_POLICY_MESSAGE,
  classifyHref,
  isExternalHref,
  isValidInternalRoute,
  type NavigationItemDto,
} from './navigation-editor.js';

/** Código do menu de colunas do rodapé semeado (`navigation_menus.code`). */
export const FOOTER_MENU_CODE = 'footer_columns';

/** Guarda de UX: máximo de colunas (a regra de negócio é do schema/validador). */
export const MAX_FOOTER_GROUPS = 4;

/** Guarda de UX: máximo de links por coluna. */
export const MAX_FOOTER_LINKS_PER_GROUP = 12;

/** Textos institucionais/licença/avisos do rodapé (chaves de `site_settings`). */
export interface FooterTexts {
  institutional: string;
  copyrightLead: string;
  copyrightMiddle: string;
  archiveLabel: string;
  licenseLabel: string;
  privacyNotice: string;
  contributeLabel: string;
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

/** Textos padrão (usados como placeholder quando a chave ainda não existe). */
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

/** Linha de `site_settings` como devolvida pela API. */
export interface SiteSettingDto {
  key: string;
  groupCode: string;
  valueType: string;
  valueText: string;
  description: string;
  workflowStatus: string;
}

/** Link na pré-visualização do rodapé. */
export interface FooterLinkPreview {
  id: string;
  label: string;
  href: string;
  isExternal: boolean;
}

/** Coluna na pré-visualização do rodapé. */
export interface FooterGroupPreview {
  id: string;
  title: string;
  links: FooterLinkPreview[];
}

/** Estrutura de pré-visualização (colunas + textos). */
export interface FooterPreview {
  groups: FooterGroupPreview[];
  texts: FooterTexts;
}

/** Problema de validação (caminho + mensagem) para o `ValidationSummary`. */
export interface FooterIssue {
  path: string;
  message: string;
}

/**
 * Converte as linhas de `site_settings` nos textos do rodapé, caindo no padrão
 * quando a chave ainda não existe (ou está arquivada — a API não a devolve).
 *
 * @param settings Linhas de `site_settings` (grupos `brand`/`footer_legal`).
 * @returns Os 7 textos do rodapé.
 */
export function settingsToTexts(settings: readonly SiteSettingDto[]): FooterTexts {
  const byKey = new Map(settings.map((s) => [s.key, s.valueText]));
  const texts = {} as FooterTexts;
  (Object.keys(FOOTER_SETTING_KEYS) as (keyof FooterTexts)[]).forEach((field) => {
    texts[field] = byKey.get(FOOTER_SETTING_KEYS[field]) ?? DEFAULT_FOOTER_TEXTS[field];
  });
  return texts;
}

/**
 * Monta a pré-visualização do rodapé: grupos = itens de topo visíveis ordenados
 * por `position`; links = filhos visíveis do grupo.
 *
 * @param items Linhas de `navigation_items` do menu `footer_columns`.
 * @param texts Textos institucionais em edição.
 * @returns Estrutura de pré-visualização.
 */
export function buildFooterPreview(
  items: readonly NavigationItemDto[],
  texts: FooterTexts,
): FooterPreview {
  const visible = items.filter((item) => item.isVisible);
  const groups: FooterGroupPreview[] = visible
    .filter((item) => item.parentId === null)
    .sort((a, b) => a.position - b.position)
    .map((group) => ({
      id: group.id,
      title: group.label.trim(),
      links: visible
        .filter((child) => child.parentId === group.id)
        .sort((a, b) => a.position - b.position)
        .map((link) => ({
          id: link.id,
          label: link.label.trim(),
          href: (link.href ?? '').trim(),
          isExternal: link.isExternal || isExternalHref(link.href ?? ''),
        })),
    }));

  return { groups, texts };
}

/**
 * Valida a pré-visualização do rodapé (títulos únicos, links com destino válido,
 * textos obrigatórios e limites de UX).
 *
 * @param preview Estrutura montada por `buildFooterPreview`.
 * @returns Lista de problemas (vazia quando válida).
 */
export function validateFooterPreview(preview: FooterPreview): FooterIssue[] {
  const issues: FooterIssue[] = [];

  if (preview.groups.length === 0) {
    issues.push({ path: 'groups', message: 'O rodapé precisa de pelo menos uma coluna de links.' });
  }
  if (preview.groups.length > MAX_FOOTER_GROUPS) {
    issues.push({ path: 'groups', message: `O rodapé aceita no máximo ${MAX_FOOTER_GROUPS} colunas.` });
  }

  const titles = new Set<string>();
  preview.groups.forEach((group, groupIndex) => {
    const path = `groups.${groupIndex}`;
    if (group.title === '') {
      issues.push({ path: `${path}.title`, message: 'Há uma coluna sem título.' });
    } else if (titles.has(group.title)) {
      issues.push({
        path: `${path}.title`,
        message: `A coluna "${group.title}" está duplicada — use títulos únicos.`,
      });
    }
    titles.add(group.title);

    if (group.links.length === 0) {
      issues.push({
        path: `${path}.links`,
        message: `A coluna "${group.title || path}" precisa de pelo menos um link.`,
      });
    }
    if (group.links.length > MAX_FOOTER_LINKS_PER_GROUP) {
      issues.push({
        path: `${path}.links`,
        message: `A coluna "${group.title || path}" aceita no máximo ${MAX_FOOTER_LINKS_PER_GROUP} links.`,
      });
    }

    const seen = new Set<string>();
    group.links.forEach((link, linkIndex) => {
      const linkPath = `${path}.links.${linkIndex}`;
      if (link.label === '') {
        issues.push({ path: `${linkPath}.label`, message: 'Há um link sem rótulo no rodapé.' });
        return;
      }
      if (link.href === '') {
        issues.push({
          path: `${linkPath}.href`,
          message: `O link "${link.label}" não tem destino (href).`,
        });
        return;
      }
      const target = classifyHref(link.href);
      if (target === null) {
        issues.push({
          path: `${linkPath}.href`,
          message: `O destino "${link.href}" do link "${link.label}" não é permitido. ${HREF_POLICY_MESSAGE}`,
        });
        return;
      }
      if (target === 'internal' && !isValidInternalRoute(link.href)) {
        issues.push({
          path: `${linkPath}.href`,
          message: `O link interno "${link.href}" de "${link.label}" não corresponde a nenhuma rota do portal.`,
        });
        return;
      }
      if (seen.has(link.href)) {
        issues.push({
          path: `${linkPath}.href`,
          message: `O link "${link.label}" aponta para "${link.href}", já usado na mesma coluna.`,
        });
      }
      seen.add(link.href);
    });
  });

  (Object.keys(FOOTER_SETTING_KEYS) as (keyof FooterTexts)[]).forEach((field) => {
    if (preview.texts[field].trim() === '') {
      issues.push({
        path: `texts.${field}`,
        message: `O texto "${field}" (${FOOTER_SETTING_KEYS[field]}) não pode ficar vazio.`,
      });
    }
  });

  return issues;
}
