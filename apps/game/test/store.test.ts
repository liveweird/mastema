import { afterEach, describe, expect, it, vi } from 'vitest';
import { createStore } from '../src/store/store';
import { fakeStorage } from './fake-storage';

/** What the browser throws where a page may not store, or has no room left. */
const refuse = (): never => {
  throw new Error('refused');
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the store', () => {
  // Another project on the same origin must not be read, written or removed.
  it('keeps every key under mastema.', () => {
    const storage = fakeStorage({ settings: 'another project', 'mastema.old': 'gone soon' });
    const store = createStore(() => storage);

    expect(store.read('settings')).toBeNull();
    expect(store.write('settings', 'ours')).toBe(true);
    store.remove('old');

    expect(Object.fromEntries(storage.items)).toEqual({
      settings: 'another project',
      'mastema.settings': 'ours',
    });
    expect(store.read('settings')).toBe('ours');
  });

  it('reads nothing where nothing was written', () => {
    expect(createStore(() => fakeStorage()).read('settings')).toBeNull();
  });

  // A browser that keeps a page from storing throws as `localStorage` itself is asked for.
  it('does without a storage that may not be reached', () => {
    const store = createStore(refuse);

    expect(store.read('settings')).toBeNull();
    expect(store.write('settings', 'ours')).toBe(false);
    expect(() => {
      store.remove('settings');
    }).not.toThrow();
  });

  it('does without a storage whose every call throws', () => {
    const store = createStore(() => ({ getItem: refuse, setItem: refuse, removeItem: refuse }));

    expect(store.read('settings')).toBeNull();
    expect(store.write('settings', 'ours')).toBe(false);
    expect(() => {
      store.remove('settings');
    }).not.toThrow();
  });

  it('keeps its texts in localStorage when it is given no other', () => {
    const storage = fakeStorage();
    vi.stubGlobal('localStorage', storage);

    expect(createStore().write('settings', 'ours')).toBe(true);
    expect(storage.items.get('mastema.settings')).toBe('ours');
  });
});
