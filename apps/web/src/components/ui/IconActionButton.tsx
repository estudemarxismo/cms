import { useState, type ComponentType, type KeyboardEvent } from 'react';
import type { LucideProps } from 'lucide-react';

/** Tom visual do botão-ícone (nunca só cor: o nome acessível vem do `label`). */
export type IconActionTone = 'default' | 'accent' | 'danger' | 'warning' | 'success' | 'muted';

/**
 * Props do `IconActionButton` (UX `redesign-shell-dashboard.md` §2.3/§5, R9).
 *
 * @example
 * ```tsx
 * <IconActionButton icon={Pencil} label="Editar rascunho" onClick={editar} />
 * ```
 */
export interface IconActionButtonProps {
  /** Ícone lucide (já presente no chunk — evita import novo no payload inicial). */
  icon: ComponentType<LucideProps>;
  /** Texto do tooltip E `aria-label` (idênticos — R9/WCAG 2.5.3). */
  label: string;
  /** Ação do clique (botão). Ignorado quando `href` é informado. */
  onClick?: () => void;
  /** Quando presente, renderiza um `<a>` externo (nova aba, `noopener noreferrer`). */
  href?: string;
  /** Desabilita o controle (botão) ou marca `aria-disabled` (link). */
  disabled?: boolean;
  /** Tom visual (borda/texto) — default neutro. */
  tone?: IconActionTone;
  /** `data-testid` do controle. */
  testId?: string;
  /** Rótulo expandido opcional (ex.: `aria-expanded` de um painel). */
  ariaExpanded?: boolean;
  className?: string;
}

const BASE_CLASSES =
  'relative inline-flex h-8 w-8 items-center justify-center rounded-lg border transition-colors ' +
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] ' +
  'disabled:cursor-not-allowed disabled:opacity-50';

const TONE_CLASSES: Record<IconActionTone, string> = {
  default:
    'border-[var(--border-hairline)] bg-[var(--surface-pure)] text-[var(--ink-secondary)] hover:border-[var(--accent)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent)]',
  accent:
    'border-[var(--accent)]/40 bg-[var(--accent-soft)] text-[var(--accent)] hover:border-[var(--accent)] hover:bg-[var(--accent-soft)]',
  danger:
    'border-red-200 bg-red-50/70 text-red-800 hover:border-red-400 hover:bg-red-100',
  warning:
    'border-[var(--border-hairline)] bg-[var(--surface-pure)] text-[var(--ink-secondary)] hover:border-amber-300 hover:bg-amber-50 hover:text-amber-900',
  success:
    'border-[var(--border-hairline)] bg-[var(--surface-pure)] text-[var(--ink-secondary)] hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-800',
  muted:
    'border-[var(--border-hairline)] bg-[var(--surface-pure)] text-[var(--ink-muted)] hover:border-[var(--border-strong)] hover:text-[var(--ink)]',
};

/**
 * Botão-ícone minimalista com tooltip acessível (R9 / UX §2.3 e §5).
 *
 * - `aria-label` é **idêntico** ao texto do tooltip (WCAG 2.5.3).
 * - Tooltip visível em `:hover`/`:focus-visible`, `aria-hidden="true"` (o nome
 *   acessível já é o `aria-label`); `Esc` apenas o dispensa, mantendo o foco
 *   (WCAG 1.4.13).
 * - Alvo `32×32px` no desktop (o `pointer: coarse` usa `max-md:h-11 max-md:w-11`).
 *
 * @param props Ícone, rótulo, ação/link e tom (ver `IconActionButtonProps`).
 * @returns O botão (ou link externo) com o tooltip visual.
 * @example
 * ```tsx
 * <IconActionButton icon={Trash2} label="Mover para a lixeira" tone="danger" onClick={excluir} />
 * <IconActionButton icon={Eye} label="Abrir no portal (nova aba)" href="https://estudemarxismo.com.br/textos/x" />
 * ```
 */
export function IconActionButton({
  icon: Icon,
  label,
  onClick,
  href,
  disabled = false,
  tone = 'default',
  testId,
  ariaExpanded,
  className = '',
}: IconActionButtonProps) {
  const [tipOpen, setTipOpen] = useState(false);
  const classes = `${BASE_CLASSES} ${TONE_CLASSES[tone]} max-md:h-11 max-md:w-11 ${className}`.trim();

  function handleKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key === 'Escape' && tipOpen) {
      // Dispensa só o tooltip: não deixa o Esc vazar para o drawer/editor.
      event.stopPropagation();
      setTipOpen(false);
    }
  }

  const tip = (
    <span
      aria-hidden="true"
      data-testid={testId ? `${testId}-tooltip` : 'icon-action-tooltip'}
      className={`pointer-events-none absolute top-full left-1/2 z-30 mt-1.5 -translate-x-1/2 rounded-md bg-[var(--ink)] px-2 py-1 text-[11px] font-medium whitespace-nowrap text-[var(--on-accent)] shadow-[var(--shadow-popover)] ${
        tipOpen ? 'block' : 'hidden'
      }`}
    >
      {label}
    </span>
  );

  const shared = {
    'aria-label': label,
    'data-testid': testId,
    'className': classes,
    onMouseEnter: () => setTipOpen(true),
    onMouseLeave: () => setTipOpen(false),
    onFocus: () => setTipOpen(true),
    onBlur: () => setTipOpen(false),
    onKeyDown: handleKeyDown,
  };

  if (href) {
    return (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        aria-disabled={disabled ? 'true' : undefined}
        {...shared}
      >
        <Icon className="h-4 w-4" aria-hidden="true" />
        {tip}
      </a>
    );
  }

  return (
    <button
      type="button"
      disabled={disabled}
      aria-expanded={ariaExpanded}
      onClick={onClick}
      {...shared}
    >
      <Icon className="h-4 w-4" aria-hidden="true" />
      {tip}
    </button>
  );
}
