Version 2.4.4 fixes three things a tester found in the 3D design.

- **Align no longer jumps to and fro.** Resting the pointer on an align dot shows what it would do. The dots used to follow the shapes as they moved, slide from under the pointer, and make the shapes jump between the two places. The dots now keep still while one is tried.
- **Align dots go round the shape you align to.** Click one of the selected shapes to make it the one that stays put, and the dots move to that shape. A dot that has been used, or has nothing left to do, turns light grey.
- **Duplicate, then drag with the mouse.** After **Duplicate and repeat** on several shapes, dragging moved only one shape, and it was an original, not a copy. The copies lie exactly on the originals, and the click now takes the copies, so they all move together. Press Duplicate again and the step is repeated, as before.
- **Shapes that share a face.** Where faces of two shapes lie in the same plane, the two colours used to flicker through each other, and a click there picked either shape. Now one shape is shown there and a click picks the shape you see: a selected shape comes first, then the shape made later.

**Good to know**

- Two shapes of the same size in exactly the same place show one colour only: the selected one, or else the one made later. To get at the other one, pick it in the **Objects list** (the first button on the toolbar).
- Checked by automated tests on the desktop, not by hand on a touch screen.

Download `DabbleCAD-2.4.4-android.apk` below and open it on the device to update the Android app.

---

Version 2.4.3 is three things a tester asked for in the 3D design.

- **Width is along X, Length along Y.** The Shape panel named them the other way round. They now match Tinkercad: Width is the size along X, Length the size along Y. Only the names moved; your designs and their sizes are unchanged.
- **The size numbers face you.** The two numbers for the footprint of a selected shape were fixed to its front and right. They are now on the two sides nearest to where you are looking from, and they keep a set distance from the square in the middle of that side, so a number no longer covers it.
- **Edges: Top and bottom.** **Which outside edges** has a new choice, **Top and bottom**, which rounds (or bevels) both and leaves the upright edges sharp.

**Good to know**

- The height number is still placed beside the dashed height line; it does not move with the view.
- Checked by automated tests on the desktop, not by hand on a touch screen.

Download `DabbleCAD-2.4.3-android.apk` below and open it on the device to update the Android app.

---

Version 2.4 adds an optional AI model that works out the depth of an ordinary photo, so a photo can be carved or engraved as a relief.

**Depth from a photo**

- **Picture is: a height map, or a photo.** A height map already says how high everything is: bright is high. An ordinary photo does not, and read that way a dark object on a bright background comes out as a hole. In the Depth Map Studio, set **Picture is** to **A photo (AI depth)** and the app works out how near each part of the photo is and uses that as the height.
- **The model is optional and you are asked first.** The first time, the app asks before fetching the model (Depth Anything V2 Small, about 95 MB) from huggingface.co. It is checked against a known checksum and kept on your computer, so this happens once. After that it works offline.
- **Your pictures stay on your computer.** The model runs inside the app. Nothing is uploaded.
- It takes a few seconds for each photo. Levels, smoothing, invert and the rest work on the result as on any height map, and **Edit model settings…** in Visual CNC opens it again.
- This works wherever the Depth Map Studio opens: Visual CNC, CNC and Laser.

**Good to know**

- **Desktop app only** (Windows, Mac, Linux). The choice is not shown in the Android app: the model is too heavy to promise there.
- The model gives the shape of the scene as the camera saw it, not measurements. Things near the camera come out high, the background low. Use the black point to drop the background and the white point to flatten the front. Fine surface texture is not picked up; a real height map or an STL model still gives the most detail.
- A picture that is already a height map (grey, bright is high) should stay on **A height map**: the model would not improve it.
- The app download is about 15 MB larger, for the engine that runs the model.
- The model has been tried on one test photo on Windows, and the screens around it by automated tests. It has not been tried on a Mac or on Linux, nor on a wide range of photos.

Download `DabbleCAD-2.4.0-android.apk` below and open it on the device to update the Android app.

---

Version 2.3 makes 3D reliefs in Visual CNC come out properly, and lets you go back and change a model after it is on the material.

**Visual CNC**

