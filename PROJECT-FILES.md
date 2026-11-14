# Все файлы проекта «Домовой»

Ниже — полные тексты файлов по одному, с путями от корня проекта.

## `package.json`

```json
{
  "name": "domovoy-shop",
  "version": "1.0.0",
  "description": "Учебный сайт мебельного магазина «Домовой»",
  "main": "src/server.js",
  "scripts": {
    "start": "node src/server.js",
    "dev": "node --watch src/server.js",
    "db:init": "node src/models/initDatabase.js"
  },
  "dependencies": {
    "better-sqlite3": "^13.2.0",
    "dotenv": "^16.4.5",
    "express": "^4.21.2"
  }
}

```

## `.gitignore`

```text
node_modules/
.env
database.db
database.db-shm
database.db-wal
.DS_Store

```

## `README.md`

```markdown
# «Домовой» — учебный сайт мебельного магазина

Небольшой интернет-магазин мебели: каталог с фильтрами, страница товара, форма заявки.
Данные приходят с Express API, база — SQLite. Клиент — чистые HTML, CSS и JS.

## Стек

- Node.js + Express
- SQLite через `better-sqlite3`
- HTML, CSS, JavaScript без фреймворков
- Fetch API для загрузки данных без перезагрузки страницы

## Запуск

```bash
npm install
npm start
```

Сайт откроется по адресу http://localhost:3000.

Порт и имя файла базы задаются в `.env`:

```
PORT=3000
DB_FILE=database.db
```

При первом старте сервер сам создаёт таблицы, 6 категорий и 16 товаров.
Сбросить базу: удалить `database.db*` и запустить сервер снова.

Дополнительные команды:

```bash
npm run dev      # запуск с авто-перезагрузкой (node --watch)
npm run db:init  # создать таблицы и данные без запуска сервера
```

## Структура

```
public/            страницы, стили, скрипт, картинки
  css/reset.css    сброс стилей
  css/style.css    стили сайта
  js/script.js     вся клиентская логика
  images/          логотип, фото товаров
src/
  server.js        точка входа Express
  routes/api.js    API
  models/          подключение к SQLite и заполнение базы
prototype/         черно-белый прототип страниц (без JS и сервера)
```

## API

| Метод | Адрес | Что делает |
| --- | --- | --- |
| GET | `/api/categories` | список категорий |
| GET | `/api/products?category=&search=&sort=` | товары с фильтром, поиском и сортировкой |
| GET | `/api/products/:id` | один товар с характеристиками |
| POST | `/api/feedback` | сохраняет заявку из формы |

`sort` принимает `price_asc` или `price_desc`. Без параметра товары идут по id.

Пример заявки:

```bash
curl -X POST http://localhost:3000/api/feedback \
  -H "Content-Type: application/json" \
  -d '{"name":"Анна","email":"anna@mail.ru","message":"Есть ли диван «Осло» в наличии?"}'
```

Ответ: `{"ok":true,"id":1}`. Если поля пустые или email неверный — `400` с текстом ошибки.

## Прототип

Папка `prototype/` — статичные серые макеты пяти страниц (`index.html`, `catalog.html`,
`product.html`, `about.html`, `contacts.html`) и один файл `proto.css`.
Открываются в браузере напрямую, сервер не нужен.

```

## `src/server.js`

```js
// Порядок важен: сначала читаем .env, потом подключаем то, что его использует
require('dotenv').config();

const path = require('path');
const express = require('express');
const initDatabase = require('./models/initDatabase');
const apiRouter = require('./routes/api');

const app = express();
const PORT = process.env.PORT || 3000;

// Таблицы и демо-данные создаются при старте
initDatabase();

app.use(express.json());

// Статика: страницы, стили, скрипты и картинки
app.use(express.static(path.join(__dirname, '..', 'public')));

app.use('/api', apiRouter);

// Неизвестный адрес API отвечает JSON, а не HTML-страницей
app.use('/api', (req, res) => {
  res.status(404).json({ error: 'Метод не найден' });
});

app.listen(PORT, () => {
  console.log(`Сервер запущен: http://localhost:${PORT}`);
});

```

## `src/routes/api.js`

```js
const express = require('express');
const db = require('../models/database');

const router = express.Router();
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

// Характеристики лежат в БД строкой JSON — клиенту отдаём объект
function withSpecs(product) {
  return {
    ...product,
    specs: product.specs ? JSON.parse(product.specs) : {},
  };
}

// GET /api/categories — список категорий
router.get('/categories', (req, res) => {
  const categories = db.prepare('SELECT id, name FROM categories ORDER BY id').all();
  res.json(categories);
});

// GET /api/products?category=&search=&sort= — список товаров с фильтрами
router.get('/products', (req, res) => {
  const { category, search, sort } = req.query;
  const conditions = [];
  const params = [];

  if (category) {
    const categoryId = Number(category);
    if (!Number.isInteger(categoryId)) {
      return res.status(400).json({ error: 'Неверный номер категории' });
    }
    conditions.push('category_id = ?');
    params.push(categoryId);
  }

  if (search && search.trim()) {
    conditions.push('contains_text(name, ?) = 1');
    params.push(search.trim());
  }

  let sql = 'SELECT * FROM products';
  if (conditions.length > 0) {
    sql += ' WHERE ' + conditions.join(' AND ');
  }

  if (sort === 'price_asc') {
    sql += ' ORDER BY price ASC';
  } else if (sort === 'price_desc') {
    sql += ' ORDER BY price DESC';
  } else {
    sql += ' ORDER BY id ASC';
  }

  const products = db.prepare(sql).all(...params).map(withSpecs);
  res.json(products);
});

// GET /api/products/:id — один товар и название его категории
router.get('/products/:id', (req, res) => {
  const product = db
    .prepare(
      `SELECT products.*, categories.name AS category_name
       FROM products
       JOIN categories ON categories.id = products.category_id
       WHERE products.id = ?`
    )
    .get(req.params.id);

  if (!product) {
    return res.status(404).json({ error: 'Товар не найден' });
  }

  res.json(withSpecs(product));
});

// POST /api/feedback — заявка с формы обратной связи
router.post('/feedback', (req, res) => {
  const { name, email, message } = req.body || {};
  const cleanName = String(name || '').trim();
  const cleanEmail = String(email || '').trim();
  const cleanMessage = String(message || '').trim();

  if (cleanName.length < 2) {
    return res.status(400).json({ error: 'Укажите имя' });
  }
  if (!EMAIL_RE.test(cleanEmail)) {
    return res.status(400).json({ error: 'Проверьте email' });
  }
  if (cleanMessage.length < 5) {
    return res.status(400).json({ error: 'Напишите текст заявки' });
  }

  const result = db
    .prepare('INSERT INTO feedback (name, email, message) VALUES (?, ?, ?)')
    .run(cleanName, cleanEmail, cleanMessage);

  res.status(201).json({ ok: true, id: result.lastInsertRowid });
});

module.exports = router;

```

## `src/models/database.js`

```js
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

```

## `src/models/initDatabase.js`

```js
const db = require('./database');

// Таблицы создаём при каждом старте: IF NOT EXISTS ничего не ломает
function createTables() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      category_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      description TEXT NOT NULL,
      price INTEGER NOT NULL,
      old_price INTEGER,
      image TEXT NOT NULL,
      specs TEXT,
      FOREIGN KEY (category_id) REFERENCES categories (id)
    );

    CREATE TABLE IF NOT EXISTS feedback (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      message TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );
  `);
}

// Товары для витрины: цена в рублях, старая цена не у всех
const PRODUCTS = [
  {
    category_id: 1,
    name: 'Диван «Осло»',
    description:
      'Прямой трёхместный диван на каркасе из массива сосны. Обивка — рогожка, подушки на молнии, чехлы снимаются. Механизм «еврокнижка» раскладывается в спальное место 200×140 см.',
    price: 24990,
    old_price: 29990,
    image: 'products/p1.jpg',
    specs: {
      Ширина: '220 см',
      Глубина: '95 см',
      Высота: '85 см',
      'Спальное место': '200×140 см',
      Обивка: 'рогожка',
      Механизм: 'еврокнижка',
      Каркас: 'массив сосны',
    },
  },
  {
    category_id: 1,
    name: 'Угловой диван «Берген»',
    description:
      'Угловой диван с правой оттоманкой и бельевым ящиком. Подойдёт для гостиной от 18 м², спальное место 210×150 см. Обивка — велюр, легко чистится.',
    price: 42490,
    old_price: 49990,
    image: 'products/p2.jpg',
    specs: {
      Ширина: '260 см',
      Глубина: '175 см',
      Высота: '85 см',
      'Спальное место': '210×150 см',
      Обивка: 'велюр',
      Механизм: 'дельфин',
      'Ящик для белья': 'есть',
    },
  },
  {
    category_id: 1,
    name: 'Диван-кровать «Тромсё»',
    description:
      'Компактный диван-кровать шириной 190 см для небольшой гостиной или кабинета. Спальное место 190×120 см, под сиденьем — ящик для постельного белья.',
    price: 12990,
    old_price: 15290,
    image: 'products/p3.jpg',
    specs: {
      Ширина: '190 см',
      Глубина: '90 см',
      Высота: '80 см',
      'Спальное место': '190×120 см',
      Обивка: 'флок',
      Механизм: 'еврокнижка',
    },
  },
  {
    category_id: 1,
    name: 'Кресло «Хемсе»',
    description:
      'Кресло с широким сиденьем и мягкими подлокотниками. Каркас из берёзовой фанеры, ножки — массив бука. Нагрузка до 130 кг.',
    price: 12990,
    old_price: 15290,
    image: 'products/p4.jpg',
    specs: {
      Ширина: '86 см',
      Глубина: '82 см',
      Высота: '78 см',
      Обивка: 'шенилл',
      'Максимальная нагрузка': '130 кг',
    },
  },
  {
    category_id: 2,
    name: 'Кровать «Хальден»',
    description:
      'Двуспальная кровать из массива бука с ортопедическим основанием из берёзовых ламелей. Матрас покупается отдельно, подходит любой размер 160×200 см.',
    price: 27990,
    old_price: 32990,
    image: 'products/p5.jpg',
    specs: {
      Ширина: '168 см',
      Длина: '208 см',
      'Высота изголовья': '95 см',
      'Размер спального места': '160×200 см',
      Материал: 'массив бука',
      Основание: 'ламели',
    },
  },
  {
    category_id: 2,
    name: 'Кровать с подъёмным механизмом «Фьорд»',
    description:
      'Кровать с газлифтами и бельевым ящиком на всю площадь основания. Мягкое изголовье из велюра, каркас — ЛДСП 16 мм, дно ящика — фанера.',
    price: 34990,
    old_price: 41990,
    image: 'products/p6.jpg',
    specs: {
      Ширина: '170 см',
      Длина: '210 см',
      'Высота изголовья': '110 см',
      'Размер спального места': '160×200 см',
      Механизм: 'газлифт',
      'Ящик для белья': 'есть',
    },
  },
  {
    category_id: 2,
    name: 'Кровать-подиум «Скарн»',
    description:
      'Низкая кровать-подиум с мягким изголовьем и подсветкой по периметру. Собирается за 40 минут, матрас ставится на решётку из ламелей.',
    price: 21990,
    old_price: null,
    image: 'products/p7.jpg',
    specs: {
      Ширина: '166 см',
      Длина: '206 см',
      'Высота изголовья': '80 см',
      'Размер спального места': '160×200 см',
      Подсветка: 'светодиодная лента',
    },
  },
  {
    category_id: 3,
    name: 'Шкаф-купе «Норд»',
    description:
      'Шкаф-купе шириной 240 см с двумя раздвижными дверями и доводчиками. Внутри пять полок, штанга для одежды и два выдвижных ящика.',
    price: 31990,
    old_price: 37990,
    image: 'products/p8.jpg',
    specs: {
      Ширина: '240 см',
      Глубина: '60 см',
      Высота: '240 см',
      Двери: '2, раздвижные',
      Полок: '5',
      'Ящиков': '2',
      Материал: 'ЛДСП 16 мм',
    },
  },
  {
    category_id: 3,
    name: 'Шкаф «Вердал»',
    description:
      'Распашной шкаф с тремя дверями, антресолью и штангой. Петли с доводчиками, задняя стенка — ХДФ. Собирается на стяжках, крепление к стене в комплекте.',
    price: 22490,
    old_price: null,
    image: 'products/p9.jpg',
    specs: {
      Ширина: '150 см',
      Глубина: '58 см',
      Высота: '220 см',
      Двери: '3, распашные',
      Антресоль: 'есть',
      Материал: 'ЛДСП 16 мм',
    },
  },
  {
    category_id: 3,
    name: 'Комод «Согн»',
    description:
      'Комод с пятью ящиками на роликовых направляющих. Верхние ящики меньше по высоте — удобно для мелочей. Столешница из ЛДСП с кромкой ПВХ.',
    price: 9990,
    old_price: 12490,
    image: 'products/p10.jpg',
    specs: {
      Ширина: '80 см',
      Глубина: '45 см',
      Высота: '105 см',
      Ящиков: '5',
      Направляющие: 'роликовые',
    },
  },
  {
    category_id: 4,
    name: 'Стол обеденный «Люнг»',
    description:
      'Обеденный стол из шпона дуба на шесть человек. Раздвигается до 180 см, в сложенном виде — 140 см. Ножки съёмные, сборка занимает 20 минут.',
    price: 14990,
    old_price: 17490,
    image: 'products/p11.jpg',
    specs: {
      Длина: '140–180 см',
      Ширина: '90 см',
      Высота: '76 см',
      Материал: 'шпон дуба',
      'Мест': '6',
    },
  },
  {
    category_id: 4,
    name: 'Журнальный стол «Фосс»',
    description:
      'Журнальный стол с нижней полкой для книг и пультов. Столешница — ЛДСП с матовой плёнкой, каркас — металлическая труба с порошковой покраской.',
    price: 6490,
    old_price: null,
    image: 'products/p12.jpg',
    specs: {
      Длина: '90 см',
      Ширина: '50 см',
      Высота: '45 см',
      Столешница: 'ЛДСП',
      Каркас: 'металл',
    },
  },
  {
    category_id: 5,
    name: 'Стул «Трюсиль»',
    description:
      'Стул с мягким сиденьем и каркасом из массива гевеи. Спинка с небольшим изгибом, ножки с войлочными накладками для пола. Нагрузка до 120 кг.',
    price: 3490,
    old_price: 4290,
    image: 'products/p13.jpg',
    specs: {
      Ширина: '45 см',
      Глубина: '50 см',
      Высота: '82 см',
      'Высота сиденья': '45 см',
      Материал: 'массив гевеи',
      'Максимальная нагрузка': '120 кг',
    },
  },
  {
    category_id: 5,
    name: 'Барный стул «Хемне»',
    description:
      'Барный стул высотой 75 см с опорой для ног и мягким сиденьем. Подходит для столешницы высотой 90–95 см. Каркас — металл, обивка — экокожа.',
    price: 4590,
    old_price: null,
    image: 'products/p14.jpg',
    specs: {
      Ширина: '42 см',
      Глубина: '46 см',
      Высота: '105 см',
      'Высота сиденья': '75 см',
      Обивка: 'экокожа',
      Каркас: 'металл',
    },
  },
  {
    category_id: 6,
    name: 'Кухня «Мальвик» 2,4 м',
    description:
      'Прямая кухня 2,4 м: три нижних и три верхних шкафа, столешница 38 мм, фурнитура с доводчиками. Столешница и техника входят в комплект, мойка — нет.',
    price: 89990,
    old_price: 104990,
    image: 'products/p15.jpg',
    specs: {
      Длина: '240 см',
      'Глубина нижних шкафов': '46 см',
      'Высота верхних шкафов': '72 см',
      Фасады: 'ЛДСП, матовая плёнка',
      Столешница: 'ЛДСП 38 мм',
      Фурнитура: 'с доводчиками',
    },
  },
  {
    category_id: 6,
    name: 'Кухня угловая «Сюльте» 3,2 м',
    description:
      'Угловая кухня 3,2 м с пеналом под встроенную технику и подсветкой рабочей зоны. Фасады — МДФ в плёнке, ручки-профиль. Замер и проект бесплатно.',
    price: 129990,
    old_price: null,
    image: 'products/p16.jpg',
    specs: {
      Длина: '320 см',
      'Глубина нижних шкафов': '46 см',
      'Высота пенала': '210 см',
      Фасады: 'МДФ, плёнка',
      Подсветка: 'светодиодная',
      Фурнитура: 'ручки-профиль',
    },
  },
];

// Заполняем таблицы, только если они пустые
function fillDatabase() {
  const categoriesCount = db.prepare('SELECT COUNT(*) AS count FROM categories').get().count;
  if (categoriesCount === 0) {
    const insert = db.prepare('INSERT INTO categories (name) VALUES (?)');
    ['Диваны', 'Кровати', 'Шкафы', 'Столы', 'Стулья', 'Кухни'].forEach((name) => insert.run(name));
  }

  const productsCount = db.prepare('SELECT COUNT(*) AS count FROM products').get().count;
  if (productsCount === 0) {
    const insert = db.prepare(`
      INSERT INTO products (category_id, name, description, price, old_price, image, specs)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);

    // Транзакция: либо добавляются все товары, либо ни одного
    const insertAll = db.transaction((items) => {
      items.forEach((item) => {
        insert.run(
          item.category_id,
          item.name,
          item.description,
          item.price,
          item.old_price,
          item.image,
          JSON.stringify(item.specs)
        );
      });
    });

    insertAll(PRODUCTS);
  }
}

