/**
 * Tiny reactive store. State is immutable: set() merges a patch and notifies only the
 * subscribers whose selected slice actually changed (compared by reference), so views
 * re-render declaratively instead of every handler calling render functions by hand.
 */
function createStore(initialState) {
  let state = initialState;
  const subscribers = new Set();
  return {
    get: () => state,
    set(patch) {
      const next = { ...state, ...(typeof patch === 'function' ? patch(state) : patch) };
      const previous = state;
      state = next;
      subscribers.forEach(sub => {
        const value = sub.select(next);
        if (sub.always || !sub.values.every((item, index) => Object.is(item, value[index]))) {
          sub.values = value;
          sub.listener(next, previous);
        }
      });
    },
    /** subscribe(['user','enrollments'], listener) re-runs listener when any named key changes. */
    subscribe(keys, listener) {
      const select = current => keys.map(key => current[key]);
      const sub = { select, listener, values: select(state) };
      subscribers.add(sub);
      return () => subscribers.delete(sub);
    }
  };
}
if (typeof module !== 'undefined') module.exports = { createStore };
