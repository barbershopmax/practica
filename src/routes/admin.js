const express = require('express');
const db = require('../models/database');
const {
  COOKIE_NAME,
  SESSION_HOURS,
  verifyPassword,
  createSession,
  getAdminByToken,
  destroySession,
  readCookie,
} = require('../models/auth');

const router = express.Router();

function publicAdmin(admin) {
  return { id: admin.id, email: admin.email, name: admin.name };
}

function getAnnouncement(id) {
  return db.prepare('SELECT * FROM announcements WHERE id = ?').get(id);
}

// Любой маршрут ниже требует активной сессии администратора
function requireAdmin(req, res, next) {
  const token = readCookie(req, COOKIE_NAME);
  const admin = getAdminByToken(token);

  if (!admin) {
    return res.status(401).json({ error: 'Нужно войти в админ-панель' });
  }

  req.admin = admin;
  req.adminToken = token;
  next();
}

// POST /api/admin/login — вход по почте и паролю
router.post('/login', (req, res) => {
  const email = String((req.body && req.body.email) || '').trim().toLowerCase();
  const password = String((req.body && req.body.password) || '');

  if (!email || !password) {
    return res.status(400).json({ error: 'Введите почту и пароль' });
  }

  const admin = db.prepare('SELECT * FROM admins WHERE lower(email) = ?').get(email);

  if (!admin || !verifyPassword(password, admin.password_hash)) {
    return res.status(401).json({ error: 'Неверная почта или пароль' });
  }

  const token = createSession(admin.id);

  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_HOURS * 60 * 60 * 1000,
  });

  res.json({ admin: publicAdmin(admin) });
});

// POST /api/admin/logout — выйти и удалить сессию
router.post('/logout', (req, res) => {
  destroySession(readCookie(req, COOKIE_NAME));
  res.clearCookie(COOKIE_NAME, { path: '/' });
  res.json({ ok: true });
});

// GET /api/admin/me — кто вошёл
router.get('/me', requireAdmin, (req, res) => {
  res.json({ admin: publicAdmin(req.admin) });
});

// GET /api/admin/announcements — все объявления, включая черновики
router.get('/announcements', requireAdmin, (req, res) => {
  res.json(db.prepare('SELECT * FROM announcements ORDER BY id DESC').all());
});

// POST /api/admin/announcements — новое объявление
router.post('/announcements', requireAdmin, (req, res) => {
  const body = req.body || {};
  const title = String(body.title || '').trim();
  const text = String(body.text || '').trim();
  const published = body.published === false ? 0 : 1;

  if (title.length < 3) {
    return res.status(400).json({ error: 'Заголовок — минимум 3 символа' });
  }
  if (title.length > 120) {
    return res.status(400).json({ error: 'Заголовок — не больше 120 символов' });
  }
  if (text.length < 10) {
    return res.status(400).json({ error: 'Текст — минимум 10 символов' });
  }
  if (text.length > 2000) {
    return res.status(400).json({ error: 'Текст — не больше 2000 символов' });
  }

  const result = db
    .prepare('INSERT INTO announcements (title, text, published) VALUES (?, ?, ?)')
    .run(title, text, published);

  res.status(201).json({ announcement: getAnnouncement(result.lastInsertRowid) });
});

// PATCH /api/admin/announcements/:id — опубликовать или снять с сайта
router.patch('/announcements/:id', requireAdmin, (req, res) => {
  const id = Number(req.params.id);

  if (!Number.isInteger(id)) {
    return res.status(400).json({ error: 'Неверный номер объявления' });
  }

  const announcement = getAnnouncement(id);
  if (!announcement) {
    return res.status(404).json({ error: 'Объявление не найдено' });
  }

  const published = req.body && req.body.published ? 1 : 0;
  db.prepare('UPDATE announcements SET published = ? WHERE id = ?').run(published, id);

  res.json({ announcement: getAnnouncement(id) });
});

// DELETE /api/admin/announcements/:id — удалить объявление
router.delete('/announcements/:id', requireAdmin, (req, res) => {
  const id = Number(req.params.id);

  if (!Number.isInteger(id)) {
    return res.status(400).json({ error: 'Неверный номер объявления' });
  }

  const result = db.prepare('DELETE FROM announcements WHERE id = ?').run(id);

  if (result.changes === 0) {
    return res.status(404).json({ error: 'Объявление не найдено' });
  }

  res.json({ ok: true });
});

module.exports = router;