function initDatabase() {
  createTables();
  fillDatabase();
  return db;
}

module.exports = initDatabase;

// Запуск вручную: npm run db:init
if (require.main === module) {
  initDatabase();
  console.log('База данных создана и заполнена');
}

```

## `public/index.html`

```html
<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Домовой — мебель для дома в Москве</title>
  <link rel="icon" href="images/logo.svg" type="image/svg+xml">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Montserrat:wght@500;600;700&family=Open+Sans:wght@400;600&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="css/reset.css">
  <link rel="stylesheet" href="css/style.css">
</head>
<body>

<div class="topbar">
  <div class="container topbar__inner">
    <span class="topbar__city">Москва</span>
    <a class="topbar__phone" href="tel:+74951234567">+7 (495) 123-45-67</a>
    <a class="btn btn--small btn--outline topbar__callback" href="contacts.html#feedback">Заказать звонок</a>
  </div>
</div>

<header class="header">
  <div class="container header__inner">
    <a class="logo" href="index.html">
      <img src="images/logo.svg" alt="" width="34" height="34">
      <span class="logo__text">Домовой</span>
    </a>

    <button class="btn btn--catalog" id="catalogBtn" type="button" aria-expanded="false" aria-controls="catalogMenu">
      Каталог
    </button>

    <form class="search" id="searchForm" role="search">
      <input class="search__input" id="searchInput" type="search" name="search" placeholder="Найти диван, кровать, стол" aria-label="Поиск по каталогу">
      <button class="search__btn" type="submit" aria-label="Найти">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="M16.5 16.5 21 21"/></svg>
      </button>
    </form>

    <a class="header__icon header__icon--favorite" href="catalog.html" aria-label="Избранное">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M12 20s-7-4.4-7-9a4 4 0 0 1 7-2.6A4 4 0 0 1 19 11c0 4.6-7 9-7 9Z"/></svg>
      <span class="header__icon-text">Избранное</span>
    </a>

    <a class="header__icon" href="catalog.html" aria-label="Корзина">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M3 4h2l2.6 10h10.2l2-7H6"/><circle cx="9" cy="19" r="1.4"/><circle cx="17" cy="19" r="1.4"/></svg>
      <span class="header__icon-text">Корзина</span>
      <span class="counter" id="cartCount">0</span>
    </a>

    <button class="header__burger" id="burgerBtn" type="button" aria-expanded="false" aria-controls="mobileMenu" aria-label="Открыть меню">
      <span></span><span></span><span></span>
    </button>
  </div>

  <div class="dropdown" id="catalogMenu" hidden>
    <div class="container dropdown__inner">
      <a href="catalog.html?category=1">Диваны</a>
      <a href="catalog.html?category=2">Кровати</a>
      <a href="catalog.html?category=3">Шкафы</a>
      <a href="catalog.html?category=4">Столы</a>
      <a href="catalog.html?category=5">Стулья</a>
      <a href="catalog.html?category=6">Кухни</a>
    </div>
  </div>

  <nav class="mobile-menu" id="mobileMenu" hidden>
    <a href="index.html">Главная</a>
    <a href="catalog.html">Каталог мебели</a>
    <a href="about.html">О нас</a>
    <a href="contacts.html">Контакты</a>
    <a href="tel:+74951234567">+7 (495) 123-45-67</a>
  </nav>
</header>

<main>
  <section class="hero">
    <div class="container">
      <div class="hero__grid">
        <article class="banner">
          <div class="banner__text">
            <span class="banner__label">Акция ноября</span>
            <h1 class="banner__title">Диваны от 12 990 ₽</h1>
            <p class="banner__desc">Прямые и угловые модели в наличии на складе в Москве. Доставим на следующий день после заказа.</p>
            <a class="btn btn--primary" href="catalog.html?category=1">Смотреть диваны</a>
          </div>
          <img class="banner__img" src="images/banner.jpg" alt="Диван в гостиной" width="720" height="480">
        </article>

        <div class="categories">
          <a class="category" href="catalog.html?category=1">
            <img src="images/products/p1.jpg" alt="Диваны" width="200" height="150">
            <span>Диваны</span>
          </a>
          <a class="category" href="catalog.html?category=2">
            <img src="images/products/p5.jpg" alt="Кровати" width="200" height="150">
            <span>Кровати</span>
          </a>
          <a class="category" href="catalog.html?category=3">
            <img src="images/products/p8.jpg" alt="Шкафы" width="200" height="150">
            <span>Шкафы</span>
          </a>
          <a class="category" href="catalog.html?category=4">
            <img src="images/products/p11.jpg" alt="Столы" width="200" height="150">
            <span>Столы</span>
          </a>
          <a class="category" href="catalog.html?category=5">
            <img src="images/products/p13.jpg" alt="Стулья" width="200" height="150">
            <span>Стулья</span>
          </a>
          <a class="category" href="catalog.html?category=6">
            <img src="images/products/p15.jpg" alt="Кухни" width="200" height="150">
            <span>Кухни</span>
          </a>
        </div>
      </div>
    </div>
  </section>

  <section class="section">
    <div class="container">
      <div class="section-head">
        <h2>Хиты продаж</h2>
        <a class="section-head__link" href="catalog.html">Весь каталог</a>
      </div>
      <div class="product-grid" id="hitsGrid"></div>
    </div>
  </section>

  <section class="section">
    <div class="container">
      <div class="advantages">
        <div class="advantage">
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M2 6h11v10H2z"/><path d="M13 9h4l4 4v3h-8"/><circle cx="6" cy="18" r="2"/><circle cx="17" cy="18" r="2"/></svg>
          <div>
            <h3>Доставка от 1 490 ₽</h3>
            <p>Бесплатно при заказе от 30 000 ₽. Внутри МКАД — на следующий день.</p>
          </div>
        </div>
        <div class="advantage">
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M8 12l3 3 5-6"/></svg>
          <div>
            <h3>Сборка за 1 день</h3>
            <p>Своя бригада: привезём и соберём в день доставки. Работа — 1 490 ₽.</p>
          </div>
        </div>
        <div class="advantage">
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M12 3l7 3v6c0 4-3 7-7 9-4-2-7-5-7-9V6z"/><path d="M9 12l2 2 4-4"/></svg>
          <div>
            <h3>Гарантия 18 месяцев</h3>
            <p>На каркас, механизмы и фурнитуру. Чеки и гарантийный талон храним в базе.</p>
          </div>
        </div>
        <div class="advantage">
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="7" cy="7" r="3"/><circle cx="17" cy="17" r="3"/><path d="M5 19 19 5"/></svg>
          <div>
            <h3>Рассрочка 0-0-6</h3>
            <p>На шесть месяцев без процентов и первого взноса. Оформляем в шоуруме за 15 минут.</p>
          </div>
        </div>
      </div>

      <section class="bonus">
        <div class="bonus__text">
          <h2>Бонусная карта «Домовой»</h2>
          <p>Возвращаем 3% от суммы заказа бонусами. Ими можно оплатить до 30% следующей покупки — включая товары по акции. Карта бесплатная, оформляется на кассе или через форму на сайте.</p>
        </div>
        <a class="btn btn--outline" href="contacts.html#feedback">Оформить карту</a>
      </section>
    </div>
  </section>
</main>

<footer class="footer">
  <div class="container">
    <div class="footer__grid">
      <div>
        <h3 class="footer__title">Каталог</h3>
        <ul class="footer__list">
          <li><a href="catalog.html?category=1">Диваны</a></li>
          <li><a href="catalog.html?category=2">Кровати</a></li>
          <li><a href="catalog.html?category=3">Шкафы</a></li>
          <li><a href="catalog.html?category=4">Столы</a></li>
          <li><a href="catalog.html?category=5">Стулья</a></li>
          <li><a href="catalog.html?category=6">Кухни</a></li>
        </ul>
      </div>
      <div>
        <h3 class="footer__title">Покупателям</h3>
        <ul class="footer__list">
          <li><a href="contacts.html">Доставка и оплата</a></li>
          <li><a href="contacts.html">Сборка мебели</a></li>
          <li><a href="about.html">Гарантия</a></li>
          <li><a href="contacts.html#feedback">Рассрочка</a></li>
          <li><a href="contacts.html#feedback">Обмен и возврат</a></li>
        </ul>
      </div>
      <div>
        <h3 class="footer__title">О компании</h3>
        <ul class="footer__list">
          <li><a href="about.html">О магазине</a></li>
          <li><a href="about.html">Наши шоурумы</a></li>
          <li><a href="contacts.html">Контакты</a></li>
        </ul>
      </div>
      <div>
        <h3 class="footer__title">Контакты</h3>
        <ul class="footer__list">
          <li><a href="tel:+74951234567">+7 (495) 123-45-67</a></li>
          <li><a href="mailto:shop@domovoy.ru">shop@domovoy.ru</a></li>
          <li>Москва, Дмитровское шоссе, 71</li>
          <li>Ежедневно с 10:00 до 21:00</li>
        </ul>
      </div>
    </div>

    <div class="footer__bottom">
      <span>© 2026 «Домовой». Мебель для дома.</span>
      <span>Цены на сайте не являются публичной офертой.</span>
    </div>
  </div>
</footer>

<script src="js/script.js"></script>
</body>
</html>

```

## `public/catalog.html`

```html
<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Каталог мебели — «Домовой»</title>
  <link rel="icon" href="images/logo.svg" type="image/svg+xml">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Montserrat:wght@500;600;700&family=Open+Sans:wght@400;600&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="css/reset.css">
  <link rel="stylesheet" href="css/style.css">
</head>
<body>

<div class="topbar">
  <div class="container topbar__inner">
    <span class="topbar__city">Москва</span>
    <a class="topbar__phone" href="tel:+74951234567">+7 (495) 123-45-67</a>
    <a class="btn btn--small btn--outline topbar__callback" href="contacts.html#feedback">Заказать звонок</a>
  </div>
</div>

<header class="header">
  <div class="container header__inner">
    <a class="logo" href="index.html">
      <img src="images/logo.svg" alt="" width="34" height="34">
      <span class="logo__text">Домовой</span>
    </a>

    <button class="btn btn--catalog" id="catalogBtn" type="button" aria-expanded="false" aria-controls="catalogMenu">
      Каталог
    </button>

    <form class="search" id="searchForm" role="search">
      <input class="search__input" id="searchInput" type="search" name="search" placeholder="Найти диван, кровать, стол" aria-label="Поиск по каталогу">
      <button class="search__btn" type="submit" aria-label="Найти">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="M16.5 16.5 21 21"/></svg>
      </button>
    </form>

    <a class="header__icon header__icon--favorite" href="catalog.html" aria-label="Избранное">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M12 20s-7-4.4-7-9a4 4 0 0 1 7-2.6A4 4 0 0 1 19 11c0 4.6-7 9-7 9Z"/></svg>
      <span class="header__icon-text">Избранное</span>
    </a>

    <a class="header__icon" href="catalog.html" aria-label="Корзина">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M3 4h2l2.6 10h10.2l2-7H6"/><circle cx="9" cy="19" r="1.4"/><circle cx="17" cy="19" r="1.4"/></svg>
      <span class="header__icon-text">Корзина</span>
      <span class="counter" id="cartCount">0</span>
    </a>

    <button class="header__burger" id="burgerBtn" type="button" aria-expanded="false" aria-controls="mobileMenu" aria-label="Открыть меню">
      <span></span><span></span><span></span>
    </button>
  </div>

  <div class="dropdown" id="catalogMenu" hidden>
    <div class="container dropdown__inner">
      <a href="catalog.html?category=1">Диваны</a>
      <a href="catalog.html?category=2">Кровати</a>
      <a href="catalog.html?category=3">Шкафы</a>
      <a href="catalog.html?category=4">Столы</a>
      <a href="catalog.html?category=5">Стулья</a>
      <a href="catalog.html?category=6">Кухни</a>
    </div>
  </div>

  <nav class="mobile-menu" id="mobileMenu" hidden>
    <a href="index.html">Главная</a>
    <a href="catalog.html">Каталог мебели</a>
    <a href="about.html">О нас</a>
    <a href="contacts.html">Контакты</a>
    <a href="tel:+74951234567">+7 (495) 123-45-67</a>
  </nav>
