/**
 * Atribuição das publicações do CMS no corpo do Pull Request.
 *
 * O `estudemarxismo/site` é privado hoje, mas commits e PRs são superfícies
 * **imutáveis** (não há como apagar um e-mail do histórico do Git/GitHub sem
 * reescrita). Por isso a linha de atribuição é **constante**: o commit carrega
 * a identidade técnica do GitHub App (`botCommitIdentity`, em `site-repo.ts`) e
 * a autoria humana fica na auditoria interna (`audit_logs`, legível só pelo
 * `webmaster`) — nenhum nome ou e-mail do ator entra na superfície do repo.
 *
 * Decisão D2-b do ADR-0014 (§8.2): fonte única da string usada pelos **6**
 * fluxos de publicação (publish editorial + 4 routers do webmaster), para que
 * não exista divergência entre eles.
 */

/**
 * Linha canônica de atribuição do corpo do PR (ADR-0014 §8.2/D2-b).
 *
 * Substitui ``- **Aprovado por:** <nome> (`<e-mail>`)``, que expunha dados
 * pessoais numa superfície imutável. Não interpola nada de propósito: a
 * atribuição nominal vive em `audit_logs`, não no repositório.
 *
 * @example
 * ```ts
 * import { PUBLISH_ATTRIBUTION_LINE } from '../git/publish-attribution.js';
 * ['- **Coleção:** `textos`', PUBLISH_ATTRIBUTION_LINE].join('\n');
 * // → '- **Coleção:** `textos`\n- **Gerado por:** GitHub App `estudemarxismo-cms` · autoria humana em `audit_logs` (CMS)'
 * ```
 */
export const PUBLISH_ATTRIBUTION_LINE =
  '- **Gerado por:** GitHub App `estudemarxismo-cms` · autoria humana em `audit_logs` (CMS)';
