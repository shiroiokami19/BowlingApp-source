import { useCallback, useEffect, useRef, useState } from 'react';

// Synchronisation PC ↔ Android via un Gist GitHub privé.
// Le jeton ne demande que la permission « gist » et reste sur l'appareil.
const META_KEY = 'bowling_sync';
const FILE = 'bowling-data.json';
const DESC = 'Bowling Analytics - synchronisation (ne pas supprimer)';
const DEFAULT_META = { token: '', gistId: '', playersAt: 0, deleted: {}, revived: {}, lastSyncAt: 0 };
const MIN_AUTO_INTERVAL = 30 * 1000;
const CODE_PREFIX = 'BA1.';

// Le « code de liaison » remplace le jeton sur les autres appareils. Il contient
// le jeton et l'identifiant du Gist, encodés : il est donc secret, comme un mot
// de passe. Chaque groupe d'appareils possède le sien.
const b64url = (text) => {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  bytes.forEach((b) => { bin += String.fromCharCode(b); });
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

const unb64url = (text) => {
  const b = text.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b + '='.repeat((4 - (b.length % 4)) % 4));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
};

export function makeLinkCode(token, gistId) {
  const t = String(token || '').trim();
  if (!t) return '';
  return CODE_PREFIX + b64url(JSON.stringify({ t, g: String(gistId || '') }));
}

export function parseLinkCode(raw) {
  const s = String(raw || '').trim().replace(/\s+/g, '');
  const m = /^BA1\.([A-Za-z0-9_-]+)$/.exec(s);
  if (!m) return null;
  try {
    const obj = JSON.parse(unb64url(m[1]));
    const token = typeof obj.t === 'string' ? obj.t.trim() : '';
    const gistId = typeof obj.g === 'string' ? obj.g.trim() : '';
    if (!token) return null;
    return { token, gistId };
  } catch {
    return null;
  }
}

function loadMeta() {
  try { return { ...DEFAULT_META, ...JSON.parse(localStorage.getItem(META_KEY) || '{}') }; }
  catch { return { ...DEFAULT_META }; }
}
function saveMeta(m) {
  try { localStorage.setItem(META_KEY, JSON.stringify(m)); } catch { /* ignore */ }
}

// Sur PC, les requêtes peuvent passer par le processus principal d'Electron
// (pas de souci de CORS). Les versions récentes utilisent fetch directement :
// l'API GitHub autorise les appels navigateur.
async function request(url, { method = 'GET', headers = {}, body } = {}) {
  if (typeof window !== 'undefined' && window.desktop && window.desktop.http) {
    return window.desktop.http({ url, method, headers, body });
  }
  const r = await fetch(url, { method, headers, body, cache: 'no-store' });
  return { status: r.status, ok: r.ok, text: await r.text() };
}