</header>

<main class="container page">
  <nav class="breadcrumbs">
    <a href="index.html">Главная</a><span>/</span><span>Каталог</span>
  </nav>

  <div class="page-head">
    <h1>Каталог мебели</h1>
    <span class="page-head__count" id="catalogCount"></span>
  </div>

  <div class="toolbar">
    <div class="toolbar__search">
      <input id="catalogSearch" type="search" placeholder="Поиск по названию" aria-label="Поиск товара по названию">
      <button id="catalogSearchBtn" type="button" aria-label="Искать">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="M16.5 16.5 21 21"/></svg>
      </button>
    </div>

    <select class="toolbar__sort" id="catalogSort" aria-label="Сортировка товаров">
      <option value="">Сначала популярные</option>
      <option value="price_asc">Сначала дешевле</option>
      <option value="price_desc">Сначала дороже</option>
    </select>
  </div>

  <div class="filters" id="catalogFilters"></div>

  <div class="product-grid" id="catalogGrid"></div>
</main>

<footer class="footer">
  <div class="container">
    <div class="footer__grid">
      <div>
        <h3 class="footer__title">Каталог</h3>
        <ul class="footer__list">
          <li><a href="catalog.html?category=1">Диваны</a></li>
          <li><a href="catalog.html?category=2">Кровати</a></li>
          <li><a href="catalog.html?category=3">Шкафы</a></li>
          <li><a href="catalog.html?category=4">Столы</a></li>
          <li><a href="catalog.html?category=5">Стулья</a></li>
          <li><a href="catalog.html?category=6">Кухни</a></li>
        </ul>
      </div>
      <div>
        <h3 class="footer__title">Покупателям</h3>
        <ul class="footer__list">
          <li><a href="contacts.html">Доставка и оплата</a></li>
          <li><a href="contacts.html">Сборка мебели</a></li>
          <li><a href="about.html">Гарантия</a></li>
          <li><a href="contacts.html#feedback">Рассрочка</a></li>
          <li><a href="contacts.html#feedback">Обмен и возврат</a></li>
        </ul>
      </div>
      <div>
        <h3 class="footer__title">О компании</h3>
        <ul class="footer__list">
          <li><a href="about.html">О магазине</a></li>
          <li><a href="about.html">Наши шоурумы</a></li>
          <li><a href="contacts.html">Контакты</a></li>
        </ul>
      </div>
      <div>
        <h3 class="footer__title">Контакты</h3>
        <ul class="footer__list">
          <li><a href="tel:+74951234567">+7 (495) 123-45-67</a></li>
          <li><a href="mailto:shop@domovoy.ru">shop@domovoy.ru</a></li>
          <li>Москва, Дмитровское шоссе, 71</li>
          <li>Ежедневно с 10:00 до 21:00</li>
        </ul>
      </div>
    </div>

    <div class="footer__bottom">
      <span>© 2026 «Домовой». Мебель для дома.</span>
      <span>Цены на сайте не являются публичной офертой.</span>
    </div>
  </div>
</footer>

<script src="js/script.js"></script>
</body>
</html>

```

## `public/product.html`

```html
<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Товар — «Домовой»</title>
  <link rel="icon" href="images/logo.svg" type="image/svg+xml">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Montserrat:wght@500;600;700&family=Open+Sans:wght@400;600&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="css/reset.css">
  <link rel="stylesheet" href="css/style.css">
</head>
<body>

<div class="topbar">
  <div class="container topbar__inner">
    <span class="topbar__city">Москва</span>
    <a class="topbar__phone" href="tel:+74951234567">+7 (495) 123-45-67</a>
    <a class="btn btn--small btn--outline topbar__callback" href="contacts.html#feedback">Заказать звонок</a>
  </div>
</div>

<header class="header">
  <div class="container header__inner">
    <a class="logo" href="index.html">
      <img src="images/logo.svg" alt="" width="34" height="34">
      <span class="logo__text">Домовой</span>
    </a>

    <button class="btn btn--catalog" id="catalogBtn" type="button" aria-expanded="false" aria-controls="catalogMenu">
      Каталог
    </button>

    <form class="search" id="searchForm" role="search">
      <input class="search__input" id="searchInput" type="search" name="search" placeholder="Найти диван, кровать, стол" aria-label="Поиск по каталогу">
      <button class="search__btn" type="submit" aria-label="Найти">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="M16.5 16.5 21 21"/></svg>
      </button>
    </form>

    <a class="header__icon header__icon--favorite" href="catalog.html" aria-label="Избранное">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M12 20s-7-4.4-7-9a4 4 0 0 1 7-2.6A4 4 0 0 1 19 11c0 4.6-7 9-7 9Z"/></svg>
      <span class="header__icon-text">Избранное</span>
    </a>

    <a class="header__icon" href="catalog.html" aria-label="Корзина">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M3 4h2l2.6 10h10.2l2-7H6"/><circle cx="9" cy="19" r="1.4"/><circle cx="17" cy="19" r="1.4"/></svg>
      <span class="header__icon-text">Корзина</span>
      <span class="counter" id="cartCount">0</span>
    </a>

    <button class="header__burger" id="burgerBtn" type="button" aria-expanded="false" aria-controls="mobileMenu" aria-label="Открыть меню">
      <span></span><span></span><span></span>
    </button>
  </div>

  <div class="dropdown" id="catalogMenu" hidden>
    <div class="container dropdown__inner">
      <a href="catalog.html?category=1">Диваны</a>
      <a href="catalog.html?category=2">Кровати</a>
      <a href="catalog.html?category=3">Шкафы</a>
      <a href="catalog.html?category=4">Столы</a>
      <a href="catalog.html?category=5">Стулья</a>
      <a href="catalog.html?category=6">Кухни</a>
    </div>
  </div>

  <nav class="mobile-menu" id="mobileMenu" hidden>
    <a href="index.html">Главная</a>
    <a href="catalog.html">Каталог мебели</a>
    <a href="about.html">О нас</a>
    <a href="contacts.html">Контакты</a>
    <a href="tel:+74951234567">+7 (495) 123-45-67</a>
  </nav>
</header>

<main class="container page">
  <div id="productPage">
    <p class="empty">Загружаем товар…</p>
  </div>
</main>

<footer class="footer">
  <div class="container">
    <div class="footer__grid">
      <div>
        <h3 class="footer__title">Каталог</h3>
        <ul class="footer__list">
          <li><a href="catalog.html?category=1">Диваны</a></li>
          <li><a href="catalog.html?category=2">Кровати</a></li>
          <li><a href="catalog.html?category=3">Шкафы</a></li>
          <li><a href="catalog.html?category=4">Столы</a></li>
          <li><a href="catalog.html?category=5">Стулья</a></li>
          <li><a href="catalog.html?category=6">Кухни</a></li>
        </ul>
      </div>
      <div>
        <h3 class="footer__title">Покупателям</h3>
        <ul class="footer__list">
          <li><a href="contacts.html">Доставка и оплата</a></li>
          <li><a href="contacts.html">Сборка мебели</a></li>
          <li><a href="about.html">Гарантия</a></li>
          <li><a href="contacts.html#feedback">Рассрочка</a></li>
          <li><a href="contacts.html#feedback">Обмен и возврат</a></li>
        </ul>
      </div>
      <div>
        <h3 class="footer__title">О компании</h3>
        <ul class="footer__list">
          <li><a href="about.html">О магазине</a></li>
          <li><a href="about.html">Наши шоурумы</a></li>
          <li><a href="contacts.html">Контакты</a></li>
        </ul>
      </div>
      <div>
        <h3 class="footer__title">Контакты</h3>
        <ul class="footer__list">
          <li><a href="tel:+74951234567">+7 (495) 123-45-67</a></li>
          <li><a href="mailto:shop@domovoy.ru">shop@domovoy.ru</a></li>
          <li>Москва, Дмитровское шоссе, 71</li>
          <li>Ежедневно с 10:00 до 21:00</li>
        </ul>
      </div>
    </div>

    <div class="footer__bottom">
      <span>© 2026 «Домовой». Мебель для дома.</span>
      <span>Цены на сайте не являются публичной офертой.</span>
    </div>
  </div>
</footer>

<script src="js/script.js"></script>
</body>
</html>

```

## `public/about.html`

```html
<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>О магазине — «Домовой»</title>
  <link rel="icon" href="images/logo.svg" type="image/svg+xml">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Montserrat:wght@500;600;700&family=Open+Sans:wght@400;600&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="css/reset.css">
  <link rel="stylesheet" href="css/style.css">
</head>
<body>

<div class="topbar">
  <div class="container topbar__inner">
    <span class="topbar__city">Москва</span>
    <a class="topbar__phone" href="tel:+74951234567">+7 (495) 123-45-67</a>
    <a class="btn btn--small btn--outline topbar__callback" href="contacts.html#feedback">Заказать звонок</a>
  </div>
</div>

<header class="header">
  <div class="container header__inner">
    <a class="logo" href="index.html">
      <img src="images/logo.svg" alt="" width="34" height="34">
      <span class="logo__text">Домовой</span>
    </a>

    <button class="btn btn--catalog" id="catalogBtn" type="button" aria-expanded="false" aria-controls="catalogMenu">
      Каталог
    </button>

    <form class="search" id="searchForm" role="search">
      <input class="search__input" id="searchInput" type="search" name="search" placeholder="Найти диван, кровать, стол" aria-label="Поиск по каталогу">
      <button class="search__btn" type="submit" aria-label="Найти">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="M16.5 16.5 21 21"/></svg>
      </button>
    </form>

    <a class="header__icon header__icon--favorite" href="catalog.html" aria-label="Избранное">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M12 20s-7-4.4-7-9a4 4 0 0 1 7-2.6A4 4 0 0 1 19 11c0 4.6-7 9-7 9Z"/></svg>
      <span class="header__icon-text">Избранное</span>
    </a>

    <a class="header__icon" href="catalog.html" aria-label="Корзина">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M3 4h2l2.6 10h10.2l2-7H6"/><circle cx="9" cy="19" r="1.4"/><circle cx="17" cy="19" r="1.4"/></svg>
      <span class="header__icon-text">Корзина</span>
      <span class="counter" id="cartCount">0</span>
    </a>

    <button class="header__burger" id="burgerBtn" type="button" aria-expanded="false" aria-controls="mobileMenu" aria-label="Открыть меню">
      <span></span><span></span><span></span>
    </button>
  </div>

  <div class="dropdown" id="catalogMenu" hidden>
    <div class="container dropdown__inner">
      <a href="catalog.html?category=1">Диваны</a>
      <a href="catalog.html?category=2">Кровати</a>
      <a href="catalog.html?category=3">Шкафы</a>
      <a href="catalog.html?category=4">Столы</a>
      <a href="catalog.html?category=5">Стулья</a>
      <a href="catalog.html?category=6">Кухни</a>
    </div>
  </div>

  <nav class="mobile-menu" id="mobileMenu" hidden>
    <a href="index.html">Главная</a>
    <a href="catalog.html">Каталог мебели</a>
    <a href="about.html">О нас</a>
    <a href="contacts.html">Контакты</a>
    <a href="tel:+74951234567">+7 (495) 123-45-67</a>
  </nav>
</header>

<main class="container page">
  <nav class="breadcrumbs">
    <a href="index.html">Главная</a><span>/</span><span>О нас</span>
  </nav>

  <h1>О магазине «Домовой»</h1>

  <div class="about-grid">
    <div class="about-text">
      <p>Магазин открылся в 2016 году как склад-шоурум на Дмитровском шоссе. В зале стояло двенадцать диванов и три кровати, заказы принимали по телефону, а доставляли своей газелью по субботам.</p>
      <p>Сейчас у нас два шоурума в Москве и склад на 1 400 позиций. Работаем напрямую с фабриками в Подмосковье, Иваново и Минске: поэтому можем держать цены ниже салонов в торговых центрах и привезти мебель на следующий день после заказа.</p>
      <p>Мы не продаём «под заказ с ожиданием в шесть недель». Если товара нет на складе, менеджер говорит об этом сразу и предлагает похожую модель из наличия. Размеры, ткань и цвет на фото совпадают с тем, что стоит в зале — приезжайте проверить.</p>
    </div>
    <img class="about-img" src="images/about.jpg" alt="Шоурум магазина «Домовой»" width="640" height="480">
  </div>

  <div class="stats">
    <div class="stat">
      <div class="stat__value">2016</div>
      <div class="stat__label">год открытия первого шоурума</div>
    </div>
    <div class="stat">
      <div class="stat__value">2</div>
      <div class="stat__label">шоурума в Москве</div>
    </div>
    <div class="stat">
      <div class="stat__value">1 400</div>
      <div class="stat__label">позиций на складе</div>
    </div>
    <div class="stat">
      <div class="stat__value">18 мес.</div>
      <div class="stat__label">гарантия на каркас и механизмы</div>
    </div>
  </div>

  <section class="about-list">
    <article>
      <h3>Свой склад</h3>
      <p>Держим ходовые модели в наличии: диваны, кровати, комоды и стулья. Забрать самовывозом можно в день оплаты, с 10:00 до 20:00.</p>
    </article>
    <article>
      <h3>Доставка и сборка</h3>
      <p>Возим по Москве и области. Сборка — 1 490 ₽, её делают те же люди, что привезли мебель. Упаковку забираем с собой.</p>
    </article>
    <article>
      <h3>Гарантия и возврат</h3>
      <p>18 месяцев на каркас, механизмы и фурнитуру. Товар без следов сборки можно вернуть в течение 14 дней — по чеку или номеру заказа.</p>
    </article>
  </section>
</main>

