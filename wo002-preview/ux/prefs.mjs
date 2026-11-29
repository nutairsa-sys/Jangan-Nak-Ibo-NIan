// Preferensi tampilan per perangkat. Disimpan lokal bila peramban mengizinkan.
const KEY = 'nutairsa-prefs';
export const DEFAULTS = Object.freeze({ lang: 'id', sound: false, volume: 40, lite: false, motion: false, wand: false, weather: 'off' });
let data = { ...DEFAULTS };
try { data = { ...data, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; if (localStorage.getItem('nutairsa-light') === 'true' && !localStorage.getItem(KEY)) data.lite = true; } catch {}
const root = document.documentElement;
export const get = k => data[k];
export const reducedMotion = () => data.motion || matchMedia('(prefers-reduced-motion: reduce)').matches;
function apply() {
  root.classList.toggle('lightweight', !!data.lite);
  root.classList.toggle('reduce-motion', reducedMotion());
  root.classList.toggle('wand', !!data.wand && !data.lite);
  root.lang = data.lang === 'en' ? 'en' : 'id';
  const light = document.querySelector('#light'); if (light) light.setAttribute('aria-pressed', String(!!data.lite));
}
export function set(k, v) {
  data[k] = v;
  try { localStorage.setItem(KEY, JSON.stringify(data)); localStorage.setItem('nutairsa-light', String(!!data.lite)); } catch {}
  apply(); dispatchEvent(new CustomEvent('prefs', { detail: k }));
}
apply();
matchMedia('(prefers-reduced-motion: reduce)').addEventListener?.('change', () => { apply(); dispatchEvent(new CustomEvent('prefs', { detail: 'motion' })); });
