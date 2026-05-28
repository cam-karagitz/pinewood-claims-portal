const db = require('../config/database');

/**
 * Run a parameterised SQL statement and return all rows.
 * `params` is bound by better-sqlite3 placeholders — never interpolate
 * untrusted input into `sql`.
 */
function query(sql, params = []) {
  return db.prepare(sql).all(...params);
}

/**
 * Run a parameterised SQL statement and return the first row (or undefined).
 */
function queryOne(sql, params = []) {
  return db.prepare(sql).get(...params);
}

/**
 * Execute a parameterised statement that does not return rows.
 */
function exec(sql, params = []) {
  return db.prepare(sql).run(...params);
}

module.exports = { db, query, queryOne, exec };
