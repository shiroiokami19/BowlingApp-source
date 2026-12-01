import { useCallback, useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { Browser } from '@capacitor/browser';
import * as live from './liveupdate.js';

/* global __APP_VERSION__, __APP_BUILD__ */
export const APP_VERSION = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '0.0.0';
export const APP_BUILD = typeof __APP_BUILD__ !== 'undefined' ? __APP_BUILD__ : 0;

export const platform =
  typeof window !== 'undefined' && window.desktop ? 'desktop'
  : Capacitor.isNativePlatform() ? 'android'
  : 'web';

export const formatBuild = (ts) =>
  ts ? new Date(Number(ts)).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : '—';

export async function openExternal(url) {
  if (!url) return;
  if (platform === 'android') await Browser.open({ url });
  else window.open(url, '_blank', 'noopener');
}

const CHECK_EVERY = 30 * 60 * 1000; // 30 min
const MIN_GAP = 10 * 60 * 1000; // au retour dans l'appli : pas plus d'une vérification / 10 min

export function useUpdater(autoCheck) {
  const [info, setInfo] = useState({ state: 'idle' });
  const [applying, setApplying] = useState(false);
  const lastCheck = useRef(0);
  const infoRef = useRef(info);
  infoRef.current = info;

  const merge = useCallback((d) => {
    setInfo((prev) => (d.state === 'downloading' && prev.state === 'downloading' ? { ...prev, ...d } : d));
  }, []);

  useEffect(() => {
    if (platform === 'desktop') return window.desktop.onStatus(merge);
  }, [merge]);

  const check = useCallback(async () => {
    lastCheck.current = Date.now();
    try {
      if (platform === 'desktop') { merge({ state: 'checking' }); await window.desktop.check(); }
      else if (platform === 'android') await live.checkAndDownload(merge);
      else merge({ state: 'unsupported' });
    } catch (e) {
      merge({ state: 'error', message: String((e && e.message) || e) });
    }
  }, [merge]);

  const apply = useCallback(async () => {
    setApplying(true);
    try {
      if (platform === 'desktop') await window.desktop.apply();
      else if (platform === 'android') await live.apply(infoRef.current.build);
    } catch (e) {
      setApplying(false);
      merge({ state: 'error', message: String((e && e.message) || e) });
    }
  }, [merge]);

  // Vérification au démarrage, puis toutes les 30 min, et au retour dans l'appli
  useEffect(() => {
    if (!autoCheck || platform === 'web') return;
    const idle = () => !['checking', 'downloading', 'ready'].includes(infoRef.current.state);
    const first = setTimeout(check, 3000);
    const iv = setInterval(() => { if (idle()) check(); }, CHECK_EVERY);
    const onVisible = () => {
      if (document.visibilityState === 'visible' && idle() && Date.now() - lastCheck.current > MIN_GAP) check();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => { clearTimeout(first); clearInterval(iv); document.removeEventListener('visibilitychange', onVisible); };
  }, [autoCheck, check]);

  return { info, check, apply, applying, platform };
}
