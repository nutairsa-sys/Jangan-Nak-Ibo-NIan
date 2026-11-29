import * as api from './api.mjs';
const root = document.getElementById('root');
const MENUS = [['overview','Overview'],['produk','Master Produk'],['resources','Master Resources'],['engineering','Engineering'],['commercial','Commercial'],['workshop','Workshop'],['construction','Construction'],['rental','Rental'],['finance','Finance'],['marketing','Marketing'],['ai','AI Management'],['administration','Administration']];
const STATUS = ['draft','development','review','approved','published','archived'];
const NEXT = { draft:['development','archived'], development:['review','draft','archived'], review:['approved','development','archived'], approved:['published','review','archived'], published:['approved','archived'], archived:['draft'] };
const TIERS = ['Diamond Sponsor','Platinum Sponsor','Gold Sponsor','Silver Sponsor','Bronze Sponsor','Official Partner','Supporter'];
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
    else input = h('input', { name, type, required, step: type === 'number' ? 'any' : null, min: type === 'number' ? '0' : null, accept: type === 'file' ? options : null });
    if (type !== 'check' && type !== 'file' && v !== null && v !== undefined) input.value = v;
    return h('label', { class: type === 'area' ? 'wide' : type === 'check' ? 'check' : null }, type === 'check' ? [input, text] : [h('span', {}, text + (required ? ' *' : '')), input]);
  });
  const btn = h('button', { class: 'primary', type: 'submit' }, submitText);
  return h('form', { class: 'grid', id, onsubmit: e => {
    e.preventDefault(); btn.disabled = true; const out = {}; const el = e.currentTarget.elements;
    for (const [name, , type = 'text', ] of fields) { const t = type.replace('*', ''), i = el.namedItem(name);
      out[name] = t === 'check' ? i.checked : t === 'file' ? i.files[0] || null : i.value.trim() === '' ? (['number','date','url','select'].includes(t) ? null : '') : t === 'number' ? Number(i.value) : i.value.trim(); }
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
  return m.kind === 'image' ? h('img', { class: 'thumb', src: url, alt: m.caption || 'Gambar produk' }) : h('video', { class: 'thumb', src: url, controls: true });
}

const TABS = [['info','Informasi'],['harga','Harga & HPP'],['spek','Spesifikasi'],['variasi','Variasi'],['media','Media'],['master','Master'],['parameter','Parameter'],['lisensi','Lisensi'],['preview','Preview'],['status','Status']];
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
    body = h('div', {}, h('h2', {}, 'Unggah gambar / video'), form([['file','Berkas (gambar atau video)','file*','image/png,image/jpeg,image/webp,video/mp4,video/webm'],['caption','Keterangan'],['is_public','Tampilkan ke publik saat produk Published','check']], 'Unggah', async v => {
        const kind = v.file.type.startsWith('video/') ? 'video' : 'image';
        if (!/^(image\/(png|jpeg|webp)|video\/(mp4|webm))$/.test(v.file.type)) throw new Error('Jenis berkas tidak diizinkan.');
        await withUpload('mo-media', 'produk/' + p.id, v.file, path => api.insert('mo_media', { ...pid, kind, storage_path: path, caption: v.caption, is_public: v.is_public }));
      }, {}, 'form-media'),
      h('h2', {}, 'Tautan video'), form([['url','URL video (https)','url*'],['caption','Keterangan'],['is_public','Tampilkan ke publik','check']], 'Tambah tautan', v => api.insert('mo_media', { ...pid, ...v, kind: 'video' }), {}, 'form-video'),
      h('h2', {}, 'Daftar media'), table(['Media','Keterangan','Publik','Aksi'], rows.map((m, i) => [views[i], m.caption, m.is_public ? 'Ya' : 'Tidak', h('span', {},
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
    const masters = await api.list('mo_masters', pid);
    body = masters.length ? await crud({ table: 'mo_parameters', title: 'Parameter konfigurasi', filter: pid, fixed: pid, fields: [['master_id','Master sumber','select*', masters.map(m => [m.id, `${m.file_name} (${m.version})`])],['source_ref','Rujukan sel / named range','text*'],['label','Label','text*'],['input_type','Jenis isian','select*', [['number','Angka'],['text','Teks'],['select','Dropdown']]],['options','Opsi dropdown (salin dari master, pisahkan ;)'],['unit','Satuan']], columns: [['Label', r => r.label], ['Rujukan', r => r.source_ref], ['Jenis', r => r.input_type]] })
      : empty('Parameter hanya dapat dibuat setelah file master resmi produk ini diunggah.');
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
const productFields = (divs, cats) => [['name','Nama produk','text*'],['slug','Slug (huruf kecil-angka-tanda hubung)','text*'],['code','Kode produk','text'],['division_id','Divisi layanan','select', divs.map(d => [d.id, d.name])],['category_id','Kategori','select', cats.map(c => [c.id, `${c.name} (${c.catalog})`])],['summary','Ringkasan'],['description','Deskripsi','area'],['is_test','Data uji (jangan tampil sebagai produk sungguhan)','check']];
const notBuilt = (name, why) => [h('h1', {}, name), empty('Belum dibangun. ' + why)];
let search = '', statusFilter = '';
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
    return [h('h1', {}, 'Master Produk'), h('h2', {}, 'Tambah produk (status awal Draft)'), form(productFields(divs, cats), 'Buat produk', async v => { const p = await api.insert('mo_products', clean(v)); location.hash = `#/produk/${p.id}/info`; }, {}, 'form-product'),
      h('h2', {}, 'Daftar produk'), h('input', { type: 'search', placeholder: 'Cari nama atau kode', 'aria-label': 'Cari produk', value: search, oninput: e => { search = e.target.value; draw(); } }), ' ',
      h('select', { 'aria-label': 'Saring status', value: statusFilter, onchange: e => { statusFilter = e.target.value; draw(); } }, h('option', { value: '' }, 'Semua status'), STATUS.map(s => h('option', { value: s }, label(s)))), listBox];
  },
  async resources() {
    const divs = await api.list('mo_divisions', null, 'sort.asc');
    return [h('h1', {}, 'Master Resources'),
      await crud({ table: 'mo_suppliers', title: 'Supplier', canDelete: false, defaults: { is_active: true }, fields: [['name','Nama','text*'],['contact','Kontak'],['phone','Telepon'],['region','Wilayah'],['notes','Catatan','area'],['is_active','Aktif','check']], columns: [['Nama', r => r.name], ['Kontak', r => [r.contact, r.phone].filter(Boolean).join(' · ')], ['Wilayah', r => r.region || ''], ['Aktif', r => r.is_active ? 'Ya' : 'Tidak']] }),
      await crud({ table: 'mo_categories', title: 'Kategori (layanan dan katalog fabrikasi dipisahkan)', canDelete: false, defaults: { is_active: true }, fields: [['catalog','Katalog','select*', [['layanan','Layanan'],['fabrikasi','Fabrikasi']]],['division_id','Divisi','select', divs.map(d => [d.id, d.name])],['name','Nama kategori','text*'],['is_active','Aktif','check']], columns: [['Katalog', r => r.catalog], ['Nama', r => r.name], ['Divisi', r => divs.find(d => d.id === r.division_id)?.name || '—'], ['Aktif', r => r.is_active ? 'Ya' : 'Tidak']] }),
      await crud({ table: 'mo_divisions', title: 'Divisi layanan (19 registry + tambahan)', canDelete: false, defaults: { is_active: true, sort: 0 }, fields: [['code','Kode','text*'],['name','Nama','text*'],['kind','Jenis','select*', [['registry','Registry'],['tambahan','Tambahan']]],['sort','Urutan','number*'],['is_active','Aktif','check']], columns: [['Kode', r => r.code], ['Nama', r => r.name], ['Jenis', r => r.kind], ['Aktif', r => r.is_active ? 'Ya' : 'Tidak']] })];
  },
  async engineering() {
    const [prods, masters, params] = await Promise.all([api.list('mo_products'), api.list('mo_masters'), api.list('mo_parameters')]);
    return [h('h1', {}, 'Engineering'), h('p', { class: 'dim' }, 'Integrasi IBO MASTER SYSTEM: parameter hanya bersumber dari file master resmi. Mesin hitung belum dibangun.'),
      table(['Produk','File master','Parameter'], prods.map(p => [h('a', { href: `#/produk/${p.id}/master` }, p.name), masters.filter(m => m.product_id === p.id).length, params.filter(x => x.product_id === p.id).length]))];
  },
  async commercial() {
    const [prods, priv] = await Promise.all([api.list('mo_products'), api.list('mo_product_private', null, 'product_id.asc')]);
    return [h('h1', {}, 'Commercial'), h('p', { class: 'dim' }, 'Privat. Pembayaran, transaksi, dan RUM tidak diaktifkan.'), table(['Produk','Harga jual','HPP','Margin'], prods.map(p => { const c = priv.find(x => x.product_id === p.id)?.hpp; return [h('a', { href: `#/produk/${p.id}/harga` }, p.name), money(p.sell_price), money(c), p.sell_price != null && c != null ? money(p.sell_price - c) : '—']; }))];
  },
  async marketing() {
    const rows = await api.list('mo_sponsors', null, 'sort.asc');
    const views = await Promise.all(rows.map(r => r.logo_path ? api.signed('mo-media', r.logo_path).then(u => h('img', { class: 'thumb', src: u, alt: 'Logo ' + r.name })).catch(() => '—') : '—'));
    const cur = rows.find(r => r.id === editing.mo_sponsors);
    return [h('h1', {}, 'Marketing'), h('h2', {}, 'Sponsor & Kemitraan'), h('p', { class: 'dim' }, 'Penempatan sementara; keputusan submenu final menunggu Founder. Slot publik tetap Coming Soon sampai tampilan gerbang disambungkan atas persetujuan Founder.'),
      form([['name','Nama sponsor','text*'],['category','Kategori'],['tier','Tingkatan','select*', TIERS.map(t => [t, t])],['website','Website (https)','url'],['start_date','Mulai','date'],['end_date','Berakhir','date'],['sort','Urutan','number*'],['logo','Logo (PNG/JPG/WebP)','file','image/png,image/jpeg,image/webp']], cur ? 'Simpan perubahan' : 'Tambah sponsor', async ({ logo, ...v }) => {
        const save = extra => cur ? api.update('mo_sponsors', { id: cur.id }, { ...v, ...extra }) : api.insert('mo_sponsors', { ...v, ...extra });
        if (logo) { if (!/^image\/(png|jpeg|webp)$/.test(logo.type)) throw new Error('Logo harus PNG, JPG, atau WebP.'); await withUpload('mo-media', 'sponsor', logo, path => save({ logo_path: path })); } else await save({});
        delete editing.mo_sponsors; }, cur || { sort: 0 }, 'form-sponsor'),
      cur ? h('button', { onclick: () => { delete editing.mo_sponsors; render(); } }, 'Batal ubah') : null,
      table(['Logo / Preview','Nama','Tingkatan','Periode','Status','Aksi'], rows.map((r, i) => [views[i], r.name, r.tier, `${r.start_date || '…'} s/d ${r.end_date || '…'}`, badge(r.status), h('span', {}, h('button', { onclick: () => { editing.mo_sponsors = r.id; render(); } }, 'Ubah'), ' ',
        h('button', { onclick: () => (r.status === 'published' || confirm(`Publikasikan sponsor "${r.name}"?`)) && run(() => api.update('mo_sponsors', { id: r.id }, { status: r.status === 'published' ? 'inactive' : 'published' }), 'Status sponsor diperbarui.') }, r.status === 'published' ? 'Nonaktifkan' : 'Publikasikan'))]))];
  },
  async workshop() { return notBuilt('Workshop', 'Menunggu data dan alur kerja workshop yang disetujui.'); },
  async construction() { return notBuilt('Construction', 'Menunggu data dan alur kerja konstruksi yang disetujui.'); },
  async rental() { return notBuilt('Rental', 'Menunggu daftar peralatan dan ketentuan sewa.'); },
  async finance() { return notBuilt('Finance', 'Pembayaran dan RUM tidak diaktifkan pada WO-003.'); },
  async ai() { return notBuilt('AI Management', 'Belum ada integrasi AI yang terhubung.'); },
  async administration() {
    const audit = await api.list('mo_audit', null, 'id.desc&limit=100');
    const backup = () => run(async () => { const out = { exported_at: new Date().toISOString() };
      for (const [t, o] of [['mo_divisions'],['mo_categories'],['mo_suppliers'],['mo_products'],['mo_product_private','product_id.asc'],['mo_variants'],['mo_specs'],['mo_masters'],['mo_parameters'],['mo_media'],['mo_licenses'],['mo_sponsors'],['mo_audit']]) { const all = []; for (let off = 0; ; off += 1000) { const part = await api.list(t, null, `${o || 'id.asc'}&limit=1000&offset=${off}`); all.push(...part); if (part.length < 1000) break; } out[t] = all; }
      const a = h('a', { href: URL.createObjectURL(new Blob([JSON.stringify(out, null, 1)], { type: 'application/json' })), download: 'nutairsa-owner-backup-' + out.exported_at.slice(0, 10) + '.json' }); document.body.append(a); a.click(); a.remove(); }, 'Backup data diunduh.');
    return [h('h1', {}, 'Administration'), h('h2', {}, 'Backup'), h('p', { class: 'dim' }, 'Ekspor seluruh data Master Owner (JSON). Berisi data privat; simpan di tempat aman. File media dan master tidak ikut.'), h('button', { id: 'backup', onclick: backup }, 'Unduh backup'),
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
async function render() {
  const mine = ++seq;
  if (!api.hasSession()) return loginView();
  const [key0, id, tab] = location.hash.replace(/^#\//, '').split('/'); const key = PAGES[key0] ? key0 : 'overview';
  let content;
  try {
    if (!(await api.isOwner())) { await api.logout(); say('Akun ini tidak memiliki hak Owner.', true); return loginView(); }
    content = key === 'produk' && id ? await productPage(id, tab || 'info') : await PAGES[key]();
  } catch (e) { if (e instanceof api.AuthExpired) { say(e.message, true); return loginView(); } content = [empty('Gagal memuat: ' + e.message)]; }
  if (mine !== seq) return;
  const msg = flash; flash = null;
  root.replaceChildren(h('header', {}, h('strong', {}, 'NUTAIRSA / Master Owner'),
      h('select', { id: 'menuSelect', 'aria-label': 'Menu', value: key, onchange: e => location.hash = '#/' + e.target.value }, MENUS.map(([k, t]) => h('option', { value: k }, t))),
      h('span', {}, h('small', {}, api.currentEmail() + ' '), h('button', { id: 'logout', onclick: async () => { await api.logout(); location.hash = ''; render(); } }, 'Keluar'))),
    h('div', { class: 'shell' }, h('nav', { 'aria-label': 'Menu utama' }, MENUS.map(([k, t], i) => h('a', { href: '#/' + k, 'aria-current': k === key ? 'page' : null }, String(i + 1).padStart(2, '0') + ' ' + t))),
      h('main', {}, msg ? h('div', { class: 'msg' + (msg.error ? ' error' : ''), role: msg.error ? 'alert' : 'status' }, msg.text) : null, content)));
}
addEventListener('hashchange', () => { for (const k in editing) delete editing[k]; render(); });
render();
