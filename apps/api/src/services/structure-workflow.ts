import {
  ALLOWED_STATUS_TRANSITIONS,
  EDITORIAL_STATUS_LABELS,
  type StatusCheck,
} from './editorial-workflow.js';

/**
 * Regras de domínio do **workflow por linha** das tabelas de estrutura do site
 * (Issue #51 / Fase 3.0, **ADR-0012**). Espelha o motor editorial dos conteúdos
 * (`editorial-workflow.ts`) sem duplicá-lo: o enum é o canônico de
 * `EDITORIAL_STATUSES` e as transições derivam de `ALLOWED_STATUS_TRANSITIONS`.
 *
 * Diferenças dos conteúdos (ADR-0012 §2.1): não há `content_revision`/`page_revision`
 * (não há Arc FK), então o estado vive na própria linha da tabela normalizada e a
 * trilha é só `audit_logs`. Enquanto a serialização para o site não existir
 * (#12–#14), alcançar `pr_open`/`published` seria um status "mentiroso" — essas
 * transições ficam **reservadas** e bloqueadas aqui.
 */

/** Entidades estruturais cobertas pelo workflow por linha (ADR-0012 §2.1.4). */
export const STRUCTURE_ENTITY_TYPES = [
  'navigation_item',
  'faq_group',
  'faq_item',
  'site_setting',
] as const;

/** Tipo de uma entidade estrutural do site. */
export type StructureEntityType = (typeof STRUCTURE_ENTITY_TYPES)[number];

/** Verbos auditáveis de uma entidade estrutural (ADR-0012 §2.1.4). */
export type StructureAuditVerb = 'created' | 'updated' | 'deleted' | 'workflow_status_changed';

/**
 * Entidades auditáveis da estrutura do site. Inclui `navigation_menu` (o *container*
 * do menu, sem `workflow_status` próprio — ADR-0012 §4), além das 4 com workflow.
 */
export const STRUCTURE_AUDIT_ENTITIES = [
  'navigation_menu',
  'navigation_item',
  'faq_group',
  'faq_item',
  'site_setting',
] as const;

/** Entidade estrutural auditável. */
export type StructureAuditEntity = (typeof STRUCTURE_AUDIT_ENTITIES)[number];

/** Grupos válidos de `site_settings` (espelha o `CHECK` da migração 0001). */
export const SITE_SETTING_GROUPS = ['brand', 'footer_legal', 'seo', 'maintenance'] as const;

/** Grupo de `site_settings`. */
export type SiteSettingGroup = (typeof SITE_SETTING_GROUPS)[number];

/** Tipos de valor válidos de `site_settings` (espelha o `CHECK` da migração 0001). */
export const SITE_SETTING_VALUE_TYPES = ['string', 'text', 'url', 'boolean', 'json'] as const;

/** Tipo de valor de uma configuração institucional. */
export type SiteSettingValueType = (typeof SITE_SETTING_VALUE_TYPES)[number];

/**
 * Grupo cujas chaves **não** podem ser criadas/alteradas pelo CRUD genérico: são
 * geridas pelo toggle de manutenção (`/api/webmaster/maintenance/toggle`), cuja
 * fonte de verdade é a regra na Cloudflare. Evita dessincronizar o espelho local.
 */
export const MANAGED_SETTING_GROUP: SiteSettingGroup = 'maintenance';

/**
 * Estados de publicação reservados ao fluxo de serialização/PR (issues #12–#14).
 * Em #51 nenhuma linha estrutural alcança `pr_open`/`published` (ADR-0012 §2.1.2).
 */
export const PUBLISH_RESERVED_STATUSES: readonly string[] = ['pr_open', 'published'];

/**
 * Estados em que a linha estrutural **já saiu do CMS rumo ao repositório do site**
 * (`pr_open` = Pull Request aberto; `published` = merge feito). Editar o banco nesses
 * estados faria o CMS divergir do arquivo versionado (o PR continuaria com o valor
 * antigo) — mesma regra que os drafts aplicam com `READ_ONLY_WORKFLOW_STATUSES`.
 * Achado **W2** do review `docs/reviews/webmaster-endpoints-review.md`.
 */
export const STRUCTURE_READ_ONLY_STATUSES: readonly string[] = ['pr_open', 'published'];

/** Resultado da validação do `valueText` de uma configuração. */
export interface SettingValueCheck {
  /** `true` quando o valor é coerente com o `valueType`. */
  ok: boolean;
  /** Motivo legível quando `ok === false`. */
  reason?: string;
}

/**
 * Valida que `valueText` é coerente com o `valueType` declarado, evitando lixo
 * silencioso em `site_settings` (`json` inválido, `boolean` não booleano, `url`
 * malformada).
 *
 * @param valueType Tipo declarado da configuração.
 * @param valueText Valor textual a validar.
 * @returns `{ ok: true }` ou `{ ok: false, reason }` quando incoerente.
 */
