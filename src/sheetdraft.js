// Brouillons de feuille de score : une feuille active par joueur, plus une
// file d'attente de feuilles mises de côté (plusieurs par joueur).
// La photo complète reste dans le stockage existant (localStorage ou fichier
// natif) ; ce module ne garde que les cases, la vignette et les métadonnées.
import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { parseFrameCell, framesTotal } from './scorephoto.js';

const DRAFT_PREFIX = 'bowling_sheet_draft_v2:';
const PHOTO_PREFIX = 'bowling_sheet_photo_v2:';
const PENDING_PREFIX = 'bowling_sheet_pending_v1:';
const PENDING_PHOTO_PREFIX = 'bowling_sheet_pending_photo_v1:';
const LEGACY_CELLS = 'bowling_sheet_cells_v1';
const LEGACY_PHOTO = 'bowling_sheet_photo_v2';

export const EMPTY_CELLS = Array(10).fill('');

const safeId = (value) => String(value || 'joueur').replace(/[^a-zA-Z0-9_-]/g, '_');
const nativePlatform = () => {
  try { return Capacitor.isNativePlatform(); } catch { return false; }
};
const drop = (key) => { try { localStorage.removeItem(key); } catch { /* ignore */ } };

export const draftKey = (playerId) => `${DRAFT_PREFIX}${playerId}`;
export const photoKey = (playerId) => `${PHOTO_PREFIX}${playerId}`;
export const photoFileName = (playerId) => `sheet-photo-${safeId(playerId)}.jpg`;
const pendingKey = (id) => `${PENDING_PREFIX}${id}`;
const pendingPhotoKey = (id) => `${PENDING_PHOTO_PREFIX}${id}`;
const pendingPhotoFileName = (id) => `sheet-pending-${safeId(id)}.jpg`;

export const cleanCells = (value) => {
  const arr = Array.isArray(value) ? value : [];
  return Array.from({ length: 10 }, (_, i) =>
    String(arr[i] || '').toUpperCase().replace(/[^0-9X/\-F]/g, '').slice(0, 3)
  );
};

const detailsFrom = (d) => {
  const cells = cleanCells(d.cells);
  const frames = cells.map((text, i) => (text.trim() ? parseFrameCell(text, i + 1) : null));
  const complete = frames.every(Boolean);
  return {
    cells,
    filled: cells.filter((c) => c.trim()).length,
    total: complete ? framesTotal(frames) : null,
  };
};

const keysWith = (prefix) => {
  const out = [];
  try {
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (key && key.startsWith(prefix)) out.push(key);
    }
  } catch { /* stockage indisponible */ }
  return out;
};

// Relit le brouillon actif d'un joueur en ignorant les valeurs abîmées.
export function readDraft(playerId) {
  if (!playerId) return null;
  try {
    const raw = localStorage.getItem(draftKey(playerId));
    if (!raw) return null;
    const d = JSON.parse(raw);
    return {
      playerId: String(playerId),
      playerName: String(d.playerName || ''),
      ...detailsFrom(d),
      updatedAt: Number(d.updatedAt) || 0,
      hasPhoto: !!d.hasPhoto,
      applied: !!d.applied,
      thumb: typeof d.thumb === 'string' && d.thumb ? d.thumb : null,
    };
  } catch {
    return null;
  }
}

function readPending(id) {
  try {
    const raw = localStorage.getItem(pendingKey(id));
    if (!raw) return null;
    const d = JSON.parse(raw);
    const playerId = String(d.playerId || '');
    if (!playerId) return null;
    return {
      id: String(d.id || id),
      playerId,
      playerName: String(d.playerName || ''),
      ...detailsFrom(d),
      updatedAt: Number(d.updatedAt) || 0,
      hasPhoto: !!d.hasPhoto,
      applied: !!d.applied,
      thumb: typeof d.thumb === 'string' && d.thumb ? d.thumb : null,
      archived: true,
    };
  } catch {
    return null;
  }
}