async function gh(token, path, { method = 'GET', body } = {}) {
  const res = await request(`https://api.github.com${path}`, {
    method,
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 401) throw new Error('jeton refusé (invalide ou expiré)');
  if (res.status === 403) throw new Error('accès refusé ou limite atteinte, réessayez plus tard');
  if (res.status === 404) throw new Error('introuvable (404) : le jeton a-t-il la permission « gist » ?');
  if (!res.ok) throw new Error(`GitHub a répondu ${res.status}`);
  return JSON.parse(res.text);
}

const cleanPlayers = (list) => (Array.isArray(list) ? list : [])
  .filter((p) => p && typeof p.id === 'string' && typeof p.name === 'string' && p.name.trim())
  .map((p) => ({
    ...p,
    name: p.name.trim(),
    ball: typeof p.ball === 'string' && p.ball ? p.ball : 'Boule Maison',
    rolls: Array.isArray(p.rolls) ? p.rolls : [],
  }));

const norm = (d) => ({
  v: 1,
  playersAt: Number(d && d.playersAt) || 0,
  players: cleanPlayers(d && d.players),
  history: d && Array.isArray(d.history) ? d.history.filter((g) => g && typeof g.id === 'string') : [],
  deleted: d && d.deleted && typeof d.deleted === 'object' ? d.deleted : {},
  revived: d && d.revived && typeof d.revived === 'object' ? d.revived : {},
});

async function findOrCreateGist(token, doc) {
  const list = await gh(token, '/gists?per_page=100');
  const found = list.find((g) => g.files && g.files[FILE]);
  if (found) return found.id;
  const created = await gh(token, '/gists', {
    method: 'POST',
    body: { description: DESC, public: false, files: { [FILE]: { content: JSON.stringify(doc) } } },
  });
  return created.id;
}

async function readRemote(token, id) {
  const g = await gh(token, `/gists/${id}`);
  const f = g.files && g.files[FILE];
  if (!f) throw new Error('fichier de synchronisation absent du Gist');
  let content = f.content;
  if (f.truncated) content = (await request(f.raw_url)).text;
  return norm(JSON.parse(content));
}

async function writeRemote(token, id, doc) {
  await gh(token, `/gists/${id}`, { method: 'PATCH', body: { files: { [FILE]: { content: JSON.stringify(doc) } } } });
}

const idNum = (id) => parseInt(String(id).replace(/\D/g, ''), 10) || 0;

// Historique : union par id moins les parties supprimées. Roster / partie en
// cours : la version la plus récente gagne (playersAt).
export function mergeDocs(local, remote) {
  const l = norm(local);
  const r = norm(remote);
  const deleted = { ...r.deleted };
  Object.entries(l.deleted).forEach(([id, ts]) => { deleted[id] = Math.max(deleted[id] || 0, Number(ts) || 0); });
  const revived = { ...r.revived };
  Object.entries(l.revived).forEach(([id, ts]) => { revived[id] = Math.max(revived[id] || 0, Number(ts) || 0); });
  // Une partie restaurée après sa suppression (sauvegarde) reste supprimée
  // seulement si la suppression est plus récente que la restauration.
  Object.keys(revived).forEach((id) => {
    if ((revived[id] || 0) >= (deleted[id] || 0)) delete deleted[id];
  });
  const map = new Map();
  [...r.history, ...l.history].forEach((g) => {
    if (g && g.id && !deleted[g.id] && !map.has(g.id)) map.set(g.id, g);
  });
  const history = [...map.values()].sort((a, b) => idNum(b.id) - idNum(a.id));
  const useRemote = r.players.length > 0 && r.playersAt >= l.playersAt;
  return {
    v: 1,
    playersAt: Math.max(l.playersAt, r.playersAt),
    players: useRemote || l.players.length === 0 ? r.players : l.players,
    history,
    deleted,
    revived,
  };
}

const sameIds = (a, b) => a.length === b.length && a.every((g, i) => g.id === b[i].id);

const sameDoc = (a, b) =>
  a.playersAt === b.playersAt &&
  JSON.stringify(a.players) === JSON.stringify(b.players) &&
  sameIds(a.history, b.history) &&
  JSON.stringify(a.deleted) === JSON.stringify(b.deleted) &&
  JSON.stringify(a.revived) === JSON.stringify(b.revived);

export function useSync({ players, setPlayers, history, setHistory, inProgress = false }) {
  const metaRef = useRef(null);
  if (metaRef.current === null) metaRef.current = loadMeta();
  const [configured, setConfigured] = useState(!!metaRef.current.token);
  const [status, setStatus] = useState({
    state: metaRef.current.token ? 'idle' : 'off',
    lastSyncAt: metaRef.current.lastSyncAt,
    message: '',
  });

  const latest = useRef({ players, history });
  latest.current = { players, history };
  const lastPlayersJson = useRef(JSON.stringify(players));
  const lastIds = useRef(new Set(history.map((g) => g.id)));
  const progressRef = useRef(!!inProgress);
  progressRef.current = !!inProgress;
  const timer = useRef(null);
  const running = useRef(false);
  const rerun = useRef(false);

  const schedule = useCallback((ms) => {
    if (!metaRef.current.token) return;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => syncNowRef.current(false), ms);
  }, []);
  const syncNowRef = useRef(() => {});

  const syncNow = useCallback(async (manual = false) => {
    const meta = metaRef.current;
    if (!meta.token) return false;
    if (running.current) { rerun.current = true; return false; }
    if (!manual && meta.lastSyncAt && Date.now() - meta.lastSyncAt < MIN_AUTO_INTERVAL) {
      schedule(MIN_AUTO_INTERVAL + 100);
      return false;
    }
    running.current = true;
    setStatus((s) => ({ ...s, state: 'syncing', message: '' }));
    let ok = false;
    try {
      const snapshot = () => norm({
        playersAt: meta.playersAt,
        players: latest.current.players,
        history: latest.current.history,
        deleted: meta.deleted,
        revived: meta.revived,
      });
      if (!meta.gistId) meta.gistId = await findOrCreateGist(meta.token, snapshot());
      let remote;
      try {
        remote = await readRemote(meta.token, meta.gistId);
      } catch (e) {
        if (/404/.test(e.message)) {
          meta.gistId = '';
          saveMeta(meta);
        }
        throw e;
      }
      const local = snapshot();
      const merged = mergeDocs(local, remote);
      // Une partie en cours sur cet appareil est prioritaire : on ne remplace
      // pas les lancers locaux par une version distante plus ancienne.
      if (progressRef.current) {
        merged.players = local.players;
        merged.playersAt = Date.now();
      }
      meta.playersAt = merged.playersAt;
      meta.deleted = merged.deleted;
      meta.revived = merged.revived;
      if (!progressRef.current && JSON.stringify(merged.players) !== JSON.stringify(local.players)) {
        lastPlayersJson.current = JSON.stringify(merged.players);
        setPlayers(merged.players);
      }
      if (!sameIds(local.history, merged.history)) {
        lastIds.current = new Set(merged.history.map((g) => g.id));
        setHistory(merged.history);
      }
      if (!sameDoc(merged, remote)) await writeRemote(meta.token, meta.gistId, merged);
      meta.lastSyncAt = Date.now();
      saveMeta(meta);
      setStatus({ state: 'ok', lastSyncAt: meta.lastSyncAt, message: '' });
      ok = true;
    } catch (e) {
      const msg = /Failed to fetch|NetworkError|network/i.test(String(e.message))
        ? 'pas de connexion Internet'
        : e.message;
      setStatus((s) => ({ ...s, state: 'error', message: msg }));
    } finally {
      running.current = false;
      if (rerun.current) { rerun.current = false; schedule(1500); }
    }
    return ok;
  }, [setPlayers, setHistory, schedule]);
  syncNowRef.current = syncNow;

  // Modifications locales de la partie en cours / du roster
  useEffect(() => {
    const j = JSON.stringify(players);
    if (j === lastPlayersJson.current) return;
    lastPlayersJson.current = j;
    metaRef.current.playersAt = Date.now();
    saveMeta(metaRef.current);
    schedule(10000);
  }, [players, schedule]);

  // Modifications locales de l'historique (ajouts et suppressions)
  useEffect(() => {
    const cur = new Set(history.map((g) => g.id));
    const removed = [...lastIds.current].filter((id) => !cur.has(id));
    const added = [...cur].filter((id) => !lastIds.current.has(id));
    if (!removed.length && !added.length) return;
    removed.forEach((id) => { metaRef.current.deleted[id] = Date.now(); });
    // Une partie qui revient (restauration d'une sauvegarde) annule sa
    // suppression, sinon la synchronisation la ferait disparaître à nouveau.
    added.forEach((id) => {
      if (metaRef.current.deleted[id]) {
        delete metaRef.current.deleted[id];
        metaRef.current.revived[id] = Date.now();
      }
    });
    lastIds.current = cur;
    saveMeta(metaRef.current);
    schedule(6000);
  }, [history, schedule]);

  // Au démarrage, au retour dans l'appli, puis toutes les minutes.
  useEffect(() => {
    schedule(2500);
    const onVisible = () => { if (document.visibilityState === 'visible') schedule(800); };
    const onOnline = () => schedule(500);
    const onFocus = () => schedule(1200);
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', onOnline);
    window.addEventListener('focus', onFocus);
    const iv = setInterval(() => {
      if (document.visibilityState === 'visible') schedule(100);
    }, 60000);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('focus', onFocus);
      clearInterval(iv);
      clearTimeout(timer.current);
    };
  }, [schedule]);

  const enable = useCallback(async (token) => {
    const t = String(token || '').trim();
    if (!t) return false;
    metaRef.current = { ...metaRef.current, token: t, gistId: '' };
    setConfigured(true);
    const ok = await syncNow(true);
    if (!ok) {
      metaRef.current = { ...metaRef.current, token: '', gistId: '' };
      saveMeta(metaRef.current);
      setConfigured(false);
    }
    return ok;
  }, [syncNow]);

  // Rejoint un groupe à partir de son code de liaison (jeton + Gist inclus).
  const enableCode = useCallback(async (code) => {
    const parsed = parseLinkCode(code);
    if (!parsed) return false;
    metaRef.current = { ...metaRef.current, token: parsed.token, gistId: parsed.gistId };
    setConfigured(true);
    const ok = await syncNow(true);
    if (!ok) {
      metaRef.current = { ...metaRef.current, token: '', gistId: '' };
      saveMeta(metaRef.current);
      setConfigured(false);
    }
    return ok;
  }, [syncNow]);

  // Code à coller sur les autres appareils du même groupe.
  const getLinkCode = useCallback(async () => {
    const meta = metaRef.current;
    if (!meta.token) return '';
    if (!meta.gistId) await syncNow(true);
    if (!meta.gistId) return '';
    return makeLinkCode(meta.token, meta.gistId);
  }, [syncNow]);

  const disable = useCallback(() => {
    metaRef.current = { ...metaRef.current, token: '', gistId: '' };
    saveMeta(metaRef.current);
    setConfigured(false);
    setStatus({ state: 'off', lastSyncAt: metaRef.current.lastSyncAt, message: '' });
  }, []);

  return { configured, status, enable, enableCode, getLinkCode, disable, syncNow };
}
