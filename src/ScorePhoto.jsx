import React, { useEffect, useRef, useState } from 'react';
import {
  Camera as CameraIcon, ImagePlus, ZoomIn, ZoomOut, X, Wand2, Trash2, RefreshCw, Check, Loader2, AlertTriangle,
} from 'lucide-react';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { Camera, CameraResultType, CameraSource } from '@capacitor/camera';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { parseScoreSheet, frameNotation, parseFrameCell, framesToRolls, framesTotal } from './scorephoto.js';
import { recognizeSheet, webOcrSupported } from './ocr-web.js';
import { openExternal } from './updater.js';
import {
  EMPTY_CELLS, photoFileName, photoKey, readDraft, writeDraft, removeDraft, cleanCells, migrateLegacyDraft,
} from './sheetdraft.js';

const SheetOcr = registerPlugin('SheetOcr');

// Ancien nom du fichier photo global, repris une fois lors de la migration.
const PHOTO_FILE_LEGACY = 'sheet-photo.jpg';

// Retrouve le vrai type de l'image enregistrée (photo PNG ou JPEG).
const imageMime = (base64) => {
  if (base64.startsWith('iVBOR')) return 'image/png';
  if (base64.startsWith('R0lGOD')) return 'image/gif';
  if (base64.startsWith('UklGR')) return 'image/webp';
  return 'image/jpeg';
};
const RELEASE_URL = 'https://github.com/shiroiokami19/BowlingApp-releases/releases/latest';

// Plugin natif (ML Kit) présent à partir de l'APK 1.4.0.
const nativeOcrAvailable = () => {
  try { return Capacitor.isPluginAvailable('SheetOcr'); } catch { return false; }
};

// Sinon on utilise Tesseract.js dans la page : PC, Android 1.2.1/1.3.0,
// émulateurs… La lecture reste locale, sans réinstallation.
const ocrAvailable = () => nativeOcrAvailable() || webOcrSupported();

const cameraAvailable = () => {
  try { return Capacitor.isPluginAvailable('Camera'); } catch { return false; }
};

// Repli sans plugin natif : le WebView Android et Electron savent ouvrir
// l'appareil photo ou un fichier image avec un simple <input type="file">.
const fileToDataUrl = (file) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onerror = () => reject(new Error('lecture du fichier impossible'));
  reader.onload = () => {
    const img = new Image();
    img.onerror = () => reject(new Error('image illisible'));
    img.onload = () => {
      const max = 1800;
      const largest = Math.max(img.width, img.height);
      // Petite image (capture d'écran, feuille déjà recadrée) : on garde le
      // fichier d'origine. Le ré-encoder en JPEG dégrade les petits chiffres.
      if (largest <= max) {
        resolve(String(reader.result));
        return;
      }
      const scale = max / largest;
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      canvas.getContext('2d').drawImage(img, 0, 0, w, h);
      resolve(canvas.toDataURL('image/jpeg', 0.9));
    };
    img.src = String(reader.result);
  };
  reader.readAsDataURL(file);
});

// Petite vignette pour la liste « Feuilles en attente » de l'historique.
const makeThumb = (dataUrl) => new Promise((resolve) => {
  try {
    const img = new Image();
    img.onerror = () => resolve(null);
    img.onload = () => {
      const max = 360;
      const largest = Math.max(img.width, img.height) || 1;
      const scale = Math.min(1, max / largest);
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      canvas.getContext('2d').drawImage(img, 0, 0, w, h);
      resolve(canvas.toDataURL('image/jpeg', 0.72));
    };
    img.src = dataUrl;
  } catch {
    resolve(null);
  }
});

