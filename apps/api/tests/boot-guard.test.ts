import { describe, expect, it, vi } from 'vitest';
import {
  enforceProductionBoot,
  evaluateProductionBoot,
  isE2EMockGithubActive,
} from '../src/config/boot-guard.js';

describe('Guard de boot — NODE_ENV/DEV_AUTH_EMAIL (issue #46)', () => {
  it('permite quando NODE_ENV=production e DEV_AUTH_EMAIL vazio/ausente', () => {
    expect(evaluateProductionBoot({ nodeEnv: 'production' }).ok).toBe(true);
    expect(evaluateProductionBoot({ nodeEnv: 'production', devAuthEmail: '' }).ok).toBe(true);
    expect(evaluateProductionBoot({ nodeEnv: 'production', devAuthEmail: '   ' }).ok).toBe(true);
  });

  it('permite quando NODE_ENV=development mesmo com DEV_AUTH_EMAIL definido', () => {
    expect(
      evaluateProductionBoot({ nodeEnv: 'development', devAuthEmail: 'dev@estudemarxismo.test' })
        .ok,
    ).toBe(true);
  });

  it('permite quando DEV_AUTH_EMAIL está definido mas NODE_ENV não é produção', () => {
    expect(evaluateProductionBoot({ devAuthEmail: 'dev@estudemarxismo.test' }).ok).toBe(true);
  });

  it('recusa quando NODE_ENV=production e DEV_AUTH_EMAIL está definido', () => {
    const decision = evaluateProductionBoot({
      nodeEnv: 'production',
      devAuthEmail: 'dev@estudemarxismo.test',
    });
    expect(decision.ok).toBe(false);
    expect(decision.message).toContain('DEV_AUTH_EMAIL');
  });

  it('enforceProductionBoot aborta com exit(1) e log fatal em produção insegura', () => {
    const log = vi.fn();
    const exit = vi.fn();

    enforceProductionBoot(
      { nodeEnv: 'production', devAuthEmail: 'dev@estudemarxismo.test' },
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
    enforceProductionBoot({ nodeEnv: 'development', devAuthEmail: 'dev@estudemarxismo.test' }, { log, exit });

    expect(exit).not.toHaveBeenCalled();
    expect(log).not.toHaveBeenCalled();
  });

  // Issue #53 — o stub de GitHub do E2E nunca pode ser alcançável em produção.
  it('permite E2E_MOCK_GITHUB=1 fora de produção', () => {
    expect(evaluateProductionBoot({ e2eMockGithub: '1' }).ok).toBe(true);
    expect(evaluateProductionBoot({ nodeEnv: 'development', e2eMockGithub: '1' }).ok).toBe(true);
    expect(evaluateProductionBoot({ nodeEnv: 'test', e2eMockGithub: '1' }).ok).toBe(true);
  });

  it('recusa E2E_MOCK_GITHUB=1 com NODE_ENV=production', () => {
    const decision = evaluateProductionBoot({
      nodeEnv: 'production',
      e2eMockGithub: '1',
    });
    expect(decision.ok).toBe(false);
    expect(decision.message).toContain('E2E_MOCK_GITHUB');
  });

  it('ignora valores que não são exatamente "1" em E2E_MOCK_GITHUB', () => {
    expect(evaluateProductionBoot({ nodeEnv: 'production', e2eMockGithub: '0' }).ok).toBe(true);
    expect(evaluateProductionBoot({ nodeEnv: 'production', e2eMockGithub: '' }).ok).toBe(true);
    expect(evaluateProductionBoot({ nodeEnv: 'production', e2eMockGithub: 'true' }).ok).toBe(true);
    expect(isE2EMockGithubActive(' 1 ')).toBe(true);
    expect(isE2EMockGithubActive(undefined)).toBe(false);
  });

  it('enforceProductionBoot aborta quando o stub do E2E está ligado em produção', () => {
    const log = vi.fn();
    const exit = vi.fn();

    enforceProductionBoot({ nodeEnv: 'production', e2eMockGithub: '1' }, { log, exit });

    expect(exit).toHaveBeenCalledWith(1);
    expect(log.mock.calls[0][0]).toContain('E2E_MOCK_GITHUB');
  });
});
