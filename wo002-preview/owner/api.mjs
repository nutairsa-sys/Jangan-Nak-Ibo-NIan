// Klien REST Supabase tanpa pustaka pihak ketiga. Keamanan ditegakkan di server (RLS), bukan di sini.
const cfg = window.JNI_BACKEND_CONFIG || {};
const base = String(cfg.supabaseUrl || '').replace(/\/$/, ''), key = cfg.supabaseAnonKey || '';
export const configured = !!(base && key);
const STORE = 'mo-session';
let session = null;
try { session = JSON.parse(sessionStorage.getItem(STORE)); } catch {}
const keep = s => { session = s; try { s ? sessionStorage.setItem(STORE, JSON.stringify(s)) : sessionStorage.removeItem(STORE); } catch {} };
export const currentEmail = () => session?.email || '';
export const hasSession = () => !!session;
export class AuthExpired extends Error {}
export const SESSION_ENDED = 'Sesi berakhir. Silakan masuk lagi.';
async function call(path, { method = 'GET', body, headers = {}, raw } = {}) {
  const h = { apikey: key, ...headers };
  if (session) h.Authorization = 'Bearer ' + session.token;
  if (body !== undefined && !raw) { h['Content-Type'] = 'application/json'; body = JSON.stringify(body); }
  const res = await fetch(base + path, { method, headers: h, body });
  const text = await res.text(); let data = null; try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (res.status === 401 && session) { keep(null); throw new AuthExpired(SESSION_ENDED); }
  if (!res.ok) throw Object.assign(new Error(data?.message || data?.error_description || data?.msg || data?.error || ('HTTP ' + res.status)), { status: res.status });
  return data;
}
export async function login(email, password) {
  keep(null);
  const d = await call('/auth/v1/token?grant_type=password', { method: 'POST', body: { email, password } });
  keep({ token: d.access_token, email: d.user?.email || email });
  if (!(await isOwner())) { await logout().catch(() => {}); throw new Error('Akun ini tidak memiliki hak Owner.'); }
}
export const isOwner = async () => (await call('/rest/v1/rpc/mo_is_owner', { method: 'POST', body: {} })) === true;
// Lokal hanya mengakhiri sesi perangkat ini; global mengakhiri seluruh sesi akun. 403 = sesi memang sudah berakhir di server.
export async function logout(everywhere = false) {
  let unconfirmed = false;
  if (session) try { await call('/auth/v1/logout?scope=' + (everywhere ? 'global' : 'local'), { method: 'POST' }); } catch (e) { unconfirmed = e.status !== 403; }
  keep(null);
  if (unconfirmed) throw new Error(everywhere ? 'Keluar di perangkat ini, tetapi server tidak mengonfirmasi keluar dari semua perangkat.' : 'Keluar di perangkat ini, tetapi server tidak mengonfirmasi sesi sudah diakhiri.');
}
// Sesi yang diakhiri dari perangkat lain tetap dijawab 200 kosong oleh REST, jadi tanyakan langsung ke server autentikasi.
export async function verifySession() {
  try { await call('/auth/v1/user'); return true; }
  catch (e) { if (e.status === 403) { keep(null); return false; } if (e instanceof AuthExpired) return false; throw e; }
}
const q = o => Object.entries(o || {}).map(([k, v]) => `&${k}=eq.${encodeURIComponent(v)}`).join('');
export const list = (t, filter, order = 'id.asc') => call(`/rest/v1/${t}?select=*&order=${order}${q(filter)}`);
const one = rows => { if (!rows?.length) throw new Error('Tidak ada data yang berubah (ditolak atau tidak ditemukan).'); return rows[0]; };
const rep = { Prefer: 'return=representation' };
export const insert = async (t, row) => one(await call(`/rest/v1/${t}`, { method: 'POST', body: row, headers: rep }));
export const update = async (t, filter, row) => one(await call(`/rest/v1/${t}?${q(filter).slice(1)}`, { method: 'PATCH', body: row, headers: rep }));
export const upsert = async (t, row, conflict) => one(await call(`/rest/v1/${t}?on_conflict=${conflict}`, { method: 'POST', body: row, headers: { Prefer: 'resolution=merge-duplicates,return=representation' } }));
export const remove = async (t, id) => one(await call(`/rest/v1/${t}?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE', headers: rep }));
export const removeWhere = async (t, filter) => one(await call(`/rest/v1/${t}?${q(filter).slice(1)}`, { method: 'DELETE', headers: rep }));
export const rpc = (fn, args = {}) => call('/rest/v1/rpc/' + fn, { method: 'POST', body: args });
const enc = p => p.split('/').map(encodeURIComponent).join('/');
export const upload = (bucket, path, file) => call(`/storage/v1/object/${bucket}/${enc(path)}`, { method: 'POST', body: file, raw: true, headers: { ...(bucket === 'mo-media' ? {} : { 'cache-control': 'no-store' }), 'Content-Type': file.type || 'application/octet-stream' } });
export const dropFile = (bucket, path) => call(`/storage/v1/object/${bucket}/${enc(path)}`, { method: 'DELETE' });
export async function signed(bucket, path) { const d = await call(`/storage/v1/object/sign/${bucket}/${enc(path)}`, { method: 'POST', body: { expiresIn: 60 } }); return base + '/storage/v1' + d.signedURL; }
