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
