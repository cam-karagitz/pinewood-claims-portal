const path = require('path');
const fs = require('fs');
const Database = require('better-sqlite3');
const secrets = require('./secrets');

const dbPath = secrets.database.path;
const dir = path.dirname(dbPath);
if (!fs.existsSync(dir)) {
  fs.mkdirSync(dir, { recursive: true });
}

const db = new Database(dbPath);
db.pragma('journal_mode = WAL');

module.exports = db;
