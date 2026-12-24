/**
 * Espelho dos textos estáveis do `422 PUBLISH_SECRET_SCANNING_BLOCKED` no servidor
 * (`apps/api/src/git/push-protection.ts`: `PUSH_PROTECTION_REMEDY` +
 * `SECRET_SCANNING_BLOCKED_HINT` / `SECRET_SCANNING_BLOCKED_PR_HINT` /
 * `SECRET_SCANNING_BLOCKED_PR_COMPENSATED_HINT`) e a URL de bypass sintética dos
 * fixtures.
 *
 * A UI não reescreve esse texto: `describePublishError` repassa a `message` do servidor
 * (que varia por `stage` — é ela que diz o estado da branch), então os testes da web
 * usam o mesmo texto que a API envia. A fidelidade dos três textos é coberta em
 * `apps/api/tests/publish-secret-scanning-blocked.test.ts`.
 */
const PUSH_PROTECTION_REMEDY =
  'Revise o conteúdo (um blob base64, uma string parecida com token numa citação ou uma URL com `?key=…`) e remova o trecho que parece segredo. Se for um falso positivo: a URL de bypass devolvida pelo GitHub só abre para quem fez o push, e o push do publish é feito pelo GitHub App do CMS (sem identidade de usuário) — quem tem privilégio de bypass precisa refazer o push com a própria identidade e abrir a URL gerada para o push dele; depois publique novamente.';

/** `stage: 'push'` — o `git push` foi recusado (nada foi enviado ao repositório). */
export const SECRET_SCANNING_HINT =
  'O GitHub bloqueou a publicação porque o conteúdo contém algo com aparência de segredo (secret scanning push protection). Nada foi enviado ao repositório. ' +
  PUSH_PROTECTION_REMEDY;

/** `stage: 'pr'` sem compensação — a branch já empurrada NÃO foi removida do remoto. */
export const SECRET_SCANNING_PR_HINT =
  'O GitHub bloqueou a abertura do Pull Request porque o conteúdo contém algo com aparência de segredo (secret scanning push protection) depois que a branch editorial já tinha sido enviada ao repositório — e ela NÃO foi removida: remova a branch editorial manualmente antes de republicar. Nenhum Pull Request foi aberto. ' +
  PUSH_PROTECTION_REMEDY;

/** `stage: 'pr'` compensado — o CMS removeu a branch e nenhum Pull Request foi aberto. */
export const SECRET_SCANNING_PR_COMPENSATED_HINT =
  'O GitHub bloqueou a abertura do Pull Request porque o conteúdo contém algo com aparência de segredo (secret scanning push protection) depois que a branch editorial já tinha sido enviada ao repositório; o CMS removeu a branch e nenhum Pull Request foi aberto. ' +
  PUSH_PROTECTION_REMEDY;

/** URL `unblock-secret` sintética (token fictício) usada nos fixtures. */
export const PUSH_PROTECTION_BYPASS_URL =
  'https://github.com/estudemarxismo/site/security/secret-scanning/unblock-secret/AbCdEfGhIjKlMnOpQrStUvWxYz012345';
