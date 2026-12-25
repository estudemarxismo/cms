import { LogIn } from 'lucide-react';
import type { AuthConfigResponse, UserRole } from '@estudemarxismo/shared';
import { buildDescribedBy, FormField } from './forms/index.js';
import { isPrimaryActionShortcut } from '../lib/shortcuts.js';
import type { ApiStatus } from './AppVersionFooter.js';

/** Rótulo de papel exibido no seletor de usuários do modo desenvolvimento. */
const ROLE_DISPLAY: Record<UserRole, string> = {
  escritor: 'Escritor',
  revisor: 'Editor',
  webmaster: 'Webmaster',
};

/** Iniciais para o avatar do seletor de usuários do modo desenvolvimento. */
function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'EM';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

/** Props de `LoginScreen` (chunk lazy da tela 11 — isolada, sem sidebar/topbar). */
export interface LoginScreenProps {
  /** Estado do `/api/health` exibido no badge do header. */
  apiStatus: ApiStatus;
  /** Aviso emitido pelo `onAuthFailure` (`Autenticação necessária: …`). */
  authNotice: string | null;
  /** Configuração de auth (`development` habilita o seletor de usuários). */
  authConfig: AuthConfigResponse | null;
  /** E-mail digitado no login local (modo desenvolvimento). */
  devLoginEmail: string;
  /** Erro de validação/login local. */
  devLoginError: string | null;
  /** E-mail em login (desabilita os botões enquanto autentica). */
  signingInEmail: string | null;
  /** Atualiza o e-mail digitado (limpa o erro no App). */
  onDevLoginEmailChange: (value: string) => void;
  /** Dispara o login local (`POST /api/auth/dev-login`). */
  onDevLogin: (email: string) => void;
}

/**
 * Tela de login isolada do CMS (tela 11 — `#35`/R1): nenhum componente do shell
 * (sidebar/topbar/Home) é montado antes da sessão válida.
 *
 * Microcopy final da UX #198 §4: `h1` `Central Editorial · Estude Marxismo`,
 * subtítulo de acesso restrito, status `Sistema no ar` / `Sistema indisponível` /
 * `Verificando sistema…` e o card `Entrar no Painel Editorial` preservado.
 *
 * @param props Estado de auth e handlers do login local (ver `LoginScreenProps`).
 * @returns A tela de login (header + card ou seletor dev).
 * @example
 * ```tsx
 * <Suspense fallback={checkingScreen}>
 *   <LoginScreen apiStatus={apiStatus} authNotice={authNotice} authConfig={authConfig}
 *     devLoginEmail={devLoginEmail} devLoginError={devLoginError}
 *     signingInEmail={signingInEmail} onDevLoginEmailChange={setDevLoginEmail}
 *     onDevLogin={(email) => void handleDevLogin(email)} />
 * </Suspense>
 * ```
 */
