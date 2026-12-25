/**
 * `localStorage` em memória para os testes web (#198).
 *
 * Neste ambiente (jsdom + Node com webstorage experimental) o getter nativo de
 * `localStorage` do Node sombreia o do jsdom e devolve `undefined`. O helper
 * instala um `Storage` completo e determinístico em `window.localStorage` —
 * isolado por arquivo de teste (o `afterEach` chama `.clear()`).
 */
export interface MemoryStorage extends Storage {
  /** Limpa todas as chaves (equivale a `localStorage.clear()`). */
  reset(): void;
}

/** Instala e devolve o `localStorage` em memória (chamar no topo do arquivo de teste). */
export function installMemoryStorage(): MemoryStorage {
  const store = new Map<string, string>();
  const storage: Storage = {
    get length() {
      return store.size;
    },
    clear: () => {
      store.clear();
    },
    getItem: (key: string) => (store.has(key) ? store.get(key)! : null),
    key: (index: number) => Array.from(store.keys())[index] ?? null,
    removeItem: (key: string) => {
      store.delete(key);
    },
    setItem: (key: string, value: string) => {
      store.set(key, String(value));
    },
  };
  Object.defineProperty(window, 'localStorage', {
    value: storage,
    configurable: true,
    writable: true,
  });
  return Object.assign(storage, { reset: () => store.clear() }) as MemoryStorage;
}
