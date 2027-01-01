Version 2.15.0 lets you revolve an outline after it has been made, around an axis you choose, and adds Italian.

- **Revolve from the Shape panel.** Select a Sketch, a Scribble or an imported drawing (SVG, DXF). The Shape panel has a new **Make 3D** choice: **Pull up (extrude)** or **Revolve (spin around an axis)**. An outline that was pulled up can be revolved afterwards, and put back, without drawing it again.
- **Choose the axis.** The outline can be spun around its **left**, **right**, **bottom** or **top edge**, around its **middle**, or (a sketch) around the **centre line of the sketch**, which is what the Sketch window did before.
- **Gap to the axis.** With an edge as the axis, a gap moves the outline away from it and leaves a hole through the middle: a rectangle becomes a tube, a circle a ring.
- **In the Sketch window too.** Under **Make 3D**, "Spin around (lathe)" is now called **Revolve (spin around an axis)** and has the same Axis and Gap choices. The dashed axis line follows the drawing as you draw.
- **Spin angle and Smoothness** are in the Shape panel as before: a half turn, a quarter turn, and up to 256 sides.
- **Italian.** DabbleCAD can be shown in Italian (Italiano), contributed by lnunezr-zac. Choose it under **Settings > Language**; a device set to Italian starts in Italian.

**Good to know**

- Revolved from the Shape panel for the first time, an outline is spun around its left edge with no gap. Try the other edges if the shape comes out inside out.
- An axis that stands upright in the drawing (left, right, middle, centre line) gives a shape that stands up. An axis that lies flat (bottom, top) gives a shape that lies on its side.
- Around the middle, or around the centre line of a sketch, only the half of the outline to the right of the line is used. If nothing of a sketch is to the right of its centre line, the app says so and leaves the shape as it was.
- Sketches that were revolved in an earlier version open unchanged. An older version of DabbleCAD opens a design that uses one of the new axes, but spins the right half of the outline around its middle.
- The Italian file covered the 3,543 texts of version 2.13. The 40 texts added since (moving and tracing on the CNC machine, and revolve) were translated by machine to match its wording. No second Italian speaker has read it: read safety notes for a laser or a CNC machine in English if the Italian is unclear.
- The contributed file was checked by machine before it went in: every text has the values of its English text, and a search for texts left in English or in Spanish by mistake found none.
- Revolve was checked by automated tests in the app (the volume of the shape for each axis, the gap, and changing back and forth).

Download `DabbleCAD-2.15.0-android.apk` below and open it on the device to update the Android app.

---
Version 2.14.0 lets you move the CNC machine from the drawing, and trace a job on the machine before cutting it.

- **Move the machine tool (CNC, Design tab).** A new tool at the bottom of the tool column, **Move the machine**. While it is on, the bar above the drawing is the machine's: Connect, what the machine is doing, Stop, the position, the step, the jog speed and **Trace the job**.
- **Click to move.** With the tool on, click a spot of the drawing and the spindle goes there. If the bit is lower than the safe height it is raised to it first; a bit that is higher stays where it is. A right-click on the drawing has **Move the spindle here** with any tool.
- **Arrow keys.** With the tool on, the arrow keys jog X and Y, and Page Up and Page Down jog Z, by the step chosen in the bar (or for as long as the key is held, with **Hold**). With any other tool the arrow keys move the selected shapes, as before.
- **Trace on the machine.** A new button under **Preview and cut**, and in the bar of the tool. The machine runs along the job with the spindle off, so you can see where it will cut and whether a clamp or the edge of the material is in the way. Choose what it follows (the lines of each shape that is cut, or a box around the whole job) and the height (the safe height, or the height the bit is at now).
- **In the Machine tab.** **More → Trace the outline of the job** opens the same choices. A job sent from the Design tab can be traced along its shapes; a G-code file that was opened is traced round a box, at the height the file itself travels at.

**Good to know**

- The machine has to be connected, out of alarm, and its position known. Z zero must be set before a trace at the safe height: a bit that starts higher than the safe height comes down to it once it is over the start.
- The spindle is switched off (`M5`) before a trace. A router with its own switch has to be switched off by hand.
- Tracing along the shapes runs the middle of the bit along the lines as drawn, so a cut beside a line reaches the width of the bit further. The box goes round the paths of the middle of the bit; the cut reaches half the width of the bit further.
- Moves and traces run at the jog speed. **Stop**, or Esc while the tool is on, ends a trace; Esc ends a jog.
- A click moves the machine when the button is let go, and only if the pointer has not been dragged, so panning the view does not move it. A spot outside the travel of the machine is refused by a controller with soft limits switched on.
- Visual CNC has no Move the machine tool; its jobs are traced round a box from the Machine screen.
- This was checked by automated tests on the built-in demo machine. It has not been run on a real router: try it first with the bit well above the material.

Download `DabbleCAD-2.14.0-android.apk` below and open it on the device to update the Android app.

---
Version 2.13.2 lets round shapes have more sides, so large round parts come out smoother.

