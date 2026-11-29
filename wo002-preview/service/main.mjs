// Lapisan layanan konsumen (WO-004). Berjalan setelah app.mjs; tampilan yang sudah disetujui tidak diganti.
import { pageRegistry } from '../registry.mjs';
import * as api from './api.mjs';
import { h, go, empty } from './ui.mjs';
import { plazaDesk, storeDesk } from './shop.mjs';
import { grid, productPage, mediaNode } from './catalog.mjs';
import { aboutPage, bookstorePage, shopSections, interiorReview, gateSponsors, content } from '../ux/pages.mjs';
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
    else if (path === '/bookstore') replace(await bookstorePage());
    else if (path === '/module/13') replace(await aboutPage());
    else if (path === '/tinjau-interior') replace(interiorReview());
    else if (path === '/') await gateSponsors(app, stale);
    else if (path === '/plaza') {
      const items = await api.catalog().catch(() => []); if (stale()) return;
      app.querySelector('.plaza-center img')?.classList.add('svc-alive');
      const [profile] = api.current() ? await api.list('cs_profiles', 'user_id=eq.' + encodeURIComponent(api.current().uid)).catch(() => []) : [];
      if (stale()) return;
      app.append(plazaDesk(items, pageRegistry, profile || null));
    } else if ((m = path.match(/^\/module\/(\d{2})$/))) {
      const p = pageRegistry.find(x => x.id === Number(m[1])); if (p?.group !== 'Pertokoan & divisi') return;
      const items = (await api.catalog().catch(() => [])).filter(x => x.division === p.name); if (stale()) return;
      const host = app.querySelector('section'); if (!host) return;
      const gallery = await Promise.all(items.flatMap(x => x.media.filter(m => m.kind !== 'document').map(m => mediaNode(m, x)))); const info = (await content())['layanan_' + p.id]; if (stale()) return;
      const parts = shopSections(p, items, gallery, info);
      const note = host.querySelector('.notice'); if (note) note.textContent = items.length ? 'Katalog pratinjau. Pembelian belum aktif.' : 'Coming Soon. Toko sedang disiapkan.';
      if (items.length) { const g = await grid(items); if (stale()) return; parts.shelf.append(g); }
      host.classList.add('shop'); host.classList.remove('form-wrap');
      host.querySelector('h1').after(...[parts.window, parts.nav].filter(Boolean));
      host.append(parts.shelf, parts.more);
      app.append(storeDesk(p.name, items));
    }
  } catch (e) { fail(e); }
}
addEventListener('hashchange', () => show());
addEventListener('cs-session', nav);
// Sesi ditolak server saat membuka halaman pribadi: kembali ke halaman masuk dengan penjelasan.
addEventListener('cs-expired', () => { if (/^#\/(chamber|reset|permintaan|module\/41)/.test(location.hash)) { flash(api.SESSION_ENDED, true); location.hash = '#/login'; } });
const link = await api.consumeEmailLink();
if (link) { if (link.error) flash(link.error, true); dispatchEvent(new HashChangeEvent('hashchange')); } else show();
