// Build the iPad app: node tools/ios.js [--simulator | --archive | --upload] [--set-version]
//
// Builds the web app, copies it into the Xcode project (iOS/) and runs xcodebuild. This needs
// a Mac with Xcode; GitHub's Mac runners do it for you (.github/workflows/ios.yml).
//   --simulator    (default) an app for the iPad simulator, checked by tools/ios-check.js
//   --archive      the App Store build as an unsigned archive, to see that it compiles
//   --upload       the App Store build, signed by Apple and sent to App Store Connect. Needs
//                  APPLE_TEAM_ID, APPSTORE_KEY_ID, APPSTORE_ISSUER_ID and APPSTORE_KEY_PATH
//                  (the .p8 file of an App Store Connect API key); see RELEASING.md.
//   --set-version  only write the version of package.json into the Xcode project. Runs on
//                  any computer, and "npm version" does it by itself.
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { version } = require('../package.json');

const root = path.resolve(__dirname, '..');
const project = path.join(root, 'iOS', 'App', 'App.xcodeproj');
const has = (flag) => process.argv.includes(flag);

// Xcode shows and uses the version kept in the project, so it follows package.json
const pbx = path.join(project, 'project.pbxproj');
const before = fs.readFileSync(pbx, 'utf8');
const after = before.replace(/MARKETING_VERSION = [^;]+;/g, `MARKETING_VERSION = ${version};`);
if (after !== before) { fs.writeFileSync(pbx, after); console.log('The Xcode project is now at version ' + version); }
if (has('--set-version')) process.exit(0);

if (process.platform !== 'darwin') {
  console.error('The iPad app can only be built on a Mac with Xcode. On GitHub, run the "iPad app" workflow instead.');
  process.exit(1);
}

const run = (cmd, args, cwd = root) => {
  console.log('> ' + [cmd, ...args].join(' '));
  const res = spawnSync(cmd, args, { cwd, stdio: 'inherit' });
  if (res.error) throw res.error;
  if (res.status !== 0) process.exit(res.status == null ? 1 : res.status);
};

// Every build sent to Apple needs a number higher than the last: the date and time, as 20261231.2359
const now = new Date(), two = (n) => String(n).padStart(2, '0');
const build = process.env.DABBLECAD_BUILD
  || `${now.getUTCFullYear()}${two(now.getUTCMonth() + 1)}${two(now.getUTCDate())}.${two(now.getUTCHours())}${two(now.getUTCMinutes())}`;
const common = ['-project', project, '-scheme', 'App', `MARKETING_VERSION=${version}`, `CURRENT_PROJECT_VERSION=${build}`];
const derived = path.join(root, 'iOS', 'App', 'build');

run('npx', ['vite', 'build']);
run('npx', ['cap', 'sync', 'ios']);

if (!has('--archive') && !has('--upload')) {
  run('xcodebuild', ['build', ...common, '-configuration', 'Debug', '-sdk', 'iphonesimulator',
    '-destination', 'generic/platform=iOS Simulator', '-derivedDataPath', derived, 'CODE_SIGNING_ALLOWED=NO']);
  const app = path.join(derived, 'Build', 'Products', 'Debug-iphonesimulator', 'App.app');
  if (!fs.existsSync(app)) throw new Error('xcodebuild finished without producing ' + app);
  console.log('Built ' + app);
  process.exit(0);
}

const outDir = path.join(root, 'release', version);
fs.mkdirSync(outDir, { recursive: true });
const archive = path.join(outDir, `DabbleCAD-${version}-ipad.xcarchive`);
fs.rmSync(archive, { recursive: true, force: true });
// The archive is left unsigned: it is signed when it is sent, with the certificate Apple keeps
// for the team, so no certificate or profile has to be made, stored or renewed by hand.
run('xcodebuild', ['archive', ...common, '-configuration', 'Release', '-destination', 'generic/platform=iOS',
  '-archivePath', archive, '-derivedDataPath', derived, 'CODE_SIGNING_ALLOWED=NO', 'CODE_SIGNING_REQUIRED=NO', 'CODE_SIGN_IDENTITY=']);
if (!fs.existsSync(path.join(archive, 'Products', 'Applications', 'App.app'))) throw new Error('xcodebuild finished without producing an app in ' + archive);
console.log(`Archived version ${version} (build ${build}) in ${archive}`);
if (!has('--upload')) process.exit(0);

const need = ['APPLE_TEAM_ID', 'APPSTORE_KEY_ID', 'APPSTORE_ISSUER_ID', 'APPSTORE_KEY_PATH'];
const missing = need.filter((name) => !process.env[name]);
if (missing.length) {
  console.error('Sending the build to Apple needs ' + missing.join(', ') + ' (see RELEASING.md).');
  process.exit(1);
}
const options = path.join(outDir, 'ipad-export-options.plist');
fs.writeFileSync(options, `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
	<key>method</key>
	<string>app-store-connect</string>
	<key>destination</key>
	<string>upload</string>
	<key>teamID</key>
	<string>${process.env.APPLE_TEAM_ID}</string>
	<key>signingStyle</key>
	<string>automatic</string>
	<key>manageAppVersionAndBuildNumber</key>
	<false/>
	<key>uploadSymbols</key>
	<true/>
</dict>
</plist>
`);
run('xcodebuild', ['-exportArchive', '-archivePath', archive, '-exportOptionsPlist', options, '-exportPath', path.join(outDir, 'ipad-export'),
  '-allowProvisioningUpdates', '-authenticationKeyPath', path.resolve(process.env.APPSTORE_KEY_PATH),
  '-authenticationKeyID', process.env.APPSTORE_KEY_ID, '-authenticationKeyIssuerID', process.env.APPSTORE_ISSUER_ID]);
console.log(`Version ${version} (build ${build}) was sent to App Store Connect. It appears under TestFlight once Apple has processed it.`);
