import type { User } from '@estudemarxismo/shared';

/**
 * Ambiente Hono (`Hono<AppEnv>`) usado por todos os handlers da API: declara as
 * variáveis que os middlewares injetam no contexto do request.
 */
export type AppEnv = {
  Variables: {
    user: User;
    /** Id de correlação do request (Fase 4.6 / #56) — ver `observability/middleware.ts`. */
    reqId: string;
  };
};
