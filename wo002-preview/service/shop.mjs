// Penjaga toko berbasis aturan. Hanya menjawab dari katalog resmi (produk Published); tidak mengarang.
import * as api from './api.mjs';
import { h, btn, go, money, MISSING } from './ui.mjs';
export const NEEDS = [
  { key: 'bangun', label: 'Ingin membangun', words: ['bangun', 'rumah', 'gedung', 'renovasi', 'kontraktor', 'proyek', 'build', 'house', 'building', 'renovate', 'contractor', 'project'], modules: [17, 16, 23, 25] },
  { key: 'modular', label: 'Pesan bangunan modular', words: ['modular', 'modulva', 'container', 'kontainer', 'prefab', 'prefabricated'], modules: [27] },
  { key: 'software', label: 'Cari aplikasi / software', words: ['aplikasi', 'software', 'program', 'excel', 'ibo', 'rab', 'boq', 'ahs', 'app', 'application', 'spreadsheet'], modules: [15] },
  { key: 'engineering', label: 'Butuh jasa engineering', words: ['jasa', 'engineering', 'desain', 'gambar', 'cad', 'hitung struktur', 'konsultan', 'konsultasi', 'listrik', 'mekanikal', 'service', 'design', 'drawing', 'consultant', 'consultation', 'electrical', 'mechanical'], modules: [16, 24, 25, 26] },
  { key: 'material', label: 'Beli material', words: ['material', 'semen', 'besi', 'baja', 'pasir', 'bata', 'fabrikasi', 'cement', 'steel', 'sand', 'brick', 'fabrication', 'materials'], modules: [32, 28] },
  { key: 'sewa', label: 'Sewa peralatan', words: ['sewa', 'rental', 'alat', 'excavator', 'crane', 'molen', 'rent', 'hire', 'equipment'], modules: [31] },
  { key: 'buku', label: 'Cari buku', words: ['buku', 'bacaan', 'penulis', 'penerbit', 'book', 'books', 'author', 'publisher', 'read'], route: '#/bookstore' },
  { key: 'lihat', label: 'Sekadar melihat', words: ['lihat', 'jelajah', 'keliling', 'browse', 'look', 'looking', 'explore'], route: '#/divisions' }
];
const modulePath = id => '#/module/' + String(id).padStart(2, '0');
const hasWord = (text, w) => new RegExp('(^|[^a-z])' + w + '($|[^a-z])').test(text);
export function matchNeed(text) {
  const t = text.toLowerCase(); let best = null, score = 0;
  for (const n of NEEDS) { const s = n.words.filter(w => hasWord(t, w)).length; if (s > score) { best = n; score = s; } }
  return best;
}
export const TOPICS = [
  { key: 'fungsi', label: 'Fungsi', words: ['fungsi', 'kegunaan', 'untuk apa', 'apa itu', 'function', 'purpose', 'what is'], get: p => p.description || p.summary },
  { key: 'spek', label: 'Spesifikasi', words: ['spesifikasi', 'spek', 'ukuran', 'dimensi', 'bahan', 'specification', 'specifications', 'size', 'dimensions'], get: p => p.specs.map(s => `${s.label}: ${s.value} ${s.unit}`.trim()).join('; ') },
  { key: 'plusminus', label: 'Kelebihan & kekurangan', words: ['kelebihan', 'kekurangan', 'keunggulan', 'kelemahan', 'advantages', 'disadvantages', 'pros', 'cons'], get: p => p.benefits || p.drawbacks ? `Kelebihan: ${p.benefits || MISSING} Kekurangan: ${p.drawbacks || MISSING}` : '' },
  { key: 'harga', label: 'Harga & biaya tambahan', words: ['harga', 'biaya', 'berapa', 'tarif', 'price', 'cost', 'how much'], get: p => p.price == null && !p.extra_costs ? '' : `Harga: ${money(p.price)}${p.price_note ? ' (' + p.price_note + ')' : ''}. Biaya tambahan: ${p.extra_costs || MISSING}` },
  { key: 'batas', label: 'Batas & ketentuan pakai', words: ['batas', 'keterbatasan', 'ketentuan', 'syarat', 'limits', 'limitations', 'terms'], get: p => p.limitations || p.usage_terms ? `Batas penggunaan: ${p.limitations || MISSING} Ketentuan: ${p.usage_terms || MISSING}` : '' },
  { key: 'garansi', label: 'Garansi & estimasi', words: ['garansi', 'estimasi', 'lama pengerjaan', 'jadwal', 'warranty', 'estimate', 'schedule'], get: () => '' }
];
export const topicOf = text => TOPICS.find(t => t.words.some(w => hasWord(text.toLowerCase(), w)));
// Rekomendasi: kecocokan kata pada data produk. Kata pendek diabaikan.
export function recommend(items, text) {
  const words = text.toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length > 3);
  return items.map(p => { const hay = [p.name, p.summary, p.description, p.category, p.benefits, ...p.specs.map(s => s.label + ' ' + s.value)].join(' ').toLowerCase(); return [p, words.filter(w => hay.includes(w)).length]; })
    .filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]).slice(0, 3).map(x => x[0]);
}
const productLink = p => go('#/produk/' + p.slug, (p.is_test ? '[UJI] ' : '') + p.name, 'svc-chip');
async function remember(store, question, answer) {
  if (!api.current() || !question) return;
  // Server menolak bila riwayat tidak diizinkan pada pengaturan privasi.
  await api.insert('cs_consultations', { store: store.slice(0, 120), question: question.slice(0, 1000), answer: answer.slice(0, 4000) }).catch(() => {});
}
function desk({ store, greeting, choices, ask, image }) {
  const log = h('div', { class: 'svc-log', 'aria-live': 'polite' });
  const reply = (question, text, extra = []) => {
    if (question) log.append(h('p', { class: 'svc-q' }, question));
    log.append(h('div', { class: 'svc-a' }, h('p', {}, text), extra.length ? h('div', { class: 'svc-chips' }, extra) : null));
    log.scrollTop = log.scrollHeight; remember(store, question, text);
  };
  const input = h('input', { name: 'tanya', maxlength: 300, 'aria-label': 'Tulis pertanyaan', placeholder: 'Tulis kebutuhan Anda' });
  const el = h('section', { class: 'panel svc-desk', 'data-desk': store },
    h('div', { class: 'svc-keeper' }, h('img', { src: image, alt: 'Penjaga toko ' + store }), h('small', {}, 'Penjaga · ' + store)),
    h('div', {}, h('p', { class: 'demo-label' }, 'LAYANAN BERBASIS ATURAN · JAWABAN DARI DATA RESMI, BUKAN AI PERCAKAPAN'), h('p', {}, greeting), log,
      h('div', { class: 'svc-chips' }, choices(reply)),
      h('form', { class: 'svc-ask', onsubmit: e => { e.preventDefault(); const q = input.value.trim(); if (!q) return; input.value = ''; ask(q, reply); } }, input, h('button', { class: 'button', type: 'submit' }, 'Tanya')),
      h('p', {}, go('#/permintaan', 'Ajukan kebutuhan khusus'))));
  return el;
}
export const welcome = profile => {
  const s = profile?.salutation, call = s ? s + (profile.full_name ? ' ' + profile.full_name : '') : 'Tuan atau Nona';
  return `Selamat datang, ${call}. Apakah Anda ingin membangun sesuatu, membutuhkan software, menyewa peralatan, membeli material, mencari buku, atau sekadar melihat-lihat toko kami?`;
};
export function plazaDesk(items, registry, profile = null) {
  const answer = (need, reply, question) => {
    if (need.route) return reply(question, need.key === 'buku' ? 'Silakan ke NUTAIRSA Bookstore.' : 'Silakan berkeliling ke 19 Kawasan.', [go(need.route, 'Buka', 'svc-chip')]);
    const shops = need.modules.map(id => registry.find(m => m.id === id));
    const found = items.filter(p => shops.some(s => s.name === p.division));
    reply(question, `Saya arahkan ke: ${shops.map(s => s.name).join(', ')}. ` + (found.length ? `Ada ${found.length} produk terbit.` : 'Belum ada produk terbit di kawasan tersebut (Coming Soon).'),
      [...shops.map(s => go(modulePath(s.id), s.name, 'svc-chip')), ...found.slice(0, 5).map(productLink)]);
  };
  return desk({ store: 'Main Plaza', image: './r3-greeter.webp', greeting: welcome(profile),
    choices: reply => NEEDS.map(n => h('button', { type: 'button', class: 'svc-chip', 'data-need': n.key, onclick: () => answer(n, reply, n.label) }, n.label)),
    ask: (q, reply) => {
      const need = matchNeed(q); if (need) return answer(need, reply, q);
      const found = recommend(items, q); if (found.length) return reply(q, 'Produk terbit yang cocok dengan kata Anda:', found.map(productLink));
      reply(q, 'Saya belum bisa mengarahkan pertanyaan itu dari data resmi. Pilih salah satu kebutuhan, atau ajukan kebutuhan khusus.');
    } });
}
export function storeDesk(store, items) {
  let chosen = items.length === 1 ? items[0] : null;
  const tell = (topic, p, reply, q) => reply(q, `${(p.is_test ? '[UJI] ' : '') + p.name} — ${topic.label}: ${topic.get(p) || MISSING}`, [productLink(p)]);
  const withProduct = (topic, reply, q) => {
    if (!items.length) return reply(q, 'Belum ada produk terbit di toko ini (Coming Soon). ' + MISSING);
    if (chosen) return tell(topic, chosen, reply, q);
    reply(q, 'Produk yang mana?', items.map(p => h('button', { type: 'button', class: 'svc-chip', onclick: () => { chosen = p; tell(topic, p, reply, `${topic.label}: ${p.name}`); } }, p.name)));
  };
  return desk({ store, image: './r3-greeter.webp', greeting: `Selamat datang di ${store}. Tanyakan produk kami, atau tulis kebutuhan Anda untuk rekomendasi.`,
    choices: reply => [...TOPICS.map(t => h('button', { type: 'button', class: 'svc-chip', 'data-topic': t.key, onclick: () => withProduct(t, reply, t.label) }, t.label)),
      h('button', { type: 'button', class: 'svc-chip', 'data-topic': 'media', onclick: () => reply('Media & konfigurasi', items.length ? 'Buka produk untuk melihat media dan mengatur konfigurasi.' : MISSING, items.map(productLink)) }, 'Media & konfigurasi')],
    ask: (q, reply) => {
      const named = items.find(p => q.toLowerCase().includes(p.name.toLowerCase())); if (named) chosen = named;
      const topic = topicOf(q); if (topic) return withProduct(topic, reply, q);
      if (named) return tell(TOPICS[0], named, reply, q);
      const found = recommend(items, q); if (found.length) return reply(q, 'Rekomendasi berdasarkan kecocokan kata pada data produk:', found.map(productLink));
      const need = matchNeed(q); if (need) return reply(q, 'Kebutuhan itu mungkin dilayani kawasan lain.', [go(need.route || modulePath(need.modules[0]), need.label, 'svc-chip')]);
      reply(q, MISSING + ' Silakan ajukan kebutuhan khusus agar ditinjau pengelola.');
    } });
}