- **Reliefs are finished smooth.** The finishing passes of a relief were spaced by the width of the bit's shank. For a pointed bit (a V-bit or an engraving bit) that left ridges more than a millimetre tall, so the carving looked like a ploughed field. The spacing now follows the shape of the bit's end: close together for a pointed bit, wider for a ball-nose bit.
- **Surface: Draft, Normal or Fine.** A new choice on a relief's Picture card sets how close the finishing passes are. The card says how far apart they will be, and the time estimate follows.
- **Edit model settings.** Select a relief and choose **Edit model settings…** to open it in the Depth Map Studio again, with the settings it was made with: levels, smoothing, invert, background, size, and for an STL the side it is seen from. **Update the relief** puts the result in place of the old one, where it lies, at the depth you had set. Undo brings the old one back.
- **A sharper height map.** The height between two pixels of the picture is now worked out evenly instead of jumping from one to the next, the picture is read at up to 2048 pixels, and the fine noise meant for laser engraving is no longer added to a picture that will be carved.
- **A better 3D view.** A pointed bit's cut is now shown true to shape (it used to come out grainy), sloping surfaces are lit smoothly, the grid is finer on a computer (600 points across instead of 420), and the last small notches on curved walls are gone. This is in the CNC tab's preview too.
- In the Depth Map Studio opened from a CNC tab, the laser engraving settings are hidden: only the size is asked.

**Good to know**

- **Which bit for a relief.** A ball-nose bit gives the smoothest surface in the least time; a tapered ball-nose is the usual choice for small detail. A V-bit or engraving bit works, but needs passes about 0.1 mm apart, so a carving the size of a hand takes hours. The card tells you when the bit is a poor fit.
- A relief made before this version has no model settings stored: open the model again with **3D model** to get the Edit button.
- After the design is closed and opened again, the heights of the model are still there to edit, but the side an STL is seen from can no longer be changed (the STL itself is not stored in the design). Very large height maps (above about 1600 by 1600 pixels) are only editable until the app is closed.
- Existing reliefs are recalculated with the closer passes when the design is opened, so their time estimate goes up.
- All of this has been checked by automated tests on the desktop, not on a real router and not by hand on a touch screen. Run a new job high above the material first.

Download `DabbleCAD-2.3.0-android.apk` below and open it on the device to update the Android app.

---

Version 2.2 is mostly about Visual CNC, plus three small things a tester asked for in the 3D design.

**Visual CNC**

- **Two bits in one job.** The Bit button now has a place for a second, finer **detail bit**. The main bit clears what it can; the detail bit then finishes the inside corners and the places the main bit is too wide for. A single shape can also be given to one bit or the other (the Bit choice in its Cut card). Everything the main bit cuts comes first, so there is one bit change.
- **One G-code file for each bit.** Save G-code on a two-bit job saves a numbered file for each bit, in the order they are used. Sent to the machine instead, the job stops for the change so you can swap the bit and set Z zero again.
- **Carve a 3D model.** The new **3D model** button (and Import, and dropping a file on the window) opens an STL file in the Depth Map Studio and puts it on the material as a 3D relief. Select it to set how deep it is carved. It is roughed out first, then finished; with a detail bit, the detail bit does the finishing. Any picture can be carved as a relief the same way.
- **Smooth walls in the 3D view.** Slanted and curved walls were drawn as little steps. They are now drawn where the bit really cuts. This is in the CNC tab's preview too.
- **Play works.** The Play button above the 3D view now shows the job being cut, with the bit moving, over 4 to 14 seconds. Before, a small job finished in a single frame, so nothing seemed to happen.

**Text**

- **Fonts are shown as they look.** The font list for text (Visual CNC, CNC, Laser and 3D text) writes each font's name in that font, with a search box.

**3D design**

- **Paste here.** Right-click an empty spot on the workplane and choose **Paste here**: the copied shapes are put with their front-left corner where you clicked, at the height they were copied from. Ctrl+V and the toolbar button paste as before.
- **The X rotate handle no longer hides behind the height arrow.** When it would sit on top of the height square or the raise / lower arrow, it moves above the arrow (below it when you look from underneath).
- **The Z rotate handle sits a little further off the corner,** so it is easier to pick apart from the corner square, especially on a tablet.

**Good to know**

- Only STL models can be brought into the CNC tabs; convert other formats to STL first (the 3D Design tab can do it: Import, then Export).
- The detail bit clears what a wider straight bit leaves. With a V-bit as either bit there is nothing left over to share out, so give shapes to the V-bit yourself with the Bit choice.
- All of this has been checked by automated tests on the desktop, not on a real router and not by hand on a touch screen. Run a new job high above the material first.

Download `DabbleCAD-2.2.0-android.apk` below and open it on the device to update the Android app.

---

Version 2.1 added two things testers asked for and fixed three loose ends from 2.0.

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

