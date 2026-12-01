// Intègre l'icône dans l'exécutable Windows avec le paquet "rcedit" (aucun droit administrateur requis).
// Si cette étape échoue, la compilation continue simplement avec l'icône par défaut.
const path = require('path');

module.exports = async function afterPack(context) {
  if (context.electronPlatformName !== 'win32') return;
  const exe = path.join(context.appOutDir, `${context.packager.appInfo.productFilename}.exe`);
  const icon = path.join(__dirname, '..', 'build', 'icon.ico');
  try {
    const mod = await import('rcedit');
    const rcedit = mod.rcedit || mod.default || mod;
    await rcedit(exe, {
      icon,
      'version-string': {
        ProductName: 'Bowling Score & Analytics',
        FileDescription: 'Bowling Score & Analytics',
        LegalCopyright: '',
      },
    });
    console.log('  • icône intégrée à l\'application');
  } catch (e) {
    console.warn('  • icône non intégrée (la compilation continue) :', e && e.message);
  }
};
module.exports.default = module.exports;