// Visionneuse plein écran : zoom (boutons, pincement) et déplacement.
function ZoomViewer({ src, onClose }) {
  const [t, setT] = useState({ x: 0, y: 0, s: 1 });
  const points = useRef(new Map());
  const drag = useRef(null);
  const pinch = useRef(null);
  const clamp = (s) => Math.min(6, Math.max(1, s));

  const down = (e) => {
    e.currentTarget.setPointerCapture?.(e.pointerId);
    points.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (points.current.size === 1) drag.current = { x: e.clientX, y: e.clientY, tx: t.x, ty: t.y };
    if (points.current.size === 2) {
      const [a, b] = [...points.current.values()];
      pinch.current = { d: Math.hypot(a.x - b.x, a.y - b.y), s: t.s };
      drag.current = null;
    }
  };
  const move = (e) => {
    if (!points.current.has(e.pointerId)) return;
    points.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (points.current.size >= 2 && pinch.current) {
      const [a, b] = [...points.current.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch.current.d > 0) setT((prev) => ({ ...prev, s: clamp((pinch.current.s * d) / pinch.current.d) }));
    } else if (drag.current) {
      setT((prev) => ({ ...prev, x: drag.current.tx + (e.clientX - drag.current.x), y: drag.current.ty + (e.clientY - drag.current.y) }));
    }
  };
  const up = (e) => {
    points.current.delete(e.pointerId);
    if (points.current.size < 2) pinch.current = null;
    if (points.current.size === 0) drag.current = null;
  };
  const zoomBy = (f) => setT((prev) => {
    const s = clamp(prev.s * f);
    return s === 1 ? { x: 0, y: 0, s: 1 } : { ...prev, s };
  });

  return (
    <div className="fixed inset-0 z-[80] bg-black/95 flex flex-col select-none">
      <div className="flex items-center justify-between px-3 py-2 text-white">
        <span className="text-sm font-medium">Photo de la feuille — pince pour zoomer</span>
        <button onClick={onClose} className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700" aria-label="Fermer le zoom">
          <X className="w-5 h-5" />
        </button>
      </div>
      <div
        className="flex-1 overflow-hidden touch-none cursor-grab active:cursor-grabbing"
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onDoubleClick={() => setT((prev) => (prev.s > 1 ? { x: 0, y: 0, s: 1 } : { x: 0, y: 0, s: 2.5 }))}
      >
        <img
          src={src}
          alt="Feuille de score"
          draggable={false}
          style={{ transform: `translate(${t.x}px, ${t.y}px) scale(${t.s})` }}
          className="w-full h-full object-contain pointer-events-none"
        />
      </div>
      <div className="flex items-center justify-center gap-2 p-3">
        <button onClick={() => zoomBy(1 / 1.5)} className="p-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white" aria-label="Zoom arrière">
          <ZoomOut className="w-5 h-5" />
        </button>
        <button onClick={() => setT({ x: 0, y: 0, s: 1 })} className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-sm">
          Recentrer
        </button>
        <button onClick={() => zoomBy(1.5)} className="p-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white" aria-label="Zoom avant">
          <ZoomIn className="w-5 h-5" />
        </button>
      </div>
    </div>
  );
}

