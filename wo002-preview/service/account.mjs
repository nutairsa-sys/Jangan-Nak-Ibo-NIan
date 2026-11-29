// Halaman akun: memakai tata letak Gerbang & autentikasi yang sudah disetujui.
import * as api from './api.mjs';
import { h, go, form, say, status } from './ui.mjs';
const need = (cond, text) => { if (!cond) throw new Error(text); };
let notice = null; export const flash = (text, error) => { notice = { text, error }; };
export function accountPage(key) {
  const page = {
    login: ['Login Akun', 'Masuk ke NUTAIRSA'], register: ['Pendaftaran Akun', 'Pendaftaran publik belum dibuka.'], verify: ['Verifikasi Akun', 'Verifikasi email akun yang sudah didaftarkan pengelola.'],
    forgot: ['Lupa Kata Sandi', 'Tautan pengaturan ulang dikirim ke email akun.'], reset: ['Atur Ulang Kata Sandi', 'Buat kata sandi baru.']
  }[key];
  let body;
  const email = { name: 'email', label: 'Alamat email', type: 'email', required: true, autocomplete: 'username', maxlength: 200 };
  if (key === 'login') body = api.current() ? [h('p', {}, 'Anda sudah masuk sebagai ' + api.current().email + '.'), go('#/chamber', 'Buka Ruang Pribadi', 'button')] :
    form([email, { name: 'password', label: 'Kata sandi', type: 'password', required: true, autocomplete: 'current-password' }], 'MASUK', async v => { await api.login(v.email, v.password); location.hash = '#/chamber'; }, { ok: '', id: 'login' });
  if (key === 'register') body = h('p', { class: 'notice' }, 'Akun hanya dibuat oleh pengelola NUTAIRSA (pendaftaran internal). Hubungi pengelola bila Anda diundang sebagai pengguna uji.');
  if (key === 'verify') {
    const f = form([email, { name: 'code', label: 'Kode verifikasi dari email', autocomplete: 'one-time-code', maxlength: 12, required: true }], 'VERIFIKASI', async v => { await api.verifyCode(v.email, v.code); flash('Email terverifikasi. Silakan masuk.'); location.hash = '#/login'; }, { ok: '', id: 'verify' });
    const again = form([{ ...email, name: 'email' }], 'KIRIM ULANG EMAIL VERIFIKASI', v => api.resend(v.email), { ok: 'Bila alamat itu terdaftar dan belum terverifikasi, email dikirim.', id: 'resend' });
    body = [f, h('p', {}, 'Email berisi tautan? Cukup buka tautannya.'), again];
  }
  if (key === 'forgot') body = form([email], 'KIRIM TAUTAN RESET', v => api.recover(v.email), { ok: 'Bila alamat itu terdaftar, email pengaturan ulang dikirim.', id: 'forgot' });
  if (key === 'reset') body = !api.current() ? [h('p', { class: 'notice' }, 'Halaman ini dibuka dari tautan email pengaturan ulang, atau setelah Anda masuk.'), go('#/forgot', 'Minta tautan')] :
    form([{ name: 'a', label: 'Kata sandi baru (minimal 8 karakter)', type: 'password', required: true, autocomplete: 'new-password' }, { name: 'b', label: 'Konfirmasi kata sandi baru', type: 'password', required: true, autocomplete: 'new-password' }], 'SIMPAN KATA SANDI', async (v, el) => { need(v.a.length >= 8, 'Kata sandi minimal 8 karakter.'); need(v.a === v.b, 'Konfirmasi kata sandi belum sama.'); await api.setPassword(v.a); el.reset(); }, { ok: 'Kata sandi diperbarui.', id: 'reset' });
  const note = status(); if (notice) { say(note, notice.text, notice.error); notice = null; }
  return [h('div', { class: 'auth-brand' }, h('div', { class: 'owl-mark' }, '◈'), h('strong', {}, 'NUTAIRSA'), h('span', {}, 'Digital Engineering Realm'), h('small', {}, 'Dunia Digital Konstruksi dan Engineering')),
    h('section', { class: 'auth-layout' }, h('aside', { class: 'auth-art' }, h('img', { src: './r3-greeter.webp', alt: 'Karakter penyambut' }), h('img', { class: 'auth-irsa', src: './irsa-master-baru.png', alt: 'IRSA' }), h('p', {}, 'IRSA · Insinyur Sak Anane')),
      h('div', { class: 'form-wrap panel royal-frame' }, h('div', { class: 'ornament' }, '❖ ───── ✦ ───── ❖'), h('h1', {}, page[0]), h('p', { class: 'muted' }, page[1]), h('p', { class: 'demo-label' }, 'PRATINJAU PENGEMBANGAN · HANYA AKUN UJI'), note, body,
        h('p', { class: 'auth-links' }, go('#/login', 'Masuk', ''), ' · ', go('#/register', 'Daftar', ''), ' · ', go('#/forgot', 'Lupa kata sandi', ''), ' · ', go('#/verify', 'Verifikasi', ''))))];
}
