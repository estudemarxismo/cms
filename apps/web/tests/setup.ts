// Setup comum da suíte web (jsdom) no Vitest.
//
// Motivação (flake #71/t_ee817419): os chunks lazy do Estúdio (`React.lazy` +
// `DeferredBoundary`) passam de 1 s quando a suíte roda com o paralelismo default
// (32 workers disputando CPU). O default de 1000 ms do Testing Library
// (`asyncUtilTimeout`) faz `findBy*`/`waitFor` desistirem antes do chunk montar,
// produzindo falhas intermitentes que não são regressão de código.
//
// O orçamento de 5 s é só o teto da espera: um elemento que realmente não
// renderiza continua falhando (com a mesma asserção), apenas depois de 5 s.
import { configure } from '@testing-library/dom';

if (typeof document !== 'undefined') {
  configure({ asyncUtilTimeout: 5_000 });
}
