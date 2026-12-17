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
