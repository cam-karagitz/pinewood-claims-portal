/**
 * Recursively merge `source` into `target`. Used to layer member preference
 * overrides on top of plan defaults (notification settings, paperless opt-in,
 * dashboard layout, etc.).
 *
 * Refuses to walk into `__proto__`, `constructor`, or `prototype` keys so a
 * malicious payload cannot pollute Object.prototype.
 */
const BLOCKED_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function deepMerge(target, source) {
  if (!source || typeof source !== 'object') return target;
  for (const key of Object.keys(source)) {
    if (BLOCKED_KEYS.has(key)) continue;
    const value = source[key];
    if (
      typeof value === 'object' &&
      value !== null &&
      !Array.isArray(value)
    ) {
      if (!target[key] || typeof target[key] !== 'object') target[key] = {};
      deepMerge(target[key], value);
    } else {
      target[key] = value;
    }
  }
  return target;
}

module.exports = { deepMerge };