<footer class="footer">
  <div class="container">
    <div class="footer__grid">
      <div>
        <h3 class="footer__title">Каталог</h3>
        <ul class="footer__list">
          <li><a href="catalog.html?category=1">Диваны</a></li>
          <li><a href="catalog.html?category=2">Кровати</a></li>
          <li><a href="catalog.html?category=3">Шкафы</a></li>
          <li><a href="catalog.html?category=4">Столы</a></li>
          <li><a href="catalog.html?category=5">Стулья</a></li>
          <li><a href="catalog.html?category=6">Кухни</a></li>
        </ul>
      </div>
      <div>
        <h3 class="footer__title">Покупателям</h3>
        <ul class="footer__list">
          <li><a href="contacts.html">Доставка и оплата</a></li>
          <li><a href="contacts.html">Сборка мебели</a></li>
          <li><a href="about.html">Гарантия</a></li>
          <li><a href="contacts.html#feedback">Рассрочка</a></li>
          <li><a href="contacts.html#feedback">Обмен и возврат</a></li>
        </ul>
      </div>
      <div>
        <h3 class="footer__title">О компании</h3>
        <ul class="footer__list">
          <li><a href="about.html">О магазине</a></li>
          <li><a href="about.html">Наши шоурумы</a></li>
          <li><a href="contacts.html">Контакты</a></li>
        </ul>
      </div>
      <div>
        <h3 class="footer__title">Контакты</h3>
        <ul class="footer__list">
          <li><a href="tel:+74951234567">+7 (495) 123-45-67</a></li>
          <li><a href="mailto:shop@domovoy.ru">shop@domovoy.ru</a></li>
          <li>Москва, Дмитровское шоссе, 71</li>
          <li>Ежедневно с 10:00 до 21:00</li>
        </ul>
      </div>
    </div>

    <div class="footer__bottom">
      <span>© 2026 «Домовой». Мебель для дома.</span>
      <span>Цены на сайте не являются публичной офертой.</span>
    </div>
  </div>
</footer>

<script src="js/script.js"></script>
</body>
</html>

```

## `public/contacts.html`

```html
<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Контакты — «Домовой»</title>
  <link rel="icon" href="images/logo.svg" type="image/svg+xml">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Montserrat:wght@500;600;700&family=Open+Sans:wght@400;600&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="css/reset.css">
  <link rel="stylesheet" href="css/style.css">
</head>
<body>

<div class="topbar">
  <div class="container topbar__inner">
    <span class="topbar__city">Москва</span>
    <a class="topbar__phone" href="tel:+74951234567">+7 (495) 123-45-67</a>
    <a class="btn btn--small btn--outline topbar__callback" href="contacts.html#feedback">Заказать звонок</a>
  </div>
</div>

<header class="header">
  <div class="container header__inner">
    <a class="logo" href="index.html">
      <img src="images/logo.svg" alt="" width="34" height="34">
      <span class="logo__text">Домовой</span>
    </a>

    <button class="btn btn--catalog" id="catalogBtn" type="button" aria-expanded="false" aria-controls="catalogMenu">
      Каталог
    </button>

    <form class="search" id="searchForm" role="search">
      <input class="search__input" id="searchInput" type="search" name="search" placeholder="Найти диван, кровать, стол" aria-label="Поиск по каталогу">
      <button class="search__btn" type="submit" aria-label="Найти">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="M16.5 16.5 21 21"/></svg>
      </button>
    </form>

    <a class="header__icon header__icon--favorite" href="catalog.html" aria-label="Избранное">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M12 20s-7-4.4-7-9a4 4 0 0 1 7-2.6A4 4 0 0 1 19 11c0 4.6-7 9-7 9Z"/></svg>
      <span class="header__icon-text">Избранное</span>
    </a>

    <a class="header__icon" href="catalog.html" aria-label="Корзина">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M3 4h2l2.6 10h10.2l2-7H6"/><circle cx="9" cy="19" r="1.4"/><circle cx="17" cy="19" r="1.4"/></svg>
      <span class="header__icon-text">Корзина</span>
      <span class="counter" id="cartCount">0</span>
    </a>

    <button class="header__burger" id="burgerBtn" type="button" aria-expanded="false" aria-controls="mobileMenu" aria-label="Открыть меню">
      <span></span><span></span><span></span>
    </button>
  </div>

  <div class="dropdown" id="catalogMenu" hidden>
    <div class="container dropdown__inner">
      <a href="catalog.html?category=1">Диваны</a>
      <a href="catalog.html?category=2">Кровати</a>
      <a href="catalog.html?category=3">Шкафы</a>
      <a href="catalog.html?category=4">Столы</a>
      <a href="catalog.html?category=5">Стулья</a>
      <a href="catalog.html?category=6">Кухни</a>
    </div>
  </div>

  <nav class="mobile-menu" id="mobileMenu" hidden>
    <a href="index.html">Главная</a>
    <a href="catalog.html">Каталог мебели</a>
    <a href="about.html">О нас</a>
    <a href="contacts.html">Контакты</a>
    <a href="tel:+74951234567">+7 (495) 123-45-67</a>
  </nav>
</header>

<main class="container page">
  <nav class="breadcrumbs">
    <a href="index.html">Главная</a><span>/</span><span>Контакты</span>
  </nav>

  <h1>Контакты</h1>

  <div class="contacts-grid">
    <div>
      <div class="contact-list">
        <div class="contact-item">
          <h3>Шоурум и склад</h3>
          <p>Москва, Дмитровское шоссе, 71, ТЦ «Мебельный», 2 этаж</p>
        </div>
        <div class="contact-item">
          <h3>Телефон</h3>
          <p><a href="tel:+74951234567">+7 (495) 123-45-67</a></p>
        </div>
        <div class="contact-item">
          <h3>Почта</h3>
          <p><a href="mailto:shop@domovoy.ru">shop@domovoy.ru</a></p>
        </div>
        <div class="contact-item">
          <h3>Часы работы</h3>
          <p>Ежедневно с 10:00 до 21:00, доставка — до 20:00</p>
        </div>
      </div>

      <div class="map">
        <strong>Карта проезда</strong>
        <span>Москва, Дмитровское шоссе, 71</span>
        <span>5 минут от метро «Селигерская», парковка у входа</span>
      </div>
    </div>

    <form class="form" id="feedbackForm" novalidate>
      <h2 class="form__title">Заказать звонок</h2>
      <p class="form__note">Ответим с 10:00 до 21:00. Поможем подобрать размер и ткань, рассчитаем доставку.</p>

      <label class="field">
        <span class="field__label">Имя</span>
        <input type="text" name="name" placeholder="Как к вам обращаться" autocomplete="name">
        <span class="field__error"></span>
      </label>

      <label class="field">
        <span class="field__label">Email</span>
        <input type="email" name="email" placeholder="name@mail.ru" autocomplete="email">
        <span class="field__error"></span>
      </label>

      <label class="field">
        <span class="field__label">Вопрос</span>
        <textarea name="message" placeholder="Например: нужен диван шириной до 200 см, есть ли в наличии?"></textarea>
        <span class="field__error"></span>
      </label>

      <button class="btn btn--primary" type="submit">Отправить заявку</button>
      <p class="form__note">Нажимая кнопку, вы соглашаетесь на обработку персональных данных.</p>
    </form>
  </div>
</main>

<footer class="footer">
  <div class="container">
    <div class="footer__grid">
      <div>
        <h3 class="footer__title">Каталог</h3>
        <ul class="footer__list">
          <li><a href="catalog.html?category=1">Диваны</a></li>
          <li><a href="catalog.html?category=2">Кровати</a></li>
          <li><a href="catalog.html?category=3">Шкафы</a></li>
          <li><a href="catalog.html?category=4">Столы</a></li>
          <li><a href="catalog.html?category=5">Стулья</a></li>
          <li><a href="catalog.html?category=6">Кухни</a></li>
        </ul>
      </div>
      <div>
        <h3 class="footer__title">Покупателям</h3>
        <ul class="footer__list">
          <li><a href="contacts.html">Доставка и оплата</a></li>
          <li><a href="contacts.html">Сборка мебели</a></li>
          <li><a href="about.html">Гарантия</a></li>
          <li><a href="contacts.html#feedback">Рассрочка</a></li>
          <li><a href="contacts.html#feedback">Обмен и возврат</a></li>
        </ul>
      </div>
      <div>
        <h3 class="footer__title">О компании</h3>
        <ul class="footer__list">
          <li><a href="about.html">О магазине</a></li>
          <li><a href="about.html">Наши шоурумы</a></li>
          <li><a href="contacts.html">Контакты</a></li>
        </ul>
      </div>
      <div>
        <h3 class="footer__title">Контакты</h3>
        <ul class="footer__list">
          <li><a href="tel:+74951234567">+7 (495) 123-45-67</a></li>
          <li><a href="mailto:shop@domovoy.ru">shop@domovoy.ru</a></li>
          <li>Москва, Дмитровское шоссе, 71</li>
          <li>Ежедневно с 10:00 до 21:00</li>
        </ul>
      </div>
    </div>

    <div class="footer__bottom">
      <span>© 2026 «Домовой». Мебель для дома.</span>
      <span>Цены на сайте не являются публичной офертой.</span>
    </div>
  </div>
</footer>

<div class="modal" id="successModal" role="dialog" aria-modal="true" aria-labelledby="successTitle">
  <div class="modal__box">
    <button class="modal__close" type="button" data-close aria-label="Закрыть">×</button>
    <h2 class="modal__title" id="successTitle">Спасибо, заявка отправлена</h2>
    <p class="modal__text">Перезвоним в течение рабочего дня — с 10:00 до 21:00. Если вопрос срочный, звоните: +7 (495) 123-45-67.</p>
    <button class="btn btn--primary" type="button" data-close>Хорошо</button>
  </div>
</div>

<script src="js/script.js"></script>
</body>
</html>

```

## `public/css/reset.css`

```css
/* Базовый сброс */
*,
*::before,
*::after {
  box-sizing: border-box;
}

* {
  margin: 0;
  padding: 0;
}

html {
  -webkit-text-size-adjust: 100%;
}

body {
  min-height: 100vh;
}

ul,
ol {
  list-style: none;
}

a {
  color: inherit;
  text-decoration: none;
}

button,
input,
select,
textarea {
  font: inherit;
  color: inherit;
}

button {
  background: none;
  border: 0;
  cursor: pointer;
}

img,
svg {
  display: block;
  max-width: 100%;
}

table {
  border-collapse: collapse;
  width: 100%;
}

h1,
h2,
h3,
h4 {
  font-size: inherit;
  font-weight: inherit;
}

fieldset {
  border: 0;
}

[hidden] {
  display: none !important;
}

```

## `public/css/style.css`

```css
/* ---------- Переменные ---------- */
:root {
  --accent: #2f8f5b;
  --accent-dark: #257a4c;
  --accent-soft: #eef5f1;
  --text: #2c2c2c;
  --muted: #6f6f6f;
  --line: #e2e2df;
  --soft: #f6f6f4;
  --white: #ffffff;
  --danger: #c0392b;
  --radius: 6px;
  --container: 1240px;
  --shadow: 0 2px 10px rgba(0, 0, 0, 0.07);
  --font-head: 'Montserrat', Arial, sans-serif;
  --font-text: 'Open Sans', Arial, sans-serif;
  --pad: clamp(12px, 2vw, 20px);
  --section: clamp(28px, 4vw, 52px);
  --gap: clamp(10px, 1.4vw, 20px);
}

body {
  font-family: var(--font-text);
  font-size: 15px;
  line-height: 1.55;
  color: var(--text);
  background: var(--white);
}

h1,
h2,
h3 {
  font-family: var(--font-head);
  font-weight: 600;
  line-height: 1.25;
}

h1 {
  font-size: clamp(22px, 3vw, 34px);
}

h2 {
  font-size: clamp(18px, 2.2vw, 26px);
}

h3 {
  font-size: clamp(15px, 1.6vw, 18px);
}

.container {
  width: 100%;
  max-width: var(--container);
  margin: 0 auto;
  padding: 0 var(--pad);
}

/* ---------- Кнопки ---------- */
.btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 10px 18px;
  border: 1px solid transparent;
  border-radius: 4px;
  font-family: var(--font-head);
  font-size: 14px;
  font-weight: 600;
  transition: background-color 0.2s, color 0.2s, border-color 0.2s, box-shadow 0.2s;
}

.btn--primary {
  background: var(--accent);
  color: var(--white);
}

.btn--primary:hover {
  background: var(--accent-dark);
}

.btn--outline {
  border-color: var(--accent);
  color: var(--accent);
}

.btn--outline:hover {
  background: var(--accent-soft);
}

.btn--catalog {
  background: var(--accent);
  color: var(--white);
  padding: 10px 16px;
}

.btn--catalog:hover {
  background: var(--accent-dark);
}

.btn--small {
  padding: 6px 12px;
  font-size: 13px;
}

/* ---------- Верхняя полоса ---------- */
.topbar {
  background: var(--soft);
  border-bottom: 1px solid var(--line);
  font-size: 13px;
  color: var(--muted);
}

.topbar__inner {
  display: flex;
  align-items: center;
  gap: 16px;
  min-height: 36px;
}

.topbar__city {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--text);
}

.topbar__city::before {
  content: '';
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--accent);
}

.topbar__phone {
  margin-left: auto;
  color: var(--text);
  font-weight: 600;
  transition: color 0.2s;
}

.topbar__phone:hover {
  color: var(--accent);
}

.topbar__callback {
  padding: 4px 10px;
  font-size: 12px;
}

/* ---------- Шапка ---------- */
.header {
  background: var(--white);
  border-bottom: 1px solid var(--line);
  position: relative;
  z-index: 20;
}

.header__inner {
  display: flex;
  align-items: center;
  gap: clamp(10px, 1.6vw, 22px);
  padding-top: 14px;
  padding-bottom: 14px;
}

.logo {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}

.logo__text {
  font-family: var(--font-head);
  font-size: 21px;
  font-weight: 700;
  letter-spacing: -0.02em;
}

.logo:hover .logo__text {
  color: var(--accent);
}

.search {
  display: flex;
  flex: 1;
  min-width: 0;
  border: 1px solid var(--line);
  border-radius: 4px;
  overflow: hidden;
  transition: border-color 0.2s;
}

.search:focus-within {
  border-color: var(--accent);
}

.search__input {
  flex: 1;
  min-width: 0;
  border: 0;
  padding: 9px 12px;
  font-size: 14px;
  outline: none;
}

.search__btn {
  width: 42px;
  background: var(--accent);
  color: var(--white);
  display: grid;
  place-items: center;
  transition: background-color 0.2s;
}

.search__btn:hover {
  background: var(--accent-dark);
}

.header__icon {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  color: var(--muted);
  transition: color 0.2s;
}

.header__icon:hover {
  color: var(--accent);
}

.counter {
  min-width: 19px;
  height: 19px;
  padding: 0 5px;
  border-radius: 10px;
  background: var(--accent);
  color: var(--white);
  font-size: 11px;
  font-weight: 600;
  display: grid;
  place-items: center;
}

.header__burger {
  display: none;
  width: 40px;
  height: 40px;
  padding: 11px 9px;
  border: 1px solid var(--line);
  border-radius: 4px;
  flex-direction: column;
  justify-content: space-between;
}

