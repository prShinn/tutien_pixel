const VisualEffects = (() => {
  let persistentEffectsEnabled = true;

  return Object.freeze({
    arePersistentEffectsEnabled() {
      return persistentEffectsEnabled;
    },

    setPersistentEffectsEnabled(value) {
      persistentEffectsEnabled = Boolean(value);
      return persistentEffectsEnabled;
    },
  });
})();
