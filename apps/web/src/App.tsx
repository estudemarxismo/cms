import { useEffect, useState } from 'react';
import { CATEGORY_META, CONTENT_TYPES, WEBMASTER_AREAS, type CategoryId } from '@estudemarxismo/shared';

const CONTENT_LABELS: Record<(typeof CONTENT_TYPES)[number], string> = {
  textos: 'Textos Clássicos',
  analises: 'Análises & Dossiês',
  glossario: 'Glossário',
  trilhas: 'Trilhas & Quizzes',
  timeline: 'Linha do Tempo',
};

const WEBMASTER_LABELS: Record<(typeof WEBMASTER_AREAS)[number], string> = {
  header: 'Cabeçalho (SiteHeader)',
  footer: 'Rodapé (SiteFooter)',
  navigation: 'Menus & Navegação',
  categories: 'Categorias & Cores',
  faq: 'FAQ & Institucionais',
};

export function App() {
  const [apiStatus, setApiStatus] = useState<'checking' | 'online' | 'offline'>('checking');

  useEffect(() => {
    fetch('/api/health')
      .then((res) => (res.ok ? setApiStatus('online') : setApiStatus('offline')))
      .catch(() => setApiStatus('offline'));
  }, []);

  return (
    <div className="min-h-screen bg-[var(--bg-paper)] text-[var(--ink)]">
      <header className="border-b border-[var(--border-hairline)] bg-[var(--surface-card)]">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <div>
            <p className="font-mono text-xs uppercase tracking-widest text-[var(--accent)]">
              Atlas Dialético · CMS
            </p>
            <h1 className="text-xl font-bold tracking-tight">Estude Marxismo — Painel Editorial</h1>
          </div>
          <span className="rounded-sm border border-[var(--border-hairline)] px-3 py-1 font-mono text-xs">
            API: {apiStatus}
          </span>
        </div>
      </header>

      <main className="mx-auto grid max-w-6xl gap-6 px-6 py-8 md:grid-cols-2">
        <section className="rounded-sm border border-[var(--border-hairline)] bg-[var(--surface-card)] p-6">
          <h2 className="mb-3 text-lg font-semibold">Área Editorial</h2>
          <p className="mb-4 text-sm text-[var(--ink-muted)]">
            Criação e revisão de acervo com validação Zod e envio direto via Pull Request para{' '}
            <code>estudemarxismo/site</code>.
          </p>
          <ul className="space-y-2 text-sm">
            {CONTENT_TYPES.map((type) => (
              <li
                key={type}
                className="flex items-center justify-between rounded-sm border border-[var(--border-hairline)] px-3 py-2"
              >
                <span>{CONTENT_LABELS[type]}</span>
                <span className="font-mono text-xs text-[var(--ink-muted)]">{type}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="rounded-sm border border-[var(--border-hairline)] bg-[var(--surface-card)] p-6">
          <h2 className="mb-3 text-lg font-semibold">Área do Webmaster</h2>
          <p className="mb-4 text-sm text-[var(--ink-muted)]">
            Gestão estrutural do portal: cabeçalho, rodapé, menus, categorias e páginas institucionais.
          </p>
          <ul className="space-y-2 text-sm">
            {WEBMASTER_AREAS.map((area) => (
              <li
                key={area}
                className="flex items-center justify-between rounded-sm border border-[var(--border-hairline)] px-3 py-2"
              >
                <span>{WEBMASTER_LABELS[area]}</span>
                <span className="font-mono text-xs text-[var(--ink-muted)]">{area}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="rounded-sm border border-[var(--border-hairline)] bg-[var(--surface-card)] p-6 md:col-span-2">
          <h2 className="mb-3 text-lg font-semibold">Categorias do Atlas</h2>
          <div className="flex flex-wrap gap-2">
            {(Object.keys(CATEGORY_META) as CategoryId[]).map((id) => (
              <span
                key={id}
                className="inline-flex items-center gap-2 rounded-sm border border-[var(--border-hairline)] px-3 py-1.5 text-xs font-medium"
              >
                <span
                  className="inline-block h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: CATEGORY_META[id].color }}
                />
                {CATEGORY_META[id].label}
              </span>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}
