import * as api from './api.mjs';
const root = document.getElementById('root');
const MENUS = [['overview','Overview'],['produk','Master Produk'],['resources','Master Resources'],['engineering','Engineering'],['commercial','Commercial'],['workshop','Workshop'],['construction','Construction'],['rental','Rental'],['finance','Finance'],['marketing','Marketing'],['ai','AI Management'],['administration','Administration']];
const STATUS = ['draft','development','review','approved','published','archived'];
const NEXT = { draft:['development','archived'], development:['review','draft','archived'], review:['approved','development','archived'], approved:['published','review','archived'], published:['approved','archived'], archived:['draft'] };
const TIERS = ['Diamond Sponsor','Platinum Sponsor','Gold Sponsor','Silver Sponsor','Bronze Sponsor','Official Partner','Supporter'];
const AVAIL = { coming_soon:'Coming Soon', tersedia:'Tersedia', pre_order:'Pre-order', tidak_tersedia:'Tidak tersedia' };
const NATURE = { foto_nyata:'Dokumentasi produk nyata', render_konsep:'Konsep desain (render)', simulasi:'Simulasi', dokumen:'Dokumen pendukung' };
const label = s => s[0].toUpperCase() + s.slice(1);
const money = n => n === null || n === undefined || n === '' ? '—' : 'Rp' + Number(n).toLocaleString('id-ID');
function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (v === null || v === undefined || v === false) continue; if (k.startsWith('on')) el.addEventListener(k.slice(2), v); else if (k === 'value') el.value = v; else el.setAttribute(k, v === true ? '' : v); }
  el.append(...kids.flat().filter(k => k !== null && k !== undefined && k !== false));
  if (tag === 'select' && attrs.value !== undefined && attrs.value !== null) el.value = attrs.value;
  return el;
}
const empty = t => h('div', { class: 'empty' }, t);
const badge = s => h('span', { class: 'badge ' + s }, label(s));
const table = (heads, rows) => rows.length ? h('div', { class: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, heads.map(x => h('th', {}, x)))), h('tbody', {}, rows.map(r => h('tr', {}, r.map(c => h('td', {}, c))))))) : empty('Belum ada data.');
let flash = null;
const say = (text, error) => { flash = { text, error }; };
async function run(fn, ok) { try { await fn(); if (ok) say(ok); } catch (e) { say(e.message, true); } await render(); }

/* Formulir generik. fields: [nama, label, tipe, opsi] — tipe: text|number|area|select|check|date|url|file ; akhiran * = wajib */
function form(fields, submitText, onSubmit, values = {}, id) {
  const els = fields.map(([name, text, type = 'text', options]) => {
    const required = type.endsWith('*'); type = type.replace('*', ''); const v = values[name];
    let input;
    if (type === 'select') input = h('select', { name, required }, h('option', { value: '' }, '— pilih —'), options.map(([val, t]) => h('option', { value: val }, t)));
    else if (type === 'area') input = h('textarea', { name, required });
    else if (type === 'check') input = h('input', { name, type: 'checkbox', checked: !!v });
    else if (type === 'signed') input = h('input', { name, type: 'number', required, step: 'any' });
    else input = h('input', { name, type, required, step: type === 'number' ? 'any' : null, min: type === 'number' ? '0' : null, accept: type === 'file' ? options : null });
    if (type !== 'check' && type !== 'file' && v !== null && v !== undefined) input.value = v;
    return h('label', { class: type === 'area' ? 'wide' : type === 'check' ? 'check' : null }, type === 'check' ? [input, text] : [h('span', {}, text + (required ? ' *' : '')), input]);
  });
  const btn = h('button', { class: 'primary', type: 'submit' }, submitText);
  return h('form', { class: 'grid', id, onsubmit: e => {
    e.preventDefault(); btn.disabled = true; const out = {}; const el = e.currentTarget.elements;
    for (const [name, , type = 'text', ] of fields) { const t = type.replace('*', ''), i = el.namedItem(name);
      out[name] = t === 'check' ? i.checked : t === 'file' ? i.files[0] || null : i.value.trim() === '' ? (['number','signed','date','url','select'].includes(t) ? null : '') : t === 'number' || t === 'signed' ? Number(i.value) : i.value.trim(); }
    run(() => onSubmit(out), 'Tersimpan.');
  } }, els, h('div', {}, btn));
}
/* Daftar + tambah/ubah untuk tabel sederhana */
const editing = {};
async function crud({ table: t, title, fields, columns, filter, fixed = {}, canDelete = true, defaults = {} }) {
  const rows = await api.list(t, filter), cur = rows.find(r => String(r.id) === String(editing[t]));
  return h('section', { id: 'sec-' + t }, h('h2', {}, title),
    form(fields, cur ? 'Simpan perubahan' : 'Tambah', async v => { if (cur) await api.update(t, { id: cur.id }, v); else await api.insert(t, { ...v, ...fixed }); delete editing[t]; }, cur || defaults, 'form-' + t),
    cur ? h('button', { onclick: () => { delete editing[t]; render(); } }, 'Batal ubah') : null,
    table([...columns.map(c => c[0]), 'Aksi'], rows.map(r => [...columns.map(c => c[1](r)), h('span', {},
      h('button', { onclick: () => { editing[t] = r.id; render(); } }, 'Ubah'), ' ',
      canDelete ? h('button', { class: 'danger', onclick: () => confirm('Hapus data ini?') && run(() => api.remove(t, r.id), 'Terhapus.') }, 'Hapus') : null)])));
}
const safeName = n => n.normalize('NFKD').replace(/[^a-zA-Z0-9._-]+/g, '-').slice(-80);
const sha256 = async f => [...new Uint8Array(await crypto.subtle.digest('SHA-256', await f.arrayBuffer()))].map(b => b.toString(16).padStart(2, '0')).join('');
async function withUpload(bucket, folder, file, save) {
  if (file.size > 50 * 1024 * 1024) throw new Error('Ukuran file melebihi 50 MB.');
  const path = `${folder}/${crypto.randomUUID()}-${safeName(file.name)}`;
  await api.upload(bucket, path, file);
  try { await save(path); } catch (e) { await api.dropFile(bucket, path).catch(() => {}); throw e; }
}
async function mediaView(m) {
  if (m.url) return h('a', { href: m.url, target: '_blank', rel: 'noopener noreferrer' }, 'Tautan video');
  const url = await api.signed('mo-media', m.storage_path);
  if (m.kind === 'document') return h('a', { href: url, target: '_blank', rel: 'noopener noreferrer' }, 'Dokumen PDF');
  return m.kind === 'image' ? h('img', { class: 'thumb', src: url, alt: m.caption || 'Gambar produk' }) : h('video', { class: 'thumb', src: url, controls: true });
}

