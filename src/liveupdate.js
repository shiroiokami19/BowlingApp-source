// Mises à jour des fichiers web de l'appli Android (sans recompiler l'APK).
import { Capacitor, registerPlugin } from '@capacitor/core';
import { Filesystem, Directory } from '@capacitor/filesystem';

/* global __APP_BUILD__, __UPDATE_BASE__ */
const WebView = registerPlugin('WebView');
const BASE = String(typeof __UPDATE_BASE__ !== 'undefined' ? __UPDATE_BASE__ : '').replace(/\/+$/, '');
const BUILD = typeof __APP_BUILD__ !== 'undefined' ? __APP_BUILD__ : 0;
const K = { pending: 'bowling_live_pending', bad: 'bowling_live_bad', fails: 'bowling_live_fails', ready: 'bowling_live_ready' };

const getJson = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const getArr = (k) => { const v = getJson(k, []); return Array.isArray(v) ? v : []; };
const setJson = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* ignore */ } };

// Niveau de l'enveloppe native : à augmenter ici ET dans scripts/make-bundle.cjs si un plugin natif est ajouté
export const shellLevel = () => {
  const has = (name) => Capacitor.isPluginAvailable(name);
  // Niveau 3 : photo de la feuille + lecture OCR (plugins Camera et SheetOcr)
  if (has('Camera') && has('SheetOcr')) return 3;
  if (has('Filesystem') && has('Share')) return 2;
  return 1;
};

async function sha256Of(b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((x) => x.toString(16).padStart(2, '0')).join('');
}

async function exists(path) {
  try { await Filesystem.stat({ path, directory: Directory.Data }); return true; } catch { return false; }
}

// Le plugin Android ignore "recursive" dans downloadFile : on crée les dossiers nous-mêmes.
async function mkdirp(path) {
  try { await Filesystem.mkdir({ path, directory: Directory.Data, recursive: true }); } catch { /* existe déjà */ }
}

export async function checkAndDownload(report) {
  if (!BASE) { report({ state: 'off' }); return; }
  report({ state: 'checking' });
  const res = await fetch(`${BASE}/bundle.json?t=${Date.now()}`);
  if (!res.ok) throw new Error(`serveur de mise à jour : ${res.status}`);
  const m = await res.json();
  if (!m || !Array.isArray(m.files) || !m.files.some((f) => f.path === 'index.html')) throw new Error('mise à jour invalide');
  if (!(m.build > BUILD) || getArr(K.bad).includes(m.build)) { report({ state: 'uptodate' }); return; }
  if ((m.minShell || 1) > shellLevel()) { report({ state: 'needsFull', url: m.fullUrl || '' }); return; }

  const dir = `web/${m.build}`;
  if (await exists(`${dir}/index.html`)) {
    setJson(K.ready, { build: m.build });
    report({ state: 'ready', build: m.build, version: m.version });
    return;
  }
  const tmp = `web/tmp-${m.build}`;
  try { await Filesystem.rmdir({ path: tmp, directory: Directory.Data, recursive: true }); } catch { /* absent */ }
  await mkdirp(tmp);
  let done = 0;
  const madeDirs = new Set();
  for (const f of m.files) {
    if (/(^|\/)\.\.(\/|$)/.test(f.path) || f.path.startsWith('/')) throw new Error('chemin invalide');
    const target = `${tmp}/${f.path}`;
    const parent = target.slice(0, target.lastIndexOf('/'));
    if (!madeDirs.has(parent)) {
      madeDirs.add(parent);
      await mkdirp(parent);
    }
    await Filesystem.downloadFile({ url: `${BASE}/${f.asset}`, path: target, directory: Directory.Data, recursive: true });
    const got = await Filesystem.readFile({ path: target, directory: Directory.Data });
    if ((await sha256Of(got.data)) !== f.sha256) throw new Error(`fichier corrompu : ${f.path}`);
    report({ state: 'downloading', percent: Math.round((++done / m.files.length) * 100), build: m.build, version: m.version });
  }
  try { await Filesystem.rmdir({ path: dir, directory: Directory.Data, recursive: true }); } catch { /* absent */ }
  await Filesystem.rename({ from: tmp, to: dir, directory: Directory.Data, toDirectory: Directory.Data });
  setJson(K.ready, { build: m.build });
  report({ state: 'ready', build: m.build, version: m.version });
}

// Bascule vers la nouvelle version (l'appli se recharge). Elle ne devient définitive qu'après avoir bien démarré.
export async function apply(build) {
  const { uri } = await Filesystem.getUri({ path: `web/${build}`, directory: Directory.Data });
  localStorage.setItem(K.pending, String(build));
  await WebView.setServerBasePath({ path: uri.replace(/^file:\/\//, '') });
}

async function cleanup() {
  try {
    const keep = new Set([String(BUILD), String((getJson(K.ready, {}) || {}).build)]);
    const { files } = await Filesystem.readdir({ path: 'web', directory: Directory.Data });
    for (const f of files) {
      if (!keep.has(f.name)) await Filesystem.rmdir({ path: `web/${f.name}`, directory: Directory.Data, recursive: true }).catch(() => {});
    }
  } catch { /* pas de dossier web */ }
}

// Si une mise à jour a déjà été téléchargée (et que l'utilisateur ne l'a pas appliquée), on l'applique au lancement
async function autoApplyIfReady() {
  const ready = getJson(K.ready, null);
  if (!ready || !(ready.build > BUILD) || getArr(K.bad).includes(ready.build)) return false;
  if (!(await exists(`web/${ready.build}/index.html`))) return false;
  await apply(ready.build);
  return true;
}

// À appeler au démarrage de l'appli
export async function bootCheck() {
  if (!Capacitor.isNativePlatform()) return;
  const pending = localStorage.getItem(K.pending);
  if (!pending) {
    try { if (await autoApplyIfReady()) return; } catch { /* on continue avec la version actuelle */ }
    cleanup();
    return;
  }
  if (String(BUILD) === pending) {
    let failed = false;
    window.addEventListener('error', () => { failed = true; });
    setTimeout(async () => {
      const root = document.getElementById('root');
      if (failed || !root || !root.children.length) return; // pas validée : un redémarrage ramène la version précédente
      try { await WebView.persistServerBasePath(); } catch { /* ignore */ }
      localStorage.removeItem(K.pending);
      cleanup();
    }, 4000);
  } else {
    // On a redémarré sur une autre version : la nouvelle n'a pas démarré correctement
    const raw = getJson(K.fails, {});
    const fails = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    fails[pending] = (fails[pending] || 0) + 1;
    setJson(K.fails, fails);
    if (fails[pending] >= 2) setJson(K.bad, [...getArr(K.bad), Number(pending)]);
    localStorage.removeItem(K.pending);
  }
}
