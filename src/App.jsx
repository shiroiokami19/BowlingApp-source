import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Trophy, Plus, Trash2, RotateCcw, Users, BarChart3,
  History, Target, Award, TrendingUp, CircleDot, ChevronRight, Save, Disc, Settings as SettingsIcon, Download, Dumbbell,
  Camera as CameraIcon, Cloud, CloudOff, Loader2
} from 'lucide-react';
import SettingsPanel from './Settings.jsx';
import ScorePhoto from './ScorePhoto.jsx';
import { listDrafts, markDraftApplied, readDraft, archiveActiveDraft, restorePendingDraft, removePendingDraft } from './sheetdraft.js';
import { useSettings } from './settings.js';
import { useUpdater, openExternal } from './updater.js';
import { useSync } from './sync.js';
import { useAutoBackup } from './autobackup.js';

// Pin layout coordinates (standard triangle: 7-8-9-10 back row to 1 front)
const PIN_POSITIONS = [
  { id: 7, row: 0, col: 0 }, { id: 8, row: 0, col: 1 }, { id: 9, row: 0, col: 2 }, { id: 10, row: 0, col: 3 },
  { id: 4, row: 1, col: 0.5 }, { id: 5, row: 1, col: 1.5 }, { id: 6, row: 1, col: 2.5 },
  { id: 2, row: 2, col: 1 }, { id: 3, row: 2, col: 2 },
  { id: 1, row: 3, col: 1.5 },
];

// Classic split combinations (when headpin 1 is down)
const SPLIT_SETS = [
  [7, 10], [4, 6], [4, 7, 10], [6, 7, 10], [4, 6, 7, 10], [4, 6, 7], [4, 6, 10],
  [5, 7], [5, 10], [5, 7, 10], [3, 10], [2, 7], [3, 7], [2, 10], [4, 9], [6, 8],
  [2, 7, 10], [3, 7, 10], [4, 7, 9, 10], [6, 7, 8, 10], [3, 4, 6, 7, 10], [2, 4, 6, 7, 10]
];

function isSplit(standingPins) {
  if (!standingPins || standingPins.length < 2) return false;
  if (standingPins.includes(1)) return false; // Headpin must be knocked down
  const sorted = [...standingPins].sort((a, b) => a - b);
  return SPLIT_SETS.some(
    (s) => s.length === sorted.length && s.every((v, i) => v === sorted[i])
  );
}

// Official 10-pin bowling score engine
function calculateFrames(rolls) {
  const frames = [];
  let rollIndex = 0;
  let runningTotal = 0;

  for (let frameIdx = 0; frameIdx < 10; frameIdx++) {
    if (frameIdx < 9) {
      const r1 = rolls[rollIndex];
      if (r1 === undefined) {
        frames.push({ frame: frameIdx + 1, rolls: [], display: ['', ''], score: null, isStrike: false, isSpare: false, isSplit: false });
        continue;
      }
      if (r1.pins === 10 && !r1.foul) {
        // Strike
        const next1 = rolls[rollIndex + 1];
        const next2 = rolls[rollIndex + 2];
        let score = null;
        if (next1 !== undefined && next2 !== undefined) {
          runningTotal += 10 + (next1.foul ? 0 : next1.pins) + (next2.foul ? 0 : next2.pins);
          score = runningTotal;
        }
        frames.push({
          frame: frameIdx + 1,
          rolls: [r1],
          // Même convention que la 10e frame : le X occupe la première case.
          display: ['X', ''],
          score,
          isStrike: true,
          isSpare: false,
          isSplit: false
        });
        rollIndex += 1;
      } else {
        const r2 = rolls[rollIndex + 1];
        const p1 = r1.foul ? 0 : r1.pins;
        const d1 = r1.foul ? 'F' : (p1 === 0 ? '-' : String(p1));
        const split = r1.standingAfter && isSplit(r1.standingAfter);

        if (r2 === undefined) {
          frames.push({
            frame: frameIdx + 1,
            rolls: [r1],
            display: [d1, ''],
            score: null,
            isStrike: false,
            isSpare: false,
            isSplit: split
          });
          rollIndex += 1;
        } else {
          const p2 = r2.foul ? 0 : r2.pins;
          const isSpare = !r2.foul && (p1 + p2 === 10);
          const d2 = r2.foul ? 'F' : (isSpare ? '/' : (p2 === 0 ? '-' : String(p2)));
          let score = null;
          if (isSpare) {
            const next1 = rolls[rollIndex + 2];
            if (next1 !== undefined) {
              runningTotal += 10 + (next1.foul ? 0 : next1.pins);
              score = runningTotal;
            }
          } else {
            runningTotal += p1 + p2;
            score = runningTotal;
          }
          frames.push({
            frame: frameIdx + 1,
            rolls: [r1, r2],
            display: [d1, d2],
            score,
            isStrike: false,
            isSpare,
            isSplit: split
          });
          rollIndex += 2;
        }
      }
    } else {
      // 10th Frame
      const r1 = rolls[rollIndex];
      const r2 = rolls[rollIndex + 1];
      const r3 = rolls[rollIndex + 2];
      const fRolls = [r1, r2, r3].filter((r) => r !== undefined);

      if (fRolls.length === 0) {
        frames.push({ frame: 10, rolls: [], display: ['', '', ''], score: null, isStrike: false, isSpare: false, isSplit: false });
        continue;
      }

      const p1 = r1.foul ? 0 : r1.pins;
      const s1 = !r1.foul && p1 === 10;
      const d1 = r1.foul ? 'F' : (s1 ? 'X' : (p1 === 0 ? '-' : String(p1)));
      const split1 = !s1 && r1.standingAfter && isSplit(r1.standingAfter);

      let d2 = '', d3 = '';
      let p2 = 0, p3 = 0;
      let isSpare = false;
      let complete = false;

      if (r2 !== undefined) {
        p2 = r2.foul ? 0 : r2.pins;
        if (s1) {
          const s2 = !r2.foul && p2 === 10;
          d2 = r2.foul ? 'F' : (s2 ? 'X' : (p2 === 0 ? '-' : String(p2)));
        } else {
          isSpare = !r2.foul && (p1 + p2 === 10);
          d2 = r2.foul ? 'F' : (isSpare ? '/' : (p2 === 0 ? '-' : String(p2)));
        }
      }

      if (r3 !== undefined) {
        p3 = r3.foul ? 0 : r3.pins;
        // Après un strike, les 2e et 3e lancers forment une nouvelle paire :
        // 0 (gouttière ou faute) puis 10 = spare, noté « / ».
        const prevSpare = s1 && p2 < 10 && !r3.foul && (p2 + p3 === 10);
        const s3 = !r3.foul && p3 === 10 && (isSpare || (!r2.foul && r2.pins === 10));
        d3 = r3.foul ? 'F' : (s3 ? 'X' : (prevSpare ? '/' : (p3 === 0 ? '-' : String(p3))));
        complete = true;
      } else if (r2 !== undefined && !s1 && !isSpare) {
        complete = true;
      }

      let score = null;
      if (complete) {
        runningTotal += p1 + p2 + p3;
        score = runningTotal;
      }

      frames.push({
        frame: 10,
        rolls: fRolls,
        display: [d1, d2, d3],
        score,
        isStrike: s1,
        isSpare,
        isSplit: split1
      });
    }
  }
  return frames;
}

// Determine game state (current frame, ball number, standing pins)
function getGameState(rolls) {
  let idx = 0;
  for (let f = 1; f <= 9; f++) {
    const r1 = rolls[idx];
    if (!r1) {
      return { complete: false, frame: f, ball: 1, standingPins: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] };
    }
    if (r1.pins === 10 && !r1.foul) {
      idx += 1;
      continue;
    }
    const r2 = rolls[idx + 1];
    if (!r2) {
      const standing = r1.standingAfter || Array.from({ length: 10 - (r1.foul ? 0 : r1.pins) }, (_, i) => i + 1);
      return { complete: false, frame: f, ball: 2, standingPins: standing };
    }
    idx += 2;
  }

  // Frame 10
  const r1 = rolls[idx];
  if (!r1) return { complete: false, frame: 10, ball: 1, standingPins: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] };
  const p1 = r1.foul ? 0 : r1.pins;
  const s1 = p1 === 10 && !r1.foul;

  const r2 = rolls[idx + 1];
  if (!r2) {
    const standing = s1
      ? [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]
      : (r1.standingAfter || Array.from({ length: 10 - p1 }, (_, i) => i + 1));
    return { complete: false, frame: 10, ball: 2, standingPins: standing };
  }

  const p2 = r2.foul ? 0 : r2.pins;
  const s2 = p2 === 10 && !r2.foul;
  const spare10 = !s1 && !r2.foul && (p1 + p2 === 10);

  if (!s1 && !spare10) {
    return { complete: true, frame: 10, ball: 3, standingPins: [] };
  }

  const r3 = rolls[idx + 2];
  if (!r3) {
    const resetRack = s1 ? s2 : spare10;
    const standing = resetRack
      ? [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]
      : (r2.standingAfter || Array.from({ length: 10 - p2 }, (_, i) => i + 1));
    return { complete: false, frame: 10, ball: 3, standingPins: standing };
  }

  return { complete: true, frame: 10, ball: 3, standingPins: [] };
}

// Une partie sans étiquette (anciennes versions) est considérée comme un entraînement
const gameMode = (g) => (g.mode === 'competition' ? 'competition' : 'training');

// ---------- Filtres de période des statistiques ----------
const STATS_PERIODS = [
  ['ALL', 'Tout'],
  ['3d', '3 jours'],
  ['7d', '1 semaine'],
  ['1m', '1 mois'],
  ['3m', '3 mois'],
  ['1y', '1 an'],
];

const STATS_PERIOD_HINTS = {
  ALL: "sur l'ensemble de vos parties enregistrées",
  '3d': 'sur les 3 derniers jours',
  '7d': 'sur la dernière semaine',
  '1m': 'sur le dernier mois',
  '3m': 'sur les 3 derniers mois',
  '1y': 'sur les 12 derniers mois',
};

