/**
 * Identidade técnica e atribuição das publicações do CMS.
 *
 * O `estudemarxismo/site` é privado **hoje**, mas pode virar público; commits e
 * PRs são superfícies **imutáveis** (não há como apagar um e-mail do histórico
 * do Git/GitHub sem reescrita). Por isso nenhum dado pessoal do aprovador entra
 * no commit ou no corpo do PR: o commit é assinado pela identidade técnica do
 * GitHub App e a atribuição humana fica na auditoria interna (`audit_logs`,
 * legível só pelo `webmaster`).
 *
 * Decisão D2 do ADR-0014 (`t_2c87b011`), aplicada primeiro aos 4 routers
 * estruturais do webmaster (achado W5, `t_1568e16a`).
 */

/**
 * Autor dos commits gerados pelo CMS — identidade do App, sem e-mail pessoal.
 *
 * O formato `<slug>[bot]@users.noreply.github.com` é o noreply de bot do
 * GitHub: não identifica pessoa física e não é uma caixa postal real.
 */
export const PUBLISH_COMMIT_IDENTITY = {
  name: 'estude-marxismo-cms[bot]',
  email: 'estude-marxismo-cms[bot]@users.noreply.github.com',
} as const;

/**
 * Linha de atribuição do corpo do PR.
 *
 * Substitui o antigo ``- **Aprovado por:** <nome> (`<e-mail>`)``: nome e e-mail
 * são dados pessoais e o corpo do PR fica exposto para sempre se o repositório
 * virar público. A ação de auditoria gravada no mesmo publish (ex.:
 * `webmaster.navigation.pr_opened`) é o ponteiro estável para quem aprovou.
 *
 * @param auditAction Ação gravada em `audit_logs` no mesmo publish.
 * @returns Linha Markdown sem dado pessoal.
 * @example
 * ```ts
 * approvalTraceLine('webmaster.faq.pr_opened');
 * // → '- **Aprovação:** registrada na auditoria do CMS (`webmaster.faq.pr_opened`)'
 * ```
 */
export function approvalTraceLine(auditAction: string): string {
  return `- **Aprovação:** registrada na auditoria do CMS (\`${auditAction}\`)`;
}
