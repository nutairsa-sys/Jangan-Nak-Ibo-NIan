import * as api from './api.mjs';
import { h, go, btn, money, empty, status, act, say, form, MISSING } from './ui.mjs';
export const AVAILABILITY = { coming_soon: 'Coming Soon', tersedia: 'Tersedia', pre_order: 'Pre-order', tidak_tersedia: 'Tidak tersedia' };
export const NATURE = { foto_nyata: 'Dokumentasi produk nyata', render_konsep: 'Konsep desain (render)', simulasi: 'Simulasi', dokumen: 'Dokumen pendukung' };
const CARTKIND = { 'IBO Master System': 'digital', Rental: 'sewa' };
export const kindOf = p => p.book ? 'buku' : CARTKIND[p.division] || 'fisik';
const test = p => (p.is_test ? '[UJI] ' : '') + p.name;
const orderable = p => p.availability === 'tersedia' || p.availability === 'pre_order';
async function mediaNode(m, p) {
  const label = h('figcaption', {}, h('b', {}, NATURE[m.nature] || 'Jenis media belum ditandai'), m.caption ? ' · ' + m.caption : '');
  let node;
  try {
    if (m.url) node = h('a', { href: m.url, target: '_blank', rel: 'noopener noreferrer' }, 'Buka video');
    else { const url = await api.signed('mo-media', m.path);
      node = m.kind === 'image' ? h('img', { src: url, alt: m.caption || p.name, loading: 'lazy' }) : m.kind === 'video' ? h('video', { src: url, controls: true, preload: 'metadata' }) : h('a', { href: url, target: '_blank', rel: 'noopener noreferrer' }, 'Buka dokumen'); }
  } catch { node = h('span', {}, 'Media tidak dapat dimuat.'); }
  return h('figure', {}, node, label);
}
export async function card(p) {
  const photo = p.media.find(m => m.kind === 'image');
  return h('article', { class: 'card', 'data-slug': p.slug }, h('strong', {}, test(p)), h('p', {}, AVAILABILITY[p.availability] || 'Coming Soon'), h('p', {}, p.summary), photo ? await mediaNode(photo, p) : null, h('p', {}, money(p.price)), go('#/produk/' + p.slug, 'Lihat detail'));
}
export const grid = async items => { const g = h('div', { class: 'cards svc-cards', 'data-catalog': '1' }); g.append(...await Promise.all(items.map(card))); return g; };
function needLogin(out) { if (api.current()) return false; say(out, 'Masuk dengan akun konsumen untuk menyimpan.', true); out.append(' ', go('#/login', 'Masuk', 'svc-chip')); return true; }
function configurator(p, data) {
  const out = status(), summary = h('div', { class: 'svc-summary' });
  if (!data.parameters.length) return empty('Konfigurator produk ini belum tersedia.');
  const inputs = new Map();
  const rows = data.parameters.map(x => {
    const id = 'cfg-' + x.id;
    const input = x.type === 'select' ? h('select', { id }, h('option', { value: '' }, '— pilih —'), x.options.split(';').map(s => s.trim()).filter(Boolean).map(s => h('option', { value: s }, s)))
      : h('input', { id, type: x.type === 'number' ? 'number' : 'text', step: 'any', min: x.min, max: x.max, maxlength: 200 });
    inputs.set(x.id, input);
    const hint = x.type === 'number' && (x.min != null || x.max != null) ? ` (batas ${x.min ?? '…'} – ${x.max ?? '…'})` : '';
    return h('div', { 'data-param': x.id }, h('label', { class: 'field', for: id }, x.label + (x.unit ? ' · ' + x.unit : '') + hint + (x.required ? ' *' : '')), input);
  });
  const active = x => !x.depends_on || inputs.get(x.depends_on)?.value.trim() === x.depends_value;
  const values = () => Object.fromEntries(data.parameters.filter(active).map(x => [x.id, inputs.get(x.id).value.trim()]).filter(([, v]) => v !== ''));
  const refresh = () => {
    data.parameters.forEach((x, i) => { rows[i].hidden = !active(x); });
    const v = values(), picked = data.parameters.filter(x => v[x.id] !== undefined);
    summary.replaceChildren(h('b', {}, 'Ringkasan pilihan'), picked.length ? h('ul', {}, picked.map(x => h('li', {}, `${x.label}: ${v[x.id]} ${x.unit}`))) : h('p', {}, 'Belum ada pilihan.'), h('small', {}, 'Versi master: ' + data.master_version));
  };
  const name = h('input', { id: 'cfg-name', maxlength: 120, value: 'Konfigurasi ' + p.name });
  const save = h('button', { type: 'submit', class: 'button' }, 'Simpan konfigurasi');
  const el = h('form', { id: 'configurator', class: 'svc-form', oninput: refresh, onchange: refresh, onsubmit: e => {
    e.preventDefault(); if (needLogin(out)) return;
    const missing = data.parameters.find(x => active(x) && x.required && !inputs.get(x.id).value.trim());
    if (missing) return say(out, `Parameter "${missing.label}" wajib diisi.`, true);
    act(save, out, () => api.rpc('cs_save_configuration', { p_slug: p.slug, p_name: name.value.trim(), p_values: values() }), 'Konfigurasi tersimpan di Ruang Pribadi.');
  } }, rows, summary, h('label', { class: 'field', for: 'cfg-name' }, 'Nama konfigurasi'), name, save, out);
  refresh(); return el;
}
export const locked = () => h('div', { class: 'notice', 'data-locked': '1' }, h('b', {}, 'KONFIGURASI GRATIS — HASIL PERHITUNGAN DETAIL BERBAYAR'), h('ul', {}, ['BoQ / Back Up Volume', 'RAB', 'AHS', 'Kebutuhan material', 'Kebutuhan tenaga kerja', 'Laporan perhitungan'].map(x => h('li', {}, '🔒 ' + x))), h('small', {}, 'Mesin hitung belum terhubung dan pembayaran belum aktif. Tidak ada hasil yang dikirim ke perangkat Anda.'));
export async function productPage(slug) {
  const p = (await api.catalog()).find(x => x.slug === slug);
  if (!p) return h('section', { class: 'panel' }, h('h1', {}, 'Produk tidak tersedia'), h('p', {}, 'Produk belum diterbitkan atau sudah diarsipkan.'), go('#/divisions', 'Ke 19 Kawasan'));
  const params = p.configurable ? await api.parameters(slug) : null;
  const media = await Promise.all(p.media.map(m => mediaNode(m, p)));
  const out = status();
  const variant = p.variants.length ? h('select', { id: 'variant', 'aria-label': 'Variasi' }, h('option', { value: '' }, 'Tanpa variasi'), p.variants.map(v => h('option', { value: v.id }, v.name + ' · ' + money(v.price ?? p.price)))) : null;
  const add = (list, text) => h('button', { type: 'button', class: 'button' + (list === 'wishlist' ? ' secondary' : ''), 'data-add': list, onclick: e => { if (needLogin(out)) return; const args = { p_kind: kindOf(p), p_list: list, p_slug: slug }; if (variant?.value) args.p_variant = Number(variant.value); act(e.currentTarget, out, () => api.rpc('cs_add_item', args), list === 'wishlist' ? 'Masuk wishlist.' : 'Masuk keranjang. Tidak ada kewajiban membeli.'); } }, text);
  const row = (t, v) => h('div', {}, h('h2', {}, t), h('p', { class: 'svc-text' }, v || MISSING));
  return h('section', { class: 'panel svc-product' }, h('h1', {}, test(p)),
    h('p', {}, [p.code ? 'Kode ' + p.code : 'Kode belum ditetapkan', p.category || 'Kategori belum ditetapkan', p.division || 'Tanpa divisi'].join(' · ')),
    h('p', { class: 'notice' }, `Status: ${AVAILABILITY[p.availability]} · Versi data ${p.revision}. Pembelian belum aktif.`),
    p.book ? h('p', {}, `Penulis: ${p.book.author} · Penerbit: ${p.book.publisher || MISSING}${p.book.isbn ? ' · ISBN ' + p.book.isbn : ''}`) : null,
    row('Deskripsi', p.description || p.summary), h('h2', {}, 'Media'), media.length ? h('div', { class: 'svc-media' }, media) : empty('Belum ada foto, render, video, atau dokumen.'),
    h('h2', {}, 'Spesifikasi teknis'), p.specs.length ? h('ul', {}, p.specs.map(s => h('li', {}, `${s.label}: ${s.value} ${s.unit}`))) : h('p', {}, MISSING),
    h('h2', {}, 'Harga & variasi'), h('p', {}, money(p.price) + (p.price_note ? ' · ' + p.price_note : '')), variant,
    row('Biaya tambahan', p.extra_costs), row('Kelebihan', p.benefits), row('Kekurangan', p.drawbacks), row('Batas penggunaan', p.limitations), row('Ketentuan penggunaan', p.usage_terms),
    h('div', { class: 'svc-chips' }, orderable(p) ? add('keranjang', 'Tambah ke keranjang') : null, add('wishlist', 'Simpan ke wishlist'), go('#/permintaan', 'Kebutuhan khusus')), out,
    params ? [h('h2', {}, 'Konfigurasi'), configurator(p, params), locked()] : null);
}
export async function bookstore() {
  const books = (await api.catalog().catch(() => [])).filter(p => p.book);
  return h('section', { class: 'panel' }, h('h1', {}, 'NUTAIRSA Bookstore'),
    books.length ? [h('p', { class: 'notice' }, 'Katalog pratinjau. Transaksi buku belum aktif.'), await grid(books)] : h('p', {}, 'Coming Soon · Buku dan layanan penerbit sedang disiapkan.'), go('#/plaza', 'Kembali ke Main Plaza'));
}