- **Up to 256 sides.** Cylinder, Cylinder Hole, Cone, Tube, Ring, Cup, Torus and Teardrop Hole can have up to 256 sides. The limit was 96. A user asked for 128; these shapes stay quick well past that, so the limit went higher. Type the number in the **Sides** box or drag its slider.
- **What that does on a large part.** On a round part 200 mm across, each flat is 6.5 mm long at 96 sides, 4.9 mm at 128 and 2.5 mm at 256. At 256 sides the middle of a flat is less than 0.01 mm inside a true circle (0.05 mm at 96).
- **Ball shapes up to 128 steps.** Sphere, Half Sphere, Paraboloid, Capsule, Egg and Bowl go from 96 steps to 128.
- **Raised to match.** A sketch spun round an axis can have a Smoothness of 256 (it was 160), a Round Roof 128 sides (64) and a Bent Pipe a Smoothness of 128 (96). A large circle drawn in a sketch is made with up to 256 sides (96).

**Good to know**

- Nothing changes by itself. A new shape still starts at 48 sides, and designs you have saved keep the sides they had. Raise the number on the shapes that need it.
- More sides means more triangles, so grouping and exporting take longer. A cylinder gains triangles in step with its sides and stays light: cutting nine round holes of 256 sides into a plate took about 0.2 seconds on a desktop computer. A ball gains them with the square of its steps (a sphere has about 16,000 triangles at 128 steps and 9,000 at 96), which is why ball shapes stop at 128.
- An older version of DabbleCAD opens a design that uses more than 96 sides, but its Sides slider stops at 96 and it builds a tube with 96 sides at most.
- The new limits were checked by automated tests in the app. No part was printed to compare the surfaces.

Download `DabbleCAD-2.13.2-android.apk` below and open it on the device to update the Android app.

---
Version 2.13.1 improves the German texts and thanks the people who have helped.

- **German.** A second German translation, sent in by lnunezr-zac, was compared with the app's German text by text. 113 of the 3,543 texts changed.
- **Carving is "fräsen".** In Visual CNC and in the texts for 3D reliefs, "carve" was "schnitzen", which means carving by hand. It is now "fräsen" (30 texts). V-carving keeps its name, "V-Schnitzen".
- **Holes.** A hole of any shape that a laser or a router cuts is now "Loch". "Bohrung" stays for drilled and round holes, and for the Hole kind of a 3D shape.
- **Names that match.** Messages now name buttons and menus as they are labelled ("Zum Volumenkörper machen", "Netzwerkzeuge"), Cruise is "Gleiten" everywhere, "G-Code" is spelt one way, and spindle speed is given in "U/min".
- **Capital letters.** Nouns in the choice lists of the generators and flat shapes have their capitals (Kreis, Senkkopf, Sechskantmutter).
- **Sentences.** About 30 sentences that were clumsy, or had a small mistake, read more naturally.
- **Thanks.** The README now thanks by name the people who have commented, reported problems, suggested features and sent in work.

**Good to know**

- Only German texts changed in this version. Nothing in how the app works is different.
- Where the app's text and the contributed text said the same thing in different words, the app's was kept, so that one thing has one name in the whole app.
- More than 400 texts of the contributed file had come through with Spanish words mixed in and could not be used.
- The comparison was done by machine, as the first translation was. A German speaker has still not read the whole text; read safety notes for a laser or a CNC machine in English if the German is unclear.

Download `DabbleCAD-2.13.1-android.apk` below and open it on the device to update the Android app.

---
Version 2.13.0 adds a drag knife toolpath to the CNC workspace.

- **Drag knife toolpath (CNC).** A drag knife is a blade in a holder that turns freely. It goes in the machine in place of a bit and cuts thin material: card, vinyl, leather, foam board, veneer. Select the shapes, then choose **Drag knife** under **Toolpaths**.
- **The blade follows your lines.** The tip of the blade trails a little way behind the centre of the knife (the **blade offset**), so the knife has to run past each corner and swing round before it carries on. The app works that out from the blade offset. At a sharp corner the blade is lifted to the **Swivel depth**, where only its point is in the material, turned, and pushed back down. Curves and gentle bends are cut without lifting; **Corner angle** sets what counts as a corner.
- **Your knife.** The bit library (the cog beside **Knife**) has a new kind, **Drag knife**, with a blade offset in place of a diameter. The standard set has two as examples: a 4 mm knife and a 0.25 mm knife of the kind vinyl cutters use. Enter the figure the maker of your knife gives.
- **The spindle stays off.** The G-code never starts the spindle for a drag knife toolpath, and stops it first if an earlier toolpath in the same job had it running.
- **Depth and passes.** On material up to 6 mm thick a new toolpath cuts all the way through; on thicker material it starts 1 mm deep. Turn **Automatic** off to cut in several passes with **Depth per pass**.
- **A clean start.** Before each cut the blade is dragged a short way along the line itself, only as deep as the swivel depth, so it is pointing the right way when the cut starts (**Run-in**, under **More options**). A closed shape is cut a little past its starting point so the cut meets itself (**Overcut**).
- **3D preview.** The preview cuts where the tip of the blade goes, not where the knife is, and shows the knife turned the way its blade points.

**Good to know**

