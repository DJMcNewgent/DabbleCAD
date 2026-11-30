// Build the Android app: node tools/android.js [--release]
//
// Builds the web app, copies it into the Android project (android/) and runs Gradle.
// Needs JDK 21 and the Android SDK (ANDROID_HOME, or android/local.properties with sdk.dir).
// A debug build installs on any device; --release is signed when DABBLECAD_KEYSTORE,
// DABBLECAD_KEYSTORE_PASSWORD, DABBLECAD_KEY_ALIAS and DABBLECAD_KEY_PASSWORD are set.
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { version } = require('../package.json');

const root = path.resolve(__dirname, '..');
const release = process.argv.includes('--release');
const run = (cmd, args, cwd = root) => {
  const res = spawnSync(cmd, args, { cwd, stdio: 'inherit', shell: process.platform === 'win32' });
  if (res.error) throw res.error;
  if (res.status !== 0) process.exit(res.status == null ? 1 : res.status);
};

run('npx', ['vite', 'build']);
run('npx', ['cap', 'sync', 'android']);
const androidDir = path.join(root, 'android');
run(process.platform === 'win32' ? '.\\gradlew.bat' : './gradlew', [release ? 'assembleRelease' : 'assembleDebug', '--no-daemon'], androidDir);

const kind = release ? 'release' : 'debug';
const outDir = path.join(androidDir, 'app', 'build', 'outputs', 'apk', kind);
const built = fs.readdirSync(outDir).find((f) => f.endsWith('.apk'));
if (!built) throw new Error('Gradle finished without producing an APK in ' + outDir);
if (release && built.includes('unsigned')) console.warn('No keystore was given, so this APK is unsigned and cannot be installed as it is.');
const destDir = path.join(root, 'release', version);
fs.mkdirSync(destDir, { recursive: true });
const dest = path.join(destDir, `DabbleCAD-${version}-android${release ? '' : '-debug'}.apk`);
fs.copyFileSync(path.join(outDir, built), dest);
console.log('Built ' + dest);
