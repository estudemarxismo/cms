// @vitest-environment jsdom
// Issue #153 / #198 — teste unitário do parse do deep-link da Área do Webmaster
// (spec `docs/specs/redesign-shell-dashboard.md` R11/B7 e UX §2.2). A integração
// (App + tablist + URL) vive em `webmaster-tabs.test.tsx`; aqui a regra pura de
// `parseWebmasterTab`/`readWmParam`/`isMaintenanceDeepLink` é exercitada direto.
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  isMaintenanceDeepLink,
  parseWebmasterTab,
  readWmParam,
} from '../src/components/WebmasterTabs.js';

afterEach(() => {
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

describe('parseWebmasterTab — parse estrito do deep-link ?wm=<slug> (4 abas estruturais)', () => {
  it('aceita exatamente os 4 slugs estruturais e devolve o próprio slug', () => {
    for (const slug of ['header', 'footer', 'categories', 'faq']) {
      expect(parseWebmasterTab(slug)).toBe(slug);
    }
  });

  it('ausente, vazio, desconhecido ou o legado "maintenance" cai em header (padrão R11, sem erro)', () => {
    const invalids = [
      null,
      '',
      'maintenance',
      'desconhecido',
      ' ',
      'faq ',
      ' Header',
      'HEADER',
      'footer/',
    ];
    for (const raw of invalids) {
      expect(parseWebmasterTab(raw), `raw=${JSON.stringify(raw)}`).toBe('header');
    }
  });

  it('não confunde propriedades herdadas de Object.prototype com slugs válidos', () => {
    for (const raw of ['__proto__', 'toString', 'constructor', 'hasOwnProperty']) {
      expect(parseWebmasterTab(raw)).toBe('header');
    }
  });
});

describe('isMaintenanceDeepLink — bookmark legado ?wm=maintenance (D2)', () => {
  it('é true somente para "maintenance"', () => {
    expect(isMaintenanceDeepLink('maintenance')).toBe(true);
    for (const raw of [null, '', 'header', 'footer', 'maintenance ', 'MAINTENANCE']) {
      expect(isMaintenanceDeepLink(raw), `raw=${JSON.stringify(raw)}`).toBe(false);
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

  it('devolve string vazia para ?wm= — o fallback para header fica no parse', () => {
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