- **This has not yet been tried with a real knife on a real machine.** It was checked by automated tests that drag a simulated blade behind the knife and measure how far its tip strays from the drawn lines (under 0.03 mm), and the spindle commands in the G-code were checked. Try it on scrap first, and stay by the machine.
- Set the blade offset for your own knife. With the wrong figure, corners come out rounded or with small hooks.
- Never run the spindle with a drag knife in it. If your router is switched by hand (**Setup > Spindle**), the app cannot switch it off for you: leave it off.
- Before you start, turn the blade by hand so that its tip is on the left of the knife (the blade points along +X). The app takes it to be that way round before the first cut. If it is not, the run-in still lines it up, but it can leave a light mark, as deep as the swivel depth, beside the first shape. On an open line the run-in goes along the line itself, towards its start, and the blade is turned round there.
- Set Z zero with the tip of the blade touching the top of the material.
- In the drawing, the path shown is where the centre of the knife goes, with a small swing at each corner. That is as it should be.
- Every line is cut where it is drawn: shapes that overlap are not merged into one outline. Shapes inside other shapes are cut first.
- Curves tighter than the blade offset are cut at full depth without lifting. A stiff blade in thick material may not follow them well.
- Starting speeds are 1500 mm/min for the cut and 500 mm/min for going down, whatever the material. Turn **Automatic** off to set your own.
- If you have changed your list of bits, the two example knives are not added to it. A new drag knife toolpath then uses the standard 4 mm knife; add your own under **Add a bit**, kind **Drag knife**.
- **Save G-code as tiles** does not suit a drag knife job: a cut that carries on in the next tile starts there without lining the blade up.
- The drag knife is in the CNC workspace only, not in Visual CNC.
- The 18 texts that are new in this version were translated into German, Spanish, French, Russian and Turkish without a native speaker reading them.
- The Android and iPad apps use the same code for this. It was not tried by hand on a tablet.

Download `DabbleCAD-2.13.0-android.apk` below and open it on the device to update the Android app.

---
Version 2.12.0 imports G-code files made in other programs.

- **Import G-code (laser and CNC).** **Import** now takes G-code files: `.gcode`, `.nc`, `.ngc`, `.cnc`, `.tap` and `.gc`. Dropping the file on the window does the same. The app shows the path the file follows, its size and about how long it runs, and asks what to do with it.
- **Run it as it is.** In the CNC workspace the file opens in the **Machine** tab, where you can look at it in 3D and run it. In the Laser workspace it is sent to the laser.
- **Or add its lines to the drawing.** The lines the file cuts are drawn where the file has them, measured from the machine's zero; if they do not lie on the work area that way, they are set in the middle of it. You can then move them, change them, and cut or burn them with your own bit, power and speeds. A cut that is made in several passes comes in as one line.
- In the 3D workspace, **Import** asks whether a G-code file is for the Laser or the CNC workspace and opens it there.

**Good to know**

- The lines are where the middle of the bit or the beam moves, not the outline of the part. For a part that was cut out with a 6 mm bit, the line lies 3 mm outside the part. In the CNC workspace, give the lines an **Engrave** toolpath, or **Cut out** *on the line*, to cut the same path again.
- Which moves count as cutting is read from the file: for a laser, the moves with the beam on; for a router, the moves below Z0. A file whose Z0 is on the machine bed instead of on top of the material has no moves below Z0, so all its feed moves are drawn, including any that are made in the air.
- Depths, speeds and power are not brought into the drawing, only the lines. Running the file as it is keeps all of them.
- A file with very many lines, such as an engraving, can only be run, not added to the drawing.
- The CNC Machine tab's **Open G-code file** already took these files; what is new is that **Import** takes them, in every workspace, and that their lines can be drawn. The laser's **Run G-code file** now also lists `.ngc`, `.cnc` and `.tap` files.
- The import was checked by automated tests with small files written for the tests. It **has not yet been tried with files from other CAM programs**, and nothing was run on a real machine. Look at the path before you run a file, and stay by the machine.
- The 21 texts that are new in this version were translated into German, Spanish, French, Russian and Turkish without a native speaker reading them.
- The Android and iPad apps use the same code for this. It was not tried by hand on a tablet.

Download `DabbleCAD-2.12.0-android.apk` below and open it on the device to update the Android app.

---
Version 2.11.1 makes the Mac downloads open without a warning, adds Turkish, and lets a laser or CNC machine go to its home position when a job is done.

- **Mac: signed and notarized.** The Mac downloads are now signed with an Apple Developer ID and notarized by Apple. macOS no longer says it "could not verify" DabbleCAD, and there is no need to go to **System Settings > Privacy & Security** to allow it. This holds for both the Apple Silicon and the Intel download.
- **Turkish.** DabbleCAD can now be shown in Turkish (Türkçe): choose it under **Settings > Language**. The translation was contributed by legendaryexor-crypto. Thank you!
- **Home when a job is done (laser and CNC).** There is a new choice for what the machine does after a job: **Go to the home position (needs limit switches)**. For a laser it is under **Device > When a job finishes**; for a CNC machine under **Setup > When finished**. Once a job that was run from the app has finished, the machine homes itself, as if you had pressed **Home**. The CNC checklist before a job tells you when it will do this.
- **CNC Diagnostics.** The **Diagnostics** tab now says what its lights are for: they show what the controller senses on its limit switches, probe, door and buttons, so you can check the wiring. Nothing on that tab moves the machine.

**Good to know**

