import { describe, expect, it, vi } from 'vitest';
import {
  enforceProductionBoot,
  evaluateProductionBoot,
} from '../src/config/boot-guard.js';

describe('Guard de boot — NODE_ENV/DEV_AUTH_EMAIL (issue #46)', () => {
  it('permite quando NODE_ENV=production e DEV_AUTH_EMAIL vazio/ausente', () => {
    expect(evaluateProductionBoot({ nodeEnv: 'production' }).ok).toBe(true);
    expect(evaluateProductionBoot({ nodeEnv: 'production', devAuthEmail: '' }).ok).toBe(true);
    expect(evaluateProductionBoot({ nodeEnv: 'production', devAuthEmail: '   ' }).ok).toBe(true);
  });

  it('permite quando NODE_ENV=development mesmo com DEV_AUTH_EMAIL definido', () => {
    expect(
      evaluateProductionBoot({ nodeEnv: 'development', devAuthEmail: 'dev@estudemarxismo.com.br' })
        .ok,
    ).toBe(true);
  });

  it('permite quando DEV_AUTH_EMAIL está definido mas NODE_ENV não é produção', () => {
    expect(evaluateProductionBoot({ devAuthEmail: 'dev@estudemarxismo.com.br' }).ok).toBe(true);
  });

  it('recusa quando NODE_ENV=production e DEV_AUTH_EMAIL está definido', () => {
    const decision = evaluateProductionBoot({
      nodeEnv: 'production',
      devAuthEmail: 'dev@estudemarxismo.com.br',
    });
    expect(decision.ok).toBe(false);
    expect(decision.message).toContain('DEV_AUTH_EMAIL');
  });

  it('enforceProductionBoot aborta com exit(1) e log fatal em produção insegura', () => {
    const log = vi.fn();
    const exit = vi.fn();

    enforceProductionBoot(
      { nodeEnv: 'production', devAuthEmail: 'dev@estudemarxismo.com.br' },
      { log, exit },
    );

    expect(exit).toHaveBeenCalledWith(1);
    expect(log).toHaveBeenCalledTimes(1);
    expect(log.mock.calls[0][0]).toContain('[FATAL]');
  });

  it('enforceProductionBoot não aborta quando a configuração é segura', () => {
    const log = vi.fn();
    const exit = vi.fn();

    enforceProductionBoot({ nodeEnv: 'production' }, { log, exit });
    enforceProductionBoot({ nodeEnv: 'development', devAuthEmail: 'dev@x.com' }, { log, exit });

    expect(exit).not.toHaveBeenCalled();
    expect(log).not.toHaveBeenCalled();
  });
});
