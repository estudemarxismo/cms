import type { User } from '@estudemarxismo/shared';

export type AppEnv = {
  Variables: {
    user: User;
    /** Id de correlação do request (Fase 4.6 / #56) — ver `observability/middleware.ts`. */
    reqId: string;
  };
};
