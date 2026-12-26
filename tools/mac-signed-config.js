// Write the packaging settings for a Mac build signed with a Developer ID and notarized by
// Apple:  node tools/mac-signed-config.js   (prints the path of the file it wrote)
//
// electron-builder.json makes the everyday Mac build: an ad-hoc signature ("identity": "-"),
// no hardened runtime, no notarization. A release that Gatekeeper opens without a warning needs
// the opposite of all three, and "identity" has to be left out so the certificate given in
// CSC_LINK is found. A setting cannot be taken away on the command line, so this writes a copy.
// See "Mac signing and notarization" in RELEASING.md.
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const config = JSON.parse(fs.readFileSync(path.join(root, 'electron-builder.json'), 'utf8'));
const entitlements = 'build/entitlements.mac.developer-id.plist';
delete config.mac.identity;
Object.assign(config.mac, {
  hardenedRuntime: true,
  gatekeeperAssess: false,
  entitlements,
  entitlementsInherit: entitlements,
  notarize: true,
});
const out = path.join(root, 'release', 'electron-builder.mac-signed.json');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify(config, null, 2) + '\n');
console.log(path.relative(root, out).replace(/\\/g, '/'));
