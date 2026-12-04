import React from 'react';
import { Palette, Type, RefreshCw, RotateCcw, Check, Download, Upload, Save, Trash2, FolderOpen, FolderDown, Share2, Database, Cloud, CloudOff, KeyRound, ExternalLink, Loader2, ShieldCheck, Copy, Link2 } from 'lucide-react';
import { THEMES, ACCENTS, FONT_SIZES, FONTS } from './settings.js';
import { APP_VERSION, APP_BUILD, formatBuild, openExternal } from './updater.js';
import { exportBackup, parseBackup, mergeBackup, lastBackup } from './backup.js';
import { listAutoBackups, readAutoBackup } from './autobackup.js';
import { parseLinkCode } from './sync.js';

const PLATFORMS = { desktop: 'PC (Windows)', android: 'Android', web: 'Navigateur' };

function statusText(info) {
  switch (info.state) {
    case 'checking': return 'Recherche en cours…';
    case 'uptodate': return 'Vous avez la dernière version.';
    case 'downloading': return `Téléchargement de la mise à jour… ${info.percent ?? 0} %`;
    case 'ready': return `Une mise à jour est prête (${formatBuild(info.build)}).`;
    case 'needsFull': return "Une nouvelle version complète est nécessaire : réinstallez l'application.";
    case 'error': return `Impossible de vérifier : ${info.message}`;
    case 'store': return 'Les mises à jour sont gérées automatiquement par le Microsoft Store.';
    case 'off': return "Aucune adresse de mise à jour n'est configurée dans cette version (fichier update.json).";
    case 'unsupported': return 'Les mises à jour sont disponibles dans les versions PC et Android.';
    default: return '';
  }
}

function Section({ icon: Icon, title, children }) {
  return (
    <section className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
      <h2 className="text-lg font-bold text-white flex items-center gap-2">
        <Icon className="w-5 h-5 text-amber-500" />
        {title}
      </h2>
      {children}
    </section>
  );
}

const Label = ({ children }) => <p className="text-sm font-medium text-slate-300 mb-2">{children}</p>;

function Choice({ active, onClick, children }) {
  return (
    <button
      onClick={onClick}
      className={`px-3.5 py-2 rounded-xl text-sm font-medium border transition ${
        active
          ? 'bg-amber-500/15 border-amber-500 text-amber-300'
          : 'bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700'
      }`}
    >
      {children}
    </button>
  );
}

const kb = (bytes) => `${Math.max(1, Math.round((Number(bytes) || 0) / 1024))} Ko`;

