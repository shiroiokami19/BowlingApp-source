// Brouillons de feuille de score : un par joueur.
// La photo complète reste dans le stockage existant (localStorage ou fichier
// natif) ; ce module ne garde que les cases, la vignette et les métadonnées.
import { parseFrameCell, framesTotal } from './scorephoto.js';

const DRAFT_PREFIX = 'bowling_sheet_draft_v2:';
const PHOTO_PREFIX = 'bowling_sheet_photo_v2:';
const LEGACY_CELLS = 'bowling_sheet_cells_v1';
const LEGACY_PHOTO = 'bowling_sheet_photo_v2';

export const EMPTY_CELLS = Array(10).fill('');

export const draftKey = (playerId) => `${DRAFT_PREFIX}${playerId}`;
export const photoKey = (playerId) => `${PHOTO_PREFIX}${playerId}`;
export const photoFileName = (playerId) =>
  `sheet-photo-${String(playerId || 'joueur').replace(/[^a-zA-Z0-9_-]/g, '_')}.jpg`;

export const cleanCells = (value) => {
  const arr = Array.isArray(value) ? value : [];
  return Array.from({ length: 10 }, (_, i) =>
    String(arr[i] || '').toUpperCase().replace(/[^0-9X/\-F]/g, '').slice(0, 3)
  );
};

// Relit un brouillon en ignorant les valeurs abîmées.
export function readDraft(playerId) {
  if (!playerId) return null;
  try {
    const raw = localStorage.getItem(draftKey(playerId));
    if (!raw) return null;
    const d = JSON.parse(raw);
    const cells = cleanCells(d.cells);
    const frames = cells.map((text, i) => (text.trim() ? parseFrameCell(text, i + 1) : null));
    const complete = frames.every(Boolean);
    return {
      playerId: String(playerId),
      playerName: String(d.playerName || ''),
      cells,
      filled: cells.filter((c) => c.trim()).length,
      total: complete ? framesTotal(frames) : null,
      updatedAt: Number(d.updatedAt) || 0,
      hasPhoto: !!d.hasPhoto,
      applied: !!d.applied,
      thumb: typeof d.thumb === 'string' && d.thumb ? d.thumb : null,
    };
  } catch {
    return null;
  }
}

// Enregistre le brouillon. Un brouillon vide (aucune case, aucune photo) est
// supprimé pour ne pas encombrer l'historique.
export function writeDraft({ playerId, playerName, cells, hasPhoto, thumb }) {
  if (!playerId) return;
  try {
    const clean = cleanCells(cells);
    const filled = clean.some((c) => c.trim());
    if (!filled && !hasPhoto) {
      localStorage.removeItem(draftKey(playerId));
      return;
    }
    if (!hasPhoto) localStorage.removeItem(photoKey(playerId));
    localStorage.setItem(draftKey(playerId), JSON.stringify({
      playerName: String(playerName || ''),
      cells: clean,
      updatedAt: Date.now(),
      hasPhoto: !!hasPhoto,
      applied: false,
      thumb: thumb || null,
    }));
  } catch { /* stockage plein */ }
}

export function removeDraft(playerId) {
  if (!playerId) return;
  try {
    localStorage.removeItem(draftKey(playerId));
    localStorage.removeItem(photoKey(playerId));
  } catch { /* ignore */ }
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

// Tous les brouillons, le plus récent d'abord.
export function listDrafts() {
  const out = [];
  try {
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (!key || !key.startsWith(DRAFT_PREFIX)) continue;
      const draft = readDraft(key.slice(DRAFT_PREFIX.length));
      if (draft && !draft.applied) out.push(draft);
    }
  } catch { /* stockage indisponible */ }
  return out.sort((a, b) => b.updatedAt - a.updatedAt);
}

// Reprend l'ancien brouillon global (une seule feuille) pour le joueur affiché.
// On ne migre que s'il n'existe encore aucun brouillon par joueur.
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