// Début de période (minuit local), ou null pour « Tout ».
const statsPeriodStart = (period) => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  if (period === '3d') d.setDate(d.getDate() - 2);
  else if (period === '7d') d.setDate(d.getDate() - 6);
  else if (period === '1m') d.setMonth(d.getMonth() - 1);
  else if (period === '3m') d.setMonth(d.getMonth() - 3);
  else if (period === '1y') d.setFullYear(d.getFullYear() - 1);
  else return null;
  return d;
};

// Une partie sans date (anciennes données) reste visible quel que soit le filtre.
const inStatsPeriod = (g, start) => {
  if (!start || !g || typeof g.date !== 'string') return true;
  const t = new Date(`${g.date}T00:00:00`).getTime();
  return Number.isNaN(t) || t >= start.getTime();
};

// ---------- Chargement sûr des données locales ----------
// Un fichier localStorage abîmé ne doit jamais empêcher l'application de démarrer.

// Écriture/lecture locales tolérantes aux erreurs (stockage plein, navigation privée…).
const saveLocal = (key, value) => {
  try { localStorage.setItem(key, value); } catch { /* stockage indisponible : sans conséquence */ }
};

const readLocal = (key) => {
  try { return localStorage.getItem(key); } catch { return null; }
};

const sanitizeRoll = (r) => {
  if (!r || typeof r !== 'object') return null;
  const pins = Number(r.pins);
  if (!Number.isFinite(pins)) return null;
  return {
    pins: Math.max(0, Math.min(10, Math.round(pins))),
    foul: !!r.foul,
    standingAfter: Array.isArray(r.standingAfter)
      ? r.standingAfter.filter((n) => Number.isInteger(n) && n >= 1 && n <= 10)
      : null,
  };
};

// On garde les lancers valides jusqu'au premier lancer illisible (au lieu de tout perdre).
const sanitizeRolls = (rolls) => {
  if (!Array.isArray(rolls)) return [];
  const out = [];
  for (const r of rolls) {
    const clean = sanitizeRoll(r);
    if (!clean) break;
    out.push(clean);
  }
  return out;
};

const sanitizePlayer = (p, index) => {
  if (!p || typeof p !== 'object' || typeof p.name !== 'string' || !p.name.trim()) return null;
  return {
    id: typeof p.id === 'string' && p.id ? p.id : `p-restored-${index}`,
    name: p.name.trim(),
    ball: typeof p.ball === 'string' && p.ball ? p.ball : 'Boule Maison',
    rolls: sanitizeRolls(p.rolls),
    savedId: typeof p.savedId === 'string' ? p.savedId : null,
  };
};

const loadPlayers = () => {
  try {
    const saved = JSON.parse(readLocal('bowling_active_players') || 'null');
    if (Array.isArray(saved)) {
      const seen = new Set();
      const list = saved.map(sanitizePlayer).filter((p) => {
        if (!p || seen.has(p.id)) return false;
        seen.add(p.id);
        return true;
      });
      if (list.length) return list;
    }
  } catch { /* données illisibles : on repart d'une base saine */ }
  return [{ id: 'p1', name: 'Joueur', ball: 'Ma boule', rolls: [] }];
};

const sanitizeGame = (g, index) => {
  if (!g || typeof g !== 'object') return null;
  const total = Number(g.total);
  const rolls = sanitizeRolls(g.rolls);
  // Une entrée sans aucun lancer valide ni score valide n'est pas une partie : on l'écarte.
  if (!rolls.length && !Number.isFinite(total)) return null;
  return {
    ...g,
    id: typeof g.id === 'string' && g.id ? g.id : `g-restored-${index}`,
    date: typeof g.date === 'string' ? g.date : '',
    player: typeof g.player === 'string' && g.player ? g.player : 'Joueur',
    ball: typeof g.ball === 'string' ? g.ball : '',
    total: Number.isFinite(total) ? total : 0,
    rolls,
    mode: g.mode === 'competition' ? 'competition' : 'training',
    event: typeof g.event === 'string' ? g.event : '',
  };
};

const loadHistory = () => {
  try {
    const saved = JSON.parse(readLocal('bowling_history') || 'null');
    if (!Array.isArray(saved)) return [];
    const seen = new Set();
    return saved.map(sanitizeGame).filter((g) => {
      if (!g || seen.has(g.id)) return false;
      seen.add(g.id);
      return true;
    });
  } catch { return []; }
};

// Joueur de secours si la liste est vide (ne change jamais d'identité entre deux rendus).
const EMPTY_ROLLS = [];
const EMPTY_PLAYER = { id: 'p1', name: 'Joueur', ball: 'Ma boule', rolls: EMPTY_ROLLS };

// Date courte d'une feuille en attente (dernière modification).
const formatDraftDate = (ts) => {
  if (!ts) return '';
  try {
    return new Date(ts).toLocaleString('fr-FR', {
      day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit',
    });
  } catch {
    return '';
  }
};

