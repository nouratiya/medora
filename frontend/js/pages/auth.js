import { api } from '../api.js';
import { errorText, t } from '../i18n.js';
import { button, h, icon, input } from '../ui.js';
import { check, schemas } from '/shared/validate.js';

export function login({ languageButton, signedIn }) {
  const username = input({ name: 'username', label: t('Username'), placeholder: t('Enter your username'), autocomplete: 'username', maxlength: 50 });
  const password = input({ name: 'password', label: t('Password'), placeholder: t('Enter your password'), type: 'password', autocomplete: 'current-password', maxlength: 128 });
  username.target.setAttribute('autocapitalize', 'none');
  const text = h('span');
  const error = h('div', { class: 'error-box', role: 'alert', hidden: true }, icon('alert', 17), text);
  const submit = button(t('Sign in'), { type: 'submit' });
  const show = (message) => {
    error.hidden = !message;
    text.textContent = message ?? '';
    for (const f of [username, password]) f.target.setAttribute('aria-invalid', String(Boolean(message)));
  };
  const form = h('form', { novalidate: true, oninput: () => show(), onsubmit: async (e) => {
    e.preventDefault();
    if (submit.disabled) return;
    const data = { username: username.get(), password: password.get() };
    if (!check(schemas.login(), data).valid) { show(t('Enter your username and password.')); return; }
    submit.disabled = true;
    try {
      signedIn(await api('POST', '/auth/login', data));
    } catch (err) {
      show(errorText(err));
      password.target.focus();
    } finally { submit.disabled = false; }
  } }, username.el, password.el, error, submit);
  return h('div', { class: 'login' }, languageButton(), h('main', { class: 'card', style: { display: 'block' } },
    h('div', { class: 'brand' }, h('img', { src: '/logo.svg', width: 30, height: 30, alt: '' }), 'Medora'),
    h('h1', null, t('Sign in')),
    h('p', { class: 'lead' }, t('Enter your username and password to continue.')),
    form,
    h('p', { class: 'info-box', style: { margin: '18px 0' } }, t('Your role decides which pages you can see: Admin, Pharmacist / Manager or Pharmacy Staff.')),
    h('p', { class: 'note' }, t('Forgot your password? Ask your Admin to reset it.'))));
}