.header__burger span {
  display: block;
  height: 2px;
  background: var(--text);
}

/* Выпадающее меню каталога */
.dropdown {
  position: absolute;
  left: 0;
  right: 0;
  top: 100%;
  background: var(--white);
  border-bottom: 1px solid var(--line);
  box-shadow: var(--shadow);
}

.dropdown__inner {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 8px;
  padding-top: 16px;
  padding-bottom: 16px;
}

.dropdown__inner a {
  padding: 8px 10px;
  font-size: 14px;
  border-radius: 4px;
  transition: background-color 0.2s, color 0.2s;
}

.dropdown__inner a:hover {
  background: var(--accent-soft);
  color: var(--accent);
}

/* Мобильное меню */
.mobile-menu {
  border-top: 1px solid var(--line);
  background: var(--white);
  padding: 8px 0 12px;
}

.mobile-menu a {
  display: block;
  padding: 10px var(--pad);
  font-family: var(--font-head);
  font-size: 15px;
  border-bottom: 1px solid var(--soft);
}

.mobile-menu a:hover {
  color: var(--accent);
}

/* ---------- Главный баннер и категории ---------- */
.hero {
  padding-top: var(--section);
}

.hero__grid {
  display: grid;
  grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr);
  gap: var(--gap);
  align-items: stretch;
}

.banner {
  display: grid;
  grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr);
  background: var(--accent-soft);
  overflow: hidden;
}

.banner__text {
  padding: clamp(20px, 2.6vw, 40px);
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 12px;
}

.banner__label {
  align-self: flex-start;
  background: var(--accent);
  color: var(--white);
  font-size: 12px;
  font-weight: 600;
  padding: 3px 8px;
  border-radius: 3px;
}

.banner__title {
  font-size: clamp(24px, 3.2vw, 40px);
}

.banner__desc {
  font-size: 14px;
  color: #4a4a4a;
  max-width: 34ch;
}

.banner__text .btn {
  align-self: flex-start;
  margin-top: 6px;
}

.banner__img {
  width: 100%;
  height: 100%;
  min-height: 240px;
  object-fit: cover;
}

.categories {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--gap);
}

.category {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  font-family: var(--font-head);
  font-size: 14px;
  font-weight: 600;
  transition: border-color 0.2s, color 0.2s, box-shadow 0.2s;
}

.category img {
  width: 100%;
  aspect-ratio: 4 / 3;
  object-fit: cover;
  border-radius: 4px;
}

.category span {
  padding: 0 2px 2px;
}

.category:hover {
  border-color: var(--accent);
  color: var(--accent);
  box-shadow: var(--shadow);
}

/* ---------- Секции ---------- */
.section {
  padding-top: var(--section);
}

.section-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 16px;
}

.section-head__link {
  font-size: 14px;
  color: var(--accent);
  border-bottom: 1px solid transparent;
  transition: border-color 0.2s;
}

.section-head__link:hover {
  border-color: var(--accent);
}

/* ---------- Карточки товаров ---------- */
.product-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--gap);
}

.product-card {
  display: flex;
  flex-direction: column;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  overflow: hidden;
  background: var(--white);
  transition: border-color 0.2s, box-shadow 0.2s;
}

.product-card:hover {
  border-color: #cfcfca;
  box-shadow: var(--shadow);
}

.product-card__img {
  position: relative;
  display: block;
  background: var(--soft);
}

.product-card__img img {
  width: 100%;
  aspect-ratio: 4 / 3;
  object-fit: cover;
}

.badge {
  position: absolute;
  top: 10px;
  left: 10px;
  z-index: 1;
  padding: 2px 6px;
  border-radius: 3px;
  background: var(--accent);
  color: var(--white);
  font-size: 12px;
  font-weight: 600;
}

.product-card__body {
  display: flex;
  flex-direction: column;
  gap: 8px;
  flex: 1;
  padding: 12px;
}

.product-card__name {
  font-size: 14px;
  line-height: 1.35;
  min-height: 38px;
  transition: color 0.2s;
}

.product-card__name:hover {
  color: var(--accent);
}

.product-card__prices {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: auto;
}

.price {
  font-family: var(--font-head);
  font-size: 18px;
  font-weight: 700;
}

.price--old {
  font-family: var(--font-text);
  font-size: 13px;
  font-weight: 400;
  color: var(--muted);
  text-decoration: line-through;
}

.btn--card {
  width: 100%;
  border-color: var(--accent);
  color: var(--accent);
  background: var(--white);
  padding: 8px 10px;
}

.btn--card:hover {
  background: var(--accent);
  color: var(--white);
}

.product-grid > .empty {
  grid-column: 1 / -1;
}

.empty {
  padding: 24px;
  border: 1px dashed var(--line);
  border-radius: var(--radius);
  color: var(--muted);
  text-align: center;
  font-size: 14px;
}

/* ---------- Преимущества ---------- */
.advantages {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--gap);
}

.advantage {
  display: flex;
  gap: 12px;
  padding: 16px;
  background: var(--soft);
  border-radius: var(--radius);
}

.advantage svg {
  flex-shrink: 0;
  color: var(--accent);
}

.advantage h3 {
  font-size: 15px;
  margin-bottom: 4px;
}

.advantage p {
  font-size: 13px;
  color: var(--muted);
}

/* ---------- Бонусная программа ---------- */
.bonus {
  margin-top: var(--section);
  padding: clamp(20px, 3vw, 36px);
  background: var(--soft);
  border-radius: var(--radius);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 24px;
  flex-wrap: wrap;
}

.bonus__text {
  max-width: 62ch;
}

.bonus__text h2 {
  margin-bottom: 8px;
}

.bonus__text p {
  font-size: 14px;
  color: #4a4a4a;
}

/* ---------- Внутренние страницы ---------- */
.page {
  padding-top: clamp(16px, 2vw, 24px);
  padding-bottom: var(--section);
}

.page > h1 {
  margin-bottom: 18px;
}

.breadcrumbs {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  font-size: 13px;
  color: var(--muted);
  margin-bottom: 14px;
}

.breadcrumbs a:hover {
  color: var(--accent);
}

.page-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
  margin-bottom: 18px;
}

.page-head__count {
  font-size: 14px;
  color: var(--muted);
}

/* Панель каталога */
.toolbar {
  display: flex;
  gap: 12px;
  flex-wrap: wrap;
  margin-bottom: 14px;
}

.toolbar__search {
  display: flex;
  flex: 1;
  min-width: 220px;
  border: 1px solid var(--line);
  border-radius: 4px;
  overflow: hidden;
  transition: border-color 0.2s;
}

.toolbar__search:focus-within {
  border-color: var(--accent);
}

.toolbar__search input {
  flex: 1;
  min-width: 0;
  border: 0;
  padding: 9px 12px;
  font-size: 14px;
  outline: none;
}

.toolbar__search button {
  width: 42px;
  display: grid;
  place-items: center;
  background: var(--soft);
  color: var(--text);
  transition: background-color 0.2s, color 0.2s;
}

.toolbar__search button:hover {
  background: var(--accent);
  color: var(--white);
}

.toolbar__sort {
  padding: 9px 12px;
  border: 1px solid var(--line);
  border-radius: 4px;
  background: var(--white);
  font-size: 14px;
  min-width: 210px;
  outline: none;
}

.toolbar__sort:focus {
  border-color: var(--accent);
}

.filters {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 20px;
}

.filter-btn {
  padding: 7px 14px;
  border: 1px solid var(--line);
  border-radius: 4px;
  font-size: 14px;
  background: var(--white);
  transition: border-color 0.2s, color 0.2s, background-color 0.2s;
}

.filter-btn:hover {
  border-color: var(--accent);
  color: var(--accent);
}

.filter-btn--active {
  background: var(--accent);
  border-color: var(--accent);
  color: var(--white);
}

/* ---------- Страница товара ---------- */
.product {
  display: grid;
  grid-template-columns: minmax(0, 1.05fr) minmax(0, 1fr);
  gap: clamp(16px, 3vw, 40px);
}

.product__media {
  position: relative;
  background: var(--soft);
  border: 1px solid var(--line);
  border-radius: var(--radius);
  overflow: hidden;
}

.product__media img {
  width: 100%;
  aspect-ratio: 4 / 3;
  object-fit: cover;
}

.product__info {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 12px;
}

.product__meta {
  font-size: 13px;
  color: var(--muted);
}

.product__prices {
  display: flex;
  align-items: baseline;
  gap: 12px;
}

.product__prices .price {
  font-size: clamp(24px, 3vw, 32px);
}

.product__stock {
  font-size: 14px;
  color: var(--accent);
}

.product__buy {
  padding: 12px 28px;
  font-size: 15px;
}

.product__points {
  margin-top: 6px;
  font-size: 14px;
  color: #4a4a4a;
}

.product__points li {
  position: relative;
  padding-left: 18px;
  margin-bottom: 6px;
}

.product__points li::before {
  content: '';
  position: absolute;
  left: 0;
  top: 9px;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--accent);
}

.product__details {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: clamp(16px, 3vw, 40px);
  margin-top: var(--section);
  padding-top: var(--section);
  border-top: 1px solid var(--line);
}

.product__details h2 {
  font-size: clamp(17px, 2vw, 21px);
  margin-bottom: 12px;
}

.product__desc p {
  font-size: 14px;
  color: #4a4a4a;
}

.specs-table {
  font-size: 14px;
}

.specs-table tr {
  border-bottom: 1px solid var(--line);
}

.specs-table th {
  width: 55%;
  text-align: left;
  font-weight: 400;
  color: var(--muted);
  padding: 9px 0;
}

.specs-table td {
  padding: 9px 0;
}

/* ---------- О нас ---------- */
.about-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr);
  gap: clamp(16px, 3vw, 40px);
  align-items: start;
}

.about-text p {
  margin-bottom: 12px;
  font-size: 15px;
  color: #3d3d3d;
}

.about-img {
  width: 100%;
  border-radius: var(--radius);
  object-fit: cover;
  aspect-ratio: 4 / 3;
}

.stats {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--gap);
  margin-top: var(--section);
}

.stat {
  padding: 16px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
}

.stat__value {
  font-family: var(--font-head);
  font-size: clamp(20px, 2.4vw, 26px);
  font-weight: 700;
  color: var(--accent);
}

.stat__label {
  font-size: 13px;
  color: var(--muted);
  margin-top: 4px;
}

.about-list {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--gap);
  margin-top: var(--section);
}

.about-list article {
  padding: 16px;
  background: var(--soft);
  border-radius: var(--radius);
}

.about-list h3 {
  margin-bottom: 8px;
}

.about-list p {
  font-size: 14px;
  color: #4a4a4a;
}

/* ---------- Контакты ---------- */
.contacts-grid {
  display: grid;
  grid-template-columns: minmax(0, 0.9fr) minmax(0, 1.1fr);
  gap: clamp(16px, 3vw, 40px);
  align-items: start;
}

.contact-list {
  display: grid;
  gap: 14px;
  margin-bottom: 20px;
}

.contact-item h3 {
  font-size: 14px;
  margin-bottom: 4px;
}

.contact-item p,
.contact-item a {
  font-size: 15px;
  color: #3d3d3d;
}

.contact-item a:hover {
  color: var(--accent);
}

.map {
  display: grid;
  place-items: center;
  text-align: center;
  gap: 6px;
  min-height: 240px;
  padding: 20px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: var(--soft);
  color: var(--muted);
  font-size: 14px;
}

.map strong {
  font-family: var(--font-head);
  color: var(--text);
  font-size: 15px;
}

/* ---------- Форма ---------- */
.form {
  display: grid;
  gap: 14px;
  padding: clamp(16px, 2.5vw, 24px);
  border: 1px solid var(--line);
  border-radius: var(--radius);
}

.form__title {
  font-size: 18px;
}

.form__note {
  font-size: 12px;
  color: var(--muted);
}

.field {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.field__label {
  font-size: 13px;
  color: var(--muted);
}

.field input,
.field textarea {
  width: 100%;
  padding: 9px 12px;
  border: 1px solid var(--line);
  border-radius: 4px;
  font-size: 14px;
  background: var(--white);
  outline: none;
  transition: border-color 0.2s;
}

.field textarea {
  min-height: 110px;
  resize: vertical;
}

.field input:focus,
.field textarea:focus {
  border-color: var(--accent);
}

.field__error {
  font-size: 12px;
  color: var(--danger);
  min-height: 16px;
}

.field--error input,
.field--error textarea {
  border-color: var(--danger);
}

/* ---------- Подвал ---------- */
.footer {
  margin-top: var(--section);
  padding-top: var(--section);
  background: var(--soft);
  border-top: 1px solid var(--line);
}

.footer__grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--gap);
}

.footer__title {
  font-family: var(--font-head);
  font-size: 14px;
  font-weight: 600;
  margin-bottom: 10px;
}

.footer__list li {
  margin-bottom: 6px;
  font-size: 14px;
  color: #4a4a4a;
}

.footer__list a {
  transition: color 0.2s;
}

.footer__list a:hover {
  color: var(--accent);
}

.footer__bottom {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  margin-top: 24px;
  padding: 16px 0;
  border-top: 1px solid var(--line);
  font-size: 12px;
  color: var(--muted);
}

/* ---------- Модальное окно ---------- */
.modal {
  display: none;
  position: fixed;
  inset: 0;
  z-index: 100;
  padding: 20px;
  background: rgba(25, 25, 25, 0.45);
}

.modal--open {
  display: grid;
  place-items: center;
}

.modal__box {
  position: relative;
  width: 100%;
  max-width: 440px;
  padding: 28px;
  background: var(--white);
  border-radius: var(--radius);
}

.modal__close {
  position: absolute;
  top: 6px;
  right: 12px;
  font-size: 26px;
  line-height: 1;
  color: var(--muted);
  transition: color 0.2s;
}

.modal__close:hover {
  color: var(--text);
}

.modal__title {
  font-size: 20px;
  margin-bottom: 8px;
}

.modal__text {
  font-size: 14px;
  color: #4a4a4a;
  margin-bottom: 18px;
}

body.no-scroll {
  overflow: hidden;
}

