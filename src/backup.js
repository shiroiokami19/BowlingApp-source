import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

const LAST_KEY = 'bowling_last_backup';
export const lastBackup = () => {
  try { return Number(localStorage.getItem(LAST_KEY)) || 0; } catch { return 0; }
};

export async function exportBackup({ players, history }) {
  const json = JSON.stringify({ app: 'bowling-analytics', format: 1, exportedAt: new Date().toISOString(), history, players }, null, 1);
  const name = `bowling-sauvegarde-${new Date().toISOString().slice(0, 10)}.json`;
  if (Capacitor.isNativePlatform()) {
    await Filesystem.writeFile({ path: name, data: json, directory: Directory.Cache, encoding: Encoding.UTF8 });
    const { uri } = await Filesystem.getUri({ path: name, directory: Directory.Cache });
    await Share.share({
      title: 'Sauvegarde Bowling Analytics',
      text: "Sauvegarde Bowling Analytics. Envoyez ce fichier à votre PC (Quick Share, e-mail, Drive...), puis dans l'application PC : Paramètres > Sauvegarde > Importer la dernière sauvegarde.",
      files: [uri],
    });
  } else {
    const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }
  try { localStorage.setItem(LAST_KEY, String(Date.now())); } catch { /* stockage indisponible */ }
}

// Nettoie les lancers d'une sauvegarde : une entrée illisible ne doit pas faire planter les statistiques.
const cleanRolls = (rolls) => {
  if (!Array.isArray(rolls)) return [];
  const out = [];
  for (const r of rolls) {
    if (!r || typeof r !== 'object') break;
    const pins = Number(r.pins);
    if (!Number.isFinite(pins)) break;
    out.push({
      pins: Math.max(0, Math.min(10, Math.round(pins))),
      foul: !!r.foul,
      standingAfter: Array.isArray(r.standingAfter)
        ? r.standingAfter.filter((n) => Number.isInteger(n) && n >= 1 && n <= 10)
        : null,
    });
  }
  return out;
};

const cleanGame = (g, index) => {
  if (!g || typeof g !== 'object') return null;
  const total = Number(g.total);
  const rolls = cleanRolls(g.rolls);
  if (!rolls.length && !Number.isFinite(total)) return null;
  return {
    ...g,
    id: typeof g.id === 'string' && g.id ? g.id : `g-import-${index}`,
    date: typeof g.date === 'string' ? g.date : '',
    player: typeof g.player === 'string' && g.player ? g.player : 'Joueur',
    ball: typeof g.ball === 'string' ? g.ball : '',
    total: Number.isFinite(total) ? total : 0,
    rolls,
    mode: g.mode === 'competition' ? 'competition' : 'training',
    event: typeof g.event === 'string' ? g.event : '',
  };
};

export function parseBackup(text) {
  let d;
  try { d = JSON.parse(text); } catch { throw new Error("ce fichier n'est pas une sauvegarde valide"); }
  if (!d || d.app !== 'bowling-analytics' || !Array.isArray(d.history)) {
    throw new Error("ce fichier n'est pas une sauvegarde Bowling Analytics");
  }
  return {
    history: d.history.map(cleanGame).filter(Boolean),
    players: Array.isArray(d.players)
      ? d.players
          .filter((p) => p && typeof p.id === 'string' && typeof p.name === 'string' && p.name.trim())
          .map((p) => ({ id: p.id, name: p.name.trim(), ball: typeof p.ball === 'string' && p.ball ? p.ball : 'Boule Maison' }))
      : [],
  };
}

const idNum = (id) => parseInt(String(id).replace(/\D/g, ''), 10) || 0;

// Ajoute à l'existant ce qui manque (rien n'est écrasé ni supprimé). La partie en cours n'est pas transférée.
export function mergeBackup(current, incoming) {
  const currentHistory = Array.isArray(current.history) ? current.history : [];
  const currentPlayers = Array.isArray(current.players) ? current.players : [];
  const ids = new Set(currentHistory.map((g) => g.id));
  const newGames = incoming.history.filter((g) => !ids.has(g.id));
  const history = [...currentHistory, ...newGames].sort((a, b) => idNum(b.id) - idNum(a.id));
  const known = new Set(currentPlayers.map((p) => p.id));
  const names = new Set(currentPlayers.map((p) => String(p.name).trim().toLowerCase()));
  const newPlayers = incoming.players
    .filter((p) => !known.has(p.id) && !names.has(String(p.name).trim().toLowerCase()))
    .map((p) => ({ ...p, ball: p.ball || 'Boule Maison', rolls: [] }));
  return { history, players: [...currentPlayers, ...newPlayers], addedGames: newGames.length, addedPlayers: newPlayers.length };
}
