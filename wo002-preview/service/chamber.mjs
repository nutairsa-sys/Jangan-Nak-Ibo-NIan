// Ruang Pribadi konsumen. Setiap daftar disaring server menurut pemilik akun.
import * as api from './api.mjs';
import { h, go, btn, money, when, empty, status, act, form } from './ui.mjs';
import { locked } from './catalog.mjs';
import { t } from '../ux/i18n.mjs';
import * as prefs from '../ux/prefs.mjs';
export const TABS = [['profil','Profil'],['konsultasi','Riwayat konsultasi'],['konfigurasi','Konfigurasi tersimpan'],['keranjang','Keranjang'],['wishlist','Wishlist'],['penawaran','Permintaan penawaran'],['layanan','Layanan khusus'],['pesanan','Pesanan'],['dokumen','Dokumen'],['lisensi','Lisensi'],['rum','Dompet RUM'],['purnajual','Layanan purnajual'],['aktivitas','Aktivitas'],['keamanan','Privasi & sesi']];
const OFF = { pesanan: 'Pemesanan dan pembayaran belum diaktifkan.', lisensi: 'Penerbitan lisensi belum diaktifkan.', rum: 'Transaksi dan saldo RUM belum diaktifkan.', purnajual: 'Layanan purnajual belum diaktifkan.' };
export const OFFER = { submitted: 'Submitted · Terkirim', under_review: 'Under Review · Ditinjau', counter_offer: 'Counter Offer · Harga balasan', accepted: 'Accepted · Diterima', rejected: 'Rejected · Ditolak', expired: 'Expired · Kedaluwarsa' };
export const REQUEST = { diterima: 'Diterima', ditinjau: 'Ditinjau', penawaran: 'Penawaran menunggu persetujuan Anda', disetujui: 'Disetujui', ditolak: 'Ditolak', dikerjakan: 'Dikerjakan', selesai: 'Selesai' };
const KIND = { digital: 'Produk digital', fisik: 'Produk fisik', konfigurasi: 'Konfigurasi bangunan', engineering: 'Permintaan engineering', sewa: 'Permintaan sewa', buku: 'Buku', penawaran: 'Permintaan penawaran' };
const box = (...c) => h('article', { class: 'card' }, c);
const cards = (rows, none) => rows.length ? h('div', { class: 'svc-list' }, rows) : empty(none);
const expired = o => o.status === 'counter_offer' && o.valid_until && o.valid_until < new Date().toLocaleDateString('sv-SE');
const act2 = (text, fn, done, redraw, cls) => { const out = status(); const b = btn(text, () => act(b, out, async () => { await fn(); await redraw(); }, done), cls); return [b, out]; };
function itemCard(i, redraw) {
  const out = status(), snap = i.snapshot || {};
  const run = (b, fn) => act(b, out, async () => { await fn(); await redraw(); });
  const qty = h('input', { type: 'number', min: 1, max: 999, value: i.qty, 'aria-label': 'Jumlah' }), note = h('input', { value: i.note, maxlength: 1000, 'aria-label': 'Catatan', placeholder: 'Catatan' });
  const offer = form([{ name: 'price', label: 'Harga usulan (opsional)', type: 'number' }, { name: 'message', label: 'Pesan', type: 'area', maxlength: 2000 }], 'Kirim permintaan penawaran', async v => { await api.rpc('cs_submit_offer', { p_item: i.id, ...(v.price != null ? { p_price: v.price } : {}), p_message: v.message }); }, { ok: 'Terkirim ke Master Owner.', id: 'offer-' + i.id });
  const save = btn('Simpan perubahan', () => run(save, () => api.update('cs_items', i.id, { qty: Number(qty.value), note: note.value })));
  const move = btn(i.list === 'keranjang' ? 'Pindah ke wishlist' : 'Pindah ke keranjang', () => run(move, () => api.update('cs_items', i.id, { list: i.list === 'keranjang' ? 'wishlist' : 'keranjang' })));
  const del = btn('Hapus', () => confirm(t(`Hapus "${i.title}"?`)) && run(del, () => api.remove('cs_items', i.id)));
  const el = box(h('strong', {}, i.title), h('p', {}, KIND[i.kind] + (snap.price !== undefined ? ' · ' + money(snap.price) : '')),
    snap.revision ? h('small', {}, `Versi data produk ${snap.revision}${snap.master_version ? ' · master ' + snap.master_version : ''}`) : null,
    snap.choices ? h('ul', {}, snap.choices.map(c => h('li', {}, `${c.label}: ${c.value} ${c.unit}`))) : null,
    i.stale ? h('p', { class: 'notice', 'data-stale': '1' }, i.available ? `Data produk berubah sejak disimpan. Harga sekarang: ${money(i.current?.price)}. Hapus lalu simpan ulang sebelum meminta penawaran.` : 'Produk sudah tidak tersedia.') : null,
    h('div', { class: 'svc-row' }, qty, note), h('div', { class: 'svc-chips' }, save, move, del), i.stale ? null : h('details', {}, h('summary', {}, 'Minta penawaran'), offer), out);
  el.dataset.item = i.id; return el;
}
function requestForm(redraw) {
  return form([{ name: 'need', label: 'Kebutuhan', type: 'area', required: true, maxlength: 2000 }, { name: 'scope', label: 'Lingkup pekerjaan', type: 'area', maxlength: 4000 }, { name: 'budget', label: 'Anggaran (Rp, opsional)', type: 'number' }, { name: 'history', label: 'Sertakan 10 riwayat konsultasi terakhir', type: 'check' }], 'Kirim permintaan', async (v, el) => {
    await api.rpc('cs_create_request', { p_need: v.need, p_scope: v.scope, ...(v.budget != null ? { p_budget: v.budget } : {}), p_with_history: v.history }); el.reset(); await redraw();
  }, { ok: 'Permintaan tercatat.', id: 'request' });
}
const safeName = n => n.normalize('NFKD').replace(/[^a-zA-Z0-9._-]+/g, '-').slice(-80);
function requestCard(r, files, redraw) {
  const upload = form([{ name: 'file', label: 'Lampiran (PDF, PNG, JPG, ZIP · maks 10 MB)', type: 'file', required: true, accept: '.pdf,.png,.jpg,.jpeg,.zip' }], 'Unggah dokumen', async v => {
    if (v.file.size > 10 * 1024 * 1024) throw new Error('Ukuran file melebihi 10 MB.');
    if (!/^(application\/(pdf|zip)|image\/(png|jpeg))$/.test(v.file.type)) throw new Error('Jenis file tidak diizinkan.');
    const path = `${api.current().uid}/${r.id}/${crypto.randomUUID()}-${safeName(v.file.name)}`;
    await api.upload('cs-docs', path, v.file); await api.insert('cs_request_files', { request_id: r.id, file_name: v.file.name.slice(0, 200), storage_path: path }); await redraw();
  }, { ok: 'Dokumen tersimpan.', id: 'file-' + r.id });
  const el = box(h('strong', {}, `Permintaan #${r.id} · ${REQUEST[r.status]}`), h('p', { class: 'svc-text' }, r.need), r.scope ? h('p', { class: 'svc-text' }, 'Lingkup: ' + r.scope) : null,
    h('p', {}, `Anggaran: ${r.budget == null ? 'tidak diisi' : money(r.budget)} · Dikirim ${when(r.created_at)}`), r.handler ? h('p', {}, 'Penanggung jawab (ditetapkan pengelola): ' + r.handler) : h('p', {}, 'Menunggu antrean pengelola.'),
    r.quote_price != null && ['penawaran', 'disetujui', 'dikerjakan', 'selesai'].includes(r.status) ? h('div', { class: 'notice' }, h('b', {}, 'Penawaran: ' + money(r.quote_price)), h('p', { class: 'svc-text' }, r.quote_scope), r.approved_at ? h('small', {}, 'Anda setujui ' + when(r.approved_at)) : h('small', {}, 'Pekerjaan baru dimulai setelah Anda menyetujui lingkup dan biaya.')) : null,
    r.status === 'penawaran' ? h('div', { class: 'svc-chips' }, [['Setujui lingkup & biaya', true], ['Tolak', false]].map(([label, yes]) => act2(label, async () => { if (!confirm(`${t(label)}: ${money(r.quote_price)}?`)) throw new Error('Dibatalkan.'); await api.rpc('cs_approve_request', { p_id: r.id, p_accept: yes, p_price: r.quote_price, p_scope: r.quote_scope }); }, '', redraw))) : null,
    files.length ? h('ul', {}, files.map(f => h('li', {}, f.file_name))) : null,
    h('details', {}, h('summary', {}, 'Lampirkan dokumen'), upload));
  el.dataset.request = r.id; return el;
}
const PAGES = {
  async profil() {
    const [p] = await api.list('cs_profiles', 'user_id=eq.' + encodeURIComponent(api.current().uid));
    return [form([{ name: 'full_name', label: 'Nama lengkap', value: p?.full_name, maxlength: 120 }, { name: 'salutation', label: 'Sapaan', type: 'select', options: [['Tuan', 'Tuan'], ['Nona', 'Nona']], value: p?.salutation }, { name: 'phone', label: 'Telepon', value: p?.phone, maxlength: 40 }, { name: 'city', label: 'Kota / wilayah', value: p?.city, maxlength: 80 }, { name: 'language', label: 'Bahasa pilihan', type: 'select', options: [['id', 'Indonesia'], ['en', 'English']], value: p?.language || 'id', required: true },
      { name: 'allow_contact', label: 'Pengelola boleh menghubungi saya', type: 'check', value: p?.allow_contact }, { name: 'save_history', label: 'Simpan riwayat konsultasi saya', type: 'check', value: p?.save_history }], 'Simpan profil',
      async v => { await api.upsert('cs_profiles', { user_id: api.current().uid, ...v, salutation: v.salutation || null }, 'user_id'); prefs.set('lang', v.language); }, { id: 'profile' }),
      h('p', { class: 'dim' }, 'Email akun: ' + api.current().email)];
  },
  async konsultasi(redraw) {
    const rows = await api.list('cs_consultations');
    return [h('p', {}, 'Riwayat hanya disimpan bila diizinkan pada Profil.'), cards(rows.map(r => box(h('small', {}, `${r.store} · ${when(r.at)}`), h('p', {}, h('b', {}, r.question)), h('p', { class: 'svc-text' }, r.answer), act2('Hapus', () => api.remove('cs_consultations', r.id), '', redraw))), 'Belum ada riwayat konsultasi.')];
  },
  async konfigurasi(redraw) {
    const rows = await api.rpc('cs_my_configurations');
    return [cards(rows.map(c => { const el = box(h('strong', {}, c.name), h('p', {}, `${c.product} · master ${c.master_version} · ${when(c.created_at)}`), c.stale ? h('p', { class: 'notice' }, 'Data produk berubah sejak konfigurasi disimpan.') : null, h('ul', {}, c.choices.map(x => h('li', {}, `${x.label}: ${x.value} ${x.unit}`))),
      h('div', { class: 'svc-chips' }, c.stale ? null : act2('Ke keranjang', () => api.rpc('cs_add_item', { p_kind: 'konfigurasi', p_configuration: c.id }), 'Masuk keranjang.', async () => {}), act2('Hapus', async () => { if (!confirm(t('Hapus konfigurasi ini beserta item keranjangnya?'))) throw new Error('Dibatalkan.'); await api.remove('cs_configurations', c.id); }, '', redraw))); el.dataset.config = c.id; return el; }), 'Belum ada konfigurasi tersimpan.'), rows.length ? locked() : null];
  },
  async keranjang(redraw) { return itemsPage('keranjang', redraw); },
  async wishlist(redraw) { return itemsPage('wishlist', redraw); },
  async penawaran(redraw) {
    const rows = await api.list('cs_offers');
    return [h('p', {}, 'Ajukan dari item keranjang atau wishlist. Tidak ada diskon otomatis. Untuk wilayah Jambi, pengarahan ke kantor pusat tersedia setelah informasi kantor resmi ditetapkan.'), cards(rows.map(o => { const el = box(h('strong', {}, `${o.title} · ${expired(o) ? OFFER.expired : OFFER[o.status]}`), h('p', {}, `Harga tercatat ${money(o.snapshot.price)} × ${o.qty}${o.proposed_price != null ? ' · usulan Anda ' + money(o.proposed_price) : ''}`),
      o.counter_price != null ? h('p', {}, 'Harga balasan: ' + money(o.counter_price) + (o.valid_until ? ' · berlaku s/d ' + o.valid_until : '')) : null, o.owner_note ? h('p', { class: 'svc-text' }, 'Catatan pengelola: ' + o.owner_note) : null, h('small', {}, `#${o.id} · versi data ${o.snapshot.revision ?? '—'} · ${when(o.created_at)}`),
      o.status === 'counter_offer' && !expired(o) ? h('div', { class: 'svc-chips' }, [['Terima harga balasan', true], ['Tolak', false]].map(([t, yes]) => act2(t, () => api.rpc('cs_respond_offer', { p_id: o.id, p_accept: yes }), '', redraw))) : null); el.dataset.offer = o.id; return el; }), 'Belum ada permintaan penawaran.')];
  },
  async layanan(redraw) {
    const [rows, files] = await Promise.all([api.list('cs_requests'), api.list('cs_request_files')]);
    return [h('p', {}, 'Permintaan masuk antrean pengelola. Anggota tim (Rania, Claudia, Sonia, Olive, Tera, Astrid) belum terhubung otomatis ke sistem ini.'), requestForm(redraw), cards(rows.map(r => requestCard(r, files.filter(f => f.request_id === r.id), redraw)), 'Belum ada permintaan layanan khusus.')];
  },
  async dokumen() {
    const files = await api.list('cs_request_files');
    return [cards(files.map(f => { const out = status(); const b = btn('Buka', () => act(b, out, async () => { const a = h('a', { href: await api.signed('cs-docs', f.storage_path), target: '_blank', rel: 'noopener' }); document.body.append(a); a.click(); a.remove(); })); return box(h('strong', {}, f.file_name), h('p', {}, `Permintaan #${f.request_id} · ${when(f.at)}`), b, out); }), 'Belum ada dokumen.')];
  },
  async aktivitas() { const rows = await api.list('cs_activity', 'order=id.desc&limit=100'); return [cards(rows.map(r => box(h('strong', {}, r.action), h('p', {}, when(r.at)))), 'Belum ada aktivitas.')]; },
  async keamanan() {
    const out = status(), s = api.current();
    const one = btn('Keluar', () => act(one, out, async () => { await api.logout(); location.hash = '#/login'; }), 'button');
    const all = btn('Keluar dari semua perangkat', () => act(all, out, async () => { await api.logout(true); location.hash = '#/login'; }));
    return [box(h('strong', {}, 'Sesi saat ini'), h('p', {}, s.email), h('p', {}, 'Sesi tersimpan hanya pada tab ini dan berakhir saat tab ditutup.'), h('div', { class: 'svc-chips' }, one, all), out),
      h('p', {}, go('#/reset', 'Ganti kata sandi'), ' ', go('#/chamber/profil', 'Pengaturan privasi'))];
  }
};
async function itemsPage(list, redraw) {
  const rows = (await api.rpc('cs_my_items')).filter(i => i.list === list);
  const add = form([{ name: 'kind', label: 'Jenis kebutuhan', type: 'select', required: true, options: [['engineering', 'Permintaan engineering'], ['sewa', 'Permintaan sewa'], ['penawaran', 'Permintaan penawaran']] }, { name: 'title', label: 'Judul kebutuhan', required: true, maxlength: 200 }, { name: 'note', label: 'Catatan', type: 'area', maxlength: 1000 }], 'Tambahkan', async (v, el) => { await api.rpc('cs_add_item', { p_kind: v.kind, p_list: list, p_title: v.title, p_note: v.note }); el.reset(); await redraw(); }, { ok: 'Ditambahkan.', id: 'custom-item' });
  return [h('p', {}, 'Menyimpan item tidak mewajibkan pembelian. Pembayaran belum aktif.'), cards(rows.map(i => itemCard(i, redraw)), list === 'keranjang' ? 'Keranjang masih kosong.' : 'Wishlist masih kosong.'), h('details', {}, h('summary', {}, 'Tambah kebutuhan tanpa produk'), add)];
}
export async function chamberPage(tab, redraw) {
  if (!api.current()) return h('section', { class: 'form-wrap panel' }, h('h1', {}, 'Ruang Pribadi'), h('p', { class: 'notice' }, 'Masuk dengan akun konsumen untuk membuka ruang pribadi.'), go('#/login', 'Masuk', 'button'));
  const found = TABS.find(t => t[0] === tab) || TABS[0];
  if (!(await api.verifySession())) return h('section', { class: 'form-wrap panel' }, h('h1', {}, 'Ruang Pribadi'), h('p', { class: 'notice' }, api.SESSION_ENDED), go('#/login', 'Masuk', 'button'));
  let body;
  try { body = OFF[found[0]] ? empty(h('b', {}, 'Belum aktif'), h('p', {}, OFF[found[0]])) : await PAGES[found[0]](redraw); }
  catch (e) { body = empty(e.message); }
  return h('section', { class: 'panel svc-chamber' }, h('h1', {}, 'Ruang Pribadi'), h('nav', { class: 'svc-tabs', 'aria-label': 'Bagian ruang pribadi' }, TABS.map(([k, t]) => h('a', { href: '#/chamber/' + k, 'aria-current': k === found[0] ? 'page' : null }, t, OFF[k] ? h('small', {}, ' · belum aktif') : null))), h('h2', {}, found[1]), body);
}
