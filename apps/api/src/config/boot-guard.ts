/**
 * Guard de boot — recusa iniciar a API em produção quando variáveis de
 * autenticação de desenvolvimento ainda estão definidas (issue #46).
 *
 * Regra: com `NODE_ENV=production`, `DEV_AUTH_EMAIL` NÃO pode estar preenchido.
 * Caso contrário a API registra um erro fatal e encerra com `exit(1)`, evitando
 * subir um servidor de produção com o atalho de login local habilitado.
 */

export interface ProductionBootEnv {
  nodeEnv?: string;
  devAuthEmail?: string;
  /**
   * `E2E_MOCK_GITHUB` (Issue #53): quando `1`, a API troca o cliente GitHub App
   * por um stub que não fala com a rede. Nunca pode rodar em produção.
   */
  e2eMockGithub?: string;
}

/**
 * Veredito do guard de boot.
 */
export interface BootGuardDecision {
  /** `true` quando a configuração é segura para subir. */
  ok: boolean;
  /** Motivo legível quando `ok === false` (exibido no log fatal). */
  message?: string;
}

/**
 * Indica se o stub de GitHub App do E2E está ligado (`E2E_MOCK_GITHUB === '1'`).
 *
 * @param raw Valor cru de `E2E_MOCK_GITHUB`.
 * @returns `true` apenas quando o valor, sem espaços, é exatamente `'1'`.
 */
export function isE2EMockGithubActive(raw: string | undefined): boolean {
  return raw?.trim() === '1';
}

/**
 * Avalia a configuração de boot sem efeitos colaterais (função pura, testável).
 *
 * @param env Ambiente relevante (`NODE_ENV`, `DEV_AUTH_EMAIL`, `E2E_MOCK_GITHUB`).
 * @returns `{ ok: true }` se seguro; senão `{ ok: false, message }` explicando o risco.
 * @example
 * ```ts
 * evaluateProductionBoot({ nodeEnv: 'production', devAuthEmail: 'x@y.z' });
 * // → { ok: false, message: 'Configuração insegura: DEV_AUTH_EMAIL …' }
 * ```
 */
export function evaluateProductionBoot(env: ProductionBootEnv): BootGuardDecision {
  const nodeEnv = env.nodeEnv?.trim() || 'development';
  const devAuthEmail = env.devAuthEmail?.trim();
  if (nodeEnv === 'production' && devAuthEmail) {
    return {
      ok: false,
      message:
        'Configuração insegura: DEV_AUTH_EMAIL está definido com NODE_ENV=production. ' +
        'Remova DEV_AUTH_EMAIL (ou deixe vazio) antes de subir a API em produção.',
    };
  }
  if (nodeEnv === 'production' && isE2EMockGithubActive(env.e2eMockGithub)) {
    return {
      ok: false,
      message:
        'Configuração insegura: E2E_MOCK_GITHUB=1 está definido com NODE_ENV=production. ' +
        'O stub do GitHub App só pode ser usado em dev/E2E — remova a variável.',
    };
  }
  return { ok: true };
}

/**
 * Pontos de injeção para `enforceProductionBoot` (facilitam testar sem encerrar o processo).
 */
export interface EnforceBootOptions {
  /** Destino da mensagem fatal; default: `console.error`. */
  log?: (message: string) => void;
  /** Encerramento; default: `process.exit`. */
  exit?: (code: number) => void;
}

/**
 * Aplica o guard de boot: avalia a configuração e, se insegura, loga o motivo e
 * encerra o processo com código `1` (sem efeitos quando a config é válida).
 *
 * @param env Ambiente relevante para a decisão.
 * @param options Injeção de `log`/`exit` (default: console + `process.exit`).
 * @returns Nada — retorna silenciosamente quando `ok`; caso contrário não retorna (sai).
 */
export function enforceProductionBoot(
  env: ProductionBootEnv,
  options: EnforceBootOptions = {},
): void {
  const decision = evaluateProductionBoot(env);
  if (decision.ok) return;

  const log = options.log ?? ((message: string) => console.error(message));
  const exit = options.exit ?? ((code: number) => process.exit(code));

  log(`[FATAL] ${decision.message}`);
  exit(1);
}
