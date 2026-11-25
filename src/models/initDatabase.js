const db = require('./database');
const { hashPassword } = require('./auth');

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

    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      customer_id TEXT NOT NULL,
      name TEXT NOT NULL,
      phone TEXT NOT NULL,
      email TEXT NOT NULL,
      address TEXT NOT NULL,
      comment TEXT,
      total INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'new',
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS order_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL,
      product_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      price INTEGER NOT NULL,
      quantity INTEGER NOT NULL,
      FOREIGN KEY (order_id) REFERENCES orders (id) ON DELETE CASCADE,
      FOREIGN KEY (product_id) REFERENCES products (id)
    );

    CREATE TABLE IF NOT EXISTS admins (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS admin_sessions (
      token TEXT PRIMARY KEY,
      admin_id INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      expires_at TEXT NOT NULL,
      FOREIGN KEY (admin_id) REFERENCES admins (id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS announcements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      text TEXT NOT NULL,
      published INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      phone TEXT NOT NULL,
      address TEXT,
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS user_sessions (
      token TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      expires_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
    );
  `);

  // Заказы теперь привязаны к аккаунту: добавляем колонку в уже созданную базу
  const orderColumns = db.prepare('PRAGMA table_info(orders)').all();
  if (!orderColumns.some((column) => column.name === 'user_id')) {
    db.exec('ALTER TABLE orders ADD COLUMN user_id INTEGER REFERENCES users (id)');
  }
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

  // Тестовый администратор создаётся, только если админов ещё нет
  const adminsCount = db.prepare('SELECT COUNT(*) AS count FROM admins').get().count;
  if (adminsCount === 0) {
    const email = process.env.ADMIN_EMAIL || 'admin@domovoy.ru';
    const password = process.env.ADMIN_PASSWORD || 'admin12345';

    db.prepare('INSERT INTO admins (email, name, password_hash) VALUES (?, ?, ?)').run(
      email.toLowerCase(),
      'Администратор',
      hashPassword(password)
    );
  }

  // Тестовый профиль покупателя для проверки входа и истории заказов
  const usersCount = db.prepare('SELECT COUNT(*) AS count FROM users').get().count;
  if (usersCount === 0) {
    db.prepare('INSERT INTO users (name, email, phone, address, password_hash) VALUES (?, ?, ?, ?, ?)').run(
      'Анна Смирнова',
      'anna@mail.ru',
      '+7 (916) 555-12-34',
      'Москва, ул. Лесная, 7, кв. 12',
      hashPassword('anna12345')
    );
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
