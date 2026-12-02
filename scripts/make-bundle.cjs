// Fabrique les fichiers web de la mise à jour dans bundle-out/ :
//   bundle.json (liste + empreintes) + les fichiers de l'appli.
// Il suffit de les mettre à l'adresse indiquée dans update.json.
const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const MIN_SHELL = 2; // niveau minimal pour appliquer le bundle : 2 = Filesystem/Share (Android 1.2+) et Electron.
// Ne pas exiger le niveau 3 (photo/OCR) ici : le bundle se dégrade tout seul
// (photo via sélecteur intégré, OCR masqué) et les anciennes versions se
// mettent ainsi à jour SANS réinstaller l'APK ni l'exe.
const root = path.join(__dirname, '..');
const out = path.join(root, 'bundle-out');
const dist = path.join(root, 'dist');
const BUILD = Date.now();

if (!process.env.SKIP_VITE) {
  let base = '';
  try { base = JSON.parse(fs.readFileSync(path.join(root, 'update.json'), 'utf8')).base || ''; } catch { /* vide */ }
  if (!base) {
    console.error("update.json ne contient aucune adresse : une mise à jour fabriquée ainsi ne pourrait plus se mettre à jour elle-même.\nLancez : node scripts/set-update.cjs pseudo/depot");
    process.exit(1);
  }
}
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
if (!process.env.SKIP_VITE) {
  execSync('npx vite build', { cwd: root, stdio: 'inherit', env: { ...process.env, BUILD_TS: String(BUILD) } });
}

const files = [];
(function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { walk(p); continue; }
    const rel = path.relative(dist, p).split(path.sep).join('/');
    // Nom unique par build : évite que le CDN de GitHub serve un ancien fichier
    // (build.json et index.html gardent sinon le même nom d'une release à l'autre).
    const asset = `${BUILD}__${rel.replace(/\//g, '__')}`;
    const buf = fs.readFileSync(p);
    fs.copyFileSync(p, path.join(out, asset));
    files.push({ path: rel, asset, sha256: crypto.createHash('sha256').update(buf).digest('hex') });
  }
})(dist);

const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const buildInDist = JSON.parse(fs.readFileSync(path.join(dist, 'build.json'), 'utf8')).build;
const repo = process.env.RELEASES_REPO || process.env.GITHUB_REPOSITORY;
const manifest = {
  build: buildInDist,
  version: pkg.version,
  minShell: MIN_SHELL,
  fullUrl: repo ? `https://github.com/${repo}/releases/latest` : '',
  files,
};
fs.writeFileSync(path.join(out, 'bundle.json'), JSON.stringify(manifest, null, 2));
console.log(`Mise à jour prête : ${files.length} fichiers, build ${buildInDist} -> ${out}`);
