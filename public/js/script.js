'use strict';

// Ключ, под которым корзина лежит в localStorage
const CART_KEY = 'domovoy-cart';

// Избранные товары храним массивом id
const FAVORITES_KEY = 'domovoy-favorites';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

// Текущее состояние фильтров каталога
const catalogState = { category: '', search: '', sort: '' };

document.addEventListener('DOMContentLoaded', init);

// Включаем только те блоки, которые есть на текущей странице
function init() {
  updateCartCount();
  syncFavoriteButtons();

  // --- Избранное: сердечки на карточках и отдельная страница ---
  document.addEventListener('click', (event) => {
    const button = event.target.closest('[data-favorite]');
    if (!button) return;

    toggleFavorite(Number(button.dataset.favorite));
    syncFavoriteButtons();

    if (document.querySelector('#favoritesGrid')) renderFavorites();
  });

  if (document.querySelector('#favoritesGrid')) renderFavorites();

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

    const id = Number(button.dataset.addToCart);
    const cart = readCart();
    const existing = cart.find((item) => item.id === id);

    // Повторное добавление увеличивает количество, а не создаёт вторую строку
    if (existing) {
      existing.quantity = Math.min(existing.quantity + 1, 99);
    } else {
      cart.push({
        id,
        name: button.dataset.name,
        price: Number(button.dataset.price),
        image: button.dataset.image || '',
        quantity: 1,
      });
    }

    writeCart(cart);

    // Короткое подтверждение прямо на кнопке
    const originalText = button.textContent;
    button.textContent = 'Добавлено';
    setTimeout(() => {
      button.textContent = originalText;
    }, 1200);
  });

  // --- Главная: опубликованные объявления ---
  if (document.querySelector('#announcementsList')) loadAnnouncements();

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

  // --- Корзина: список товаров, количество и оформление заказа ---
  const cartPage = document.querySelector('#cartPage');
  if (cartPage) {
    renderCart();
    loadCheckoutUser();

    const checkoutForm = document.querySelector('#checkoutForm');

    document.querySelector('#cartList').addEventListener('click', (event) => {
      const qtyButton = event.target.closest('[data-qty]');
      if (qtyButton) {
        changeQuantity(Number(qtyButton.dataset.id), Number(qtyButton.dataset.qty));
        return;
      }

      const removeButton = event.target.closest('[data-remove]');
      if (removeButton) removeFromCart(Number(removeButton.dataset.remove));
    });

    checkoutForm.addEventListener('submit', async (event) => {
      event.preventDefault();

      const errorBox = document.querySelector('#checkoutError');
      if (errorBox) errorBox.textContent = '';

      if (!validateCheckout(checkoutForm)) return;

      const data = Object.fromEntries(new FormData(checkoutForm));
      const cart = readCart();
      const submit = checkoutForm.querySelector('[type="submit"]');
      submit.disabled = true;

      try {
        const response = await fetch('/api/orders', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: data.name,
            phone: data.phone,
            email: data.email,
            address: data.address,
            comment: data.comment,
            items: cart.map((item) => ({ id: item.id, quantity: item.quantity })),
          }),
        });
        const result = await response.json();

        if (!response.ok) {
          // Сессия могла закончиться — тогда снова показываем приглашение войти
          if (response.status === 401) {
            checkoutUser = null;
            syncCheckoutVisibility();
          }
          throw new Error(result.error || 'Не удалось оформить заказ');
        }

        writeCart([]);
        renderCart();
        checkoutForm.reset();

        const number = document.querySelector('#orderNumber');
        if (number) number.textContent = result.order.number;
        openModal(document.querySelector('#orderModal'));
      } catch (error) {
        if (errorBox) errorBox.textContent = error.message;
      } finally {
        submit.disabled = false;
      }
    });

    checkoutForm.addEventListener('input', (event) => {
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
          <button class="favorite-btn" type="button" data-favorite="${product.id}"
            aria-pressed="false" aria-label="Добавить в избранное">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M12 20s-7-4.4-7-9a4 4 0 0 1 7-2.6A4 4 0 0 1 19 11c0 4.6-7 9-7 9Z"/></svg>
          </button>
          <div class="product-card__body">
            <a class="product-card__name" href="product.html?id=${product.id}">${product.name}</a>
            <div class="product-card__prices">
              <span class="price">${formatPrice(product.price)}</span>
              ${product.old_price ? `<span class="price price--old">${formatPrice(product.old_price)}</span>` : ''}
            </div>
            <button class="btn btn--card" type="button"
              data-add-to-cart="${product.id}" data-name="${product.name}" data-price="${product.price}"
              data-image="images/${product.image}">
              В корзину
            </button>
          </div>
        </article>`;
    })
    .join('');

  syncFavoriteButtons();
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
          <button class="favorite-btn" type="button" data-favorite="${product.id}"
            aria-pressed="false" aria-label="Добавить в избранное">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M12 20s-7-4.4-7-9a4 4 0 0 1 7-2.6A4 4 0 0 1 19 11c0 4.6-7 9-7 9Z"/></svg>
          </button>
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
            data-add-to-cart="${product.id}" data-name="${product.name}" data-price="${product.price}"
            data-image="images/${product.image}">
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

    syncFavoriteButtons();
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

// Счётчик в шапке равен количеству единиц товара в корзине
function updateCartCount() {
  const counter = document.querySelector('#cartCount');
  if (counter) {
    counter.textContent = readCart().reduce((sum, item) => sum + item.quantity, 0);
  }
}

// Корзина хранится в localStorage, битые данные считаем пустой корзиной
function readCart() {
  try {
    const data = JSON.parse(localStorage.getItem(CART_KEY));
    if (!Array.isArray(data)) return [];

    return data
      .filter((item) => item && Number.isFinite(Number(item.id)))
      .map((item) => ({
        id: Number(item.id),
        name: String(item.name || 'Товар'),
        price: Number(item.price) || 0,
        image: item.image || '',
        quantity: Math.min(Math.max(Number(item.quantity) || 1, 1), 99),
      }));
  } catch (error) {
    return [];
  }
}

function writeCart(cart) {
  localStorage.setItem(CART_KEY, JSON.stringify(cart));
  updateCartCount();
}

function cartTotal(cart) {
  return cart.reduce((sum, item) => sum + item.price * item.quantity, 0);
}

// Рисуем корзину на странице оформления заказа
function renderCart() {
  const list = document.querySelector('#cartList');
  if (!list) return;

  const cart = readCart();
  const summary = document.querySelector('#cartSummary');
  const empty = cart.length === 0;

  if (summary) summary.hidden = empty;
  syncCheckoutVisibility();

  if (empty) {
    list.innerHTML =
      '<p class="empty">Корзина пуста. Выберите мебель в <a href="catalog.html">каталоге</a>.</p>';
    return;
  }

  list.innerHTML = cart
    .map(
      (item) => `
      <article class="cart-item">
        ${
          item.image
            ? `<img class="cart-item__img" src="${item.image}" alt="${item.name}" width="96" height="72">`
            : '<div class="cart-item__img cart-item__img--empty"></div>'
        }
        <div class="cart-item__body">
          <a class="cart-item__name" href="product.html?id=${item.id}">${item.name}</a>
          <span class="cart-item__price">${formatPrice(item.price)} за шт.</span>
        </div>
        <div class="qty">
          <button type="button" data-qty="-1" data-id="${item.id}" aria-label="Уменьшить количество">−</button>
          <span>${item.quantity}</span>
          <button type="button" data-qty="1" data-id="${item.id}" aria-label="Увеличить количество">+</button>
        </div>
        <span class="cart-item__sum">${formatPrice(item.price * item.quantity)}</span>
        <button class="cart-item__remove" type="button" data-remove="${item.id}" aria-label="Удалить товар">×</button>
      </article>`
    )
    .join('');

  const count = document.querySelector('#cartTotalCount');
  const total = document.querySelector('#cartTotalSum');
  if (count) count.textContent = cart.reduce((sum, item) => sum + item.quantity, 0) + ' шт.';
  if (total) total.textContent = formatPrice(cartTotal(cart));
}

function changeQuantity(id, delta) {
  const cart = readCart();
  const item = cart.find((entry) => entry.id === id);
  if (!item) return;

  item.quantity = Math.min(Math.max(item.quantity + delta, 1), 99);
  writeCart(cart);
  renderCart();
}

function removeFromCart(id) {
  writeCart(readCart().filter((item) => item.id !== id));
  renderCart();
}

// Перед оформлением проверяем контакты и адрес
function validateCheckout(form) {
  const name = form.querySelector('[name="name"]');
  const phone = form.querySelector('[name="phone"]');
  const email = form.querySelector('[name="email"]');
  const address = form.querySelector('[name="address"]');
  let valid = true;

  if (name.value.trim().length < 2) {
    showError(name, 'Укажите имя, минимум 2 символа');
    valid = false;
  } else {
    showError(name, '');
  }

  const digits = phone.value.replace(/\D/g, '');
  if (digits.length < 10 || digits.length > 11) {
    showError(phone, 'Телефон в формате +7 (999) 123-45-67');
    valid = false;
  } else {
    showError(phone, '');
  }

  if (!EMAIL_RE.test(email.value.trim())) {
    showError(email, 'Проверьте адрес почты, например name@mail.ru');
    valid = false;
  } else {
    showError(email, '');
  }

  if (address.value.trim().length < 5) {
    showError(address, 'Укажите улицу, дом и квартиру');
    valid = false;
  } else {
    showError(address, '');
  }

  return valid;
}

// Текущий покупатель из cookie-сессии (гость — это null, а не ошибка)
async function getCurrentUser() {
  const response = await fetch('/api/auth/session', { credentials: 'same-origin' });
  if (!response.ok) throw new Error('Не удалось проверить сессию');

  const data = await response.json();
  if (!data.user) throw new Error('Не авторизован');

  return data.user;
}

// Оформление заказа доступно только вошедшему покупателю
let checkoutUser = null;
let checkoutChecked = false;

async function loadCheckoutUser() {
  const form = document.querySelector('#checkoutForm');

  try {
    checkoutUser = await getCurrentUser();
    fillCheckoutFields(form, checkoutUser);
  } catch (error) {
    checkoutUser = null;
  }

  checkoutChecked = true;
  syncCheckoutVisibility();
}

// Форму показываем только после проверки сессии, чтобы не было мигания
function syncCheckoutVisibility() {
  if (!checkoutChecked) return;

  const form = document.querySelector('#checkoutForm');
  const notice = document.querySelector('#checkoutLogin');
  const hasItems = readCart().length > 0;

  if (form) form.hidden = !hasItems || !checkoutUser;
  if (notice) notice.hidden = !hasItems || Boolean(checkoutUser);
}

function fillCheckoutFields(form, user) {
  if (!form || !user) return;

  ['name', 'phone', 'email', 'address'].forEach((field) => {
    const input = form.querySelector(`[name="${field}"]`);
    if (input && user[field]) input.value = user[field];
  });
}

// Объявления с админ-панели: показываем только опубликованные
async function loadAnnouncements() {
  const list = document.querySelector('#announcementsList');
  const section = document.querySelector('#announcements');
  if (!list) return;

  try {
    const response = await fetch('/api/announcements');
    if (!response.ok) throw new Error('Ошибка запроса');

    const items = await response.json();

    // Без объявлений блок на главной не занимает место
    if (items.length === 0) {
      if (section) section.hidden = true;
      return;
    }

    list.innerHTML = items
      .map(
        (item) => `
        <article class="announcement">
          <span class="announcement__date">${formatDate(item.created_at)}</span>
          <h3>${escapeHtml(item.title)}</h3>
          <p>${escapeHtml(item.text)}</p>
        </article>`
      )
      .join('');
  } catch (error) {
    if (section) section.hidden = true;
  }
}

function escapeHtml(value) {
  return String(value).replace(
    /[&<>"']/g,
    (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char])
  );
}

// Избранное: id товаров в localStorage в порядке добавления
function readFavorites() {
  try {
    const data = JSON.parse(localStorage.getItem(FAVORITES_KEY));
    if (!Array.isArray(data)) return [];
    return data.map(Number).filter(Number.isFinite);
  } catch (error) {
    return [];
  }
}

function toggleFavorite(id) {
  const favorites = readFavorites();
  const index = favorites.indexOf(id);

  if (index === -1) {
    favorites.push(id);
  } else {
    favorites.splice(index, 1);
  }

  localStorage.setItem(FAVORITES_KEY, JSON.stringify(favorites));
  return favorites;
}

// Все сердечки на странице показывают актуальное состояние
function syncFavoriteButtons() {
  const favorites = readFavorites();

  document.querySelectorAll('[data-favorite]').forEach((button) => {
    const active = favorites.includes(Number(button.dataset.favorite));
    button.classList.toggle('favorite-btn--active', active);
    button.setAttribute('aria-pressed', String(active));
    button.setAttribute('aria-label', active ? 'Убрать из избранного' : 'Добавить в избранное');
  });
}

// Страница избранного: берём все товары и оставляем выбранные
async function renderFavorites() {
  const grid = document.querySelector('#favoritesGrid');
  if (!grid) return;

  const favorites = readFavorites();
  const count = document.querySelector('#favoritesCount');

  if (favorites.length === 0) {
    grid.innerHTML =
      '<p class="empty">В избранном пока ничего нет. Нажимайте на сердечко в <a href="catalog.html">каталоге</a>, чтобы сохранить товар.</p>';
    if (count) count.textContent = '';
    return;
  }

  try {
    const products = await loadProducts();
    const saved = favorites
      .map((id) => products.find((product) => product.id === id))
      .filter(Boolean);

    renderProducts(saved, '#favoritesGrid');
    if (count) count.textContent = `Товаров: ${saved.length}`;
  } catch (error) {
    grid.innerHTML =
      '<p class="empty">Не удалось загрузить избранное. Проверьте, что сервер запущен.</p>';
    if (count) count.textContent = '';
  }
}

// «2026-11-21 14:05:00» -> «21 ноября 2026 г.»
function formatDate(value) {
  const date = new Date(String(value).replace(' ', 'T'));
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });
}

// 24990 -> «24 990 ₽»
function formatPrice(value) {
  return Number(value).toLocaleString('ru-RU') + ' ₽';
}
