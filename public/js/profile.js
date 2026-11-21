'use strict';

document.addEventListener('DOMContentLoaded', initProfile);

async function initProfile() {
  const content = document.querySelector('#profileContent');
  if (!content) return;

  const guest = document.querySelector('#profileGuest');
  let user;

  try {
    user = await getCurrentUser();
  } catch (error) {
    if (guest) guest.hidden = false;
    return;
  }

  content.hidden = false;
  if (guest) guest.hidden = true;

  const name = document.querySelector('#profileName');
  if (name) name.textContent = user.name + ' · ' + user.email;

  fillProfile(user);
  initProfileForm();
  initLogout();
  loadOrders();
}

async function getCurrentUser() {
  const response = await fetch('/api/auth/session', { credentials: 'same-origin' });
  if (!response.ok) throw new Error('Не удалось проверить сессию');

  const data = await response.json();
  if (!data.user) throw new Error('Не авторизован');

  return data.user;
}

function fillProfile(user) {
  const form = document.querySelector('#profileForm');

  ['name', 'phone', 'email', 'address'].forEach((field) => {
    const input = form.querySelector(`[name="${field}"]`);
    if (input) input.value = user[field] || '';
  });
}

function initProfileForm() {
  const form = document.querySelector('#profileForm');
  const errorBox = document.querySelector('#profileError');
  const saved = document.querySelector('#profileSaved');

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    errorBox.textContent = '';
    saved.textContent = '';

    const name = form.querySelector('[name="name"]');
    const phone = form.querySelector('[name="phone"]');
    const address = form.querySelector('[name="address"]');
    let valid = true;

    if (name.value.trim().length < 2) {
      setError(name, 'Укажите имя, минимум 2 символа');
      valid = false;
    } else {
      setError(name, '');
    }

    const digits = phone.value.replace(/\D/g, '');
    if (digits.length < 10 || digits.length > 11) {
      setError(phone, 'Телефон в формате +7 (999) 123-45-67');
      valid = false;
    } else {
      setError(phone, '');
    }

    if (!valid) return;

    const submit = form.querySelector('[type="submit"]');
    submit.disabled = true;

    try {
      const response = await fetch('/api/auth/me', {
        method: 'PATCH',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.value.trim(),
          phone: phone.value.trim(),
          address: address.value.trim(),
        }),
      });
      const result = await response.json().catch(() => ({}));

      if (!response.ok) throw new Error(result.error || 'Не удалось сохранить данные');

      saved.textContent = 'Данные сохранены';
      setTimeout(() => {
        saved.textContent = '';
      }, 3000);
    } catch (error) {
      errorBox.textContent = error.message;
    } finally {
      submit.disabled = false;
    }
  });

  form.addEventListener('input', (event) => {
    if (event.target.closest('.field--error')) setError(event.target, '');
  });
}

function initLogout() {
  const button = document.querySelector('#logoutBtn');
  if (!button) return;

  button.addEventListener('click', async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' });
    } finally {
      window.location.replace('auth.html');
    }
  });
}

async function loadOrders() {
  const list = document.querySelector('#ordersList');

  try {
    const response = await fetch('/api/orders', { credentials: 'same-origin' });
    if (!response.ok) throw new Error('Не удалось загрузить заказы');

    const orders = await response.json();
    renderOrders(orders);

    const count = document.querySelector('#ordersCount');
    if (count) count.textContent = orders.length ? 'Всего заказов: ' + orders.length : '';
  } catch (error) {
    list.innerHTML =
      '<p class="empty">Не удалось загрузить заказы. Проверьте, что сервер запущен.</p>';
  }
}

function renderOrders(orders) {
  const list = document.querySelector('#ordersList');

  if (orders.length === 0) {
    list.innerHTML =
      '<p class="empty">Заказов пока нет. Выберите мебель в <a href="catalog.html">каталоге</a> — оформленный заказ появится здесь.</p>';
    return;
  }

  const statuses = { new: 'Принят', done: 'Выполнен', canceled: 'Отменён' };

  list.innerHTML = orders
    .map(
      (order) => `
      <article class="order">
        <div class="order__head">
          <div>
            <h3 class="order__number">Заказ №${order.number}</h3>
            <span class="order__date">${formatDate(order.created_at)}</span>
          </div>
          <span class="order__status">${statuses[order.status] || order.status}</span>
        </div>
        <ul class="order__items">
          ${order.items
            .map(
              (item) =>
                `<li><span>${item.name} × ${item.quantity}</span><span>${formatPrice(
                  item.price * item.quantity
                )}</span></li>`
            )
            .join('')}
        </ul>
        <div class="order__foot">
          <span>Доставка: ${order.address}</span>
          <span class="order__total">${formatPrice(order.total)}</span>
        </div>
      </article>`
    )
    .join('');
}

function setError(field, text) {
  const wrapper = field.closest('.field');
  if (!wrapper) return;

  wrapper.classList.toggle('field--error', Boolean(text));
  const hint = wrapper.querySelector('.field__error');
  if (hint) hint.textContent = text;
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
