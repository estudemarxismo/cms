import { describe, expect, it } from 'vitest';
import type { Draft, EditorialStatus, User, UserRole } from '@estudemarxismo/shared';
import {
  canEditRevision,
  canPublishViaPullRequest,
  canTransitionStatus,
  isWorkflowTransitionAllowed,
  labelStatus,
} from '../src/services/editorial-workflow.js';

/**
 * Issue #72 (Fase 6) — testes adicionais para matar mutantes sobreviventes da
 * máquina de estados (`editorial-workflow.ts`). Cobrem ramos de papel/autoria,
 * o alvo Webmaster e as mensagens de recusa que os testes de rota não fixavam.
 */

function makeUser(role: UserRole, id = 'u-1'): User {
  return { id, role } as unknown as User;
}

function makeDraft(overrides: Partial<Draft> & { targetType?: string } = {}): Draft {
  return {
    id: 'd-1',
    targetType: 'glossario',
    slug: 'mais-valia',
    title: 'Mais-valia',
    status: 'draft',
    authorId: 'u-1',
    reviewerId: null,
    prNumber: null,
    prUrl: null,
    deletedAt: null,
    ...overrides,
  } as unknown as Draft;
}

describe('#72 — canTransitionStatus (ramos de papel/autoria e alvo Webmaster)', () => {
  it('recusa quando o status alvo é igual ao atual, com motivo explícito', () => {
    const result = canTransitionStatus(
      makeUser('webmaster'),
      makeDraft({ status: 'draft' }),
      'draft',
    );
    expect(result.allowed).toBe(false);
    expect(result.reason).toBe('O rascunho já está neste status.');
  });

  it('recusa transição de item estrutural quando o autor não é webmaster', () => {
    const result = canTransitionStatus(
      makeUser('revisor'),
      makeDraft({ targetType: 'footer', status: 'draft' }),
      'in_review',
    );
    expect(result.allowed).toBe(false);
    expect(result.reason).toContain('webmasters');
  });

  it('permite ao webmaster transicionar um item estrutural válido', () => {
    const result = canTransitionStatus(
      makeUser('webmaster'),
      makeDraft({ targetType: 'footer', status: 'draft' }),
      'in_review',
    );
    expect(result.allowed).toBe(true);
  });

  it('escritor não pode alterar rascunho de outro autor', () => {
    const result = canTransitionStatus(
      makeUser('escritor', 'me'),
      makeDraft({ status: 'draft', authorId: 'outro' }),
      'in_review',
    );
    expect(result.allowed).toBe(false);
    expect(result.reason).toBe('Escritores só podem alterar os próprios rascunhos.');
  });

  it('escritor não pode saltar de archived para in_review (só restaurar para draft)', () => {
    const result = canTransitionStatus(
      makeUser('escritor'),
      makeDraft({ status: 'archived', authorId: 'u-1' }),
      'in_review',
    );
    expect(result.allowed).toBe(false);
    expect(typeof result.reason).toBe('string');
    expect(result.reason).toContain('revisão, arquivar ou restaurar');
  });

  it('escritor pode restaurar o próprio rascunho arquivado (archived → draft)', () => {
    const result = canTransitionStatus(
      makeUser('escritor'),
      makeDraft({ status: 'archived' as EditorialStatus, authorId: 'u-1' }),
      'draft',
    );
    expect(result.allowed).toBe(true);
  });

  it('escritor NÃO pode reverter um rascunho em revisão para draft (só archived restaura)', () => {
    const result = canTransitionStatus(
      makeUser('escritor'),
      makeDraft({ status: 'in_review' as EditorialStatus, authorId: 'u-1' }),
      'draft',
    );
    expect(result.allowed).toBe(false);
  });

  it('revisor não pode fazer salto estrutural inválido (draft → published)', () => {
    const result = canTransitionStatus(
      makeUser('revisor'),
      makeDraft({ status: 'draft' }),
      'published',
    );
    expect(result.allowed).toBe(false);
    expect(result.reason).toBe('Transição de "draft" para "published" não permitida.');
  });
});

describe('#72 — isWorkflowTransitionAllowed e labelStatus', () => {
  it('mesmo status nunca é transição válida', () => {
    expect(isWorkflowTransitionAllowed('draft', 'draft')).toBe(false);
    expect(isWorkflowTransitionAllowed('archived', 'archived')).toBe(false);
  });

  it('transições da tabela são permitidas; fora dela, não', () => {
    expect(isWorkflowTransitionAllowed('draft', 'in_review')).toBe(true);
    expect(isWorkflowTransitionAllowed('draft', 'published')).toBe(false);
    expect(isWorkflowTransitionAllowed('archived', 'draft')).toBe(true);
  });

  it('rótulo PT-BR e fallback para valor desconhecido', () => {
    expect(labelStatus('in_review')).toBe('Em revisão');
    expect(labelStatus('zzz' as EditorialStatus)).toBe('zzz');
  });
});

describe('#72 — mensagens de publicação/edição por status', () => {
  it('canPublishViaPullRequest recusa fora de in_review/pr_open citando o pr_open', () => {
    expect(canPublishViaPullRequest('in_review').allowed).toBe(true);
    expect(canPublishViaPullRequest('pr_open').allowed).toBe(true);

    const blocked = canPublishViaPullRequest('draft');
    expect(blocked.allowed).toBe(false);
    expect(blocked.reason).toContain('Rascunho');
    expect(blocked.reason).toContain('PR aberto');
    expect(blocked.reason).toContain('atualizar o mesmo Pull Request');
  });

  it('canEditRevision bloqueia published/pr_open com o motivo de abrir NOVA revisão', () => {
    expect(canEditRevision('draft').allowed).toBe(true);
    expect(canEditRevision('in_review').allowed).toBe(true);

    for (const status of ['published', 'pr_open'] as EditorialStatus[]) {
      const blocked = canEditRevision(status);
      expect(blocked.allowed).toBe(false);
      expect(blocked.reason).toContain('NOVA revisão');
      expect(blocked.reason).toContain('incorporado ao repositório do site');
    }
    // O rótulo do status compõe a mensagem (não pode virar string vazia).
    expect(canEditRevision('published').reason).toContain('Publicado');
    expect(canEditRevision('pr_open').reason).toContain('PR aberto');
  });
});