/* ---------- Адаптив ---------- */
@media (max-width: 1024px) {
  .product-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }

  .dropdown__inner {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }

  .header__icon-text {
    display: none;
  }

  .advantages {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 900px) {
  .hero__grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .header__burger {
    display: flex;
  }

  .header__icon--favorite {
    display: none;
  }

  .header__inner {
    flex-wrap: wrap;
  }

  .search {
    order: 5;
    flex-basis: 100%;
  }

  .logo {
    margin-right: auto;
  }

  .header__icon {
    padding: 4px;
  }

  .product,
  .about-grid,
  .contacts-grid,
  .product__details {
    grid-template-columns: minmax(0, 1fr);
  }

  .stats {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .about-list {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (max-width: 768px) {
  body {
    font-size: 14px;
  }

  .product-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .banner {
    grid-template-columns: minmax(0, 1fr);
  }

  .banner__img {
    order: -1;
    min-height: 190px;
    max-height: 240px;
  }

  .categories {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }

  .footer__grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 20px var(--gap);
  }

  .topbar__inner {
    flex-wrap: wrap;
    gap: 8px 14px;
    padding-top: 6px;
    padding-bottom: 6px;
  }

  .topbar__phone {
    margin-left: 0;
  }

  .toolbar__sort {
    min-width: 0;
    flex: 1;
  }
}

@media (max-width: 425px) {
  .categories {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .product-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px;
  }

  .product-card__name {
    font-size: 13px;
  }

  .price {
    font-size: 16px;
  }

  .advantages {
    grid-template-columns: minmax(0, 1fr);
  }

  .stats {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .btn {
    padding: 9px 14px;
    font-size: 13px;
  }

  .btn--catalog {
    padding: 9px 12px;
  }
}

```

## `public/js/script.js`

```js
'use strict';

// Ключ, под которым корзина лежит в localStorage
const CART_KEY = 'domovoy-cart';

// Текущее состояние фильтров каталога
const catalogState = { category: '', search: '', sort: '' };

document.addEventListener('DOMContentLoaded', init);

// Включаем только те блоки, которые есть на текущей странице
function init() {
  updateCartCount();

  // --- Шапка: меню каталога и бургер ---
  const catalogBtn = document.querySelector('#catalogBtn');
  const catalogMenu = document.querySelector('#catalogMenu');
  const burgerBtn = document.querySelector('#burgerBtn');
  const mobileMenu = document.querySelector('#mobileMenu');

  if (catalogBtn && catalogMenu) {
    catalogBtn.addEventListener('click', () => toggleMenu(catalogMenu, catalogBtn));
  }

  if (burgerBtn && mobileMenu) {
    burgerBtn.addEventListener('click', () => toggleMenu(mobileMenu, burgerBtn));
  }

  // Поиск в шапке передаёт запрос каталогу через адрес страницы
  const searchForm = document.querySelector('#searchForm');
  if (searchForm) {
    searchForm.addEventListener('submit', (event) => {
      event.preventDefault();
      const value = document.querySelector('#searchInput').value.trim();
      window.location.href = 'catalog.html' + (value ? '?search=' + encodeURIComponent(value) : '');
    });
  }

  // --- Модальное окно ---
  document.querySelectorAll('.modal').forEach((modal) => {
    modal.addEventListener('click', (event) => {
      // Закрываем только при клике по затемнению, а не по содержимому
      if (event.target === modal) closeModal(modal);
    });
  });

  document.querySelectorAll('[data-close]').forEach((button) => {
    button.addEventListener('click', () => closeModal(button.closest('.modal')));
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      const opened = document.querySelector('.modal--open');
      if (opened) closeModal(opened);
    }
  });

  // --- Корзина: один обработчик на все кнопки «В корзину» ---
  document.addEventListener('click', (event) => {
    const button = event.target.closest('[data-add-to-cart]');
    if (!button) return;

    const cart = readCart();
    cart.push({
      id: Number(button.dataset.addToCart),
      name: button.dataset.name,
      price: Number(button.dataset.price),
    });
    localStorage.setItem(CART_KEY, JSON.stringify(cart));
    updateCartCount();

    // Короткое подтверждение прямо на кнопке
    const originalText = button.textContent;
    button.textContent = 'Добавлено';
    setTimeout(() => {
      button.textContent = originalText;
    }, 1200);
  });

  // --- Главная: хиты продаж из API ---
  const hitsGrid = document.querySelector('#hitsGrid');
  if (hitsGrid) {
    loadProducts()
      .then((products) => renderProducts(products.slice(0, 4), '#hitsGrid'))
      .catch(() => {
        hitsGrid.innerHTML = '<p class="empty">Не удалось загрузить товары. Обновите страницу.</p>';
      });
  }

  // --- Каталог ---
  const catalogGrid = document.querySelector('#catalogGrid');
  if (catalogGrid) {
    const params = new URLSearchParams(window.location.search);
    catalogState.category = params.get('category') || '';
    catalogState.search = params.get('search') || '';
    catalogState.sort = params.get('sort') || '';

    const searchInput = document.querySelector('#catalogSearch');
    const sortSelect = document.querySelector('#catalogSort');
    searchInput.value = catalogState.search;
    sortSelect.value = catalogState.sort;

    // Кнопки категорий строим из ответа API
    fetch('/api/categories')
      .then((response) => response.json())
      .then((categories) => {
        const filters = document.querySelector('#catalogFilters');
        const buttons = [{ id: '', name: 'Все товары' }, ...categories];

        filters.innerHTML = buttons
          .map(
            (category) => `<button class="filter-btn${
              String(category.id) === String(catalogState.category) ? ' filter-btn--active' : ''
            }" type="button" data-category="${category.id}">${category.name}</button>`
          )
          .join('');

        // Делегирование: один обработчик на всю панель
        filters.addEventListener('click', (event) => {
          const button = event.target.closest('.filter-btn');
          if (button) filterByCategory(button.dataset.category);
        });
      })
      .catch(() => {
        document.querySelector('#catalogFilters').innerHTML =
          '<p class="empty">Категории не загрузились.</p>';
      });

    // Первая загрузка списка
    filterByCategory(catalogState.category);

    // Поиск с паузой, чтобы не отправлять запрос на каждую букву
    let searchTimer;
    searchInput.addEventListener('input', () => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => {
        catalogState.search = searchInput.value.trim();
        filterByCategory(catalogState.category);
      }, 300);
    });

    document.querySelector('#catalogSearchBtn').addEventListener('click', () => {
      catalogState.search = searchInput.value.trim();
      filterByCategory(catalogState.category);
    });

    sortSelect.addEventListener('change', () => {
      catalogState.sort = sortSelect.value;
      filterByCategory(catalogState.category);
    });
  }

  // --- Страница товара ---
  if (document.querySelector('#productPage')) {
    const id = new URLSearchParams(window.location.search).get('id');
    loadProduct(id);
  }

  // --- Форма обратной связи ---
  const form = document.querySelector('#feedbackForm');
  if (form) {
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (!validateForm(form)) return;

      const data = Object.fromEntries(new FormData(form));

      try {
        const response = await fetch('/api/feedback', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(data),
        });

        if (!response.ok) throw new Error('Сервер отклонил заявку');

        form.reset();
        openModal(document.querySelector('#successModal'));
      } catch (error) {
        showError(
          form.querySelector('[name="message"]'),
          'Не удалось отправить заявку. Позвоните нам: +7 (495) 123-45-67'
        );
      }
    });

    // Ошибку убираем, как только пользователь начал править поле
    form.addEventListener('input', (event) => {
      if (event.target.closest('.field--error')) showError(event.target, '');
    });
  }
}

// Запрос списка товаров с фильтрами
async function loadProducts(filters = {}) {
  const params = new URLSearchParams();
  if (filters.category) params.set('category', filters.category);
  if (filters.search) params.set('search', filters.search);
  if (filters.sort) params.set('sort', filters.sort);

  const response = await fetch('/api/products?' + params.toString());
  if (!response.ok) throw new Error('Ошибка запроса каталога');

  return response.json();
}

// Строим карточки товаров и вставляем их в нужную сетку
function renderProducts(products, gridSelector) {
  const grid = document.querySelector(gridSelector || '#catalogGrid');
  if (!grid) return;

  if (products.length === 0) {
    grid.innerHTML =
      '<p class="empty">По вашему запросу ничего не найдено. Попробуйте другую категорию или слово.</p>';
    return;
  }

  grid.innerHTML = products
    .map((product) => {
      const discount = product.old_price
        ? Math.round((1 - product.price / product.old_price) * 100)
        : 0;

      return `
        <article class="product-card">
          <a class="product-card__img" href="product.html?id=${product.id}">
            ${discount ? `<span class="badge">-${discount}%</span>` : ''}
            <img src="images/${product.image}" alt="${product.name}" loading="lazy" width="400" height="300">
          </a>
          <div class="product-card__body">
            <a class="product-card__name" href="product.html?id=${product.id}">${product.name}</a>
            <div class="product-card__prices">
              <span class="price">${formatPrice(product.price)}</span>
              ${product.old_price ? `<span class="price price--old">${formatPrice(product.old_price)}</span>` : ''}
            </div>
            <button class="btn btn--card" type="button"
              data-add-to-cart="${product.id}" data-name="${product.name}" data-price="${product.price}">
              В корзину
            </button>
          </div>
        </article>`;
    })
    .join('');
}

// Загружаем один товар по id из адресной строки
async function loadProduct(id) {
  const page = document.querySelector('#productPage');
  if (!page) return;

  if (!id) {
    page.innerHTML =
      '<p class="empty">Товар не выбран. Вернитесь в <a href="catalog.html">каталог</a>.</p>';
    return;
  }

  try {
    const response = await fetch('/api/products/' + encodeURIComponent(id));
    if (!response.ok) throw new Error('Товар не найден');

    const product = await response.json();
    const discount = product.old_price
      ? Math.round((1 - product.price / product.old_price) * 100)
      : 0;

    document.title = product.name + ' — купить в «Домовом»';

    page.innerHTML = `
      <nav class="breadcrumbs">
        <a href="index.html">Главная</a><span>/</span>
        <a href="catalog.html">Каталог</a><span>/</span>
        <a href="catalog.html?category=${product.category_id}">${product.category_name}</a><span>/</span>
        <span>${product.name}</span>
      </nav>

      <div class="product">
        <div class="product__media">
          ${discount ? `<span class="badge">-${discount}%</span>` : ''}
          <img src="images/${product.image}" alt="${product.name}" width="640" height="480">
        </div>

        <div class="product__info">
          <h1>${product.name}</h1>
          <p class="product__meta">Категория: ${product.category_name} · Артикул: DM-${String(product.id).padStart(4, '0')}</p>
          <div class="product__prices">
            <span class="price">${formatPrice(product.price)}</span>
            ${product.old_price ? `<span class="price price--old">${formatPrice(product.old_price)}</span>` : ''}
          </div>
          <p class="product__stock">Есть на складе в Москве</p>
          <button class="btn btn--primary product__buy" type="button"
            data-add-to-cart="${product.id}" data-name="${product.name}" data-price="${product.price}">
            В корзину
          </button>
          <ul class="product__points">
            <li>Бесплатная доставка при заказе от 30 000 ₽</li>
            <li>Сборка за 1 день — 1 490 ₽</li>
            <li>Гарантия 18 месяцев на каркас и механизмы</li>
          </ul>
        </div>
      </div>

      <section class="product__details">
        <div class="product__desc">
          <h2>Описание</h2>
          <p>${product.description}</p>
        </div>
        <div>
          <h2>Характеристики</h2>
          <table class="specs-table">
            <tbody>
              ${Object.entries(product.specs)
                .map(([key, value]) => `<tr><th>${key}</th><td>${value}</td></tr>`)
                .join('')}
            </tbody>
          </table>
        </div>
      </section>`;
  } catch (error) {
    page.innerHTML =
      '<p class="empty">Товар не найден. <a href="catalog.html">Вернуться в каталог</a></p>';
  }
}

// Фильтр по категории + перерисовка сетки
async function filterByCategory(categoryId) {
  catalogState.category = categoryId || '';

  document.querySelectorAll('.filter-btn').forEach((button) => {
    button.classList.toggle(
      'filter-btn--active',
      button.dataset.category === String(catalogState.category)
    );
  });

  const count = document.querySelector('#catalogCount');

  try {
    const products = await loadProducts(catalogState);
    renderProducts(products);
    if (count) count.textContent = `Найдено товаров: ${products.length}`;
  } catch (error) {
    const grid = document.querySelector('#catalogGrid');
    if (grid) {
      grid.innerHTML = '<p class="empty">Не удалось загрузить товары. Проверьте, что сервер запущен.</p>';
    }
    if (count) count.textContent = '';
  }
}

// Проверка полей формы перед отправкой
function validateForm(form) {
  const name = form.querySelector('[name="name"]');
  const email = form.querySelector('[name="email"]');
  const message = form.querySelector('[name="message"]');
  let valid = true;

  if (name.value.trim().length < 2) {
    showError(name, 'Укажите имя, минимум 2 символа');
    valid = false;
  } else {
    showError(name, '');
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.value.trim())) {
    showError(email, 'Проверьте адрес почты, например name@mail.ru');
    valid = false;
  } else {
    showError(email, '');
  }

  if (message.value.trim().length < 5) {
    showError(message, 'Напишите вопрос, минимум 5 символов');
    valid = false;
  } else {
    showError(message, '');
  }

  return valid;
}

// Пустой текст убирает ошибку, непустой — показывает
function showError(field, text) {
  const wrapper = field.closest('.field');
  if (!wrapper) return;

  wrapper.classList.toggle('field--error', Boolean(text));
  const hint = wrapper.querySelector('.field__error');
  if (hint) hint.textContent = text;
}

function openModal(modal) {
  if (!modal) return;
  modal.classList.add('modal--open');
  document.body.classList.add('no-scroll');
}

function closeModal(modal) {
  if (!modal) return;
  modal.classList.remove('modal--open');
  document.body.classList.remove('no-scroll');
}

// Открывает и закрывает меню, кнопка получает актуальный aria-expanded
function toggleMenu(menu, button) {
  const willOpen = menu.hidden;
  menu.hidden = !willOpen;
  button.setAttribute('aria-expanded', String(willOpen));
}

// Счётчик в шапке равен количеству товаров в корзине
function updateCartCount() {
  const counter = document.querySelector('#cartCount');
  if (counter) counter.textContent = readCart().length;
}

// Корзина хранится в localStorage, битые данные считаем пустой корзиной
function readCart() {
  try {
    const data = JSON.parse(localStorage.getItem(CART_KEY));
    return Array.isArray(data) ? data : [];
  } catch (error) {
    return [];
  }
}

// 24990 -> «24 990 ₽»
function formatPrice(value) {
  return Number(value).toLocaleString('ru-RU') + ' ₽';
}

```

## `public/images/logo.svg`

```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 34 34" width="34" height="34" role="img" aria-label="Домовой">
  <rect width="34" height="34" rx="6" fill="#2f8f5b"/>
  <path d="M8 17.5 17 9l9 8.5" fill="none" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M11.5 16.5V26h11v-9.5" fill="none" stroke="#ffffff" stroke-width="2.2" stroke-linejoin="round"/>
  <path d="M15 26v-5h4v5" fill="none" stroke="#ffffff" stroke-width="2.2" stroke-linejoin="round"/>