export function validateSiteSettingValue(
  valueType: SiteSettingValueType,
  valueText: string,
): SettingValueCheck {
  if (valueType === 'boolean') {
    return valueText === 'true' || valueText === 'false'
      ? { ok: true }
      : { ok: false, reason: 'Valores do tipo boolean devem ser "true" ou "false".' };
  }
  if (valueType === 'json') {
    try {
      JSON.parse(valueText);
      return { ok: true };
    } catch {
      return { ok: false, reason: 'O valor deve ser um JSON válido.' };
    }
  }
  if (valueType === 'url') {
    try {
      const parsed = new URL(valueText);
      return parsed.protocol === 'http:' || parsed.protocol === 'https:'
        ? { ok: true }
        : { ok: false, reason: 'A URL deve usar http:// ou https://.' };
    } catch {
      return { ok: false, reason: 'Informe uma URL absoluta válida.' };
    }
  }
  return { ok: true };
}

/**
 * Nome canônico da ação gravada em `audit_logs` para uma entidade estrutural
 * (`webmaster.<entity>.<verbo>` — ADR-0012 §2.1.4).
 *
 * @param entity Entidade estrutural.
 * @param verb Verbo do evento.
 * @returns Ação de auditoria (ex.: `webmaster.faq_item.workflow_status_changed`).
 */
export function structureAuditAction(entity: StructureAuditEntity, verb: StructureAuditVerb): string {
  return `webmaster.${entity}.${verb}`;
}

/**
 * Transição permitida entre dois estados editoriais de um item estrutural, sem
 * papel: deriva da máquina canônica (#39) e **bloqueia** os estados reservados ao
 * publish via PR (`pr_open`/`published`, ADR-0012 §2.1.2).
 *
 * @param current Estado atual.
 * @param next Estado desejado.
 * @returns `true` quando a transição é permitida nesta fase.
 */
export function isStructureTransitionAllowed(current: string, next: string): boolean {
  if (current === next) return false;
  if (PUBLISH_RESERVED_STATUSES.includes(next)) return false;
  const allowed = (ALLOWED_STATUS_TRANSITIONS as Record<string, readonly string[] | undefined>)[
    current
  ];
  return Array.isArray(allowed) && allowed.includes(next);
}

/**
 * Mensagem legível (PT-BR) que explica por que uma transição foi recusada.
 *
 * @param current Estado atual.
 * @param next Estado desejado.
 * @returns Texto acionável para o operador.
 */
export function structureTransitionReason(current: string, next: string): string {
  const label = (status: string): string =>
    (EDITORIAL_STATUS_LABELS as Record<string, string | undefined>)[status] ?? status;
  if (current === next) {
    return `O item já está em "${label(next)}".`;
  }
  if (PUBLISH_RESERVED_STATUSES.includes(next)) {
    return (
      `"${label(next)}" é reservado à publicação via Pull Request (issues #12–#14): ` +
      'a estrutura do site ainda não é serializada para os arquivos. Use ' +
      `"${label('in_review')}" por enquanto.`
    );
  }
  return (
    `Transição de "${label(current)}" para "${label(next)}" ` +
    'não permitida para itens estruturais do site.'
  );
}

/**
 * Verifica se uma linha estrutural pode ser editada/excluída no estado atual.
 *
 * Editar em `pr_open`/`published` faria o CMS divergir do arquivo versionado (o
 * Pull Request continuaria com o valor antigo até o merge) — por isso a mutação é
 * recusada com `409 REVISION_LOCKED_STRUCTURE` e a mensagem ensina o caminho de
 * reabertura (mesmo princípio do `REVISION_LOCKED` dos drafts).
 *
 * @param currentStatus `workflow_status` da linha (enum editorial canônico).
 * @returns `{ allowed: true }` ou `{ allowed: false, reason }` com o caminho de reabertura.
 * @example
 * ```ts
 * canEditStructureRow('draft');   // { allowed: true }
 * canEditStructureRow('pr_open'); // { allowed: false, reason: '… changes_requested …' }
 * ```
 */
export function canEditStructureRow(currentStatus: string): StatusCheck {
  if (!STRUCTURE_READ_ONLY_STATUSES.includes(currentStatus)) {
    return { allowed: true };
  }

  const label =
    (EDITORIAL_STATUS_LABELS as Record<string, string | undefined>)[currentStatus] ?? currentStatus;
  const reopen =
    currentStatus === 'published'
      ? 'arquive e restaure o item pela rota de status ("archived" → "draft")'
      : 'envie o item para "Ajustes solicitados" (POST …/:id/status com {"status":"changes_requested"})';

  return {
    allowed: false,
    reason:
      `"${label}" significa que a estrutura já foi enviada ao repositório do site: editar aqui ` +
      'faria o CMS divergir do arquivo versionado (o Pull Request continuaria com o valor antigo). ' +
      `Reabra o item antes de editar — ${reopen} — e publique novamente para atualizar o PR.`,
  };
}
