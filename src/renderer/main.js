import * as THREE from 'three';
import { App } from './app.js';
import * as i18n from './i18n.js';
import * as shapes from './core/shapes.js';
import * as doc from './core/doc.js';
import * as geometry from './core/geometry.js';
import * as io from './core/io.js';
import * as solid from './core/solid.js';
import * as dialogs from './ui/dialogs.js';
import * as meshops from './core/meshops.js';
import * as meshanalysis from './core/meshanalysis.js';
import * as laserModel from './laser/model.js';
import * as laserGcode from './laser/gcode.js';
import * as laserOps from './laser/ops.js';
import * as laserIo from './laser/io.js';
import * as laserTools from './laser/tools.js';
import * as laserDepth from './laser/depthmap.js';
import * as depthai from './core/depthai.js';
import * as laserBox from './laser/boxmaker.js';
import * as laserExtras from './laser/extras.js';
import * as cncCam from './cnc/cam.js';
import * as cncTwoside from './cnc/twoside.js';
import * as cncGcode from './cnc/gcode.js';
import * as cncWizards from './cnc/wizards.js';
import * as cncDialogs from './cnc/dialogs.js';
import * as cncTools from './cnc/tooldb.js';
import { GrblSim } from './cnc/grblsim.js';
import { Simulator as CncSimulator } from './cnc/sim.js';
import * as expr from './core/expr.js';
import * as gizmo from './view/gizmo.js';
import * as sketch from './ui/sketch.js';
import * as relief from './core/relief.js';
import * as drawing from './core/drawing.js';
import * as tiling from './core/tiling.js';
import * as laserNest from './laser/nest.js';
import * as tiledialog from './ui/tiledialog.js';
import * as palette from './ui/palette.js';
import * as versions from './ui/versions.js';
import * as thumbs from './view/thumbs.js';
import { PathView3D } from './cnc/view3d.js';
import * as printtools from './core/printtools.js';
import * as printui from './ui/printtools.js';
import * as gif from './core/gif.js';
import * as lessons from './ui/lessons.js';
import * as printcheck from './core/printcheck.js';
import * as printer from './core/printer.js';
import * as fittools from './core/fittools.js';
import * as printfix from './core/printfix.js';
import * as fitui from './ui/fitdialogs.js';
import * as printdialog from './ui/printdialog.js';
import * as generators from './core/generators.js';
import * as slicer from './core/slicer.js';
import * as sliceui from './ui/slicedialog.js';
import * as colorparts from './core/colorparts.js';
import * as colorui from './ui/colordialogs.js';
import * as filamentpaint from './core/filamentpaint.js';
import * as values from './core/values.js';
import * as texture from './core/texture.js';
import * as textureui from './ui/texturedialog.js';
import * as valuesui from './ui/valuesdialog.js';
import { unzipSync, strFromU8 } from 'three/examples/jsm/libs/fflate.module.js';
import { platform } from './platform.js';
import { installTouch, installHoldMenus } from './touch.js';

installTouch();
const app = new App();
// Handy for debugging and automated checks from DevTools (F12).
window.dabble = app;
window.dabbleLib = { texture, textureui, values, valuesui, colorui, filamentpaint, zip: { unzipSync, strFromU8 }, slicer, sliceui, colorparts, printcheck, printer, fittools, printfix, fitui, printdialog, generators, i18n, depthai, THREE, printtools, printui, gif, lessons, shapes, doc, geometry, io, solid, dialogs, meshops, meshanalysis, expr, gizmo, sketch, relief, drawing, tiling, tiledialog, palette, versions, platform, touch: { installHoldMenus }, thumbs, PathView3D, laser: { model: laserModel, gcode: laserGcode, ops: laserOps, io: laserIo, tools: laserTools, depthmap: laserDepth, boxmaker: laserBox, extras: laserExtras, nest: laserNest }, cnc: { twoside: cncTwoside, cam: cncCam, gcode: cncGcode, wizards: cncWizards, dialogs: cncDialogs, tooldb: cncTools, GrblSim, Simulator: CncSimulator } };
const started = app.init();
window.dabbleStarted = started; // settles when the first design is open: the automated checks wait for it
// the iPad build check (tools/ios-check.js): only a simulator build ever asks for it
if (window.dabbleCheck) started.then(() => import('./ioscheck.js')).then((check) => check.run(app, window.dabbleCheck)).catch((err) => console.error(err));
started.catch((err) => {
  console.error(err);
  const boot = document.getElementById('boot');
  if (!boot) return;
  const sub = boot.querySelector('.boot-sub');
  sub.textContent = 'DabbleCAD could not start: ' + (err && err.message ? err.message : err);
  // Most start-up failures are graphics related: switch to the software renderer and
  // restart once by itself; if that fails too, offer the button.
  const graphics = /webgl|context/i.test(String(err && err.message));
  if (window.dabbleNative && graphics && app.settings && app.settings.gpu !== 'off') {
    sub.textContent = 'Graphics acceleration is not available here. Restarting with software rendering…';
    window.dabbleNative.setSettings({ gpu: 'off', gpuAutoDisabled: true }).then(() => window.dabbleNative.relaunch());
    return;
  }
  if (window.dabbleNative) {
    const btn = document.createElement('button');
    btn.className = 'btn btn-primary';
    btn.style.marginTop = '14px';
    btn.textContent = 'Restart with software rendering';
    btn.onclick = async () => { await window.dabbleNative.setSettings({ gpu: 'off' }); window.dabbleNative.relaunch(); };
    boot.append(btn);
  }
});