- macOS still asks once, the first time, whether you want to open an app that was downloaded from the internet. That is its ordinary question for every download; choose **Open**.
- Mac downloads of version 2.11.0 and earlier are not signed this way and still need the steps under [First launch](README.md#first-launch).
- On a Mac, the app now runs with Apple's hardened runtime. The first time you choose **Use camera** (Laser > Create > Camera overlay), macOS asks whether DabbleCAD may use the camera, and says what for.
- The signed Mac builds were checked on the build machines: Apple's notary service accepted them, Gatekeeper answered "Notarized Developer ID" for the app and for the app inside the disk image, and the app's own tests passed on the signed Apple Silicon build. They have not yet been opened by hand on a Mac.
- **Going home after a job** happens only for a job run from the app. A saved G-code file does not contain it (a Marlin laser file does: it ends with `G28 X Y`). The machine stays where it is if the job was stopped, if the controller did not accept some lines, if homing is switched off in the controller (`$22`), or, on a laser, while the rotary is in use. This was tested against a stand-in controller in the automated tests; it **has not yet been run on a real machine**. Stay by the machine the first time, with Stop in reach.
- The Turkish translation is complete (all 3,506 texts). It has been checked by automated tests for form, not yet read through by a second Turkish speaker; read safety notes for a laser or a CNC machine in English if a translation is unclear. The seven texts that are new in this version were translated into all five languages without a native speaker reading them.
- Nothing else in the app has changed since 2.11.0.
- The iPad app in the [App Store](https://apps.apple.com/app/id6846874118) is version 2.11.0. An update goes through Apple's review first, so it follows later.

Download `DabbleCAD-2.11.1-android.apk` below and open it on the device to update the Android app.

---
Version 2.11.0 is about 3D printing: parts that fit on your own printer, a print check that shows each problem and fixes some of them, colours for printing, a basic slicer inside the app, sizes that follow named values, and textures on faces. Everything is under **More tools**, and in the search (`Ctrl+K`).

- **A fit that is measured, not guessed.** How tightly two printed parts fit depends on the printer and the plastic. **More tools > Fit test…** adds a small test piece: a plate with a row of holes, each a little bigger than the last, and a pin. Print it once, try the pin in each hole, and tell the app the smallest hole it slides into. The app keeps that gap under **My printer**, and new lids, hinges, knobs, nuts, screw holes and split pegs start with it.
- **My printer.** **More tools > My printer…** (also in **Settings > 3D printing**, now on every device) keeps the bed size (with a list of common printers), the nozzle, the layer height, the plastic, the walls, the infill and the gap for a sliding fit. The print check, the split tools and the slicer read it.
- **Fit one part into another.** Select the part that goes in and the shape it goes into, with the part where it should sit. The tool cuts a socket that leaves room on every side (your printer's gap to start with), and, if you choose a side, the way in from there.
- **Cut out a test piece.** Click a joint, a thread or a detail. The part of the design inside a box round that point is copied and set down beside the design, so you can print that small piece first. The design is not changed.
- **A print check that shows and fixes.** Each finding in **Print check** now has a **Show** button that lights the place up in the view: thin walls and overhangs in red, a dot at a gap. New checks find round holes lying on their side and parts that nearly touch. Where there is a fix, a button does it: drop a part onto the plate, split a design that is too big for the bed into pieces with pegs, or give sideways holes a pointed top that prints without support. The check also says about how much plastic the print takes, in grams and metres.
- **Teardrop hole.** A new hole shape with a pointed or flat top, for holes that lie on their side. It is what the print check's fix puts in.
- **A part for each colour.** The Export dialog has a new tick, **A part for each colour, for a multi-colour printer (3MF)**. The file holds each colour of the design as a part of its own, so a slicer can give each part a filament.
- **Colours by height.** **More tools > Colours by height…** cuts one shape into bands of colour from the bottom up. On a printer with one nozzle, that is a filament change at each height.
- **Filament painting.** **More tools > Filament painting…** turns a photo or drawing into a flat picture printed in a few filaments, where the thickness of the plastic at each point sets the shade. Choose the filaments from the plate up, and the app shows a preview and tells you at which heights to change filament.
- **Slice inside the app.** **More tools > Slice for printing…** (also a button in the Export dialog and in the print check) cuts the design into layers. Drag the slider to look through them, read the print time and the plastic used, and **Save G-code**. Stops for a new colour are put in where colours change with height.
- **Values.** **More tools > Values…**: give a number a name, such as `wall = 2`, and type the name into any size box in the Shape panel, alone or in a sum such as `wall*2 + 1`. Change the value, by typing or with its slider, and every size that uses it follows. The values are saved with the design, so whoever opens it can make it their own.
- **Texture.** **More tools > Texture…** puts a pattern on the faces of a shape as real geometry, so it prints as it looks: knurling, ribs, rings, bumps, honeycomb, leather, weave, or a pattern from a picture. Set the size of one repeat and the depth, raised or cut in. On a round shape it can run round without a seam.

**Good to know**

- **The slicer is a basic one.** It makes walls, infill, solid tops and bottoms, and a skirt or brim. It makes no supports. Its G-code is plain Marlin style, as most hobby printers read; it is not for Bambu Lab printers. The G-code is checked by automated tests but **has not yet been run on a real printer**. Look through the layers before you print, and stay with the first print. For anything demanding, use your own slicer, as before.
- The 3MF with a part for each colour was read by Bambu Studio's command line as one object that holds every colour as a body of its own. Giving each part a filament in a slicer's window has not yet been tried by hand.
- In **Filament painting**, each filament has a "hides in" figure: how many millimetres of it hide what is under it. The figures the app starts with are rough, and differ from one maker's plastic to the next. Expect to adjust them after a first print. Print a painting flat, with the layer height the app names and full infill.
- A fit measured with the fit test holds for that printer and that plastic. Shapes you made before keep the clearance they have.
- Sideways holes get their pointed top only when you press the fix. It works on holes made in the app, with a cylinder set to Hole and grouped with a shape; a hole in an imported mesh is found by neither the check nor the fix.
- **My printer > Ease the bottom edge** takes a small slope off the edge on the plate when a file is exported, against a first layer that is squashed wider. It is 0 (off) to start with; most slicers have their own setting for this.
- A size that follows a value shows a small mark in its box. Typing a plain number there, or dragging its slider, ends the link.
- A texture turns the shape into a mesh, so its settings in the Shape panel are gone afterwards. A raised pattern makes the shape bigger by its depth: cut it in where a part has to fit.
- The plastic figure in the print check is a quick estimate from the walls and infill of **My printer**. The slicer's figure is closer.
- **About 70 older texts are now translated.** In Spanish, Russian, German and French, texts that begin with a single letter ("A job is running", "Z zero", "V-carve", "L Bracket" and the like, most of them in the CNC and laser workspaces) had been left out of the list of texts to translate and stayed in English. They are in now.
- The new texts were translated into Spanish, Russian, German and French by machine, like the rest of those translations, and have not yet been checked by people who speak the languages.
- Checked by automated tests on Windows and in the Android app in an emulator. Not yet tried by hand on a touch screen.

Download `DabbleCAD-2.11.0-android.apk` below and open it on the device to update the Android app.

---
Version 2.10.0 adds six tools to 3D Design: spacing shapes evenly, joining two shapes face to face or point to point, moving a turned shape along its own directions, a plate in the outline of a shape, favourite shapes, and a plane cut that is placed in the view.

- **Space evenly.** Select three or more shapes and press **Align** (`L`). At the end of each row of dots there is now a button: it makes the gaps between the shapes equal along that direction. The two shapes at the ends stay where they are. Rest the pointer on the button to see the result, and click to keep it. Shapes of different sizes get equal gaps, not equally spaced middles.
- **Align to face.** **More tools > Align to face…**, then click a flat face of the shape that should move, and a face of another shape. The first shape turns and moves until the two faces lie against each other, the middle of one on the middle of the other. The face under the pointer lights up before you click.
- **Snap to point.** **More tools > Snap to point…**, then click a point on the shape that should move, and the point it should go to. A click near a corner takes the corner exactly, so a corner can be put on a corner. The second point can be on another shape or on the workplane. The shape is moved, not turned.
- **Local axes.** A new button at the bottom right, beside Edit Grid. A shape that has been turned was always moved and resized along the workplane: stretching a bar that lies at 30° made it wider across the grid, not longer. With **Local axes** on, the box round the shape, its arrows, its sizes and its turns follow the shape's own directions. The arrow keys move it along its own length as well. The app remembers the choice.
- **Silhouette.** **More tools > Silhouette…** makes a flat plate in the outline of the selection, as it is seen from straight above the workplane. Set the thickness, and how much wider it is all round (a rim). Openings inside the outline can be filled or left open. The plate goes under the shape, which is lifted to make room, or into the bottom of the shape with nothing moved. Lettering with a silhouette under it becomes one printable sign: select both and press Group.
- **Favourite shapes.** Each shape in the Shapes panel has a small star in its corner. Press it, and the shape is also listed under **Favourites**, the first group in the list. Once you have favourites, the panel opens on them.
- **A plane cut you can see.** **Plane cut** (in **More tools**, and in **Mesh tools > Edit** as before) used to ask for numbers in a window. It now shows the plane in the view, through the middle of the shape. Drag the orange arrow to slide it and the two round handles to tilt it, or type the position and the two angles in the bar at the bottom. **X**, **Y** and **Z** set the direction of the cut. Keep both halves, or one side: the side that will go is hidden straight away, so you see the result before you cut. **Cut** or `Enter` makes the cut; `Esc` leaves the shape alone.
- **Search in your language.** The command search (`Ctrl+K`) now shows the names of all its commands in the app's language, and finds a command by that name as well as by its English one. The hints of the Align tool are translated too.

**Good to know**

- All six tools are also in the search (`Ctrl+K`): type "space", "face", "point", "local", "silhouette" or "cut".
- **Space evenly** measures the boxes round the shapes. A locked shape between the others stays where it is.
- **Align to face** and **Snap to point** move the shape that is clicked first. If it is part of the selection, everything selected moves with it as one piece. A locked shape is not moved.
- **Local axes** has an effect only on shapes that stand at an angle. A shape turned by a quarter or a half turn is still square to the workplane, so nothing changes for it. With several shapes selected, their own directions are used when all of them are turned the same way; otherwise the workplane's are.
- With Local axes on, the position that is typed or shown is still the shape's place on the workplane, new shapes still land square on the workplane, and the ruler's numbers are put away while a turned shape is selected, because the ruler measures along the workplane.
- A silhouette is made from what is seen from above: an overhang counts, and a hole that does not go all the way through does not. If a shape in the selection is locked, the plate goes beneath it instead of lifting it.
- A shape that is cut with a plane becomes a mesh, as before: its settings in the Shape panel (radius, sides and so on) are gone afterwards. If the plane does not pass through the shape, nothing is changed and the plane stays, so you can move it and try again.
- The sliding handle of the plane moves in steps of the Snap Grid. Hold `Shift` while tilting for steps of 15°.
- Favourites are kept on this device, like Your Creations.
- The new texts were translated into Spanish, Russian, German and French by machine, like the rest of those translations, and have not yet been checked by people who speak the languages.
- Checked by automated tests on Windows and in the Android app in an emulator. Not yet tried by hand on a touch screen.

Download `DabbleCAD-2.10.0-android.apk` below and open it on the device to update the Android app.

---
Version 2.9.1 brings four things that people using the app asked for: other languages, a bent pipe, sizes in the Shape panel that stay true after a resize, and sliding the view with both mouse buttons. There is also a new help page that explains every tool. (No version 2.9.0 was published: one of its own checks found buttons pushed off the edge of a narrow window in the new languages, and that is put right here.)

- **Languages.** DabbleCAD can now be shown in **Spanish, Russian, German and French**. Open **Settings**: **Language** is the first thing there. The app changes at once, without a restart, and changes back the same way. If your device is set to one of these languages, the app asks once whether to use it.
- **These are first drafts.** The four translations were made by machine and have not yet been checked by people who speak the languages. Expect some odd wording, and some words too long for their button. A text with no translation is shown in English. If a safety note for a laser or a CNC machine is unclear, read it in English.
- **Translate or correct it yourself, without programming.** In **Settings > Language**, **Save the file to translate** gives you every text of the app (about 3,000) in one file. Fill in your language in any text editor, then press **Add a language file…**: the app switches to your file at once, so you see each text in its place. Send the file in on GitHub to share it. The steps are in [CONTRIBUTING.md](https://github.com/DJMcNewgent/DabbleCAD/blob/main/CONTRIBUTING.md#translate-dabblecad).
- **Bent Pipe.** A new shape under **Generators**, also found by searching for "pipe", "tube" or "elbow": a pipe that runs straight, turns and runs straight again. Its settings are the outside diameter, the wall, the bend radius (to the middle of the pipe), the bend angle from 0° (straight) to 180° (a U), and the length of each straight end. A wall of 0 makes a solid rod. Turned into a hole, it cuts a bent channel through another shape.
- **Sizes in the Shape panel stay true.** Most shapes are stretched to the size you give them. Until now the lengths in the **Shape** panel did not follow: a cone made 40 mm across still said "Base Radius 10", and typing 15 there made it 60 mm across. Now the panel shows the real size (20), and what you type is what you get (15 gives 30 mm across). This holds for every length in the panel: the radii of a cone, the tube of a torus, the wall of a cup, the bore of a gear, and the sizes of bolts, hinges, boxes and the other generators.
- **Help for every tool.** A new page, [HELP.md](https://github.com/DJMcNewgent/DabbleCAD/blob/main/HELP.md), says what each button and tool does and how to use it, one workspace at a time: 3D Design, Laser, CNC, Visual CNC and the Depth Map Studio, with the shortcuts at the end. The **?** button in the app has a link to it (the page is on the website, so it needs the internet, and it is in English).
- **Slide the view with both mouse buttons.** In 3D Design, hold the left and the right mouse button together and drag: the view slides (pans) instead of turning. It does not matter which button goes down first, and the view goes on sliding until both are let go. A drag with the right button alone still turns the view, and the middle button and Shift + right-drag still slide it.
- **Bigger cones.** A cone's radius can be typed up to 150 mm (it stopped at 20), and further by resizing.

**Good to know**

- Where the words on the buttons of the two top bars do not all fit, in a longer language or a narrower window, the bars show the pictures alone; the words stay as tooltips.
- If the right button joins while a shape is being dragged, the shape is put down where it had got to and the view slides from there. A pen's side button does not count as a second mouse button.
- The language is a choice in Settings, kept from one start to the next. English remains the language the app is written in.
- Not translated: the system's own windows for opening and saving files, the words inside exported files (G-code comments, drawings), and the names the app gives new shapes and designs. Designs and their names are never changed by the language.
- A language file you add yourself is kept on your device only, and takes the place of a language of the same code that came with the app. **Remove** takes it away again.
- A bend cannot be tighter than the pipe is thick: a bend radius smaller than half the diameter is held at the tightest that works.
- A shape stretched more one way than another, such as a cone pulled into an oval, has no single radius. The Shape panel then measures along the width (X), and says so. Making a cone taller or shorter does not count: its radii stay exact.
- Shapes that are built at their real size already (box, cylinder, tube, polygon, box shell) are unchanged.
- Checked by automated tests on Windows and in the Android app in an emulator. The translations themselves have not been read through by a person.

Download `DabbleCAD-2.9.1-android.apk` below and open it on the device to update the Android app.

---
Version 2.8.0 lets you choose which corner of a shape moves when you type a size, as a tester asked.

- **Pick the corner that moves.** Click one of the white squares at the corners of a selected shape, without dragging it. It turns red, with a ring round it. Now type a length or a width: that corner moves, and the opposite corner stays where it is. Click another square to change corner, or the red one again to let it go.
- **Sides and height too.** The small dark squares in the middle of each side do the same for one direction: click the one on the left and a typed length moves the left side, while the right side stays. The square on top of the shape does it for the height.
- **Wherever a size is typed.** The picked square counts for the numbers on the shape, for Size under Position & size, and for the Width, Length, Height and Diameter sliders of a shape.
- **Drag a square through the shape.** Dragging a square used to stop when it reached the opposite side. It now keeps going: the size goes below nothing and the shape is turned over (mirrored) about the side that stays, as if it had been pulled inside out. Pull the height square down through the bottom and the shape hangs under where it stood. Shift and Alt work as before.
- **Squares on a touch screen.** On a small shape the squares stand close together, and a finger aimed at a corner could take the square beside it. A press now goes to the square nearest to it, for dragging as well as for picking.
- **3D views that recover.** A computer or tablet can take the graphics away from an app for a moment, for example when a graphics driver restarts or the app has been in the background. The 3D design view, the 3D view of a CNC job, the relief preview in the Depth Map Studio and the pictures of the shapes now draw themselves again when the graphics are back.

**Good to know**

- With no square picked, everything is as before: a typed size keeps the left, front and bottom of the shape where they are, and the sliders of a shape keep it centred.
- A square stays picked for as long as the same shapes are selected. Select something else and it is let go.
- Dragging a square resizes as before. A square now has to be dragged a little way (4 pixels with a mouse, 10 with a finger or a pen) before the shape changes size, so that a click does not resize it by accident.
- With several shapes selected, the corner is the corner of all of them together.
- Seen from underneath, the height square sits under the shape. Picked there, a typed height moves the underside and the top stays. Turning the view back above the shape lets it go.
- Checked by automated tests on Windows and in the Android app in an emulator, there also with touches on the squares. Not yet tried on a real phone or tablet.

Download `DabbleCAD-2.8.0-android.apk` below and open it on the device to update the Android app.

---
Version 2.7.0 opens STEP files, and makes a pen work better on a touch screen.

- **STEP files in 3D Design.** STEP (`.step` or `.stp`) is the format CAD programs exchange. **Import** now takes these files, and so does a file dropped on the window. A single part arrives as one shape, with its name and its colours. An assembly arrives as a bundle laid out as the file has it: press **Ungroup** to take it apart into its parts, each with its own name and colour. Sizes come in as millimetres, whatever unit the file was drawn in.
- **Open a STEP file as a design.** **Open file…** (Ctrl+O) takes a STEP file too and gives it a design of its own, named after the file. On a computer, "Open with" and a file given on the command line do the same.
- **STEP models to carve and engrave.** Wherever Visual CNC, the CNC workspace and the Depth Map Studio took an STL model, they now take a STEP model as well: for a relief, for a whole part cut from both sides, and for a depth map.
- **Pens.** On a touch screen, pressing and holding with a pen (an S Pen, a Surface Pen) opens the right-click menu. While the pen touches the screen, fingers are ignored, so a hand can rest on the glass.

**Good to know**

- A STEP file is turned into a triangle mesh when it comes in. Its exact surfaces are not kept, round faces become many small flat ones, and a design cannot be saved as STEP again. Export STL, 3MF, OBJ or GLB as before.
- An assembly of more than 150 parts arrives as one object, with each part as a face group in its own colour: hundreds of loose shapes are too slow to work with.
- A model much larger than the workplane is scaled to fit, and the app says by how much.
- The app does not respond while a STEP file is being read. A single part takes about a second or less on a computer; a large assembly can take much longer.
- STEP files are read by Open CASCADE Technology through occt-import-js (both LGPL 2.1, see THIRD_PARTY_NOTICES.md). The download is about 3 MB larger.
- Checked by automated tests on Windows and in an Android emulator, with test files and sample assemblies. Not yet tried on a real phone or tablet, or with files from every CAD program: if one does not open, please report it.
- The source now also holds an iPad app. It is not part of this release and is not in the App Store yet.

Download `DabbleCAD-2.7.0-android.apk` below and open it on the device to update the Android app.

---
Version 2.6.0 adds three things testers asked for in the 3D Design workspace.

- **Center on grid.** A new Center button sits between Mirror and Cruise in the top toolbar. Select one shape or several and press it: the selection moves to the middle of the workplane. Several shapes move as one piece, so they stay as far apart, and turned the same way, as they were. Heights are kept. It is also in the right-click menu and in Search.
- **The middle of the workplane is easy to see.** The two lines through the middle of the grid are now drawn wider and in a grey that stands out from the other lines (darker on the light theme, lighter on the dark one).
- **Distances while you move a shape.** Drag a shape and two bars with arrow heads show how far it has gone from where it started, one along X and one along Y, each with its number. The numbers stay for 4 seconds after you let go. Click a number to type the distance you want: the shape goes exactly that far from where the drag started. Tab goes from one number to the other. While you type, or while the pointer rests on a number, they stay.

**Good to know**

- To the right and to the front of the workplane are plus; to the left and to the back are minus. The front is the edge with the word Workplane on it. Note that the Y number in Position & size counts the other way (it grows towards the back).
- The distances go away when you select something else, resize or turn the shape, or undo. They are not shown when Cruise sets a shape down on another shape.
- If you move the shape on with the arrow keys while the numbers show, they follow.
- Checked by automated tests and screenshots.

Download `DabbleCAD-2.6.0-android.apk` below and open it on the device to update the Android app.

---
Version 2.5.3 draws a finished whole part as smooth as its model.

- **The finished piece is drawn from the model itself.** When a side has been carved to the end, the 3D view of Visual CNC now shows the part as the model's own surface, with the frame, the channel round the part, the tabs and the pin holes drawn along clean lines. Before, everything was drawn from a grid of heights, which shows every upright wall and edge as small steps however fine it is.
- **The cutting is still there to watch.** Press play or drag the slider and the view shows the simulated cutting, pass by pass, as before. At the end it changes to the finished piece.
- **Side A and Side B.** Side A shows the top half of the part standing in its channel; Side B shows the piece turned over with both sides done.
- **A plainer warning about flat bits.** With only a flat end mill, sloping and rounded faces really do come out in small steps that have to be sanded. The card of the part now says so, and suggests a ball-nose bit as the detail bit.

**Good to know**

- The finished picture is the model, not a measurement of the cut: inside corners a round bit cannot reach, the small steps a flat bit leaves, and overhangs that are left solid are only seen in the simulated cutting (drag the slider back a little).
- A whole part that is already in a design does not have its model stored. Bring the model in again to get the smooth picture.
- A design with a whole part is larger than before, because the model is kept in it.
- Checked by automated tests and by the 3D preview, not yet on a real machine.

Download `DabbleCAD-2.5.3-android.apk` below and open it on the device to update the Android app.

---
Version 2.5.2 makes a whole part smooth in the 3D view of Visual CNC, and lets you drag its tabs and flip pins.

- **No more stepped walls.** A wall that runs at a slant was drawn as a row of small steps, with stripes down it, and so were holes and the sides of the part. The 3D view of a job with a whole part now works on a much finer grid (about 0.1 mm on a small piece of material, where it was 0.3 mm or more), each wall is lit evenly, and the outline of the model is kept more finely.
- **Tabs and flip pins can be dragged.** An orange tab dot or a pink pin could only be caught by the thin line round it, so a click on it took the part instead, or nothing. Now the whole dot is the handle: press on it and drag.

**Good to know**

- The finer picture takes a second or two to appear after a change, on a large job.
- A whole part that is already in a design keeps the outline it was stored with. Bring the model in again to get the finer one.
- Checked by automated tests and by the 3D preview, not yet on a real machine.

Download `DabbleCAD-2.5.2-android.apk` below and open it on the device to update the Android app.

---

Version 2.5.1 fixes what a first try of whole parts in Visual CNC showed up.

- **The 3D view of a whole part is clean.** Walls and edges were drawn ragged, with dark teeth along them, and did not look like the model. The picture now follows the shape that will be cut.
- **Roughing follows the outline exactly.** The roughing pass of a whole part worked from a much coarser grid than the finishing pass, so its edge was stepped and could cut a little into the outline of the part. Both passes now work from the same fine grid.
- **Straight down at a wall.** In a relief or a whole part, the bit now goes straight down (and comes straight up) beside a wall, where it is known to fit, and no longer on a slant.
- **Side A shows side A.** With Side A chosen, the 3D view shows the material with only side A carved: nothing can be cut underneath it yet. Side B shows the piece turned over, with side A done below it: the finished part.
- **The card no longer runs off the window.** The card of a whole part is long. It now scrolls inside the drawing, so the warnings at its foot can be read.
- **mm or in, always at hand.** A small **mm / in** switch sits at the bottom left of the Visual CNC drawing.
- **Material much thicker than the part.** The card says so, and what thickness would suit: thick material means hours of extra cutting and a part at the bottom of a deep pit.
- The picture of a whole part in the drawing no longer has a black box round it, and its sizes are shown rounded.

**Good to know**

- Checked by automated tests and by the 3D preview, not yet on a real machine. Try it in scrap or foam first.

Download `DabbleCAD-2.5.1-android.apk` below and open it on the device to update the Android app.

---

Version 2.5.0 carves a 3D model as a whole part, from both sides, in Visual CNC.

Until now a 3D model was always carved as a relief: only what is seen from above, with a flat back. That suits a coin or a plaque. It does not suit a part that is to be cut out of the material, which has an underside too.

- **The app asks what the model is for.** Open an STL file in Visual CNC (**3D model**, Import, or drag it in) and choose **A relief, from one side** or **A whole part, from both sides**. The relief works as before.
- **The whole form is shown.** A whole part is kept as its top and its underside. The 3D view shows the material with both sides carved, so you can turn it round and look at the part from above and from below.
- **Side A and Side B.** Two buttons above the 3D view switch between the two jobs. Side A carves the top half. You turn the material over, and Side B carves the underside. **Carve…** and **Save G-code** work on the side that is showing, and the saved files are named *side A* and *side B*.
- **Flip pins.** To put the material back in exactly the same place after the turn, side A first drills holes for dowels, through the material and into the board under it. They are the pink circles in the drawing: drag them where you want them, add more, or delete them. A pin away from the turning line gets a twin across it, so the turned piece drops onto the same dowels.
- **Tabs.** Small bridges hold the part in the material until both sides are done. They are the orange dots: drag them, add more, or delete them, and set their width and thickness.
- **It tells you what is wrong.** The part too thick for the material, a pin on the part, no tabs, too few pins: each is said in plain words before you carve.

**Good to know**

- The part sits in the middle of the thickness of the material. Making it wider makes it thicker too, in proportion.
- X and Y zero stay where they were for side B. Set Z zero again on the new top.
- Only what can be seen from straight above or straight below is carved. An overhang that neither side can see is left solid.
- A job with a whole part is carved from Visual CNC; it cannot be sent to the CNC tab.
- Checked by automated tests and by the 3D preview, not yet on a real machine. Try it in scrap or foam first.

Download `DabbleCAD-2.5.0-android.apk` below and open it on the device to update the Android app.

---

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

