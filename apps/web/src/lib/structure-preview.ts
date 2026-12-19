import { lazy, type ComponentType, type LazyExoticComponent } from 'react';
import type { StructurePreviewKind } from './structure-editor.js';

/** Props de qualquer pré-visualização de payload do editor estruturado. */
export interface StructurePreviewProps {
  /** Objeto do payload em edição (o mesmo que o publish serializa). */
  payload: Record<string, unknown>;
}

/**
 * Registro das pré-visualizações de payload disponíveis (issue #49).
 *
 * O descritor (`StructureSpec.preview`) é **dado** — carrega só o `kind` e os
 * rótulos; o componente vem daqui, resolvido por `React.lazy` para não entrar no
 * bundle inicial (ADR-0006, `DeferredBoundary` no shell). Acrescentar uma
 * pré-visualização nova = componente + entrada neste mapa + `kind` no descritor,
 * sem `if` por `targetType` no shell.
 */
export const STRUCTURE_PREVIEWS: Record<
  StructurePreviewKind,
  LazyExoticComponent<ComponentType<StructurePreviewProps>>
> = {
  'trilha-player': lazy(() =>
    import('../components/TrilhaPlayerPreview.js').then((module) => ({
      default: module.TrilhaPlayerPreview,
    })),
  ),
  'timeline-isotype': lazy(() =>
    import('../components/TimelineIsotypePreview.js').then((module) => ({
      default: module.TimelineIsotypePreview,
    })),
  ),
};
