import { AR } from './ar.js';
import { MESSAGES } from './messages.js';

const KEY = 'medora.language';
let current = 'en';
try { current = localStorage.getItem(KEY) === 'ar' ? 'ar' : 'en'; } catch { /* storage blocked: English */ }

export const language = () => current;
export function setLanguage(value) {
  current = value;
  document.documentElement.lang = value;
  document.documentElement.dir = value === 'ar' ? 'rtl' : 'ltr';
  try { localStorage.setItem(KEY, value); } catch { /* keep it for this visit */ }
}
/** The English text is the key, so a missing translation still shows readable text. */
export function t(text, params) {
  const s = (current === 'ar' && AR[text]) || text;
  return params ? s.replace(/\{(\w+)\}/g, (m, k) => (params[k] ?? m)) : s;
}
export function errorText({ code, params } = {}) {
  const p = params?.date ? { ...params, date: dateText(params.date) } : params;
  return t(MESSAGES[code] ?? MESSAGES.SERVER_ERROR, p ?? {});
}

const locale = () => (current === 'ar' ? 'ar-JO-u-nu-latn-ca-gregory' : 'en-GB');
const format = (date, options) => new Intl.DateTimeFormat(locale(), options).format(date).replace('Sept', 'Sep');
export const dateText = (iso) => (iso ? format(new Date(`${iso}T00:00:00Z`), { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '-');
export const dateTime = (iso) => (iso ? `${format(new Date(iso), { day: '2-digit', month: 'short', year: 'numeric' })}, ${format(new Date(iso), { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })}` : '-');
/** "Rana Khalil" becomes "Rana K.", as in the movement history mockup. */
export const shortName = (name) => { const [first, ...rest] = (name ?? '-').split(' '); return rest.length ? `${first} ${rest.at(-1)[0]}.` : first; };
