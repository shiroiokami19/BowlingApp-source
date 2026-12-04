// Sauvegarde automatique locale : un historique de copies dans IndexedDB.
// Les copies sont légères (joueurs + parties), conservées plusieurs jours et
// restaurées avec la même fusion « ajouter sans écraser » que l'import manuel.
import { Capacitor } from '@capacitor/core';
import { useCallback, useEffect, useRef, useState } from 'react';

const DB_NAME = 'bowling_auto_backups';
const DB_VERSION = 1;
const META = 'meta';
const DATA = 'data';
const LAST_KEY = 'bowling_auto_last';
const FILE_KEY = 'bowling_auto_file_at';

const MAX_RECENT = 8; // copies récentes (modifications rapprochées)
const KEEP_DAYS = 10; // + une copie par jour pendant 10 jours
const AUTO_FILE_DELAY = 20 * 60 * 60 * 1000; // une copie fichier PC par jour environ

const localDay = (ts = Date.now()) => {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const reqP = (req) => new Promise((resolve, reject) => {
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error || new Error('IndexedDB'));
});

let dbPromise = null;
function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB indisponible'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(META)) db.createObjectStore(META, { keyPath: 'id' });
      if (!db.objectStoreNames.contains(DATA)) db.createObjectStore(DATA, { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IndexedDB indisponible'));
  });
  return dbPromise;
}

export const autoLast = () => {
  try { return JSON.parse(localStorage.getItem(LAST_KEY) || 'null'); } catch { return null; }
};

const saveLast = (meta) => {
  try { localStorage.setItem(LAST_KEY, JSON.stringify(meta)); } catch { /* stockage indisponible */ }
};

const payloadOf = ({ players, history }, at) => JSON.stringify({
  app: 'bowling-analytics',
  format: 1,
  auto: true,
  exportedAt: new Date(at).toISOString(),
  history,
  players,
}, null, 1);

async function prune() {
  const rows = await listAutoBackups();
  const keep = new Set(rows.slice(0, MAX_RECENT).map((r) => r.id));
  const days = new Set();
  for (const r of rows) {
    if (days.has(r.date)) continue;
    if (days.size >= KEEP_DAYS) break;
    days.add(r.date);
    keep.add(r.id);
  }
  const drop = rows.filter((r) => !keep.has(r.id));
  if (!drop.length) return;
  const db = await openDb();
  await new Promise((resolve, reject) => {
    const tx = db.transaction([META, DATA], 'readwrite');
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
    drop.forEach((r) => {
      tx.objectStore(META).delete(r.id);
      tx.objectStore(DATA).delete(r.id);
    });
  });
}

let lastSignature = null;

// Enregistre une copie. Sans `force`, une copie identique n'est pas réécrite.
export async function saveAutoBackup({ players, history } = {}, { reason = 'auto', force = false } = {}) {
  const at = Date.now();
  const hist = Array.isArray(history) ? history : [];
  const roster = Array.isArray(players) ? players : [];
  const signature = `${localDay(at)}|${hist.length}|${hist[0]?.id || ''}|${roster.length}|${JSON.stringify(roster)}`;
  if (!force && hist.length === 0) {
    return { saved: false, meta: autoLast() };
  }
  if (!force && signature === lastSignature) return { saved: false, meta: autoLast() };
  if (!force) {
    const recent = await listAutoBackups();
    if (recent[0]?.sig === signature) return { saved: false, meta: recent[0] };
  }
  lastSignature = signature;

  const date = localDay(at);
  const id = `${date}-${at}`;
  const payload = payloadOf({ players: roster, history: hist }, at);
  const meta = {
    id, at, date,
    games: hist.length,
    players: roster.length,
    bytes: payload.length,
    sig: signature,
    reason,
  };
  try {
    const db = await openDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction([META, DATA], 'readwrite');
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
      tx.objectStore(META).put(meta);
      tx.objectStore(DATA).put({ id, payload });
    });
    await prune();
    saveLast(meta);
    return { saved: true, meta };
  } catch (e) {
    return { saved: false, error: e.message || String(e), meta: autoLast() };
  }
}

export async function listAutoBackups() {
  try {
    const db = await openDb();
    const tx = db.transaction(META, 'readonly');
    const rows = await reqP(tx.objectStore(META).getAll());
    return rows.sort((a, b) => b.at - a.at);
  } catch {
    return [];
  }
}

export async function readAutoBackup(id) {
  try {
    const db = await openDb();
    const tx = db.transaction(DATA, 'readonly');
    const row = await reqP(tx.objectStore(DATA).get(id));
    return row?.payload || null;
  } catch {
    return null;
  }
}

// Sur PC, une copie .json dans Téléchargements environ une fois par jour.
// Elle est ensuite retrouvable par « Importer la dernière sauvegarde ».
export function saveAutoFile({ players, history } = {}) {
  if (typeof window === 'undefined' || !window.desktop || Capacitor.isNativePlatform()) return false;
  let last = 0;
  try { last = Number(localStorage.getItem(FILE_KEY)) || 0; } catch { /* ignore */ }
  if (Date.now() - last < AUTO_FILE_DELAY) return false;
  try {
    const at = Date.now();
    const name = `bowling-auto-${localDay(at)}.json`;
    const json = payloadOf({ players, history }, at);
    const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    localStorage.setItem(FILE_KEY, String(at));
    return true;
  } catch {
    return false;
  }
}

// Sauvegarde en arrière-plan après une modification, au démarrage et quand
// l'application passe en arrière-plan.
export function useAutoBackup({ players, history, enabled = true }) {
  const [last, setLast] = useState(() => autoLast());
  const [saving, setSaving] = useState(false);
  const timer = useRef(null);
  const latest = useRef({ players, history });
  const enabledRef = useRef(enabled);
  latest.current = { players, history };
  enabledRef.current = enabled;

  const flush = useCallback(async (reason = 'auto', force = false) => {
    if (!enabledRef.current && reason !== 'manual') return null;
    setSaving(true);
    const res = await saveAutoBackup(latest.current, { reason, force });
    setSaving(false);
    if (res.meta) setLast(res.meta);
    if (res.saved && reason === 'auto') saveAutoFile(latest.current);
    return res;
  }, []);

  const saveNow = useCallback(() => flush('manual', true), [flush]);

  // Une copie au plus toutes les 60 s après une modification.
  useEffect(() => {
    if (!enabled) return undefined;
    if (timer.current) return undefined;
    timer.current = setTimeout(() => {
      timer.current = null;
      flush('auto');
    }, 60000);
    return undefined;
  }, [players, history, enabled, flush]);

  useEffect(() => {
    if (!enabled) return undefined;
    const onHide = () => {
      if (document.visibilityState === 'hidden') flush('hide');
    };
    const onPageHide = () => flush('pagehide');
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', onPageHide);
      clearTimeout(timer.current);
      timer.current = null;
    };
  }, [enabled, flush]);

  // Au premier lancement (ou si la dernière copie date de plus de 6 h).
  useEffect(() => {
    if (!enabled) return;
    const l = autoLast();
    if (!l || Date.now() - l.at > 6 * 60 * 60 * 1000) flush('start');
  }, [enabled, flush]);

  return { last, saving, saveNow };
}
