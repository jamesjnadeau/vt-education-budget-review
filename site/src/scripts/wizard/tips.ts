// Pure rules for the guided tips: on/off, the first-visit offer and auto-play.
// No DOM. Storage is passed in so tests can use an in-memory or throwing store.

export const TIPS_KEY = 'vtsb-tips';
export const OFFERED_KEY = 'vtsb-tips-offered';

export interface TipsStore {
  get(key: string): string | null;
  set(key: string, value: string): void;
}

export interface TipsState {
  on: boolean;
  showOffer: boolean;
}

/** Wraps every storage call in try/catch. After any throw, `broken` is true:
 *  `get` returns null and `set` does nothing. The thunk is called per use, so a
 *  `window.localStorage` getter that throws is caught too. */
export function safeStore(storage: () => Storage): TipsStore & { broken: boolean } {
  const store = {
    broken: false,
    get(key: string): string | null {
      if (store.broken) return null;
      try {
        return storage().getItem(key);
      } catch {
        store.broken = true;
        return null;
      }
    },
    set(key: string, value: string): void {
      if (store.broken) return;
      try {
        storage().setItem(key, value);
      } catch {
        store.broken = true;
      }
    },
  };
  return store;
}

export function readState(store: TipsStore & { broken: boolean }): TipsState {
  const on = store.get(TIPS_KEY) === 'on';
  const offered = store.get(OFFERED_KEY);
  return { on, showOffer: offered === null && !store.broken };
}

export function setOn(store: TipsStore, on: boolean): TipsState {
  store.set(TIPS_KEY, on ? 'on' : 'off');
  store.set(OFFERED_KEY, '1');
  return { on, showOffer: false };
}

export function answerOffer(store: TipsStore, yes: boolean): TipsState {
  return setOn(store, yes);
}

export function shouldAutoPlay(input: {
  on: boolean;
  stepId: string;
  toured: ReadonlySet<string>;
  activeTag: string | null;
}): boolean {
  if (!input.on) return false;
  if (input.toured.has(input.stepId)) return false;
  return input.activeTag !== 'INPUT' && input.activeTag !== 'SELECT' && input.activeTag !== 'TEXTAREA';
}
