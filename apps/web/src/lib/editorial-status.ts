/**
 * Regras editoriais da UI derivadas da **máquina de estados do backend**
 * (`apps/api/src/services/editorial-workflow.ts`) — sem inventar status.
 *
 * O CMS espelha no front:
 *  - quais status já saíram do estúdio para o Git (`pr_open`/`published` → somente leitura);
 *  - quando é válido abrir/atualizar um Pull Request (`in_review`/`pr_open`).
 *
 * O gatilho de permissão (`canApprove` de `getAvailableDraftActions`) coincide
 * EXATAMENTE com `PUBLISH_VIA_PR_STATUSES` do backend: só `revisor`/`webmaster`
 * em `in_review`/`pr_open`. Reutilizamos esse booleano para decidir o botão
 * "Publicar via PR" — nada de estado fantasma.
 */
import {
  getAvailableDraftActions,
  type Draft,
  type EditorialStatus,
  type User,
} from '@estudemarxismo/shared';

/** Status em que a revisão já foi enviada/incorporada ao repositório (somente leitura). */
export const READ_ONLY_WORKFLOW_STATUSES: readonly EditorialStatus[] = ['pr_open', 'published'];

/** Rótulos humanos dos status editoriais (fonte única: lista, editor e revisão). */
export const STATUS_LABELS: Record<EditorialStatus, string> = {
  draft: 'Rascunho',
  in_review: 'Em revisão',
  changes_requested: 'Ajustes solicitados',
  pr_open: 'PR aberto',
  published: 'Publicado',
  archived: 'Arquivado',
};

/**
 * Classes do selo de status (par fundo/texto com contraste AA medido). Fonte
 * única — a listagem e a tela de revisão usam o mesmo mapa, sem duplicar cores.
 */
export const STATUS_BADGE_STYLES: Record<EditorialStatus, string> = {
  draft: 'border-[var(--border-hairline)] bg-[var(--surface-subtle)] text-[var(--ink-secondary)]',
  in_review: 'border-amber-200 bg-amber-50 text-amber-900',
  changes_requested: 'border-rose-200 bg-rose-50 text-rose-900',
  pr_open: 'border-sky-200 bg-sky-50 text-sky-900',
  published: 'border-emerald-200 bg-emerald-50 text-emerald-900',
  archived: 'border-stone-300 bg-stone-100 text-stone-700',
};

/** Tom visual de um selo de estado (nunca só cor: sempre acompanhado de texto). */
export type ReviewStatusTone = 'neutral' | 'pending' | 'success' | 'danger';

/** Texto honesto de `prStatus`/`ciStatus` derivado da última `publish_requests`. */
export interface PrStatusSummary {
  /** Estado do PR (`PR #12 aberto`, `PR #12 mesclado`, `Sem PR`). */
  prLabel: string;
  /** Estado do CI (`CI: em execução`); vazio quando não há PR. */
  ciLabel: string;
  /** Frase completa exibida no card da revisão (UX §3.2). */
  description: string;
  /** Tom do selo derivado de `prStatus` + `ciStatus`. */
  tone: ReviewStatusTone;
  /** `true` quando o CMS conhece um PR (habilita link e "Atualizar status"). */
  hasPullRequest: boolean;
}

/** Rótulos de `ciStatus` — o CMS só conhece `queued`/`success` (spec R14). */
const CI_STATUS_LABELS: Record<string, string> = {
  unknown: 'CI: sem informação',
  queued: 'CI: aguardando veredito no GitHub',
  in_progress: 'CI: em execução',
  success: 'CI: aprovado',
  failure: 'CI: falhou',
};

/** Tom por `ciStatus` quando o PR está aberto. */
const CI_STATUS_TONES: Record<string, ReviewStatusTone> = {
  unknown: 'neutral',
  queued: 'pending',
  in_progress: 'pending',
  success: 'success',
  failure: 'danger',
};

/**
 * Traduz `prStatus`/`ciStatus`/`prNumber` do `Draft` hidratado em texto, tom e
 * disponibilidade de link. O CMS **não** tem check-runs ao vivo (spec R14), então
 * os rótulos nunca prometem tempo real — "Atualizar status" reconcilia no GitHub.
 *
 * @param draft Campos de PR do rascunho (`prNumber`/`prUrl`/`prStatus`/`ciStatus`).
 * @returns Resumo pronto para o `PrStatusCard` e para a linha da fila.
 * @example
 * ```ts
 * describePrStatus({ prNumber: 12, prUrl: null, prStatus: 'open', ciStatus: 'queued' });
 * // { prLabel: 'PR #12 aberto', ciLabel: 'CI: aguardando veredito no GitHub', … }
 * ```
 */