function AutoBackupBlock({ autoBackup, settings, update, restoreText, platform }) {
  const [rows, setRows] = React.useState([]);
  const [msg, setMsg] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const lastAt = autoBackup.last?.at || 0;

  const refresh = React.useCallback(async () => { setRows(await listAutoBackups()); }, []);
  React.useEffect(() => { refresh(); }, [refresh, lastAt]);

  const doSave = async () => {
    setBusy(true);
    const res = await autoBackup.saveNow();
    setBusy(false);
    setMsg(res && res.saved ? 'Copie de sauvegarde créée.' : 'Impossible de créer la copie (stockage indisponible).');
    refresh();
  };

  const doRestore = async (row) => {
    const payload = await readAutoBackup(row.id);
    if (!payload) { setMsg('Cette copie est introuvable.'); return; }
    restoreText(payload, `sauvegarde auto du ${formatBuild(row.at)}`);
  };

  const last = autoBackup.last;
  return (
    <div className="border-t border-slate-800 pt-4 space-y-3">
      <div className="flex items-center gap-2">
        <Database className="w-4 h-4 text-amber-500" />
        <p className="text-sm font-bold text-white">Sauvegarde automatique</p>
      </div>
      <p className="text-sm text-slate-400">
        Une copie locale de tes joueurs et de tes parties terminées est enregistrée automatiquement après
        chaque modification. Les copies récentes et une copie par jour (10 jours) sont conservées.
        Rien n’est écrasé lors d’une restauration : les parties et joueurs manquants sont ajoutés.
      </p>
      <label className="flex items-center gap-2 text-sm text-slate-300 cursor-pointer">
        <input
          type="checkbox"
          checked={settings.autoBackup !== false}
          onChange={(e) => update({ autoBackup: e.target.checked })}
          className="w-4 h-4"
        />
        Enregistrer automatiquement (recommandé)
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <button
          onClick={doSave}
          disabled={busy}
          className="flex items-center gap-2 bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-white px-4 py-2 rounded-xl text-sm font-medium transition"
        >
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
          Sauvegarder maintenant
        </button>
        {platform === 'desktop' && (
          <span className="text-xs text-slate-500">
            Une copie .json est aussi déposée dans Téléchargements environ une fois par jour.
          </span>
        )}
      </div>
      <p className="text-xs text-slate-500">
        {last
          ? `Dernière copie automatique : ${formatBuild(last.at)} · ${last.games} partie(s) · ${kb(last.bytes)}.`
          : "Aucune copie automatique pour l'instant."}
      </p>
      {rows.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs font-medium text-slate-400">Copies disponibles</p>
          {rows.slice(0, 6).map((r) => (
            <div key={r.id} className="flex items-center justify-between gap-3 bg-slate-950 border border-slate-800 rounded-xl px-3 py-2">
              <div className="min-w-0">
                <p className="text-sm text-white truncate">{formatBuild(r.at)}</p>
                <p className="text-[11px] text-slate-500">{r.games} partie(s) · {kb(r.bytes)}</p>
              </div>
              <button
                onClick={() => doRestore(r)}
                className="shrink-0 text-xs font-bold text-amber-300 hover:text-amber-200 px-2 py-1"
              >
                Restaurer
              </button>
            </div>
          ))}
        </div>
      )}
      {msg && <p className="text-sm text-slate-300">{msg}</p>}
    </div>
  );
}

const syncStateText = (s) => {
  switch (s.state) {
    case 'off': return 'Synchronisation désactivée.';
    case 'idle': return 'Synchronisation prête.';
    case 'syncing': return 'Synchronisation en cours…';
    case 'ok': return `Dernière synchronisation : ${formatBuild(s.lastSyncAt)}.`;
    case 'error': return `Dernière tentative : ${s.message || 'échec'}.`;
    default: return '';
  }
};

