<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/logo-dark.png">
    <img src="docs/logo.png" alt="DabbleCAD" width="560">
  </picture>
</p>

# DabbleCAD

**One offline, open-source app for 3D design, laser projects, and depth maps.**

## Update: 1 January 2027 (version 2.15.0)

- **Revolve a sketch after it is made:** the Shape panel of a Sketch, a Scribble or an imported
  drawing has a new **Make 3D** choice, **Pull up (extrude)** or **Revolve (spin around an
  axis)**, so an outline that was pulled up can be revolved afterwards, and put back. Choose
  the **Axis**: the left, right, bottom or top edge of the outline, its middle, or (for a
  sketch) the sketch's centre line. A **gap to the axis** leaves a hole through the middle.
  The Sketch window has the same choices and shows the axis as you draw. Asked for by a
  user. Checked by automated tests.
- **Italian:** DabbleCAD can be shown in Italian (Italiano), contributed by
  [lnunezr-zac](https://github.com/lnunezr-zac). Choose it under **Settings > Language**.
  The texts added since the file was made were translated by machine.

## Update: 30 December 2026 (version 2.14.0)

- **Move the machine from the drawing (CNC):** the Design tab of the CNC workspace has a new
  **Move the machine** tool. While it is on, a click on the drawing sends the spindle to
  that spot, the arrow keys jog X and Y, and Page Up and Page Down jog Z, by the chosen step
  or for as long as a key is held. The bar above the drawing has Connect, the position,
  the step, the jog speed and Stop. Before it crosses to a clicked spot the bit is raised to
  the safe height if it is lower; it is never lowered.
- **Trace the job before cutting (CNC):** **Trace on the machine** runs the machine along
  the job with the spindle off, so you can check the clamps and the edges of the material.
  It follows the lines of each shape that is cut, or a box around the whole job, at the
  safe height or at the height the bit is at. The Machine tab has the same choices; a
  G-code file that was opened is traced round a box. Asked for by a user. Checked by
  automated tests on the built-in demo machine; it has not been run on a real router.

## Update: 29 December 2026 (version 2.13.2)

- **More sides on round shapes:** Cylinder, Cylinder Hole, Cone, Tube, Ring, Cup, Torus and
  Teardrop Hole can now have up to **256 sides** (the limit was 96), so large round parts
  come out smoother. On a part 200 mm across, each flat is 6.5 mm long at 96 sides, 4.9 mm
  at 128 and 2.5 mm at 256. Sphere, Half Sphere, Paraboloid, Capsule, Egg and Bowl go from
  96 steps to 128. A sketch spun round an axis, the Round Roof, the Bent Pipe and large
  circles drawn in a sketch were raised to match. New shapes still start at 48 sides and
  saved designs are not changed. Asked for by a user. Checked by automated tests; no part
  was printed to compare the surfaces.

## Update: 28 December 2026 (version 2.13.1)

- **German:** the German texts were compared, one by one, with a second German translation
  sent in by [lnunezr-zac](https://github.com/lnunezr-zac), and 113 of them changed. Carving
  with a router is now "fräsen" (it was "schnitzen", which means carving by hand), a hole cut
  by a laser or a router is "Loch", and a number of sentences read more naturally. Where the
  two translations said the same thing in different words, the app's wording was kept, so
  that one thing has one name throughout.
- **Thanks:** the end of this page now [thanks by name](#special-thanks) the people who have
  commented, reported problems, suggested features and sent in work.

## Update: 27 December 2026 (version 2.13.0)

- **Drag knife toolpath (CNC):** a new toolpath cuts thin material such as card, vinyl,
  leather and foam board with a drag knife in place of a bit. You give the knife's **blade
  offset**; the app makes the knife run past each corner and swing round, lifting the blade
  to a **swivel depth** at sharp corners, so the tip of the blade follows the lines you
  drew. The spindle is never started for it. The 3D preview shows where the blade cuts.
  Asked for by a user. It has been checked by automated tests and a simulated blade, not
  yet with a real knife.

## Update: 26 December 2026 (version 2.12.0)

- **Import G-code files:** **Import** in the Laser and CNC workspaces now takes G-code made in
  other programs (`.gcode`, `.nc`, `.ngc`, `.cnc`, `.tap`, `.gc`), as does dropping the file
  on the window. The app shows the path of the file and asks what to do with it: run it as it
  is (on the laser, or from the CNC **Machine** tab), or **add its lines to the drawing**, to
  change them and cut them with your own settings. Asked for by a user.

## Update: 26 December 2026 (version 2.11.1)

- **Mac downloads open without a warning:** from this version on, the Mac builds are signed
  with an Apple Developer ID and notarized by Apple. macOS no longer says it could not verify
  DabbleCAD. It still asks once whether to open an app downloaded from the internet.
- **Turkish:** DabbleCAD can be shown in Turkish (Türkçe), contributed by legendaryexor-crypto.
  Choose it under **Settings > Language**.
- **Home when a job is done:** the laser and CNC workspaces have a new choice for what the
  machine does after a job: **Go to the home position**. The machine then homes itself once a
  job run from the app has finished, so it needs limit switches. A stopped job leaves it where
  it is. This has been tested against a stand-in controller, not yet on a real machine.
- **iPad:** the iPad app is in the [App Store](https://apps.apple.com/app/id6846874118).

## Update: 21 December 2026 (version 2.11.0)

New in version 2.11.0, for 3D printing:

- **Parts that fit, on your printer:** print the small **Fit test** once and tell the app which
  hole the pin slid into. New lids, hinges, knobs, nuts, screw holes and split pegs then start
  with that gap. **Fit one part into another** cuts a socket with that room round a part, and
  **Cut out a test piece** copies just a joint so you can print it first.
- **A print check that shows and fixes:** each problem has a **Show** button that lights the
  place up in the view, and where there is a fix, a button for it: drop a part onto the plate,
  split a design that is too big for the bed, or give holes that lie on their side a pointed
  top that prints without support. It also says about how much plastic the print takes.
- **Colours for printing:** export a 3MF with a part for each colour, cut a shape into
  **Colours by height**, or turn a picture into a **Filament painting** made of a few thin
  layers of plastic.
- **Slice inside the app:** **Slice for printing** shows the layers, the print time and the
  plastic used, and saves G-code. It is a basic slicer with no supports, and its G-code has not
  yet been run on a real printer; see the limitations below.
- **Values:** give a number a name, such as `wall = 2`, and type the name into any size box.
  Change the value and every size that uses it follows.
- **Texture:** knurling, ribs, honeycomb, leather, weave or a pattern from a picture on the
  faces of a shape, as real geometry that prints as it looks.

All of it is under **More tools**, and in the search (`Ctrl+K`). [HELP.md](HELP.md#getting-ready-to-print)
says how to use each one.

## Update: 20 December 2026 (version 2.10.0)

New in version 2.10.0, six tools for 3D Design:

- **Space evenly:** with three or more shapes selected, the **Align** tool has a button at the
  end of each row of dots. It makes the gaps between the shapes equal; the two at the ends stay.
- **Align to face** and **Snap to point** (under **More tools**): click a face of one shape and
  a face of another, and the first turns and moves to lie against the second. Or click a corner
  and the place it should go, and the shape moves there without turning.
- **Local axes** (bottom right): a shape that stands at an angle is moved, resized and turned
  along its own directions instead of the workplane's.
- **Silhouette** (under **More tools**): a flat plate in the outline of the selection, for a
  solid back behind lettering or a drawing.
- **Favourite shapes:** press the star on a shape in the Shapes panel and it is listed under
  **Favourites**, the first group in the panel.
- **Plane cut you can see:** the cutting plane is shown in the view. Slide and tilt it with its
  handles, or type the numbers, and keep both halves or one side.

## Update: 19 December 2026 (version 2.9.1)

New in version 2.9.1, each asked for by someone using the app:

- **Slide the view with both mouse buttons:** in 3D Design, hold the left and the right mouse
  button and drag to slide (pan) the view instead of turning it.
- **Help for every tool:** [HELP.md](HELP.md) says what each button and tool does, one workspace
  at a time. The **?** button in the app has a link to it.
- **Languages:** DabbleCAD can be shown in Spanish, Russian, German and French. Choose one under
  **Settings > Language**; the app changes at once, without a restart. These first translations
  were made by machine and still need checking by people who speak the languages, so expect
  some odd wording. A text with no translation is shown in English.
- **Translate it yourself, without programming:** in **Settings > Language**, save the file with
  every text of the app, fill in your language, and add the file again to try it straight away.
  See [Translate DabbleCAD](CONTRIBUTING.md#translate-dabblecad).
- **Bent Pipe:** a new shape under **Generators**: a pipe, or a solid rod, that runs straight,
  turns and runs straight again. Set its diameter, wall, bend radius, bend angle (up to a U) and
  the length of each straight end. As a hole it cuts a bent channel.
- **Sizes in the Shape panel stay true:** after a cone, a gear, a bolt or any other shape has been
  resized with its squares, the lengths in the **Shape** panel (a radius, a wall, a bore) show
  the size the shape really has, and a size typed there is the size it gets. A cone's radius
  is no longer limited to 20 mm.

## Update: 18 December 2026 (version 2.8.0)

New in version 2.8.0:

- **Pick the corner that moves:** click a resize square and it turns red. A size typed after that
  moves that corner (or that side, or the top) and leaves the opposite one where it is. Click the
  square again to let it go.
- **Drag a square through the shape:** a resize square no longer stops at the opposite side. Drag
  it past and the shape is turned over (mirrored) about the side that stays.
- **3D views that recover:** the 3D views and the pictures of the shapes draw themselves again
  after the system has taken the graphics away for a moment.

## Update: 11 December 2026 (version 2.7.0)

New in version 2.7.0:

- **STEP files:** **Import** takes `.step` and `.stp` files, the format CAD programs exchange. A
  part keeps its name and colours; an assembly arrives as a bundle that **Ungroup** takes apart.
  **Open file…** gives a STEP file a design of its own.
- **STEP models to carve:** Visual CNC, the CNC workspace and the Depth Map Studio take a STEP
  model wherever they took an STL.
- **Pens:** on a touch screen, press and hold with a pen opens the right-click menu, and fingers
  are ignored while the pen touches the screen.

## Update: 11 December 2026 (version 2.6.0)

New in version 2.6.0:

- **Center on grid:** a Center button between Mirror and Cruise moves the selection to the middle
  of the workplane; several shapes move together and keep their places beside each other.
- **Middle lines:** the two lines through the middle of the workplane stand out from the grid.
- **Move distances:** dragging a shape shows how far it has gone along X and Y, with numbers that
  stay for 4 seconds and can be typed over. Right and front are plus, left and back are minus.

## Update: 8 December 2026 (version 2.5.3)

New in version 2.5.3:

- **Whole parts, drawn like the model:** carved to the end, a part cut from both sides is shown
  as the model's own smooth surface in a cleanly cut frame; play or drag the slider to watch the
  simulated cutting.

## Update: 8 December 2026 (version 2.5.2)

New in version 2.5.2:

- **Whole parts, smooth walls:** the 3D view of a part carved from both sides works on a much
  finer grid, so slanting walls, holes and the sides of the part are no longer drawn as steps.
- **Tabs and flip pins can be dragged:** press anywhere on the orange or pink dot and drag.

## Update: 8 December 2026 (version 2.5.1)

New in version 2.5.1, from a first try of whole parts:

- **Whole parts look like the model:** the 3D view of a part carved from both sides is clean,
  and the roughing pass follows the outline exactly. Side A shows only side A; Side B shows
  the finished part.
- **Visual CNC, mm or in:** a switch at the bottom left of the drawing. The card of a whole
  part scrolls, and says when the material is much thicker than the part.

## Update: 8 December 2026 (version 2.5.0)

New in version 2.5.0:

- **Visual CNC, whole parts from both sides:** a 3D model (STL) can now be carved as a whole
  part, not only as a relief. The app asks which you want when the model is opened. A whole
  part is carved on **Side A**, the material is turned over, and **Side B** carves the
  underside. The 3D view shows the complete form, top and underside.
- **Flip pins and tabs you place yourself:** side A drills holes for dowels (the flip pins) so
  the material goes back in the same place after the turn, and tabs hold the part until both
  sides are done. Drag them in the drawing, add more, or delete them.

## Update: 7 December 2026 (version 2.4.4)

New in version 2.4.4, from tester feedback:

- **Align no longer jumps to and fro:** resting on a dot shows the result and the dots keep
  still. With a shape picked to align to, the dots go round that shape, and a dot that has
  been used turns light grey.
- **Duplicate, then drag:** after Duplicate and repeat, dragging with the mouse moves all the
  copies together, as the arrow keys did.
- **Shapes that share a face:** where faces of two shapes lie in the same plane, one shape is
  shown there (no more flicker between the two colours) and a click picks the shape you see.

## Update: 5 December 2026 (version 2.4.3)

New in version 2.4.3, from tester feedback:

- **Width is along X and Length along Y** in the Shape panel, the way Tinkercad names them.
- **The size numbers face you:** the two footprint sizes sit on the sides of the shape nearest
  the viewer, and keep off the squares in the middle of the sides.
- **Edges → Which outside edges** has a new **Top and bottom** choice.

## Update: 4 December 2026 (version 2.4.0)

New in version 2.4:

- **Depth from a photo (optional AI model):** in the Depth Map Studio, tell the app a picture is
  **a photo** and it works out how near each part is, instead of reading brightness as height.
  The model (Depth Anything V2 Small, about 95 MB) is downloaded once, only when you ask, and
  runs on your computer. Desktop app only.

New in version 2.3:

- **Visual CNC, reliefs come out smooth:** the finishing passes of a relief are now as close
  together as the bit needs (they were far too wide for pointed and engraving bits, which left
  ridges), with a **Surface** choice of Draft, Normal or Fine.
- **Visual CNC, edit a 3D model again:** select a relief and choose **Edit model settings…** to
  reopen it in the Depth Map Studio and change its levels, smoothing, size or viewing side.
- **3D preview:** carved surfaces are shown smoother and in finer detail, and the last notches
  on curved walls are gone.

New in version 2.2:

- **Visual CNC, two bits:** add a finer detail bit to a job. The main bit clears what it can and
  the detail bit finishes the corners and narrow places; saving G-code makes one file for each bit.
- **Visual CNC, 3D models:** open an STL file with **3D model** (or Import) and carve it as a relief.
- **Visual CNC, 3D view:** walls are drawn smooth instead of stepped, and Play shows the job being cut.
- **Fonts:** the font list writes each font's name in that font.
- **Paste here:** right-click an empty spot on the workplane and the copied shapes are put with
  their front-left corner where you clicked.
- **Rotate handles:** the X handle moves clear of the height arrow instead of hiding behind it,
  and the Z handle sits a little further off the corner.

New in version 2.1:

- **Several designs open at once:** each open design has a tab at the right of the workspace
  row. **+** (or `Ctrl+N`) starts a new design beside the others, and Copy in one design
  pastes into another. See [Saving](#saving).
- **Rotate handles face their axes:** the Z handle lies flat on the workplane, the X handle
  faces left and right, and the Y handle faces front and back. They are a little bigger too.
- **Fixes:** a peg hole can no longer break out through a thin piece, the Loft / Vase wall is
  the thickness you type on flat sides and corners alike, and Cancel stops a turntable
  animation that is being drawn.

New in version 2.0:

- **Visual CNC:** a new tab for quick carving. Give each shape a depth and watch the finished
  piece appear in 3D beside the drawing. See [Visual CNC workspace](#visual-cnc-workspace).
- **Search** (`Ctrl+K`): type a few letters to find any command, shape, or saved design.
- **Version history:** earlier copies of a design are kept as you work, and you can go back to one.
- **Sums in size boxes:** `25.4*2`, `(30-4)/2`, `1/4in`, `3 cm`.
- **Sketch:** revolve an outline round an axis like a lathe (an edge of the outline, its middle
  or the sketch's centre line, with a gap for a hole through the middle), or twist and taper
  it as it rises. Change between the two afterwards in the Shape panel.
- **New generators:** spur gears and racks, Gridfinity bins and base plates, knobs, corner
  brackets, honeycomb panels, timing pulleys, coil springs, a project box, wall hooks, cable
  clips, a Loft / Vase shape, and screw holes for countersunk screws, nuts, and heat-set inserts.
- **Picture relief:** a photo becomes a lithophane, or a drawing a raised relief, flat or curved.
- **More tools** (new toolbar button): lay a shape flat on a face, split a part for printing with
  alignment pegs, twist, taper or bend any shape, wrap text round a cylinder, sweep a bar or tube
  along a sketched outline, and arrange parts on the bed.
- **Section view** (`X`), **Measure** (`U`), an **exploded view**, and a **turntable animation**
  saved as a GIF.
- **Lessons:** three short walk-throughs that tick off each step as you do it.
- **Export:** a separate file for each part in one `.zip`, and a dimensioned drawing as PDF or SVG.
- **Laser and CNC:** true-shape nesting, tiling for jobs bigger than the machine, 26 CNC
  materials, 34 bits, and optional arc moves (`G2` / `G3`) in CNC G-code.

Also new since version 1.5.0:

- **Android app (experimental):** the same editor on a tablet or phone. Get the `.apk` from the
  [latest release](https://github.com/DJMcNewgent/DabbleCAD/releases/latest); see
  [Touch screens and Android](#touch-screens-and-android).
- **Touch screens:** one finger orbits, two fingers pan and zoom, press and hold opens the menu
  or starts a selection box. The shape list scrolls with a finger: tap a shape, then tap where
  it should go. Small windows and phones get a layout that fits.
- **Exact sizes in the Shape panel:** Width (X), Length (Y) and Height for boxes, cylinders and polygons;
  Diameter and Height for the tube. Radius, bevel, wall thickness and rounded edges stay the same
  size in millimetres when a shape is resized.
- **Smoother curves:** bevel and edge Segments go up to 120, with an Auto option that picks just
  enough for a smooth print.
- **Tube:** starts shorter so you can see through it, and rounding its edges is instant and keeps
  the hole open. Rounding only the upright edges leaves the wall thickness exactly as set.
- **Placing shapes:** a new shape lands on the face under the pointer, which lights up green
  (hold Ctrl for the workplane). Align can now line shapes up to one shape that stays put, and
  Align and Mirror switch off when you click anywhere else.
- **Handles:** a dashed height line through the middle of the shape, a height handle that moves
  to the underside when you look from below, and a box to type a rotation angle. Faint dashed
  lines join the corner handles, and a raised shape shows its height above the workplane.
- **New shapes:** Box Shell in Basic Shapes and Diamond Prism in More Shapes.
- **Your designs:** right-click a design for Open, Duplicate, Rename and Delete. Right-click any
  text box for Cut, Copy and Paste.
- **Starts on more computers:** falls back to software rendering without a usable graphics card,
  and follows the system's light or dark setting.
- **Installers:** Windows builds are code-signed. The Linux AppImage no longer needs libfuse2
  and can be updated with AppImageUpdate.

Every version is listed under [Releases](https://github.com/DJMcNewgent/DabbleCAD/releases).

DabbleCAD puts five maker tools in a single desktop app, saved together in one design:

- **3D Design:** shape-based modeling inspired by Tinkercad. Drag shapes onto a
  workplane, stretch and rotate them, turn some into holes, group them into one part,
  and export an STL or 3MF for your slicer.
- **Laser:** draw or import artwork, set up layers, preview the job, and export
  G-code or send it to a GRBL-compatible laser over USB.
- **CNC:** draw or import artwork, pick what to cut out, pocket, V-carve, or drill,
  watch a 3D preview carve it, then save G-code or run a GRBL-compatible router.
- **Visual CNC:** the quick way to carve. Give each shape a depth and watch the
  finished piece appear in 3D beside the drawing as you work.
- **Depth Map Studio:** turn a 3D model or an image into a height map for relief
  engraving.

Model a part, bring its outline into the laser workspace, or turn it into a relief,
without exporting and re-importing between apps. DabbleCAD runs locally, your designs
stay on your computer, and it needs no account and no internet connection.

**[Download the latest release](https://github.com/DJMcNewgent/DabbleCAD/releases/latest)**
for Windows, Mac, Linux or Android, or get it for the iPad in the
[App Store](https://apps.apple.com/app/id6846874118). It is free, and there is nothing to sign up for.
See [first launch](#first-launch) for the one-time security prompt.

[All releases](https://github.com/DJMcNewgent/DabbleCAD/releases) ·
[Report a bug](https://github.com/DJMcNewgent/DabbleCAD/issues) ·
[Ask a question](https://github.com/DJMcNewgent/DabbleCAD/discussions) ·
[Contribute](CONTRIBUTING.md)

![Resizing a box on the workplane and orbiting the view in DabbleCAD](docs/demo.gif)

## Screenshots

**3D Design** — drag shapes onto the workplane, resize them, and combine them into parts.

![3D Design workspace](docs/screenshot-3d-design.png)

**Laser** — draw or import artwork, set up layers, and send the job to your laser.

![Laser workspace](docs/screenshot-laser.png)

**Depth Map Studio** — turn an STL or STEP model or an image into a height map for relief engraving.

![Depth Map Studio](docs/screenshot-depth-map.png)

## Why I built this

I'm a tinkerer. I kept jumping between different apps for the things I like to do,
and I wanted those tools together in one place.

DabbleCAD is my start at building that workspace. Right now, it brings together
3D design, laser work, and depth-map tools. The goal is to spend less time switching
apps and more time making things.

**This is just the start. More to come.**

— [DJMcNewgent](https://github.com/DJMcNewgent)

## Works offline

**The desktop app works without an internet connection**, including the installed
Windows app, the extracted portable ZIP, and the Mac app.

- Create and edit 3D and laser designs locally.
- Save your design library on your computer.
- Import and export local files, generate G-code, and use Depth Map Studio.
- Use bundled fonts or supported fonts already installed on your computer.
- Connect to a compatible laser over local USB serial; no cloud service is required.

No account or cloud service is required for these workflows. Internet is needed to
download the app or a new version, visit external links, and initially install
development dependencies or any device drivers your computer needs. There is no
cloud sync, and nothing updates without you asking.

The one thing the app does online by itself: when it starts, it asks GitHub whether a
newer release exists and shows a note if so. The request carries nothing about you or
your designs, fails silently when you are offline, and can be switched off under
**Settings → Updates**.

One more download happens only if you ask for it: the optional depth model for photos
(Depth Map Studio, **Picture is: A photo**). The app asks first, fetches the model from
huggingface.co once, checks it, and keeps it on your computer. Your pictures are never
sent anywhere; the model runs locally and works offline from then on.

### Updating

**Settings → Updates → Check for updates** (also in the About dialog) looks for a newer
release on GitHub, downloads the build for your computer, and checks it against the
release's SHA-256 list before using it.

- **Windows, installed:** the new version installs over the old one and the app restarts.
- **Windows, portable ZIP:** the new ZIP is downloaded and shown in its folder.
- **Mac:** the disk image opens so you can drag the new app into Applications.
- **Linux AppImage:** the AppImage is replaced and the app restarts.

Your designs and settings live in your user data folder, not in the app folder, so
they carry over to the new version.

## Download and install

Published builds are attached to [GitHub Releases](https://github.com/DJMcNewgent/DabbleCAD/releases),
not GitHub's automatically generated **Source code** archives. Open the
[latest release](https://github.com/DJMcNewgent/DabbleCAD/releases/latest) and
pick the file for your computer under **Assets**.

Each release provides:

- **Windows x64 installer:** `DabbleCAD-VERSION-win-x64-setup.exe`.
  Run the installer and choose the installation folder.
- **Windows x64 portable ZIP:** `DabbleCAD-VERSION-win-x64.zip`.
  Extract the entire archive, then run `DabbleCAD.exe`. No installation is required;
  keep the other extracted files beside the executable.
- **Mac, Apple Silicon:** `DabbleCAD-VERSION-mac-arm64.dmg` and `.zip`.
- **Mac, Intel:** `DabbleCAD-VERSION-mac-x64.dmg` and `.zip`.
  Open the DMG and drag DabbleCAD to Applications, or extract the ZIP and move the
  `.app` bundle to Applications. Choose the build matching **About This Mac**.
- **Linux x64 AppImage:** `DabbleCAD-VERSION-x86_64.AppImage` (named
  `DabbleCAD-VERSION-linux-x64.AppImage` up to 1.5.7). Mark it executable (`chmod +x`), then run it. It passes
  the automated suites with software rendering but has not yet been checked by hand
  on desktop Linux distributions; reports are welcome.
- **Checksums:** `SHA256SUMS.txt` for verifying the downloads.

The **iPad** app is not among these files: it comes from the
[App Store](https://apps.apple.com/app/id6846874118); see [iPad](#ipad).

**Windows** installers and apps from version 1.5.2 on are signed by
CoreDrift, LLC. (check the file's Properties > Digital Signatures tab). SmartScreen
may still warn about a newly signed app until it has built up a reputation.
Earlier Windows builds are unsigned.

**Mac** builds from version 2.11.1 on are signed with an Apple Developer ID and
notarized by Apple, so Gatekeeper opens them without the "could not verify"
warning. Earlier Mac builds use an ad-hoc signature and are not notarized, so
Gatekeeper may warn or block launch. Only use downloads from this repository and
compare their checksums. Do not disable your computer's security protections
globally; see [release guidance](RELEASING.md#mac-signing-and-notarization-developer-id).

### First launch

Some builds are not signed by a trusted publisher (Mac builds before 2.11.1, and
Windows builds before 1.5.2), so your computer asks once before running DabbleCAD.
Check the download against `SHA256SUMS.txt` first, then approve only this app:

**Windows**

1. Run the installer, or `DabbleCAD.exe` from the extracted ZIP.
2. If a blue **Windows protected your PC** window appears, select **More info**.
3. Confirm the app name (and, for 1.5.2 or later, the publisher, CoreDrift, LLC.),
   then select **Run anyway**.

**Mac**

Version 2.11.1 or later: open DabbleCAD from Applications. macOS asks once whether
to open an app downloaded from the internet; select **Open**. Nothing more is needed.

Earlier versions:

1. Open DabbleCAD from Applications. macOS says it could not verify the app;
   select **Done**.
2. Open **System Settings → Privacy & Security** and scroll to **Security**.
3. Next to the DabbleCAD message, select **Open Anyway**, then confirm.

On macOS 14 and earlier, Control-click the app and choose **Open** instead.
You only need to do this the first time. If the prompt does not offer these
choices, your computer may be managed by an organization that blocks unsigned
apps; DabbleCAD does not work around that.

### Where designs live

Desktop designs and settings are stored in your operating system's application-data
folder. Open **Your designs → Library folder** to locate your saved designs.
Export `.dabble` files for backups or moving work to another computer.

**Portable means no installer**, not portable storage: the Windows ZIP still uses
the computer's application-data folder. Copying only the app folder does not copy
your design library. In browser development mode, designs use that browser's local
storage instead and are separate from the desktop library.

## What you can do

This is the list of features. For how to use each tool, see **[HELP.md](HELP.md)**.

### 3D design

- 60+ parametric shapes, text, letters, numbers, starter models, and saved creations.
- Solid, hole, transparent, and multicolor objects.
- Union, intersection, bundles, and ungrouping. Groups are built by a solid-modelling
  kernel, so the result is a closed, printable mesh.
- Edit the parts of a group without ungrouping: double-click it, change things, press Done.
- Round or bevel the outside edges of any shape or group: all of them, all but the bottom,
  top only, bottom only, or sides only.
- Fill inside corners with a fillet or a slope, which makes brackets and ribs stronger.
- Resize, rotate, lift, mirror, align, and type exact dimensions. Size boxes take
  sums and units: `25.4*2`, `(30-4)/2`, `1/4in`, `3 cm`.
- Click a resize square to choose the corner that a typed size moves: it turns red, and the
  opposite corner stays where it is. With none picked, the left, front and bottom stay.
- Drag a resize square past the opposite side to turn the shape over (mirror it) on that side.
- **Local axes:** a switch at the bottom right. While it is on, a shape that stands at an angle
  is moved, resized and turned along its own directions.
- **Align** lines shapes up on a side or in the middle, and with three or more shapes it can
  **space them evenly**.
- **Favourite shapes:** star the shapes you use most and find them under **Favourites**.
- **Search** (`Ctrl+K`): type a few letters to find any command, shape, or saved design.
- **Objects list** with a search box; open a group to see the parts inside it.
- Drag a box on empty space to select every shape it touches; Shift adds to the selection.
- Workplanes on faces, a ruler, notes, patterns, duplicate-and-repeat, and Cruise.
- Freehand Scribble shapes with extrusion.
- **Sketch:** draw rectangles, circles, and polygons with typed sizes and cut-outs,
  then pull the outline up into 3D, or spin it around an axis like a lathe (vases,
  knobs, pulleys, rings). Double-click the result to edit the sketch.
- **Twist and taper:** any sketch, scribble, or imported SVG outline can turn as it
  rises and narrow or widen towards the top.
- **Generators** in real millimetres: bolts and nuts with printable threads,
  standoffs, a two-leaf hinge, snap clips, a box with a fitted lid, involute spur
  gears (straight or helical) with a matching rack, storage bins and base plates on
  the 42 mm Gridfinity grid, knobs for round, D and hex shafts, corner brackets,
  honeycomb panels, bent pipes and rods, and screw holes (countersunk, counterbored, with
  a nut trap, sized for a heat-set insert, or undersized for a screw to bite into) for M2 to M8.
- **Lengths that stay true:** a radius, wall or bore in the Shape panel is shown in real
  millimetres however the shape has been resized, and a typed value is the size it gets.
- **Picture relief:** turn a photo into a lithophane, or a drawing into a raised
  relief, as a closed solid ready to print. Add a frame, or curve it (60° to 340°) so it
  stands up by itself or wraps round a lamp.
- **Box Shell** in Basic Shapes: a box with just its walls, with a wall thickness and
  corner radius that keep their size when it is resized, and an optional bottom.
- Faint **dashed lines** join the corner handles of a selected shape, and a shape raised off
  the workplane shows a dashed line down to it with its height.
- More **generators**: GT2 and GT3 timing pulleys, coil springs, a project box with
  screw posts and a lid, wall hooks, cable clips, and **Loft / Vase**, which blends one
  outline at the bottom into another at the top (circle, square, triangle, hexagon,
  octagon or star) with an optional twist, bulge and hollow wall.
- **More tools** (the toolbar button, or search with `Ctrl+K`):
  - **Align to face:** click a face of one shape, then a face of another; the first turns and
    moves to lie against the second.
  - **Snap to point:** click a corner or any point on a shape, then the point it should go to.
  - **Silhouette:** a flat plate in the outline of the selection as seen from above, with a
    thickness and an optional rim.
  - **Plane cut:** a cutting plane shown in the view, slid and tilted with handles or typed
    numbers; keep both halves or one side.
  - **Lay flat:** click a face and the shape turns to sit on it.
  - **Split for printing:** cut a part across X, Y or Z, with loose dowels, pegs on one
    piece, or a plain cut. Pegs are only placed where there is material round them.
  - **Twist, Taper, Bend:** reshape any single shape.
  - **Wrap round a cylinder:** select text or a flat shape and a round one; the first
    is wrapped on, raised or sunk in.
  - **Sweep:** run a round, square or flat bar, or a tube, along the outline of a
    Sketch or Scribble.
  - **Arrange on the bed:** pack the shapes onto the workplane by their real outlines.
  - **Exploded view:** a slider spreads the parts apart, including the parts of a
    group. Only the picture changes.
  - **Turntable animation:** saves a looping GIF of the view turning once.
- **Lessons:** three short walk-throughs (a first part, a hole, getting ready to
  print) that tick off each step as you do it.
- **Section view** (`X`): cut the design open along X, Y or Z to look inside; the cut
  is only in the picture. **Measure** (`U`): click two points for the distance between
  them; a click near a corner snaps to it.
- **Mesh tools** (the *Mesh tools* tab beside the shape library) work on any shape,
  group, or imported model:
  - **Sculpt** with 13 brushes: Draw, Draw 2, Inflate, Flatten, Pinch, Move, Drag, Spike,
    Robust / Shrink / Bubble smooth, Attract, and Paint vertex, with size, strength,
    falloff, left-right symmetry, and refine / reduce while you work.
  - **Select faces** with a brush or lasso, then grow, shrink, invert, or take a whole
    connected piece or face group; erase and fill, discard, extrude, offset, extract,
    separate, transform (with soft falloff), smooth, refine, reduce, or flip them.
  - **Edit:** mirror into a symmetric model, plane cut, close cracks, fill holes, flip
    normals, face groups, make solid, hollow with drain holes, offset, reduce, remesh,
    refine, smooth, make pattern (wireframe, honeycomb, lattice, perforations, tiled
    spheres), make slices for sheet material, separate shells, combine, add tube, and
    unit conversion.
  - **Analysis:** Inspector with one-click auto repair, measure, stability and centre of
    mass, strength (weakest layer), wall thickness and overhang colour maps, support
    generation, best print orientation, layout / packing, deviation, clearance, and a
    slicing view that hides everything above a height.
  - **Shaders:** matte, glossy, faceted, wireframe, X-ray, and normals looks per shape.
- **Print check:** before exporting, find shapes that are not closed solids, parts
  floating above the plate, thin walls, steep overhangs, round holes lying on their side,
  parts that nearly touch, and designs too big for your printer bed. Each finding can be
  shown in the view, and there are one-click fixes: rest the design on the plate, split it
  to fit the bed, or give sideways holes a pointed top. An estimate of the plastic used, in
  grams and metres.
- **My printer and the fit test:** the bed, nozzle, layer height, plastic, walls and infill
  of your printer, and the gap its parts need to slide together, measured with a printed
  test piece. Generators, split pegs and sockets start with that gap.
- **Fit one part into another** (a socket with room on every side) and **Cut out a test
  piece** (print one joint before the whole design).
- **Slice for printing:** a basic slicer inside the app, with a layer preview, print time,
  plastic used and G-code in plain Marlin style. No supports.
- **Colours for printing:** a 3MF with a part for each colour, **Colours by height** with
  filament changes, and **Filament painting** from a picture.
- **Texture:** knurling, ribs, rings, bumps, honeycomb, leather, weave or a picture, on
  flat faces or round a shape without a seam.
- **Values:** named numbers used in size boxes, each with a slider, saved with the design.
- **Open in slicer:** send the design straight to your slicer from the Export dialog.
- A getting-started guide on first launch (reopen it from the **?** button).
- Blocks and Bricks views.
- Size, volume, and weight estimates.

**Import:** STL, STEP, OBJ, GLB/glTF, 3MF, PLY meshes, SVG, PNG/JPG, and `.dabble`.
A STEP file (`.step` or `.stp`, the format CAD programs exchange) keeps its parts, their
names and their colours: one part arrives as one shape, an assembly as a bundle that
**Ungroup** takes apart. Sizes come in as millimetres, whatever unit the file was drawn in.
**Open file…** (Ctrl+O) takes a STEP file too and gives it a design of its own, named after the file.
**Export:** STL, 3MF, OBJ, GLB, SVG outlines, PNG pictures, and `.dabble`. Tick
**A separate file for each part** to get every shape as its own STL, 3MF, OBJ or GLB,
set down in the middle of the plate, together in one `.zip`. **Drawing .PDF / .SVG**
makes an A4 sheet with top, front and side views and the overall sizes.
Some complex file features may not be preserved; inspect imported geometry.

### Laser workspace

Switch to **Laser** at the top of the app. The laser workspace is saved with the
same design as your 3D work.

- Draw and edit lines, curves, rectangles, ellipses, polygons, text, and images.
- 30 color layers plus two tool layers; Line, Fill, and Offset Fill modes.
- Speed, power, passes, interval, scan angle, cross-hatch, overscan, kerf, tabs,
  and air-assist settings.
- **Lead-in, lead-out, and pierce delay** on Line layers, with arc or straight leads
  placed on the scrap side (outside a part, inside a hole), plus overcut and
  perforation (cut / skip).
- **Plasma cutting:** choose the *Plasma cutter* controller under **Device** to get
  torch-on / torch-off G-code (`M3`, pierce dwell, cut, `M5`) with no power words.
  With a Z axis it also handles torch height: optional touch-off before each pierce,
  pierce height, cut height, safe travel height, and commands to switch your
  controller's height control on and off.
- **Z moves for lasers:** focus offset and step-down per pass on machines with a Z axis.
- **Sub-layers:** up to three extra operations on one layer's shapes (engrave, then cut).
- **Start point and cut direction** chosen by hand from the right-click menu.
- **Variable text:** serial numbers, the date and time, and rows from a CSV list.
- **Text on a path**, **halftone and newsprint** image modes, and **image masks**.
- **Print and cut:** line a job up with a printed sheet from two registration marks.
- **Camera overlay:** show a photo of the bed under your design to place artwork.
- **Rotary attachment** settings for roller and chuck rotaries.
- **Opens LightBurn projects** (`.lbrn2`, `.lbrn`): shapes, groups, curves, and layer settings.
- **Layer tools:** name layers, lock them, drag them into cut order, copy and paste
  settings between them, show only one, switch output on or off for all, sort cut
  layers last, and move or delete everything on a layer (right-click a layer).
- Auto-join open paths, delete duplicates, select by layer, and cut-order options.
- Weld, subtract, intersect, exclude, offset, arrays, trace, align, distribute,
  flip, and rotate.
- **Nest:** fit parts onto the bed by their real outlines, turning them where it helps,
  so small parts sit in the hollows of big ones.
- **Tiles:** a design bigger than the bed is saved as one G-code file per bed-sized
  piece, in a `.zip` with a note saying where each one goes.
- Image engraving with threshold, dithering, and grayscale options.
- QR codes, material, interval, kerf, and focus tests, and outlines from the 3D workspace.
- **Box maker:** finger-jointed panels for a laser-cut box from its width, depth,
  height, material thickness, and kerf.
- **Material library:** save a layer's speed, power, and passes under a name of
  your own and apply it to other layers and projects.
- Preview, estimated job time, G-code export, and USB serial controls for
  GRBL-compatible machines.
- SVG, DXF, and image import; SVG, DXF, and G-code export.
- **G-code import:** a G-code file from another program can be run as it is, or its lines can
  be added to the drawing to change them and burn them with your own settings.

Set the work area, origin, and controller under **Device**. Software tests do not
certify compatibility with every controller or machine. Inspect generated paths
and settings, follow your laser manufacturer's safety instructions, and never
leave an operating laser unattended.

### CNC workspace

Switch to **CNC** at the top of the app. It has two halves: **Design**, where you draw
and decide what gets cut, and **Machine**, where you run the router. The CNC workspace
is saved with the same design as your 3D and laser work.

**Design**

- The same drawing tools as the laser workspace: lines, curves, rectangles, ellipses,
  polygons, text, node editing, weld / subtract / intersect, offset, arrays, trace,
  SVG / DXF / image import, and outlines from the 3D workspace.
- A small shape library (star, heart, arrow, gear, slot, cross, ring, tag), **round
  corners**, and **fit parts onto the material** by their real outlines (true-shape
  nesting, with optional turning by 90°).
- **Material:** size, thickness, material type, where XY zero is (any corner or the
  centre), whether Z zero is the top of the material or the machine bed, and mm or inches.
- **Toolpaths:** select shapes, then click what to do with them.
  - **Cut out:** outside, inside, or on the line, with tabs, ramped entry, a finish
    pass, climb or conventional direction, and **dog-bone corners**.
  - **Pocket:** follow-the-shape or back-and-forth clearing, with islands.
  - **V-carve:** variable depth with sharp corners, an optional **flat depth**, and an
    optional second bit that clears the flat areas first.
  - **Engrave** (also on open lines, with fade in and out), **Drill** (with pecking),
    **Chamfer**, **Inlay** (pocket and matching plug), and **Texture**.
  - **Drag knife:** cut card, vinyl, leather or foam board with a drag knife. Set the
    blade offset, a swivel depth and a corner angle; the blade is turned at each corner,
    and the spindle stays off.
  - **3D relief:** roughing and finishing passes from a height map picture. Depth Map
    Studio makes one from an STL or STEP model or the current 3D design.
- **Automatic feeds and speeds** suggested from the material, the bit, and how sturdy
  your machine is. Turn it off on any toolpath to set your own.
- 26 **materials** (woods, plastics, foams, metals and more), each shown in its own
  colour in the 3D preview, plus any you add yourself.
- A **bit library** of 34 bits (end mills, ball nose, V-bits, drills) that you can edit.
- **Tiles:** a piece bigger than the machine can reach is saved as one G-code file per
  tile, each starting from its own corner.
- **Move the machine** from the drawing: with this tool on, a click sends the spindle to
  that spot (raised to the safe height first if it is lower), and the arrow keys and
  Page Up / Page Down jog it. **Trace on the machine** runs along the shapes that are
  cut, or a box around the job, with the spindle off, to check clamps and the edges of
  the material before cutting.
- The cutter path is drawn over the drawing as you work, and a **3D preview** carves the
  material on screen. Play it back or drag the slider to step through the job.
- **G-code** for GRBL / grblHAL / FluidNC, LinuxCNC, Mach3 / Mach4, Marlin, and generic
  controllers, in one file or one file per bit. Optionally, circles and round corners
  are written as arc moves (`G2` / `G3`) for a much smaller file and smoother motion
  (**Setup → Write curves as arcs**).

**Machine**

- Connect to GRBL-family controllers over **USB**, or over the **network** (plain TCP
  such as grblHAL telnet, or WebSocket such as FluidNC). A built-in **demo machine**
  lets you try everything with nothing plugged in.
- Large position read-out, zero buttons for each axis, jogging by step or by holding
  (buttons or arrow keys), homing, unlock, and reset.
- Run the current design or **open any G-code file** (`.gcode`, `.nc`, `.ngc`, `.cnc`,
  `.tap`, `.gc`), from the Machine tab or through **Import**; a 3D view shows the path, the
  bit, and how far the job has got. **Import** can also add the lines of a G-code file to
  the drawing, to cut the same path with your own bit and settings. Pause, resume, stop, **start from a line**, check
  mode, and trace the job with the spindle off (along its shapes or round a box, at the
  safe height or the height the bit is at).
- A short **pre-flight checklist** before the spindle starts.
- When a job is finished the machine can stay where it is, go back to X0 Y0, or **home
  itself** (machines with limit switches). The laser workspace has the same choice.
- Feed, rapid, and spindle **overrides**; spindle and coolant switches.
- **Bit changes:** the job pauses with the spindle off, you can jog and set Z again,
  then carry on.
- **Probing:** Z touch plate, corner plate (X, Y and Z), and centre of a hole.
- **Wizards:** flatten the bed or a board (surfacing), and calibrate an axis's steps
  per mm.
- **Controller settings** with plain-language names, backup to a file, and restore.
- Macros, a console with command history, switch and probe lights, and alarms and
  errors explained in words.

Check the preview and the first moves of every job, keep the stop button within reach,
and follow your machine's safety instructions. Suggested speeds are starting points.

### Visual CNC workspace

Switch to **Visual CNC** at the top of the app. The drawing is on the left and a 3D view of
the carved piece is on the right; every change you make is carved again straight away.

- Draw, import, or bring in the outline of your 3D design, with the same drawing tools as
  the CNC tab.
- Select a shape and choose its **cut** on the card over the drawing: clear it out,
  cut outside or inside its outline, follow the line, or leave it uncut. Drag the
  **depth** slider from nothing to all the way through. Shapes are shaded darker the
  deeper they go.
- Choose the **material** and its size from cards that show how each one is cut with
  your bit (feed rate, depth per pass, spindle speed). Harder materials cut slower and
  shallower. Add, change, or remove materials of your own.
- Choose the **bit** from cards that say what each kind is for and how fast it cuts in
  the chosen material. With a V-bit, cleared shapes are V-carved.
- **Two bits:** in the same dialog, pick a finer **detail bit** as well. The main bit clears
  what it can, then the detail bit finishes the inside corners and the places the main bit is
  too wide for. A shape's Cut card can also give that shape to one bit only. The main bit's
  cuts all come first, so the bit is changed once.
- **3D models:** **3D model** (or Import, or dropping the file on the window) opens an STL
  or STEP file in the Depth Map Studio and puts it on the material as a relief. Select it to set the
  depth. It is roughed out, then finished (by the detail bit when there is one). A picture
  can be carved as a relief in the same way: bright is high, dark is deep. **Surface** (Draft,
  Normal, Fine) sets how close together the finishing passes are; a ball-nose bit gives the
  smoothest result. **Edit model settings…** reopens the relief in the Depth Map Studio.
  For an ordinary photo, set **Picture is** to **A photo (AI depth)** in the studio: an
  optional model works out the depth (see Works offline).
- **Cut settings:** automatic speeds, or your own feed, plunge, spindle speed, depth
  per pass and stepover.
- Parts cut all the way through get holding **tabs**; pockets are cut first and parts
  are cut free last.
- Play the job back or drag the slider to step through it; the estimate updates as you work.
- **Carve** runs through a short checklist, then loads the job on the CNC tab's Machine
  screen, or saves its G-code (as tiles too). A job with two bits is saved as one file for
  each bit, numbered in the order they are used; on the Machine screen it stops for the change.
- **Edit as toolpaths in the CNC tab** copies the drawing across with a toolpath for
  each kind of cut, for the settings this tab keeps out of the way.

Materials, bits and machine settings are shared with the CNC tab. The Visual CNC drawing
is saved with the design, separately from the CNC tab's drawing.

### Depth Map Studio

Create a height map from an STL or STEP model, an image, or the current 3D design. Adjust levels,
gamma, output range, smoothing, and inversion; inspect a 3D relief preview; zoom
either view with the scroll wheel (drag to pan, double-click to reset); get
slice/spot-size guidance; and export 16-bit PNG, 8-bit PNG, or slice masks. A depth
map can go onto the bed as one grayscale engraving, or as **slice passes**: one mask
per pass, each on its own layer, so the laser cuts the relief step by step.
Suggested material settings are starting points, not calibrated guarantees.

## Saving

`Ctrl+S` (or `Cmd+S` on Mac) saves the design and its laser and CNC workspaces, even with
auto-save off.

**Tabs:** every open design has a tab at the right of the workspace row (3D Design, Laser,
CNC, Visual CNC). Click **+** or press `Ctrl+N` for a new design in a tab of its own, and
open more from **Your designs**. `Ctrl+Tab` steps through them and `Ctrl+W`, the cross on a
tab, or a middle-click closes one; the design stays in Your designs. Each tab keeps its own
undo steps and camera while the app is open. Copy (`Ctrl+C`) in one design and Paste
(`Ctrl+V`) in another to move shapes between them; the Laser and CNC drawings copy the same
way. The tabs that were open come back the next time you start DabbleCAD. On a phone the
tabs appear once a second design is open.

**Version history:** while you work, DabbleCAD keeps an earlier copy of the design every
ten minutes or so (the newest 15), plus any you name yourself with **Keep this version**.
The clock button beside the design name lists them; go back to one, or open it as a
separate copy. Going back first keeps what you had, so it can be undone. Versions are
stored with your designs on your computer and can be switched off under
**Settings → Files**.

With auto-save off and unsaved changes, DabbleCAD asks **Save / Don't save / Cancel**
before opening the dashboard, closing a design's tab, deleting the current design,
restarting from Settings, or closing the desktop app (once for each open design that has
unsaved changes). Switching between tabs does not ask: the changes wait in their tab,
which is marked with a dot. Cancel preserves your
current edits; a failed save stops the transition. Don't save leaves the saved copy
unchanged, except that deleting a design still removes that copy.

## Navigation

- **Orbit:** right-drag, or Ctrl + left-drag.
- **Pan:** hold both mouse buttons and drag, middle-drag, or Shift + right-drag.
- **Zoom:** scroll wheel, `+`, or `-`.
- **Fit / Home:** `F` / `Home`.
- **Perspective / orthographic:** `O`.
- **View cube:** click a face or drag it.

Press `?` for the full shortcut list. Dark and light themes, graphics settings,
shadows, and edge display are available in Settings. **Settings → Files → Downloads folder**
chooses where exported models, G-code, and pictures are saved; turn off "Ask where to
save each time" to save there without a prompt. If the graphics driver crashes
repeatedly, the app can fall back to software rendering (Windows and Linux; a Mac needs a working GPU).

### Touch screens and Android

On a touch screen (an Android tablet or phone, or a Windows touch screen):

- **Orbit:** drag one finger on empty space.
- **Pan and zoom:** drag two fingers, pinch to zoom.
- **Select and move:** tap a shape, drag it with one finger.
- **Menu:** press and hold a shape.
- **Select several shapes:** press and hold empty space, then drag a box over them.

The Android app is experimental. It is the same editor in a small native shell: designs are
kept inside the app, **Import** and **Export** use the Android file picker, and a tablet in
landscape is the comfortable size (on a phone the shapes panel slides in from the right).
Not available on Android yet: USB connections to lasers and CNC machines (network
controllers with a WebSocket port work), opening a slicer, system fonts, and in-app updates.

### Pens and Apple Pencil

A pen (an Apple Pencil, an S Pen, a Surface Pen) is a precise pointer and works like the mouse:

- **Select and move:** tap a shape, drag it. Handles, numbers and drawing tools follow the tip.
- **Select several shapes:** drag a box on empty space.
- **Menu:** press and hold, or use the button on the side of the pen if it has one.
- **The view** stays with your fingers: one finger orbits, two pan and zoom.
- While the pen touches the screen, fingers are ignored, so your hand can rest on the glass.

On an iPad, a double tap on the side of an Apple Pencil undoes the last step, and squeezing an
Apple Pencil Pro opens the menu where its tip is. If you have set the double tap or the squeeze
to **Off** in the iPad's Settings, the app leaves them alone.

### iPad

The iPad app is **in the App Store**:
[DabbleCAD for iPad](https://apps.apple.com/app/id6846874118). It is free and needs iPadOS 17 or
newer. It is the same editor in a small native shell, like the Android app: designs are kept
inside the app, and **Import** and **Export** use the Files screen. It is built and tested in an
iPad simulator on every change. On a real iPad it has had only a short run-through so far (placing
and resizing shapes, the workspaces, exporting), so reports are welcome. Each update goes through
Apple's review first, so the version in the App Store can be a little behind the newest release
here; [RELEASING.md](RELEASING.md#ipad-app-store) describes how it is built and submitted. Not
available on the iPad: USB connections to lasers and
CNC machines (network controllers with a WebSocket port work), opening a slicer, fonts installed on
the device, the optional depth model, and in-app updates. See [PRIVACY.md](PRIVACY.md) for what
the app does with your files, the camera and the network: it collects nothing.

## Run from source

Requires **Node.js 24.x**, npm, and a desktop session. Node.js is not needed to run
a downloaded release.

```sh
git clone https://github.com/DJMcNewgent/DabbleCAD.git
cd DabbleCAD
npm ci
npm start
```

- `npm run dev`: browser development at `http://localhost:5183`.
- `npm run build`: build the renderer.
- `npm run test:all`: run all the functional suites with HTTP/WebSocket requests blocked.
- `npm run package:win`: Windows installer and portable ZIP; run on Windows.
- `npm run package:mac`: Intel and Apple Silicon DMG/ZIP builds; run on macOS.
- `npm run package:linux`: x64 AppImage; run on Linux.
- `npm run package:android`: debug APK; needs JDK 21 and the Android SDK (see [RELEASING.md](RELEASING.md)).
- `npm run package:ios`: the iPad app for the simulator; needs a Mac with Xcode (see [RELEASING.md](RELEASING.md#ipad-app-store)).
- `npm run test:packaged`: run the same offline suites against the packaged app
  for the host architecture.

Build output goes in `release/VERSION/`. See [RELEASING.md](RELEASING.md) for CI,
checksums, code signing, and the public-release checklist.

## Project status and limitations

DabbleCAD is an early project, not a claim of production certification.

- The Spanish, Russian, German and French translations are first drafts made by machine. They
  have not yet been checked by people who speak those languages. The German was compared with
  a second translation sent in by a user, also by machine. The Turkish and Italian translations were
  contributed by users and have not yet been read through by a second speaker of those languages; read safety notes for a laser
  or a CNC machine in English if a translation is unclear. The system's own file windows, the
  words inside exported files (G-code comments, drawings) and the names the app gives new
  shapes stay as they are. Some long words may not fit their buttons.
- A shape stretched more one way than another (an oval cone) has no single radius: the Shape
  panel then measures its lengths along the width, and says so.

- Rounding or bevelling edges keeps the overall size but makes holes and gaps
  slightly tighter, and very detailed shapes are refused because they take too long.
- Edges are chosen as a set, not picked one at a time. Top and bottom follow the shape's
  own up direction, and filled inside corners close any slot narrower than twice their size.
- Mesh tools turn the shape they change into a plain triangle mesh, so its sliders
  (size of a star's points, a bolt's thread) are gone afterwards; Undo brings them back.
- Make solid, Hollow and Offset rebuild the surface from a grid, which rounds off detail
  finer than the grid. Raise the accuracy for small features; it gets slower quickly.
- Sculpting moves the triangles that are there; it does not add new ones under the brush.
  Press Refine first for finer detail.
- Generated supports are straight posts, not the tree supports a slicer makes. Clearance
  and deviation are measured at mesh corners and are close, not exact. Strength is a
  cross-section estimate, not a stress simulation.
- Not included from mesh-editing apps of this kind: UV unwrap, multi-material complexes,
  surface stamps and stencils, bridging two selections, and blending library parts onto a
  surface (Cruise places parts on a surface without blending them).
- The print check is a quick geometric estimate, not a slicer. Imported meshes that
  are not closed solids fall back to a simpler grouping method.
- The slicer in the app is basic: walls, infill, solid tops and bottoms, a skirt or brim.
  It makes no supports, and it writes plain Marlin-style G-code (not for Bambu Lab
  printers). The G-code is checked by automated tests but has not yet been
  run on a real printer: look through the layers and watch the first print. Its print time is a
  rough estimate.
- The 3MF with a part for each colour was read by Bambu Studio's command line as one object
  that holds every colour as a body of its own. Giving each part a filament in a slicer's
  window has not yet been tried by hand.
- Filament painting works from a rough "hides in" figure for each filament, which differs
  between makers. Expect to adjust it after a first print. Colours by height and filament
  painting on a printer with one nozzle mean changing the filament by hand at each stop.
- A texture turns the shape into a mesh of up to about 250,000 triangles. A raised texture
  makes the shape bigger by its depth.
- A fit measured with the fit test holds for that printer, plastic and slicer settings.
- Generator threads use a rounded printable profile, not a machined ISO thread. Print
  a bolt and nut pair and adjust the clearance before relying on a fit.
- Complex imported geometry and advanced SVG/DXF/3MF features need inspection.
- A STEP file is turned into a triangle mesh when it is imported: its exact surfaces are
  not kept, round faces become many small flat ones, and it cannot be saved as STEP
  again. An assembly of more than 150 parts arrives as one object. Large files take a
  while to read, and the app does not respond until they are in.
- Estimates and suggested laser settings are not material-specific calibration.
- Plasma output has been checked as G-code only, never on a plasma table. Run it in
  the air first, and confirm how your controller treats `M3`, `M5`, and `G4`.
- Torch height, Z moves, rotary scaling, and print-and-cut alignment are arithmetic
  checked in software only. Automatic height control while cutting is done by your
  controller or THC unit; DabbleCAD only switches it on and off.
- The camera overlay does not correct lens distortion, so treat it as a placement
  aid and confirm with a test mark.
- Imported LightBurn text is rebuilt with a DabbleCAD font and only approximates the
  original. Linked pictures and a few rarely used object types are skipped.
- DSP (Ruida-type) and galvo controllers are not supported: only G-code machines
  (GRBL, Marlin, Smoothieware). CO2 lasers with a DSP controller cannot be driven.
- CNC toolpaths, G-code, probing routines, and machine control have been tested against
  a simulated GRBL controller only, never on a real router. Cut air first: run a new
  job high above the material and watch it before trusting it.
- CNC machine control is for GRBL-family firmware. The LinuxCNC, Mach, and Marlin
  outputs are G-code files to run in those programs, and have not been run on them.
- V-carving and 3D relief treat curves as short straight pieces. G-code is all straight
  moves unless **Write curves as arcs** is on; arcs are only written for flat curves
  (not ramps or helixes), and have been checked against the simulated controller only.
  Suggested feeds and speeds are conservative starting points, not calibrated for your
  machine, bit, or material.
- Gears use a standard involute tooth and print well as working gears, but are not
  precision parts. Grid bins and base plates follow the published 42 mm Gridfinity
  dimensions with a simplified stacking lip; print one bin and one plate and check the
  fit before making a set.
- A picture relief becomes a plain triangle mesh: to change its size or thickness
  afterwards, scale it or make it again from the picture.
- Not included from dedicated CNC design programs: full 3D model machining beyond
  height-map relief, two-sided and rotary jobs, moulding, prism and thread-milling
  toolpaths, and flashing controller firmware.
- Visual CNC uses one bit for the whole job and offers clearing and outline cuts only;
  drilling, chamfers, inlays, textures and 3D relief are in the CNC tab. Its 3D view is a
  height map of the top surface, so it cannot show undercuts (there are none with these cuts).
- Tiled jobs depend on how accurately you move the material between tiles; a cut that
  crosses a seam is stopped and restarted there. Laser tiles drop the run-up at a seam.
  Tiling has been checked in software only.
- Nesting works on a grid about 1 mm fine and turns parts by 90° only, so a dedicated
  nesting program will pack some shapes tighter.
- The dimensioned drawing shows outlines, sharp edges (including hidden ones) and the
  three overall sizes; it does not dimension individual holes or features.
- Timing pulleys use a rounded groove that approximates the GT2 / GT3 tooth; print one and
  check the belt seats before relying on it. A printed coil spring is only springy in a
  flexible or tough material.
- The section view does not fill in the cut face: you see the inside walls of each shape.
- Split, Twist, Taper, Bend, Wrap and Sweep have no live preview, and what they make is a
  plain triangle mesh without size boxes; Undo brings the original back. Sweep follows a
  flat outline only, and Loft blends between its built-in outlines, not ones you draw.
  Heat-set insert holes use typical insert sizes: check one against your inserts first.
- The More tools, exploded view, turntable animation and lessons are new in 2.0 and have
  been checked by automated tests on the desktop, not yet by hand on touch screens.
- Real laser hardware, native close dialogs, installation, and operating-system
  trust prompts need manual testing in addition to automated tests.
- Mac release builds must pass the macOS CI jobs and manual launch checks before
  being treated as verified downloads.

Bug reports, reproducible examples, documentation improvements, and feature ideas
are welcome. Please remove private designs and personal information before sharing
files publicly. See [CONTRIBUTING.md](CONTRIBUTING.md).

## License, credits and thanks

Created by [DJMcNewgent](https://github.com/DJMcNewgent).
Licensed under the [Apache License 2.0](LICENSE); see [NOTICE](NOTICE).
Version 1.0.0 was released under the MIT License.

Built with Electron, Three.js, Manifold, three-mesh-bvh, three-bvh-csg, OpenType.js,
Clipper, QR Code Generator, ONNX Runtime, and Roboto. STEP files are read by
Open CASCADE Technology through occt-import-js (both LGPL 2.1). The optional depth model is
Depth Anything V2 Small. See
[third-party notices](THIRD_PARTY_NOTICES.md) for component licenses.

### Special thanks

DabbleCAD is a better app because of the people who tried it, said what went wrong and said
what was missing. Much of what has been added since the first version started as a comment,
a bug report or an idea from one of them. Thank you to:

- [lnunezr-zac](https://github.com/lnunezr-zac)
- [legendaryexor-crypto](https://github.com/legendaryexor-crypto)
- [swpswpswp](https://github.com/swpswpswp)
- [mrfaiver-hub](https://github.com/mrfaiver-hub)
- [CullenShane](https://github.com/CullenShane)
- [GHMS2000](https://github.com/GHMS2000)
- [jss1701-ThorinDrakeson](https://github.com/jss1701-ThorinDrakeson)
- [gwak64](https://github.com/gwak64)
- [tomkoderock-ux](https://github.com/tomkoderock-ux)
- [Richardy812](https://github.com/Richardy812)
- [Emrecngz987](https://github.com/Emrecngz987)
- [arthurwolf](https://github.com/arthurwolf)
- [reborneuk](https://github.com/reborneuk)
- Reddit user [u/3D-spaghetti-monster](https://www.reddit.com/user/3D-spaghetti-monster)

Thank you as well to everyone who has written with a kind word, a question or an idea and is
not named here. Ideas and reports are welcome under
[Issues](https://github.com/DJMcNewgent/DabbleCAD/issues) and
[Discussions](https://github.com/DJMcNewgent/DabbleCAD/discussions).

## Trademarks

DabbleCAD is an independent project, not affiliated with or endorsed by Autodesk.
Tinkercad and Meshmixer are trademarks of Autodesk, Inc. The mesh tools cover the kind of
work Meshmixer is known for; they are written from scratch and share no code with it.