</svg>

```

## `prototype/proto.css`

```css
/* Прототип: только оттенки серого, системный шрифт, ширина 1200px */
* {
  box-sizing: border-box;
  margin: 0;
  padding: 0;
}

body {
  font-family: Arial, Helvetica, sans-serif;
  font-size: 13px;
  line-height: 1.45;
  color: #333;
  background: #fff;
}

a {
  color: #333;
  text-decoration: none;
}

.container {
  width: 1200px;
  margin: 0 auto;
  padding: 0 20px;
}

/* Подпись страницы прототипа */
.proto-label {
  background: #333;
  color: #fff;
  font-size: 12px;
  letter-spacing: 0.04em;
  padding: 6px 0;
}

.proto-label .container {
  display: flex;
  justify-content: space-between;
}

/* Заглушка картинки */
.img {
  display: flex;
  align-items: center;
  justify-content: center;
  background: #eee;
  border: 1px solid #ccc;
  color: #999;
  font-size: 11px;
  letter-spacing: 0.1em;
  text-transform: uppercase;
}

/* Заглушки строк текста */
.line {
  height: 9px;
  background: #eee;
  margin-bottom: 7px;
}

.line--40 { width: 40%; }
.line--60 { width: 60%; }
.line--80 { width: 80%; }

.btn {
  display: inline-block;
  border: 1px solid #999;
  padding: 7px 16px;
  font-size: 12px;
  background: #eee;
}

.btn--dark {
  background: #333;
  border-color: #333;
  color: #fff;
}

.title {
  font-size: 22px;
  font-weight: bold;
  margin-bottom: 12px;
}

.subtitle {
  font-size: 16px;
  font-weight: bold;
  margin-bottom: 10px;
}

.muted {
  color: #999;
}

/* Верхняя полоса и шапка */
.topbar {
  border-bottom: 1px solid #ccc;
  background: #f7f7f7;
  font-size: 12px;
  color: #666;
}

.topbar__inner {
  display: flex;
  gap: 24px;
  align-items: center;
  padding: 8px 0;
}

.topbar__right {
  margin-left: auto;
  display: flex;
  gap: 20px;
  align-items: center;
}

.header {
  border-bottom: 1px solid #ccc;
}

.header__inner {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 14px 0;
}

.logo {
  width: 120px;
  height: 36px;
}

.search {
  flex: 1;
  height: 34px;
  border: 1px solid #ccc;
  background: #f7f7f7;
  color: #999;
  padding: 9px 12px;
  font-size: 12px;
}

.header__icons {
  display: flex;
  gap: 16px;
  color: #666;
  font-size: 12px;
}

.menu {
  border-bottom: 1px solid #ccc;
  background: #f7f7f7;
}

.menu__inner {
  display: flex;
  gap: 26px;
  padding: 9px 0;
  font-size: 12px;
  color: #666;
}

/* Баннер и плитки */
.hero {
  display: flex;
  gap: 16px;
  padding: 20px 0;
}

.banner {
  flex: 1 1 60%;
  border: 1px solid #ccc;
  padding: 24px;
  display: flex;
  gap: 20px;
  align-items: center;
}

.banner__text {
  flex: 1;
}

.banner .img {
  width: 280px;
  height: 200px;
}

.tiles {
  flex: 0 0 38%;
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 10px;
}

.tile {
  border: 1px solid #ccc;
  padding: 8px;
  font-size: 12px;
}

.tile .img {
  height: 74px;
  margin-bottom: 6px;
}

/* Карточки товаров */
.section {
  padding: 20px 0;
  border-top: 1px solid #ccc;
}

.section__head {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  margin-bottom: 12px;
}

.cards {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 14px;
}

.card {
  border: 1px solid #ccc;
  padding: 8px;
}

.card .img {
  height: 150px;
  margin-bottom: 8px;
}

.card__name {
  font-size: 12px;
  margin-bottom: 6px;
}

.card__price {
  font-weight: bold;
  font-size: 14px;
  margin-bottom: 8px;
}

.card .btn {
  display: block;
  text-align: center;
}

/* Преимущества и бонус */
.advantages {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 14px;
}

.advantage {
  border: 1px solid #ccc;
  background: #f7f7f7;
  padding: 12px;
}

.advantage__icon {
  width: 28px;
  height: 28px;
  margin-bottom: 8px;
}

.bonus {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 20px;
  border: 1px solid #ccc;
  background: #f7f7f7;
  padding: 20px;
  margin-top: 20px;
}

/* Каталог */
.toolbar {
  display: flex;
  gap: 12px;
  margin-bottom: 12px;
}

.toolbar .search {
  flex: 1;
}

.toolbar__sort {
  width: 220px;
  height: 34px;
  border: 1px solid #ccc;
  background: #f7f7f7;
  padding: 8px 12px;
  color: #666;
  font-size: 12px;
}

.filters {
  display: flex;
  gap: 8px;
  margin-bottom: 16px;
}

.filter {
  border: 1px solid #ccc;
  padding: 6px 14px;
  font-size: 12px;
}

.filter--active {
  background: #333;
  color: #fff;
  border-color: #333;
}

/* Страница товара */
.product {
  display: flex;
  gap: 30px;
  padding: 20px 0;
}

.product .img {
  flex: 0 0 520px;
  height: 400px;
}

.product__info {
  flex: 1;
}

.product__price {
  display: flex;
  gap: 12px;
  align-items: baseline;
  margin: 10px 0;
  font-size: 22px;
  font-weight: bold;
}

.product__price s {
  font-size: 14px;
  font-weight: normal;
  color: #999;
}

.product__row {
  display: flex;
  gap: 40px;
  border-top: 1px solid #ccc;
  padding-top: 18px;
}

.product__row > div {
  flex: 1;
}

.specs {
  width: 100%;
  border-collapse: collapse;
  font-size: 12px;
}

.specs td {
  border-bottom: 1px solid #eee;
  padding: 7px 0;
  color: #666;
}

/* О нас */
.about {
  display: flex;
  gap: 30px;
  padding: 20px 0;
}

.about__text {
  flex: 1;
}

.about .img {
  flex: 0 0 480px;
  height: 340px;
}

.stats {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 14px;
  padding-bottom: 20px;
}

.stat {
  border: 1px solid #ccc;
  padding: 14px;
}

.stat__value {
  font-size: 22px;
  font-weight: bold;
}

/* Контакты */
.contacts {
  display: flex;
  gap: 30px;
  padding: 20px 0;
}

.contacts__info {
  flex: 1;
}

.contact-row {
  margin-bottom: 12px;
}

.map {
  height: 220px;
  margin-top: 12px;
}

.form {
  flex: 0 0 460px;
  border: 1px solid #ccc;
  padding: 18px;
}

.field {
  margin-bottom: 12px;
}

.field__label {
  display: block;
  font-size: 12px;
  color: #666;
  margin-bottom: 5px;
}

.field__input {
  height: 34px;
  border: 1px solid #ccc;
  background: #fff;
  color: #999;
  padding: 9px 10px;
  font-size: 12px;
}

.field__area {
  height: 84px;
}

/* Подвал */
.footer {
  border-top: 1px solid #ccc;
  background: #f7f7f7;
  padding: 24px 0 0;
}

.footer__grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 20px;
  padding-bottom: 20px;
}

.footer__title {
  font-size: 13px;
  font-weight: bold;
  margin-bottom: 10px;
}

.footer__list li {
  font-size: 12px;
  color: #666;
  margin-bottom: 6px;
}

.footer__bottom {
  border-top: 1px solid #ccc;
  padding: 12px 0;
  display: flex;
  justify-content: space-between;
  font-size: 11px;
  color: #999;
}

```

## `prototype/index.html`

```html
<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="UTF-8">
  <title>Прототип: Главная</title>
  <link rel="stylesheet" href="proto.css">
</head>
<body>

<div class="proto-label">
  <div class="container">
    <span>Прототип: Главная</span>
    <span>1200px · без адаптива · без JS</span>
  </div>
</div>

<div class="topbar">
  <div class="container topbar__inner">
    <span>Город</span>
    <span>Телефон</span>
    <div class="topbar__right">
      <span>Кнопка «Заказать звонок»</span>
    </div>
  </div>
</div>

<header class="header">
  <div class="container header__inner">
    <div class="logo img">Логотип</div>
    <div class="btn">Каталог</div>
    <div class="search">Поле поиска</div>
    <div class="header__icons">
      <span>Избранное</span>
      <span>Корзина (0)</span>
    </div>
  </div>
</header>

<nav class="menu">
  <div class="container menu__inner">
    <span>Диваны</span>
    <span>Кровати</span>
    <span>Шкафы</span>
    <span>Столы</span>
    <span>Стулья</span>
    <span>Кухни</span>
  </div>
</nav>

<main class="container">
  <section class="hero">
    <div class="banner">
      <div class="banner__text">
        <div class="line line--40"></div>
        <div class="title">Баннер акции:<br>«Диваны от 0 000 ₽»</div>
        <div class="line line--80"></div>
        <div class="line line--60"></div>
        <span class="btn btn--dark">Кнопка</span>
      </div>
      <div class="img">IMG</div>
    </div>

    <div class="tiles">
      <div class="tile"><div class="img">IMG</div>Диваны</div>
      <div class="tile"><div class="img">IMG</div>Кровати</div>
      <div class="tile"><div class="img">IMG</div>Шкафы</div>
      <div class="tile"><div class="img">IMG</div>Столы</div>
      <div class="tile"><div class="img">IMG</div>Стулья</div>
      <div class="tile"><div class="img">IMG</div>Кухни</div>
    </div>
  </section>

  <section class="section">
    <div class="section__head">
      <h2 class="subtitle">Хиты продаж</h2>
      <span class="muted">Ссылка «Весь каталог»</span>
    </div>
    <div class="cards">
      <article class="card">
        <div class="img">IMG</div>
        <div class="card__name">Название товара</div>
        <div class="card__price">0 000 ₽ <s class="muted">0 000 ₽</s></div>
        <span class="btn">Кнопка</span>
      </article>
      <article class="card">
        <div class="img">IMG</div>
        <div class="card__name">Название товара</div>
        <div class="card__price">0 000 ₽</div>
        <span class="btn">Кнопка</span>
      </article>
      <article class="card">
        <div class="img">IMG</div>
        <div class="card__name">Название товара</div>
        <div class="card__price">0 000 ₽</div>
        <span class="btn">Кнопка</span>
      </article>
      <article class="card">
        <div class="img">IMG</div>
        <div class="card__name">Название товара</div>
        <div class="card__price">0 000 ₽</div>
        <span class="btn">Кнопка</span>
      </article>
    </div>
  </section>

  <section class="section">
    <div class="advantages">
      <div class="advantage">
        <div class="advantage__icon img">IMG</div>
        <div class="card__name">Доставка</div>
        <div class="line"></div>
        <div class="line line--60"></div>
      </div>
      <div class="advantage">
        <div class="advantage__icon img">IMG</div>
        <div class="card__name">Сборка</div>
        <div class="line"></div>
        <div class="line line--60"></div>
      </div>
      <div class="advantage">
        <div class="advantage__icon img">IMG</div>
        <div class="card__name">Гарантия</div>
        <div class="line"></div>
        <div class="line line--60"></div>
      </div>
      <div class="advantage">
        <div class="advantage__icon img">IMG</div>
        <div class="card__name">Рассрочка</div>
        <div class="line"></div>
        <div class="line line--60"></div>
      </div>
    </div>

    <div class="bonus">
      <div>
        <div class="subtitle">Блок бонусной программы</div>
        <div class="line line--60"></div>
        <div class="line line--40"></div>
      </div>
      <span class="btn">Кнопка</span>
    </div>
  </section>
</main>

<footer class="footer">
  <div class="container">
    <div class="footer__grid">
      <div>
        <div class="footer__title">Каталог</div>
        <ul class="footer__list">
          <li>Диваны</li>
          <li>Кровати</li>
          <li>Шкафы</li>
          <li>Столы</li>
        </ul>
      </div>
      <div>
        <div class="footer__title">Покупателям</div>
        <ul class="footer__list">
          <li>Доставка и оплата</li>
          <li>Сборка</li>
          <li>Гарантия</li>
          <li>Рассрочка</li>
        </ul>
      </div>
      <div>
        <div class="footer__title">О компании</div>
        <ul class="footer__list">
          <li>О магазине</li>
          <li>Шоурумы</li>
          <li>Контакты</li>
        </ul>
      </div>
      <div>
        <div class="footer__title">Контакты</div>
        <ul class="footer__list">
          <li>Телефон</li>
          <li>Почта</li>
          <li>Адрес</li>
          <li>Часы работы</li>
        </ul>
      </div>
    </div>
    <div class="footer__bottom">
      <span>Copyright</span>
      <span>Подпись о ценах</span>
    </div>
  </div>
</footer>

</body>
</html>

```

## `prototype/catalog.html`

```html
<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="UTF-8">
  <title>Прототип: Каталог</title>
  <link rel="stylesheet" href="proto.css">
</head>
<body>

<div class="proto-label">
  <div class="container">
    <span>Прототип: Каталог</span>
    <span>1200px · без адаптива · без JS</span>
  </div>
</div>

<div class="topbar">
  <div class="container topbar__inner">
    <span>Город</span>
    <span>Телефон</span>
    <div class="topbar__right">
      <span>Кнопка «Заказать звонок»</span>
    </div>
  </div>
</div>

<header class="header">
  <div class="container header__inner">
    <div class="logo img">Логотип</div>
    <div class="btn">Каталог</div>
    <div class="search">Поле поиска</div>
    <div class="header__icons">
      <span>Избранное</span>
      <span>Корзина (0)</span>
    </div>
  </div>
</header>

<nav class="menu">
  <div class="container menu__inner">
    <span>Диваны</span>
    <span>Кровати</span>
    <span>Шкафы</span>
    <span>Столы</span>
    <span>Стулья</span>
    <span>Кухни</span>
  </div>
</nav>

