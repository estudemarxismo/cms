import { lazy } from 'react';
import { ArrowLeft } from 'lucide-react';
import type { Draft } from '@estudemarxismo/shared';
import type { DraftEditorCommonProps } from '../lib/draft-editor-props.js';
import { resolveDraftEditorKind } from '../lib/draft-editor-routing.js';
import type { WorkspaceTab } from './TextAnalysisEditor.js';

// Os editores concretos continuam fora do caminho crítico: quem abre um
// rascunho baixa só o chunk do editor que o `targetType` pede (ADR-0006/#57).
const TextAnalysisEditor = lazy(() =>
  import('./TextAnalysisEditor.js').then((m) => ({ default: m.TextAnalysisEditor })),
);
const StructureDraftEditor = lazy(() =>
  import('./StructureDraftEditor.js').then((m) => ({ default: m.StructureDraftEditor })),
);

/**
 * Props do dispatcher: o contrato comum dos editores + os extras que só o
 * editor MDX usa (`initialTab`/`existingDrafts` para autocomplete).
 */
export interface DraftEditorProps extends DraftEditorCommonProps {
  /** Rascunhos existentes usados no autocomplete (repassado ao editor MDX). */
  existingDrafts?: Pick<Draft, 'payload'>[];
  /** Aba inicial do workspace MDX (`editor`, `metadata`, `graph`, `code`). */
  initialTab?: WorkspaceTab;
}

/**
 * Dispatcher de editores por `targetType` (issue #41, fundação da Fase 2.4).
 *
 * Escolhe o editor correto para o alvo do rascunho e repassa o **mesmo
 * contrato** (`DraftEditorCommonProps`) — assim *lazy draft*, validação e guarda
 * de saída funcionam igual em qualquer tipo. A decisão de rota é a função pura
 * `resolveDraftEditorKind` (testada sem React).
 *
 * Tipos ainda sem editor dedicado (glossário, timeline, áreas do webmaster) não
 * abrem um formulário parcial: mostram um aviso explícito, porque salvar um
 * payload incompleto descartaria campos do conteúdo.
 */
export function DraftEditor(props: DraftEditorProps) {
  const kind = resolveDraftEditorKind(props.draft.targetType);

  if (kind === 'mdx') {
    return <TextAnalysisEditor {...props} />;
  }

  if (kind === 'structured') {
    return <StructureDraftEditor {...props} />;
  }

  return (
    <div
      className="cms-card space-y-3 p-6"
      data-testid="draft-editor-unsupported"
      role="note"
      aria-label="Editor indisponível para este tipo de conteúdo"
    >
      <h2 className="font-display text-lg font-semibold text-[var(--ink)]">
        Editor dedicado em construção
      </h2>
      <p className="text-sm text-[var(--ink-secondary)]">
        O tipo <code className="font-mono text-xs">{props.draft.targetType}</code> ainda não tem
        editor publicado no CMS (fundação da Fase 2.4, issue #41). Nada foi alterado no rascunho —
        voltar não descarta conteúdo.
      </p>
      <button
        type="button"
        onClick={props.onBack}
        className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--surface-pure)] px-3 py-1.5 text-xs font-semibold text-[var(--ink)] transition-colors hover:border-[var(--ink-secondary)]"
      >
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
        Voltar para a listagem
      </button>
    </div>
  );
}