export default function ScorePhoto({ open, onClose, onApply, playerName, playerId, hasProgress, resetToken = 0 }) {
  // Migration synchrone de l'ancien brouillon global vers ce joueur, puis
  // lecture du brouillon propre au joueur (le composant est remonté via sa clé).
  const [initialDraft] = useState(() => {
    migrateLegacyDraft(playerId, playerName);
    return readDraft(playerId);
  });
  const [photo, setPhoto] = useState(null);
  const [busy, setBusy] = useState(null); // 'photo' | 'ocr'
  const [error, setError] = useState('');
  const [ocr, setOcr] = useState({ status: 'idle' });
  const [cells, setCells] = useState(() => (initialDraft ? cleanCells(initialDraft.cells) : [...EMPTY_CELLS]));
  const [thumb, setThumb] = useState(() => initialDraft?.thumb || null);
  const [hasPhotoStored, setHasPhotoStored] = useState(() => !!initialDraft?.hasPhoto);
  const [zoom, setZoom] = useState(false);
  const [confirmReplace, setConfirmReplace] = useState(false);
  const inputs = useRef([]);
  const fileInput = useRef(null);
  const hydrated = useRef(false);
  const android = Capacitor.getPlatform() === 'android';

  // Brouillon enregistré à chaque frappe/modification de la photo, même si la
  // partie n'est pas complète. Chaque joueur garde sa propre feuille.
  useEffect(() => {
    if (!hydrated.current) { hydrated.current = true; return; }
    writeDraft({ playerId, playerName, cells, hasPhoto: hasPhotoStored, thumb });
  }, [playerId, playerName, cells, hasPhotoStored, thumb]);

  const clearCells = () => { setCells([...EMPTY_CELLS]); };

  // Retrouve la photo du joueur, ou l'ancien fichier global une seule fois.
  const readNativePhoto = async () => {
    try {
      const { data } = await Filesystem.readFile({ path: photoFileName(playerId), directory: Directory.Data });
      if (typeof data === 'string') return `data:${imageMime(data)};base64,${data}`;
    } catch { /* fichier absent */ }
    try {
      const { data } = await Filesystem.readFile({ path: PHOTO_FILE_LEGACY, directory: Directory.Data });
      if (typeof data !== 'string') return null;
      const dataUrl = `data:${imageMime(data)};base64,${data}`;
      try {
        await Filesystem.writeFile({ path: photoFileName(playerId), data: dataUrl, directory: Directory.Data, recursive: true });
        await Filesystem.deleteFile({ path: PHOTO_FILE_LEGACY, directory: Directory.Data });
      } catch { /* on garde l'ancien fichier */ }
      return dataUrl;
    } catch {
      return null;
    }
  };

  useEffect(() => {
    let alive = true;
    (async () => {
      if (!hasPhotoStored) return;
      try {
        const stored = localStorage.getItem(photoKey(playerId));
        let dataUrl = null;
        if (stored && stored.startsWith('data:')) dataUrl = stored;
        else dataUrl = await readNativePhoto();
        if (!alive) return;
        if (!dataUrl) { setHasPhotoStored(false); return; }
        setPhoto(dataUrl);
        if (!thumb) {
          const t = await makeThumb(dataUrl);
          if (alive && t) setThumb(t);
        }
      } catch {
        if (alive) setHasPhotoStored(false);
      }
    })();
    return () => { alive = false; };
  }, [playerId]);

  const storePhoto = async (dataUrl) => {
    setHasPhotoStored(true);
    makeThumb(dataUrl).then((t) => { if (t) setThumb(t); });
    try {
      if (Capacitor.isNativePlatform()) {
        await Filesystem.writeFile({ path: photoFileName(playerId), data: dataUrl, directory: Directory.Data, recursive: true });
        localStorage.setItem(photoKey(playerId), 'file');
      } else {
        localStorage.setItem(photoKey(playerId), dataUrl);
      }
    } catch {
      try { localStorage.setItem(photoKey(playerId), dataUrl); } catch { /* stockage plein */ }
    }
  };

  const clearPhoto = async () => {
    setPhoto(null);
    setHasPhotoStored(false);
    setThumb(null);
    clearCells();
    setOcr({ status: 'idle' });
    setConfirmReplace(false);
    setError('');
    removeDraft(playerId);
    try { localStorage.removeItem(photoKey(playerId)); } catch { /* ignore */ }
    try { await Filesystem.deleteFile({ path: photoFileName(playerId), directory: Directory.Data }); } catch { /* absent */ }
    try { await Filesystem.deleteFile({ path: PHOTO_FILE_LEGACY, directory: Directory.Data }); } catch { /* absent */ }
  };

  // Nouvelle partie : la feuille précédente ne s'applique plus.
  const lastReset = useRef(resetToken);
  useEffect(() => {
    if (resetToken !== lastReset.current) {
      lastReset.current = resetToken;
      clearPhoto();
    }
  }, [resetToken]);

  const handlePickedFile = async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    setBusy('photo');
    setError('');
    setConfirmReplace(false);
    try {
      const dataUrl = await fileToDataUrl(file);
      setPhoto(dataUrl);
      setThumb(null);
      clearCells();
      setOcr({ status: 'idle' });
      await storePhoto(dataUrl);
    } catch (err) {
      setError(`Photo impossible : ${String((err && err.message) || err)}`);
    } finally {
      setBusy(null);
      if (fileInput.current) fileInput.current.value = '';
    }
  };

  const pickFile = (capture) => {
    const el = fileInput.current;
    if (!el) return;
    setError('');
    if (capture) el.setAttribute('capture', 'environment');
    else el.removeAttribute('capture');
    el.value = '';
    el.click();
  };

  const takePhoto = async (source) => {
    // Sans plugin Camera (PC, ou ancienne version Android), on passe par le
    // sélecteur intégré : l'appli se met à jour sans réinstallation.
    if (!cameraAvailable()) {
      pickFile(source === CameraSource.Camera);
      return;
    }
    setBusy('photo');
    setError('');
    setConfirmReplace(false);
    try {
      const shot = await Camera.getPhoto({
        resultType: CameraResultType.DataUrl,
        source,
        quality: 82,
        width: 1800,
        correctOrientation: true,
        allowEditing: false,
        saveToGallery: false,
        presentationStyle: 'fullscreen',
      });
      if (!shot.dataUrl) throw new Error('image vide');
      setPhoto(shot.dataUrl);
      setThumb(null);
      clearCells();
      setOcr({ status: 'idle' });
      await storePhoto(shot.dataUrl);
    } catch (e) {
      const msg = String((e && e.message) || e);
      if (!/cancel/i.test(msg)) setError(`Photo impossible : ${msg}`);
    } finally {
      setBusy(null);
    }
  };

  const runOcr = async () => {
    if (!photo) return;
    if (!ocrAvailable()) {
      setError("La lecture automatique n'est pas disponible sur cet appareil. Tu peux saisir les cases à la main.");
      return;
    }
    const native = nativeOcrAvailable();
    setBusy('ocr');
    setError('');
    setConfirmReplace(false);
    setOcr({ status: 'running', native, phase: native ? 'native' : 'load', progress: 0 });
    try {
      let detections;
      if (native) {
        const result = await SheetOcr.detectText({ base64: photo.split(',')[1] || photo });
        detections = result && result.textDetections;
      } else {
        const result = await recognizeSheet(photo, (p) => {
          if (!p) return;
          if (p.phase === 'recognize') {
            setOcr((o) => ({ ...o, status: 'running', phase: 'recognize', progress: p.progress || 0 }));
          } else {
            setOcr((o) => ({ ...o, status: 'running', phase: 'load', statusText: p.status || '', progress: p.progress || 0 }));
          }
        });
        detections = result && result.textDetections;
      }
      const parsed = parseScoreSheet(detections);
      setOcr({ status: 'done', native, ...parsed, selected: parsed.best ? parsed.best.index : null });
      // La lecture ne remplit plus la grille toute seule : elle propose une
      // ligne, et l'utilisateur décide de l'utiliser ou de saisir à la main.
      // Les cases déjà saisies restent donc intactes après un OCR.
      if (!parsed.lines.length) {
        setError("Aucun texte détecté. Cadre toute la feuille et évite les reflets, ou saisis les cases à la main.");
      } else if (!parsed.best) {
        setError("Le texte est détecté mais aucune partie complète n'a été reconnue. Choisis une autre ligne ou corrige les cases à la main.");
      } else if (parsed.target !== null && parsed.best.total !== null && !parsed.best.matchesTotal) {
        setError(`La ligne lue donne ${parsed.best.total} points alors que le total de la feuille indique ${parsed.target}. Vérifie la ligne avant de l'utiliser.`);
      }
    } catch (e) {
      setOcr({ status: 'error', native });
      const msg = String((e && e.message) || e);
      if (!native && /fetch|network|load|import|wasm|worker/i.test(msg)) {
        setError("Le moteur de lecture n'a pas pu être téléchargé. Vérifie la connexion Internet, ou installe l'application Android 1.4.0 pour une lecture hors ligne.");
      } else {
        setError(`Lecture impossible : ${msg}`);
      }
    } finally {
      setBusy(null);
    }
  };

  const selectLine = (candidate) => {
    setOcr((o) => ({ ...o, selected: candidate.index }));
    setConfirmReplace(false);
    if (!candidate.frames) setError("Cette ligne n'a pas pu être lue. Corrige les cases à la main d'après la photo.");
    else setError('');
  };

  // L'utilisateur choisit explicitement d'appliquer la ligne lue à la grille.
  const selectedCandidate = ocr.selected !== null && ocr.selected !== undefined
    ? (ocr.candidates || []).find((c) => c.index === ocr.selected)
    : null;

  const useSelectedLine = () => {
    if (!selectedCandidate || !selectedCandidate.frames) return;
    setCells(selectedCandidate.notation);
    setConfirmReplace(false);
    setError('');
  };

  const setCell = (index, value) => {
    const max = index === 9 ? 3 : 2;
    const clean = value.toUpperCase().replace(/[^0-9X/\-F]/g, '').slice(0, max);
    setCells((prev) => prev.map((v, i) => (i === index ? clean : v)));
    setConfirmReplace(false);
    setError('');
    if (index < 9 && clean && parseFrameCell(clean, index + 1)) {
      const next = inputs.current[index + 1];
      if (next) setTimeout(() => next.focus(), 0);
    }
  };

  const parsedCells = cells.map((text, i) => (text.trim() ? parseFrameCell(text, i + 1) : null));
  const complete = parsedCells.every(Boolean);
  const total = complete ? framesTotal(parsedCells) : null;
  const invalid = cells.map((text, i) => !!text.trim() && !parseFrameCell(text, i + 1));

  const apply = () => {
    if (!complete) {
      setError('Complète les 10 cases (X, 7/, 9-, …) avant de remplir la partie.');
      return;
    }
    if (hasProgress && !confirmReplace) {
      setConfirmReplace(true);
      return;
    }
    onApply?.(framesToRolls(parsedCells));
    setConfirmReplace(false);
  };

  if (!open) return null;

  return (
    <>
      <div className="fixed inset-0 z-[70] bg-slate-950/95 backdrop-blur-sm overflow-y-auto">
        <div className="max-w-2xl mx-auto my-3 sm:my-8 bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl">
          <div className="flex items-start justify-between gap-3 p-4 border-b border-slate-800">
            <div>
              <h2 className="text-lg font-bold text-white flex items-center gap-2">
                <CameraIcon className="w-5 h-5 text-amber-500" />
                Feuille de score en photo
              </h2>
              <p className="text-xs text-slate-400 mt-1">
                Photographie la feuille du bowling. La photo reste disponible pendant la partie et l'OCR propose les scores à vérifier.
              </p>
            </div>
            <button onClick={onClose} className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300" aria-label="Fermer">
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="p-4 space-y-4">
            {!photo ? (
              <div className="bg-slate-950 border border-dashed border-slate-700 rounded-2xl p-6 text-center">
                <ImagePlus className="w-10 h-10 text-slate-600 mx-auto mb-2" />
                <p className="text-sm text-slate-300 font-medium">Aucune photo pour cette partie</p>
                <p className="text-xs text-slate-500 mt-1 mb-4">
                  Cadre toute la feuille, bien à plat et sans reflet. Une feuille imprimée ou un écran net se lit mieux qu'une écriture manuscrite.
                </p>
                <div className="flex flex-col sm:flex-row gap-2 justify-center">
                  <button
                    onClick={() => takePhoto(CameraSource.Camera)}
                    disabled={busy === 'photo'}
                    className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-bold text-sm transition"
                  >
                    {busy === 'photo' ? <Loader2 className="w-4 h-4 animate-spin" /> : <CameraIcon className="w-4 h-4" />}
                    {android ? 'Prendre une photo' : 'Choisir une photo'}
                  </button>
                  <button
                    onClick={() => takePhoto(CameraSource.Photos)}
                    disabled={busy === 'photo'}
                    className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-white font-medium text-sm transition"
                  >
                    <ImagePlus className="w-4 h-4" />
                    {android ? 'Choisir dans la galerie' : 'Parcourir les fichiers'}
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="relative rounded-2xl overflow-hidden bg-black border border-slate-800">
                  <img
                    src={photo}
                    alt="Feuille de score photographiée"
                    className="w-full max-h-72 object-contain cursor-zoom-in"
                    onClick={() => setZoom(true)}
                  />
                  <button
                    onClick={() => setZoom(true)}
                    className="absolute bottom-2 right-2 flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-950/80 border border-slate-700 text-xs text-white"
                  >
                    <ZoomIn className="w-3.5 h-3.5" /> Agrandir
                  </button>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    onClick={() => takePhoto(CameraSource.Camera)}
                    disabled={busy === 'photo'}
                    className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-sm text-white transition"
                  >
                    <RefreshCw className="w-4 h-4" /> Reprendre
                  </button>
                  <button
                    onClick={() => takePhoto(CameraSource.Photos)}
                    disabled={busy === 'photo'}
                    className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-sm text-white transition"
                  >
                    <ImagePlus className="w-4 h-4" /> Galerie
                  </button>
                  <button
                    onClick={clearPhoto}
                    disabled={busy === 'photo'}
                    className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-rose-950 hover:text-rose-300 disabled:opacity-50 text-sm text-white transition ml-auto"
                  >
                    <Trash2 className="w-4 h-4" /> Retirer
                  </button>
                </div>

                <div className="bg-slate-950 border border-slate-800 rounded-2xl p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-bold text-white">Lecture automatique</p>
                      <p className="text-xs text-slate-400">
                        {nativeOcrAvailable()
                          ? 'Lecture locale (ML Kit). Feuilles imprimées ou écrans nets. Vérifie toujours les cases.'
                          : ocrAvailable()
                            ? 'Lecture locale dans la page. La première fois, le moteur se télécharge (connexion requise). Vérifie toujours les cases.'
                            : "La lecture automatique n'est pas disponible ici. Saisis les cases à la main."}
                      </p>
                      {!nativeOcrAvailable() && android && (
                        <button
                          onClick={() => openExternal(RELEASE_URL)}
                          className="text-[11px] text-sky-300 underline mt-0.5"
                        >
                          Installer l'application 1.4.0 (optionnel, lecture hors ligne plus rapide)
                        </button>
                      )}
                    </div>
                    <button
                      onClick={runOcr}
                      disabled={busy === 'ocr' || !ocrAvailable()}
                      className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 disabled:opacity-50 text-slate-950 font-bold text-sm transition"
                    >
                      {busy === 'ocr' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wand2 className="w-4 h-4" />}
                      {busy === 'ocr'
                        ? (ocr.phase === 'recognize' && ocr.progress > 0
                          ? `Lecture ${Math.round(ocr.progress * 100)} %`
                          : ocr.phase === 'load' && ocr.progress > 0
                            ? `Moteur ${Math.round(ocr.progress * 100)} %`
                            : 'Préparation…')
                        : ocr.status === 'done' ? 'Relire' : 'Lire les scores'}
                    </button>
                  </div>

                  {ocr.status === 'done' && ocr.candidates && ocr.candidates.length > 0 && (
                    <div className="mt-3">
                      <p className="text-xs text-slate-400 mb-1.5">
                        {ocr.candidates.length} ligne{ocr.candidates.length > 1 ? 's' : ''} détectée{ocr.candidates.length > 1 ? 's' : ''} — touche la ligne du joueur qui correspond à la photo :
                      </p>
                      <div className="max-h-28 overflow-y-auto space-y-1 pr-1">
                        {ocr.candidates.slice(0, 15).map((c) => (
                          <button
                            key={c.index}
                            onClick={() => selectLine(c)}
                            className={`w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-left text-xs border transition ${
                              ocr.selected === c.index
                                ? 'bg-sky-500/15 border-sky-500 text-sky-200'
                                : 'bg-slate-900 border-slate-800 text-slate-400 hover:border-slate-700'
                            }`}
                          >
                            <span className="flex-1 truncate font-mono">{c.text}</span>
                            <span className={`shrink-0 px-1.5 py-0.5 rounded text-[10px] font-bold ${
                              c.frames ? 'bg-emerald-500/20 text-emerald-300' : 'bg-slate-800 text-slate-500'
                            }`}>
                              {c.frames ? 'lue' : 'à saisir'}
                            </span>
                          </button>
                        ))}
                      </div>
                      {selectedCandidate && selectedCandidate.frames ? (
                        <button
                          onClick={useSelectedLine}
                          className="mt-2 w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-xs transition"
                        >
                          <Check className="w-3.5 h-3.5" />
                          Utiliser cette ligne pour remplir les cases
                        </button>
                      ) : (
                        <p className="text-[11px] text-slate-500 mt-2">
                          Aucune ligne complète à proposer : saisis les cases à la main d'après la photo.
                        </p>
                      )}
                      <p className="text-[11px] text-slate-500 mt-1.5">
                        La lecture ne remplit plus les cases automatiquement : rien ne change tant que tu n'utilises pas une ligne.
                      </p>
                    </div>
                  )}
                </div>
              </>
            )}

            <div className="bg-slate-950 border border-slate-800 rounded-2xl p-3">
              <div className="flex items-center justify-between gap-2 mb-2">
                <div>
                  <p className="text-sm font-bold text-white">Scores de la partie</p>
                      <p className="text-xs text-slate-400">Modifie chaque case d'après la photo. Exemples : X, 7/, 9-, X81. Brouillon enregistré automatiquement.</p>
                    </div>
                    {total !== null && (
                      <span className="shrink-0 text-xs px-2 py-1 rounded-lg bg-amber-500/15 border border-amber-500/60 text-amber-300 font-bold">
                        Total {total} pts
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-5 gap-1.5">
                    {cells.map((value, i) => (
                      <label key={i} className="block">
                        <span className="block text-[10px] text-slate-500 text-center mb-0.5">F{i + 1}</span>
                        <input
                          ref={(el) => { inputs.current[i] = el; }}
                          value={value}
                          onChange={(e) => setCell(i, e.target.value)}
                          onFocus={(e) => e.target.select()}
                          inputMode="text"
                          autoComplete="off"
                          spellCheck={false}
                          placeholder={i === 9 ? 'X81' : i === 0 ? 'X' : '7/'}
                          aria-label={`Frame ${i + 1}`}
                          className={`w-full text-center font-mono font-bold text-sm rounded-lg border px-1 py-2 bg-slate-900 text-white placeholder:text-slate-700 focus:outline-none ${
                            invalid[i]
                              ? 'border-rose-500 focus:border-rose-400'
                              : value.trim()
                              ? 'border-slate-600 focus:border-sky-500'
                              : 'border-slate-800 focus:border-sky-500'
                          }`}
                        />
                      </label>
                    ))}
                  </div>
                  {!complete && (
                    <p className="text-[11px] text-slate-500 mt-2">
                      Les 10 cases doivent être remplies pour calculer la partie. Ton brouillon est conservé même si tu fermes.
                    </p>
                  )}
                </div>

                {confirmReplace && (
                  <div className="bg-amber-500/10 border border-amber-500/60 rounded-xl p-3 text-sm">
                    <p className="text-amber-200 font-medium">
                      Remplacer les {hasProgress ? 'lancers déjà saisis' : 'données'} de {playerName || 'ce joueur'} par cette partie ?
                    </p>
                    <div className="flex gap-2 mt-2">
                      <button onClick={apply} className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm">
                        Oui, remplacer
                      </button>
                      <button onClick={() => setConfirmReplace(false)} className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-sm">
                        Annuler
                      </button>
                    </div>
                  </div>
                )}

                <button
                  onClick={apply}
                  disabled={!complete || busy === 'ocr'}
                  className="w-full flex items-center justify-center gap-2 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white font-bold text-sm shadow-lg shadow-emerald-600/20 transition"
                >
                  <Check className="w-4 h-4" />
                  {hasProgress ? 'Remplir la partie (remplace la saisie en cours)' : 'Remplir la partie'}
                </button>

                <p className="text-[11px] text-slate-500">
                  La photo et les cases en cours sont enregistrées automatiquement, même si la partie n'est pas terminée. Tu peux fermer et revenir les modifier plus tard. Rien n'est écrasé sans ton accord.
                </p>

            {error && (
              <div className="flex items-start gap-2 bg-rose-500/10 border border-rose-500/50 rounded-xl p-3 text-xs text-rose-200">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}
          </div>
        </div>
      </div>
      <input
        ref={fileInput}
        type="file"
        accept="image/*"
        onChange={handlePickedFile}
        className="hidden"
        aria-hidden="true"
        tabIndex={-1}
      />
      {zoom && photo && <ZoomViewer src={photo} onClose={() => setZoom(false)} />}
    </>
  );
}
