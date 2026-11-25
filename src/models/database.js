const path = require('path');
const Database = require('better-sqlite3');

// .env читаем здесь, чтобы файл базы находился при любом запуске
require('dotenv').config();

const dbFile = process.env.DB_FILE || 'database.db';
const dbPath = path.join(__dirname, '..', '..', dbFile);

const db = new Database(dbPath);

// WAL ускоряет запись, внешние ключи включаем для связей товаров и категорий
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

// LIKE в SQLite не понимает регистр кириллицы, поэтому поиск по названию идёт через JS
// true/false -> 1/0, чтобы условие работало в SQL
function containsText(value, query) {
  return String(value).toLowerCase().includes(String(query).toLowerCase()) ? 1 : 0;
}

db.function('contains_text', containsText);

module.exports = db;
