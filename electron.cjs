const { app, BrowserWindow, ipcMain, shell, Notification, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const SHELL = 2; // niveau de l'enveloppe native (voir MIN_SHELL dans scripts/make-bundle.cjs)

let win = null;
let running = { dir: '', build: 0, key: null }; // fichiers web actuellement affichés
let bootTimer = null;
let busy = false;
let notifiedBuild = 0;

// Nécessaire pour que les notifications Windows s'affichent (même identifiant que l'installeur)
if (process.platform === 'win32') app.setAppUserModelId('com.bowling.analytics.desktop');
// Dossier des données fixé explicitement : il ne dépend plus du nom du produit (les scores sont conservés d'une version à l'autre)
if (!process.env.BOWLING_TEST) app.setPath('userData', path.join(app.getPath('appData'), 'bowling-app'));

// ---------- Fichiers web : version intégrée + versions téléchargées ----------
const webDir = () => path.join(app.getPath('userData'), 'web');
const statePath = () => path.join(webDir(), 'state.json');
const readJson = (p, d) => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return d; } };
const toBuild = (v) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : null; };
// Un state.json abîmé ne doit jamais bloquer le démarrage : on normalise tous les champs.
const readState = () => {
  const raw = readJson(statePath(), {});
  const st = { current: null, next: null, pending: null, bad: [], fails: {}, ...(raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}) };
  st.current = toBuild(st.current);
  st.next = toBuild(st.next);
  st.pending = toBuild(st.pending);
  st.bad = Array.isArray(st.bad) ? st.bad.map(toBuild).filter(Boolean) : [];
  if (!st.fails || typeof st.fails !== 'object' || Array.isArray(st.fails)) st.fails = {};
  return st;
};
const writeState = (s) => {
  fs.mkdirSync(webDir(), { recursive: true });
  const tmp = `${statePath()}.tmp`;
  const data = JSON.stringify(s);
  fs.writeFileSync(tmp, data);
  try { fs.renameSync(tmp, statePath()); } catch { fs.writeFileSync(statePath(), data); fs.rmSync(tmp, { force: true }); }
};
const bundleDir = (b) => path.join(webDir(), String(b));
const hasBundle = (b) => !!b && fs.existsSync(path.join(bundleDir(b), 'index.html'));
const builtinDir = () => path.join(__dirname, 'dist');
const buildOf = (dir) => Number(readJson(path.join(dir, 'build.json'), {}).build) || 0;
const updateBase = () => String(readJson(path.join(__dirname, 'update.json'), {}).base || '').replace(/\/+$/, '');

function chooseBundle() {
  // Version Microsoft Store : mises à jour uniquement par le Store (jamais de fichiers téléchargés)
  if (process.windowsStore) return { dir: builtinDir(), build: buildOf(builtinDir()), key: null };
  const st = readState();
  const builtin = buildOf(builtinDir());
  // Un essai précédent n'a pas confirmé son démarrage : on le retente une fois, puis on l'écarte
  if (st.pending) {
    st.fails[st.pending] = (st.fails[st.pending] || 0) + 1;
    if (st.fails[st.pending] >= 2) st.bad.push(st.pending);
    else if (!st.next) st.next = st.pending;
    st.pending = null;
  }
  let result = { dir: builtinDir(), build: builtin, key: null };
  if (st.next && !st.bad.includes(st.next) && hasBundle(st.next) && st.next > builtin) {
    st.pending = st.next;
    result = { dir: bundleDir(st.next), build: st.next, key: st.next };
  } else if (st.current && hasBundle(st.current) && st.current > builtin) {
    result = { dir: bundleDir(st.current), build: st.current, key: null };
  }
  st.next = null;
  writeState(st);
  return result;
}

function cleanup(st) {
  try {
    const keep = new Set([st.current, st.next, st.pending].filter((v) => v != null).map(String));
    for (const d of fs.readdirSync(webDir())) {
      const full = path.join(webDir(), d);
      if (fs.statSync(full).isDirectory() && !keep.has(d)) {
        fs.rmSync(full, { recursive: true, force: true });
      }
    }
  } catch { /* ignore */ }
}

