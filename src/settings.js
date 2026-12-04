import { useCallback, useEffect, useState } from 'react';

const KEY = 'bowling_settings';
export const STEPS = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950];

// Échelles de gris (une par thème), dans l'ordre de STEPS : "r g b"
export const THEMES = {
  dark: {
    label: 'Sombre', light: false,
    scale: ['248 250 252','241 245 249','226 232 240','203 213 225','148 163 184','100 116 139','71 85 105','51 65 85','30 41 59','15 23 42','2 6 23'],
  },
  oled: {
    label: 'Noir OLED', light: false,
    scale: ['250 250 250','244 244 245','228 228 231','212 212 216','161 161 170','113 113 122','82 82 91','58 58 64','30 30 34','12 12 14','0 0 0'],
  },
  ocean: {
    label: 'Océan', light: false,
    scale: ['245 249 252','235 243 250','215 228 240','190 210 228','148 175 200','100 130 160','60 92 124','36 66 98','22 45 72','12 28 48','7 17 32'],
  },
  light: {
    label: 'Clair', light: true,
    scale: ['2 6 23','15 23 42','30 41 59','51 65 85','71 85 105','100 116 139','148 163 184','203 213 225','226 232 240','255 255 255','248 250 252'],
  },
};

export const ACCENTS = ['#f59e0b', '#10b981', '#3b82f6', '#8b5cf6', '#ec4899', '#ef4444', '#06b6d4', '#84cc16'];
export const FONT_SIZES = [
  { v: 14, label: 'Petit' }, { v: 16, label: 'Normal' }, { v: 18, label: 'Grand' }, { v: 20, label: 'Très grand' },
];
export const FONTS = {
  system: { label: 'Système', css: 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif' },
  rounded: { label: 'Arrondie', css: 'ui-rounded, "Nunito", "Segoe UI", "Trebuchet MS", system-ui, sans-serif' },
  mono: { label: 'Machine', css: 'ui-monospace, "Cascadia Code", Consolas, Menlo, monospace' },
};

export const DEFAULTS = { theme: 'dark', accent: '#f59e0b', fontSize: 16, font: 'system', autoUpdate: true, autoBackup: true };

const W = [255, 255, 255];
const B = [0, 0, 0];
const hexToRgb = (h) => {
  h = String(h).replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const n = parseInt(h, 16) || 0;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const mix = (c, t, k) => c.map((v, i) => Math.round(v + (t[i] - v) * k));
const luminance = ([r, g, b]) => (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;

export function accentScale(hex, light) {
  const c = hexToRgb(hex);
  return {
    50: mix(c, W, 0.92), 100: mix(c, W, 0.84), 200: mix(c, W, 0.68),
    300: light ? mix(c, B, 0.45) : mix(c, W, 0.5),
    400: light ? mix(c, B, 0.3) : mix(c, W, 0.25),
    500: c, 600: mix(c, B, 0.12), 700: mix(c, B, 0.28), 800: mix(c, B, 0.42), 900: mix(c, B, 0.56),
  };
}

export function loadSettings() {
  try {
    const s = { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || '{}') };
    if (!THEMES[s.theme]) s.theme = DEFAULTS.theme;
    if (!FONTS[s.font]) s.font = DEFAULTS.font;
    if (typeof s.accent !== 'string' || !/^#[0-9a-f]{6}$/i.test(s.accent)) s.accent = DEFAULTS.accent;
    if (!FONT_SIZES.some((f) => f.v === s.fontSize)) s.fontSize = DEFAULTS.fontSize;
    if (typeof s.autoUpdate !== 'boolean') s.autoUpdate = DEFAULTS.autoUpdate;
    if (typeof s.autoBackup !== 'boolean') s.autoBackup = DEFAULTS.autoBackup;
    return s;
  } catch {
    return { ...DEFAULTS };
  }
}

export function applySettings(s) {
  const root = document.documentElement;
  const t = THEMES[s.theme] || THEMES.dark;
  root.dataset.theme = t.light ? 'light' : 'dark';
  root.style.colorScheme = t.light ? 'light' : 'dark';
  STEPS.forEach((st, i) => root.style.setProperty(`--slate-${st}`, t.scale[i]));
  Object.entries(accentScale(s.accent, t.light)).forEach(([k, v]) =>
    root.style.setProperty(`--accent-${k}`, v.join(' '))
  );
  root.style.setProperty('--on-accent', luminance(hexToRgb(s.accent)) > 0.55 ? '2 6 23' : '255 255 255');
  root.style.setProperty('--font-sans', (FONTS[s.font] || FONTS.system).css);
  root.style.fontSize = `${s.fontSize}px`;
}

export function useSettings() {
  const [settings, setSettings] = useState(loadSettings);
  useEffect(() => {
    applySettings(settings);
    try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* ignore */ }
  }, [settings]);
  const update = useCallback((patch) => setSettings((s) => ({ ...s, ...patch })), []);
  const reset = useCallback(() => setSettings({ ...DEFAULTS }), []);
  return { settings, update, reset };
}
