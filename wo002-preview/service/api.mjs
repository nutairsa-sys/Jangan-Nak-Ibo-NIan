// Klien konsumen tanpa pustaka pihak ketiga. Seluruh hak akses ditegakkan server (RLS & fungsi), bukan di sini.
const cfg = window.JNI_BACKEND_CONFIG || {};
const base = String(cfg.supabaseUrl || '').replace(/\/$/, ''), key = cfg.supabaseAnonKey || '';
export const configured = !!(base && key);
export const includeTest = new URLSearchParams(location.search).get('uji') === '1';
const STORE = 'cs-session';
let session = null;
try { session = JSON.parse(sessionStorage.getItem(STORE)); } catch {}
const keep = s => { session = s; try { s ? sessionStorage.setItem(STORE, JSON.stringify(s)) : sessionStorage.removeItem(STORE); } catch {} dispatchEvent(new Event('cs-session')); };
export const current = () => session;
const toSession = d => ({ token: d.access_token, refresh: d.refresh_token || '', uid: d.user?.id || '', email: d.user?.email || '', until: Date.now() + (d.expires_in || 3600) * 1000 });
// Pesan server autentikasi yang umum diubah ke bahasa utama; versi English tersedia lewat kamus antarmuka.
const AUTH = [[/invalid login credentials/i, 'Email atau kata sandi salah.'], [/email not confirmed/i, 'Email belum diverifikasi.'], [/token has expired|otp.*(expired|invalid)/i, 'Kode tidak sah atau sudah kedaluwarsa.'],
  [/should be different/i, 'Kata sandi baru harus berbeda dari yang lama.'], [/password should be/i, 'Kata sandi belum memenuhi syarat server.']];
