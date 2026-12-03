Version 2.1 adds two things testers asked for and fixes three loose ends from 2.0.

**New**

- **Several designs open at once.** Each open design has a tab at the right of the workspace row (beside 3D Design, Laser, CNC and Visual CNC). Click **+** or press Ctrl+N for a new design in a tab of its own, or open more from Your designs. Copy in one design and paste in another. Each tab keeps its own undo steps and camera, and the tabs come back the next time you start DabbleCAD. Ctrl+Tab steps through them; Ctrl+W, the cross on a tab or a middle-click closes one (the design stays in Your designs).
- **Rotate handles face their axes.** The Z handle lies flat on the workplane, the X handle faces left and right, and the Y handle faces front and back, so you can see which way each one turns the shape. They are a little bigger and never turn so thin that they are hard to grab.

**Fixed**

- **Split for printing:** a peg hole can no longer break out through the far side of a thin piece. Where too little material would be left under a hole, no peg is put there.
- **Loft / Vase:** the wall is now the thickness you type on flat sides and at corners alike. Before, square and star outlines came out thinner at the corners.
- **Turntable animation:** Cancel (or closing the dialog) now stops the drawing straight away, and no save prompt appears.

**Good to know**

- With auto-save off, switching tabs does not ask about unsaved changes: they wait in their tab, which is marked with a dot. You are asked when you close that tab or the app.
- The Laser and CNC drawings start a fresh undo list when you switch tabs; the 3D design keeps its own.
- The tabs and the new rotate handles have been checked by automated tests on the desktop, not yet by hand on touch screens.

Download `DabbleCAD-2.1.0-android.apk` below and open it on the device to update the Android app.
