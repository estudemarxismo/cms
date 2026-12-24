import { describe, expect, it } from 'vitest';
import { ApiError, describePublishError } from '../src/lib/api.js';

/**
 * Push protection do GitHub → `422 PUBLISH_SECRET_SCANNING_BLOCKED` (card `t_3a447d62`).
 *
 * A UI precisa mostrar a instrução acionável e a **URL de bypass** que o GitHub
 * devolve (sem expor o código cru), e um 422 genérico (`ASTRO_CHECK_FAILED`) tem de
 * continuar exatamente como era.
 */
describe('describePublishError — PUBLISH_SECRET_SCANNING_BLOCKED', () => {
  const BYPASS_URL =
    'https://github.com/estudemarxismo/site/security/secret-scanning/unblock-secret/AbCdEfGhIjKlMnOpQrStUvWxYz012345';

  it('mostra mensagem acionável (segredo/bypass) e a URL de bypass nos detalhes', () => {
    const error = new ApiError(422, 'PUBLISH_SECRET_SCANNING_BLOCKED', 'bloqueado', undefined, {
      error: 'PUBLISH_SECRET_SCANNING_BLOCKED',
      message: 'bloqueado',
      stage: 'push',
      subcode: 'SECRET_SCANNING_BLOCKED',
      bypassUrl: BYPASS_URL,
    });

    const info = describePublishError(error);
    expect(info.message).toMatch(/segredo/i);
    expect(info.message).toMatch(/bypass/i);
    expect(info.details).toHaveLength(1);
    expect(info.details[0]).toContain(BYPASS_URL);
  });

  it('microcopy não manda abrir a URL do push do App: descreve o caminho real (refazer o push com a própria identidade)', () => {
    const error = new ApiError(422, 'PUBLISH_SECRET_SCANNING_BLOCKED', 'bloqueado', undefined, {
      error: 'PUBLISH_SECRET_SCANNING_BLOCKED',
      stage: 'push',
      bypassUrl: BYPASS_URL,
    });

    const info = describePublishError(error);
    // A URL `unblock-secret` gerada pelo push do GitHub App só abre para quem fez o push:
    // a microcopy não pode dizer "peça o bypass usando a URL abaixo" nem "nada foi enviado"
    // para o stage 'pr' (a mensagem vale para os dois stages).
    expect(info.message).not.toMatch(/URL abaixo/i);
    expect(info.message).not.toMatch(/Nada foi enviado ao repositório/);
    expect(info.message).toMatch(/Nenhum Pull Request foi aberto/);
    expect(info.message).toMatch(/GitHub App/);
    expect(info.message).toMatch(/própria identidade/);
    // Nos detalhes a URL vem rotulada como só-válida-para-quem-empurrou.
    expect(info.details[0]).toContain('só abre para quem fez o push');
    expect(info.details[0]).toContain(BYPASS_URL);
  });

  it('sem bypassUrl no corpo não inventa detalhe de URL (contrato estável)', () => {
    const error = new ApiError(422, 'PUBLISH_SECRET_SCANNING_BLOCKED', 'bloqueado', undefined, {
      error: 'PUBLISH_SECRET_SCANNING_BLOCKED',
      bypassUrl: null,
    });

    const info = describePublishError(error);
    expect(info.message).toMatch(/segredo/i);
    expect(info.details).toEqual([]);
  });

  it('422 genérico (ASTRO_CHECK_FAILED) continua como antes', () => {
    const error = new ApiError(422, 'ASTRO_CHECK_FAILED', 'astro falhou', undefined, {
      error: 'ASTRO_CHECK_FAILED',
      outputSummary: 'linha de erro do astro',
    });

    const info = describePublishError(error);
    expect(info.message).toMatch(/astro check/i);
    expect(info.details).toEqual(['linha de erro do astro']);
  });
});