// Enregistre le brouillon actif. Un brouillon vide (aucune case, aucune photo)
// est supprimé pour ne pas encombrer la file d'attente.
export function writeDraft({ playerId, playerName, cells, hasPhoto, thumb }) {
  if (!playerId) return;
  try {
    const clean = cleanCells(cells);
    const filled = clean.some((c) => c.trim());
    if (!filled && !hasPhoto) {
      drop(draftKey(playerId));
      return;
    }
    if (!hasPhoto) drop(photoKey(playerId));
    // Une feuille déjà validée le reste tant que ses cases ne changent pas :
    // l'ouverture de la fiche (vignette, photo) ne doit pas la remettre en file.
    const prev = readDraft(playerId);
    const stillApplied = !!prev?.applied && prev.cells.join('|') === clean.join('|');
    localStorage.setItem(draftKey(playerId), JSON.stringify({
      playerName: String(playerName || ''),
      cells: clean,
      updatedAt: Date.now(),
      hasPhoto: !!hasPhoto,
      applied: stillApplied,
      thumb: thumb || null,
    }));
  } catch { /* stockage plein */ }
}

export function removeDraft(playerId) {
  if (!playerId) return;
  drop(draftKey(playerId));
  drop(photoKey(playerId));
}

// Une feuille validée n'est plus « en attente », mais la photo et les cases
// restent disponibles si l'utilisateur rouvre la feuille pour vérifier.
export function markDraftApplied(playerId) {
  if (!playerId) return;
  try {
    const raw = localStorage.getItem(draftKey(playerId));
    if (!raw) return;
    const d = JSON.parse(raw);
    d.applied = true;
    localStorage.setItem(draftKey(playerId), JSON.stringify(d));
  } catch { /* ignore */ }
}

// ---------- Photos : active (par joueur) et en attente (par feuille) ----------

async function deleteActivePhoto(playerId) {
  drop(photoKey(playerId));
  try { await Filesystem.deleteFile({ path: photoFileName(playerId), directory: Directory.Data }); } catch { /* absent */ }
}

async function deletePendingPhoto(id) {
  drop(pendingPhotoKey(id));
  try { await Filesystem.deleteFile({ path: pendingPhotoFileName(id), directory: Directory.Data }); } catch { /* absent */ }
}

async function copyActivePhotoToPending(playerId, id) {
  const stored = localStorage.getItem(photoKey(playerId));
  if (stored && stored.startsWith('data:')) {
    try { localStorage.setItem(pendingPhotoKey(id), stored); return true; } catch { return false; }
  }
  if (!nativePlatform()) return false;
  try {
    try { await Filesystem.deleteFile({ path: pendingPhotoFileName(id), directory: Directory.Data }); } catch { /* absent */ }
    await Filesystem.copy({
      from: photoFileName(playerId), to: pendingPhotoFileName(id),
      directory: Directory.Data, toDirectory: Directory.Data,
    });
    localStorage.setItem(pendingPhotoKey(id), 'file');
    return true;
  } catch {
    return false;
  }
}

async function copyPendingPhotoToActive(id, playerId) {
  const stored = localStorage.getItem(pendingPhotoKey(id));
  if (stored && stored.startsWith('data:')) {
    try { localStorage.setItem(photoKey(playerId), stored); return true; } catch { return false; }
  }
  if (!nativePlatform()) return false;
  try {
    try { await Filesystem.deleteFile({ path: photoFileName(playerId), directory: Directory.Data }); } catch { /* absent */ }
    await Filesystem.copy({
      from: pendingPhotoFileName(id), to: photoFileName(playerId),
      directory: Directory.Data, toDirectory: Directory.Data,
    });
    localStorage.setItem(photoKey(playerId), 'file');
    return true;
  } catch {
    return false;
  }
}

// ---------- File d'attente ----------

