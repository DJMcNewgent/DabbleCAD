// Version history: earlier copies of a design, kept as it is saved, that can be brought back.
import { h, clear, modal, button, toast, confirmDialog, promptDialog } from './dom.js';
import { platform, isDesktop, isAndroid } from '../platform.js';
import { serializeDoc, deserializeDoc, countShapes, uid } from '../core/doc.js';

export const AUTO_EVERY_MS = 10 * 60 * 1000; // an automatic version at most this often
// a browser tab only has a few megabytes of storage for everything
const roomy = isDesktop || isAndroid;
export const MAX_AUTO = roomy ? 15 : 3;
export const MAX_NAMED = roomy ? 40 : 4;
const MAX_BYTES = roomy ? 60e6 : 400e3;

function when(ts) {
  const d = new Date(ts), now = new Date();
  const time = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  if (d.toDateString() === now.toDateString()) return 'Today ' + time;
  const y = new Date(now); y.setDate(now.getDate() - 1);
  if (d.toDateString() === y.toDateString()) return 'Yesterday ' + time;
  return d.toLocaleDateString() + ' ' + time;
}

/**
 * Keep a version of a design. `label` names it (a named version is only removed by hand);
 * without one it is an automatic version and the oldest of those are dropped.
 */
export async function saveVersion(designId, json, { name = '', label = '', thumb = '', shapes = null } = {}) {
  if (!designId || !json || json.length > MAX_BYTES) return false;
  const id = uid('v');
  const ok = await platform.saveVersion(id, json, { versionOf: designId, name, label, modified: Date.now(), thumb, shapes, auto: !label });
  if (ok === false) return false;
  const all = await platform.listVersions(designId);
  const extra = [...all.filter((v) => v.auto).slice(MAX_AUTO), ...all.filter((v) => !v.auto).slice(MAX_NAMED)];
  for (const v of extra) await platform.deleteDesign(v.id);
  return true;
}

export async function deleteVersions(designId) {
  for (const v of await platform.listVersions(designId)) await platform.deleteDesign(v.id);
}

/** Put a version back as the open design. What was open is kept as a version first. */
export async function restoreVersion(app, version) {
  const text = await platform.loadDesign(version.id);
  if (!text) throw new Error('that version is missing');
  const doc = deserializeDoc(text);
  if (app.meshMode.active) app.meshMode.exit(true);
  if (app.editor.editing) { try { await app.editor.exitGroup(); } catch (err) { console.error(err); } }
  const current = app.editor.doc;
  current.laser = app.laser.getDoc();
  current.cnc = app.cnc.getDoc();
  current.vcnc = app.vcnc.getDoc();
  await saveVersion(app.designId, serializeDoc(current), { name: current.name, label: 'Before going back to ' + (version.label || when(version.modified)), thumb: app.viewport.snapshot(240, 180), shapes: countShapes(current.nodes) });
  doc.name = current.name; // going back in time does not rename the design
  await app._loadDoc(doc, app.designId);
  app.dirty = true;
  await app.flushSave(true);
}

export function versionsDialog(app) {
  const m = modal({ title: 'Version history', width: 600 });
  const list = h('div', { class: 'version-list' });
  const on = app.settings.versions !== false;

  async function refresh() {
    const versions = await platform.listVersions(app.designId);
    clear(list);
    if (!versions.length) {
      list.append(h('div', { class: 'side-empty' }, on
        ? 'No earlier versions yet. DabbleCAD keeps one every ten minutes or so while you work, and whenever you press “Keep this version”.'
        : 'Automatic versions are switched off in Settings. Press “Keep this version” to save one by hand.'));
      return;
    }
    for (const v of versions) {
      const row = h('div', { class: 'version-row' },
        h('div', { class: 'version-thumb', style: v.thumb ? { backgroundImage: `url(${v.thumb})` } : {} }),
        h('div', { class: 'version-text' }, h('b', {}, v.label || when(v.modified)), h('small', {}, `${v.label ? when(v.modified) + ' · ' : ''}${v.shapes != null ? v.shapes + ' shapes' : ''}${v.auto ? ' · automatic' : ''}`)),
        button({ label: 'Go back to this', cls: 'btn-outline', title: 'Replace the open design with this version. What you have now is kept as a version first.', onClick: async () => {
          try { await restoreVersion(app, v); toast('Went back to ' + (v.label || when(v.modified))); m.close(); }
          catch (err) { toast('Could not open that version: ' + (err.message || err), 'error', 5000); }
        } }),
        button({ label: 'Open as a copy', cls: 'btn-ghost', title: 'Make a new design from this version and leave this one alone', onClick: async () => {
          try {
            const doc = deserializeDoc(await platform.loadDesign(v.id));
            doc.name = `${doc.name || 'Design'} (${v.label || when(v.modified)})`;
            await platform.saveDesign(uid('d'), serializeDoc(doc), { name: doc.name, modified: Date.now(), thumb: v.thumb || '', shapes: v.shapes });
            toast('Saved as a new design in Your designs');
          } catch (err) { toast('Could not copy that version: ' + (err.message || err), 'error', 5000); }
        } }),
        button({ icon: 'trash', cls: 'btn-ghost', title: 'Delete this version', onClick: async () => {
          if (!(await confirmDialog('Delete version', 'This earlier version will be permanently deleted.', 'Delete', true))) return;
          await platform.deleteDesign(v.id);
          refresh();
        } }));
      list.append(row);
    }
  }

  m.body.append(
    h('div', { class: 'version-head' },
      h('div', { class: 'insp-note', style: { flex: 1 } }, `Earlier versions of “${app.editor.doc.name}”, newest first. They are stored on this ${isAndroid ? 'device' : 'computer'} with your designs.`),
      button({ label: 'Keep this version', icon: 'star', cls: 'btn-primary', title: 'Save the design as it is now, under a name', onClick: async () => {
        const label = await promptDialog('Keep this version', 'Name', 'Before changes');
        if (label == null) return;
        if (await app.keepVersion(label.trim() || 'Kept version')) toast('Version kept'); else toast('Could not keep a version', 'error', 4000);
        refresh();
      } })),
    list);
  refresh();
  return m;
}