const timeAgo = (ts) => {
  if (!ts) return '';
  const diff = Math.max(0, Date.now() - Number(ts));
  const min = Math.round(diff / 60000);
  if (min < 1) return "à l'instant";
  if (min < 60) return `il y a ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `il y a ${h} h`;
  return `il y a ${Math.round(h / 24)} j`;
};

// Petit état de synchronisation toujours visible dans l'en-tête.
function SyncStatusButton({ sync, onClick }) {
  const state = sync.configured ? sync.status.state : 'off';
  const syncing = state === 'syncing';
  const ok = state === 'ok';
  const error = state === 'error';
  const label = !sync.configured
    ? 'Synchronisation désactivée — cliquer pour configurer'
    : syncing
      ? 'Synchronisation en cours…'
      : error
        ? `Synchronisation impossible : ${sync.status.message || 'erreur'}`
        : ok
          ? `Synchronisé ${timeAgo(sync.status.lastSyncAt)}`
          : 'Synchronisation prête';
  const Icon = state === 'off' ? CloudOff : syncing ? Loader2 : Cloud;
  const color = error
    ? 'text-rose-400 border-rose-500/40 bg-rose-500/10'
    : ok
      ? 'text-emerald-400 border-emerald-500/40 bg-emerald-500/10'
      : syncing
        ? 'text-amber-400 border-amber-500/40 bg-amber-500/10'
        : 'text-slate-500 border-slate-800 bg-slate-950 hover:text-slate-300';
  return (
    <button
      onClick={onClick}
      title={label}
      aria-label={label}
      className={`relative shrink-0 h-10 w-10 rounded-xl border flex items-center justify-center transition-all duration-200 active:scale-95 ${color}`}
    >
      <Icon className={`w-5 h-5 ${syncing ? 'animate-spin' : ''}`} />
      {sync.configured && !syncing && (
        <span className={`absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full ring-2 ring-slate-900 ${error ? 'bg-rose-500' : ok ? 'bg-emerald-500' : 'bg-slate-500'}`} />
      )}
      {syncing && (
        <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-amber-400 ring-2 ring-slate-900 animate-pulse" />
      )}
    </button>
  );
}

export default function App() {
  const [activeTab, setActiveTab] = useState('play'); // 'play' | 'stats' | 'history'
  const [focusSync, setFocusSync] = useState(0);
  const [players, setPlayers] = useState(loadPlayers);
  const [currentPlayerIdx, setCurrentPlayerIdx] = useState(0);
  const [newPlayerName, setNewPlayerName] = useState('');
  const [newPlayerBall, setNewPlayerBall] = useState('');
  const [history, setHistory] = useState(loadHistory);
  const [selectedStatsPlayer, setSelectedStatsPlayer] = useState('ALL');
  const [mode, setMode] = useState(() => (readLocal('bowling_mode') === 'competition' ? 'competition' : 'training'));
  const [eventName, setEventName] = useState(() => readLocal('bowling_event') || '');
  const [statsMode, setStatsMode] = useState('ALL'); // ALL | training | competition
  const [statsPeriod, setStatsPeriod] = useState('ALL'); // ALL | 3d | 7d | 1m | 3m | 1y
  const [historyMode, setHistoryMode] = useState('ALL');
  const [historyView, setHistoryView] = useState('games');
  const [toast, setToast] = useState(null);
  const toastTimer = useRef(null);
  const [photoOpen, setPhotoOpen] = useState(false);
  const [draftTick, setDraftTick] = useState(0);
  const [draftToDelete, setDraftToDelete] = useState(null);
  const [sheetReload, setSheetReload] = useState(0);
  const [confirmNewGame, setConfirmNewGame] = useState(false);
  const [photoReset, setPhotoReset] = useState(0);
  const [welcome, setWelcome] = useState(
    () => !readLocal('bowling_onboarded') && !readLocal('bowling_active_players') && !readLocal('bowling_history')
  );
  const [welcomeName, setWelcomeName] = useState('');
  const [welcomeBall, setWelcomeBall] = useState('');
  const { settings, update: updateSettings, reset: resetSettings } = useSettings();
  const updater = useUpdater(settings.autoUpdate);
  // Partie en cours : pas de popup de mise à jour qui gêne, et l'écran reste allumé
  const inProgress = players.some((p) => p.rolls.length > 0 && !getGameState(p.rolls).complete);
  const sync = useSync({ players, setPlayers, history, setHistory, inProgress });
  const autoBackup = useAutoBackup({ players, history, enabled: settings.autoBackup !== false });
  const [dismissedKey, setDismissedKey] = useState(null);
  const updateKey = `${updater.info.state}:${updater.info.build || updater.info.url || ''}`;
  const showUpdate = (updater.info.state === 'ready' || updater.info.state === 'needsFull') && dismissedKey !== updateKey && !inProgress && mode !== 'competition';

  useEffect(() => {
    if (!inProgress || !navigator.wakeLock) return;
    let lock = null;
    let cancelled = false;
    const acquire = async () => {
      try {
        lock = await navigator.wakeLock.request('screen');
        if (cancelled) lock.release().catch(() => {});
      } catch { /* non disponible : sans conséquence */ }
    };
    acquire();
    const onVisible = () => { if (document.visibilityState === 'visible') acquire(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisible);
      if (lock) lock.release().catch(() => {});
    };
  }, [inProgress]);

  useEffect(() => {
    saveLocal('bowling_active_players', JSON.stringify(players));
  }, [players]);

  useEffect(() => {
    saveLocal('bowling_history', JSON.stringify(history));
  }, [history]);

  useEffect(() => {
    setToast(null);
  }, [activeTab]);

  useEffect(() => {
    saveLocal('bowling_mode', mode);
    saveLocal('bowling_event', eventName);
  }, [mode, eventName]);

  // Sécurité : il doit toujours rester au moins un joueur.
  useEffect(() => {
    if (players.length === 0) setPlayers([{ id: 'p1', name: 'Joueur', ball: 'Ma boule', rolls: [] }]);
  }, [players.length]);

  // Le minuteur du message temporaire ne doit pas survivre au composant.
  useEffect(() => () => clearTimeout(toastTimer.current), []);

  // Message temporaire ; avec "undo", un bouton Annuler s'affiche quelques secondes
  const showToast = (msg, undo = null) => {
    clearTimeout(toastTimer.current);
    setToast({ msg, undo });
    toastTimer.current = setTimeout(() => setToast(null), undo ? 7000 : 3000);
  };
  // Ouvre les Paramètres directement sur la section de synchronisation.
  const openSyncSettings = () => {
    setActiveTab('settings');
    setFocusSync((n) => n + 1);
  };
  const restore = (snap) => {
    setPlayers(snap.players);
    setHistory(snap.history);
    setCurrentPlayerIdx(snap.idx);
    setToast(null);
  };
  const snapshot = () => ({ players, history, idx: currentPlayerIdx });

  const finishWelcome = (e) => {
    e.preventDefault();
    setPlayers((ps) => ps.map((p, i) => (i === 0 ? { ...p, name: welcomeName.trim() || p.name, ball: welcomeBall.trim() || p.ball } : p)));
    saveLocal('bowling_onboarded', '1');
    setWelcome(false);
  };

  const activePlayer = players[currentPlayerIdx] || players[0] || EMPTY_PLAYER;
  const gameState = useMemo(() => getGameState(activePlayer.rolls), [activePlayer.rolls]);
  const frames = useMemo(() => calculateFrames(activePlayer.rolls), [activePlayer.rolls]);

  // Feuilles en attente (photo + cases partielles), une par joueur.
  const pendingDrafts = useMemo(() => listDrafts(), [draftTick, activeTab, photoReset]);
  const activeDraft = pendingDrafts.find((d) => !d.archived && d.playerId === activePlayer.id);
  const hasSheetPhoto = !!activeDraft?.hasPhoto;

  // Quilles sélectionnées = celles qui RESTENT debout après le lancer (et non celles qui tombent).
  const [customStanding, setCustomStanding] = useState([]);

  useEffect(() => {
    setCustomStanding([]);
  }, [activePlayer.rolls, currentPlayerIdx, gameState.standingPins]);

  const rackStanding = customStanding.filter((id) => gameState.standingPins.includes(id));
  const rackKnocked = gameState.standingPins.length - rackStanding.length;

  const togglePin = (pinId) => {
    if (gameState.complete) return;
    if (!gameState.standingPins.includes(pinId)) return; // Déjà tombée au lancer précédent
    setCustomStanding((prev) =>
      prev.includes(pinId) ? prev.filter((id) => id !== pinId) : [...prev, pinId]
    );
  };

  const selectAllStanding = () => {
    if (!gameState.complete) setCustomStanding([...gameState.standingPins]);
  };

  const clearStanding = () => {
    if (!gameState.complete) setCustomStanding([]);
  };

  const submitVisualRack = () => {
    if (gameState.complete) return;
    // Les quilles sélectionnées sont celles qui restent debout.
    recordRoll(rackKnocked, false, rackStanding);
  };

  const recordRoll = (pinsCount, foul = false, explicitStanding = null) => {
    if (gameState.complete) return;
    const maxPins = gameState.standingPins.length;
    const validPins = foul ? 0 : Math.min(Math.max(0, pinsCount), maxPins);

    // Determine remaining pins if entered via keypad
    let standingAfter = explicitStanding ? [...explicitStanding] : explicitStanding;
    if (!standingAfter) {
      if (validPins === maxPins) {
        standingAfter = [];
      } else {
        // Knock down from front (1 -> 10) realistically
        const sortedStanding = [...gameState.standingPins].sort((a, b) => a - b);
        standingAfter = sortedStanding.slice(validPins);
      }
    }

    const newRoll = { pins: validPins, foul, standingAfter };
    const nextRolls = [...activePlayer.rolls, newRoll];
    setToast(null); // un ancien message "Annuler" ne doit plus s'appliquer

    // Dernier lancer de la partie : enregistrement automatique dans l'historique
    let entry = null;
    if (getGameState(nextRolls).complete) {
      const nf = calculateFrames(nextRolls);
      const total = nf[9]?.score ?? nf.reduce((acc, f) => (f.score !== null ? f.score : acc), 0);
      entry = {
        id: `g-${Date.now()}`,
        date: new Date().toISOString().split('T')[0],
        player: activePlayer.name,
        ball: activePlayer.ball,
        total,
        rolls: nextRolls,
        mode,
        event: mode === 'competition' ? eventName.trim() : '',
      };
      setHistory((h) => [entry, ...h]);
    }
    const updatedPlayers = players.map((p, idx) =>
      idx === currentPlayerIdx ? { ...p, rolls: nextRolls, savedId: entry ? entry.id : p.savedId } : p
    );
    setPlayers(updatedPlayers);
    if (entry) {
      const pid = activePlayer.id;
      showToast(`${activePlayer.name} : ${entry.total} pts, partie enregistrée (${mode === 'competition' ? 'compétition' : 'entraînement'})`, () => {
        setHistory((h) => h.filter((g) => g.id !== entry.id));
        setPlayers((ps) => ps.map((p) => (p.id === pid ? { ...p, rolls: p.rolls.slice(0, -1), savedId: null } : p)));
      });
    }

    // Auto-advance to next player after frame completes in multiplayer
    if (updatedPlayers.length > 1) {
      const nextState = getGameState([...activePlayer.rolls, newRoll]);
      if (nextState.frame !== gameState.frame || nextState.complete) {
        setCurrentPlayerIdx((prev) => (prev + 1) % updatedPlayers.length);
      }
    }
  };

  const undoLastRoll = () => {
    if (activePlayer.rolls.length === 0) return;
    // Si la partie venait d'être enregistrée automatiquement, on la retire aussi de l'historique
    if (activePlayer.savedId) setHistory((h) => h.filter((g) => g.id !== activePlayer.savedId));
    setPlayers(players.map((p, idx) =>
      idx === currentPlayerIdx ? { ...p, rolls: p.rolls.slice(0, -1), savedId: null } : p
    ));
  };

  // Efface la partie en cours (avec possibilité d'annuler pendant quelques secondes)
  const resetCurrentGame = () => {
    if (activePlayer.rolls.length === 0) return;
    const snap = snapshot();
    setPlayers(players.map((p, idx) =>
      idx === currentPlayerIdx ? { ...p, rolls: [], savedId: null } : p
    ));
    showToast('Partie effacée', () => restore(snap));
  };

  // Met la feuille active de côté avant une nouvelle partie : elle reste dans
  // la file d'attente au lieu d'être effacée. Si la copie échoue, on garde la
  // feuille active pour ne rien perdre.
  const detachCurrentSheet = async () => {
    const res = await archiveActiveDraft(activePlayer.id, activePlayer.name);
    if (res.ok) setPhotoReset((n) => n + 1);
    else showToast('Feuille conservée dans les feuilles en attente');
    setDraftTick((n) => n + 1);
    return res.ok;
  };

  // Partie terminée (déjà enregistrée) : on repart sur une feuille vierge
  const startNewGame = async () => {
    await detachCurrentSheet();
    setPlayers(players.map((p, idx) =>
      idx === currentPlayerIdx ? { ...p, rolls: [], savedId: null } : p
    ));
    setCustomStanding([]);
  };

  // Nouvelle partie demandée alors que la partie en cours n'est pas terminée
  // (lancers partiels, photo/brouillon de feuille…). On demande confirmation
  // pour ne pas effacer une saisie par erreur.
  const requestNewGame = () => {
    if (activePlayer.rolls.length === 0 && !hasSheetPhoto) return;
    setConfirmNewGame(true);
  };

  const beginBlankGame = async () => {
    setConfirmNewGame(false);
    await detachCurrentSheet();
    setPlayers(players.map((p, idx) =>
      idx === currentPlayerIdx ? { ...p, rolls: [], savedId: null } : p
    ));
    setCustomStanding([]);
    setDraftTick((n) => n + 1);
    showToast('Nouvelle partie prête');
  };

  // Cas rare : partie terminée mais pas encore enregistrée (ancienne version)
  const saveGameToHistory = () => {
    const finalFrame = frames[9];
    const totalScore = finalFrame?.score ?? frames.reduce((acc, f) => (f.score !== null ? f.score : acc), 0);
    if (activePlayer.rolls.length === 0) return;
    const entry = {
      id: `g-${Date.now()}`,
      date: new Date().toISOString().split('T')[0],
      player: activePlayer.name,
      ball: activePlayer.ball,
      total: totalScore,
      rolls: activePlayer.rolls,
      mode,
      event: mode === 'competition' ? eventName.trim() : '',
    };
    setHistory((h) => [entry, ...h]);
    setPlayers(players.map((p, idx) => (idx === currentPlayerIdx ? { ...p, savedId: entry.id } : p)));
    showToast(`Partie de ${activePlayer.name} (${totalScore} pts) enregistrée`);
  };

  // Remplit la partie en cours depuis la photo (lancers déjà calculés).
  const applyParsedGame = (rolls) => {
    if (!Array.isArray(rolls) || !rolls.length) return;
    const snap = snapshot();
    const pid = activePlayer.id;
    const finished = getGameState(rolls).complete;
    let entry = null;
    if (finished) {
      const nf = calculateFrames(rolls);
      const total = nf[9]?.score ?? nf.reduce((acc, f) => (f.score !== null ? f.score : acc), 0);
      entry = {
        id: `g-${Date.now()}`,
        date: new Date().toISOString().split('T')[0],
        player: activePlayer.name,
        ball: activePlayer.ball,
        total,
        rolls,
        mode,
        event: mode === 'competition' ? eventName.trim() : '',
      };
    }

    setHistory((h) => {
      const cleaned = activePlayer.savedId ? h.filter((g) => g.id !== activePlayer.savedId) : h;
      return entry ? [entry, ...cleaned] : cleaned;
    });
    setPlayers((ps) => ps.map((p) => (p.id === pid ? { ...p, rolls, savedId: entry ? entry.id : null } : p)));
    setCustomStanding([]);
    setPhotoOpen(false);
    // Partie validée : la feuille n'est plus « en attente », mais la photo et
    // les cases restent consultables si on rouvre la feuille.
    if (finished) markDraftApplied(pid);
    setDraftTick((n) => n + 1);
    showToast(
      entry ? `Photo appliquée : ${entry.total} pts` : 'Photo appliquée à la partie',
      () => restore(snap)
    );
  };

  // Reprend une feuille en attente depuis l'historique : on sélectionne le
  // joueur concerné puis on rouvre sa feuille (photo + cases). Une feuille
  // archivée est d'abord remise dans le brouillon actif du joueur.
  const resumeDraft = async (draft) => {
    const idx = players.findIndex((p) => p.id === draft.playerId);
    if (idx < 0) {
      showToast("Ce joueur n'existe plus");
      return;
    }
    setConfirmNewGame(false);
    setDraftToDelete(null);
    if (draft.archived) {
      const ok = await restorePendingDraft(draft);
      if (!ok) {
        showToast('Impossible de reprendre cette feuille');
        return;
      }
    }
    setCurrentPlayerIdx(idx);
    setActiveTab('play');
    setSheetReload((n) => n + 1);
    setDraftTick((n) => n + 1);
    setPhotoOpen(true);
  };

  const deleteDraft = async (draft) => {
    await removePendingDraft(draft);
    if (!draft.archived && draft.playerId === activePlayer.id) setPhotoReset((n) => n + 1);
    setDraftToDelete(null);
    setDraftTick((n) => n + 1);
    showToast('Feuille en attente supprimée');
  };

  const addPlayer = (e) => {
    e.preventDefault();
    if (!newPlayerName.trim()) return;
    const newP = {
      id: `p-${Date.now()}`,
      name: newPlayerName.trim(),
      ball: newPlayerBall.trim() || 'Boule Maison',
      rolls: []
    };
    setPlayers([...players, newP]);
    setCurrentPlayerIdx(players.length);
    setNewPlayerName('');
  };

  const removePlayer = (idx) => {
    if (players.length <= 1) return;
    const snap = snapshot();
    const name = players[idx].name;
    const remaining = players.filter((_, i) => i !== idx);
    setPlayers(remaining);
    setCurrentPlayerIdx((cur) => {
      if (cur > idx) return cur - 1;
      if (cur === idx) return Math.min(idx, remaining.length - 1);
      return cur;
    });
    showToast(`${name} retiré`, () => restore(snap));
  };

  const clearDemo = () => {
    const snap = snapshot();
    setHistory((h) => h.filter((g) => !/^g-[123]$/.test(g.id)));
    showToast("Parties d'exemple supprimées", () => restore(snap));
  };

  // Continuous Statistics Engine
  const stats = useMemo(() => {
    const periodStart = statsPeriodStart(statsPeriod);
    const filteredGames = history.filter(
      (g) => (selectedStatsPlayer === 'ALL' || g.player === selectedStatsPlayer) &&
        (statsMode === 'ALL' || gameMode(g) === statsMode) &&
        inStatsPeriod(g, periodStart)
    );

    if (filteredGames.length === 0) {
      return null;
    }

    const scores = filteredGames.map((g) => g.total);
    const avg = (scores.reduce((a, b) => a + b, 0) / scores.length).toFixed(1);
    const highGame = Math.max(...scores);
    const lowGame = Math.min(...scores);

    // Best 3-game series
    let bestSeries = 0;
    const chrono = [...filteredGames].reverse();
    for (let i = 0; i <= chrono.length - 3; i++) {
      const s = chrono[i].total + chrono[i + 1].total + chrono[i + 2].total;
      if (s > bestSeries) bestSeries = s;
    }

    let totalFrames = 0;
    let strikes = 0;
    let spares = 0;
    let opens = 0;
    let splits = 0;
    let splitsConverted = 0;
    let firstBallPinsSum = 0;
    let firstBallCount = 0;

    // Leave conversions (e.g., Pin 10, Pin 7, Multi-pin)
    const leaveStats = {
      'Quille 10': { attempts: 0, converted: 0 },
      'Quille 7': { attempts: 0, converted: 0 },
      'Autres 1 quille': { attempts: 0, converted: 0 },
      'Multi-quilles': { attempts: 0, converted: 0 },
      'Splits': { attempts: 0, converted: 0 }
    };

    // Frame-by-frame average points
    const frameTotals = Array(10).fill(0);
    const frameCounts = Array(10).fill(0);

    filteredGames.forEach((g) => {
      const gFrames = calculateFrames(g.rolls);
      let prevScore = 0;
      gFrames.forEach((f, idx) => {
        if (f.score !== null) {
          frameTotals[idx] += f.score - prevScore;
          frameCounts[idx] += 1;
          prevScore = f.score;
        }
        totalFrames++;
        if (f.isStrike) {
          strikes++;
          firstBallPinsSum += 10;
          firstBallCount++;
        } else if (f.rolls.length > 0) {
          const r1 = f.rolls[0];
          const p1 = r1.foul ? 0 : r1.pins;
          firstBallPinsSum += p1;
          firstBallCount++;

          if (f.isSpare) spares++;
          else opens++;

          const standing = r1.standingAfter || [];
          if (f.isSplit) {
            splits++;
            leaveStats['Splits'].attempts++;
            if (f.isSpare) {
              splitsConverted++;
              leaveStats['Splits'].converted++;
            }
          } else if (standing.length === 1) {
            if (standing[0] === 10) {
              leaveStats['Quille 10'].attempts++;
              if (f.isSpare) leaveStats['Quille 10'].converted++;
            } else if (standing[0] === 7) {
              leaveStats['Quille 7'].attempts++;
              if (f.isSpare) leaveStats['Quille 7'].converted++;
            } else {
              leaveStats['Autres 1 quille'].attempts++;
              if (f.isSpare) leaveStats['Autres 1 quille'].converted++;
            }
          } else if (standing.length > 1) {
            leaveStats['Multi-quilles'].attempts++;
            if (f.isSpare) leaveStats['Multi-quilles'].converted++;
          }
        }
      });
    });

    const strikePct = totalFrames ? ((strikes / totalFrames) * 100).toFixed(1) : '0.0';
    const sparePct = (totalFrames - strikes) > 0
      ? ((spares / (totalFrames - strikes)) * 100).toFixed(1)
      : '0.0';
    const openPct = totalFrames ? ((opens / totalFrames) * 100).toFixed(1) : '0.0';
    const splitConvPct = splits > 0 ? ((splitsConverted / splits) * 100).toFixed(1) : '0.0';
    const firstBallAvg = firstBallCount > 0 ? (firstBallPinsSum / firstBallCount).toFixed(2) : '0.00';

    const frameAvgs = frameTotals.map((t, i) => (frameCounts[i] ? (t / frameCounts[i]).toFixed(1) : 0));

    return {
      gamesCount: filteredGames.length,
      avg,
      highGame,
      lowGame,
      bestSeries,
      strikePct,
      sparePct,
      openPct,
      splitConvPct,
      firstBallAvg,
      strikes,
      spares,
      opens,
      splits,
      splitsConverted,
      leaveStats,
      frameAvgs,
      chronoGames: chrono.slice(-12)
    };
  }, [history, selectedStatsPlayer, statsMode, statsPeriod]);

  // Comparaison entraînement / compétition (selon le joueur et la période choisis)
  const modeCompare = useMemo(() => {
    const periodStart = statsPeriodStart(statsPeriod);
    const base = history.filter(
      (g) => (selectedStatsPlayer === 'ALL' || g.player === selectedStatsPlayer) && inStatsPeriod(g, periodStart)
    );
    const calc = (m) => {
      const gs = base.filter((g) => gameMode(g) === m);
      if (!gs.length) return null;
      const t = gs.map((g) => g.total);
      return { count: gs.length, avg: t.reduce((a, b) => a + b, 0) / t.length, best: Math.max(...t) };
    };
    const training = calc('training');
    const competition = calc('competition');
    return { training, competition, diff: training && competition ? competition.avg - training.avg : null };
  }, [history, selectedStatsPlayer, statsPeriod]);

  const shownHistory = useMemo(
    () => history.filter((g) => historyMode === 'ALL' || gameMode(g) === historyMode),
    [history, historyMode]
  );

  // Les frames de l'historique ne sont recalculées que si les parties changent
  // (évite de ralentir l'affichage quand un message ou un menu s'ouvre).
  const shownHistoryFrames = useMemo(() => {
    const map = new Map();
    shownHistory.forEach((g) => map.set(g.id, calculateFrames(g.rolls)));
    return map;
  }, [shownHistory]);

  const uniquePlayers = useMemo(() => {
    const names = new Set(history.map((h) => h.player));
    players.forEach((p) => names.add(p.name));
    return Array.from(names);
  }, [history, players]);

  const currentTotal = useMemo(() => {
    for (let i = 9; i >= 0; i--) {
      if (frames[i].score !== null) return frames[i].score;
    }
    return 0;
  }, [frames]);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 font-sans pb-12">
      {/* Toast Notification */}
      {toast && (
        <div key={toast.msg} className="toast-in fixed bottom-5 left-1/2 -translate-x-1/2 z-50 w-max max-w-[92vw] bg-emerald-600 text-white pl-5 pr-3 py-3 rounded-xl shadow-2xl flex items-center gap-3 font-medium">
          <Award className="w-5 h-5 shrink-0" />
          <span className="text-sm">{toast.msg}</span>
          {toast.undo && (
            <button
              onClick={() => { toast.undo(); setToast(null); }}
              className="bg-white/20 hover:bg-white/30 px-3 py-1.5 rounded-lg text-sm font-bold"
            >
              Annuler
            </button>
          )}
        </div>
      )}

      {/* Top Navigation */}
      <header className="bg-slate-900/85 backdrop-blur-md border-b border-slate-800 sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 py-3 flex flex-wrap items-center gap-3">
          <div className="order-1 flex min-w-0 flex-1 items-center gap-3 sm:flex-none">
            <div className="shrink-0 bg-gradient-to-br from-amber-500 to-orange-600 p-2.5 rounded-xl shadow-lg shadow-orange-500/20">
              <Disc className="w-6 h-6 text-white" />
            </div>
            <div className="min-w-0">
              <h1 className="truncate text-base font-bold tracking-tight text-white sm:text-lg">Bowling Score & Analytics</h1>
              <p className="hidden sm:block text-xs text-slate-400">Suivi officiel 10 frames & statistiques continues</p>
            </div>
          </div>

          <div className="order-2 ml-auto shrink-0 sm:order-3 sm:ml-0">
            <SyncStatusButton sync={sync} onClick={openSyncSettings} />
          </div>

          <nav className="order-3 flex w-full max-w-full gap-1 overflow-x-auto rounded-xl border border-slate-800 bg-slate-950 p-1 sm:order-2 sm:ml-auto sm:w-auto">
            <button
              onClick={() => setActiveTab('play')}
              className={`flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-2 text-xs font-medium transition-all duration-200 sm:flex-none sm:gap-2 sm:px-4 sm:text-sm ${
                activeTab === 'play'
                  ? 'bg-amber-500 text-slate-950 shadow'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Target className="w-4 h-4 shrink-0" />
              <span className="sm:hidden">Piste</span>
              <span className="hidden sm:inline">Piste & Score</span>
            </button>
            <button
              onClick={() => setActiveTab('stats')}
              className={`flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-2 text-xs font-medium transition-all duration-200 sm:flex-none sm:gap-2 sm:px-4 sm:text-sm ${
                activeTab === 'stats'
                  ? 'bg-amber-500 text-slate-950 shadow'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <BarChart3 className="w-4 h-4 shrink-0" />
              <span className="sm:hidden">Stats</span>
              <span className="hidden sm:inline">Statistiques</span>
            </button>
            <button
              onClick={() => { setActiveTab('history'); setHistoryView('games'); }}
              className={`flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-2 text-xs font-medium transition-all duration-200 sm:flex-none sm:gap-2 sm:px-4 sm:text-sm ${
                activeTab === 'history'
                  ? 'bg-amber-500 text-slate-950 shadow'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <History className="w-4 h-4 shrink-0" />
              <span className="sm:hidden">Histo ({history.length})</span>
              <span className="hidden sm:inline">Historique ({history.length})</span>
            </button>
            <button
              onClick={() => setActiveTab('settings')}
              aria-label="Paramètres"
              className={`flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-2 text-xs font-medium transition-all duration-200 sm:flex-none sm:gap-2 sm:px-4 sm:text-sm ${
                activeTab === 'settings'
                  ? 'bg-amber-500 text-slate-950 shadow'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <SettingsIcon className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline">Paramètres</span>
            </button>
          </nav>
        </div>
      </header>

      {welcome && (
        <div className="fixed inset-0 z-50 bg-slate-950/90 flex items-center justify-center p-4">
          <form onSubmit={finishWelcome} className="pop-in w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4 shadow-2xl">
            <h2 className="text-xl font-bold text-white">Bienvenue !</h2>
            <ul className="text-sm text-slate-300 space-y-1.5 list-disc pl-5">
              <li>À chaque lancer, touche les quilles qui restent debout, ou saisis le chiffre correspondant.</li>
              <li>La partie s'enregistre toute seule à la fin.</li>
              <li>Une erreur ? Appuie sur « Annuler » juste après.</li>
            </ul>
            <div className="space-y-2">
              <input
                type="text"
                value={welcomeName}
                onChange={(e) => setWelcomeName(e.target.value)}
                placeholder="Ton prénom ou pseudo"
                autoFocus
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-amber-500"
              />
              <input
                type="text"
                value={welcomeBall}
                onChange={(e) => setWelcomeBall(e.target.value)}
                placeholder="Ta boule (facultatif)"
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-amber-500"
              />
            </div>
            <button type="submit" className="w-full bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold py-2.5 rounded-xl transition">
              Commencer
            </button>
          </form>
        </div>
      )}

      {showUpdate && (
        <div className="pop-in fixed z-50 bottom-4 left-4 right-4 sm:left-auto sm:right-4 sm:w-96 bg-slate-900 border border-amber-500 rounded-2xl shadow-2xl p-4">
          <div className="flex items-start gap-3">
            <div className="bg-amber-500 text-slate-950 rounded-xl p-2 shrink-0">
              <Download className="w-5 h-5" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="font-bold text-white text-sm">
                {updater.info.state === 'ready' ? 'Mise à jour disponible' : 'Nouvelle version complète disponible'}
              </p>
              <p className="text-xs text-slate-400 mt-0.5">
                {updater.info.state === 'ready'
                  ? "Elle s'installe en quelques secondes et l'application redémarre. Vos données sont conservées."
                  : "Cette mise à jour demande de réinstaller l'application."}
              </p>
              <div className="flex items-center gap-2 mt-3">
                <button
                  onClick={updater.info.state === 'ready' ? updater.apply : () => openExternal(updater.info.url)}
                  disabled={updater.applying}
                  className="bg-amber-500 hover:bg-amber-400 disabled:opacity-60 text-slate-950 px-3.5 py-2 rounded-xl text-sm font-bold transition"
                >
                  {updater.applying ? 'Redémarrage…' : updater.info.state === 'ready' ? 'Mettre à jour et redémarrer' : 'Télécharger'}
                </button>
                <button onClick={() => setDismissedKey(updateKey)} className="text-slate-400 hover:text-white text-sm px-2">
                  Plus tard
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <main className="max-w-7xl mx-auto px-4 pt-6">
        <div key={activeTab} className="tab-panel">
        {activeTab === 'settings' && (
          <SettingsPanel settings={settings} update={updateSettings} reset={resetSettings} updater={updater}
            data={{ players, history }}
            hasDemo={history.some((g) => /^g-[123]$/.test(g.id))}
            onClearDemo={clearDemo}
            sync={sync}
            autoBackup={autoBackup}
            focusSync={focusSync}
            onRestore={(m) => { setHistory(m.history); setPlayers(m.players); showToast('Sauvegarde restaurée'); }} />
        )}

        {/* TAB 1: SCOREBOARD & INPUT */}
        {activeTab === 'play' && (
          <div className="space-y-6">
            {/* Mode : entraînement ou compétition */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex flex-wrap items-center gap-3">
              <div className="flex bg-slate-950 p-1 rounded-xl border border-slate-800">
                {[['training', 'Entraînement', Dumbbell], ['competition', 'Compétition', Trophy]].map(([k, label, Icon]) => (
                  <button
                    key={k}
                    onClick={() => setMode(k)}
                    disabled={inProgress && mode !== k}
                    className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition disabled:opacity-40 ${
                      mode === k ? 'bg-amber-500 text-slate-950 shadow' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    {label}
                  </button>
                ))}
              </div>
              {mode === 'competition' ? (
                <input
                  type="text"
                  value={eventName}
                  onChange={(e) => setEventName(e.target.value)}
                  placeholder="Nom de la compétition (ex : Open de Lyon)"
                  className="flex-1 min-w-[14rem] bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-amber-500"
                />
              ) : (
                <span className="text-xs text-slate-400">Ces parties sont comptées à part de vos compétitions.</span>
              )}
              {inProgress && <span className="text-xs text-slate-500">Terminez la partie en cours pour changer de mode.</span>}
            </div>

            {/* Player Selector & Arsenal Bar */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-2">
                <Users className="w-5 h-5 text-amber-500 mr-1" />
                {players.map((p, idx) => (
                  <div
                    key={p.id}
                    className={`flex items-center gap-2 px-3.5 py-2 rounded-xl border cursor-pointer transition ${
                      idx === currentPlayerIdx
                        ? 'bg-amber-500/15 border-amber-500 text-amber-300'
                        : 'bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700'
                    }`}
                    onClick={() => { setConfirmNewGame(false); setCurrentPlayerIdx(idx); }}
                  >
                    <div>
                      <div className="text-sm font-bold">{p.name}</div>
                      <div className="text-[11px] opacity-75">{p.ball}</div>
                    </div>
                    {players.length > 1 && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          removePlayer(idx);
                        }}
                        className="text-slate-500 hover:text-rose-400 ml-1"
                        title="Retirer le joueur"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>

              <form onSubmit={addPlayer} className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  placeholder="Nom du joueur..."
                  value={newPlayerName}
                  onChange={(e) => setNewPlayerName(e.target.value)}
                  className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-1.5 text-sm focus:outline-none focus:border-amber-500"
                />
                <input
                  type="text"
                  placeholder="Boule (ex: Phaze II)"
                  value={newPlayerBall}
                  onChange={(e) => setNewPlayerBall(e.target.value)}
                  className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-1.5 text-sm w-40 focus:outline-none focus:border-amber-500"
                />
                <button
                  type="submit"
                  className="bg-slate-800 hover:bg-slate-700 text-white px-3 py-1.5 rounded-xl text-sm font-medium flex items-center gap-1 transition"
                >
                  <Plus className="w-4 h-4" /> Ajouter
                </button>
              </form>
            </div>

            {/* Official 10-Frame Scoreboard */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-xl">
              <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
                <div>
                  <span className="text-xs uppercase tracking-wider text-amber-500 font-semibold">
                    Feuille de match en direct
                  </span>
                  <h2 className="text-xl font-bold text-white flex items-center gap-2">
                    {activePlayer.name}
                    <span className="text-xs font-normal bg-slate-800 text-slate-300 px-2.5 py-0.5 rounded-full">
                      {activePlayer.ball}
                    </span>
                  </h2>
                </div>
                <div className="flex items-center gap-2 sm:gap-4">
                  <button
                    onClick={() => setPhotoOpen(true)}
                    title="Photographier la feuille de score"
                    className="relative flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-sm font-medium text-white transition"
                  >
                    <CameraIcon className="w-4 h-4" />
                    <span className="hidden sm:inline">Photo</span>
                    {hasSheetPhoto && (
                      <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-emerald-400 border-2 border-slate-900" />
                    )}
                  </button>
                  <div className="text-right">
                    <div className="text-xs text-slate-400">Score Actuel</div>
                    <div className="text-3xl font-black text-amber-400">{currentTotal}</div>
                  </div>
                </div>
              </div>

              {/* Frames Grid */}
              <div className="grid grid-cols-5 lg:grid-cols-10 gap-2">
                {frames.map((f) => {
                  const isCurrent = !gameState.complete && gameState.frame === f.frame;
                  return (
                    <div
                      key={f.frame}
                      className={`rounded-xl border overflow-hidden flex flex-col justify-between transition ${
                        isCurrent
                          ? 'border-amber-500 bg-slate-800/80 ring-2 ring-amber-500/30'
                          : 'border-slate-800 bg-slate-950'
                      }`}
                    >
                      {/* Frame Header */}
                      <div className={`text-center text-xs font-bold py-1 ${
                        isCurrent ? 'bg-amber-500 text-slate-950' : 'bg-slate-900 text-slate-400'
                      }`}>
                        Frame {f.frame}
                      </div>

                      {/* Rolls Box */}
                      <div className={`grid ${f.frame === 10 ? 'grid-cols-3' : 'grid-cols-2'} border-b border-slate-800 text-center font-mono font-bold text-sm h-9`}>
                        <div className="flex items-center justify-center border-r border-slate-800">
                          {f.isSplit ? (
                            <span className="w-6 h-6 rounded-full border-2 border-rose-500 text-rose-400 flex items-center justify-center text-xs">
                              {f.display[0]}
                            </span>
                          ) : (
                            <span className={f.display[0] === 'X' ? 'text-amber-400' : ''}>{f.display[0]}</span>
                          )}
                        </div>
                        <div className={`flex items-center justify-center ${f.frame === 10 ? 'border-r border-slate-800' : ''}`}>
                          <span className={
                            f.display[1] === 'X' ? 'text-amber-400' :
                            f.display[1] === '/' ? 'text-emerald-400' : ''
                          }>
                            {f.display[1]}
                          </span>
                        </div>
                        {f.frame === 10 && (
                          <div className="flex items-center justify-center">
                            <span className={
                              f.display[2] === 'X' ? 'text-amber-400' :
                              f.display[2] === '/' ? 'text-emerald-400' : ''
                            }>
                              {f.display[2]}
                            </span>
                          </div>
                        )}
                      </div>

                      {/* Cumulative Score */}
                      <div className="h-10 flex items-center justify-center text-lg font-extrabold text-white">
                        {f.score !== null ? f.score : ''}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Action Controls */}
              <div className="flex flex-wrap items-center justify-between gap-3 mt-5 pt-4 border-t border-slate-800">
                <div className="flex items-center gap-2">
                  <button
                    onClick={undoLastRoll}
                    disabled={activePlayer.rolls.length === 0}
                    className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-sm font-medium transition"
                  >
                    <RotateCcw className="w-4 h-4" /> Annuler lancer
                  </button>
                  <button
                    onClick={resetCurrentGame}
                    disabled={activePlayer.rolls.length === 0 || gameState.complete}
                    className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-rose-950 hover:text-rose-300 disabled:opacity-40 text-sm font-medium transition"
                  >
                    <Trash2 className="w-4 h-4" /> Réinitialiser
                  </button>
                </div>

                {gameState.complete ? (
                  activePlayer.savedId ? (
                    <button
                      onClick={startNewGame}
                      className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm shadow-lg transition"
                    >
                      <RotateCcw className="w-4 h-4" /> Nouvelle partie
                    </button>
                  ) : (
                    <button
                      onClick={saveGameToHistory}
                      className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm shadow-lg shadow-emerald-600/20 transition"
                    >
                      <Save className="w-4 h-4" /> Enregistrer la partie dans les stats
                    </button>
                  )
                ) : (activePlayer.rolls.length > 0 || hasSheetPhoto) && (
                  <button
                    onClick={requestNewGame}
                    className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm shadow-lg transition"
                  >
                    <RotateCcw className="w-4 h-4" /> Nouvelle partie
                  </button>
                )}
              </div>

              {confirmNewGame && (
                <div className="mt-3 bg-amber-500/10 border border-amber-500/60 rounded-xl p-3 text-sm">
                  <p className="text-amber-200 font-medium">
                    Démarrer une nouvelle partie ?
                    {hasSheetPhoto
                      ? ' Les lancers en cours seront effacés. La feuille avec photo sera conservée dans les feuilles en attente.'
                      : ' Les lancers en cours seront effacés.'}
                  </p>
                  <div className="flex gap-2 mt-2">
                    <button onClick={beginBlankGame} className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm">
                      Oui, nouvelle partie
                    </button>
                    <button onClick={() => setConfirmNewGame(false)} className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-sm">
                      Annuler
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Interactive Input Area: Pin Deck + Dynamic Keypad */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Visual 10-Pin Triangle */}
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5">
                <div className="flex items-center justify-between mb-3">
                  <div>
                    <h3 className="font-bold text-white flex items-center gap-2">
                      <CircleDot className="w-4 h-4 text-amber-500" />
                      Sélecteur Visuel des Quilles (Leaves & Splits)
                    </h3>
                    <p className="text-xs text-slate-400">
                      Touchez les quilles qui restent debout après ce lancer. Les autres sont comptées comme abattues.
                    </p>
                  </div>
                  {isSplit(rackStanding) && (
                    <span className="shrink-0 whitespace-nowrap px-2.5 py-1 rounded-full bg-rose-500/20 border border-rose-500 text-rose-400 text-xs font-bold">
                      SPLIT DÉTECTÉ
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-400 mb-2">
                  <span className="flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded-full bg-white border-2 border-rose-600 inline-block" />
                    Reste debout
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded-full bg-amber-500/30 border border-amber-500 inline-block" />
                    Tombée
                  </span>
                </div>

                <div className="bg-slate-950 border border-slate-800/80 rounded-xl p-6 flex flex-col items-center justify-center my-3">
                  <div className="relative w-64 h-56">
                    {PIN_POSITIONS.map((pin) => {
                      const available = gameState.standingPins.includes(pin.id);
                      const remains = rackStanding.includes(pin.id);
                      const top = pin.row * 52 + 8;
                      const left = pin.col * 64 + 16;

                      return (
                        <button
                          key={pin.id}
                          disabled={!available || gameState.complete}
                          onClick={() => togglePin(pin.id)}
                          aria-pressed={remains}
                          title={available ? `Quille ${pin.id} : ${remains ? 'reste debout' : 'tombée'}` : `Quille ${pin.id} : déjà tombée`}
                          style={{ top: `${top}px`, left: `${left}px` }}
                          className={`absolute w-11 h-11 rounded-full font-bold text-sm flex items-center justify-center transition-all transform ${
                            !available
                              ? 'bg-slate-900 border border-slate-800 text-slate-700 opacity-30 cursor-not-allowed'
                              : remains
                              ? 'bg-white text-slate-950 border-4 border-rose-600 shadow-lg hover:scale-105'
                              : 'bg-amber-500/20 border-2 border-amber-500 text-amber-400 scale-90 hover:scale-95'
                          }`}
                        >
                          {pin.id}
                        </button>
                      );
                    })}
                  </div>
                  <div className="text-xs text-slate-400 mt-2 text-center">
                    Restantes :{' '}
                    <strong className="text-white">
                      {rackStanding.length > 0 ? [...rackStanding].sort((a, b) => a - b).join(', ') : 'Aucune'}
                    </strong>{' '}
                    | Abattues : <strong className="text-amber-400">{rackKnocked}</strong>
                  </div>
                </div>

                <div className="flex gap-2">
                  <button
                    onClick={selectAllStanding}
                    disabled={gameState.complete}
                    className="flex-1 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 text-xs font-medium transition"
                  >
                    Toutes restent
                  </button>
                  <button
                    onClick={clearStanding}
                    disabled={gameState.complete}
                    className="flex-1 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 text-xs font-medium transition"
                  >
                    Toutes tombent
                  </button>
                </div>
                <button
                  onClick={submitVisualRack}
                  disabled={gameState.complete}
                  className="w-full mt-2 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-slate-950 font-bold text-sm transition"
                >
                  Valider : {rackStanding.length} restante{rackStanding.length > 1 ? 's' : ''} — {rackKnocked} abattue{rackKnocked > 1 ? 's' : ''}
                </button>
              </div>

              {/* Quick Keypad */}
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 flex flex-col justify-between">
                <div>
                  <h3 className="font-bold text-white mb-1">Saisie Rapide au Clavier</h3>
                  <p className="text-xs text-slate-400 mb-4">
                    {gameState.complete
                      ? (activePlayer.savedId
                        ? 'Partie terminée et enregistrée dans vos statistiques.'
                        : 'Partie terminée ! Enregistrez votre score pour mettre à jour vos statistiques.')
                      : `Frame ${gameState.frame} — Lancer ${gameState.ball} (${gameState.standingPins.length} quilles debout)`}
                  </p>

                  <div className="grid grid-cols-4 gap-2.5">
                    {Array.from({ length: 11 }, (_, num) => {
                      const max = gameState.standingPins.length;
                      const disabled = gameState.complete || num > max;
                      // Rack neuf : 1er lancer, 3e lancer de la 10e frame, ou
                      // 2e lancer après un strike. Sur un rack entamé (après
                      // une gouttière ou une faute), les 10 quilles = spare.
                      const lastRoll = activePlayer.rolls[activePlayer.rolls.length - 1];
                      const afterStrike = !!lastRoll && !lastRoll.foul && lastRoll.pins === 10;
                      const freshRack =
                        gameState.ball === 1 ||
                        (gameState.frame === 10 && (gameState.ball === 3 || afterStrike));
                      const isStrike = num === 10 && max === 10 && freshRack;
                      const isSpare = !isStrike && num === max && num > 0;

                      let label = num === 0 ? '0 (Gouttière)' : String(num);
                      if (isStrike) label = 'X (Strike)';
                      if (isSpare) label = `/ (Spare - ${num})`;

                      return (
                        <button
                          key={num}
                          disabled={disabled}
                          onClick={() => recordRoll(num, false)}
                          className={`py-3.5 px-2 rounded-xl font-bold text-sm transition ${
                            disabled
                              ? 'bg-slate-950 text-slate-700 border border-slate-900 cursor-not-allowed'
                              : isStrike
                              ? 'bg-amber-500 hover:bg-amber-400 text-slate-950 col-span-2 shadow-lg shadow-amber-500/20'
                              : isSpare
                              ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 col-span-2 shadow-lg shadow-emerald-500/20'
                              : 'bg-slate-800 hover:bg-slate-700 text-white border border-slate-700'
                          }`}
                        >
                          {label}
                        </button>
                      );
                    })}

                    <button
                      disabled={gameState.complete}
                      onClick={() => recordRoll(0, true)}
                      className="py-3.5 px-2 rounded-xl font-bold text-sm bg-rose-950/60 hover:bg-rose-900 text-rose-300 border border-rose-800/60 disabled:opacity-30 transition"
                    >
                      F (Faute)
                    </button>
                  </div>
                </div>

                <div className="mt-6 bg-slate-950 border border-slate-800 rounded-xl p-3.5 text-xs text-slate-400 flex items-center justify-between">
                  <span>Astuce : touchez les quilles qui restent debout à gauche pour suivre vos conversions de quille 10 et vos splits.</span>
                  <ChevronRight className="w-4 h-4 text-amber-500 shrink-0" />
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: CONTINUOUS ANALYTICS & STATS */}
        {activeTab === 'stats' && (
          <div className="space-y-6">
            {/* Filter Header */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-lg font-bold text-white">Analyse Statistique Continue</h2>
                  <p className="text-xs text-slate-400">
                    Calculée automatiquement {STATS_PERIOD_HINTS[statsPeriod]}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <div className="flex bg-slate-950 p-1 rounded-xl border border-slate-800">
                    {[['ALL', 'Tout'], ['training', 'Entraînement'], ['competition', 'Compétition']].map(([k, l]) => (
                      <button
                        key={k}
                        onClick={() => setStatsMode(k)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                          statsMode === k ? 'bg-amber-500 text-slate-950' : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        {l}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-slate-400">Joueur :</span>
                    <select
                      value={selectedStatsPlayer}
                      onChange={(e) => setSelectedStatsPlayer(e.target.value)}
                      className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-amber-500"
                    >
                      <option value="ALL">Tous les joueurs</option>
                      {uniquePlayers.map((name) => (
                        <option key={name} value={name}>{name}</option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {/* Période */}
              <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-800">
                <span className="text-xs text-slate-400 mr-1">Période :</span>
                <div className="flex flex-wrap bg-slate-950 p-1 rounded-xl border border-slate-800 gap-1">
                  {STATS_PERIODS.map(([k, l]) => (
                    <button
                      key={k}
                      onClick={() => setStatsPeriod(k)}
                      aria-pressed={statsPeriod === k}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                        statsPeriod === k ? 'bg-sky-500 text-slate-950' : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {l}
                    </button>
                  ))}
                </div>
                {stats && (
                  <span className="text-xs text-slate-400 sm:ml-auto">
                    {stats.gamesCount} partie{stats.gamesCount > 1 ? 's' : ''} sur la période
                  </span>
                )}
              </div>
            </div>

            {modeCompare.training && modeCompare.competition && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {[['training', 'Entraînement', Dumbbell], ['competition', 'Compétition', Trophy]].map(([k, l, Icon]) => {
                  const m = modeCompare[k];
                  return (
                    <div key={k} className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
                      <div className="flex items-center gap-2 text-sm font-bold text-white mb-3">
                        <Icon className="w-4 h-4 text-amber-500" />
                        {l}
                      </div>
                      <div className="grid grid-cols-3 gap-2 text-center">
                        <div><div className="text-xl font-black text-amber-400">{m.avg.toFixed(1)}</div><div className="text-[11px] text-slate-400">Moyenne</div></div>
                        <div><div className="text-xl font-black text-white">{m.best}</div><div className="text-[11px] text-slate-400">Meilleure</div></div>
                        <div><div className="text-xl font-black text-white">{m.count}</div><div className="text-[11px] text-slate-400">Parties</div></div>
                      </div>
                    </div>
                  );
                })}
                <p className="md:col-span-2 text-xs text-slate-400">
                  Écart de moyenne en compétition par rapport à l'entraînement :{' '}
                  <strong className="text-white">{modeCompare.diff > 0 ? '+' : ''}{modeCompare.diff.toFixed(1)} pts</strong>
                </p>
              </div>
            )}

            {!stats ? (
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-12 text-center text-slate-400">
                Aucune partie enregistrée {statsPeriod === 'ALL' ? 'pour ce filtre' : STATS_PERIOD_HINTS[statsPeriod]}.
                {statsPeriod !== 'ALL' && ' Essaie une période plus large ou choisis « Tout ».'}
                {' '}Joue et sauvegarde une partie pour voir les statistiques !
              </div>
            ) : (
              <>
                {/* Top KPIs */}
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                  <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
                    <div className="text-xs text-slate-400 mb-1">Moyenne Générale</div>
                    <div className="text-3xl font-black text-amber-400">{stats.avg}</div>
                    <div className="text-xs text-slate-500 mt-1">Sur {stats.gamesCount} partie(s)</div>
                  </div>
                  <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
                    <div className="text-xs text-slate-400 mb-1">Meilleur Score</div>
                    <div className="text-3xl font-black text-emerald-400">{stats.highGame}</div>
                    <div className="text-xs text-slate-500 mt-1">Plus bas : {stats.lowGame}</div>
                  </div>
                  <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
                    <div className="text-xs text-slate-400 mb-1">Meilleure Série (3 parties)</div>
                    <div className="text-3xl font-black text-sky-400">
                      {stats.bestSeries > 0 ? stats.bestSeries : '—'}
                    </div>
                    <div className="text-xs text-slate-500 mt-1">
                      {stats.bestSeries > 0 ? `Moy. ${(stats.bestSeries / 3).toFixed(1)}` : 'Min. 3 parties'}
                    </div>
                  </div>
                  <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
                    <div className="text-xs text-slate-400 mb-1">Moy. 1ère Boule</div>
                    <div className="text-3xl font-black text-purple-400">{stats.firstBallAvg}</div>
                    <div className="text-xs text-slate-500 mt-1">Quilles par 1er lancer</div>
                  </div>
                </div>

                {/* Strike / Spare / Open Distribution & Evolution Chart */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  {/* Frame Outcomes */}
                  <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5">
                    <h3 className="font-bold text-white mb-4 flex items-center gap-2">
                      <Trophy className="w-4 h-4 text-amber-500" />
                      Répartition des Frames & Précision
                    </h3>

                    <div className="space-y-4">
                      <div>
                        <div className="flex justify-between text-sm mb-1">
                          <span className="text-amber-400 font-semibold">Strikes ({stats.strikes})</span>
                          <span className="font-bold">{stats.strikePct}%</span>
                        </div>
                        <div className="w-full bg-slate-950 rounded-full h-3 overflow-hidden">
                          <div className="bg-amber-500 h-full rounded-full transition-all duration-500" style={{ width: `${stats.strikePct}%` }} />
                        </div>
                      </div>

                      <div>
                        <div className="flex justify-between text-sm mb-1">
                          <span className="text-emerald-400 font-semibold">Spares convertis ({stats.spares})</span>
                          <span className="font-bold">{stats.sparePct}%</span>
                        </div>
                        <div className="w-full bg-slate-950 rounded-full h-3 overflow-hidden">
                          <div className="bg-emerald-500 h-full rounded-full transition-all duration-500" style={{ width: `${stats.sparePct}%` }} />
                        </div>
                      </div>

                      <div>
                        <div className="flex justify-between text-sm mb-1">
                          <span className="text-rose-400 font-semibold">Frames Ouvertes ({stats.opens})</span>
                          <span className="font-bold">{stats.openPct}%</span>
                        </div>
                        <div className="w-full bg-slate-950 rounded-full h-3 overflow-hidden">
                          <div className="bg-rose-500 h-full rounded-full transition-all duration-500" style={{ width: `${stats.openPct}%` }} />
                        </div>
                      </div>

                      <div>
                        <div className="flex justify-between text-sm mb-1">
                          <span className="text-purple-400 font-semibold">
                            Splits convertis ({stats.splitsConverted}/{stats.splits})
                          </span>
                          <span className="font-bold">{stats.splitConvPct}%</span>
                        </div>
                        <div className="w-full bg-slate-950 rounded-full h-3 overflow-hidden">
                          <div className="bg-purple-500 h-full rounded-full transition-all duration-500" style={{ width: `${stats.splitConvPct}%` }} />
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Score Progression Bar Chart */}
                  <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 flex flex-col justify-between">
                    <h3 className="font-bold text-white mb-4 flex items-center gap-2">
                      <TrendingUp className="w-4 h-4 text-emerald-400" />
                      Évolution des Scores (12 dernières parties)
                    </h3>

                    <div className="h-48 flex items-end gap-2 pt-6 pb-2 px-2 bg-slate-950 rounded-xl border border-slate-800">
                      {stats.chronoGames.map((g) => {
                        const heightPct = Math.max(12, Math.min(100, (g.total / 300) * 100));
                        return (
                          <div key={g.id} className="flex-1 flex flex-col items-center gap-1 h-full justify-end group">
                            <span className="text-[11px] font-bold text-slate-300 group-hover:text-amber-400">
                              {g.total}
                            </span>
                            <div
                              style={{ height: `${heightPct}%` }}
                              className="w-full max-w-[32px] bg-gradient-to-t from-amber-600 to-amber-400 rounded-t-md transition-all group-hover:brightness-110"
                              title={`${g.date} - ${g.player}: ${g.total} pts`}
                            />
                            <span className="text-[9px] text-slate-500 truncate max-w-full">
                              {g.date.slice(5)}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Spare Conversion Breakdown & Frame-by-Frame Consistency */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  {/* Leave Conversions */}
                  <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5">
                    <h3 className="font-bold text-white mb-4">Taux de Conversion par Type de Leave</h3>
                    <div className="space-y-3">
                      {Object.entries(stats.leaveStats).map(([label, data]) => {
                        const pct = data.attempts > 0 ? Math.round((data.converted / data.attempts) * 100) : 0;
                        return (
                          <div key={label} className="bg-slate-950 border border-slate-800/80 rounded-xl p-3 flex items-center justify-between">
                            <div>
                              <div className="text-sm font-semibold text-white">{label}</div>
                              <div className="text-xs text-slate-400">
                                {data.converted} réussi(s) sur {data.attempts} tentative(s)
                              </div>
                            </div>
                            <div className="text-right">
                              <span className={`text-lg font-extrabold ${
                                pct >= 70 ? 'text-emerald-400' : pct >= 40 ? 'text-amber-400' : 'text-slate-400'
                              }`}>
                                {data.attempts > 0 ? `${pct}%` : '—'}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Frame-by-frame average */}
                  <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5">
                    <h3 className="font-bold text-white mb-4">Régularité par Frame (Points moyens gagnés)</h3>
                    <div className="grid grid-cols-5 gap-2.5">
                      {stats.frameAvgs.map((val, idx) => (
                        <div key={idx} className="bg-slate-950 border border-slate-800 rounded-xl p-3 text-center">
                          <div className="text-xs text-slate-400 mb-1">F{idx + 1}</div>
                          <div className="text-lg font-black text-amber-400">{val}</div>
                        </div>
                      ))}
                    </div>
                    <p className="text-xs text-slate-400 mt-4">
                      Permet d'identifier les baisses de régime (ex: fatigue en frames 8-10 ou difficulté de mise en route en frame 1).
                    </p>
                  </div>
                </div>
              </>
            )}
          </div>
        )}

        {/* TAB 3: HISTORY */}
        {activeTab === 'history' && (
          <div className="space-y-5">
            <div className="flex flex-wrap gap-2 bg-slate-900 border border-slate-800 rounded-2xl p-2">
              <button
                onClick={() => setHistoryView('games')}
                className={`flex-1 min-w-[140px] px-3 py-2 rounded-xl text-sm font-bold transition ${
                  historyView === 'games' ? 'bg-amber-500 text-slate-950' : 'text-slate-400 hover:text-white'
                }`}
              >
                Parties enregistrées ({history.length})
              </button>
              <button
                onClick={() => setHistoryView('pending')}
                className={`flex-1 min-w-[140px] px-3 py-2 rounded-xl text-sm font-bold transition ${
                  historyView === 'pending' ? 'bg-amber-500 text-slate-950' : 'text-slate-400 hover:text-white'
                }`}
              >
                Feuilles en attente ({pendingDrafts.length})
              </button>
            </div>

            {historyView === 'pending' && (
              pendingDrafts.length === 0 ? (
                <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5">
                  <h2 className="text-lg font-bold text-white flex items-center gap-2">
                    <CameraIcon className="w-5 h-5 text-amber-500" />
                    Feuilles en attente
                  </h2>
                  <p className="text-sm text-slate-400 mt-2">
                    Aucune feuille en attente. Prends une photo de ta feuille depuis l'onglet Piste & Score : elle sera conservée ici, même sans score saisi.
                  </p>
                </div>
              ) : (
              <div className="bg-slate-900 border border-amber-500/40 rounded-2xl p-5">
                <h2 className="text-lg font-bold text-white flex items-center gap-2">
                  <CameraIcon className="w-5 h-5 text-amber-500" />
                  Feuilles en attente
                </h2>
                <p className="text-xs text-slate-400 mt-1 mb-4">
                  Parties avec une photo ou des cases déjà saisies, pas encore validées. Reprends la saisie quand tu veux.
                </p>
                <div className="grid gap-3 sm:grid-cols-2">
                  {pendingDrafts.map((d) => (
                    <div key={d.id} className="bg-slate-950 border border-slate-800 rounded-xl p-3 flex gap-3">
                      {d.thumb ? (
                        <img src={d.thumb} alt="" className="w-20 h-20 shrink-0 object-cover rounded-lg border border-slate-800" />
                      ) : (
                        <div className="w-20 h-20 shrink-0 rounded-lg border border-dashed border-slate-700 flex items-center justify-center text-slate-600">
                          <CameraIcon className="w-6 h-6" />
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="font-bold text-white truncate">{d.playerName || 'Joueur'}</div>
                            <div className="text-xs text-slate-400 mt-0.5">
                              {d.total !== null ? `${d.total} pts` : `${d.filled}/10 cases`}
                              {d.hasPhoto ? ' · photo' : ''}
                            </div>
                            <div className="text-[11px] text-slate-500 mt-0.5">{formatDraftDate(d.updatedAt)}</div>
                          </div>
                          <button
                            onClick={() => setDraftToDelete(draftToDelete === d.id ? null : d.id)}
                            className="text-slate-500 hover:text-rose-400 p-1"
                            title="Supprimer cette feuille"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                        {draftToDelete === d.id ? (
                          <div className="flex gap-2 mt-2">
                            <button onClick={() => deleteDraft(d)} className="px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold">
                              Supprimer
                            </button>
                            <button onClick={() => setDraftToDelete(null)} className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs">
                              Annuler
                            </button>
                          </div>
                        ) : (
                          <button onClick={() => resumeDraft(d)} className="mt-2 px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold">
                            Reprendre
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
              )
            )}

            {historyView === 'games' && (
              <>
                {pendingDrafts.length > 0 && (
                  <button
                    onClick={() => setHistoryView('pending')}
                    className="w-full flex items-center justify-center gap-2 bg-amber-500/10 border border-amber-500/60 rounded-2xl px-4 py-3 text-sm font-bold text-amber-200 hover:bg-amber-500/20 transition"
                  >
                    <CameraIcon className="w-4 h-4" />
                    {pendingDrafts.length} feuille{pendingDrafts.length > 1 ? 's' : ''} en attente — voir
                  </button>
                )}
                <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <h2 className="text-lg font-bold text-white">Historique des Parties Enregistrées</h2>
              <div className="flex bg-slate-950 p-1 rounded-xl border border-slate-800">
                {[['ALL', 'Tout'], ['training', 'Entraînement'], ['competition', 'Compétition']].map(([k, l]) => (
                  <button
                    key={k}
                    onClick={() => setHistoryMode(k)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                      historyMode === k ? 'bg-amber-500 text-slate-950' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {l}
                  </button>
                ))}
              </div>
            </div>
            {history.length === 0 ? (
              <p className="text-sm text-slate-400">Aucune partie enregistrée pour le moment.</p>
            ) : (
              <div className="space-y-3">
                {shownHistory.length === 0 && (
                  <p className="text-sm text-slate-400">Aucune partie pour ce filtre.</p>
                )}
                {shownHistory.map((g) => {
                  const gFrames = shownHistoryFrames.get(g.id) || [];
                  return (
                    <div key={g.id} className="bg-slate-950 border border-slate-800 rounded-xl p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                        <div className="flex items-center gap-3">
                          <span className="text-2xl font-black text-amber-400">{g.total}</span>
                          <div>
                            <div className="font-bold text-white">{g.player}</div>
                            <div className="text-xs text-slate-400">{g.date} • {g.ball} •{' '}
                              <span className={gameMode(g) === 'competition' ? 'text-amber-400 font-medium' : ''}>
                                {gameMode(g) === 'competition' ? `Compétition${g.event ? ` · ${g.event}` : ''}` : 'Entraînement'}
                              </span>
                            </div>
                          </div>
                        </div>
                        <button
                          onClick={() => {
                            const snap = snapshot();
                            setHistory((h) => h.filter((item) => item.id !== g.id));
                            showToast('Partie supprimée', () => restore(snap));
                          }}
                          className="text-slate-500 hover:text-rose-400 p-1.5"
                          title="Supprimer cette partie"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                      <div className="grid grid-cols-10 gap-1 text-center text-xs">
                        {gFrames.map((f) => (
                          <div key={f.frame} className="bg-slate-900 border border-slate-800 rounded p-1">
                            <div className="text-slate-400 font-mono text-[11px]">
                              {f.display.filter(Boolean).join(' ')}
                            </div>
                            <div className="font-bold text-white">{f.score}</div>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
                </div>
              </>
            )}
          </div>
        )}
        </div>
      </main>

      <ScorePhoto
        key={`${activePlayer.id}:${sheetReload}`}
        open={photoOpen}
        onClose={() => { setPhotoOpen(false); setDraftTick((n) => n + 1); }}
        onApply={applyParsedGame}
        playerName={activePlayer.name}
        playerId={activePlayer.id}
        hasProgress={activePlayer.rolls.length > 0}
        resetToken={photoReset}
      />
    </div>
  );
}
