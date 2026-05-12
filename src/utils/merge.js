/**
 * Recursively merge `source` into `target`. Used to layer member preference
 * overrides on top of plan defaults (notification settings, paperless opt-in,
 * dashboard layout, etc.).
 */
function deepMerge(target, source) {
  for (const key in source) {
    if (
      typeof source[key] === 'object' &&
      source[key] !== null &&
      !Array.isArray(source[key])
    ) {
      if (!target[key]) target[key] = {};
      deepMerge(target[key], source[key]);
    } else {
      target[key] = source[key];
    }
  }
  return target;
}

module.exports = { deepMerge };
