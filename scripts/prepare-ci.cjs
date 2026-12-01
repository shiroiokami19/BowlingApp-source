// GitHub Actions : version = tag de la release, adresse des mises à jour = ce dépôt.
const fs = require('fs');
// RELEASES_REPO : dépôt public où sont publiées les mises à jour (facultatif ; par défaut, ce dépôt)
const repo = process.env.RELEASES_REPO || process.env.GITHUB_REPOSITORY || '';
const tag = process.env.TAG || '';
const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
if (/^v?\d+\.\d+\.\d+$/.test(tag)) {
  pkg.version = tag.replace(/^v/, '');
  fs.writeFileSync('package.json', JSON.stringify(pkg, null, 2));
}
if (repo) fs.writeFileSync('update.json', JSON.stringify({ base: `https://github.com/${repo}/releases/download/live` }));
console.log('Version:', pkg.version, '| Depot:', repo);
