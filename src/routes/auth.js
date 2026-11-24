const crypto = require('crypto');
const express = require('express');
const db = require('../models/database');
const { hashPassword, verifyPassword, readCookie } = require('../models/auth');

const router = express.Router();
const COOKIE_NAME = 'domovoy_user';
const SESSION_DAYS = 30;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function publicUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone,
    address: user.address || '',
    created_at: user.created_at,
  };
}

function createSession(userId) {
  const token = crypto.randomBytes(32).toString('hex');

  db.prepare(
    `INSERT INTO user_sessions (token, user_id, expires_at)
     VALUES (?, ?, datetime('now', 'localtime', '+${SESSION_DAYS} days'))`
  ).run(token, userId);

  return token;
}

function getUserByToken(token) {
  if (!token) return null;

  return db
    .prepare(
      `SELECT users.*
       FROM user_sessions
       JOIN users ON users.id = user_sessions.user_id
       WHERE user_sessions.token = ?
         AND user_sessions.expires_at > datetime('now', 'localtime')`
    )
    .get(token);
}

function setSessionCookie(res, token) {
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_DAYS * 24 * 60 * 60 * 1000,
  });
}

// Проверка входа для заказов и страницы профиля
function requireUser(req, res, next) {
  const user = getUserByToken(readCookie(req, COOKIE_NAME));

  if (!user) {
    return res.status(401).json({ error: 'Войдите в аккаунт' });
  }

  req.user = user;
  next();
}

// POST /api/auth/register — регистрация покупателя
router.post('/register', (req, res) => {
  const body = req.body || {};
  const name = String(body.name || '').trim();
  const email = String(body.email || '').trim().toLowerCase();
  const phone = String(body.phone || '').trim();
  const password = String(body.password || '');

  if (name.length < 2) {
    return res.status(400).json({ error: 'Укажите имя, минимум 2 символа' });
  }
  if (!EMAIL_RE.test(email)) {
    return res.status(400).json({ error: 'Проверьте адрес почты' });
  }
  if (phone.replace(/\D/g, '').length < 10) {
    return res.status(400).json({ error: 'Укажите телефон' });
  }
  if (password.length < 6) {
    return res.status(400).json({ error: 'Пароль — минимум 6 символов' });
  }

  const existing = db.prepare('SELECT id FROM users WHERE lower(email) = ?').get(email);
  if (existing) {
    return res.status(409).json({ error: 'Пользователь с такой почтой уже зарегистрирован' });
  }

  const result = db
    .prepare('INSERT INTO users (name, email, phone, password_hash) VALUES (?, ?, ?, ?)')
    .run(name, email, phone, hashPassword(password));

  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(result.lastInsertRowid);

  setSessionCookie(res, createSession(user.id));
  res.status(201).json({ user: publicUser(user) });
});

// POST /api/auth/login — вход по почте и паролю
router.post('/login', (req, res) => {
  const body = req.body || {};
  const email = String(body.email || '').trim().toLowerCase();
  const password = String(body.password || '');

  if (!email || !password) {
    return res.status(400).json({ error: 'Введите почту и пароль' });
  }

  const user = db.prepare('SELECT * FROM users WHERE lower(email) = ?').get(email);

  if (!user || !verifyPassword(password, user.password_hash)) {
    return res.status(401).json({ error: 'Неверная почта или пароль' });
  }

  setSessionCookie(res, createSession(user.id));
  res.json({ user: publicUser(user) });
});

// POST /api/auth/logout — выход
router.post('/logout', (req, res) => {
  const token = readCookie(req, COOKIE_NAME);
  if (token) db.prepare('DELETE FROM user_sessions WHERE token = ?').run(token);

  res.clearCookie(COOKIE_NAME, { path: '/' });
  res.json({ ok: true });
});

// GET /api/auth/session — тихая проверка для страниц: гость получает 200 и null
router.get('/session', (req, res) => {
  const user = getUserByToken(readCookie(req, COOKIE_NAME));
  res.json({ user: user ? publicUser(user) : null });
});

// GET /api/auth/me — кто вошёл
router.get('/me', requireUser, (req, res) => {
  res.json({ user: publicUser(req.user) });
});

// PATCH /api/auth/me — сохранить имя, телефон и адрес
router.patch('/me', requireUser, (req, res) => {
  const body = req.body || {};
  const name = String(body.name !== undefined ? body.name : req.user.name).trim();
  const phone = String(body.phone !== undefined ? body.phone : req.user.phone).trim();
  const address = String(body.address !== undefined ? body.address : req.user.address || '').trim();

  if (name.length < 2) {
    return res.status(400).json({ error: 'Укажите имя, минимум 2 символа' });
  }
  if (phone.replace(/\D/g, '').length < 10) {
    return res.status(400).json({ error: 'Укажите телефон' });
  }
  if (address.length > 200) {
    return res.status(400).json({ error: 'Адрес — не больше 200 символов' });
  }

  db.prepare('UPDATE users SET name = ?, phone = ?, address = ? WHERE id = ?').run(
    name,
    phone,
    address,
    req.user.id
  );

  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  res.json({ user: publicUser(user) });
});

module.exports = { router, requireUser, COOKIE_NAME };
