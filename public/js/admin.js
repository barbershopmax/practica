'use strict';

// Запросы админки ходят с cookie-сессией и всегда ждут JSON
async function adminRequest(url, options = {}) {
  const config = { credentials: 'same-origin', ...options };

  if (config.body) {
    config.headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
  }

  const response = await fetch(url, config);
  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    const error = new Error(data.error || 'Не удалось выполнить запрос');
    error.status = response.status;
    throw error;
  }

  return data;
}

document.addEventListener('DOMContentLoaded', () => {
  const loginForm = document.querySelector('#adminLoginForm');
  if (loginForm) initLogin(loginForm);

  if (document.querySelector('#adminPanel')) initPanel();
});

// --- Вход ---

function initLogin(form) {
  // Уже вошедшего сразу отправляем в панель
  adminRequest('/api/admin/me')
    .then(() => window.location.replace('admin.html'))
    .catch(() => {});

  const errorBox = document.querySelector('#loginError');

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    errorBox.textContent = '';

    const data = Object.fromEntries(new FormData(form));

    if (!data.email.trim() || !data.password) {
      errorBox.textContent = 'Введите почту и пароль';
      return;
    }

    const submit = form.querySelector('[type="submit"]');
    submit.disabled = true;

    try {
      await adminRequest('/api/admin/login', {
        method: 'POST',
        body: JSON.stringify({ email: data.email, password: data.password }),
      });
      window.location.replace('admin.html');
    } catch (error) {
      errorBox.textContent = error.message;
    } finally {
      submit.disabled = false;
    }
  });
}

// --- Панель ---

async function initPanel() {
  try {
    const result = await adminRequest('/api/admin/me');
    document.querySelector('#adminName').textContent = result.admin.name + ' · ' + result.admin.email;
  } catch (error) {
    window.location.replace('admin-login.html');
    return;
  }

  initLogout();
  initAnnouncementForm();
  initAnnouncementActions();
  loadAnnouncements();
}

function initLogout() {
  document.querySelector('#logoutBtn').addEventListener('click', async () => {
    try {
      await adminRequest('/api/admin/logout', { method: 'POST' });
    } finally {
      window.location.replace('admin-login.html');
    }
  });
}

function initAnnouncementForm() {
  const form = document.querySelector('#announcementForm');
  const errorBox = document.querySelector('#announcementError');
  const status = document.querySelector('#announcementStatus');

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    errorBox.textContent = '';
    status.textContent = '';

    const data = Object.fromEntries(new FormData(form));
    data.published = form.querySelector('[name="published"]').checked;

    const submit = form.querySelector('[type="submit"]');
    submit.disabled = true;

    try {
      await adminRequest('/api/admin/announcements', {
        method: 'POST',
        body: JSON.stringify({
          title: data.title,
          text: data.text,
          published: data.published,
        }),
      });

      form.reset();
      status.textContent = 'Объявление сохранено';
      loadAnnouncements();
    } catch (error) {
      errorBox.textContent = error.message;
    } finally {
      submit.disabled = false;
    }
  });
}

function initAnnouncementActions() {
  const list = document.querySelector('#adminAnnouncements');

  list.addEventListener('click', async (event) => {
    const toggle = event.target.closest('[data-toggle]');

    if (toggle) {
      toggle.disabled = true;

      try {
        await adminRequest('/api/admin/announcements/' + toggle.dataset.toggle, {
          method: 'PATCH',
          body: JSON.stringify({ published: toggle.dataset.published !== '1' }),
        });
        loadAnnouncements();
      } catch (error) {
        alert(error.message);
        toggle.disabled = false;
      }
      return;
    }

    const remove = event.target.closest('[data-delete]');

    if (remove) {
      if (!window.confirm('Удалить объявление? Это действие нельзя отменить.')) return;

      remove.disabled = true;

      try {
        await adminRequest('/api/admin/announcements/' + remove.dataset.delete, { method: 'DELETE' });
        loadAnnouncements();
      } catch (error) {
        alert(error.message);
        remove.disabled = false;
      }
    }
  });
}

async function loadAnnouncements() {
  const list = document.querySelector('#adminAnnouncements');

  try {
    const items = await adminRequest('/api/admin/announcements');
    renderAnnouncements(items);
  } catch (error) {
    if (error.status === 401) {
      window.location.replace('admin-login.html');
      return;
    }
    list.innerHTML = '<p class="empty">Не удалось загрузить объявления.</p>';
  }
}

function renderAnnouncements(items) {
  const list = document.querySelector('#adminAnnouncements');

  if (items.length === 0) {
    list.innerHTML = '<p class="empty">Объявлений пока нет. Добавьте первое через форму слева.</p>';
    return;
  }

  list.innerHTML = items
    .map(
      (item) => `
      <article class="admin-announcement">
        <div class="admin-announcement__head">
          <div>
            <h3>${escapeHtml(item.title)}</h3>
            <span class="announcement__date">${formatDate(item.created_at)}</span>
          </div>
          <span class="status${item.published ? '' : ' status--draft'}">${
            item.published ? 'Опубликовано' : 'Черновик'
          }</span>
        </div>
        <p class="admin-announcement__text">${escapeHtml(item.text)}</p>
        <div class="admin-actions">
          <button class="btn btn--small btn--outline" type="button"
            data-toggle="${item.id}" data-published="${item.published}">
            ${item.published ? 'Снять с сайта' : 'Опубликовать'}
          </button>
          <button class="btn btn--small btn--danger" type="button" data-delete="${item.id}">Удалить</button>
        </div>
      </article>`
    )
    .join('');
}

function escapeHtml(value) {
  return String(value).replace(
    /[&<>"']/g,
    (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char])
  );
}

// «2026-11-21 14:05:00» -> «21 ноября 2026 г.»
function formatDate(value) {
  const date = new Date(String(value).replace(' ', 'T'));
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });
}
