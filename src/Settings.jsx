import React from 'react';
import { Palette, Type, RefreshCw, RotateCcw, Check, Download, Upload, Save, Trash2 } from 'lucide-react';
import { THEMES, ACCENTS, FONT_SIZES, FONTS } from './settings.js';
import { APP_VERSION, APP_BUILD, formatBuild, openExternal } from './updater.js';
import { exportBackup, parseBackup, mergeBackup, lastBackup } from './backup.js';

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

function BackupSection({ data, onRestore }) {
  const [msg, setMsg] = React.useState('');
  const [last, setLast] = React.useState(lastBackup());

  const doExport = async () => {
    try {
      await exportBackup(data);
      setLast(lastBackup());
      setMsg('Sauvegarde créée.');
    } catch (e) {
      if (!/cancel/i.test(String((e && e.message) || e))) setMsg(`Échec de la sauvegarde : ${(e && e.message) || e}`);
    }
  };

  const onFile = async (e) => {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!f) return;
    try {
      const merged = mergeBackup(data, parseBackup(await f.text()));
      if (!window.confirm(`Ajouter ${merged.addedGames} partie(s) et ${merged.addedPlayers} joueur(s) à vos données actuelles ?`)) return;
      onRestore(merged);
      setMsg(`Sauvegarde restaurée : ${merged.addedGames} partie(s) et ${merged.addedPlayers} joueur(s) ajouté(s).`);
    } catch (err) {
      setMsg(`Impossible de restaurer : ${err.message}`);
    }
  };

  return (
    <Section icon={Save} title="Sauvegarde">
      <p className="text-sm text-slate-400">
        Vos données restent sur cet appareil. Pour les copier sur un autre appareil, ou les mettre de côté : créez une sauvegarde,
        envoyez le fichier (e-mail, messagerie, clé USB…), puis restaurez-le sur l'autre appareil. Rien n'est écrasé : les
        parties et joueurs manquants sont simplement ajoutés. La partie en cours n'est pas transférée.
      </p>
      <div className="flex flex-wrap gap-3">
        <button onClick={doExport} className="flex items-center gap-2 bg-amber-500 hover:bg-amber-400 text-slate-950 px-4 py-2 rounded-xl text-sm font-bold transition">
          <Download className="w-4 h-4" />
          Sauvegarder mes données
        </button>
        <label className="flex items-center gap-2 bg-slate-800 hover:bg-slate-700 text-white px-4 py-2 rounded-xl text-sm font-medium transition cursor-pointer">
          <Upload className="w-4 h-4" />
          Restaurer un fichier
          <input type="file" onChange={onFile} className="hidden" />
        </label>
      </div>
      <p className="text-xs text-slate-500">
        {last ? `Dernière sauvegarde : ${formatBuild(last)}.` : "Aucune sauvegarde pour l'instant."}
      </p>
      {msg && <p className="text-sm text-slate-300">{msg}</p>}
    </Section>
  );
}

export default function SettingsPanel({ settings, update, reset, updater, data, onRestore, hasDemo, onClearDemo }) {
  const { info, check, apply, platform } = updater;
  const busy = info.state === 'checking' || info.state === 'downloading';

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

      <BackupSection data={data} onRestore={onRestore} />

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
