// Start the simulator build of the iPad app and let it test itself:
//   node tools/ios-check.js [selftest|shots] [folder for the results]
//
// Needs a Mac with Xcode and the app built by "node tools/ios.js --simulator". The app is
// started in an iPad simulator with "-dabbleCheck <name>"; the page then runs
// src/renderer/ioscheck.js and writes its findings into the app's own storage, where this
// script reads them. "shots" also takes the pictures the page asks for (App Store screenshots).
const { spawn, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const mode = process.argv[2] || 'selftest';
const out = path.resolve(process.argv[3] || path.join(root, 'release', 'ipad-check'));
const app = path.join(root, 'iOS', 'App', 'build', 'Build', 'Products', 'Debug-iphonesimulator', 'App.app');
const id = require('../capacitor.config.json').appId;
// (a simulator of a new iPadOS on a shared runner can take seven minutes; the old limit was eight)
const LIMIT_MS = 15 * 60 * 1000;

const sim = (args, { quiet = false, allowFail = false } = {}) => {
  const res = spawnSync('xcrun', ['simctl', ...args], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (res.error) throw res.error;
  if (res.status !== 0 && !allowFail) throw new Error(`simctl ${args.join(' ')} failed:\n${res.stderr || res.stdout}`);
  if (!quiet && res.stdout.trim()) console.log(res.stdout.trim());
  return res.stdout;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** The largest iPad of the newest iPadOS that the installed simulators have. */
function pickDevice() {
  const { devices } = JSON.parse(sim(['list', 'devices', 'available', '-j'], { quiet: true }));
  const number = (runtime) => (runtime.match(/iOS-(\d+)-(\d+)/) || [0, 0, 0]).slice(1).map(Number);
  const all = [];
  for (const [runtime, list] of Object.entries(devices)) {
    if (!/iOS-/.test(runtime)) continue;
    const [major, minor] = number(runtime);
    for (const d of list) if (/iPad/.test(d.name)) all.push({ ...d, runtime, rank: major * 100 + minor, size: /13-inch|12\.9-inch/.test(d.name) ? 2 : /Pro|Air/.test(d.name) ? 1 : 0 });
  }
  if (!all.length) throw new Error('No iPad simulator is installed. Add one in Xcode > Settings > Components.');
  all.sort((a, b) => b.rank - a.rank || b.size - a.size || (/Pro/.test(b.name) ? 1 : 0) - (/Pro/.test(a.name) ? 1 : 0));
  return all[0];
}

(async () => {
  if (process.platform !== 'darwin') throw new Error('The iPad simulator only exists on a Mac.');
  if (!fs.existsSync(app)) throw new Error('Build the app first: node tools/ios.js --simulator');
  fs.mkdirSync(out, { recursive: true });
  const device = pickDevice();
  console.log(`Using ${device.name} (${device.runtime.replace(/^.*SimRuntime\./, '')})`);
  if (device.state !== 'Booted') sim(['boot', device.udid], { allowFail: true });
  sim(['bootstatus', device.udid, '-b'], { quiet: true });
  sim(['uninstall', device.udid, id], { allowFail: true, quiet: true }); // start without designs or settings of an earlier run
  sim(['install', device.udid, app]);
  // pictures for the App Store show the clock and battery Apple shows in its own
  if (mode === 'shots') sim(['status_bar', device.udid, 'override', '--time', '9:41', '--batteryState', 'charged', '--batteryLevel', '100', '--wifiBars', '3'], { allowFail: true, quiet: true });

  // everything the app prints, the page's own console included
  const log = fs.createWriteStream(path.join(out, 'app.log'));
  const child = spawn('xcrun', ['simctl', 'launch', '--console-pty', device.udid, id, '-dabbleCheck', mode], { stdio: ['ignore', 'pipe', 'pipe'] });
  child.stdout.pipe(log);
  child.stderr.pipe(log);

  let folder = null, result = null;
  const started = Date.now();
  while (Date.now() - started < LIMIT_MS && !result) {
    await sleep(400);
    if (!folder) {
      const data = sim(['get_app_container', device.udid, id, 'data'], { allowFail: true, quiet: true }).trim();
      if (!data) continue;
      folder = path.join(data, 'Library', 'Application Support', 'dabblecad', 'check');
    }
    const ask = path.join(folder, 'shot.json');
    if (fs.existsSync(ask)) {
      let name = 'shot';
      try { name = String(JSON.parse(fs.readFileSync(ask, 'utf8')).name).replace(/[^A-Za-z0-9._-]/g, '_'); } catch { /* still being written: next round */ continue; }
      sim(['io', device.udid, 'screenshot', path.join(out, name + '.png')], { quiet: true });
      fs.rmSync(ask, { force: true });
      console.log('Took the picture ' + name);
    }
    const done = path.join(folder, 'result.json');
    if (fs.existsSync(done)) { try { result = JSON.parse(fs.readFileSync(done, 'utf8')); } catch { /* still being written */ } }
  }
  sim(['io', device.udid, 'screenshot', path.join(out, 'end.png')], { allowFail: true, quiet: true });
  sim(['terminate', device.udid, id], { allowFail: true, quiet: true });
  if (mode === 'shots') sim(['status_bar', device.udid, 'clear'], { allowFail: true, quiet: true });
  // the app can still be printing when it is stopped: let go of the log first, so nothing is written to it once it is closed
  child.stdout.unpipe(log); child.stderr.unpipe(log);
  log.on('error', () => {});
  child.kill();
  await new Promise((r) => log.end(r));

  const printed = fs.readFileSync(path.join(out, 'app.log'), 'utf8');
  // What the page itself reported as an error, a storyboard class that was not found, a crash in
  // Swift. The check asks for three things that must be refused; those refusals are printed too.
  const refused = /Path is outside the app's storage|Only web and mail links can be opened/;
  const errors = printed.split('\n').filter((line) => /\u26A1\uFE0F?\s+\[error\]|Unknown class|Fatal error/.test(line) && !refused.test(line));
  if (!result) {
    console.log(printed.split('\n').slice(-80).join('\n'));
    throw new Error('The app did not finish its check within ' + LIMIT_MS / 60000 + ' minutes (see app.log and end.png).');
  }
  fs.writeFileSync(path.join(out, 'result.json'), JSON.stringify(result, null, 1));
  console.log(JSON.stringify(result.info, null, 1));
  if (errors.length) console.log('Errors the app printed:\n' + errors.join('\n'));
  if (result.fails.length) throw new Error('The iPad check failed:\n  ' + result.fails.join('\n  '));
  if (errors.length) throw new Error('The app printed errors while it ran.');
  console.log('The iPad check passed.');
})().catch((err) => { console.error(err.message || err); process.exit(1); });
