// Lecture de secours dans le navigateur (Tesseract.js) pour les appareils qui
// n'ont pas le plugin natif SheetOcr : PC, anciennes versions Android, etc.
// Tout le calcul reste local (WebAssembly) ; seuls la bibliothèque, le moteur
// et la langue sont téléchargés depuis un CDN puis mis en cache.

const WORKER_URL = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/worker.min.js';
const CORE_URL = 'https://cdn.jsdelivr.net/npm/tesseract.js-core@5.1.1';
const LANG_URL = 'https://tessdata.projectnaptha.com/4.0.0';

let workerPromise = null;
let progressCb = null;

// Traits de grille et ponctuation : jamais des marques de score.
const SEPARATOR = /^[|\[\](){}.,:;'"!?+=*#@%&_\\^~<>]+$/;
// Chiffres, symboles du bowling et lettres souvent confondues par l'OCR.
const MARK_CHAR = /^[0-9Xx/.\-SOILZGTABDQ]$/i;

// Le moteur Tesseract est créé une seule fois puis réutilisé : le premier
// lancement télécharge le moteur et la langue, les suivants sont rapides.
const acquireWorker = async () => {
  if (workerPromise) return workerPromise;
  workerPromise = (async () => {
    const mod = await import('tesseract.js');
    const T = mod.default || mod;
    return T.createWorker('eng', 1, {
      workerPath: WORKER_URL,
      corePath: CORE_URL,
      langPath: LANG_URL,
      logger: (m) => {
        try { progressCb?.(m); } catch { /* interface fermée */ }
      },
      gzip: true,
    });
  })().catch((e) => {
    workerPromise = null;
    throw e;
  });
  return workerPromise;
};

const imageSize = (src) => new Promise((resolve, reject) => {
  const img = new Image();
  img.onload = () => resolve({ w: img.naturalWidth || img.width || 1, h: img.naturalHeight || img.height || 1 });
  img.onerror = () => reject(new Error('image illisible'));
  img.src = src;
});

const median = (values) => {
  const v = values.filter((n) => n > 0).sort((a, b) => a - b);
  return v.length ? v[Math.floor(v.length / 2)] : 0;
};

// Regroupe les lettres côte à côte en un mot : le nom du joueur reste un mot
// (et sera ignoré), au lieu de devenir une suite de chiffres.
const buildLineText = (symbols) => {
  const tokens = [];
  for (const s of symbols) {
    const ch = s.text.toUpperCase();
    const kind = /^[0-9]$/.test(ch) ? 'digit' : /^[A-Z]$/.test(ch) ? 'alpha' : 'other';
    const last = tokens[tokens.length - 1];
    const gap = last ? s.x0 - last.x1 : Infinity;
    const joined = last && last.kind === kind && kind !== 'other'
      && gap <= Math.max(2, last.h * (kind === 'digit' ? 0.5 : 0.9));
    if (joined) {
      last.text += ch;
      last.x1 = s.x1;
    } else {
      tokens.push({ text: ch, kind, x0: s.x0, x1: s.x1, h: s.h });
    }
  }
  return tokens.map((t) => t.text).join(' ');
};

// Garde uniquement les petits symboles qui peuvent être une marque de score :
// les barres de la grille sont hautes (ou des caractères de séparation).
const cleanSymbols = (inside) => {
  const medH = median(inside.map((s) => s.h));
  return inside.filter((s) => {
    if (!s.text) return false;
    if (SEPARATOR.test(s.text)) return false;
    if (medH > 0 && s.h > medH * 1.7) return false;
    if (s.conf !== undefined && s.conf !== null && s.conf < 15) return false;
    return MARK_CHAR.test(s.text);
  });
};

export const symbolsToDetections = (data, w, h) => {
  const all = Array.isArray(data.symbols) ? data.symbols : [];
  const symbols = all
    .filter((s) => s && s.bbox)
    .map((s) => ({
      text: String(s.text || '').trim(),
      conf: s.confidence,
      x0: s.bbox.x0,
      x1: s.bbox.x1,
      y0: s.bbox.y0,
      y1: s.bbox.y1,
      h: s.bbox.y1 - s.bbox.y0,
    }));

  const lines = Array.isArray(data.lines) && data.lines.length
    ? data.lines.map((l) => l.bbox).filter(Boolean)
    : symbols.map((s) => ({ x0: s.x0, x1: s.x1, y0: s.y0, y1: s.y1 }));

  const detections = [];
  for (const box of lines) {
    const inside = symbols
      .filter((s) => {
        const cy = (s.y0 + s.y1) / 2;
        return cy >= box.y0 - 2 && cy <= box.y1 + 2;
      })
      .sort((a, b) => a.x0 - b.x0);
    const kept = cleanSymbols(inside);
    if (!kept.length) continue;

    const text = buildLineText(kept);
    if (!/[0-9X]/i.test(text)) continue;

    const x0 = Math.min(...kept.map((s) => s.x0));
    const x1 = Math.max(...kept.map((s) => s.x1));
    const y0 = Math.min(...kept.map((s) => s.y0));
    const y1 = Math.max(...kept.map((s) => s.y1));
    detections.push({
      text,
      topLeft: [x0 / w, 1 - y0 / h],
      topRight: [x1 / w, 1 - y0 / h],
      bottomRight: [x1 / w, 1 - y1 / h],
      bottomLeft: [x0 / w, 1 - y1 / h],
    });
  }
  return detections;
};

export const webOcrSupported = () => typeof window !== 'undefined'
  && typeof Worker !== 'undefined'
  && typeof Blob !== 'undefined';

// Renvoie des détections au même format que le plugin natif, pour que
// l'analyse (scorephoto.js) soit identique sur toutes les plateformes.
export async function recognizeSheet(dataUrl, onProgress) {
  progressCb = (m) => {
    if (!onProgress || !m) return;
    if (m.status === 'recognizing text') onProgress({ phase: 'recognize', progress: m.progress || 0 });
    else if (m.status) onProgress({ phase: 'load', status: m.status, progress: m.progress || 0 });
  };
  try {
    const worker = await acquireWorker();
    const [{ data }, { w, h }] = await Promise.all([worker.recognize(dataUrl), imageSize(dataUrl)]);
    return { textDetections: symbolsToDetections(data, w, h), text: data.text || '' };
  } finally {
    progressCb = null;
  }
}
