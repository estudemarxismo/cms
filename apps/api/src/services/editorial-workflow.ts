import {
  isWebmasterTarget,
  type Draft,
  type EditorialStatus,
  type User,
} from '@estudemarxismo/shared';

/**
 * Máquina de estados editorial — fonte única de verdade das transições de
 * `workflow_status` (content_revisions / page_revisions).
 *
 * Centraliza as regras consumidas pelos routers `drafts` (`/api/drafts/:id/status`,
 * `PATCH /api/drafts/:id`), `publish` (`/api/drafts/:id/publish`) e `pages`
 * (`/api/pages/:id/status`), garantindo que nenhum caminho aceite saltos
 * arbitrários de status (Issue #39 — Etapa 0.4).
 */

export const EDITORIAL_STATUS_LABELS: Record<EditorialStatus, string> = {
  draft: 'Rascunho',
  in_review: 'Em revisão',
  changes_requested: 'Ajustes solicitados',
  pr_open: 'PR aberto',
  published: 'Publicado',
  archived: 'Arquivado',
};

/** Transições de status permitidas, indexadas pelo status atual. */
export const ALLOWED_STATUS_TRANSITIONS: Record<EditorialStatus, readonly EditorialStatus[]> = {
  draft: ['in_review', 'archived'],
  changes_requested: ['in_review', 'archived'],
  in_review: ['changes_requested', 'pr_open', 'published', 'archived'],
  pr_open: ['published', 'changes_requested', 'archived'],
  published: ['archived'],
  archived: ['draft'],
};

/**
 * Status em que a revisão já saiu do CMS em direção ao repositório do site
 * (PR aberto ou conteúdo mesclado). Editar o banco nesses estados o faria
 * divergir do arquivo no Git — mudanças exigem uma NOVA revisão.
 */
export const READ_ONLY_WORKFLOW_STATUSES: readonly EditorialStatus[] = ['published', 'pr_open'];

/** Status a partir dos quais é permitido abrir/atualizar Pull Request. */
export const PUBLISH_VIA_PR_STATUSES: readonly EditorialStatus[] = ['in_review', 'pr_open'];

/** Resultado de uma checagem de transição/permissão de status editorial. */
export interface StatusCheck {
  /** `true` quando a operação é permitida. */
  allowed: boolean;
  /** Motivo legível quando `allowed === false`. */
  reason?: string;
}

/**
 * Rótulo PT-BR de um status editorial (usado em mensagens e na UI).
 *
 * @param status Status editorial.
 * @returns Rótulo amigável; fallback no próprio valor quando desconhecido.
 */
export function labelStatus(status: EditorialStatus): string {
  return EDITORIAL_STATUS_LABELS[status] ?? status;
}

/** Transição puramente estrutural (sem papel): `current` pode ir para `next`? */
export function isWorkflowTransitionAllowed(
  current: EditorialStatus,
  next: EditorialStatus,
): boolean {
  if (current === next) return false;
  const allowed = ALLOWED_STATUS_TRANSITIONS[current];
  if (!allowed) return false;
  return allowed.includes(next);
}

/**
 * Transição permitida considerando papel/autoria do usuário e o alvo do rascunho.
 * Regras de escritor (só os próprios rascunhos; só enviar para revisão/arquivar/restaurar)
 * e de itens estruturais do Webmaster (só webmaster).
 */
export function canTransitionStatus(
  user: User,
  draft: Draft,
  nextStatus: EditorialStatus,
): StatusCheck {
  if (draft.status === nextStatus) {
    return { allowed: false, reason: 'O rascunho já está neste status.' };
  }

  if (isWebmasterTarget(draft.targetType) && user.role !== 'webmaster') {
    return {
      allowed: false,
      reason: 'Apenas webmasters podem alterar o status de itens estruturais do site.',
    };
  }

  if (user.role === 'escritor') {
    if (draft.authorId !== user.id) {
      return { allowed: false, reason: 'Escritores só podem alterar os próprios rascunhos.' };
    }
    const writerCanSubmit =
      (draft.status === 'draft' || draft.status === 'changes_requested') &&
      (nextStatus === 'in_review' || nextStatus === 'archived');
    const writerCanRestore = draft.status === 'archived' && nextStatus === 'draft';
    if (!writerCanSubmit && !writerCanRestore) {
      return {
        allowed: false,
        reason:
          'Escritores só podem enviar para revisão, arquivar ou restaurar os próprios rascunhos.',
      };
    }
    return { allowed: true };
  }

  if (!isWorkflowTransitionAllowed(draft.status, nextStatus)) {
    return {
      allowed: false,
      reason: `Transição de "${draft.status}" para "${nextStatus}" não permitida.`,
    };
  }

  return { allowed: true };
}

/**
 * Publicação via Pull Request: apenas a partir de `in_review` (fluxo normal) ou
 * `pr_open` (republicação idempotente do mesmo branch/PR).
 */
export function canPublishViaPullRequest(currentStatus: EditorialStatus): StatusCheck {
  if (PUBLISH_VIA_PR_STATUSES.includes(currentStatus)) {
    return { allowed: true };
  }
  return {
    allowed: false,
    reason:
      `Não é possível publicar uma revisão em "${labelStatus(currentStatus)}". ` +
      `A publicação via Pull Request só é permitida a partir de "${labelStatus('in_review')}"` +
      ` (ou "${labelStatus('pr_open')}" para atualizar o mesmo Pull Request).`,
  };
}

/** Edição de revisões: bloqueada quando o status já é somente-leitura. */
export function canEditRevision(currentStatus: EditorialStatus): StatusCheck {
  if (!READ_ONLY_WORKFLOW_STATUSES.includes(currentStatus)) {
    return { allowed: true };
  }
  return {
    allowed: false,
    reason:
      `Revisões em "${labelStatus(currentStatus)}" não podem ser editadas: ` +
      'o conteúdo já foi enviado ou incorporado ao repositório do site. ' +
      'Abra uma NOVA revisão para alterar este conteúdo.',
  };
}
