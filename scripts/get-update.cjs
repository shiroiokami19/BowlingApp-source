try { process.stdout.write(String(JSON.parse(require('fs').readFileSync('update.json', 'utf8')).base || '')); } catch { /* vide */ }
