// Bahasa Indonesia adalah sumber. English diterapkan pada teks antarmuka yang sedang tampil;
// data produk, teks buatan pengelola, dan tulisan pengunjung (translate="no") tidak diubah.
import * as prefs from './prefs.mjs';
import { EXACT, PATTERNS, SAME } from './dict.mjs';
const ATTRS = ['placeholder', 'aria-label', 'alt', 'title'];
const original = new WeakMap(), missing = new Set();
export const lang = () => prefs.get('lang');
function en(text) {
  if (Object.hasOwn(EXACT, text)) return EXACT[text];
  if (!/[A-Za-z]{2}/.test(text) || SAME.test(text)) return text;
  for (const [re, make] of PATTERNS) { const m = text.match(re); if (m) return make(m, part); }
  for (const sep of [' · ', ' | ']) if (text.includes(sep)) return text.split(sep).map(part).join(sep);
  missing.add(text); return text;
}
const part = s => { const m = String(s).match(/^(\s*)([\s\S]*?)(\s*)$/); return m[2] ? m[1] + en(m[2].replace(/\s+/g, ' ')) + m[3] : s; };
export const t = s => lang() === 'en' ? part(s) : s;
const skip = el => !el || el.closest('[translate="no"], script, style, .svc-q');
function apply(node, key, read, write) {
  let store = original.get(node); if (!store) original.set(node, store = {});
  const now = read(), prev = store[key];
  // Bila isi diubah aplikasi sejak terakhir diterjemahkan, teks baru menjadi sumber.
  const source = prev && prev.shown === now ? prev.source : now;
  const shown = lang() === 'en' ? part(source) : source;
  store[key] = { source, shown }; if (shown !== now) write(shown);
}
function walk(root) {
  if (root.nodeType === 3) { if (!skip(root.parentElement)) apply(root, 'text', () => root.nodeValue, v => { root.nodeValue = v; }); return; }
  if (root.nodeType !== 1 || skip(root)) return;
  for (const a of ATTRS) if (root.hasAttribute(a)) apply(root, a, () => root.getAttribute(a), v => root.setAttribute(a, v));
  if (root.tagName !== 'TEXTAREA') for (const child of root.childNodes) walk(child);
}
let observer;
const watch = () => observer.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
function run(nodes) { observer.disconnect(); for (const n of nodes) if (n.isConnected) walk(n); watch(); }
export const missingList = () => [...missing];
export function start() {
  observer = new MutationObserver(list => { if (lang() !== 'en') return; const nodes = new Set(); for (const m of list) { if (m.type === 'childList') m.addedNodes.forEach(n => nodes.add(n)); else nodes.add(m.target); } run(nodes); });
  watch(); if (lang() === 'en') run([document.body]);
  addEventListener('prefs', e => { if (e.detail === 'lang') run([document.body]); });
}
