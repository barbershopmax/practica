// Порядок важен: сначала читаем .env, потом подключаем то, что его использует
require('dotenv').config();

const path = require('path');
const express = require('express');
const initDatabase = require('./models/initDatabase');
const apiRouter = require('./routes/api');
const adminRouter = require('./routes/admin');
const { router: authRouter } = require('./routes/auth');

const app = express();
// Number(), а не "||": PORT=0 из окружения иначе даёт случайный порт
const PORT = Number(process.env.PORT) || 3000;

// Таблицы и демо-данные создаются при старте
initDatabase();

app.use(express.json());

// Статика: страницы, стили, скрипты и картинки
app.use(express.static(path.join(__dirname, '..', 'public')));

app.use('/api', apiRouter);
app.use('/api/admin', adminRouter);
app.use('/api/auth', authRouter);

// Неизвестный адрес API отвечает JSON, а не HTML-страницей
app.use('/api', (req, res) => {
  res.status(404).json({ error: 'Метод не найден' });
});

app.listen(PORT, () => {
  console.log(`Сервер запущен: http://localhost:${PORT}`);
});
