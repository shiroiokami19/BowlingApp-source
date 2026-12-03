// Lecture d'une feuille de score à partir du texte reconnu (OCR).
// Aucun accès natif ici : uniquement des fonctions pures, testables à part.

const MARKS = new Set('0123456789X/-F');
const FULL_RACK = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

// Corrige les confusions classiques de l'OCR sans toucher aux symboles du bowling.
// Attention : le trait vertical « | » est un séparateur de cases, pas un 1.
const normalizeChar = (c) => {
  if (c === 'O' || c === 'Q' || c === 'D') return '0';
  if (c === 'I' || c === 'L') return '1';
  if (c === 'Z') return '2';
  if (c === 'S') return '5';
  if (c === 'G') return '6';
  if (c === 'T') return '7';
  if (c === 'A') return '4';
  if (c === 'B') return '8';
  return c;
};

// On ignore le nom du joueur (un mot de 3 lettres ou plus) et on ne garde que
// les symboles de score. Les traits de grille et la ponctuation sont supprimés,
// PUIS les confusions sont corrigées : « s » devient 5 et « | » n'est jamais 1.
const onlyMarks = (text) => {
  const raw = String(text || '')
    .toUpperCase()
    .replace(/[|[\](){}.,:;'"!?+=*#@%&_\\^~<>]/g, ' ')
    .split(/\s+/)
    .filter((tok) => tok && !/^[A-Z]{3,}$/.test(tok))
    .join(' ');
  const mapped = [...raw].map(normalizeChar).join('').replace(/[^0-9X/\-F]/g, '');
  const start = mapped.search(/[0-9X]/);
  let body = start > 0 ? mapped.slice(start) : mapped;
  // Numéros de cases imprimés sur la même ligne que la partie :
  // « 1 2 3 4 5 6 7 8 9 10 » ne doit pas être lu comme les 10 frames.
  if (body.startsWith('12345678910')) {
    const rest = body.slice(11);
    if (/[X/]/.test(rest)) body = rest;
    else if (!rest) return [];
  }
  return [...body].filter((c) => MARKS.has(c));
};

// ---------- Regroupement du texte détecté en lignes ----------

// Les coordonnées du plugin sont normalisées et inversées : y augmente vers le haut.
export function groupTextLines(detections) {
  const items = (Array.isArray(detections) ? detections : [])
    .filter((d) => d && typeof d.text === 'string' && d.text.trim())
    .map((d) => {
      const top = Array.isArray(d.topLeft) ? d.topLeft : [0, 0];
      const bottom = Array.isArray(d.bottomLeft) ? d.bottomLeft : top;
      const right = Array.isArray(d.bottomRight) ? d.bottomRight : top;
      return {
        text: d.text.trim(),
        x: Number(top[0]) || 0,
        y: (Number(top[1]) + Number(bottom[1])) / 2 || 0,
        h: Math.abs((Number(top[1]) || 0) - (Number(bottom[1]) || 0)),
        x2: Number(right[0]) || Number(top[0]) || 0,
      };
    })
    .sort((a, b) => b.y - a.y || a.x - b.x);

  if (!items.length) return [];

  const heights = items.map((i) => i.h).filter((h) => h > 0).sort((a, b) => a - b);
  const medianH = heights.length ? heights[Math.floor(heights.length / 2)] : 0.02;
  const tolerance = Math.max(0.008, Math.min(0.035, medianH * 0.65));

  const lines = [];
  for (const item of items) {
    const line = lines.find((l) => Math.abs(l.y - item.y) <= tolerance);
    if (line) {
      line.items.push(item);
      line.y = (line.y * (line.items.length - 1) + item.y) / line.items.length;
    } else {
      lines.push({ y: item.y, items: [item] });
    }
  }

  return lines
    .sort((a, b) => b.y - a.y)
    .map((line) => {
      const parts = [...line.items].sort((a, b) => a.x - b.x);
      return {
        text: parts.map((p) => p.text).join(' ').replace(/\s+/g, ' ').trim(),
        y: line.y,
      };
    })
    .filter((l) => l.text);
}

// ---------- Analyse d'une ligne en 10 frames ----------

const digit = (c) => (c >= '0' && c <= '9' ? Number(c) : null);

// Première boule d'une frame (0-9 ; X est traité séparément).
const firstBall = (c) => {
  const d = digit(c);
  if (d !== null) return d;
  if (c === '-' || c === 'F') return 0;
  return null;
};

// Options de lecture d'une frame à une position donnée.
// Chaque option : { balls, next } où balls contient les quilles abattues.
function frameOptions(chars, pos, frameNo) {
  const c = chars[pos];
  if (c === undefined) return [];
  const out = [];

  if (c === 'X') {
    if (frameNo < 10) return [{ balls: [10], next: pos + 1 }];
    // 10e frame : strike + 2 boules sur des racks neufs
    const b2 = chars[pos + 1];
    const b3 = chars[pos + 2];
    if (b2 === 'X') {
      if (b3 !== undefined && (b3 === 'X' || firstBall(b3) !== null)) {
        out.push({ balls: [10, 10, b3 === 'X' ? 10 : firstBall(b3)], next: pos + 3 });
      } else {
        out.push({ balls: [10, 10], next: pos + 2 });
      }
    } else if (firstBall(b2) !== null) {
      const p2 = firstBall(b2);
      if (b3 !== undefined) {
        if (b3 === 'X') out.push({ balls: [10, p2, 10], next: pos + 3 });
        else if (b3 === '/') out.push({ balls: [10, p2, 10 - p2], next: pos + 3 });
        else {
          const p3 = firstBall(b3);
          if (p3 !== null && p3 <= 10 - p2) out.push({ balls: [10, p2, p3], next: pos + 3 });
        }
      }
      out.push({ balls: [10, p2], next: pos + 2 });
    }
    out.push({ balls: [10], next: pos + 1 });
    return out;
  }

  const p1 = firstBall(c);
  if (p1 === null || p1 >= 10) return [];
  const c2 = chars[pos + 1];
  if (c2 === undefined) return [];

  let p2 = null;
  if (c2 === '/') p2 = 10 - p1;
  else if (c2 === 'X') p2 = null; // pas de strike après une première boule
  else p2 = firstBall(c2);
  if (p2 === null || p1 + p2 > 10) return [];

  if (frameNo < 10) return [{ balls: [p1, p2], next: pos + 2 }];

  // 10e frame, première boule non strike
  if (p1 + p2 < 10) return [{ balls: [p1, p2], next: pos + 2 }];

  const c3 = chars[pos + 2];
  if (c3 === undefined) return [{ balls: [p1, p2], next: pos + 2 }];
  if (c3 === 'X') out.push({ balls: [p1, p2, 10], next: pos + 3 });
  else if (c3 === '/') out.push({ balls: [p1, p2, 10], next: pos + 3 });
  else {
    const p3 = firstBall(c3);
    if (p3 !== null) out.push({ balls: [p1, p2, p3], next: pos + 3 });
  }
  out.push({ balls: [p1, p2], next: pos + 2 });
  return out;
}

// Cherche la meilleure suite de 10 frames dans une ligne. Les caractères
// inutiles (nom du joueur, totaux…) peuvent être ignorés, avec un coût.
function parseLine(chars) {
  const n = chars.length;
  const memo = new Map();

  const solve = (frame, pos) => {
    const key = `${frame}:${pos}`;
    if (memo.has(key)) return memo.get(key);
    if (frame === 10) {
      const res = { cost: n - pos, frames: [] };
      memo.set(key, res);
      return res;
    }
    let best = null;
    // Ignorer un caractère
    if (pos < n) {
      const rest = solve(frame, pos + 1);
      if (rest) best = { cost: rest.cost + 1, frames: rest.frames };
    }
    for (const opt of frameOptions(chars, pos, frame + 1)) {
      const rest = solve(frame + 1, opt.next);
      if (!rest) continue;
      const cost = rest.cost;
      if (!best || cost < best.cost) best = { cost, frames: [opt.balls, ...rest.frames] };
    }
    memo.set(key, best);
    return best;
  };

  return solve(0, 0);
}

const ballsToDisplay = (balls) => {
  let s = '';
  let rack = 10;
  let fresh = true; // rack neuf : un 10 est un strike (X), sinon c'est un spare (/)
  for (const raw of balls) {
    const p = Math.max(0, Math.min(raw, rack));
    if (fresh && p === 10) s += 'X';
    else if (!fresh && p === rack) s += '/';
    else s += p === 0 ? '-' : String(p);
    const cleared = p === rack;
    fresh = cleared;
    rack = cleared ? 10 : rack - p;
  }
  return s || '';
};

// Notation courte d'une frame, ex. « X », « 7/ », « 9- », « X81 ».
export function frameNotation(balls, frameNo) {
  if (!Array.isArray(balls) || !balls.length) return '';
  return ballsToDisplay(balls, frameNo);
}

// Lit une case saisie à la main : « X », « 7/ », « 81 », « 9- », « X81 »…
// On garde le tiret en tête (« -2 » = 0 puis 2), contrairement à la lecture
// d'une ligne OCR où le début de la partie doit être recherché.
export function parseFrameCell(text, frameNo) {
  const mapped = [...String(text || '').toUpperCase()]
    .map(normalizeChar)
    .join('')
    .replace(/[^0-9X/\-F]/g, '');
  const chars = mapped.slice(0, 3);
  const opts = frameOptions(chars, 0, frameNo);
  if (!opts.length) return null;
  const complete = opts.find((o) => o.next === chars.length) || opts[0];
  return complete.balls;
}

// Repère la ligne des totaux cumulés (plusieurs nombres à 2-3 chiffres, sans
// strike ni spare). Le dernier total sert à vérifier la partie reconnue.
function totalsFromLines(lines) {
  const best = lines
    .filter((l) => !/[X/]/.test(l.text.toUpperCase()))
    .map((l) => (l.text.match(/\b\d{1,3}\b/g) || []).map(Number))
    .filter((nums) => nums.length >= 7 && nums.filter((n) => n > 9).length >= 4)
    .sort((a, b) => b.length - a.length)[0];
  return best || [];
}

// Analyse les lignes OCR et renvoie la meilleure lecture, prête à être corrigée.
export function parseScoreSheet(detections) {
  const lines = groupTextLines(detections);
  const totals = totalsFromLines(lines);
  const target = totals.length ? totals[totals.length - 1] : null;

  const candidates = lines.map((line, index) => {
    const chars = onlyMarks(line.text);
    const parsed = parseLine(chars);
    const complete = parsed && parsed.frames.length === 10 ? parsed : null;
    const total = complete ? framesTotal(complete.frames) : null;
    return {
      index,
      text: line.text,
      frames: complete ? complete.frames : null,
      cost: complete ? complete.cost : Infinity,
      notation: complete ? complete.frames.map((f, i) => frameNotation(f, i + 1)) : [],
      total,
      matchesTotal: target !== null && total === target,
    };
  });

  const best = candidates
    .filter((c) => c.frames)
    .sort((a, b) => {
      if (a.matchesTotal !== b.matchesTotal) return a.matchesTotal ? -1 : 1;
      return a.cost - b.cost;
    })[0] || null;

  return { lines, candidates, best, totals, target };
}

// Convertit 10 frames en lancers compatibles avec l'application.
export function framesToRolls(frames) {
  if (!Array.isArray(frames) || frames.length !== 10) return [];
  const rolls = [];
  frames.forEach((balls, frameIdx) => {
    let standing = [...FULL_RACK];
    for (const raw of balls) {
      const pins = Math.max(0, Math.min(Number(raw) || 0, standing.length));
      const after = pins >= standing.length ? [] : standing.slice(pins);
      rolls.push({ pins, foul: false, standingAfter: [...after] });
      standing = after;
      if (frameIdx === 9 && standing.length === 0) standing = [...FULL_RACK];
    }
  });
  return rolls;
}

// Total d'une suite de frames (indépendant du moteur de l'application, pour vérifier).
export function framesTotal(frames) {
  if (!Array.isArray(frames) || frames.length !== 10) return null;
  const flat = frames.flat();
  let total = 0;
  let i = 0;
  for (let f = 0; f < 10; f++) {
    const balls = frames[f];
    if (f < 9) {
      if (balls[0] === 10) total += 10 + (flat[i + 1] || 0) + (flat[i + 2] || 0);
      else if ((balls[0] || 0) + (balls[1] || 0) === 10) total += 10 + (flat[i + 2] || 0);
      else total += (balls[0] || 0) + (balls[1] || 0);
      i += balls.length;
    } else {
      total += balls.reduce((a, b) => a + b, 0);
    }
  }
  return total;
}
