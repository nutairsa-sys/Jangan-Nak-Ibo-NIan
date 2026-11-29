// Sinkronisasi produk Published ke preview konsumen. Tanpa produk terbit, tampilan tidak berubah (tetap Coming Soon).
const cfg = window.JNI_BACKEND_CONFIG || {};
const base = String(cfg.supabaseUrl || '').replace(/\/$/, ''), key = cfg.supabaseAnonKey;
const includeTest = new URLSearchParams(location.search).get('uji') === '1';
const el = (tag, text, cls) => { const e = document.createElement(tag); if (text) e.textContent = text; if (cls) e.className = cls; return e; };
const post = async (path, body) => { const r = await fetch(base + path, { method: 'POST', headers: { apikey: key, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); if (!r.ok) throw new Error(r.status); return r.json(); };
let cache;
const catalog = () => cache ||= post('/rest/v1/rpc/mo_public_catalog', { p_include_test: includeTest }).catch(() => { cache = null; return []; });
async function show() {
  if (!base || !key || !/^#\/module\/\d{2}$/.test(location.hash)) return;
  const at = location.hash, title = document.querySelector('#app h1')?.textContent;
  const items = (await catalog()).filter(p => p.division === title);
  const host = document.querySelector('#app section');
  if (!items.length || location.hash !== at || !host || host.querySelector('[data-catalog]')) return;
  const note = host.querySelector('.notice'); if (note) note.textContent = 'Katalog pratinjau. Pembelian belum aktif.';
  const grid = el('div', '', 'cards'); grid.dataset.catalog = '1'; grid.style.marginTop = '16px';
  for (const p of items) {
    const c = el('article', '', 'card'); c.append(el('strong', (p.is_test ? '[UJI] ' : '') + p.name), el('p', p.summary));
    for (const m of p.media) if (m.kind === 'image') { try { const s = await post('/storage/v1/object/sign/mo-media/' + m.path.split('/').map(encodeURIComponent).join('/'), { expiresIn: 600 }); const i = el('img'); i.src = base + '/storage/v1' + s.signedURL; i.alt = m.caption || p.name; i.style.maxWidth = '100%'; c.append(i); } catch {} }
      else if (m.url) { const a = el('a', 'Lihat video'); a.href = m.url; a.target = '_blank'; a.rel = 'noopener noreferrer'; c.append(a); }
    c.append(el('p', p.description), el('p', p.price == null ? 'Harga belum ditetapkan' : 'Rp' + Number(p.price).toLocaleString('id-ID')));
    for (const s of p.specs) c.append(el('p', `${s.label}: ${s.value} ${s.unit}`));
    grid.append(c);
  }
  host.append(grid);
}
addEventListener('hashchange', () => { cache = null; show(); });
show();
