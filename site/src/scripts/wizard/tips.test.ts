import { describe, expect, it } from 'vitest';
import {
  OFFERED_KEY,
  TIPS_KEY,
  answerOffer,
  readState,
  safeStore,
  setOn,
  shouldAutoPlay,
} from './tips.ts';

function memoryStorage(initial: Record<string, string> = {}): Storage {
  const data = new Map<string, string>(Object.entries(initial));
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (k: string) => (data.has(k) ? (data.get(k) as string) : null),
    key: (i: number) => [...data.keys()][i] ?? null,
    removeItem: (k: string) => void data.delete(k),
    setItem: (k: string, v: string) => void data.set(k, String(v)),
  } as Storage;
}

function throwingStorage(): Storage {
  return {
    length: 0,
    clear() {
      throw new Error('blocked');
    },
    getItem() {
      throw new Error('blocked');
    },
    key() {
      throw new Error('blocked');
    },
    removeItem() {
      throw new Error('blocked');
    },
    setItem() {
      throw new Error('blocked');
    },
  } as Storage;
}

// getItem works, setItem throws (old Safari private mode, quota full).
function setFailingStorage(): Storage {
  const base = memoryStorage();
  base.setItem = () => {
    throw new Error('QuotaExceededError');
  };
  return base;
}

const fresh = (initial: Record<string, string> = {}) => {
  const storage = memoryStorage(initial);
  return { storage, store: safeStore(() => storage) };
};

describe('tips state', () => {
  it('reads a fresh store as off with the offer showing', () => {
    expect(readState(fresh().store)).toEqual({ on: false, showOffer: true });
  });

  it('answerOffer(yes) turns tips on and records the offer', () => {
    const { storage, store } = fresh();
    expect(answerOffer(store, true)).toEqual({ on: true, showOffer: false });
    expect(storage.getItem(TIPS_KEY)).toBe('on');
    expect(storage.getItem(OFFERED_KEY)).toBe('1');
  });

  it('answerOffer(no) keeps tips off and records the offer', () => {
    const { storage, store } = fresh();
    expect(answerOffer(store, false)).toEqual({ on: false, showOffer: false });
    expect(storage.getItem(TIPS_KEY)).toBe('off');
    expect(storage.getItem(OFFERED_KEY)).toBe('1');
  });

  it('setOn counts as an answer to the offer', () => {
    const { storage, store } = fresh();
    expect(setOn(store, false)).toEqual({ on: false, showOffer: false });
    expect(storage.getItem(OFFERED_KEY)).toBe('1');
    const second = fresh();
    expect(setOn(second.store, true)).toEqual({ on: true, showOffer: false });
    expect(readState(second.store)).toEqual({ on: true, showOffer: false });
  });

  it.each(['yes', 'true', '', 'ON', 'off'])('reads the value %j as not-on', (value) => {
    const { store } = fresh({ [TIPS_KEY]: value, [OFFERED_KEY]: '1' });
    expect(readState(store)).toEqual({ on: false, showOffer: false });
  });

  it('reads "on" as on', () => {
    const { store } = fresh({ [TIPS_KEY]: 'on' });
    expect(readState(store).on).toBe(true);
  });

  it('a throwing store reads as off, never offers, and answerOffer does not throw', () => {
    const store = safeStore(() => throwingStorage());
    expect(readState(store)).toEqual({ on: false, showOffer: false });
    expect(store.broken).toBe(true);
    expect(() => answerOffer(store, true)).not.toThrow();
    expect(() => setOn(store, true)).not.toThrow();
    expect(readState(store)).toEqual({ on: false, showOffer: false });
  });

  it('a setItem-only failure marks the store broken', () => {
    const store = safeStore(() => setFailingStorage());
    expect(store.broken).toBe(false);
    answerOffer(store, true);
    expect(store.broken).toBe(true);
    const second = safeStore(() => setFailingStorage());
    setOn(second, false);
    expect(second.broken).toBe(true);
  });

  it('a setItem-only failure never shows the offer', () => {
    const store = safeStore(() => setFailingStorage());
    expect(readState(store)).toEqual({ on: false, showOffer: false });
    expect(store.broken).toBe(true);
  });

  it('a healthy fresh store still offers, and the probe writes only the switch key', () => {
    const { storage, store } = fresh();
    expect(readState(store)).toEqual({ on: false, showOffer: true });
    expect(storage.getItem(TIPS_KEY)).toBe('off');
    expect(storage.getItem(OFFERED_KEY)).toBeNull();
  });

  it('on a broken store the session keeps tips on, but a fresh read is off', () => {
    const storage = setFailingStorage();
    const store = safeStore(() => storage);
    // answerOffer returns the answer for this session even though nothing was saved.
    expect(answerOffer(store, true)).toEqual({ on: true, showOffer: false });
    expect(readState(safeStore(() => storage))).toEqual({ on: false, showOffer: false });
  });

  it('a thunk that throws (getter on window) is caught too', () => {
    const store = safeStore(() => {
      throw new Error('SecurityError');
    });
    expect(readState(store)).toEqual({ on: false, showOffer: false });
    expect(store.broken).toBe(true);
    expect(() => store.set('a', 'b')).not.toThrow();
  });

  it('once broken, get returns null and set does nothing', () => {
    let calls = 0;
    const storage = memoryStorage({ [TIPS_KEY]: 'on' });
    let fail = false;
    const store = safeStore(() => {
      calls += 1;
      if (fail) throw new Error('x');
      return storage;
    });
    expect(store.get(TIPS_KEY)).toBe('on');
    fail = true;
    expect(store.get(TIPS_KEY)).toBeNull();
    expect(store.broken).toBe(true);
    fail = false;
    store.set(TIPS_KEY, 'off');
    expect(storage.getItem(TIPS_KEY)).toBe('on');
    expect(store.get(TIPS_KEY)).toBeNull();
    expect(calls).toBe(2);
  });
});

describe('shouldAutoPlay', () => {
  const base = { on: true, stepId: 'students', toured: new Set<string>(), activeTag: 'H2' as string | null };

  it('plays when on, new step, focus on a heading', () => {
    expect(shouldAutoPlay(base)).toBe(true);
  });
  it('plays with no active element', () => {
    expect(shouldAutoPlay({ ...base, activeTag: null })).toBe(true);
  });
  it('does not play when tips are off', () => {
    expect(shouldAutoPlay({ ...base, on: false })).toBe(false);
  });
  it('does not play twice for one step', () => {
    expect(shouldAutoPlay({ ...base, toured: new Set(['students']) })).toBe(false);
  });
  it.each(['INPUT', 'SELECT', 'TEXTAREA'])('does not play while focus is in %s', (tag) => {
    expect(shouldAutoPlay({ ...base, activeTag: tag })).toBe(false);
  });
});
