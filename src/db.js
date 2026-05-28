const db = require('../config/database');

/**
 * Thin wrappers around better-sqlite3. All callers MUST pass parameters via
 * the `params` array — never interpolate user input into `sql`.
 */
function query(sql, params = []) {
  return db.prepare(sql).all(...params);
}

function queryOne(sql, params = []) {
  return db.prepare(sql).get(...params);
}

function exec(sql, params = []) {
  return db.prepare(sql).run(...params);
}

module.exports = { db, query, queryOne, exec };