<main class="container" style="padding-top: 20px; padding-bottom: 30px;">
  <div class="muted" style="margin-bottom: 10px;">Главная / Каталог</div>
  <div class="section__head">
    <h1 class="title">Каталог мебели</h1>
    <span class="muted">Найдено товаров: 00</span>
  </div>

  <div class="toolbar">
    <div class="search">Поиск по названию</div>
    <div class="toolbar__sort">Сортировка по цене</div>
  </div>

  <div class="filters">
    <span class="filter filter--active">Все товары</span>
    <span class="filter">Категория</span>
    <span class="filter">Категория</span>
    <span class="filter">Категория</span>
    <span class="filter">Категория</span>
    <span class="filter">Категория</span>
  </div>

  <div class="cards">
    <article class="card">
      <div class="img">IMG</div>
      <div class="card__name">Название товара</div>
      <div class="card__price">0 000 ₽</div>
      <span class="btn">Кнопка</span>
    </article>
    <article class="card">
      <div class="img">IMG</div>
      <div class="card__name">Название товара</div>
      <div class="card__price">0 000 ₽ <s class="muted">0 000 ₽</s></div>
      <span class="btn">Кнопка</span>
    </article>
    <article class="card">
      <div class="img">IMG</div>
      <div class="card__name">Название товара</div>
      <div class="card__price">0 000 ₽</div>
      <span class="btn">Кнопка</span>
    </article>
    <article class="card">
      <div class="img">IMG</div>
      <div class="card__name">Название товара</div>
      <div class="card__price">0 000 ₽</div>
      <span class="btn">Кнопка</span>
    </article>
    <article class="card">
      <div class="img">IMG</div>
      <div class="card__name">Название товара</div>
      <div class="card__price">0 000 ₽</div>
      <span class="btn">Кнопка</span>
    </article>
    <article class="card">
      <div class="img">IMG</div>
      <div class="card__name">Название товара</div>
      <div class="card__price">0 000 ₽</div>
      <span class="btn">Кнопка</span>
    </article>
    <article class="card">
      <div class="img">IMG</div>
      <div class="card__name">Название товара</div>
      <div class="card__price">0 000 ₽</div>
      <span class="btn">Кнопка</span>
    </article>
    <article class="card">
      <div class="img">IMG</div>
      <div class="card__name">Название товара</div>
      <div class="card__price">0 000 ₽</div>
      <span class="btn">Кнопка</span>
    </article>
  </div>
</main>

<footer class="footer">
  <div class="container">
    <div class="footer__grid">
      <div>
        <div class="footer__title">Каталог</div>
        <ul class="footer__list">
          <li>Диваны</li>
          <li>Кровати</li>
          <li>Шкафы</li>
          <li>Столы</li>
        </ul>
      </div>
      <div>
        <div class="footer__title">Покупателям</div>
        <ul class="footer__list">
          <li>Доставка и оплата</li>
          <li>Сборка</li>
          <li>Гарантия</li>
          <li>Рассрочка</li>
        </ul>
      </div>
      <div>
        <div class="footer__title">О компании</div>
        <ul class="footer__list">
          <li>О магазине</li>
          <li>Шоурумы</li>
          <li>Контакты</li>
        </ul>
      </div>
      <div>
        <div class="footer__title">Контакты</div>
        <ul class="footer__list">
          <li>Телефон</li>
          <li>Почта</li>
          <li>Адрес</li>
          <li>Часы работы</li>
        </ul>
      </div>
    </div>
    <div class="footer__bottom">
      <span>Copyright</span>
      <span>Подпись о ценах</span>
    </div>
  </div>
</footer>

</body>
</html>

```

## `prototype/product.html`

```html
<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="UTF-8">
  <title>Прототип: Карточка товара</title>
  <link rel="stylesheet" href="proto.css">
</head>
<body>

<div class="proto-label">
  <div class="container">
    <span>Прототип: Карточка товара</span>
    <span>1200px · без адаптива · без JS</span>
  </div>
</div>

<div class="topbar">
  <div class="container topbar__inner">
    <span>Город</span>
    <span>Телефон</span>
    <div class="topbar__right">
      <span>Кнопка «Заказать звонок»</span>
    </div>
  </div>
</div>

<header class="header">
  <div class="container header__inner">
    <div class="logo img">Логотип</div>
    <div class="btn">Каталог</div>
    <div class="search">Поле поиска</div>
    <div class="header__icons">
      <span>Избранное</span>
      <span>Корзина (0)</span>
    </div>
  </div>
</header>

<nav class="menu">
  <div class="container menu__inner">
    <span>Диваны</span>
    <span>Кровати</span>
    <span>Шкафы</span>
    <span>Столы</span>
    <span>Стулья</span>
    <span>Кухни</span>
  </div>
</nav>

<main class="container" style="padding-bottom: 30px;">
  <div class="muted" style="padding-top: 16px;">Главная / Каталог / Категория / Название товара</div>

  <div class="product">
    <div class="img">IMG</div>
    <div class="product__info">
      <div class="line line--40"></div>
      <h1 class="title">Название товара</h1>
      <div class="line line--60"></div>
      <div class="product__price">0 000 ₽ <s>0 000 ₽</s></div>
      <div class="muted" style="margin-bottom: 8px;">Бейдж «-15%» · «Есть на складе»</div>
      <span class="btn btn--dark">Кнопка «В корзину»</span>
      <div style="margin-top: 16px;">
        <div class="line line--60"></div>
        <div class="line line--60"></div>
        <div class="line line--40"></div>
      </div>
    </div>
  </div>

  <div class="product__row">
    <div>
      <div class="subtitle">Описание</div>
      <div class="line"></div>
      <div class="line"></div>
      <div class="line"></div>
      <div class="line line--80"></div>
    </div>
    <div>
      <div class="subtitle">Характеристики</div>
      <table class="specs">
        <tr><td>Параметр</td><td>Значение</td></tr>
        <tr><td>Параметр</td><td>Значение</td></tr>
        <tr><td>Параметр</td><td>Значение</td></tr>
        <tr><td>Параметр</td><td>Значение</td></tr>
        <tr><td>Параметр</td><td>Значение</td></tr>
      </table>
    </div>
  </div>
</main>

<footer class="footer">
  <div class="container">
    <div class="footer__grid">
      <div>
        <div class="footer__title">Каталог</div>
        <ul class="footer__list">
          <li>Диваны</li>
          <li>Кровати</li>
          <li>Шкафы</li>
          <li>Столы</li>
        </ul>
      </div>
      <div>
        <div class="footer__title">Покупателям</div>
        <ul class="footer__list">
          <li>Доставка и оплата</li>
          <li>Сборка</li>
          <li>Гарантия</li>
          <li>Рассрочка</li>
        </ul>
      </div>
      <div>
        <div class="footer__title">О компании</div>
        <ul class="footer__list">
          <li>О магазине</li>
          <li>Шоурумы</li>
          <li>Контакты</li>
        </ul>
      </div>
      <div>
        <div class="footer__title">Контакты</div>
        <ul class="footer__list">
          <li>Телефон</li>
          <li>Почта</li>
          <li>Адрес</li>
          <li>Часы работы</li>
        </ul>
      </div>
    </div>
    <div class="footer__bottom">
      <span>Copyright</span>
      <span>Подпись о ценах</span>
    </div>
  </div>
</footer>

</body>
</html>

```

## `prototype/about.html`

```html
<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="UTF-8">
  <title>Прототип: О нас</title>
  <link rel="stylesheet" href="proto.css">
</head>
<body>

<div class="proto-label">
  <div class="container">
    <span>Прототип: О нас</span>
    <span>1200px · без адаптива · без JS</span>
  </div>
</div>

<div class="topbar">
  <div class="container topbar__inner">
    <span>Город</span>
    <span>Телефон</span>
    <div class="topbar__right">
      <span>Кнопка «Заказать звонок»</span>
    </div>
  </div>
</div>

<header class="header">
  <div class="container header__inner">
    <div class="logo img">Логотип</div>
    <div class="btn">Каталог</div>
    <div class="search">Поле поиска</div>
    <div class="header__icons">
      <span>Избранное</span>
      <span>Корзина (0)</span>
    </div>
  </div>
</header>

<nav class="menu">
  <div class="container menu__inner">
    <span>Диваны</span>
    <span>Кровати</span>
    <span>Шкафы</span>
    <span>Столы</span>
    <span>Стулья</span>
    <span>Кухни</span>
  </div>
</nav>

<main class="container" style="padding-bottom: 30px;">
  <div class="muted" style="padding-top: 16px;">Главная / О нас</div>
  <h1 class="title" style="margin-top: 6px;">Заголовок страницы</h1>

  <div class="about">
    <div class="about__text">
      <div class="line"></div>
      <div class="line"></div>
      <div class="line line--80"></div>
      <div class="line"></div>
      <div class="line line--60"></div>
      <div class="line"></div>
      <div class="line line--80"></div>
      <div class="line line--40"></div>
    </div>
    <div class="img">IMG</div>
  </div>

  <div class="stats">
    <div class="stat">
      <div class="stat__value">0 000</div>
      <div class="muted">Подпись к цифре</div>
    </div>
    <div class="stat">
      <div class="stat__value">0 000</div>
      <div class="muted">Подпись к цифре</div>
    </div>
    <div class="stat">
      <div class="stat__value">0 000</div>
      <div class="muted">Подпись к цифре</div>
    </div>
    <div class="stat">
      <div class="stat__value">0 000</div>
      <div class="muted">Подпись к цифре</div>
    </div>
  </div>

  <div class="cards" style="grid-template-columns: repeat(3, 1fr);">
    <div class="advantage">
      <div class="subtitle">Заголовок</div>
      <div class="line"></div>
      <div class="line line--80"></div>
      <div class="line line--60"></div>
    </div>
    <div class="advantage">
      <div class="subtitle">Заголовок</div>
      <div class="line"></div>
      <div class="line line--80"></div>
      <div class="line line--60"></div>
    </div>
    <div class="advantage">
      <div class="subtitle">Заголовок</div>
      <div class="line"></div>
      <div class="line line--80"></div>
      <div class="line line--60"></div>
    </div>
  </div>
</main>

<footer class="footer">
  <div class="container">
    <div class="footer__grid">
      <div>
        <div class="footer__title">Каталог</div>
        <ul class="footer__list">
          <li>Диваны</li>
          <li>Кровати</li>
          <li>Шкафы</li>
          <li>Столы</li>
        </ul>
      </div>
      <div>
        <div class="footer__title">Покупателям</div>
        <ul class="footer__list">
          <li>Доставка и оплата</li>
          <li>Сборка</li>
          <li>Гарантия</li>
          <li>Рассрочка</li>
        </ul>
      </div>
      <div>
        <div class="footer__title">О компании</div>
        <ul class="footer__list">
          <li>О магазине</li>
          <li>Шоурумы</li>
          <li>Контакты</li>
        </ul>
      </div>
      <div>
        <div class="footer__title">Контакты</div>
        <ul class="footer__list">
          <li>Телефон</li>
          <li>Почта</li>
          <li>Адрес</li>
          <li>Часы работы</li>
        </ul>
      </div>
    </div>
    <div class="footer__bottom">
      <span>Copyright</span>
      <span>Подпись о ценах</span>
    </div>
  </div>
</footer>

</body>
</html>

```

## `prototype/contacts.html`

```html
<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="UTF-8">
  <title>Прототип: Контакты</title>
  <link rel="stylesheet" href="proto.css">
</head>
<body>

<div class="proto-label">
  <div class="container">
    <span>Прототип: Контакты</span>
    <span>1200px · без адаптива · без JS</span>
  </div>
</div>

<div class="topbar">
  <div class="container topbar__inner">
    <span>Город</span>
    <span>Телефон</span>
    <div class="topbar__right">
      <span>Кнопка «Заказать звонок»</span>
    </div>
  </div>
</div>

<header class="header">
  <div class="container header__inner">
    <div class="logo img">Логотип</div>
    <div class="btn">Каталог</div>
    <div class="search">Поле поиска</div>
    <div class="header__icons">
      <span>Избранное</span>
      <span>Корзина (0)</span>
    </div>
  </div>
</header>

<nav class="menu">
  <div class="container menu__inner">
    <span>Диваны</span>
    <span>Кровати</span>
    <span>Шкафы</span>
    <span>Столы</span>
    <span>Стулья</span>
    <span>Кухни</span>
  </div>
</nav>

<main class="container" style="padding-bottom: 30px;">
  <div class="muted" style="padding-top: 16px;">Главная / Контакты</div>
  <h1 class="title" style="margin-top: 6px;">Заголовок страницы</h1>

  <div class="contacts">
    <div class="contacts__info">
      <div class="contact-row">
        <div class="card__name">Адрес</div>
        <div class="line line--60"></div>
      </div>
      <div class="contact-row">
        <div class="card__name">Телефон</div>
        <div class="line line--40"></div>
      </div>
      <div class="contact-row">
        <div class="card__name">Почта</div>
        <div class="line line--40"></div>
      </div>
      <div class="contact-row">
        <div class="card__name">Часы работы</div>
        <div class="line line--60"></div>
      </div>
      <div class="img map">Карта-заглушка</div>
    </div>

    <div class="form">
      <div class="subtitle">Форма обратной связи</div>
      <div class="field">
        <span class="field__label">Имя</span>
        <div class="field__input">Поле ввода</div>
      </div>
      <div class="field">
        <span class="field__label">Email</span>
        <div class="field__input">Поле ввода</div>
      </div>
      <div class="field">
        <span class="field__label">Сообщение</span>
        <div class="field__input field__area">Поле ввода</div>
      </div>
      <span class="btn btn--dark">Кнопка</span>
      <div class="line" style="margin-top: 12px;"></div>
      <div class="line line--80"></div>
    </div>
  </div>
</main>

<footer class="footer">
  <div class="container">
    <div class="footer__grid">
      <div>
        <div class="footer__title">Каталог</div>
        <ul class="footer__list">
          <li>Диваны</li>
          <li>Кровати</li>
          <li>Шкафы</li>
          <li>Столы</li>
        </ul>
      </div>
      <div>
        <div class="footer__title">Покупателям</div>
        <ul class="footer__list">
          <li>Доставка и оплата</li>
          <li>Сборка</li>
          <li>Гарантия</li>
          <li>Рассрочка</li>
        </ul>
      </div>
      <div>
        <div class="footer__title">О компании</div>
        <ul class="footer__list">
          <li>О магазине</li>
          <li>Шоурумы</li>
          <li>Контакты</li>
        </ul>
      </div>
      <div>
        <div class="footer__title">Контакты</div>
        <ul class="footer__list">
          <li>Телефон</li>
          <li>Почта</li>
          <li>Адрес</li>
          <li>Часы работы</li>
        </ul>
      </div>
    </div>
    <div class="footer__bottom">
      <span>Copyright</span>
      <span>Подпись о ценах</span>
    </div>
  </div>
</footer>

</body>
</html>

```

## `.env`

```text
PORT=3000
DB_FILE=database.db
```

## `public/images/`

Бинарные файлы, в текст не выводятся:

- `logo.svg` — логотип (текстом выше)
- `banner.jpg` — фото для баннера
- `about.jpg` — фото шоурума
- `products/p1.jpg` … `products/p16.jpg` — фото 16 товаров