// Met la feuille active de côté pour quelle reste dans l'historique quand on
// démarre une nouvelle partie. La feuille active est ensuite vidée.
export async function archiveActiveDraft(playerId, playerName) {
  if (!playerId) return { ok: false, archived: null };
  const draft = readDraft(playerId);
  if (!draft) return { ok: true, archived: null };
  // Feuille déjà validée, ou vide : rien à conserver.
  if (draft.applied || (!draft.hasPhoto && !draft.filled)) {
    removeDraft(playerId);
    await deleteActivePhoto(playerId);
    return { ok: true, archived: null };
  }
  const id = `d-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  let hasPhoto = false;
  if (draft.hasPhoto) {
    hasPhoto = await copyActivePhotoToPending(playerId, id);
    // On ne supprime jamais la feuille si sa photo n'a pas pu être copiée.
    if (!hasPhoto) return { ok: false, archived: null };
  }
  const entry = {
    id,
    playerId: String(playerId),
    playerName: draft.playerName || playerName || '',
    cells: draft.cells,
    updatedAt: draft.updatedAt || Date.now(),
    hasPhoto,
    thumb: draft.thumb || null,
    applied: false,
    archivedAt: Date.now(),
  };
  try {
    localStorage.setItem(pendingKey(id), JSON.stringify(entry));
  } catch {
    if (hasPhoto) await deletePendingPhoto(id);
    return { ok: false, archived: null };
  }
  removeDraft(playerId);
  await deleteActivePhoto(playerId);
  return { ok: true, archived: entry };
}

// Remet une feuille de la file d'attente dans le brouillon actif du joueur.
// La feuille active précédente est mise de côté si elle contient déjà quelque
// chose, pour ne rien perdre.
export async function restorePendingDraft(entry) {
  if (!entry || !entry.playerId) return false;
  if (!entry.archived) return true;
  const current = readDraft(entry.playerId);
  if (current && !current.applied && (current.filled || current.hasPhoto)) {
    const res = await archiveActiveDraft(entry.playerId, current.playerName);
    if (!res.ok) return false;
  } else if (current) {
    removeDraft(entry.playerId);
    await deleteActivePhoto(entry.playerId);
  }
  let hasPhoto = false;
  if (entry.hasPhoto) {
    hasPhoto = await copyPendingPhotoToActive(entry.id, entry.playerId);
    // La photo est peut-être introuvable : on garde la feuille en attente.
    if (!hasPhoto) return false;
  } else {
    await deleteActivePhoto(entry.playerId);
  }
  writeDraft({
    playerId: entry.playerId,
    playerName: entry.playerName,
    cells: entry.cells,
    hasPhoto,
    thumb: entry.thumb,
  });
  await removePending(entry.id);
  return true;
}

async function removePending(id) {
  drop(pendingKey(id));
  await deletePendingPhoto(id);
}

export async function removePendingDraft(entry) {
  if (!entry) return;
  if (entry.archived) {
    await removePending(entry.id);
  } else if (entry.playerId) {
    removeDraft(entry.playerId);
    await deleteActivePhoto(entry.playerId);
  }
}

// Toutes les feuilles en attente : feuilles actives non validées + feuilles
// mises de côté, la plus récente d'abord.
export function listDrafts() {
  const out = [];
  for (const key of keysWith(DRAFT_PREFIX)) {
    const draft = readDraft(key.slice(DRAFT_PREFIX.length));
    if (draft && !draft.applied) {
      out.push({ ...draft, id: `active:${draft.playerId}`, archived: false });
    }
  }
  for (const key of keysWith(PENDING_PREFIX)) {
    const entry = readPending(key.slice(PENDING_PREFIX.length));
    if (entry && !entry.applied) out.push(entry);
  }
  return out.sort((a, b) => b.updatedAt - a.updatedAt);
}

// Reprend l'ancien brouillon global (une seule feuille) pour le joueur affiché.
// On ne migre que s'il n'existe encore aucune feuille en attente.
export function migrateLegacyDraft(playerId, playerName) {
  if (!playerId) return false;
  try {
    if (listDrafts().length > 0) return false;
    const cellsRaw = localStorage.getItem(LEGACY_CELLS);
    const photoRaw = localStorage.getItem(LEGACY_PHOTO);
    if (!cellsRaw && !photoRaw) return false;
    let cells = EMPTY_CELLS;
    if (cellsRaw) {
      try { cells = cleanCells(JSON.parse(cellsRaw)); } catch { cells = EMPTY_CELLS; }
    }
    if (photoRaw) localStorage.setItem(photoKey(playerId), photoRaw);
    localStorage.removeItem(LEGACY_CELLS);
    localStorage.removeItem(LEGACY_PHOTO);
    writeDraft({ playerId, playerName, cells, hasPhoto: !!photoRaw, thumb: null });
    return true;
  } catch {
    return false;
  }
}
