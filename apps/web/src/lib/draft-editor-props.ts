import type { Draft, User } from '@estudemarxismo/shared';

/**
 * Pedido de saída do editor com alterações pendentes interceptado pelo pai
 * (`App.tsx`). O editor não navega sozinho: só executa `onConfirm` depois que o
 * usuário confirma o descarte no `InlineConfirm` interno.
 */
export interface PendingExternalLeave {
  /** Rótulo do destino da navegação (ex.: "Meus Rascunhos"), usado na mensagem. */
  label: string;
  /** Executa a navegação pedida pelo pai. */
  onConfirm: () => void;
  /** Cancela a navegação e mantém o editor aberto. */
  onCancel: () => void;
}

/**
 * Props comuns a **todos** os editores de documento do CMS (MDX e estruturados).
 *
 * É o contrato que o dispatcher (`components/DraftEditor.tsx`) repassa sem
 * tradução: qualquer editor novo de `targetType` precisa cumprir esta interface
 * para herdar de graça o *lazy draft*, a guarda de saída e o ciclo de vida do
 * rascunho implementados em `App.tsx`.
 */
export interface DraftEditorCommonProps {
  /** Rascunho em edição (persistido ou virtual `virtual:...`). */
  draft: Draft;
  /** Usuário autenticado — dirige as ações permitidas (`getAvailableDraftActions`). */
  currentUser: User;
  /** `true` quando o rascunho ainda não existe no servidor (lazy draft). */
  isVirtualDraft?: boolean;
  /** Origem do rascunho virtual: recém-criado (`new`) ou cópia do acervo (`catalog`). */
  virtualOrigin?: 'catalog' | 'new';
  /** Volta para a listagem (o pai decide se pergunta antes). */
  onBack: () => void;
  /** Notifica o pai que o rascunho persistido mudou (status/versão/conteúdo). */
  onDraftUpdated: (draft: Draft) => void;
  /**
   * Recarrega o rascunho do servidor após um `409` de publicação
   * (ADR-0010d). O pai deve refazer o `GET` e **re-montar** o editor com nova
   * `key`; deve lançar em caso de falha.
   */
  onReloadDraft?: () => Promise<void> | void;
  /** Promoção do rascunho virtual para persistido (primeiro save). */
  onVirtualDraftPromoted?: (draft: Draft) => void;
  /** Rascunho excluído logicamente. */
  onDraftDeleted?: (draftId: string) => void;
  /** Reporta ao pai se há edição não salva (guarda de navegação global). */
  onDirtyChange?: (dirty: boolean) => void;
  /** Navegação externa pendente aguardando confirmação de descarte. */
  pendingExternalLeave?: PendingExternalLeave | null;
}
