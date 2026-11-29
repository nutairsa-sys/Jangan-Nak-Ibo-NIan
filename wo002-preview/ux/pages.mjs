// Halaman WO-005: Tentang & Tim, Bookstore virtual, rangka toko, tinjauan interior, sponsor Gerbang.
import * as api from '../service/api.mjs';
import { h, go, empty } from '../service/ui.mjs';
import { grid } from '../service/catalog.mjs';
import { pageRegistry, sponsorTiers, supportedByCategories } from '../registry.mjs';
export const SHOPS = pageRegistry.filter(p => p.group === 'Pertokoan & divisi');
const slug = s => s.toLowerCase().replace(/'/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
const review = () => new URLSearchParams(location.search).get('tinjau') === 'interior';
// Konten halaman yang diterbitkan Master Owner. Kosong bila belum ada atau belum dipasang di server.
let contentOnce = null;
export const content = () => contentOnce ||= api.rpcPublic('mo_public_content').then(x => x || {}).catch(() => ({}));
export const forgetContent = () => { contentOnce = null; };
const TEAM = [
  ['rania', 'Rania', 'Chief Coordinator', 'Koordinasi tim, integrasi sistem, dan audit.'],
  ['claudia', 'Claudia', 'Chief Technology Officer', 'Teknologi dan pengembangan sistem.'],
  ['sonia', 'Sonia', 'Chief Operations Officer', 'Operasional, standar, dan pengendalian.'],
  ['olive', 'Olive', 'Project & Engineering', 'Perencanaan, engineering, dan pelaksanaan proyek.'],
  ['tera', 'Tera', 'Kreatif & Aplikasi', 'Desain antarmuka, konten, dan aplikasi.'],
  ['astrid', 'Astrid', 'Data & Riset', 'Analisis data dan riset.']
];
const person = (file, name, role, text, tag) => h('figure', { class: 'person' },
  h('img', { src: `./tim/${file}.webp`, alt: name, width: 618, height: 638, loading: 'lazy' }),
  h('figcaption', {}, h('strong', {}, name), h('span', { class: 'person-role' }, role), h('p', {}, text), h('small', {}, tag)));
export async function aboutPage() {
  const c = await content();
  return h('section', { class: 'panel about' },
    h('p', { class: 'eyebrow' }, 'Tentang NUTAIRSA'), h('h1', {}, 'NUTAIRSA'), h('p', { class: 'about-motto', lang: 'id', translate: 'no' }, 'Jangan Nak Ibo Nian'),
    c.about_philosophy ? h('p', { class: 'svc-text', translate: 'no' }, c.about_philosophy) : h('p', {}, 'Semboyan yang menyertai NUTAIRSA. Uraian resminya sedang disiapkan oleh Founder.'),
    h('h2', {}, 'Visi perusahaan'),
    c.about_vision ? h('p', { class: 'svc-text', translate: 'no' }, c.about_vision) : [h('p', {}, 'NUTAIRSA adalah pusat pelayanan dan perdagangan yang berorientasi pada penyelesaian kebutuhan, khususnya engineering dan konstruksi, sekaligus ruang pendidikan.'), h('p', {}, 'Pengunjung tidak wajib membeli untuk menikmati dan belajar di NUTAIRSA.')],
    h('h2', {}, 'Founder'), h('div', { class: 'people founder' }, person('kang-muna', 'Kang Muna', 'Founder & Chairman', 'Penggagas dan penentu arah NUTAIRSA.', 'Founder')),
    h('h2', {}, 'Enam Pendekar'), h('p', { class: 'notice' }, 'Enam pendekar adalah representasi asisten virtual (AI), bukan karyawan manusia. Mereka belum terhubung otomatis ke layanan konsumen di situs ini.'),
    h('div', { class: 'people' }, TEAM.map(t => person(t[0], t[1], t[2], t[3], 'Asisten virtual'))),
    h('h2', {}, 'IRSA'), h('div', { class: 'about-irsa' }, h('img', { src: './irsa-master-baru.png', alt: 'IRSA' }), h('p', {}, 'IRSA, Insinyur Sak Anane, adalah maskot NUTAIRSA.')),
    h('div', { class: 'svc-chips' }, go('#/plaza', 'Kembali ke Main Plaza'), go('#/bookstore', 'NUTAIRSA Bookstore', 'svc-chip')));
}
const uniq = list => [...new Set(list.filter(Boolean))].sort((a, b) => a.localeCompare(b, 'id'));
export async function bookstorePage() {
  const books = (await api.catalog().catch(() => [])).filter(p => p.book);
  const shelf = h('div', { id: 'book-shelf' }), q = h('input', { type: 'search', id: 'book-q', placeholder: 'Cari judul, penulis, atau penerbit', 'aria-label': 'Cari buku', maxlength: 100 });
  let filter = { key: '', value: '' }, turn = 0;
  async function draw() {
    const mine = ++turn, text = q.value.trim().toLowerCase();
    const hit = books.filter(p => (!filter.key || (filter.key === 'category' ? p.category : p.book[filter.key]) === filter.value) && (!text || [p.name, p.book.author, p.book.publisher].join(' ').toLowerCase().includes(text)));
    const node = !books.length ? empty(h('b', {}, 'Coming Soon'), h('p', {}, 'Rak buku masih kosong. Belum ada buku yang diterbitkan.')) : hit.length ? await grid(hit) : empty('Tidak ada buku yang cocok.');
    if (mine === turn) shelf.replaceChildren(node);
  }
  q.addEventListener('input', draw);
  const facet = (title, key, values) => h('section', { class: 'card' }, h('h2', {}, title), values.length ? h('div', { class: 'svc-chips' }, values.map(v => h('button', { type: 'button', class: 'svc-chip', 'aria-pressed': 'false', onclick: e => { const on = !(filter.key === key && filter.value === v); filter = on ? { key, value: v } : { key: '', value: '' }; el.querySelectorAll('[aria-pressed]').forEach(b => b.setAttribute('aria-pressed', 'false')); e.currentTarget.setAttribute('aria-pressed', String(on)); draw(); }, translate: 'no' }, v))) : h('p', {}, 'Belum ada data.'));
  const el = h('section', { class: 'panel library' }, h('p', { class: 'eyebrow' }, 'Perpustakaan virtual'), h('h1', {}, 'NUTAIRSA Bookstore'),
    h('p', { class: 'notice' }, 'Transaksi buku belum aktif.'),
    h('nav', { class: 'svc-chips', 'aria-label': 'Bagian perpustakaan' }, [['book-shelf', 'Rak buku'], ['book-facets', 'Kategori, penulis, penerbit'], ['book-publish', 'Untuk penulis & penerbit']].map(([id, t]) => h('button', { type: 'button', class: 'svc-chip', onclick: () => document.getElementById(id).scrollIntoView({ block: 'start' }) }, t))),
    h('label', { class: 'field', for: 'book-q' }, 'Cari buku'), q, shelf,
    h('div', { class: 'cards', id: 'book-facets' }, facet('Kategori', 'category', uniq(books.map(p => p.category))), facet('Penulis', 'author', uniq(books.map(p => p.book.author))), facet('Penerbit', 'publisher', uniq(books.map(p => p.book.publisher)))),
    h('section', { class: 'card', id: 'book-publish' }, h('h2', {}, 'Untuk penulis & penerbit'), h('p', {}, 'Pembagian hasil: 95% untuk pemilik karya, 5% untuk NUTAIRSA.'), h('p', {}, 'Pengiriman naskah dan perjanjian distribusi belum dibuka.'), go('#/permintaan', 'Ajukan kebutuhan khusus', 'svc-chip')),
    h('p', {}, go('#/plaza', 'Kembali ke Main Plaza')));
  await draw(); return el;
}
// Rangka toko: papan bagian di atas, rak produk, panel layanan, galeri media, keranjang, bantuan.
export function shopSections(p, items, gallery, info) {
  const jump = id => () => document.getElementById(id)?.scrollIntoView({ block: 'start' });
  const nav = h('nav', { class: 'svc-chips shop-nav', 'aria-label': 'Bagian toko' }, [['shop-shelf', 'Rak produk'], ['shop-service', 'Panel layanan'], ['shop-gallery', 'Galeri media'], ['shop-cart', 'Keranjang'], ['shop-help', 'Bantuan khusus']].map(([id, t]) => h('button', { type: 'button', class: 'svc-chip', onclick: jump(id) }, t)));
  const window_ = review() ? h('figure', { class: 'shop-window' }, h('img', { src: `./usulan/interior/${slug(p.name)}.svg`, alt: 'Usulan interior ' + p.name }), h('figcaption', {}, 'Usulan interior · menunggu persetujuan Founder')) : null;
  const box = (id, title, ...body) => h('section', { class: 'card', id }, h('h2', {}, title), body);
  const more = h('div', { class: 'shop-sections' },
    box('shop-service', 'Panel layanan', info ? h('p', { class: 'svc-text', translate: 'no' }, info) : h('p', {}, 'Informasi layanan toko ini belum diterbitkan.')),
    box('shop-gallery', 'Galeri media', gallery.length ? h('div', { class: 'svc-media' }, gallery) : h('p', {}, 'Belum ada media.')),
    box('shop-cart', 'Keranjang', h('p', {}, 'Keranjang tersimpan di Ruang Pribadi. Pembayaran belum aktif.'), go('#/chamber/keranjang', 'Buka keranjang', 'svc-chip')),
    box('shop-help', 'Bantuan khusus', h('p', {}, 'Kebutuhan yang belum ada di rak dapat diajukan untuk ditinjau pengelola.'), go('#/permintaan', 'Ajukan kebutuhan khusus', 'svc-chip'), ' ', go('#/divisions', 'Toko lain', 'svc-chip')));
  const shelf = h('section', { id: 'shop-shelf' }, h('h2', {}, 'Rak produk'), items.length ? null : empty(h('b', {}, 'Coming Soon'), h('p', {}, 'Rak masih kosong. Belum ada produk terbit di toko ini.')));
  return { nav, window: window_, shelf, more };
}
export function interiorReview() {
  const rooms = [['main_plaza', 'Main Plaza'], ...SHOPS.map(p => [slug(p.name), p.name]), ['bookstore', 'NUTAIRSA Bookstore'], ['consultation', 'Ruang konsultasi']];
  return h('section', { class: 'panel' }, h('h1', {}, 'Tinjauan interior'), h('p', { class: 'notice' }, 'Satu kelompok referensi visual (paket aset R3) untuk diputuskan Founder. Belum dipasang pada tampilan aktif.'),
    h('div', { class: 'cards interior-review' }, rooms.map(([f, name]) => h('figure', { class: 'card shop-window' }, h('img', { src: `./usulan/interior/${f}.svg`, alt: 'Usulan interior ' + name, loading: 'lazy' }), h('figcaption', { translate: 'no' }, name)))));
}
// Sponsor terbit dari Master Owner tampil pada slotnya; slot kosong tetap Coming Soon.
export async function gateSponsors(host, stale) {
  const list = await api.rpcPublic('mo_public_sponsors').catch(() => []);
  if (stale() || !Array.isArray(list) || !list.length) return;
  const node = async s => {
    const kids = [];
    if (s.logo) { try { kids.push(h('img', { src: await api.signed('mo-media', s.logo, api.PUBLIC_MEDIA_TTL), alt: s.name, class: 'sponsor-logo' })); } catch {} }
    kids.push(h('span', { translate: 'no' }, s.name));
    const safe = /^https:\/\//.test(s.website || '');
    return h(safe ? 'a' : 'div', { class: 'sponsor-entry', href: safe ? s.website : null, target: safe ? '_blank' : null, rel: safe ? 'noopener noreferrer sponsored' : null }, kids);
  };
  const slots = host.querySelectorAll('.tier-ring .slot');
  for (const [i, tier] of sponsorTiers.entries()) {
    const entries = await Promise.all(list.filter(s => s.tier === tier).map(node));
    if (stale()) return;
    if (entries.length && slots[i]) { slots[i].querySelector(':scope > span')?.remove(); slots[i].append(...entries); }
  }
  const rows = host.querySelectorAll('.support-row');
  for (const [i, cat] of supportedByCategories.entries()) {
    const entries = await Promise.all(list.filter(s => s.tier === 'Supporter' && s.category === cat).slice(0, 5).map(node));
    if (stale()) return;
    const cells = rows[i]?.querySelectorAll(':scope > span') || [];
    entries.forEach((e, k) => cells[k]?.replaceChildren(e));
  }
}
