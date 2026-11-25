const crypto = require('crypto');
const db = require('./database');

// Имя cookie с сессией администратора и срок её жизни
const COOKIE_NAME = 'domovoy_admin';
const SESSION_HOURS = 8;

// Пароль храним как «соль:хеш», соль у каждого пароля своя
function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return salt + ':' + hash;
}

function verifyPassword(password, stored) {
  const [salt, hash] = String(stored || '').split(':');
  if (!salt || !hash) return false;

  const check = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(hash, 'hex');

  return expected.length === check.length && crypto.timingSafeEqual(expected, check);
}

function createSession(adminId) {
  const token = crypto.randomBytes(32).toString('hex');

  db.prepare(
    `INSERT INTO admin_sessions (token, admin_id, expires_at)
     VALUES (?, ?, datetime('now', 'localtime', '+${SESSION_HOURS} hours'))`
  ).run(token, adminId);

  return token;
}

function getAdminByToken(token) {
  if (!token) return null;

  return db
    .prepare(
      `SELECT admins.id, admins.email, admins.name
       FROM admin_sessions
       JOIN admins ON admins.id = admin_sessions.admin_id
       WHERE admin_sessions.token = ?
         AND admin_sessions.expires_at > datetime('now', 'localtime')`
    )
    .get(token);
}

function destroySession(token) {
  if (token) db.prepare('DELETE FROM admin_sessions WHERE token = ?').run(token);
}

// Читаем cookie без отдельного пакета
function readCookie(req, name) {
  const header = req.headers.cookie || '';

  for (const part of header.split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) return decodeURIComponent(rest.join('='));
  }

  return '';
}

module.exports = {
  COOKIE_NAME,
  SESSION_HOURS,
  hashPassword,
  verifyPassword,
  createSession,
  getAdminByToken,
  destroySession,
  readCookie,
};
