import { describe, expect, it } from 'vitest';
import {
  CATEGORY_META,
  CONTENT_TYPES,
  USER_ROLES,
  WEBMASTER_AREAS,
} from '../src/index.js';

describe('@estudemarxismo/shared contratos base', () => {
  it('define os 3 papéis editoriais e administrativos esperados', () => {
    expect(USER_ROLES).toEqual(['escritor', 'revisor', 'webmaster']);
  });

  it('cobre todos os tipos de conteúdo e áreas do Webmaster (incluindo cabeçalho e rodapé)', () => {
    expect(CONTENT_TYPES).toEqual(['textos', 'analises', 'glossario', 'trilhas', 'timeline']);
    expect(WEBMASTER_AREAS).toContain('header');
    expect(WEBMASTER_AREAS).toContain('footer');
    expect(Object.keys(CATEGORY_META)).toHaveLength(6);
  });
});
