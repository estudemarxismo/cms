// Helper de a11y automatizada (Issue #54 — Fase 4.4).
//
// A suíte do CMS é Vitest + Testing Library (jsdom); NÃO usamos jest. O
// `vitest-axe` ainda depende dos matchers do jest e está sem manutenção, então
// integramos o `axe-core` diretamente (versão idêntica à de
// `@axe-core/playwright`, pinada em 4.14.1) com um helper mínimo e tipado.
import axe, { type AxeResults, type RunOptions, type Result } from 'axe-core';

/**
 * Conjunto de regras = WCAG 2.1 A/AA + WCAG 2.2 AA
 * (`wcag22aa`; no axe-core 4.14.1 a tag mapeia só `target-size`/2.5.8; mesma tag base do
 * gate e2e). Nível AAA e regras de "best-practice" ficam fora: não são exigidas pela
 * política do projeto.
 *
 * Fora do alcance da automação em jsdom (**verificação manual/Playwright**, registrada em
 * `docs/arquitetura-cms.md`): 2.4.11 (foco não obscurecido) e a medição de 2.5.8 em layout
 * real — o jsdom não tem layout nem pintura, então o `target-size` ali não mede pixels.
 */
export const WCAG_FILTER: RunOptions['runOnly'] = {
  type: 'tag',
  values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'],
};

/**
 * Exclusões justificadas (ver `docs/arquitetura-cms.md` § Política de
 * acessibilidade automatizada):
 *
 * - `color-contrast`: o jsdom não tem layout nem motor de pintura/composição,
 *   então o contraste real de texto×fundo não é computável — o axe devolve
 *   `incomplete`, nunca violação. O contraste é verificado manualmente e no e2e
 *   (Playwright + `@axe-core/playwright`, navegador real) e está materializado nos
 *   tokens WCAG 2.2 AA do design system.
 */
export const DISABLED_RULES: RunOptions['rules'] = {
  'color-contrast': { enabled: false },
};

export interface AxeAuditReport {
  /** Violações com impacto crítico ou sério (o que o gate reprova). */
  blocking: Result[];
  /** Todas as violações encontradas (inclui moderadas/leves). */
  all: Result[];
}

/**
 * Executa o axe sobre `container` e devolve as violações. `blocking` cobre
 * apenas `impact: 'critical' | 'serious'` — o critério de aceite da issue.
 */
export async function auditA11y(container: Element): Promise<AxeAuditReport> {
  const results: AxeResults = await axe.run(container, {
    runOnly: WCAG_FILTER,
    rules: DISABLED_RULES,
    resultTypes: ['violations'],
  });
  const all = results.violations;
  const blocking = all.filter((v) => v.impact === 'critical' || v.impact === 'serious');
  return { blocking, all };
}

/** Formata as violações para uma mensagem de assert legível. */
export function formatViolations(violations: Result[]): string {
  if (violations.length === 0) return 'sem violações';
  return violations
    .map(
      (v) =>
        `• [${v.impact ?? 'n/a'}] ${v.id}: ${v.help} (${v.nodes.length} nó(s)) — ${v.nodes
          .slice(0, 3)
          .map((n) => n.target.join(' '))
          .join(' | ')}`,
    )
    .join('\n');
}
