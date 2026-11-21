'use strict';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

document.addEventListener('DOMContentLoaded', initAuth);

function initAuth() {
  const params = new URLSearchParams(window.location.search);

  // После входа возвращаем туда, откуда пришли (только свои страницы)
  const target = params.get('redirect') === 'cart.html' ? 'cart.html' : 'profile.html';

  // Уже вошедшего сразу отправляем дальше
  fetch('/api/auth/session', { credentials: 'same-origin' })
    .then((response) => response.json())
    .then((data) => {
      if (data.user) window.location.replace(target);
    })
    .catch(() => {});

  initTabs();
  initLoginForm(target);
  initRegisterForm(target);
}

function initTabs() {
  const tabs = document.querySelectorAll('.auth-tab');
  const forms = {
    login: document.querySelector('#loginForm'),
    register: document.querySelector('#registerForm'),
  };

  tabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      tabs.forEach((item) => {
        const active = item === tab;
        item.classList.toggle('auth-tab--active', active);
        item.setAttribute('aria-selected', String(active));
      });

      Object.entries(forms).forEach(([name, form]) => {
        if (form) form.hidden = name !== tab.dataset.tab;
      });
    });
  });
}

function initLoginForm(target) {
  const form = document.querySelector('#loginForm');
  if (!form) return;

  const errorBox = document.querySelector('#loginError');

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    errorBox.textContent = '';

    const email = form.querySelector('[name="email"]');
    const password = form.querySelector('[name="password"]');
    let valid = true;

    if (!EMAIL_RE.test(email.value.trim())) {
      setError(email, 'Проверьте адрес почты');
      valid = false;
    } else {
      setError(email, '');
    }

    if (!password.value) {
      setError(password, 'Введите пароль');
      valid = false;
    } else {
      setError(password, '');
    }

    if (!valid) return;

    await submitAuth(
      form,
      '/api/auth/login',
      { email: email.value.trim(), password: password.value },
      errorBox,
      target
    );
  });

  form.addEventListener('input', (event) => {
    if (event.target.closest('.field--error')) setError(event.target, '');
  });
}

function initRegisterForm(target) {
  const form = document.querySelector('#registerForm');
  if (!form) return;

  const errorBox = document.querySelector('#registerError');

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    errorBox.textContent = '';

    const name = form.querySelector('[name="name"]');
    const email = form.querySelector('[name="email"]');
    const phone = form.querySelector('[name="phone"]');
    const password = form.querySelector('[name="password"]');
    let valid = true;

    if (name.value.trim().length < 2) {
      setError(name, 'Укажите имя, минимум 2 символа');
      valid = false;
    } else {
      setError(name, '');
    }

    if (!EMAIL_RE.test(email.value.trim())) {
      setError(email, 'Проверьте адрес почты');
      valid = false;
    } else {
      setError(email, '');
    }

    const digits = phone.value.replace(/\D/g, '');
    if (digits.length < 10 || digits.length > 11) {
      setError(phone, 'Телефон в формате +7 (999) 123-45-67');
      valid = false;
    } else {
      setError(phone, '');
    }

    if (password.value.length < 6) {
      setError(password, 'Пароль — минимум 6 символов');
      valid = false;
    } else {
      setError(password, '');
    }

    if (!valid) return;

    await submitAuth(
      form,
      '/api/auth/register',
      {
        name: name.value.trim(),
        email: email.value.trim(),
        phone: phone.value.trim(),
        password: password.value,
      },
      errorBox,
      target
    );
  });

  form.addEventListener('input', (event) => {
    if (event.target.closest('.field--error')) setError(event.target, '');
  });
}

async function submitAuth(form, url, body, errorBox, target) {
  const submit = form.querySelector('[type="submit"]');
  submit.disabled = true;

  try {
    const response = await fetch(url, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const result = await response.json().catch(() => ({}));

    if (!response.ok) throw new Error(result.error || 'Не удалось выполнить запрос');

    window.location.replace(target);
  } catch (error) {
    errorBox.textContent = error.message;
  } finally {
    submit.disabled = false;
  }
}

function setError(field, text) {
  const wrapper = field.closest('.field');
  if (!wrapper) return;

  wrapper.classList.toggle('field--error', Boolean(text));
  const hint = wrapper.querySelector('.field__error');
  if (hint) hint.textContent = text;
}