function SyncSection({ sync }) {
  const [token, setToken] = React.useState('');
  const [codeInput, setCodeInput] = React.useState('');
  const [code, setCode] = React.useState('');
  const [copied, setCopied] = React.useState(false);
  const [msg, setMsg] = React.useState('');
  const [busy, setBusy] = React.useState(false);

  const activate = async (e) => {
    e.preventDefault();
    if (!token.trim()) return;
    setBusy(true);
    setMsg('Connexion à GitHub…');
    const ok = await sync.enable(token);
    setBusy(false);
    setMsg(ok ? 'Synchronisation activée.' : 'Activation impossible. Vérifie le jeton et la connexion Internet.');
    if (ok) setToken('');
  };

  const useCode = async (e) => {
    e.preventDefault();
    if (!parseLinkCode(codeInput)) {
      setMsg("Ce code de liaison n'est pas valide. Vérifie qu'il a été copié en entier.");
      return;
    }
    setBusy(true);
    setMsg('Connexion au groupe…');
    const ok = await sync.enableCode(codeInput);
    setBusy(false);
    setMsg(ok ? 'Synchronisation activée avec ce code.' : 'Connexion impossible. Vérifie le code et la connexion Internet.');
    if (ok) setCodeInput('');
  };

  const makeCode = async () => {
    setBusy(true);
    setMsg('');
    const c = await sync.getLinkCode();
    setBusy(false);
    if (!c) {
      setMsg('Impossible de créer le code. Vérifie la connexion Internet.');
      return;
    }
    setCode(c);
  };

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
    } catch {
      const el = document.getElementById('bowling-link-code');
      if (el) {
        el.focus();
        el.select();
        try { document.execCommand('copy'); setCopied(true); } catch { /* copie manuelle possible */ }
      }
    }
    setTimeout(() => setCopied(false), 2500);
  };

  const doSync = async () => {
    setBusy(true);
    const ok = await sync.syncNow(true);
    setBusy(false);
    setMsg(ok ? 'Synchronisation terminée.' : 'Synchronisation impossible : vérifie la connexion au réseau.');
  };

  const disable = () => {
    if (!window.confirm('Désactiver la synchronisation ? Les données restent sur cet appareil et dans le Gist.')) return;
    sync.disable();
    setCode('');
    setMsg('Synchronisation désactivée.');
  };

  const tokenUrl = 'https://github.com/settings/tokens/new?scopes=gist&description=Bowling%20Analytics%20-%20synchronisation';

  return (
    <Section icon={sync.configured ? Cloud : CloudOff} title="Synchronisation PC ↔ Android">
      <p className="text-sm text-slate-400">
        Synchronise automatiquement tes parties entre ton PC et ton téléphone, sans câble.
        Le premier appareil crée le lien, les autres le rejoignent avec un code. Chaque groupe
        d’appareils a son propre code. Les parties terminées sont fusionnées sans doublons ;
        la partie en cours la plus récente est conservée.
      </p>

      {!sync.configured ? (
        <>
          <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-3">
            <p className="text-sm font-medium text-slate-200">Premier appareil : crée le lien</p>
            <p className="text-xs text-slate-400">
              Crée un jeton GitHub avec la permission « gist ». Il ne donne accès qu’à tes Gists.
            </p>
            <button
              onClick={() => openExternal(tokenUrl)}
              className="flex items-center gap-2 bg-slate-800 hover:bg-slate-700 text-white px-4 py-2 rounded-xl text-sm font-medium transition"
            >
              <ExternalLink className="w-4 h-4" />
              Créer mon jeton GitHub
            </button>
            <p className="text-xs text-slate-500">
              GitHub &gt; Settings &gt; Developer settings &gt; Personal access tokens &gt; Tokens (classic) &gt; cocher « gist ».
            </p>
            <form onSubmit={activate} className="flex flex-col sm:flex-row gap-2 pt-1">
              <input
                type="password"
                value={token}
                onChange={(e) => setToken(e.target.value)}
                placeholder="ghp_… (permission gist uniquement)"
                autoComplete="off"
                className="flex-1 bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-amber-500"
              />
              <button
                type="submit"
                disabled={busy || !token.trim()}
                className="flex items-center justify-center gap-2 bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-slate-950 px-4 py-2 rounded-xl text-sm font-bold transition"
              >
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <KeyRound className="w-4 h-4" />}
                Activer
              </button>
            </form>
          </div>

          <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-3">
            <p className="text-sm font-medium text-slate-200">Autre appareil : utilise le code de liaison</p>
            <p className="text-xs text-slate-400">
              Sur l’appareil déjà synchronisé : Paramètres &gt; Synchronisation &gt; « Créer le code de liaison ».
              Colle ensuite ce code ici pour retrouver les mêmes joueurs et parties.
            </p>
            <form onSubmit={useCode} className="space-y-2">
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={codeInput}
                  onChange={(e) => setCodeInput(e.target.value)}
                  placeholder="BA1.…"
                  autoComplete="off"
                  spellCheck={false}
                  className="flex-1 bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm font-mono focus:outline-none focus:border-amber-500"
                />
                <button
                  type="submit"
                  disabled={busy || !codeInput.trim()}
                  className="flex items-center justify-center gap-2 bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-white px-4 py-2 rounded-xl text-sm font-medium transition"
                >
                  {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Link2 className="w-4 h-4" />}
                  Utiliser le code
                </button>
              </div>
            </form>
          </div>

          <p className="text-xs text-slate-500 flex items-start gap-2">
            <ShieldCheck className="w-4 h-4 shrink-0 text-emerald-500" />
            Le code de liaison contient l’accès à ton Gist privé : garde-le secret et ne le partage
            qu’avec tes propres appareils. Le Gist ne contient que tes joueurs et tes parties.
          </p>
        </>
      ) : (
        <>
          <div className="flex items-start gap-2 bg-emerald-500/10 border border-emerald-500/40 rounded-xl p-3">
            <Check className="w-4 h-4 shrink-0 text-emerald-400 mt-0.5" />
            <p className="text-sm text-emerald-200">
              Synchronisation active. {syncStateText(sync.status)}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={doSync}
              disabled={busy || sync.status.state === 'syncing'}
              className="flex items-center gap-2 bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-white px-4 py-2 rounded-xl text-sm font-medium transition"
            >
              {busy || sync.status.state === 'syncing'
                ? <Loader2 className="w-4 h-4 animate-spin" />
                : <RefreshCw className="w-4 h-4" />}
              Synchroniser maintenant
            </button>
            <button
              onClick={disable}
              className="flex items-center gap-2 bg-slate-800 hover:bg-slate-700 text-white px-4 py-2 rounded-xl text-sm font-medium transition"
            >
              <CloudOff className="w-4 h-4" />
              Désactiver
            </button>
          </div>

          <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-3">
            <div className="flex items-center gap-2">
              <Link2 className="w-4 h-4 text-amber-500" />
              <p className="text-sm font-medium text-slate-200">Code de liaison</p>
            </div>
            {!code ? (
              <>
                <p className="text-xs text-slate-400">
                  Pour ajouter un autre appareil (téléphone, 2e PC), crée un code et colle-le
                  dans Paramètres &gt; Synchronisation &gt; « Utiliser le code ». Chaque groupe
                  d’appareils possède son propre code.
                </p>
                <button
                  onClick={makeCode}
                  disabled={busy}
                  className="flex items-center gap-2 bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-white px-4 py-2 rounded-xl text-sm font-medium transition"
                >
                  {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Link2 className="w-4 h-4" />}
                  Créer le code de liaison
                </button>
              </>
            ) : (
              <>
                <p className="text-xs text-slate-400">Colle ce code sur ton autre appareil :</p>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    id="bowling-link-code"
                    readOnly
                    value={code}
                    onFocus={(e) => e.target.select()}
                    className="flex-1 bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs font-mono focus:outline-none focus:border-amber-500"
                  />
                  <button
                    onClick={copyCode}
                    className="flex items-center justify-center gap-2 bg-amber-500 hover:bg-amber-400 text-slate-950 px-4 py-2 rounded-xl text-sm font-bold transition"
                  >
                    {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                    {copied ? 'Copié' : 'Copier'}
                  </button>
                </div>
                <p className="text-xs text-amber-300/90 flex items-start gap-2">
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  Ce code remplace le jeton : il donne accès à ton Gist. Ne le partage qu’avec tes
                  propres appareils.
                </p>
                <button
                  onClick={() => { setCode(''); setCopied(false); }}
                  className="text-xs text-slate-400 hover:text-slate-200"
                >
                  Masquer le code
                </button>
              </>
            )}
          </div>

          <p className="text-xs text-slate-500">
            Les photos des feuilles de score ne sont pas synchronisées. En cas de conflit, la partie
            en cours la plus récente est conservée.
          </p>
        </>
      )}

      {sync.status.state === 'error' && (
        <p className="text-sm text-rose-300">{syncStateText(sync.status)}</p>
      )}
      {msg && <p className="text-sm text-slate-300">{msg}</p>}
    </Section>
  );
}

