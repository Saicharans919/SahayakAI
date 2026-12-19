import "@testing-library/jest-dom";
import "fake-indexeddb/auto";
import { afterEach } from "vitest";

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

if (typeof window !== "undefined") {
  if (!window.localStorage || typeof window.localStorage.setItem !== "function") {
    Object.defineProperty(window, "localStorage", {
      value: createMemoryStorage(),
      configurable: true,
      writable: true,
    });
  }
  if (!window.sessionStorage || typeof window.sessionStorage.setItem !== "function") {
    Object.defineProperty(window, "sessionStorage", {
      value: createMemoryStorage(),
      configurable: true,
      writable: true,
    });
  }
  Object.defineProperty(window, "scrollTo", {
    value: () => {},
    configurable: true,
    writable: true,
  });
}

afterEach(() => {
  if (typeof window !== "undefined") {
    window.location.hash = "";
    window.localStorage.clear();
    window.sessionStorage.clear();
  }
});
