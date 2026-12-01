// Après "cap add android" : version de l'APK + signature avec la clé du projet
// (la même clé partout = les mises à jour s'installent par-dessus l'ancienne version).
const fs = require('fs');
const path = require('path');
const gradlePath = path.join(__dirname, '..', 'android', 'app', 'build.gradle');
const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
let g = fs.readFileSync(gradlePath, 'utf8');
const [ma, mi, pa] = pkg.version.split('.').map((n) => parseInt(n, 10) || 0);
// versionCode = minutes depuis 2026 : chaque APK est plus récent que le précédent
const versionCode = Math.floor((Date.now() - Date.UTC(2026, 0, 1)) / 60000);
g = g.replace(/versionCode\s+\d+/, `versionCode ${versionCode}`)
     .replace(/versionName\s+"[^"]*"/, `versionName "${pkg.version}"`);
// Gradle plus récent : compatible avec les Java récents (21/22) installés sur le PC
const wrapperPath = path.join(__dirname, '..', 'android', 'gradle', 'wrapper', 'gradle-wrapper.properties');
if (fs.existsSync(wrapperPath)) {
  const w = fs.readFileSync(wrapperPath, 'utf8').replace(/gradle-[\d.]+-(bin|all)\.zip/, 'gradle-8.7-bin.zip');
  fs.writeFileSync(wrapperPath, w);
}
if (!g.includes('bowling-signing')) {
  const signing = `    // bowling-signing
    signingConfigs {
        release {
            storeFile file("../../android-signing/bowling.keystore")
            storePassword System.getenv("BOWLING_KEYSTORE_PASSWORD")
            keyAlias "bowling"
            keyPassword System.getenv("BOWLING_KEYSTORE_PASSWORD")
        }
    }
`;
  g = g.replace(/(\n\s*)buildTypes\s*\{/, (m, ws) => `\n${signing}${ws}buildTypes {`);
  g = g.replace(/(buildTypes\s*\{\s*release\s*\{)/, '$1\n            signingConfig signingConfigs.release');
}
// Le mot de passe n'est plus écrit dans le projet : il vient de l'environnement (secret GitHub, ou fichier local ignoré par git).
// Ces remplacements corrigent aussi un build.gradle patché par une ancienne version du script.
g = g.replace(/storePassword\s+"[^"]*"/, 'storePassword System.getenv("BOWLING_KEYSTORE_PASSWORD")')
     .replace(/keyPassword\s+"[^"]*"/, 'keyPassword System.getenv("BOWLING_KEYSTORE_PASSWORD")');
fs.writeFileSync(gradlePath, g);
console.log('build.gradle patché, version', pkg.version);

// Icônes de l'appli + écran de démarrage (remplacent ceux de Capacitor)
const resSrc = path.join(__dirname, '..', 'android-resources', 'res');
const resDst = path.join(__dirname, '..', 'android', 'app', 'src', 'main', 'res');
function copyDir(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, e.name), d = path.join(dst, e.name);
    if (e.isDirectory()) copyDir(s, d); else fs.copyFileSync(s, d);
  }
}
if (fs.existsSync(resSrc) && fs.existsSync(resDst)) {
  copyDir(resSrc, resDst);
  const splash = path.join(__dirname, '..', 'android-resources', 'splash.png');
  (function walk(dir) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p); else if (e.name === 'splash.png') fs.copyFileSync(splash, p);
    }
  })(resDst);
  console.log('icônes Android installées');
}