export function LoginScreen({
  apiStatus,
  authNotice,
  authConfig,
  devLoginEmail,
  devLoginError,
  signingInEmail,
  onDevLoginEmailChange,
  onDevLogin,
}: LoginScreenProps) {
  return (
    <div
      data-testid="cms-login-screen"
      className="flex min-h-screen flex-col bg-[var(--bg-paper)] text-[var(--ink)]"
    >
      <header className="border-b border-[var(--border-hairline)] bg-[var(--surface-card)]">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-3 px-6 py-3.5">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--accent-soft)] p-1.5">
              <img src="/brand/logo-simbolo.svg" alt="" className="h-6 w-6" />
            </div>
            <div className="min-w-0">
              <h1 className="font-display text-base font-bold tracking-tight">
                Central Editorial · Estude Marxismo
              </h1>
              <p className="text-xs text-[var(--ink-muted)]">
                Acesso restrito a escritores, revisores e webmasters autorizados. Nenhum conteúdo
                interno é exibido antes do login.
              </p>
            </div>
          </div>
          <span
            data-testid="login-api-status"
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--surface-pure)] px-3 py-1 font-mono text-xs"
          >
            <span
              aria-hidden="true"
              className={`h-2 w-2 rounded-full ${
                apiStatus === 'online'
                  ? 'bg-emerald-600'
                  : apiStatus === 'offline'
                    ? 'bg-red-600'
                    : 'bg-amber-400'
              }`}
            />
            {apiStatus === 'online'
              ? 'Sistema no ar'
              : apiStatus === 'offline'
                ? 'Sistema indisponível'
                : 'Verificando sistema…'}
          </span>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center gap-5 px-6 py-10">
        {authNotice && (
          <div
            role="status"
            className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950"
          >
            <strong>Autenticação necessária:</strong> {authNotice}
          </div>
        )}

        {authConfig?.mode === 'development' ? (
          <section data-testid="dev-user-switcher" className="cms-card p-6">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-lg font-semibold">
                  Entrar no CMS (Modo Desenvolvimento)
                </h2>
                <p className="mt-0.5 text-sm text-[var(--ink-muted)]">
                  Faça login com um colaborador cadastrado para acessar o painel editorial.
                </p>
              </div>
              <span className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 font-mono text-[11px] font-medium text-amber-900">
                DEV LOCAL
              </span>
            </div>

            {authConfig.devUsers && authConfig.devUsers.length > 0 && (
              <ul className="divide-y divide-[var(--border-hairline)] overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-pure)]">
                {authConfig.devUsers.map((candidate) => (
                  <li
                    key={candidate.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-[var(--surface-card)]"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--accent-soft)] font-mono text-xs font-semibold text-[var(--accent)]">
                        {getInitials(candidate.name)}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-[var(--ink)]">
                          {candidate.name}
                        </p>
                        <p className="truncate font-mono text-xs text-[var(--ink-muted)]">
                          {candidate.email}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <span className="rounded-full border border-[var(--border-hairline)] bg-[var(--surface-subtle)] px-2.5 py-0.5 text-xs font-medium text-[var(--ink-secondary)]">
                        {ROLE_DISPLAY[candidate.role]}
                      </span>
                      <button
                        type="button"
                        disabled={signingInEmail !== null}
                        aria-label={`Entrar como ${candidate.name}`}
                        onClick={() => onDevLogin(candidate.email)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-[var(--on-accent)] transition-colors hover:bg-[var(--accent-hover)] disabled:opacity-60"
                      >
                        <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
                        {signingInEmail === candidate.email ? 'Entrando...' : 'Entrar'}
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                onDevLogin(devLoginEmail);
              }}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing) return;
                if (isPrimaryActionShortcut(e) && signingInEmail === null) {
                  e.preventDefault();
                  e.stopPropagation();
                  onDevLogin(devLoginEmail);
                }
              }}
              noValidate
              className="mt-4 flex flex-wrap items-end gap-2.5"
            >
              <FormField
                id="dev-login-email"
                label="Ou informe outro e-mail cadastrado"
                error={devLoginError ?? undefined}
                className="min-w-[240px] flex-1"
              >
                <input
                  id="dev-login-email"
                  type="email"
                  value={devLoginEmail}
                  onChange={(e) => onDevLoginEmailChange(e.target.value)}
                  autoComplete="email"
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  aria-invalid={devLoginError ? 'true' : 'false'}
                  aria-describedby={buildDescribedBy('dev-login-email', {
                    hasError: Boolean(devLoginError),
                  })}
                  placeholder="colaborador@estudemarxismo.com.br"
                  className="cms-input"
                />
              </FormField>
              <button
                type="submit"
                disabled={signingInEmail !== null}
                title="Entrar com e-mail (Ctrl+Enter)"
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-control)] bg-[var(--surface-pure)] px-3.5 py-2 text-xs font-semibold text-[var(--ink)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:opacity-60"
              >
                <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
                Entrar com e-mail
              </button>
            </form>
          </section>
        ) : (
          <section className="cms-card space-y-4 p-7 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[var(--accent-soft)] p-2.5">
              <img src="/brand/logo-simbolo.svg" alt="" className="h-7 w-7" />
            </div>
            <div className="space-y-1.5">
              <h2 className="font-display text-xl font-semibold">Entrar no Painel Editorial</h2>
              <p className="text-sm text-[var(--ink-muted)]">
                Este ambiente é restrito a colaboradores autenticados do Estude Marxismo. Nenhum
                conteúdo é exibido antes do login.
              </p>
            </div>
            <div className="pt-1">
              <a
                href="/"
                className="inline-flex items-center gap-2 rounded-lg bg-[var(--accent)] px-5 py-2.5 text-sm font-semibold text-[var(--on-accent)] transition-colors hover:bg-[var(--accent-hover)]"
              >
                <LogIn className="h-4 w-4" aria-hidden="true" />
                Entrar via Cloudflare Access
              </a>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
