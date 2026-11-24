const express = require('express');
const db = require('../models/database');
const { requireUser } = require('./auth');

const router = express.Router();
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

// Характеристики лежат в БД строкой JSON — клиенту отдаём объект
function withSpecs(product) {
  return {
    ...product,
    specs: product.specs ? JSON.parse(product.specs) : {},
  };
}

// Номер заказа для людей: 1 -> DM-00001
function orderNumber(id) {
  return 'DM-' + String(id).padStart(5, '0');
}

// Заказ вместе с позициями
function getOrder(id) {
  const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(id);
  if (!order) return null;

  order.items = db
    .prepare('SELECT product_id, name, price, quantity FROM order_items WHERE order_id = ? ORDER BY id')
    .all(id);
  order.number = orderNumber(order.id);

  return order;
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

// GET /api/orders — история заказов вошедшего покупателя
router.get('/orders', requireUser, (req, res) => {
  const orders = db
    .prepare('SELECT id FROM orders WHERE user_id = ? ORDER BY id DESC LIMIT 50')
    .all(req.user.id)
    .map((row) => getOrder(row.id));

  res.json(orders);
});

// POST /api/orders — оформление заказа из корзины
router.post('/orders', requireUser, (req, res) => {
  const body = req.body || {};
  const name = String(body.name || '').trim();
  const phone = String(body.phone || '').trim();
  const email = String(body.email || '').trim();
  const address = String(body.address || '').trim();
  const comment = String(body.comment || '').trim();
  const items = Array.isArray(body.items) ? body.items : [];

  if (name.length < 2) {
    return res.status(400).json({ error: 'Укажите имя' });
  }
  if (phone.replace(/\D/g, '').length < 10) {
    return res.status(400).json({ error: 'Укажите телефон' });
  }
  if (!EMAIL_RE.test(email)) {
    return res.status(400).json({ error: 'Проверьте email' });
  }
  if (address.length < 5) {
    return res.status(400).json({ error: 'Укажите адрес доставки' });
  }
  if (items.length === 0) {
    return res.status(400).json({ error: 'Корзина пуста' });
  }
  if (items.length > 50) {
    return res.status(400).json({ error: 'Слишком много позиций в заказе' });
  }

  // Цену и название берём из базы, а не из запроса
  const findProduct = db.prepare('SELECT id, name, price FROM products WHERE id = ?');
  const rows = [];

  for (const item of items) {
    const productId = Number(item && item.id);
    const quantity = Number(item && item.quantity);

    if (!Number.isInteger(productId) || !Number.isInteger(quantity) || quantity < 1 || quantity > 99) {
      return res.status(400).json({ error: 'Неверное количество товара' });
    }

    const product = findProduct.get(productId);
    if (!product) {
      return res.status(400).json({ error: 'Товар не найден в каталоге' });
    }

    rows.push({ product, quantity });
  }

  const total = rows.reduce((sum, row) => sum + row.product.price * row.quantity, 0);

  // Заголовок и позиции пишутся одной транзакцией
  const createOrder = db.transaction(() => {
    const result = db
      .prepare(
        `INSERT INTO orders (customer_id, user_id, name, phone, email, address, comment, total)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(String(req.user.id), req.user.id, name, phone, email, address, comment || null, total);

    const insertItem = db.prepare(
      'INSERT INTO order_items (order_id, product_id, name, price, quantity) VALUES (?, ?, ?, ?, ?)'
    );

    rows.forEach((row) => {
      insertItem.run(result.lastInsertRowid, row.product.id, row.product.name, row.product.price, row.quantity);
    });

    return result.lastInsertRowid;
  });

  const orderId = createOrder();
  res.status(201).json({ order: getOrder(orderId) });
});

// GET /api/announcements — опубликованные объявления для сайта
router.get('/announcements', (req, res) => {
  const announcements = db
    .prepare(
      `SELECT id, title, text, created_at
       FROM announcements
       WHERE published = 1
       ORDER BY id DESC
       LIMIT 20`
    )
    .all();

  res.json(announcements);
});

module.exports = router;
