// @vitest-environment jsdom
// Issue #153 — teste unitário do parse do deep-link da Área do Webmaster
// (spec `docs/specs/webmaster-reorganizacao.md` §8 item 3; achado S3 do review
// `webmaster-reorganizacao-review.md`). A integração (App + tablist + URL) vive em
// `webmaster-tabs.test.tsx`; aqui a regra pura de `parseWebmasterTab`/`readWmParam`
// é exercitada direto, sem montar componente nenhum.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseWebmasterTab, readWmParam } from '../src/components/WebmasterTabs.js';

afterEach(() => {
  // Ordem importa: primeiro devolve o `window` real (caso do stub), depois limpa a URL.
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

describe('parseWebmasterTab — parse estrito do deep-link ?wm=<slug>', () => {
  it('aceita exatamente os 5 slugs canônicos e devolve o próprio slug', () => {
    for (const slug of ['maintenance', 'header', 'footer', 'categories', 'faq']) {
      expect(parseWebmasterTab(slug)).toBe(slug);
    }
  });

  it('ausente, vazio ou desconhecido cai em maintenance (caso B1, sem erro)', () => {
    const invalids = [null, '', 'desconhecido', ' ', 'faq ', ' Header', 'HEADER', 'footer/'];
    for (const raw of invalids) {
      expect(parseWebmasterTab(raw), `raw=${JSON.stringify(raw)}`).toBe('maintenance');
    }
  });

  it('não confunde propriedades herdadas de Object.prototype com slugs válidos', () => {
    for (const raw of ['__proto__', 'toString', 'constructor', 'hasOwnProperty']) {
      expect(parseWebmasterTab(raw)).toBe('maintenance');
    }
  });
});

describe('readWmParam — leitura do parâmetro wm na query string', () => {
  it('devolve o valor cru de wm quando presente, preservando os demais parâmetros', () => {
    window.history.replaceState(null, '', '/?wm=footer');
    expect(readWmParam()).toBe('footer');

    window.history.replaceState(null, '', '/?aba=2&wm=faq&x=1');
    expect(readWmParam()).toBe('faq');
  });

  it('devolve string vazia para ?wm= — o fallback para maintenance fica no parse', () => {
    window.history.replaceState(null, '', '/?wm=');
    expect(readWmParam()).toBe('');
  });

  it('devolve null quando ausente, só no hash ou em parâmetro de nome parecido', () => {
    for (const url of ['/', '/?aba=2', '/?wmx=header', '/?wm_x=1', '/#wm=header']) {
      window.history.replaceState(null, '', url);
      expect(readWmParam(), `url=${url}`).toBeNull();
    }
  });

  it('devolve null fora do browser (window ausente)', () => {
    vi.stubGlobal('window', undefined);
    expect(readWmParam()).toBeNull();
  });
});
