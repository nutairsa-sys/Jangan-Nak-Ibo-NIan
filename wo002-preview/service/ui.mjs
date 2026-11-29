// Pembantu DOM. Semua teks dari server dipasang sebagai teks, tidak pernah sebagai HTML.
export function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (v === null || v === undefined || v === false) continue; if (k.startsWith('on')) el.addEventListener(k.slice(2), v); else if (k === 'value') el.value = v; else if (k === 'checked') el.checked = true; else el.setAttribute(k, v === true ? '' : v); }
  el.append(...kids.flat(Infinity).filter(k => k !== null && k !== undefined && k !== false));
  if (tag === 'select' && attrs.value !== undefined && attrs.value !== null) el.value = attrs.value;
  return el;
}
export const money = n => n === null || n === undefined || n === '' ? 'Harga belum ditetapkan' : 'Rp' + Number(n).toLocaleString('id-ID');
export const when = s => new Date(s).toLocaleString(document.documentElement.lang === 'en' ? 'en-GB' : 'id-ID', { dateStyle: 'medium', timeStyle: 'short' });
export const MISSING = 'Belum tersedia pada data resmi.';
export const btn = (text, onclick, cls = 'button secondary') => h('button', { type: 'button', class: cls, onclick }, text);
export const go = (href, text, cls = 'button secondary') => h('a', { href, class: cls }, text);
export const empty = (...t) => h('div', { class: 'empty' }, t);
export const status = () => h('p', { class: 'svc-status', role: 'status', 'aria-live': 'polite' });
export function say(el, text, error) { el.textContent = text; el.dataset.error = error ? '1' : ''; }
// Jalankan aksi sekali, tampilkan hasil pada elemen status.
export async function act(button, out, fn, ok) {
  if (button) button.disabled = true; say(out, 'Memproses…');
  try { await fn(); say(out, ok || ''); } catch (e) { say(out, e.message, true); }
  finally { if (button) button.disabled = false; }
}
/* fields: {name,label,type,required,value,options,maxlength,autocomplete,accept,placeholder} */
export function form(fields, submitText, onSubmit, { ok = 'Tersimpan.', id } = {}) {
  const out = status(), button = h('button', { class: 'button', type: 'submit' }, submitText);
  const rows = fields.map(f => {
    const base = { name: f.name, id: (id || 'f') + '-' + f.name, required: f.required, maxlength: f.maxlength };
    let input;
    if (f.type === 'select') input = h('select', { ...base, value: f.value ?? '' }, h('option', { value: '' }, '— pilih —'), f.options.map(([v, t]) => h('option', { value: v }, t)));
    else if (f.type === 'area') { input = h('textarea', { ...base, rows: 3 }); input.value = f.value ?? ''; }
    else if (f.type === 'check') input = h('input', { ...base, type: 'checkbox', checked: !!f.value });
    else input = h('input', { ...base, type: f.type || 'text', autocomplete: f.autocomplete, accept: f.accept, placeholder: f.placeholder, step: f.type === 'number' ? 'any' : null, min: f.type === 'number' ? '0' : null, value: f.value ?? null });
    return f.type === 'check' ? h('label', { class: 'svc-check' }, input, ' ' + f.label) : h('div', {}, h('label', { class: 'field', for: base.id }, f.label + (f.required ? ' *' : '')), input);
  });
  const el = h('form', { id, class: 'svc-form', onsubmit: e => {
    e.preventDefault(); const v = {};
    for (const f of fields) { const i = el.elements.namedItem(f.name); v[f.name] = f.type === 'check' ? i.checked : f.type === 'file' ? i.files[0] || null : f.type === 'number' ? (i.value === '' ? null : Number(i.value)) : f.type === 'password' ? i.value : i.value.trim(); }
    act(button, out, () => onSubmit(v, el), ok);
  } }, rows, button, out);
  return el;
}
