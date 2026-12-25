import { useEffect, useState, type FormEvent } from 'react';
import { UserPlus } from 'lucide-react';
import { USER_ROLES, type User, type UserRole } from '@estudemarxismo/shared';
import { ApiError, cmsApi } from '../lib/api.js';
import { isPrimaryActionShortcut } from '../lib/shortcuts.js';
import {
  FormField,
  RequiredFieldsLegend,
  SegmentedRadioGroup,
  buildDescribedBy,
  type SegmentedOption,
} from './forms/index.js';
import { useToast } from './ToastProvider.js';

const ROLE_LABELS: Record<UserRole, string> = {
  escritor: 'Escritor',
  revisor: 'Revisor / Editor',
  webmaster: 'Webmaster',
};

const ROLE_OPTIONS: SegmentedOption<UserRole>[] = USER_ROLES.map((r) => ({
  value: r,
  label: ROLE_LABELS[r],
}));

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

interface UsersViewProps {
  currentUser: User;
}

export function UsersView({ currentUser }: UsersViewProps) {
  const { notify } = useToast();
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [role, setRole] = useState<UserRole>('escritor');
  const [submitting, setSubmitting] = useState(false);
  const [formErrors, setFormErrors] = useState<{ email?: string; name?: string }>({});

  async function loadUsers() {
    setLoading(true);
    setError(null);
    try {
      const res = await cmsApi.listUsers();
      setUsers(res.users);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao carregar usuários.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadUsers();
  }, []);

  function validateEmail(raw: string): string | undefined {
    const clean = raw.trim();
    if (!clean || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
      return 'Informe um e-mail válido autorizado no Cloudflare Access.';
    }
    return undefined;
  }

  function validateName(raw: string): string | undefined {
    if (raw.trim().length < 2) {
      return 'Informe um nome com pelo menos 2 caracteres.';
    }
    return undefined;
  }

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    const nextErrors: { email?: string; name?: string } = {
      email: validateEmail(email),
      name: validateName(name),
    };
    setFormErrors(nextErrors);
    if (nextErrors.email || nextErrors.name) {
      const firstInvalidId = nextErrors.email ? 'cms-user-email' : 'cms-user-name';
      document.getElementById(firstInvalidId)?.focus();
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const res = await cmsApi.createUser({
        email: email.trim().toLowerCase(),
        name: name.trim(),
        role,
        active: true,
      });
      setUsers((prev) => [...prev, res.user]);
      setEmail('');
      setName('');
      setRole('escritor');
      notify({
        message: `Usuário ${res.user.email} cadastrado como ${ROLE_LABELS[res.user.role]}.`,
        tone: 'success',
      });
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Não foi possível cadastrar o usuário.';
      setError(msg);
      notify({ message: msg, tone: 'error' });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRoleChange(user: User, nextRole: UserRole) {
    setError(null);
    try {
      const res = await cmsApi.updateUser(user.id, { role: nextRole });
      setUsers((prev) => prev.map((u) => (u.id === user.id ? res.user : u)));
      notify({
        message: `Papel de ${user.name} atualizado para ${ROLE_LABELS[nextRole]}.`,
        tone: 'success',
      });
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Falha ao alterar papel.';
      setError(msg);
      notify({ message: msg, tone: 'error' });
    }
  }

  async function handleToggleActive(user: User) {
    setError(null);
    try {
      const res = await cmsApi.updateUser(user.id, { active: !user.active });
      setUsers((prev) => prev.map((u) => (u.id === user.id ? res.user : u)));
      notify({
        message: `${user.name} foi ${res.user.active ? 'reativado' : 'desativado'} no CMS.`,
        tone: 'success',
      });
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Falha ao atualizar status.';
      setError(msg);
      notify({ message: msg, tone: 'error' });
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--ink)]">
          Equipe e Permissões
        </h1>
        <p className="mt-1 text-sm text-[var(--ink-muted)]">
          Membros com acesso autorizado à Central Editorial.
        </p>
      </div>

      <div className="cms-card p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="font-display text-lg font-semibold">Cadastrar colaborador no CMS</h3>
          <RequiredFieldsLegend />
        </div>
        <p className="mt-1 text-sm text-[var(--ink-muted)]">
          Cadastre o mesmo e-mail incluído na política do <strong>Cloudflare Access</strong> para
          liberar o acesso com o papel correspondente.
        </p>

        <form
          onSubmit={handleCreate}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (isPrimaryActionShortcut(e) && !submitting) {
              e.preventDefault();
              e.stopPropagation();
              e.currentTarget.requestSubmit();
            }
          }}
          noValidate
          className="mt-5 grid gap-4 md:grid-cols-2"
        >
          <FormField
            id="cms-user-email"
            label="E-mail"
            required
            hint="Mesmo endereço liberado na política do Cloudflare Access."
            error={formErrors.email}
          >
            <input
              id="cms-user-email"
              type="email"
              value={email}
              onChange={(e) => {
                const nextVal = e.target.value;
                setEmail(nextVal);
                if (formErrors.email && !validateEmail(nextVal)) {
                  setFormErrors((prev) => ({ ...prev, email: undefined }));
                }
              }}
              onBlur={() => {
                if (email.trim()) {
                  setFormErrors((prev) => ({ ...prev, email: validateEmail(email) }));
                }
              }}
              autoComplete="email"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="colaborador@estudemarxismo.com.br"
              aria-invalid={formErrors.email ? 'true' : 'false'}
              aria-describedby={buildDescribedBy('cms-user-email', {
                hasHint: true,
                hasError: Boolean(formErrors.email),
              })}
              className="cms-input"
              required
            />
          </FormField>

          <FormField
            id="cms-user-name"
            label="Nome"
            required
            hint="Nome exibido nas revisões, histórico e créditos editoriais."
            error={formErrors.name}
          >
            <input
              id="cms-user-name"
              type="text"
              value={name}
              onChange={(e) => {
                const nextVal = e.target.value;
                setName(nextVal);
                if (formErrors.name && !validateName(nextVal)) {
                  setFormErrors((prev) => ({ ...prev, name: undefined }));
                }
              }}
              onBlur={() => {
                if (name.trim()) {
                  setFormErrors((prev) => ({ ...prev, name: validateName(name) }));
                }
              }}
              autoComplete="name"
              placeholder="Nome completo"
              aria-invalid={formErrors.name ? 'true' : 'false'}
              aria-describedby={buildDescribedBy('cms-user-name', {
                hasHint: true,
                hasError: Boolean(formErrors.name),
              })}
              className="cms-input"
              required
            />
          </FormField>

          <SegmentedRadioGroup
            id="cms-user-role"
            name="cms-user-role"
            legend="Papel"
            required
            value={role}
            onChange={setRole}
            options={ROLE_OPTIONS}
            disabled={submitting}
            className="md:col-span-2"
          />

          <div className="md:col-span-2">
            <button
              type="submit"
              disabled={submitting}
              title="Adicionar usuário (Ctrl+Enter)"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-[var(--on-accent)] transition-colors hover:bg-[var(--accent-hover)] disabled:opacity-60"
            >
              <UserPlus className="h-4 w-4" aria-hidden="true" />
              {submitting ? 'Cadastrando...' : 'Adicionar usuário'}
            </button>
          </div>
        </form>

        {error && (
          <p role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800">
            {error}
          </p>
        )}
      </div>

      <div className="cms-card overflow-hidden">
        <div className="border-b border-[var(--border-hairline)] bg-[var(--surface-card)] px-6 py-4">
          <h3 className="font-display text-lg font-semibold">Equipe cadastrada</h3>
        </div>
        {loading ? (
          <div data-testid="users-loading" aria-busy="true" className="space-y-2 p-5">
            {[0, 1, 2].map((row) => (
              <div
                key={row}
                className="h-10 animate-pulse rounded-lg bg-[var(--surface-subtle)] motion-reduce:animate-none"
              />
            ))}
            <span className="sr-only">Carregando usuários…</span>
          </div>
        ) : (
          <div
            className="overflow-x-auto"
            role="region"
            aria-label="Tabela de colaboradores"
            tabIndex={0}
          >
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-[var(--border-hairline)] text-xs font-medium text-[var(--ink-muted)]">
                  <th className="px-6 py-3">Colaborador</th>
                  <th className="px-4 py-3">E-mail</th>
                  <th className="px-4 py-3">Papel</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-6 py-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-hairline)]">
                {users.map((u) => {
                  const isSelf = u.id === currentUser.id;
                  return (
                    <tr key={u.id} className="transition-colors hover:bg-[var(--surface-card)]">
                      <td className="px-6 py-3.5">
                        <div className="flex items-center gap-2.5">
                          <span
                            aria-hidden="true"
                            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--surface-subtle)] font-mono text-[11px] font-semibold text-[var(--ink-secondary)]"
                          >
                            {getInitials(u.name)}
                          </span>
                          <span className="font-medium text-[var(--ink)]">{u.name}</span>
                          {isSelf && (
                            <span className="rounded-full bg-[var(--surface-subtle)] px-2 py-0.5 font-mono text-[10px] text-[var(--ink-muted)]">
                              você
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 font-mono text-xs text-[var(--ink-muted)]">
                        {u.email}
                      </td>
                      <td className="px-4 py-3.5">
                        <select
                          aria-label={`Papel de ${u.name}`}
                          value={u.role}
                          disabled={isSelf}
                          onChange={(e) => void handleRoleChange(u, e.target.value as UserRole)}
                          className="cms-input max-w-44 disabled:opacity-60"
                        >
                          {USER_ROLES.map((r) => (
                            <option key={r} value={r}>
                              {ROLE_LABELS[r]}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-4 py-3.5">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${
                            u.active
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                              : 'border-[var(--border-hairline)] bg-[var(--surface-subtle)] text-[var(--ink-muted)]'
                          }`}
                        >
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${
                              u.active ? 'bg-emerald-600' : 'bg-stone-400'
                            }`}
                          />
                          {u.active ? 'Ativo' : 'Desativado'}
                        </span>
                      </td>
                      <td className="px-6 py-3.5 text-right">
                        <button
                          type="button"
                          disabled={isSelf}
                          onClick={() => void handleToggleActive(u)}
                          className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-pure)] px-3 py-1.5 text-xs font-medium text-[var(--ink-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--ink)] disabled:opacity-50"
                        >
                          {u.active ? 'Desativar' : 'Reativar'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
