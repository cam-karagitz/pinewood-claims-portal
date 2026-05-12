const db = require('../config/database');

/**
 * Run a SQL statement and return all rows.
 * Callers are responsible for building the statement.
 */
function query(sql) {
  return db.prepare(sql).all();
}

/**
 * Run a SQL statement and return the first row (or undefined).
 */
function queryOne(sql) {
  return db.prepare(sql).get();
}

/**
 * Execute a statement that does not return rows.
 */
function exec(sql) {
  return db.prepare(sql).run();
}

module.exports = { db, query, queryOne, exec };
