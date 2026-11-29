// Ad-hoc signs the packaged macOS app (no Apple Developer certificate).
// Apple Silicon refuses to launch binaries with no/broken signature, and
// packaging invalidates Electron's original ad-hoc signature — so re-sign
// the whole bundle before the DMG/ZIP is built.
const { execFileSync } = require('child_process');
const path = require('path');

exports.default = async function adhocSign(context) {
    if (context.electronPlatformName !== 'darwin') return;
    const app = path.join(context.appOutDir, `${context.packager.appInfo.productFilename}.app`);
    execFileSync('codesign', ['--force', '--deep', '--sign', '-', app], { stdio: 'inherit' });
    execFileSync('codesign', ['--verify', '--deep', '--strict', app], { stdio: 'inherit' });
    console.log(`  • ad-hoc signed  ${app}`);
};