function BackupSection({ data, onRestore, platform, settings, update, autoBackup }) {
  const [msg, setMsg] = React.useState('');
  const [last, setLast] = React.useState(lastBackup());
  const [drag, setDrag] = React.useState(false);
  const [folder, setFolder] = React.useState(() => {
    try { return localStorage.getItem('bowling_backup_folder') || ''; } catch { return ''; }
  });
  const isDesktop = platform === 'desktop' && typeof window !== 'undefined' && !!window.desktop;
  const isAndroid = platform === 'android';
  // Ces actions demandent la nouvelle version du programme PC (1.2.2+)
  const canImport = isDesktop && typeof window.desktop.latestBackup === 'function';

  React.useEffect(() => {
    const stop = (e) => e.preventDefault();
    document.addEventListener('dragover', stop);
    document.addEventListener('drop', stop);
    return () => {
      document.removeEventListener('dragover', stop);
      document.removeEventListener('drop', stop);
    };
  }, []);

  const doExport = async () => {
    try {
      await exportBackup(data);
      setLast(lastBackup());
      setMsg(isAndroid ? 'Sauvegarde prête : choisissez le PC ou l’application de partage.' : 'Sauvegarde créée.');
    } catch (e) {
      if (!/cancel/i.test(String((e && e.message) || e))) setMsg(`Échec de la sauvegarde : ${(e && e.message) || e}`);
    }
  };

  const restoreText = (text, source) => {
    try {
      const merged = mergeBackup(data, parseBackup(text));
      const label = source ? `« ${source} »` : 'Cette sauvegarde';
      if (!window.confirm(`${label} : ajouter ${merged.addedGames} partie(s) et ${merged.addedPlayers} joueur(s) à vos données actuelles ?`)) {
        setMsg('Import annulé.');
        return;
      }
      onRestore(merged);
      setMsg(`Sauvegarde restaurée : ${merged.addedGames} partie(s) et ${merged.addedPlayers} joueur(s) ajouté(s).`);
    } catch (err) {
      setMsg(`Impossible de restaurer : ${err.message}`);
    }
  };

  const onFile = async (e) => {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!f) return;
    restoreText(await f.text(), f.name);
  };

  const onDrop = async (e) => {
    e.preventDefault();
    setDrag(false);
    const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (!f) return;
    if (!/\.json$/i.test(f.name) && f.type !== 'application/json') {
      setMsg('Déposez un fichier de sauvegarde .json.');
      return;
    }
    restoreText(await f.text(), f.name);
  };

  const importLatest = async (dir) => {
    if (!isDesktop) return;
    setMsg('Recherche de la dernière sauvegarde…');
    const r = await window.desktop.latestBackup(dir || folder || '');
    if (!r || !r.ok) {
      setMsg(
        r && r.reason === 'lecture'
          ? `Fichier trouvé mais illisible : ${r.message}`
          : `Aucune sauvegarde trouvée dans ${(r && r.folder) || 'Téléchargements'}. Utilisez « Dossier… » pour choisir l’emplacement du fichier.`
      );
      return;
    }
    const when = new Date(r.mtime).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' });
    restoreText(r.text, `${r.name} (${when})`);
  };

  const chooseFolder = async () => {
    if (!isDesktop) return;
    const dir = await window.desktop.chooseBackupFolder();
    if (!dir) return;
    setFolder(dir);
    try { localStorage.setItem('bowling_backup_folder', dir); } catch { /* stockage indisponible */ }
    importLatest(dir);
  };

  return (
    <Section icon={Save} title="Sauvegarde et transfert">
      <p className="text-sm text-slate-400">
        Vos données restent sur cet appareil. {isAndroid
          ? 'Touchez « Envoyer vers le PC » : le téléphone propose Quick Share, l’e-mail, Drive… Choisissez votre PC, puis sur l’application PC utilisez « Importer la dernière sauvegarde » ou glissez le fichier.'
          : 'Sur le téléphone, touchez « Envoyer vers le PC » puis choisissez ce PC (Quick Share, e-mail, Drive…). Ici, utilisez « Importer la dernière sauvegarde », « Dossier… » ou glissez le fichier .json ci-dessous.'}
        {' '}Rien n’est écrasé : les parties et joueurs manquants sont simplement ajoutés. La partie en cours n’est pas transférée.
      </p>
      <div className="flex flex-wrap gap-3">
        <button onClick={doExport} className="flex items-center gap-2 bg-amber-500 hover:bg-amber-400 text-slate-950 px-4 py-2 rounded-xl text-sm font-bold transition">
          {isAndroid ? <Share2 className="w-4 h-4" /> : <Download className="w-4 h-4" />}
          {isAndroid ? 'Envoyer vers le PC' : 'Sauvegarder mes données'}
        </button>
        <label className="flex items-center gap-2 bg-slate-800 hover:bg-slate-700 text-white px-4 py-2 rounded-xl text-sm font-medium transition cursor-pointer">
          <Upload className="w-4 h-4" />
          Restaurer un fichier
          <input type="file" accept=".json,application/json" onChange={onFile} className="hidden" />
        </label>
        {canImport && (
          <>
            <button onClick={() => importLatest('')} className="flex items-center gap-2 bg-slate-800 hover:bg-slate-700 text-white px-4 py-2 rounded-xl text-sm font-medium transition">
              <FolderOpen className="w-4 h-4" />
              Importer la dernière sauvegarde
            </button>
            <button onClick={chooseFolder} className="flex items-center gap-2 bg-slate-800 hover:bg-slate-700 text-white px-4 py-2 rounded-xl text-sm font-medium transition">
              <FolderDown className="w-4 h-4" />
              Dossier…
            </button>
          </>
        )}
      </div>
      {isDesktop && (
        <div
          onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
          onDragEnter={(e) => { e.preventDefault(); setDrag(true); }}
          onDragLeave={() => setDrag(false)}
          onDrop={onDrop}
          className={`rounded-xl border-2 border-dashed px-4 py-5 text-center text-sm transition ${
            drag ? 'border-amber-500 bg-amber-500/10 text-amber-200' : 'border-slate-700 text-slate-400'
          }`}
        >
          Glissez ici le fichier de sauvegarde (.json) envoyé par le téléphone pour l’importer directement.
        </div>
      )}
      <p className="text-xs text-slate-500">
        {last ? `Dernière sauvegarde : ${formatBuild(last)}.` : "Aucune sauvegarde pour l'instant."}
        {isDesktop && folder ? ` Dossier mémorisé : ${folder}.` : ''}
      </p>
      {msg && <p className="text-sm text-slate-300">{msg}</p>}
      <AutoBackupBlock
        autoBackup={autoBackup}
        settings={settings}
        update={update}
        restoreText={restoreText}
        platform={platform}
      />
    </Section>
  );
}

