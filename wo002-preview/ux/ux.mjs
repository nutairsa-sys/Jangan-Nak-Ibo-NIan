import * as prefs from './prefs.mjs';
import * as env from './env.mjs';
import * as sound from './sound.mjs';
import * as settings from './settings.mjs';
import * as i18n from './i18n.mjs';
// Tombol "Mode ringan" lama dan pengaturan baru memakai satu sumber preferensi.
document.querySelector('#light').addEventListener('click', () => prefs.set('lite', !prefs.get('lite')));
settings.start(); env.start(); sound.start(); i18n.start();
window.__ux = Object.freeze({ sound: sound.status, missing: i18n.missingList });