export function describePrStatus(
  draft: Pick<Draft, 'prNumber' | 'prUrl' | 'prStatus' | 'ciStatus'>,
): PrStatusSummary {
  const hasPullRequest = Boolean(draft.prNumber ?? draft.prStatus);
  if (!hasPullRequest) {
    return {
      prLabel: 'Sem PR',
      ciLabel: '',
      description: 'Nenhum PR aberto para este rascunho.',
      tone: 'neutral',
      hasPullRequest: false,
    };
  }

  const number = draft.prNumber ? `PR #${draft.prNumber}` : 'PR';
  const ciKey = draft.ciStatus ?? 'unknown';
  const ciLabel = CI_STATUS_LABELS[ciKey] ?? CI_STATUS_LABELS.unknown;

  if (draft.prStatus === 'merged') {
    return {
      prLabel: `${number} mesclado`,
      ciLabel,
      description: `${number} mesclado · publicado`,
      tone: 'success',
      hasPullRequest: true,
    };
  }

  if (draft.prStatus === 'closed') {
    return {
      prLabel: `${number} fechado`,
      ciLabel,
      description: `${number} fechado sem merge`,
      tone: 'danger',
      hasPullRequest: true,
    };
  }

  const prLabel = draft.prStatus === 'open' ? `${number} aberto` : number;
  return {
    prLabel,
    ciLabel,
    description: `${prLabel} · ${ciLabel}`,
    tone: CI_STATUS_TONES[ciKey] ?? 'neutral',
    hasPullRequest: true,
  };
}


/** `true` quando o status editorial bloqueia edição (espelha `READ_ONLY_WORKFLOW_STATUSES`). */
export function isReadOnlyWorkflowStatus(status: EditorialStatus): boolean {
  return READ_ONLY_WORKFLOW_STATUSES.includes(status);
}

/**
 * Edição permitida: papel/autoria (via `getAvailableDraftActions`) **E** status
 * ainda editável. O backend bloqueia PATCH em `pr_open`/`published`; a UI
 * acompanha para não oferecer edição que o servidor recusaria.
 */
export function canEditDraftContent(
  user: Pick<User, 'id' | 'role'>,
  draft: Pick<Draft, 'targetType' | 'status' | 'authorId' | 'deletedAt'>,
): boolean {
  return (
    getAvailableDraftActions(user, draft).canEdit && !isReadOnlyWorkflowStatus(draft.status)
  );
}

/**
 * Abrir/atualizar Pull Request: `revisor`/`webmaster` em `in_review` (novo PR) ou
 * `pr_open` (republicação idempotente do mesmo branch). Espelha
 * `canPublishViaPullRequest` do backend através de `canApprove`.
 */
export function canPublishDraftViaPr(
  user: Pick<User, 'id' | 'role'>,
  draft: Pick<Draft, 'targetType' | 'status' | 'authorId' | 'deletedAt'>,
): boolean {
  return getAvailableDraftActions(user, draft).canApprove;
}

/** Rótulo da ação de publicação conforme o status atual (novo PR vs. atualizar o existente). */
export function publishActionLabel(status: EditorialStatus): string {
  return status === 'pr_open' ? 'Atualizar PR' : 'Publicar via PR';
}

/**
 * Aviso textual para status somente-leitura (exibido em vez de permitir edição):
 * `pr_open` → "em PR — aguardando merge"; `published` → "publicado — crie nova revisão".
 * Devolve `null` para status editáveis.
 */
export function readOnlyStatusNotice(status: EditorialStatus): string | null {
  if (status === 'pr_open') {
    return 'Em PR — aguardando merge no GitHub. O conteúdo já saiu do estúdio; para alterá-lo, crie uma nova revisão.';
  }
  if (status === 'published') {
    return 'Publicado — conteúdo já incorporado ao site. Não é possível editar o publicado; crie uma nova revisão para alterar.';
  }
  return null;
}
