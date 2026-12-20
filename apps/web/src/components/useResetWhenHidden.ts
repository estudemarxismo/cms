import { useEffect, type Dispatch, type SetStateAction } from 'react';

/**
 * Zera um estado de confirmação pendente quando a aba/painel deixa de estar ativo.
 *
 * Integra o *keep-alive* da Área do Webmaster (issue #153, UX U2): um `InlineConfirm`
 * aberto numa aba oculta continuaria ouvindo `keydown` no `document` e capturaria `Esc`
 * à distância. Ao virar inativo, o painel fecha a confirmação; ao voltar, ela não fica
 * pendurada. O setter do `useState` é estável e `resetValue` é primitivo, então o efeito
 * só roda quando `isActive` muda.
 *
 * @param isActive `true` quando a aba está visível; `false` ao ocultar.
 * @param resetValue Valor "vazio" do estado de confirmação (`false` ou `null`).
 * @param setValue Setter do `useState` que guarda a confirmação pendente.
 * @returns Nada — o efeito é o próprio contrato.
 *
 * @example
 * ```tsx
 * const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
 * useResetWhenHidden(isActive, null, setConfirmDeleteId);
 * ```
 */
export function useResetWhenHidden<T>(
  isActive: boolean,
  resetValue: T,
  setValue: Dispatch<SetStateAction<T>>,
): void {
  useEffect(() => {
    if (!isActive) setValue(resetValue);
  }, [isActive, resetValue, setValue]);
}

/**
 * Gate de render das confirmações `InlineConfirm` no keep-alive (issue #153, UX U2):
 * devolve o valor pendente somente com a aba visível, para a confirmação sumir já na
 * renderização em que a aba é ocultada — antes mesmo do reset do efeito.
 *
 * Fica fora dos painéis de propósito: a condição booleana vive num helper e não soma
 * complexidade ciclomática aos componentes (gate de lint `complexity` = 15).
 *
 * @param isActive `true` quando a aba dona do painel está visível.
 * @param pending Valor pendente da confirmação (id do alvo, booleano ou estado).
 * @returns `pending` quando a aba está ativa; `null` quando a aba está oculta.
 *
 * @example
 * ```tsx
 * const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
 * useResetWhenHidden(isActive, null, setConfirmDeleteId);
 * <Row confirmingDeleteId={whenActiveTab(isActive, confirmDeleteId)} />;
 * ```
 */
export function whenActiveTab<T>(isActive: boolean, pending: T): T | null {
  return isActive ? pending : null;
}
