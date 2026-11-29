import * as prefs from './prefs.mjs';
import * as env from './env.mjs';
import { h, btn } from '../service/ui.mjs';
export function start() {
  const open = btn('⚙ Pengaturan', () => dialog.showModal(), 'quiet'); open.id = 'settings-open'; open.setAttribute('aria-haspopup', 'dialog');
  const check = (key, text, hint) => h('label', { class: 'svc-check' }, h('input', { type: 'checkbox', id: 'set-' + key, checked: !!prefs.get(key), onchange: e => prefs.set(key, e.target.checked) }), ' ' + text, hint ? h('small', {}, ' ' + hint) : null);
  const pick = (key, text, options) => h('div', {}, h('label', { class: 'field', for: 'set-' + key }, text), h('select', { id: 'set-' + key, value: prefs.get(key), onchange: e => prefs.set(key, e.target.value) }, options.map(([v, t]) => h('option', { value: v }, t))));
  const volume = h('input', { type: 'range', id: 'set-volume', min: 0, max: 100, step: 5, value: prefs.get('volume'), oninput: e => prefs.set('volume', Number(e.target.value)) });
  const weather = [['off', 'Tidak ditampilkan'], ...(env.PROVIDER ? [['actual', 'Cuaca aktual lokasi saya (meminta izin lokasi)']] : []), ...Object.entries(env.WEATHER).map(([k, v]) => [k, 'Pratinjau: ' + v])];
  const dialog = h('dialog', { id: 'settings', class: 'panel', 'aria-labelledby': 'settings-title' },
    h('h2', { id: 'settings-title' }, 'Pengaturan tampilan'),
    pick('lang', 'Bahasa', [['id', 'Indonesia'], ['en', 'English']]),
    check('sound', 'Suara suasana', 'Mati secara bawaan.'), h('label', { class: 'field', for: 'set-volume' }, 'Volume'), volume,
    check('lite', 'Mode ringan', 'Tanpa gambar latar berat dan efek.'),
    check('motion', 'Kurangi gerak', 'Mematikan animasi.'),
    check('wand', 'Kursor tongkat sihir', 'Hanya untuk tetikus.'),
    pick('weather', 'Cuaca', weather),
    env.PROVIDER ? null : h('p', { class: 'dim' }, 'Cuaca aktual belum diaktifkan. Pilihan pratinjau hanya simulasi tampilan.'),
    h('p', { class: 'dim' }, 'Pengaturan disimpan di perangkat ini.'),
    btn('Tutup', () => dialog.close(), 'button'));
  document.body.append(dialog);
  dialog.addEventListener('click', e => { if (e.target === dialog) dialog.close(); });
  const light = document.querySelector('#light'); light.before(open);
  addEventListener('prefs', () => { for (const k of ['sound', 'lite', 'motion', 'wand']) dialog.querySelector('#set-' + k).checked = !!prefs.get(k); for (const k of ['lang', 'weather']) dialog.querySelector('#set-' + k).value = prefs.get(k); });
}
