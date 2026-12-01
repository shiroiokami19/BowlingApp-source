// Fabrique le paquet Microsoft Store (.appx) à partir de store-identity.json (valeurs copiées depuis Partner Center).
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const root = path.join(__dirname, '..');
const read = (f) => JSON.parse(fs.readFileSync(path.join(root, f), 'utf8'));
const id = read('store-identity.json');

const errors = [];
if (!id.identityName || /\s/.test(id.identityName)) errors.push('identityName : à recopier tel quel depuis Partner Center (Package/Identity/Name), sans espace.');
if (!/^CN=/.test(id.publisher || '')) errors.push('publisher : doit commencer par CN= (Package/Identity/Publisher).');
if (!id.publisherDisplayName) errors.push('publisherDisplayName : à recopier depuis Partner Center (Package/Properties/PublisherDisplayName).');
if (errors.length) {
  console.error('\nstore-identity.json incomplet :\n - ' + errors.join('\n - '));
  console.error('\nPartner Center > votre appli > Gestion de l\'application > Identité du produit : copiez les 3 valeurs, exactement (majuscules comprises).');
  process.exit(1);
}

// Version Store : les mises à jour passent uniquement par le Store (politique Microsoft) -> pas d'adresse de mise à jour
const updatePath = path.join(root, 'update.json');
const savedUpdate = fs.existsSync(updatePath) ? fs.readFileSync(updatePath, 'utf8') : null;
const restore = () => { if (savedUpdate !== null) fs.writeFileSync(updatePath, savedUpdate); else fs.rmSync(updatePath, { force: true }); };
fs.writeFileSync(updatePath, JSON.stringify({ base: '' }));

const run = (label, args) => {
  console.log(`\n> ${label}`);
  const r = spawnSync(process.execPath, args, { cwd: root, stdio: 'inherit' });
  return r.status === 0;
};
let ok = false;
try {
  ok =
    run('compilation de l\'interface', [path.join(root, 'node_modules', 'vite', 'bin', 'vite.js'), 'build']) &&
    run('paquet Microsoft Store', [
      path.join(root, 'node_modules', 'electron-builder', 'cli.js'),
      '--win', 'appx', '--publish', 'never',
      `-c.appx.identityName=${id.identityName}`,
      `-c.appx.publisher=${id.publisher}`,
      `-c.appx.publisherDisplayName=${id.publisherDisplayName}`,
      `-c.appx.applicationId=${id.applicationId || 'BowlingAnalytics'}`,
      `-c.appx.displayName=${id.displayName || 'Bowling Analytics'}`,
    ]);
} finally {
  restore();
}
if (!ok) {
  console.error('\nÉchec. Si le message parle de « symbolic link » : activez le Mode développeur de Windows');
  console.error('(Paramètres > Système > Pour les développeurs), puis relancez.');
  process.exit(1);
}
const out = path.join(root, 'dist-electron');
const pkgs = fs.readdirSync(out).filter((f) => /\.(appx|msix)$/i.test(f));
fs.mkdirSync(path.join(root, 'sortie'), { recursive: true });
for (const f of pkgs) fs.copyFileSync(path.join(out, f), path.join(root, 'sortie', f));
console.log(`\nOK : ${pkgs.join(', ') || '(aucun paquet trouvé)'} -> dossier sortie/\nÀ envoyer dans Partner Center (Packages).`);