export default function SettingsPanel({ settings, update, reset, updater, data, onRestore, hasDemo, onClearDemo, sync, autoBackup, focusSync }) {
  const { info, check, apply, platform } = updater;
  const busy = info.state === 'checking' || info.state === 'downloading';
  const syncRef = React.useRef(null);

  // Arrivée depuis l'indicateur de l'en-tête : on amène la synchronisation à l'écran.
  React.useEffect(() => {
    if (!focusSync) return undefined;
    const t = setTimeout(() => {
      syncRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 90);
    return () => clearTimeout(t);
  }, [focusSync]);

  return (
    <div className="space-y-6 max-w-3xl">
      <Section icon={Palette} title="Apparence">
        <div>
          <Label>Thème</Label>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {Object.entries(THEMES).map(([key, t]) => (
              <button
                key={key}
                onClick={() => update({ theme: key })}
                className={`rounded-xl border p-2 text-left transition ${
                  settings.theme === key ? 'border-amber-500 ring-2 ring-amber-500/30' : 'border-slate-800 hover:border-slate-700'
                }`}
              >
                <div className="rounded-lg overflow-hidden flex h-10 mb-2 border border-slate-700">
                  <div className="flex-1" style={{ background: `rgb(${t.scale[10]})` }} />
                  <div className="flex-1" style={{ background: `rgb(${t.scale[9]})` }} />
                  <div className="flex-1" style={{ background: `rgb(${t.scale[8]})` }} />
                </div>
                <span className="text-sm font-medium text-slate-100">{t.label}</span>
              </button>
            ))}
          </div>
        </div>

        <div>
          <Label>Couleur d'accent</Label>
          <div className="flex flex-wrap items-center gap-3">
            {ACCENTS.map((c) => (
              <button
                key={c}
                onClick={() => update({ accent: c })}
                aria-label={`Accent ${c}`}
                className="w-9 h-9 rounded-full flex items-center justify-center border-2 border-slate-700"
                style={{ background: c }}
              >
                {settings.accent.toLowerCase() === c && <Check className="w-4 h-4" style={{ color: '#fff', filter: 'drop-shadow(0 0 2px #000)' }} />}
              </button>
            ))}
            <label className="flex items-center gap-2 text-sm text-slate-400 cursor-pointer">
              <input
                type="color"
                value={settings.accent}
                onChange={(e) => update({ accent: e.target.value })}
                className="w-9 h-9 rounded-full bg-transparent border-0 p-0 cursor-pointer"
              />
              Personnalisée
            </label>
          </div>
        </div>
      </Section>

      <Section icon={Type} title="Texte">
        <div>
          <Label>Taille du texte</Label>
          <div className="flex flex-wrap gap-2">
            {FONT_SIZES.map((f) => (
              <Choice key={f.v} active={settings.fontSize === f.v} onClick={() => update({ fontSize: f.v })}>
                {f.label}
              </Choice>
            ))}
          </div>
        </div>
        <div>
          <Label>Police</Label>
          <div className="flex flex-wrap gap-2">
            {Object.entries(FONTS).map(([key, f]) => (
              <Choice key={key} active={settings.font === key} onClick={() => update({ font: key })}>
                <span style={{ fontFamily: f.css }}>{f.label}</span>
              </Choice>
            ))}
          </div>
        </div>
        <button
          onClick={reset}
          className="flex items-center gap-1.5 text-sm text-slate-400 hover:text-white transition"
        >
          <RotateCcw className="w-4 h-4" />
          Rétablir les réglages d'origine
        </button>
      </Section>

      <BackupSection
        data={data}
        onRestore={onRestore}
        platform={platform}
        settings={settings}
        update={update}
        autoBackup={autoBackup}
      />

      <div ref={syncRef} className="scroll-mt-24">
        <SyncSection sync={sync} />
      </div>

      {hasDemo && (
        <Section icon={Trash2} title="Données d'exemple">
          <p className="text-sm text-slate-400">
            Des parties d'exemple sont encore présentes dans votre historique. Vous pouvez les supprimer pour ne garder que vos vraies parties.
          </p>
          <button
            onClick={onClearDemo}
            className="flex items-center gap-2 bg-slate-800 hover:bg-slate-700 text-white px-4 py-2 rounded-xl text-sm font-medium transition"
          >
            <Trash2 className="w-4 h-4" />
            Supprimer les parties d'exemple
          </button>
        </Section>
      )}

      <Section icon={RefreshCw} title="Mises à jour">
        <p className="text-sm text-slate-400">
          Version installée : <strong className="text-white">{APP_VERSION}</strong> (du {formatBuild(APP_BUILD)}) · {PLATFORMS[platform]}
        </p>

        <label className="flex items-center gap-2 text-sm text-slate-300 cursor-pointer">
          <input
            type="checkbox"
            checked={settings.autoUpdate}
            onChange={(e) => update({ autoUpdate: e.target.checked })}
            className="w-4 h-4"
          />
          Vérifier automatiquement au démarrage
        </label>

        <div className="flex flex-wrap items-center gap-3">
          <button
            onClick={check}
            disabled={busy}
            className="flex items-center gap-2 bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-white px-4 py-2 rounded-xl text-sm font-medium transition"
          >
            <RefreshCw className={`w-4 h-4 ${info.state === 'checking' ? 'animate-spin' : ''}`} />
            Rechercher une mise à jour
          </button>

          {info.state === 'ready' && (
            <button onClick={apply} className="flex items-center gap-2 bg-amber-500 hover:bg-amber-400 text-slate-950 px-4 py-2 rounded-xl text-sm font-bold transition">
              <Download className="w-4 h-4" />
              Mettre à jour et redémarrer
            </button>
          )}
          {info.state === 'needsFull' && (
            <button onClick={() => openExternal(info.url)} className="flex items-center gap-2 bg-amber-500 hover:bg-amber-400 text-slate-950 px-4 py-2 rounded-xl text-sm font-bold transition">
              <Download className="w-4 h-4" />
              Télécharger l'installeur
            </button>
          )}
        </div>

        {statusText(info) && <p className="text-sm text-slate-300">{statusText(info)}</p>}
      </Section>
    </div>
  );
}
