import type { DraftTargetType } from '@estudemarxismo/shared';

/**
 * Tipo de editor de documento que atende um `targetType` de rascunho.
 *
 * - `mdx`: editor de texto rico com preview (`TextAnalysisEditor`).
 * - `structured`: editor de JSON estruturado (`StructureEditor` + shell de rascunho).
 * - `unsupported`: ainda sem editor dedicado — a UI mostra um aviso honesto em
 *   vez de abrir um formulário que descartaria campos do payload.
 */
export type DraftEditorKind = 'mdx' | 'structured' | 'unsupported';

/** `targetType`s atendidos pelo editor MDX (texto rico + preview). */
export const MDX_EDITOR_TARGET_TYPES: readonly DraftTargetType[] = ['textos', 'analises'];

/** `targetType`s atendidos pelo editor JSON estruturado. */
export const STRUCTURED_EDITOR_TARGET_TYPES: readonly DraftTargetType[] = ['trilhas'];

/**
 * Resolve, de forma pura e testável, qual editor atende o `targetType` do alvo.
 *
 * É a **única** fonte de verdade do dispatcher (`components/DraftEditor.tsx`),
 * mantida em `lib/` para ser testada sem renderizar React e para documentar o
 * contrato (ADR-0011). Ao ganhar um editor novo (glossário, timeline, áreas do
 * webmaster), basta acrescentá-lo aqui — o resto do fluxo (lazy draft,
 * validação e guarda de saída) já vem do contrato comum dos editores.
 */
export function resolveDraftEditorKind(targetType: DraftTargetType): DraftEditorKind {
  if (MDX_EDITOR_TARGET_TYPES.includes(targetType)) return 'mdx';
  if (STRUCTURED_EDITOR_TARGET_TYPES.includes(targetType)) return 'structured';
  return 'unsupported';
}