function fallbackToBuiltin() {
  clearTimeout(bootTimer);
  const st = readState();
  if (running.key) { st.bad.push(running.key); st.pending = null; writeState(st); }
  running = { dir: builtinDir(), build: buildOf(builtinDir()), key: null };
  if (win && !win.isDestroyed()) win.loadFile(path.join(running.dir, 'index.html'));
}

function send(data) {
  if (win && !win.isDestroyed()) win.webContents.send('update:status', data);
}

// ---------- Recherche et téléchargement d'une mise à jour ----------
function announceReady(m) {
  send({ state: 'ready', build: m.build, version: m.version });
  if (notifiedBuild === m.build) return;
  notifiedBuild = m.build;
  try {
    if (Notification && Notification.isSupported() && !(win && !win.isDestroyed() && win.isFocused())) {
      const n = new Notification({
        title: 'Mise à jour prête',
        body: 'Cliquez ici pour installer et redémarrer Bowling Analytics.',
        icon: path.join(__dirname, 'assets', 'icon.png'),
      });
      n.on('click', () => { app.relaunch(); app.exit(0); });
      n.show();
    }
  } catch { /* notification facultative */ }
}

async function checkForUpdate() {
  if (process.windowsStore) { send({ state: 'store' }); return; }
  if (busy) return;
  busy = true;
  try {
    const base = updateBase();
    if (!base) { send({ state: 'off' }); return; }
    send({ state: 'checking' });
    const res = await fetch(`${base}/bundle.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) throw new Error(`serveur de mise à jour : ${res.status}`);
    const m = await res.json();
    if (!m || !Array.isArray(m.files) || !m.files.some((f) => f.path === 'index.html')) throw new Error('mise à jour invalide');
    const st = readState();
    if (!(m.build > running.build) || st.bad.includes(m.build)) { send({ state: 'uptodate' }); return; }
    if ((m.minShell || 1) > SHELL) { send({ state: 'needsFull', url: m.fullUrl || '' }); return; }
    if (st.next === m.build && hasBundle(m.build)) { announceReady(m); return; }

    const tmp = `${bundleDir(m.build)}.tmp`;
    fs.rmSync(tmp, { recursive: true, force: true });
    let done = 0;
    for (const f of m.files) {
      if (/(^|\/)\.\.(\/|$)/.test(f.path) || path.isAbsolute(f.path)) throw new Error('chemin invalide');
      const r = await fetch(`${base}/${f.asset}`);
      if (!r.ok) throw new Error(`téléchargement impossible : ${f.path}`);
      const buf = Buffer.from(await r.arrayBuffer());
      if (crypto.createHash('sha256').update(buf).digest('hex') !== f.sha256) throw new Error(`fichier corrompu : ${f.path}`);
      const target = path.join(tmp, ...f.path.split('/'));
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, buf);
      send({ state: 'downloading', percent: Math.round((++done / m.files.length) * 100), build: m.build, version: m.version });
    }
    fs.rmSync(bundleDir(m.build), { recursive: true, force: true });
    fs.renameSync(tmp, bundleDir(m.build));
    const st2 = readState();
    st2.next = m.build;
    writeState(st2);
    announceReady(m);
  } catch (e) {
    send({ state: 'error', message: String((e && e.message) || e).split('\n')[0] });
  } finally {
    busy = false;
  }
}

// ---------- Fenêtre ----------
function loadCurrent() {
  win.loadFile(path.join(running.dir, 'index.html'));
  // Une version téléchargée doit confirmer qu'elle démarre, sinon retour à la version intégrée
  if (running.key) bootTimer = setTimeout(fallbackToBuiltin, 15000);
}

function createWindow() {
  win = new BrowserWindow({
    width: 1280,
    height: 850,
    autoHideMenuBar: true,
    icon: path.join(__dirname, 'assets', 'icon.png'),
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.cjs'),
    },
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('did-fail-load', (_e, code, _d, _u, isMainFrame) => {
    if (isMainFrame && code !== -3 && running.key) fallbackToBuiltin();
  });
  loadCurrent();
}

ipcMain.handle('update:check', () => { checkForUpdate(); return { state: 'checking' }; });
ipcMain.handle('update:apply', () => { app.relaunch(); app.exit(0); });
ipcMain.handle('boot:ok', () => {
  clearTimeout(bootTimer);
  const st = readState();
  if (running.key && String(st.pending) === String(running.key)) {
    st.current = st.pending;
    st.pending = null;
    delete st.fails[st.current];
    writeState(st);
    cleanup(st);
  }
});

// ---------- Sauvegardes : import direct depuis le PC ----------
const BACKUP_NAME = /(bowling|sauvegarde|backup)/i;
const SKIP_DIR = /^(node_modules|appdata|windows|program files|program files \(x86\)|system32|\.git)$/i;

// Cherche les fichiers .json (téléchargements, sous-dossiers Quick Share...) sans jamais bloquer.
function findJson(dir, depth = 0, out = []) {
  if (depth > 5 || out.length >= 800) return out;
  let entries = [];
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  for (const e of entries) {
    if (e.name.startsWith('.')) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (SKIP_DIR.test(e.name)) continue;
      findJson(p, depth + 1, out);
    } else if (/\.json$/i.test(e.name)) {
      try {
        const st = fs.statSync(p);
        if (st.size > 0 && st.size <= 100 * 1024 * 1024) out.push({ path: p, name: e.name, mtime: st.mtimeMs });
      } catch { /* fichier illisible : ignoré */ }
    }
  }
  return out;
}

function newestBackup(folder) {
  const dir = folder && typeof folder === 'string' ? folder : app.getPath('downloads');
  const all = findJson(dir);
  // Priorité aux fichiers nommés comme une sauvegarde ; sinon le .json le plus récent.
  const named = all.filter((f) => BACKUP_NAME.test(f.name));
  const list = (named.length ? named : all).sort((a, b) => b.mtime - a.mtime);
  return list[0] || null;
}

ipcMain.handle('backup:latest', (_e, folder) => {
  const used = folder && typeof folder === 'string' ? folder : app.getPath('downloads');
  const f = newestBackup(used);
  if (!f) return { ok: false, reason: 'vide', folder: used };
  try {
    return { ok: true, name: f.name, path: f.path, mtime: f.mtime, text: fs.readFileSync(f.path, 'utf8') };
  } catch (e) {
    return { ok: false, reason: 'lecture', folder: used, message: String((e && e.message) || e) };
  }
});

ipcMain.handle('backup:chooseFolder', async () => {
  const r = await dialog.showOpenDialog(win, {
    title: 'Choisir le dossier des sauvegardes',
    properties: ['openDirectory'],
  });
  return r.canceled || !r.filePaths.length ? null : r.filePaths[0];
});

// Une seule fenêtre à la fois : deux instances se disputeraient le même dossier de données
const gotLock = process.env.BOWLING_TEST ? true : app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (win && !win.isDestroyed()) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });
  app.whenReady().then(() => {
    running = chooseBundle();
    createWindow();
  });
}
// Fermer la fenêtre = quitter complètement (aucun processus ne doit rester actif en arrière-plan)
app.on('window-all-closed', () => {
  app.quit();
  const t = setTimeout(() => app.exit(0), 2000);
  if (t.unref) t.unref();
});
// Une erreur imprévue ne doit pas laisser une boîte de dialogue bloquer la fermeture de l'appli
process.on('uncaughtException', (e) => { console.error(e); });

if (process.env.BOWLING_TEST) module.exports = { chooseBundle, checkForUpdate, readState, hasBundle, getRunning: () => running, setRunning: (r) => { running = r; }, setWin: (w) => { win = w; } };
