// Lapisan layanan konsumen (WO-004). Berjalan setelah app.mjs; tampilan yang sudah disetujui tidak diganti.
import { pageRegistry } from '../registry.mjs';
import * as api from './api.mjs';
import { h, go, empty } from './ui.mjs';
import { plazaDesk, storeDesk } from './shop.mjs';
import { grid, productPage, bookstore } from './catalog.mjs';
import { accountPage, flash } from './account.mjs';
import { chamberPage } from './chamber.mjs';
const app = document.querySelector('#app');
let turn = 0;
const nav = () => { const a = document.querySelector('.top nav a[data-account], .top nav a[href="#/login"]'); if (!a) return; a.dataset.account = '1'; const on = !!api.current(); a.textContent = on ? 'Ruang Pribadi' : 'Masuk'; a.setAttribute('href', on ? '#/chamber' : '#/login'); };
async function show({ keepScroll } = {}) {
  const mine = ++turn, path = location.hash.slice(1) || '/', stale = () => mine !== turn;
  nav();
  if (!api.configured) return;
  const replace = node => { if (stale()) return; app.replaceChildren(...[node].flat()); if (!keepScroll) scrollTo(0, 0); };
  const fail = e => replace(h('section', { class: 'panel' }, h('h1', {}, 'Layanan belum dapat dimuat'), h('p', {}, e.message), go('#/world', 'Kembali')));
  let m;
  try {
    if (/^\/(login|register|verify|forgot|reset)$/.test(path)) replace(accountPage(path.slice(1)));
    else if ((m = path.match(/^\/chamber(?:\/([a-z]+))?$/)) || path === '/module/41' || path === '/permintaan') {
      const tab = path === '/permintaan' ? 'layanan' : m?.[1] || 'profil';
      replace(await chamberPage(tab, () => stale() ? null : show({ keepScroll: true })));
    } else if ((m = path.match(/^\/produk\/([a-z0-9-]+)$/))) { replace(h('p', {}, 'Memuat…')); replace(await productPage(m[1])); }
    else if (path === '/bookstore') replace(await bookstore());
    else if (path === '/plaza') {
      const items = await api.catalog().catch(() => []); if (stale()) return;
      app.querySelector('.plaza-center img')?.classList.add('svc-alive');
      app.append(plazaDesk(items, pageRegistry));
    } else if ((m = path.match(/^\/module\/(\d{2})$/))) {
      const p = pageRegistry.find(x => x.id === Number(m[1])); if (p?.group !== 'Pertokoan & divisi') return;
      const items = (await api.catalog().catch(() => [])).filter(x => x.division === p.name); if (stale()) return;
      const host = app.querySelector('section'); if (!host) return;
      if (items.length) { const note = host.querySelector('.notice'); if (note) note.textContent = 'Katalog pratinjau. Pembelian belum aktif.'; const g = await grid(items); if (stale()) return; host.append(g); }
      app.append(storeDesk(p.name, items));
    }
  } catch (e) { fail(e); }
}
addEventListener('hashchange', () => show());
addEventListener('cs-session', nav);
const link = await api.consumeEmailLink();
if (link) { if (link.error) flash(link.error, true); dispatchEvent(new HashChangeEvent('hashchange')); } else show();
// Lingkungan: bagian hari mengikuti jam setempat dan diperbarui bila halaman dibiarkan terbuka.
setInterval(() => { const n = new Date().getHours(); document.documentElement.dataset.daypart = n >= 5 && n < 10 ? 'morning' : n >= 10 && n < 16 ? 'day' : n >= 16 && n < 19 ? 'evening' : 'night'; }, 300000);