const explain = (status, message) => status === 429 && !/^Terlalu/.test(message) ? 'Terlalu banyak percobaan. Tunggu beberapa saat lalu coba lagi.' : AUTH.find(([r]) => r.test(message))?.[1] || message;
async function raw(path, { method = 'GET', body, headers = {}, file, token } = {}) {
  const h = { apikey: key, ...headers };
  if (token) h.Authorization = 'Bearer ' + token;
  if (file) body = file; else if (body !== undefined) { h['Content-Type'] = 'application/json'; body = JSON.stringify(body); }
  const res = await fetch(base + path, { method, headers: h, body });
  const text = await res.text(); let data = null; try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!res.ok) { const e = new Error(res.status === 404 && /\/rpc\/cs_|\/cs_/.test(path) ? 'Layanan konsumen belum dipasang pada server.' : explain(res.status, String(data?.message || data?.error_description || data?.msg || data?.error || 'HTTP ' + res.status))); e.status = res.status; throw e; }
  return data;
}
// Hanya media katalog yang memang publik memakai masa tautan ini; berkas privat selalu 60 detik.
export const PUBLIC_MEDIA_TTL = 600;
async function fresh() {
  if (!session || Date.now() < session.until - 60000) return;
  if (!session.refresh) return;
  try { keep(toSession(await raw('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: { refresh_token: session.refresh } }))); }
  catch (e) { if (e.status >= 400 && e.status < 500) keep(null); }
}
export const SESSION_ENDED = 'Sesi berakhir. Silakan masuk lagi.';
const ended = () => { keep(null); dispatchEvent(new Event('cs-expired')); return Object.assign(new Error(SESSION_ENDED), { status: 401 }); };
async function call(path, opt = {}) {
  const had = !!session;
  await fresh();
  if (had && !session) throw ended();   // penyegaran ditolak server: jangan lanjutkan permintaan tanpa sesi
  try { return await raw(path, { ...opt, token: session?.token }); }
  catch (e) { if (e.status === 401 && session) throw ended(); throw e; }
}
export const rpc = (fn, args = {}) => call('/rest/v1/rpc/' + fn, { method: 'POST', body: args });
export const rpcPublic = (fn, args = {}) => raw('/rest/v1/rpc/' + fn, { method: 'POST', body: args });
// ── Akun ──
export async function login(email, password) {
  keep(null);
  keep(toSession(await raw('/auth/v1/token?grant_type=password', { method: 'POST', body: { email, password } })));
  let member = false;
  try { member = (await rpc('cs_is_member')) === true; } catch (e) { await logout().catch(() => {}); throw e; }
  if (!member) { await logout().catch(() => {}); throw new Error('Akun ini belum terdaftar sebagai akun konsumen, belum diverifikasi, atau dinonaktifkan.'); }
  await rpc('cs_note_session', { p_action: 'masuk' }).catch(() => {});
}
// Lokal hanya mengakhiri sesi perangkat ini; global mengakhiri seluruh sesi akun. 403 = sesi memang sudah berakhir di server.
export async function logout(everywhere = false) {
  let unconfirmed = false;
  if (session) {
    await rpc('cs_note_session', { p_action: everywhere ? 'keluar dari semua perangkat' : 'keluar' }).catch(() => {});
    try { await call('/auth/v1/logout?scope=' + (everywhere ? 'global' : 'local'), { method: 'POST' }); } catch (e) { unconfirmed = e.status !== 403; }
  }
  keep(null);
  if (unconfirmed) throw new Error(everywhere ? 'Keluar di perangkat ini, tetapi server tidak mengonfirmasi keluar dari semua perangkat.' : 'Keluar di perangkat ini, tetapi server tidak mengonfirmasi sesi sudah diakhiri.');
}
// Sesi yang diakhiri dari perangkat lain tetap dijawab 200 kosong oleh REST, jadi tanyakan langsung ke server autentikasi.
export async function verifySession() {
  if (!session) return true;
  try { await call('/auth/v1/user'); return true; }
  catch (e) { if (e.status === 403) ended(); return !!session; }
}
const back = () => encodeURIComponent(location.origin + location.pathname + location.search);
export const recover = email => raw('/auth/v1/recover?redirect_to=' + back(), { method: 'POST', body: { email } });
export const resend = email => raw('/auth/v1/resend', { method: 'POST', body: { type: 'signup', email } });
export const verifyCode = (email, token) => raw('/auth/v1/verify', { method: 'POST', body: { type: 'signup', email, token } });
// Tautan email mengembalikan token pada fragmen URL. Token dipindahkan ke sesi lalu dihapus dari alamat.
export async function consumeEmailLink() {
  if (!/^#(access_token|error)=/.test(location.hash)) return null;
  const q = new URLSearchParams(location.hash.slice(1));
  if (q.get('error')) { history.replaceState(null, '', location.pathname + location.search + '#/login'); return { error: q.get('error_description') || 'Tautan email tidak berlaku.' }; }
  const type = q.get('type') || '', token = q.get('access_token');
  history.replaceState(null, '', location.pathname + location.search + (type === 'recovery' ? '#/reset' : '#/login'));
  try { const user = await raw('/auth/v1/user', { token }); keep({ token, refresh: q.get('refresh_token') || '', uid: user.id, email: user.email, until: Date.now() + Number(q.get('expires_in') || 3600) * 1000 }); return { type }; }
  catch { return { error: 'Tautan email tidak berlaku atau sudah kedaluwarsa.' }; }
}
export async function setPassword(password) { await call('/auth/v1/user', { method: 'PUT', body: { password } }); await rpc('cs_note_session', { p_action: 'kata sandi diganti' }).catch(() => {}); }
// ── Data ──
export const catalog = () => raw('/rest/v1/rpc/mo_public_catalog', { method: 'POST', body: { p_include_test: includeTest } });
export const parameters = slug => raw('/rest/v1/rpc/cs_public_parameters', { method: 'POST', body: { p_slug: slug } });
export const list = (t, query = 'order=id.desc') => call(`/rest/v1/${t}?select=*&${query}`);
const one = rows => { if (!rows?.length) throw new Error('Tidak ada data yang berubah (ditolak atau tidak ditemukan).'); return rows[0]; };
const rep = { Prefer: 'return=representation' };
export const insert = async (t, row) => one(await call(`/rest/v1/${t}`, { method: 'POST', body: row, headers: rep }));
export const upsert = async (t, row, conflict) => one(await call(`/rest/v1/${t}?on_conflict=${conflict}`, { method: 'POST', body: row, headers: { Prefer: 'resolution=merge-duplicates,return=representation' } }));
export const update = async (t, id, row) => one(await call(`/rest/v1/${t}?id=eq.${Number(id)}`, { method: 'PATCH', body: row, headers: rep }));
export const remove = async (t, id) => one(await call(`/rest/v1/${t}?id=eq.${Number(id)}`, { method: 'DELETE', headers: rep }));
const enc = p => p.split('/').map(encodeURIComponent).join('/');
export const upload = (bucket, path, file) => call(`/storage/v1/object/${bucket}/${enc(path)}`, { method: 'POST', file, headers: { 'Content-Type': file.type || 'application/octet-stream', 'cache-control': 'no-store' } });
export async function signed(bucket, path, expiresIn = 60) { const d = await call(`/storage/v1/object/sign/${bucket}/${enc(path)}`, { method: 'POST', body: { expiresIn } }); return base + '/storage/v1' + d.signedURL; }
