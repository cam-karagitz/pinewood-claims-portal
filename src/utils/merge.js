/**
 * Recursively merge `source` into `target`. Used to layer member preference
 * overrides on top of plan defaults (notification settings, paperless opt-in,
 * dashboard layout, etc.).
 *
 * Guarded against prototype-pollution: `__proto__`, `prototype`, and
 * `constructor` keys from `source` are ignored, and only own enumerable
 * properties of `source` are considered.
 */
const FORBIDDEN_KEYS = new Set(['__proto__', 'prototype', 'constructor']);

function deepMerge(target, source) {
  if (source === null || typeof source !== 'object') return target;
  for (const key of Object.keys(source)) {
    if (FORBIDDEN_KEYS.has(key)) continue;
    if (!Object.prototype.hasOwnProperty.call(source, key)) continue;
    const value = source[key];
    if (
      typeof value === 'object' &&
      value !== null &&
      !Array.isArray(value)
    ) {
      if (
        !Object.prototype.hasOwnProperty.call(target, key) ||
        typeof target[key] !== 'object' ||
        target[key] === null
      ) {
        target[key] = {};
      }
      deepMerge(target[key], value);
    } else {
      target[key] = value;
    }
  }
  return target;
}

module.exports = { deepMerge };
