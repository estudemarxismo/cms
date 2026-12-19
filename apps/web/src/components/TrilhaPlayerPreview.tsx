import { CheckCircle2 } from 'lucide-react';
import { PROFILE_LABELS, type PerfilTrilha } from '@estudemarxismo/shared';
import type { StructurePreviewProps } from '../lib/structure-preview.js';

/**
 * Pré-visualização **somente leitura** de uma trilha, na forma do player do site
 * (`estudemarxismo-site`: `/trilhas/<slug>/`) — issue #49, Fase 2.4.2.
 *
 * Por que um preview aqui (e não o player do site): o player de aluno vive no
 * **outro repositório** (`estudemarxismo-site`, componentes Astro/React ilhas) e
 * não é um pacote consumível pelo CMS. O que se reutiliza é o **mecanismo de
 * pré-visualização do CMS** (`lazy` + `DeferredBoundary`, ADR-0006) e o
 * **payload** — a mesma fonte que o publish serializa. Não há player paralelo:
 * nada aqui é interativo, não há estado, progresso nem persistência (só a leitura
 * do que o aluno verá). Aderência visual exata ao site exigiria um pacote de UI
 * compartilhado — registrado no relatório da entrega.
 */
export function TrilhaPlayerPreview({ payload }: StructurePreviewProps) {
  const readText = (key: string): string => {
    const raw = payload[key];
    return typeof raw === 'string' ? raw.trim() : '';
  };

  const titulo = readText('titulo') || 'Trilha sem título';
  const resumo = readText('resumo');
  const perfilRaw = readText('perfil');
  const perfilLabel =
    perfilRaw in PROFILE_LABELS ? PROFILE_LABELS[perfilRaw as PerfilTrilha] : perfilRaw;
  const ritmo = readText('ritmo_sugerido');
  const tempoTotal = Number(payload.tempo_total_min);
  const preRequisitos = Array.isArray(payload.pre_requisitos)
    ? (payload.pre_requisitos as unknown[]).map((item) => String(item)).filter(Boolean)
    : [];

  const rawEtapas = Array.isArray(payload.etapas) ? (payload.etapas as unknown[]) : [];
  const etapas = rawEtapas
    .filter((etapa): etapa is Record<string, unknown> => Boolean(etapa) && typeof etapa === 'object')
    .map((etapa) => {
      const quiz =
        etapa.quiz && typeof etapa.quiz === 'object' && !Array.isArray(etapa.quiz)
          ? (etapa.quiz as Record<string, unknown>)
          : null;
      const opcoes = quiz && Array.isArray(quiz.opcoes)
        ? (quiz.opcoes as unknown[]).map((o) => String(o ?? ''))
        : [];
      const respostaCorreta =
        quiz && typeof quiz.resposta_correta === 'number' ? quiz.resposta_correta : -1;
      return {
        ordem: Number(etapa.ordem),
        titulo: typeof etapa.titulo === 'string' ? etapa.titulo : '',
        objetivo: typeof etapa.objetivo === 'string' ? etapa.objetivo : '',
        tempoMin: Number(etapa.tempo_min),
        ref: typeof etapa.ref === 'string' ? etapa.ref : '',
        perguntaReflexao:
          typeof etapa.pergunta_reflexao === 'string' ? etapa.pergunta_reflexao.trim() : '',
        quiz:
          quiz && typeof quiz.pergunta === 'string'
            ? {
                pergunta: quiz.pergunta,
                opcoes,
                respostaCorreta,
                explicacao: typeof quiz.explicacao === 'string' ? quiz.explicacao : '',
              }
            : null,
      };
    })
    .sort((a, b) => (Number.isFinite(a.ordem) ? a.ordem : 0) - (Number.isFinite(b.ordem) ? b.ordem : 0));

  return (
    <section
      aria-label="Pré-visualização da trilha como o aluno vê"
      data-testid="trilha-player-preview"
      className="space-y-5 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-subtle)] p-5"
    >
      <header className="space-y-2">
        {perfilLabel && (
          <span className="inline-block rounded-full border border-[var(--border-hairline)] bg-[var(--surface-pure)] px-2.5 py-0.5 font-mono text-[11px] uppercase tracking-wide text-[var(--ink-muted)]">
            {perfilLabel}
          </span>
        )}
        <h3 className="font-display text-xl font-semibold text-[var(--ink)]">{titulo}</h3>
        {resumo && <p className="text-sm leading-relaxed text-[var(--ink-secondary)]">{resumo}</p>}

        <dl className="flex flex-wrap gap-x-6 gap-y-2 pt-1 text-xs">
          {ritmo && (
            <div>
              <dt className="text-[10px] uppercase text-[var(--ink-muted)]">Ritmo sugerido</dt>
              <dd className="mt-0.5 font-semibold text-[var(--ink)]">{ritmo}</dd>
            </div>
          )}
          {Number.isFinite(tempoTotal) && tempoTotal > 0 && (
            <div>
              <dt className="text-[10px] uppercase text-[var(--ink-muted)]">Tempo total</dt>
              <dd className="mt-0.5 font-semibold text-[var(--ink)]">{tempoTotal} min</dd>
            </div>
          )}
          <div>
            <dt className="text-[10px] uppercase text-[var(--ink-muted)]">Etapas</dt>
            <dd className="mt-0.5 font-semibold text-[var(--ink)]">
              {etapas.length} {etapas.length === 1 ? 'leitura' : 'leituras'}
            </dd>
          </div>
        </dl>

        {preRequisitos.length > 0 && (
          <p className="font-mono text-xs text-[var(--ink-muted)]">
            Pré-requisitos recomendados: {preRequisitos.join(', ')}
          </p>
        )}
      </header>

      <div>
        <h4 className="font-display text-base font-semibold text-[var(--ink)]">
          Roteiro passo a passo
        </h4>

        {etapas.length === 0 ? (
          <p className="mt-2 rounded-lg border border-dashed border-[var(--border-hairline)] px-4 py-5 text-sm text-[var(--ink-muted)]">
            Adicione etapas para ver o roteiro como o aluno o vê.
          </p>
        ) : (
          <ol className="mt-3 space-y-3">
            {etapas.map((etapa, index) => (
              <li
                key={`${etapa.ordem}-${index}`}
                data-testid={`trilha-preview-etapa-${index}`}
                className="space-y-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-pure)] p-4"
              >
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <span className="font-mono text-sm font-semibold text-[var(--accent)]">
                    {String(Number.isFinite(etapa.ordem) ? etapa.ordem : index + 1).padStart(2, '0')}
                  </span>
                  <h5 className="font-display text-base font-semibold text-[var(--ink)]">
                    {etapa.titulo || 'Etapa sem título'}
                  </h5>
                  {Number.isFinite(etapa.tempoMin) && etapa.tempoMin > 0 && (
                    <span className="font-mono text-xs text-[var(--ink-muted)]">
                      {etapa.tempoMin} min
                    </span>
                  )}
                </div>

                {etapa.objetivo && (
                  <p className="text-sm leading-relaxed text-[var(--ink-secondary)]">
                    {etapa.objetivo}
                  </p>
                )}

                {etapa.ref && (
                  <p className="font-mono text-xs text-[var(--ink-muted)]">
                    Conteúdo de origem: {etapa.ref}
                  </p>
                )}

                {(etapa.perguntaReflexao || etapa.quiz) && (
                  <div className="space-y-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-subtle)] p-3">
                    {etapa.perguntaReflexao && (
                      <div>
                        <p className="font-mono text-[10px] font-semibold uppercase tracking-wide text-[var(--ink-muted)]">
                          Pergunta de reflexão
                        </p>
                        <p className="mt-1 text-sm text-[var(--ink)]">{etapa.perguntaReflexao}</p>
                      </div>
                    )}

                    {etapa.quiz && (
                      <div>
                        <p className="font-mono text-[10px] font-semibold uppercase tracking-wide text-[var(--ink-muted)]">
                          Verificação rápida
                        </p>
                        <p className="mt-1 text-sm font-medium text-[var(--ink)]">
                          {etapa.quiz.pergunta}
                        </p>
                        <ul className="mt-2 space-y-1.5">
                          {etapa.quiz.opcoes.map((opcao, optionIndex) => {
                            const isCorrect = optionIndex === etapa.quiz?.respostaCorreta;
                            return (
                              <li
                                key={optionIndex}
                                className={`flex items-start gap-2 rounded-md border px-3 py-1.5 text-sm ${
                                  isCorrect
                                    ? 'border-emerald-300 bg-emerald-50 text-[var(--ink)]'
                                    : 'border-[var(--border-hairline)] bg-[var(--surface-pure)] text-[var(--ink-secondary)]'
                                }`}
                              >
                                <span className="font-mono text-xs font-semibold">
                                  {String.fromCharCode(65 + optionIndex)}.
                                </span>
                                <span className="flex-1">{opcao}</span>
                                {isCorrect && (
                                  <>
                                    <CheckCircle2
                                      className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600"
                                      aria-hidden="true"
                                    />
                                    <span className="sr-only">Alternativa correta</span>
                                  </>
                                )}
                              </li>
                            );
                          })}
                        </ul>
                        {etapa.quiz.explicacao && (
                          <p className="mt-2 text-xs leading-relaxed text-[var(--ink-secondary)]">
                            <strong className="font-semibold">Explicação:</strong>{' '}
                            {etapa.quiz.explicacao}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ol>
        )}
      </div>
    </section>
  );
}