const TABS = [['info','Informasi'],['harga','Harga & HPP'],['spek','Spesifikasi'],['variasi','Variasi'],['media','Media'],['master','Master'],['parameter','Parameter'],['lisensi','Lisensi'],['buku','Buku'],['preview','Preview'],['status','Status']];
async function productPage(id, tab) {
  const [p] = await api.list('mo_products', { id }); if (!p) return [empty('Produk tidak ditemukan.')];
  const pid = { product_id: p.id }; let body;
  if (tab === 'info') {
    const [divs, cats] = await Promise.all([api.list('mo_divisions', null, 'sort.asc'), api.list('mo_categories')]);
    body = form(productFields(divs, cats), 'Simpan perubahan', v => api.update('mo_products', { id }, clean(v)), p, 'form-product');
  } else if (tab === 'harga') {
    const [[priv], sups] = await Promise.all([api.list('mo_product_private', pid, 'product_id.asc'), api.list('mo_suppliers')]);
    const hpp = priv?.hpp, margin = p.sell_price != null && hpp != null ? p.sell_price - hpp : null;
    body = h('div', {}, h('div', { class: 'cards' }, card('Harga jual', money(p.sell_price)), card('HPP (privat)', money(hpp)), card('Margin (privat)', margin === null ? '—' : money(margin) + (p.sell_price > 0 ? ` · ${(margin / p.sell_price * 100).toFixed(1)}%` : ''))),
      h('h2', {}, 'Harga jual'), form([['sell_price','Harga jual (Rp)','number'],['price_note','Catatan harga']], 'Simpan harga', v => api.update('mo_products', { id }, v), p, 'form-price'),
      h('h2', {}, 'Data privat'), form([['hpp','HPP (Rp)','number'],['supplier_id','Supplier','select', sups.map(s => [s.id, s.name])],['internal_note','Catatan internal','area']], 'Simpan data privat', v => api.upsert('mo_product_private', { ...v, product_id: p.id }, 'product_id'), priv || {}, 'form-private'));
  } else if (tab === 'spek') body = await crud({ table: 'mo_specs', title: 'Spesifikasi', filter: pid, fixed: pid, defaults: { sort: 0 }, fields: [['label','Nama','text*'],['value','Nilai'],['unit','Satuan'],['sort','Urutan','number*']], columns: [['Nama', r => r.label], ['Nilai', r => r.value], ['Satuan', r => r.unit]] });
  else if (tab === 'variasi') body = await crud({ table: 'mo_variants', title: 'Variasi produk', filter: pid, fixed: pid, fields: [['name','Nama variasi','text*'],['sell_price','Harga jual (Rp)','number']], columns: [['Variasi', r => r.name], ['Harga', r => money(r.sell_price)]] });
  else if (tab === 'lisensi') body = await crud({ table: 'mo_licenses', title: 'Ketentuan lisensi', filter: pid, fixed: pid, fields: [['name','Nama lisensi','text*'],['terms','Ketentuan','area']], columns: [['Nama', r => r.name], ['Ketentuan', r => r.terms]] });
  else if (tab === 'media') {
    const rows = await api.list('mo_media', pid, 'sort.asc'), views = await Promise.all(rows.map(m => mediaView(m).catch(e => h('small', {}, e.message))));
    body = h('div', {}, h('h2', {}, 'Unggah gambar / video / dokumen'), form([['file','Berkas (gambar, video, atau PDF)','file*','image/png,image/jpeg,image/webp,video/mp4,video/webm,application/pdf'],['nature','Jenis media','select*', Object.entries(NATURE)],['caption','Keterangan'],['is_public','Tampilkan ke publik saat produk Published','check']], 'Unggah', async v => {
        const kind = v.file.type.startsWith('video/') ? 'video' : v.file.type === 'application/pdf' ? 'document' : 'image';
        if (!/^(image\/(png|jpeg|webp)|video\/(mp4|webm)|application\/pdf)$/.test(v.file.type)) throw new Error('Jenis berkas tidak diizinkan.');
        await withUpload('mo-media', 'produk/' + p.id, v.file, path => api.insert('mo_media', { ...pid, kind, nature: v.nature, storage_path: path, caption: v.caption, is_public: v.is_public }));
      }, {}, 'form-media'),
      h('h2', {}, 'Tautan video'), form([['url','URL video (https)','url*'],['nature','Jenis media','select*', Object.entries(NATURE)],['caption','Keterangan'],['is_public','Tampilkan ke publik','check']], 'Tambah tautan', v => api.insert('mo_media', { ...pid, ...v, kind: 'video' }), {}, 'form-video'),
      h('h2', {}, 'Daftar media'), table(['Media','Jenis','Keterangan','Publik','Aksi'], rows.map((m, i) => [views[i], h('select', { 'aria-label': 'Jenis media', value: m.nature || '', onchange: e => run(() => api.update('mo_media', { id: m.id }, { nature: e.target.value || null }), 'Jenis media diperbarui.') }, h('option', { value: '' }, 'Belum ditandai'), Object.entries(NATURE).map(([k, t]) => h('option', { value: k }, t))), m.caption, m.is_public ? 'Ya' : 'Tidak', h('span', {},
        h('button', { onclick: () => run(() => api.update('mo_media', { id: m.id }, { is_public: !m.is_public }), 'Media diperbarui.') }, m.is_public ? 'Sembunyikan' : 'Tampilkan'), ' ',
        h('button', { class: 'danger', onclick: () => confirm('Hapus media ini permanen?') && run(async () => { await api.remove('mo_media', m.id); if (m.storage_path) await api.dropFile('mo-media', m.storage_path); }, 'Media dihapus.') }, 'Hapus'))])));
  } else if (tab === 'master') {
    const rows = await api.list('mo_masters', pid);
    body = h('div', {}, h('h2', {}, 'File master workbook (privat)'), form([['file','File .xlsx / .xlsm / .zip','file*','.xlsx,.xlsm,.zip'],['version','Versi','text*']], 'Unggah master', async v => {
        if (!/\.(xlsx|xlsm|zip)$/i.test(v.file.name)) throw new Error('Hanya .xlsx, .xlsm, atau .zip.');
        const hash = await sha256(v.file);
        await withUpload('mo-masters', 'produk/' + p.id, v.file, path => api.insert('mo_masters', { ...pid, file_name: v.file.name, storage_path: path, version: v.version, sha256: hash }));
      }, {}, 'form-master'),
      table(['File','Versi','SHA-256','Aksi'], rows.map(r => [r.file_name, r.version, h('small', {}, r.sha256.slice(0, 16) + '…'), h('button', { onclick: () => run(async () => { const a = h('a', { href: await api.signed('mo-masters', r.storage_path), download: r.file_name, rel: 'noopener' }); document.body.append(a); a.click(); a.remove(); }) }, 'Unduh')])));
  } else if (tab === 'parameter') {
    const masters = await api.list('mo_masters', pid), others = await api.list('mo_parameters', pid);
    body = masters.length ? await crud({ table: 'mo_parameters', title: 'Parameter konfigurasi', filter: pid, fixed: pid, defaults: { is_required: true, sort: 0 }, fields: [['master_id','Master sumber','select*', masters.map(m => [m.id, `${m.file_name} (${m.version})`])],['source_ref','Rujukan sel / named range','text*'],['label','Label','text*'],['input_type','Jenis isian','select*', [['number','Angka'],['text','Teks'],['select','Dropdown']]],['options','Opsi dropdown (salin dari master, pisahkan ;)'],['unit','Satuan'],['min_value','Batas minimum (angka, dari master)','signed'],['max_value','Batas maksimum (angka, dari master)','signed'],['is_required','Wajib diisi','check'],['depends_on','Hanya tampil bila parameter','select', others.filter(x => x.depends_on === null).map(x => [x.id, x.label])],['depends_value','… bernilai'],['sort','Urutan','number*']], columns: [['Label', r => r.label], ['Rujukan', r => r.source_ref], ['Jenis', r => r.input_type], ['Batas', r => `${r.min_value ?? '…'} – ${r.max_value ?? '…'}`], ['Bergantung', r => r.depends_on ? `${others.find(x => x.id === r.depends_on)?.label} = ${r.depends_value}` : '—']] })
      : empty('Parameter hanya dapat dibuat setelah file master resmi produk ini diunggah.');
  } else if (tab === 'buku') {
    const [[b], authors, pubs] = await Promise.all([api.list('mo_books', pid, 'product_id.asc'), api.list('mo_authors'), api.list('mo_publishers')]);
    body = h('div', {}, h('h2', {}, 'Data buku (Bookstore)'), h('p', { class: 'dim' }, 'Pembagian tetap: 95% pemilik / 5% NUTAIRSA. Transaksi belum aktif sampai biaya pembayaran, pajak, dan distribusi ditetapkan.'),
      authors.length ? form([['author_id','Penulis','select*', authors.map(a => [a.id, a.name])],['publisher_id','Penerbit','select', pubs.map(a => [a.id, a.name])],['isbn','ISBN'],['distribution_rights','Hak distribusi (privat)','area']], 'Simpan data buku', v => api.upsert('mo_books', { ...v, product_id: p.id }, 'product_id'), b || {}, 'form-book') : empty('Tambahkan penulis di Master Resources terlebih dahulu.'),
      b ? h('button', { class: 'danger', onclick: () => confirm('Lepas data buku dari produk ini?') && run(() => api.removeWhere('mo_books', pid), 'Data buku dilepas.') }, 'Lepas dari Bookstore') : null);
  } else if (tab === 'preview') {
    const [specs, variants, media, divs] = await Promise.all([api.list('mo_specs', pid, 'sort.asc'), api.list('mo_variants', pid), api.list('mo_media', { ...pid, is_public: true }, 'sort.asc'), api.list('mo_divisions')]);
    const views = await Promise.all(media.map(mediaView));
    body = h('article', { class: 'card', id: 'preview' }, h('small', {}, 'PREVIEW — tampilan data publik, belum tentu sudah terbit'), h('h2', {}, p.name), h('p', {}, divs.find(d => d.id === p.division_id)?.name || 'Tanpa divisi'), h('p', {}, p.summary), h('p', {}, p.description), h('p', {}, 'Harga: ' + money(p.sell_price) + (p.price_note ? ' · ' + p.price_note : '')),
      specs.length ? table(['Spesifikasi','Nilai'], specs.map(s => [s.label, `${s.value} ${s.unit}`])) : null, variants.length ? table(['Variasi','Harga'], variants.map(v => [v.name, money(v.sell_price)])) : null, h('div', { class: 'cards' }, views));
  } else if (tab === 'status') {
    body = h('div', {}, h('p', {}, 'Status sekarang: ', badge(p.status)), h('p', { class: 'dim' }, 'Alur: ' + STATUS.map(label).join(' → ')),
      h('div', {}, NEXT[p.status].map(s => h('button', { 'data-status': s, class: s === 'published' ? 'primary' : null, onclick: () => (s !== 'published' || confirm(`Publikasikan "${p.name}"${p.is_test ? ' (DATA UJI)' : ''}?`)) && run(() => api.update('mo_products', { id }, { status: s }), 'Status menjadi ' + label(s) + '.') }, 'Ubah ke ' + label(s)))));
  }
  return [h('p', {}, h('a', { href: '#/produk' }, '← Daftar produk')), h('h1', {}, p.name, ' ', badge(p.status), p.is_test ? h('span', { class: 'badge' }, 'DATA UJI') : null),
    h('div', { class: 'tabs' }, TABS.map(([k, t]) => h('a', { href: `#/produk/${p.id}/${k}`, 'aria-current': k === tab ? 'page' : null }, t))), body || empty('Tab tidak dikenal.')];
}
const card = (t, v) => h('div', { class: 'card' }, h('small', {}, t), h('b', {}, String(v)));
const clean = v => ({ ...v, code: v.code || null });
const productFields = (divs, cats) => [['name','Nama produk','text*'],['slug','Slug (huruf kecil-angka-tanda hubung)','text*'],['code','Kode produk','text'],['division_id','Divisi layanan','select', divs.map(d => [d.id, d.name])],['category_id','Kategori','select', cats.map(c => [c.id, `${c.name} (${c.catalog})`])],['summary','Ringkasan'],['description','Deskripsi','area'],['availability','Ketersediaan','select*', Object.entries(AVAIL)],['benefits','Kelebihan','area'],['drawbacks','Kekurangan','area'],['usage_terms','Ketentuan penggunaan','area'],['limitations','Batas penggunaan','area'],['extra_costs','Biaya tambahan','area'],['is_test','Data uji (jangan tampil sebagai produk sungguhan)','check']];
const notBuilt = (name, why) => [h('h1', {}, name), empty('Belum dibangun. ' + why)];
let search = '', statusFilter = '';
const OFFER = { submitted:'Submitted', under_review:'Under Review', counter_offer:'Counter Offer', accepted:'Accepted', rejected:'Rejected', expired:'Expired' };
const OFFER_NEXT = { submitted:['under_review','rejected','expired'], under_review:['counter_offer','accepted','rejected','expired'], counter_offer:['rejected','expired'], accepted:[], rejected:[], expired:[] };
const REQ = { diterima:'Diterima', ditinjau:'Ditinjau', penawaran:'Penawaran terkirim', disetujui:'Disetujui konsumen', ditolak:'Ditolak', dikerjakan:'Dikerjakan', selesai:'Selesai' };
const REQ_NEXT = { diterima:['ditinjau','ditolak'], ditinjau:['penawaran','ditolak'], penawaran:['ditinjau','ditolak'], disetujui:['dikerjakan','ditolak'], dikerjakan:['selesai'], selesai:[], ditolak:[] };
const AGENTS = ['Rania','Claudia','Sonia','Olive','Tera','Astrid'];
const at = s => new Date(s).toLocaleString('id-ID', { dateStyle:'medium', timeStyle:'short' });
async function serviceQueues() {
  let offers, requests, members, files;
  try { [offers, requests, members, files] = await Promise.all([api.list('cs_offers', null, 'id.desc'), api.list('cs_requests', null, 'id.desc'), api.rpc('cs_member_list'), api.list('cs_request_files')]); }
  catch (e) { return [h('h2', {}, 'Antrean layanan konsumen'), empty('Layanan konsumen belum dipasang pada server (' + e.message + ')')]; }
  const who = id => { const m = members.find(x => x.user_id === id); return m ? [m.name || m.email, h('br'), h('small', {}, m.email + (m.allow_contact ? ' · boleh dihubungi' : ' · belum mengizinkan dihubungi'))] : '—'; };
  const move = (next, names, apply) => next.map(s => h('button', { 'data-to': s, onclick: () => confirm(`Ubah status menjadi ${names[s]}?`) && apply(s) }, names[s]));
  const offerCard = o => {
    const note = h('textarea', { 'aria-label': 'Catatan untuk konsumen' }); note.value = o.owner_note;
    const price = h('input', { type: 'number', min: 0, step: 'any', 'aria-label': 'Harga balasan', placeholder: 'Harga balasan (Rp)', value: o.counter_price }), until = h('input', { type: 'date', 'aria-label': 'Berlaku sampai', value: o.valid_until });
    const open = ['submitted','under_review'].includes(o.status);
    return h('article', { class: 'card', 'data-offer': o.id }, h('h3', {}, `#${o.id} · ${o.title} `, badge(o.status)), h('p', {}, who(o.user_id)), h('p', {}, `Harga tercatat ${money(o.snapshot.price)} × ${o.qty} · usulan konsumen ${money(o.proposed_price)} · versi data ${o.snapshot.revision ?? '—'}`), o.message ? h('p', {}, o.message) : null,
      h('small', {}, at(o.created_at)), open ? [price, until, note] : o.owner_note ? h('p', {}, 'Catatan: ' + o.owner_note) : null,
      h('div', {}, move(OFFER_NEXT[o.status], OFFER, s => run(() => api.update('cs_offers', { id: o.id }, { status: s, ...(open ? { owner_note: note.value.trim(), counter_price: price.value === '' ? null : Number(price.value), valid_until: until.value || null } : {}) }), 'Penawaran diperbarui.'))));
  };
  const requestCard = r => {
    const draft = r.status === 'ditinjau';
    const handler = h('select', { 'aria-label': 'Penanggung jawab', value: r.handler, onchange: e => run(() => api.update('cs_requests', { id: r.id }, { handler: e.target.value }), 'Penanggung jawab diperbarui.') }, h('option', { value: '' }, 'Antrean pengelola'), AGENTS.map(a => h('option', { value: a }, a)));
    const scope = h('textarea', { 'aria-label': 'Lingkup penawaran', placeholder: 'Lingkup pekerjaan yang ditawarkan' }); scope.value = r.quote_scope;
    const price = h('input', { type: 'number', min: 0, step: 'any', 'aria-label': 'Biaya penawaran', placeholder: 'Biaya (Rp)', value: r.quote_price });
    const mine = files.filter(f => f.request_id === r.id);
    return h('article', { class: 'card', 'data-request': r.id }, h('h3', {}, `Permintaan #${r.id} `, h('span', { class: 'badge' }, REQ[r.status])), h('p', {}, who(r.user_id)), h('p', {}, r.need), r.scope ? h('p', {}, 'Lingkup diminta: ' + r.scope) : null, h('p', {}, `Anggaran: ${money(r.budget)} · ${at(r.created_at)}`),
      r.history.length ? h('details', {}, h('summary', {}, 'Riwayat konsultasi yang dibagikan (dicatat dari perangkat konsumen; bukan bukti penawaran resmi)'), r.history.map(x => h('p', {}, `${x.store}: ${x.question} → ${x.answer}`))) : null,
      mine.map(f => h('button', { onclick: () => run(async () => { const a = h('a', { href: await api.signed('cs-docs', f.storage_path), target: '_blank', rel: 'noopener' }); document.body.append(a); a.click(); a.remove(); }) }, 'Dokumen: ' + f.file_name)),
      h('label', {}, h('span', {}, 'Penanggung jawab (penetapan manual; agen belum terhubung)'), handler), draft ? [scope, price] : r.quote_price != null ? h('p', {}, `Penawaran: ${money(r.quote_price)} · ${r.quote_scope}`) : null, r.approved_at ? h('p', {}, 'Disetujui konsumen ' + at(r.approved_at)) : null,
      h('div', {}, move(REQ_NEXT[r.status], REQ, s => run(() => api.update('cs_requests', { id: r.id }, { status: s, ...(draft ? { quote_scope: scope.value.trim(), quote_price: price.value === '' ? null : Number(price.value) } : {}) }), 'Permintaan diperbarui.'))));
  };
  return [h('h2', {}, 'Permintaan penawaran'), h('p', { class: 'dim' }, 'Tidak ada diskon otomatis. Batas kewenangan diskon dan margin minimum belum ditetapkan Founder. Konsumen Jambi diarahkan ke kantor pusat setelah informasi kantor resmi tersedia.'),
    offers.length ? h('div', { id: 'offers' }, offers.map(offerCard)) : empty('Belum ada permintaan penawaran.'),
    h('h2', {}, 'Layanan khusus'), requests.length ? h('div', { id: 'requests' }, requests.map(requestCard)) : empty('Belum ada permintaan layanan khusus.')];
}
async function memberSection() {
  let rows;
  try { rows = await api.rpc('cs_member_list'); } catch (e) { return [h('h2', {}, 'Akun konsumen'), empty('Layanan konsumen belum dipasang pada server (' + e.message + ')')]; }
  const set = (email, active) => api.rpc('cs_register_member', { p_email: email, p_active: active });
  return [h('h2', {}, 'Akun konsumen (pendaftaran internal)'), h('p', { class: 'dim' }, 'Buat dulu pengguna di Supabase Authentication, lalu daftarkan emailnya di sini. Akun yang belum verifikasi email tetap tertutup.'),
    form([['email','Email akun','email*']], 'Daftarkan konsumen', v => set(v.email, true), {}, 'form-member'),
    table(['Email','Nama','Verifikasi','Status','Aksi'], rows.map(m => [m.email, m.name || '—', m.confirmed ? 'Terverifikasi' : 'Belum', m.active ? 'Aktif' : 'Nonaktif', h('button', { onclick: () => run(() => set(m.email, !m.active), 'Status akun diperbarui.') }, m.active ? 'Nonaktifkan' : 'Aktifkan')]))];
}
// Pratinjau apa yang benar-benar tampil di Gerbang hari ini.
function gatePreview(rows) {
  const today = new Date().toLocaleDateString('sv-SE');
  const live = rows.filter(r => r.status === 'published' && (!r.start_date || r.start_date <= today) && (!r.end_date || r.end_date >= today));
  return h('div', { id: 'gate-preview' }, h('h3', {}, 'Yang tampil di Gerbang hari ini'), h('div', { class: 'cards' }, TIERS.map(t => { const list = live.filter(r => r.tier === t); return h('div', { class: 'card', 'data-tier': t }, h('span', {}, t), h('p', {}, list.length ? list.map(r => r.name).join(', ') : 'Coming Soon')); })));
}
async function move(rows, i, step) {
  const j = i + step; if (j < 0 || j >= rows.length) return;
  const order = rows.slice(); [order[i], order[j]] = [order[j], order[i]];
  await run(async () => { for (const [k, r] of order.entries()) if (r.sort !== k + 1) await api.update('mo_sponsors', { id: r.id }, { sort: k + 1 }); }, 'Urutan diperbarui.');
}
const SHOP_NAMES = ['IBO Master System', 'Consultant', 'Contractor', 'Finance', 'Project Management', 'Administration', 'Inventory', 'Manufacturing', 'Architecture & Design', 'CAD Engineering', 'Civil Engineering', 'Mechanical & Electrical', 'MODULVA', 'Steel Fabrication', 'Workshop', 'Bridge & Infrastructure', 'Rental', 'Construction Material', "Outsiders' Market"];
const CONTENT_KEYS = [['about_vision', 'Tentang: Visi perusahaan'], ['about_philosophy', 'Tentang: Uraian semboyan'], ...SHOP_NAMES.map((n, i) => ['layanan_' + (15 + i), 'Info layanan: ' + n])];
async function siteContent() {
  const head = [h('h2', { id: 'site-content' }, 'Konten halaman'), h('p', { class: 'dim' }, 'Teks publik pada halaman Tentang dan panel layanan toko. Hanya yang berstatus terbit yang tampil.')];
  let rows;
  try { rows = await api.list('mo_site_content', null, 'key.asc'); } catch { return [...head, empty('Penyimpanan konten belum dipasang pada server (menunggu persetujuan Founder).')]; }
  const cur = rows.find(r => r.id === editing.mo_site_content), name = k => CONTENT_KEYS.find(x => x[0] === k)?.[1] || k;
  return [...head, form([['key', 'Bagian', 'select*', CONTENT_KEYS], ['value', 'Teks', 'area*'], ['published', 'Terbitkan', 'check']], cur ? 'Simpan perubahan' : 'Simpan konten', async v => {
    const old = cur || rows.find(r => r.key === v.key);
    if (old) await api.update('mo_site_content', { id: old.id }, v); else await api.insert('mo_site_content', v);
    delete editing.mo_site_content;
  }, cur || {}, 'form-content'),
    cur ? h('button', { onclick: () => { delete editing.mo_site_content; render(); } }, 'Batal ubah') : null,
    table(['Bagian', 'Teks', 'Status', 'Aksi'], rows.map(r => [name(r.key), r.value.slice(0, 80), badge(r.published ? 'published' : 'draft'), h('span', {}, h('button', { onclick: () => { editing.mo_site_content = r.id; render(); } }, 'Ubah'), ' ', h('button', { class: 'danger', onclick: () => confirm('Hapus konten ini?') && run(() => api.remove('mo_site_content', r.id), 'Terhapus.') }, 'Hapus'))]))];
}
const PAGES = {
  async overview() {
    const [prods, spons] = await Promise.all([api.list('mo_products'), api.list('mo_sponsors')]);
    return [h('h1', {}, 'Overview'), h('h2', {}, 'Status pengembangan produk'), h('div', { class: 'cards' }, STATUS.map(s => card(label(s), prods.filter(p => p.status === s).length))),
      h('h2', {}, 'Sponsor'), h('div', { class: 'cards' }, card('Terdaftar', spons.length), card('Published', spons.filter(s => s.status === 'published').length)),
      h('h2', {}, 'Pengunjung & penjualan'), h('div', { class: 'cards' }, ['Jumlah pengunjung','Minat terhadap produk','Minat terhadap toko','Permintaan konsumen','Sumber trafik','Wilayah (agregat)','Produk paling diminati','Konversi','Status pesanan'].map(t => h('div', { class: 'card' }, h('small', {}, t), h('div', { class: 'dim' }, 'Belum ada data — pelacakan belum dipasang'))))];
  },
  async produk() {
    const [prods, divs, cats] = await Promise.all([api.list('mo_products', null, 'id.desc'), api.list('mo_divisions', null, 'sort.asc'), api.list('mo_categories')]);
    const listBox = h('div', {});
    const draw = () => listBox.replaceChildren(table(['Produk','Divisi','Status','Harga jual','Aksi'], prods.filter(p => (!statusFilter || p.status === statusFilter) && (p.name + ' ' + (p.code || '')).toLowerCase().includes(search.toLowerCase())).map(p => [h('div', {}, h('a', { href: `#/produk/${p.id}/info` }, p.name), p.is_test ? h('small', {}, ' · data uji') : null), divs.find(d => d.id === p.division_id)?.name || '—', badge(p.status), money(p.sell_price), h('a', { href: `#/produk/${p.id}/preview` }, 'Preview')])));
    draw();
    return [h('h1', {}, 'Master Produk'), h('h2', {}, 'Tambah produk (status awal Draft)'), form(productFields(divs, cats), 'Buat produk', async v => { const p = await api.insert('mo_products', clean(v)); location.hash = `#/produk/${p.id}/info`; }, { availability: 'coming_soon' }, 'form-product'),
      h('h2', {}, 'Daftar produk'), h('input', { type: 'search', placeholder: 'Cari nama atau kode', 'aria-label': 'Cari produk', value: search, oninput: e => { search = e.target.value; draw(); } }), ' ',
      h('select', { 'aria-label': 'Saring status', value: statusFilter, onchange: e => { statusFilter = e.target.value; draw(); } }, h('option', { value: '' }, 'Semua status'), STATUS.map(s => h('option', { value: s }, label(s)))), listBox];
  },
  async resources() {
    const divs = await api.list('mo_divisions', null, 'sort.asc');
    return [h('h1', {}, 'Master Resources'),
      await crud({ table: 'mo_suppliers', title: 'Supplier', canDelete: false, defaults: { is_active: true }, fields: [['name','Nama','text*'],['contact','Kontak'],['phone','Telepon'],['region','Wilayah'],['notes','Catatan','area'],['is_active','Aktif','check']], columns: [['Nama', r => r.name], ['Kontak', r => [r.contact, r.phone].filter(Boolean).join(' · ')], ['Wilayah', r => r.region || ''], ['Aktif', r => r.is_active ? 'Ya' : 'Tidak']] }),
      await crud({ table: 'mo_categories', title: 'Kategori (layanan dan katalog fabrikasi dipisahkan)', canDelete: false, defaults: { is_active: true }, fields: [['catalog','Katalog','select*', [['layanan','Layanan'],['fabrikasi','Fabrikasi']]],['division_id','Divisi','select', divs.map(d => [d.id, d.name])],['name','Nama kategori','text*'],['is_active','Aktif','check']], columns: [['Katalog', r => r.catalog], ['Nama', r => r.name], ['Divisi', r => divs.find(d => d.id === r.division_id)?.name || '—'], ['Aktif', r => r.is_active ? 'Ya' : 'Tidak']] }),
      await crud({ table: 'mo_divisions', title: 'Divisi layanan (19 registry + tambahan)', canDelete: false, defaults: { is_active: true, sort: 0 }, fields: [['code','Kode','text*'],['name','Nama','text*'],['kind','Jenis','select*', [['registry','Registry'],['tambahan','Tambahan']]],['sort','Urutan','number*'],['is_active','Aktif','check']], columns: [['Kode', r => r.code], ['Nama', r => r.name], ['Jenis', r => r.kind], ['Aktif', r => r.is_active ? 'Ya' : 'Tidak']] }),
      await crud({ table: 'mo_authors', title: 'Penulis (Bookstore)', canDelete: false, fields: [['name','Nama penulis','text*'],['contact','Kontak (privat)']], columns: [['Nama', r => r.name], ['Kontak', r => r.contact || '']] }),
      await crud({ table: 'mo_publishers', title: 'Penerbit (Bookstore)', canDelete: false, fields: [['name','Nama penerbit','text*'],['contact','Kontak (privat)']], columns: [['Nama', r => r.name], ['Kontak', r => r.contact || '']] })];
  },
  async engineering() {
    const [prods, masters, params] = await Promise.all([api.list('mo_products'), api.list('mo_masters'), api.list('mo_parameters')]);
    return [h('h1', {}, 'Engineering'), h('p', { class: 'dim' }, 'Integrasi IBO MASTER SYSTEM: parameter hanya bersumber dari file master resmi. Mesin hitung belum dibangun.'),
      table(['Produk','File master','Parameter'], prods.map(p => [h('a', { href: `#/produk/${p.id}/master` }, p.name), masters.filter(m => m.product_id === p.id).length, params.filter(x => x.product_id === p.id).length]))];
  },
  async commercial() {
    const [prods, priv] = await Promise.all([api.list('mo_products'), api.list('mo_product_private', null, 'product_id.asc')]);
    const queues = await serviceQueues();
    return [h('h1', {}, 'Commercial'), h('p', { class: 'dim' }, 'Privat. Pembayaran, transaksi, dan RUM tidak diaktifkan.'), table(['Produk','Harga jual','HPP','Margin'], prods.map(p => { const c = priv.find(x => x.product_id === p.id)?.hpp; return [h('a', { href: `#/produk/${p.id}/harga` }, p.name), money(p.sell_price), money(c), p.sell_price != null && c != null ? money(p.sell_price - c) : '—']; })), ...queues];
  },
  async marketing() {
    const rows = await api.list('mo_sponsors', null, 'sort.asc');
    const views = await Promise.all(rows.map(r => r.logo_path ? api.signed('mo-media', r.logo_path).then(u => h('img', { class: 'thumb', src: u, alt: 'Logo ' + r.name })).catch(() => '—') : '—'));
    const cur = rows.find(r => r.id === editing.mo_sponsors);
    return [h('h1', {}, 'Marketing'), h('h2', {}, 'Sponsor & Kemitraan'), h('p', { class: 'dim' }, 'Penempatan sementara; keputusan submenu final menunggu Founder. Sponsor berstatus Published dan masih dalam periode tampil di Gerbang; slot lain tetap Coming Soon. Publikasikan hanya sponsor yang disetujui.'),
      form([['name','Nama sponsor','text*'],['category','Kategori'],['tier','Tingkatan','select*', TIERS.map(t => [t, t])],['website','Website (https)','url'],['start_date','Mulai','date'],['end_date','Berakhir','date'],['sort','Urutan','number*'],['logo','Logo (PNG/JPG/WebP)','file','image/png,image/jpeg,image/webp']], cur ? 'Simpan perubahan' : 'Tambah sponsor', async ({ logo, ...v }) => {
        const save = extra => cur ? api.update('mo_sponsors', { id: cur.id }, { ...v, ...extra }) : api.insert('mo_sponsors', { ...v, ...extra });
        if (logo) { if (!/^image\/(png|jpeg|webp)$/.test(logo.type)) throw new Error('Logo harus PNG, JPG, atau WebP.'); await withUpload('mo-media', 'sponsor', logo, path => save({ logo_path: path })); } else await save({});
        delete editing.mo_sponsors; }, cur || { sort: 0 }, 'form-sponsor'),
      cur ? h('button', { onclick: () => { delete editing.mo_sponsors; render(); } }, 'Batal ubah') : null,
      gatePreview(rows), table(['Logo / Preview','Nama','Tingkatan','Periode','Status','Aksi'], rows.map((r, i) => [views[i], r.name, r.tier, `${r.start_date || '…'} s/d ${r.end_date || '…'}`, badge(r.status), h('span', {}, h('button', { onclick: () => { editing.mo_sponsors = r.id; render(); } }, 'Ubah'), ' ',
        h('button', { onclick: () => (r.status === 'published' || confirm(`Publikasikan sponsor "${r.name}"?`)) && run(() => api.update('mo_sponsors', { id: r.id }, { status: r.status === 'published' ? 'inactive' : 'published' }), 'Status sponsor diperbarui.') }, r.status === 'published' ? 'Nonaktifkan' : 'Publikasikan'), ' ', h('button', { 'aria-label': 'Naikkan urutan ' + r.name, onclick: () => move(rows, i, -1) }, '↑'), ' ', h('button', { 'aria-label': 'Turunkan urutan ' + r.name, onclick: () => move(rows, i, 1) }, '↓'))])), ...await siteContent()];
  },
  async workshop() { return notBuilt('Workshop', 'Menunggu data dan alur kerja workshop yang disetujui.'); },
  async construction() { return notBuilt('Construction', 'Menunggu data dan alur kerja konstruksi yang disetujui.'); },
  async rental() { return notBuilt('Rental', 'Menunggu daftar peralatan dan ketentuan sewa.'); },
  async finance() { return notBuilt('Finance', 'Pembayaran dan RUM tidak diaktifkan pada WO-003.'); },
  async ai() { return notBuilt('AI Management', 'Belum ada integrasi AI yang terhubung.'); },
  async administration() {
    const audit = await api.list('mo_audit', null, 'id.desc&limit=100');
    const backup = () => run(async () => { const out = { exported_at: new Date().toISOString() };
      for (const [t, o] of [['mo_divisions'],['mo_categories'],['mo_suppliers'],['mo_products'],['mo_product_private','product_id.asc'],['mo_variants'],['mo_specs'],['mo_masters'],['mo_parameters'],['mo_media'],['mo_licenses'],['mo_sponsors'],['mo_audit'],['mo_authors'],['mo_publishers'],['mo_books','product_id.asc'],['cs_members','user_id.asc'],['cs_profiles','user_id.asc'],['cs_activity'],['cs_configurations'],['cs_results','configuration_id.asc'],['cs_entitlements','configuration_id.asc'],['cs_items'],['cs_offers'],['cs_requests'],['cs_request_files']]) { const all = []; for (let off = 0; ; off += 1000) { const part = await api.list(t, null, `${o || 'id.asc'}&limit=1000&offset=${off}`); all.push(...part); if (part.length < 1000) break; } out[t] = all; }
      try { out.mo_site_content = await api.list('mo_site_content', null, 'id.asc'); } catch {} // belum dipasang di server
      const a = h('a', { href: URL.createObjectURL(new Blob([JSON.stringify(out, null, 1)], { type: 'application/json' })), download: 'nutairsa-owner-backup-' + out.exported_at.slice(0, 10) + '.json' }); document.body.append(a); a.click(); a.remove(); }, 'Backup data diunduh.');
    const members = await memberSection();
    return [h('h1', {}, 'Administration'), ...members, h('h2', {}, 'Backup'), h('p', { class: 'dim' }, 'Ekspor seluruh data Master Owner (JSON). Berisi data privat; simpan di tempat aman. File media, master, dan lampiran konsumen tidak ikut. Riwayat konsultasi konsumen bersifat pribadi dan tidak diekspor.'), h('button', { id: 'backup', onclick: backup }, 'Unduh backup'),
      h('h2', {}, '100 aktivitas terakhir'), table(['Waktu','Tabel','Aksi','Baris'], audit.map(a => [new Date(a.at).toLocaleString('id-ID'), a.table_name, a.action, a.row_ref || '']))];
  }
};
function loginView() {
  const err = flash; flash = null;
  const fresh = h('form', { id: 'form-login' }, h('label', {}, 'Email Owner', h('br'), h('input', { name: 'email', type: 'email', required: true, autocomplete: 'username' })), h('label', {}, 'Kata sandi', h('br'), h('input', { name: 'password', type: 'password', required: true, autocomplete: 'current-password' })), h('button', { class: 'primary', type: 'submit' }, 'Masuk'));
  fresh.addEventListener('submit', async e => { e.preventDefault(); const el = e.currentTarget.elements, b = e.currentTarget.querySelector('button'); b.disabled = true;
    try { await api.login(el.namedItem('email').value.trim(), el.namedItem('password').value); location.hash = '#/overview'; } catch (x) { say(x.message, true); } render(); });
  root.replaceChildren(h('div', { class: 'login' }, h('h1', {}, 'NUTAIRSA Master Owner'), h('p', { class: 'dim' }, 'Akses khusus Owner. Tidak ada pendaftaran.'), err ? h('div', { class: 'msg' + (err.error ? ' error' : ''), role: 'alert' }, err.text) : null, api.configured ? fresh : empty('Backend belum dikonfigurasi.')));
}
let seq = 0;
async function leave(everywhere) {
  try { await api.logout(everywhere); } catch (e) { say(e.message, true); }
  history.replaceState(null, '', location.pathname + location.search); render();
}
async function render() {
  const mine = ++seq;
  if (!api.hasSession()) return loginView();
  const [key0, id, tab] = location.hash.replace(/^#\//, '').split('/'); const key = PAGES[key0] ? key0 : 'overview';
  let content;
  try {
    if (!(await api.isOwner())) {
      const alive = await api.verifySession();
      if (alive) await api.logout().catch(() => {});
      say(alive ? 'Akun ini tidak memiliki hak Owner.' : api.SESSION_ENDED, true); return loginView();
    }
    content = key === 'produk' && id ? await productPage(id, tab || 'info') : await PAGES[key]();
  } catch (e) { if (e instanceof api.AuthExpired) { say(e.message, true); return loginView(); } content = [empty('Gagal memuat: ' + e.message)]; }
  if (mine !== seq) return;
  const msg = flash; flash = null;
  root.replaceChildren(h('header', {}, h('strong', {}, 'NUTAIRSA / Master Owner'),
      h('select', { id: 'menuSelect', 'aria-label': 'Menu', value: key, onchange: e => location.hash = '#/' + e.target.value }, MENUS.map(([k, t]) => h('option', { value: k }, t))),
      h('span', {}, h('small', {}, api.currentEmail() + ' '), h('button', { id: 'logout', onclick: () => leave(false) }, 'Keluar'), ' ', h('button', { id: 'logoutAll', onclick: () => leave(true) }, 'Keluar dari semua perangkat'))),
    h('div', { class: 'shell' }, h('nav', { 'aria-label': 'Menu utama' }, MENUS.map(([k, t], i) => h('a', { href: '#/' + k, 'aria-current': k === key ? 'page' : null }, String(i + 1).padStart(2, '0') + ' ' + t))),
      h('main', {}, msg ? h('div', { class: 'msg' + (msg.error ? ' error' : ''), role: msg.error ? 'alert' : 'status' }, msg.text) : null, content)));
}
addEventListener('hashchange', () => { for (const k in editing) delete editing[k]; render(); });
render();
