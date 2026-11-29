// Lingkungan: bagian hari mengikuti jam perangkat; cuaca hanya tampil bila benar-benar diketahui,
// atau sebagai pratinjau yang diberi label jelas. Tidak pernah mengarang cuaca "aktual".
import * as prefs from './prefs.mjs';
// Penyedia cuaca aktual DINONAKTIFKAN sampai Founder menyetujui ketentuan penyedia.
// Isi 'met-norway' untuk mengaktifkan (data CC BY 4.0, wajib atribusi).
export const PROVIDER = window.NUTAIRSA_WEATHER_PROVIDER || null;
export const DAYPARTS = { morning: 'Pagi', day: 'Siang', evening: 'Sore', night: 'Malam' };
export const WEATHER = { clear: 'Cerah', cloudy: 'Berawan', overcast: 'Mendung', rain: 'Hujan', fog: 'Berkabut', lightning: 'Hujan petir' };
export const daypartOf = h => h >= 5 && h < 10 ? 'morning' : h >= 10 && h < 16 ? 'day' : h >= 16 && h < 19 ? 'evening' : 'night';
export function fromSymbol(code) {
  const c = String(code || '');
  if (/thunder/.test(c)) return 'lightning';
  if (/rain|sleet|snow|drizzle/.test(c)) return 'rain';
  if (/fog/.test(c)) return 'fog';
  if (/^cloudy/.test(c)) return 'overcast';
  if (/partlycloudy|fair/.test(c)) return 'cloudy';
  if (/clearsky/.test(c)) return 'clear';
  return null;
}
let actual = null; // {state, at} | {error}
export const state = () => {
  const mode = prefs.get('weather');
  if (WEATHER[mode]) return { kind: mode, source: 'preview' };
  if (mode === 'actual' && PROVIDER && actual?.state) return { kind: actual.state, source: 'actual', at: actual.at };
  return { kind: null, source: mode === 'actual' ? 'unavailable' : 'off', reason: !PROVIDER ? 'provider' : actual?.error || 'pending' };
};
const CACHE = 'nutairsa-weather', MAX_AGE = 3 * 3600e3;
export async function refreshActual() {
  if (!PROVIDER || prefs.get('weather') !== 'actual') return;
  try { const c = JSON.parse(sessionStorage.getItem(CACHE)); if (c && Date.now() - c.at < MAX_AGE) { actual = c; return paint(); } } catch {}
  try {
    const pos = await new Promise((ok, no) => navigator.geolocation ? navigator.geolocation.getCurrentPosition(ok, no, { timeout: 10000, maximumAge: 3600e3 }) : no(new Error('geolocation')));
    // Koordinat dibulatkan 2 desimal (sekitar 1 km) sebelum dikirim.
    const url = `https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${pos.coords.latitude.toFixed(2)}&lon=${pos.coords.longitude.toFixed(2)}`;
    const r = await fetch(url); if (!r.ok) throw new Error('http');
    const d = await r.json(), now = d.properties.timeseries[0].data;
    const kind = fromSymbol(now.next_1_hours?.summary.symbol_code || now.next_6_hours?.summary.symbol_code);
    if (!kind) throw new Error('data');
    actual = { state: kind, at: Date.now() }; try { sessionStorage.setItem(CACHE, JSON.stringify(actual)); } catch {}
  } catch (e) { actual = { error: e?.code === 1 ? 'denied' : 'failed' }; }
  paint();
}
export function statusText(now = new Date()) {
  const w = state(), time = now.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }).replace('.', ':');
  const part = DAYPARTS[daypartOf(now.getHours())];
  const sky = w.source === 'actual' ? `Cuaca: ${WEATHER[w.kind]} · sumber MET Norway (CC BY 4.0)`
    : w.source === 'preview' ? `Pratinjau suasana: ${WEATHER[w.kind]} (bukan cuaca sebenarnya)`
    : w.source === 'unavailable' ? (w.reason === 'denied' ? 'Cuaca tidak diketahui: izin lokasi ditolak' : 'Cuaca tidak diketahui') : 'Cuaca tidak ditampilkan';
  return { time, part, sky };
}
// Efek ditempel pada area luar ruang / jendela yang sudah ada pada desain.
const HOSTS = '.gate-new, .plaza-stage, .world-hero, .shop-window';
export function paint() {
  const root = document.documentElement, now = new Date(), part = daypartOf(now.getHours()), w = state();
  if (root.dataset.daypart !== part) root.dataset.daypart = part;
  root.dataset.weather = w.kind || 'none';
  for (const host of document.querySelectorAll(HOSTS)) {
    host.classList.add('env-host');
    let layer = host.querySelector(':scope > .env-layer');
    if (!layer) {
      layer = document.createElement('div'); layer.className = 'env-layer'; layer.setAttribute('aria-hidden', 'true');
      for (const n of ['env-tint', 'env-clouds', 'env-fog', 'env-rain', 'env-flash']) { const d = document.createElement('div'); d.className = n; layer.append(d); }
      host.prepend(layer);
    }
  }
  const main = document.querySelector('#app'); if (!main) return;
  let chip = document.querySelector('#env-status');
  const wanted = !!document.querySelector(HOSTS);
  if (!wanted) { chip?.remove(); return; }
  if (!chip) { chip = document.createElement('p'); chip.id = 'env-status'; chip.setAttribute('role', 'status'); (document.querySelector('.top') || document.body).append(chip); }
  const t = statusText(now), html = [t.part, t.time, t.sky];
  if (chip.dataset.v !== html.join('|')) { chip.dataset.v = html.join('|'); chip.replaceChildren(...html.map(x => { const s = document.createElement('span'); s.textContent = x; return s; })); }
}
export function start() {
  let queued = false;
  const soon = () => { if (queued) return; queued = true; queueMicrotask(() => { queued = false; paint(); }); };
  new MutationObserver(soon).observe(document.querySelector('#app'), { childList: true });
  addEventListener('prefs', e => { if (e.detail === 'weather') refreshActual(); paint(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { paint(); refreshActual(); } });
  setInterval(() => { paint(); refreshActual(); }, 30000);
  paint(); refreshActual();
}
