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

export interface BootGuardDecision {
  ok: boolean;
  message?: string;
}

export function isE2EMockGithubActive(raw: string | undefined): boolean {
  return raw?.trim() === '1';
}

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

export interface EnforceBootOptions {
  log?: (message: string) => void;
  exit?: (code: number) => void;
}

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
