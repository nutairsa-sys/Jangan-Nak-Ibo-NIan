// Suara dibuat langsung oleh peramban (Web Audio), tanpa berkas rekaman pihak lain.
// Mati secara bawaan; hanya berbunyi setelah pengunjung menyalakannya.
import * as prefs from './prefs.mjs';
import * as env from './env.mjs';
let ctx = null, master = null, pad = null, rain = null;
export const status = () => ({ created: !!ctx, state: ctx?.state || 'none', gain: master?.gain.value ?? 0, rain: !!rain });
function build() {
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return false;
  ctx = new AC(); master = ctx.createGain(); master.gain.value = 0; master.connect(ctx.destination);
  pad = ctx.createGain(); pad.gain.value = 0.05; pad.connect(master);
  for (const f of [196, 246.94, 293.66]) { const o = ctx.createOscillator(), g = ctx.createGain(), l = ctx.createOscillator(), lg = ctx.createGain(); o.type = 'sine'; o.frequency.value = f; g.gain.value = 0.25; l.frequency.value = 0.05 + f / 5000; lg.gain.value = 0.18; l.connect(lg).connect(g.gain); o.connect(g).connect(pad); o.start(); l.start(); }
  return true;
}
function rainNoise(on) {
  if (on && !rain) {
    const len = ctx.sampleRate * 2, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); src.buffer = buf; src.loop = true; f.type = 'lowpass'; f.frequency.value = 1400; g.gain.value = 0.07; src.connect(f).connect(g).connect(master); src.start(); rain = src;
  } else if (!on && rain) { rain.stop(); rain = null; }
}
export function sync() {
  const on = prefs.get('sound') && !document.hidden;
  if (on && !ctx && !build()) return;
  if (!ctx) return;
  if (on) { ctx.resume(); rainNoise(['rain', 'lightning'].includes(env.state().kind)); master.gain.setTargetAtTime(prefs.get('volume') / 100, ctx.currentTime, 0.2); }
  else { master.gain.setTargetAtTime(0, ctx.currentTime, 0.05); setTimeout(() => { if (!prefs.get('sound') || document.hidden) ctx.suspend(); }, 250); }
}
function chime() {
  if (!ctx || !prefs.get('sound')) return;
  const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime; o.type = 'triangle'; o.frequency.setValueAtTime(880, t); o.frequency.exponentialRampToValueAtTime(1320, t + 0.09); g.gain.setValueAtTime(0.12, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.25); o.connect(g).connect(master); o.start(t); o.stop(t + 0.26);
}
export function start() {
  // Bila pengunjung pernah menyalakan suara, tetap menunggu sentuhan pertama.
  addEventListener('pointerdown', () => { if (prefs.get('sound') && (!ctx || ctx.state !== 'running')) sync(); });
  addEventListener('click', e => { if (e.target.closest?.('a.button,button')) chime(); });
  addEventListener('prefs', e => { if (['sound', 'volume', 'weather'].includes(e.detail)) sync(); });
  document.addEventListener('visibilitychange', () => ctx && sync());
}
