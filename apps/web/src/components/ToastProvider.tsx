import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';

export type ToastTone = 'success' | 'error' | 'info';

export interface ToastInput {
  message: string;
  tone?: ToastTone;
  durationMs?: number;
}

interface ToastRecord {
  id: string;
  message: string;
  tone: ToastTone;
  durationMs: number;
}

interface ToastContextValue {
  notify: (input: ToastInput | string) => void;
  dismiss: (id: string) => void;
}

const ToastContext = createContext<ToastContextValue>({
  notify: () => {},
  dismiss: () => {},
});

export function useToast(): ToastContextValue {
  return useContext(ToastContext);
}

interface ToastItemProps {
  toast: ToastRecord;
  onDismiss: (id: string) => void;
}

function ToastItem({ toast, onDismiss }: ToastItemProps) {
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (paused || toast.durationMs <= 0) return;
    const timer = setTimeout(() => onDismiss(toast.id), toast.durationMs);
    return () => clearTimeout(timer);
  }, [paused, toast.durationMs, toast.id, onDismiss]);

  const toneStyles: Record<ToastTone, { border: string; iconColor: string; Icon: typeof Info }> = {
    success: {
      border: 'border-emerald-200 bg-[#F4FBF6] text-emerald-950',
      iconColor: 'text-emerald-700',
      Icon: CheckCircle2,
    },
    error: {
      border: 'border-red-200 bg-[#FEF4F4] text-red-950',
      iconColor: 'text-red-700',
      Icon: AlertCircle,
    },
    info: {
      border: 'border-[var(--border-hairline)] bg-[var(--surface-pure)] text-[var(--ink)]',
      iconColor: 'text-[var(--accent)]',
      Icon: Info,
    },
  };

  const { border, iconColor, Icon } = toneStyles[toast.tone];

  return (
    <div
      data-testid="cms-toast"
      data-toast-tone={toast.tone}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      className={`cms-toast-item pointer-events-auto flex w-full max-w-sm items-start gap-2.5 rounded-xl border px-4 py-3 text-sm shadow-[var(--shadow-popover)] ${border}`}
    >
      <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${iconColor}`} aria-hidden="true" />
      <p className="min-w-0 flex-1 leading-snug">{toast.message}</p>
      <button
        type="button"
        aria-label="Fechar notificação"
        onClick={() => onDismiss(toast.id)}
        className="shrink-0 rounded-sm p-0.5 text-current opacity-70 transition-opacity hover:opacity-100 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--accent)]"
      >
        <X className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  );
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastRecord[]>([]);
  const [announcement, setAnnouncement] = useState('');
  const seqRef = useRef(0);

  const dismiss = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const notify = useCallback((input: ToastInput | string) => {
    const normalized: ToastInput = typeof input === 'string' ? { message: input } : input;
    const message = normalized.message.trim();
    if (!message) return;

    const tone: ToastTone = normalized.tone ?? 'success';
    const durationMs = normalized.durationMs ?? (tone === 'error' ? 6500 : 5000);
    seqRef.current += 1;
    const id = `toast-${seqRef.current}`;

    setToasts((prev) => [...prev.slice(-3), { id, message, tone, durationMs }]);
    setAnnouncement(message);

    // Usa ariaNotify nativo quando disponível no navegador (Modern Web Guidance)
    const nav = typeof navigator !== 'undefined'
      ? (navigator as Navigator & { ariaNotify?: (msg: string) => void })
      : null;
    if (nav && typeof nav.ariaNotify === 'function') {
      try {
        nav.ariaNotify(message);
      } catch {
        // Fallback silencioso para aria-live="polite" abaixo
      }
    }
  }, []);

  return (
    <ToastContext.Provider value={{ notify, dismiss }}>
      {children}

      <div className="visually-hidden" aria-live="polite" aria-atomic="true">
        {announcement}
      </div>

      <div
        role="region"
        aria-label="Notificações"
        className="pointer-events-none fixed top-16 right-4 z-50 flex w-[calc(100vw-2rem)] max-w-sm flex-col gap-2"
      >
        {toasts.map((toast) => (
          <ToastItem key={toast.id} toast={toast} onDismiss={dismiss} />
        ))}
      </div>
    </ToastContext.Provider>
  );
}
