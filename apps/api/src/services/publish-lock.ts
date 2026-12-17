/**
 * Single-flight lock do publish por revisão (ADR-0010b).
 *
 * O CAS do ADR-0010a (`expectedVersion`) detecta a aba **obsoleta** (conteúdo mais
 * velho), mas **não** o double-click nem duas abas com a **mesma** versão: ambas
 * passam o guard e disputam o mesmo trecho crítico (status → push → PR → tx). A
 * máquina de estados do publish (`canPublishViaPullRequest`, lida em
 * `apps/api/src/routes/publish.ts` **fora** de qualquer lock) não fecha essa janela —
 * a primeira só grava `pr_open` no fim do fluxo, então a segunda também enxerga
 * `in_review` e prossegue.
 *
 * Este módulo fornece um **mutex in-process por `revisionId`**: a primeira requisição
 * adquire; qualquer concorrente para a **mesma** revisão é recusado na hora com
 * **409 `PUBLISH_IN_PROGRESS`** (não entra numa fila — a resposta é imediata e
 * acionável). Rascunhos diferentes têm chaves diferentes e **não** se bloqueiam.
 *
 * **Não é durável.** O registro vive na memória do processo; com múltiplas réplicas
 * duas instâncias não se enxergam. Isso é aceitável no deploy atual (single-instance).
 * A evolução para multi-réplica é trocar este mapa por um **lock durável** (tabela
 * `publish_locks` com TTL/heartbeat ou advisory lock do banco) — dívida rastreada no
 * ADR-0010 (e no runbook de incidentes).
 */

/** Estado de um publish em voo: o instante de início alimenta o `409` acionável. */
interface PublishLockEntry {
  /** Início do publish em voo (ISO-8601), devolvido no corpo do `409`. */
  startedAt: string;
}

/**
 * Registro dos publishes em voo, chaveado por `revisionId`.
 *
 * A entrada é sempre removida no `release` (chamado pelo `finally` do handler) — a
 * comparação por identidade da entrada impede que um `release` atrasado de um publish
 * antigo apague o lock de um publish novo da mesma revisão.
 */
const inFlightPublishes = new Map<string, PublishLockEntry>();

/** Resultado da tentativa de aquisição do single-flight lock de um publish. */
export type PublishLockAcquisition =
  | {
      /** `true` quando o lock foi concedido; libere com `release` (idealmente em `finally`). */
      acquired: true;
      /** Início deste publish em voo (ISO-8601). */
      startedAt: string;
      /** Libera o lock. Idempotente e seguro se chamado depois de um novo lock tomar a vez. */
      release: () => void;
    }
  | {
      /** `false` quando já há um publish em voo para a MESMA revisão. */
      acquired: false;
      /** Início do publish que está em voo — devolvido no `409 PUBLISH_IN_PROGRESS`. */
      startedAt: string;
    };

/**
 * Tenta adquirir o single-flight lock do publish para uma revisão.
 *
 * Sem espera: se já houver um publish em voo para a mesma revisão, devolve
 * `{ acquired: false, startedAt }` para o chamador responder **409
 * `PUBLISH_IN_PROGRESS`** imediatamente (com o instante em que o publish em voo
 * começou). Caso contrário, marca a revisão como em voo e devolve `release`.
 *
 * @param revisionId Identificador da revisão (`content_revisions.id`) que define a chave do lock.
 * @returns `{ acquired: true, startedAt, release }` ou `{ acquired: false, startedAt }`.
 * @example
 * ```ts
 * const lock = acquirePublishLock(id);
 * if (!lock.acquired) {
 *   return c.json({ error: 'PUBLISH_IN_PROGRESS', startedAt: lock.startedAt }, 409);
 * }
 * try {
 *   return await publish();
 * } finally {
 *   lock.release();
 * }
 * ```
 */
export function acquirePublishLock(revisionId: string): PublishLockAcquisition {
  const existing = inFlightPublishes.get(revisionId);
  if (existing) {
    return { acquired: false, startedAt: existing.startedAt };
  }

  const entry: PublishLockEntry = { startedAt: new Date().toISOString() };
  inFlightPublishes.set(revisionId, entry);

  return {
    acquired: true,
    startedAt: entry.startedAt,
    release: () => {
      // Só remove a própria entrada: se um publish posterior já reassumiu a chave,
      // um `release` atrasado deste não pode apagar o lock do novo.
      if (inFlightPublishes.get(revisionId) === entry) {
        inFlightPublishes.delete(revisionId);
      }
    },
  };
}

/**
 * Quantidade de publishes em voo no processo — diagnóstico e asserção de ausência de
 * vazamento em testes (após sucesso/erro, o registro volta a zero).
 *
 * @returns Número de revisões com publish em voo neste processo.
 */
export function activePublishLockCount(): number {
  return inFlightPublishes.size;
}

/**
 * Esvazia o registro de publishes em voo. Uso em **testes** (isolar casos) e no
 * encerramento gracioso do processo; nunca chamado no caminho de request.
 */
export function resetPublishLocks(): void {
  inFlightPublishes.clear();
}
