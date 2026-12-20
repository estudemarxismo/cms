/**
 * Allowlist de esquema dos hrefs da estrutura do site (achado W3 do review
 * `docs/reviews/webmaster-endpoints-review.md`, card `t_79fcfaea`).
 *
 * O vetor: `isExternalHref` aceitava **qualquer** esquema (`/^[a-z][a-z0-9+.-]*:/`),
 * então `javascript:alert(1)` e `data:text/html,…` passavam como "link externo"
 * e chegavam ao `navigation.ts`/`faq.ts`/`footer.ts` do portal, onde são
 * renderizados crus em `<a href={item.href}>`.
 *
 * A política passa a ser uma allowlist fechada — `https:`, `http:`, `mailto:`,
 * `tel:`, caminho interno (`/…`) e âncora (`#…`) — e estes casos travam o
 * comportamento nas duas pontas (classificação + `isExternal` derivado).
 */
import { describe, expect, it } from 'vitest';
import {
  classifyHref,
  isAllowedHref,
  isExternalHref,
  normalizeAndValidateInternal,
} from '../src/services/site-routes.js';

describe('classifyHref — allowlist de esquemas do portal', () => {
  it('classifica absolutas permitidas como externas (https, http, mailto, tel)', () => {
    expect(classifyHref('https://www.marxists.org/')).toBe('external');
    expect(classifyHref('HTTPS://WWW.MARXISTS.ORG/')).toBe('external');
    expect(classifyHref('http://localhost:4321/')).toBe('external');
    expect(classifyHref('mailto:contato@estudemarxismo.com.br')).toBe('external');
    expect(classifyHref('mailto:contato@estudemarxismo.com.br?subject=Dúvida')).toBe('external');
    expect(classifyHref('tel:+5511999999999')).toBe('external');
  });

  it('classifica caminhos internos e âncoras', () => {
    expect(classifyHref('/')).toBe('internal');
    expect(classifyHref('/sobre/')).toBe('internal');
    expect(classifyHref('/trilhas/#diagnostico')).toBe('internal');
    expect(classifyHref('/rss.xml')).toBe('internal');
    expect(classifyHref('#conteudo')).toBe('anchor');
  });

  it('recusa esquemas executáveis/ativos (javascript, data, vbscript, file)', () => {
    expect(classifyHref('javascript:alert(1)')).toBeNull();
    expect(classifyHref('JaVaScRiPt:alert(1)')).toBeNull();
    expect(classifyHref(' javascript:alert(1) ')).toBeNull();
    expect(classifyHref('data:text/html,<script>alert(1)</script>')).toBeNull();
    expect(classifyHref('vbscript:msgbox(1)')).toBeNull();
    expect(classifyHref('file:///etc/passwd')).toBeNull();
    expect(classifyHref('blob:https://evil.example/x')).toBeNull();
  });

  it('recusa o bypass por caractere de controle (tab/CR/LF removidos pelo parser de URL)', () => {
    // O parser de URL do browser descarta TAB/CR/LF dentro do href: "java\tscript:"
    // chega ao atributo como "javascript:" — a allowlist tem de ver a forma crua.
    expect(classifyHref('java\tscript:alert(1)')).toBeNull();
    expect(classifyHref('java\nscript:alert(1)')).toBeNull();
    expect(classifyHref('java\rscript:alert(1)')).toBeNull();
    expect(classifyHref('\u0000javascript:alert(1)')).toBeNull();
  });

  it('recusa URL protocol-relative e caminho relativo sem barra inicial', () => {
    // `//evil.example/x` vira "mesmo protocolo, outro host" no browser.
    expect(classifyHref('//evil.example/x')).toBeNull();
    expect(classifyHref('foo/bar')).toBeNull();
    expect(classifyHref('www.marxists.org')).toBeNull();
    expect(classifyHref('?x=1')).toBeNull();
  });

  it('recusa vazio, âncora vazia e absolutas sem destino', () => {
    expect(classifyHref('')).toBeNull();
    expect(classifyHref('   ')).toBeNull();
    expect(classifyHref('#')).toBeNull();
    expect(classifyHref('https://')).toBeNull();
    expect(classifyHref('mailto:')).toBeNull();
  });
});

describe('isAllowedHref / isExternalHref', () => {
  it('isAllowedHref aceita só a allowlist', () => {
    for (const href of [
      'https://www.marxists.org/',
      'http://localhost:4321/',
      'mailto:contato@estudemarxismo.com.br',
      'tel:+5511999999999',
      '/sobre/',
      '#conteudo',
    ]) {
      expect(isAllowedHref(href), href).toBe(true);
    }
    for (const href of ['javascript:alert(1)', 'data:text/html,x', '//evil.example', 'foo', '']) {
      expect(isAllowedHref(href), href).toBe(false);
    }
  });

  it('isExternalHref é derivado da classificação (âncora e interno = false)', () => {
    expect(isExternalHref('https://www.marxists.org/')).toBe(true);
    expect(isExternalHref('mailto:contato@estudemarxismo.com.br')).toBe(true);
    expect(isExternalHref('/sobre/')).toBe(false);
    expect(isExternalHref('#conteudo')).toBe(false);
    // Esquema proibido não é "externo válido": é inválido.
    expect(isExternalHref('javascript:alert(1)')).toBe(false);
  });

  it('o registro de rotas internas continua rejeitando caminho inexistente e protocol-relative', () => {
    expect(normalizeAndValidateInternal('/sobre/')).toBe('/sobre/');
    expect(normalizeAndValidateInternal('/rota-inexistente/')).toBeNull();
    expect(normalizeAndValidateInternal('//evil.example/x')).toBeNull();
  });
});
