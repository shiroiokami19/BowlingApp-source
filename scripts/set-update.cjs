// Enregistre l'adresse des mises à jour dans update.json.
// Accepte "pseudo/depot", l'adresse du dépôt GitHub, ou l'adresse de votre propre site.
const fs = require('fs');
let a = String(process.argv[2] || '').trim().replace(/\/+$/, '');
if (/^[\w.-]+\/[\w.-]+$/.test(a)) a = `https://github.com/${a}/releases/download/live`;
else if (/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+$/.test(a)) a += '/releases/download/live';
if (!/^https:\/\//.test(a)) { console.error("Adresse invalide : elle doit être de la forme pseudo/depot ou commencer par https://"); process.exit(1); }
fs.writeFileSync('update.json', JSON.stringify({ base: a }, null, 2));
console.log('Adresse des mises à jour enregistrée :', a);
