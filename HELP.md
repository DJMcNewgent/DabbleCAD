# DabbleCAD help: every tool explained

This page says what each button and tool in DabbleCAD does and how to use it.
It follows the screen from top to bottom, one workspace at a time.

Two quick ways to get help inside the app:

- Hold the mouse over any button to read what it does.
- Press `Ctrl+K` (**Search**) and type a few letters to find any command, shape or design.

On a Mac, use `Cmd` wherever this page says `Ctrl`.

## Contents

- [The screen](#the-screen)
- [3D Design](#3d-design)
  - [Adding shapes](#adding-shapes)
  - [Selecting, moving and resizing](#selecting-moving-and-resizing)
  - [The Shape panel](#the-shape-panel)
  - [The toolbar](#the-toolbar)
  - [Workplane, Ruler and Notes](#workplane-ruler-and-notes)
  - [Sketch, Scribble and Picture relief](#sketch-scribble-and-picture-relief)
  - [Generators](#generators)
  - [More tools](#more-tools)
  - [Getting ready to print](#getting-ready-to-print)
  - [Mesh tools](#mesh-tools)
  - [Looking around](#looking-around)
  - [Import and Export](#import-and-export)
- [Laser](#laser)
- [CNC](#cnc)
- [Visual CNC](#visual-cnc)
- [Depth Map Studio](#depth-map-studio)
- [Your designs, saving and tabs](#your-designs-saving-and-tabs)
- [Settings and languages](#settings-and-languages)
- [Touch screens and pens](#touch-screens-and-pens)
- [Keyboard shortcuts](#keyboard-shortcuts)

## The screen

**Top bar**, from left to right:

| Button | What it does |
| --- | --- |
| **DabbleCAD** (the logo) | Opens **Your designs**, the list of everything you have saved. |
| Design name | Click it to rename the design. |
| Clock | **Version history**: go back to an earlier copy of the design. |
| **Search** (`Ctrl+K`) | Finds any command, shape or saved design by name. |
| **3D Design / Blocks / Bricks** | Shows the design as it is, as small blocks, or as building bricks. Blocks and Bricks only change the picture. |
| **Import** | Brings a 3D model, a drawing or a picture into the design. |
| **Export** (`Ctrl+E`) | Saves a file for 3D printing or sharing. Print check is here too. |
| Sun | Switches between the dark and the light look. |
| **?** | The shortcut list and the getting-started guide. |
| **i** | About DabbleCAD: the version and, on a computer, checking for updates. |
| Cog | **Settings**. |

**Workspace row**, under the top bar: **3D Design**, **Laser**, **CNC** and **Visual CNC**.
Each is a workspace of its own, and all four are saved together in one design. The tabs of
your open designs are at the right end of this row; **+** starts a new design.

## 3D Design

You build a model by putting simple shapes on the workplane (the grid), changing their
size, and joining them or cutting one out of another.

### Adding shapes

The **Shapes** panel is on the right. Drag a shape onto the workplane, or click it and then
click the workplane.

- The list at the top of the panel chooses a group of shapes: Favourites, Basic Shapes,
  More Shapes, Symbols & Flat Shapes, Structural & Hardware, Generators (real sizes),
  Text & Numbers, Design Starters, Your Creations, and All Shapes.
- **Favourites:** each shape has a small star in its corner (move the pointer over the
  shape to see it; on a touch screen it is always there). Press the star and the shape is
  also listed under **Favourites**; press it again to take it out. Once you have
  favourites, the panel opens on them.
- The search box finds a shape by name. It also knows other words for a shape, so
  "elbow" finds the Bent Pipe.
- **Import** brings in a file (see [Import and Export](#import-and-export)).
- **Save shape** keeps the selected shapes in **Your Creations**, ready to use in any design.

### Selecting, moving and resizing

- **Select:** click a shape. `Shift` + click adds or removes one. Drag a box on empty space
  to select every shape it touches. `Ctrl+A` selects everything.
- **Move:** drag the shape. The arrow keys nudge it; `Shift` + arrows move ten times as
  far; `Ctrl` + up or down moves it up and down. `Alt` + drag makes a copy as you drag.
- **Resize:** drag a white square. Hold `Shift` to keep the proportions, `Alt` to resize
  about the middle.
- **Type a size:** click a size label and type a number. The box takes sums and units:
  `25.4*2`, `(30-4)/2`, `1/4in`, `3 cm`.
- **Choose the corner that moves:** click a white square and it turns red. A typed size
  then moves that corner, and the opposite corner stays where it is. With none chosen,
  the left, front and bottom stay.
- **Turn a shape over:** drag a square past the opposite side and the shape is mirrored
  on that side.
- **Lift:** drag the black cone above the shape to raise it off the workplane or lower it.
- **Rotate:** drag one of the curved arrows. Hold `Shift` for steps of 45°, or type an angle.
- **Local axes:** a shape that has been turned is normally still moved and resized along
  the workplane. Press **Local axes** at the bottom right and its box, its arrows, its
  sizes and its turns follow the shape's own directions instead: a bar lying at 30° gets
  longer along its length, not wider across the grid. Press it again to go back. The
  position you type is always a place on the workplane.
- **Menu:** right-click a shape for the commands that fit it.

Faint dashed lines join the corners of a selected shape, and a raised shape shows a dashed
line down to the workplane with its height.

### The Shape panel

When something is selected, the **Shape** panel appears over the view.

| Setting | What it does |
| --- | --- |
| Name | Double-click to rename the shape. |
| **Solid** (`S`) | Makes the shape solid material. Click the colour to choose another. |
| **Hole** (`H`) | Makes the shape a cutting tool. Group it with a solid and it is cut out. |
| **Transparent** (`T`) | Shows the shape see-through. |
| **Multicolor** | Lets the parts of a group keep their own colours. |
| Lock (`Ctrl+L`) | Stops the shape being moved or changed by accident. |
| Hide (`Ctrl+H`) | Hides the shape. `Ctrl+Shift+H` shows everything again. |
| **Size** and **Rotate** | Type exact sizes and angles. |
| **Shape** | The shape's own settings: radius, number of sides, wall, thread and so on. |
| **Edges** | Rounds or bevels the outside edges: all of them, all but the bottom, top and bottom, top only, bottom only, or sides only. **Inside corners** fills the inside corners of a group with a fillet or a slope. |
| **Edit parts** | For a group: change the shapes inside it without ungrouping. |
| **Edit sketch** / **Edit scribble** | Opens the drawing a shape was made from. |

**Lengths in the Shape section are real millimetres.** If you stretch a cone to 40 mm
across, its base radius reads 20, and typing 15 makes it 30 mm across. If a round shape
has been stretched more one way than the other, a note says the sizes are measured along
its width (X).

### The toolbar

| Button | Shortcut | What it does |
| --- | --- | --- |
| **Objects list** | | Lists every shape. Search it, hide or lock a shape, and open a group to see its parts. |
| **Copy**, **Paste** | `Ctrl+C`, `Ctrl+V` | Copies the selection. You can paste into another design. `Ctrl+Shift+V` pastes in the same place. |
| **Duplicate and repeat** | `Ctrl+D` | Makes a copy in place. Move, turn or resize the copy, press it again, and the next copy takes the same step: a quick way to make a row or a ring. |
| **Delete** | `Del` | Removes the selection. |
| **Undo**, **Redo** | `Ctrl+Z`, `Ctrl+Y` | Steps back and forward through your changes. |
| **Section view** | `X` | Cuts the design open along X, Y or Z so you can look inside. Only the picture is cut. |
| **Measure** | `U` | Click two points to read the distance between them. A click near a corner snaps to it. |
| **More tools** | | See [More tools](#more-tools). |
| **Size, volume and weight** | | Shows the size, volume, surface area and the weight in common printing plastics. |
| **Pattern** | | Repeats the selection in rows or round a circle. |
| **Drop to workplane** | `D` | Sets the selection down on the workplane. |
| **Show all** | `Ctrl+Shift+H` | Shows every hidden shape. |
| **Group** | `Ctrl+G` | Joins the selected shapes into one. Shapes set to Hole are cut out. |
| **Intersect** | `Ctrl+I` | Keeps only the part where the selected shapes overlap. |
| **Bundle** | `Ctrl+B` | Makes the shapes move together while they stay separate shapes. |
| **Ungroup** | `Ctrl+Shift+G` | Takes a group or bundle apart again. |
| **Align** | `L` | Dots appear round the selection. Click a dot to line the shapes up on that side or in the middle. To line shapes up with one that stays put, click that shape first. With three or more shapes selected, a button at the end of each row of dots **spaces them evenly**: the two shapes at the ends stay, and the gaps between all of them become equal. Rest the pointer on a dot or a button to see the result before you click. |
| **Mirror** | `M` | Arrows appear. Click one to flip the selection that way. |
| **Center** | | Moves the selection to the middle of the workplane. Several shapes keep their places beside each other. |
| **Cruise** | `C` | While it is on, a dragged shape sits on the faces of other shapes. |

Double-click a group to change its parts: the solid shape shows the result and the faint
shapes are the parts. Press **Done** when you have finished.

At the bottom right, **Local axes** switches between the workplane's directions and a
turned shape's own (see [Selecting, moving and resizing](#selecting-moving-and-resizing)),
**Edit Grid** sets the size of the workplane and the units, and **Snap Grid** sets the step
that shapes move by.

### Workplane, Ruler and Notes

These three are at the top of the Shapes panel.

- **Workplane** (`W`): click a face of a shape and new shapes are built on that face.
  Click empty space to go back to the normal workplane. `Shift+W` puts the workplane on
  the selection.
- **Ruler** (`R`): click the workplane to place a ruler. The distances from that point
  to the selected shape are then shown.
- **Notes** (`N`): click to pin a note to a spot in the design.

`Esc` leaves any tool.

### Sketch, Scribble and Picture relief

- **Sketch:** draw rectangles, circles and polygons with typed sizes and cut-outs. Then
  pull the outline up into 3D, or spin it round an axis like a lathe (vases, knobs,
  rings). It can twist as it rises and get narrower or wider towards the top.
  Double-click the result to change the sketch.
- **Scribble:** draw a shape freehand and give it a height.
- **Picture relief:** turns a photo into a lithophane, or a drawing into a raised relief,
  as a solid ready to print. It can have a frame, and can be curved to stand up or wrap
  round a lamp.

### Generators

**Generators (real sizes)** make parts in true millimetres: you type the sizes and the
part is built to them.

- Fasteners: bolts and nuts with printable threads, standoffs, and screw holes for M2 to
  M8 (countersunk, counterbored, with a nut trap, or for a heat-set insert).
- Moving parts: a hinge, snap clips, spur gears with a matching rack, timing pulleys,
  coil springs, knobs for round, D and hex shafts.
- Boxes and holders: a box with a lid, a project box with screw posts, storage bins and
  base plates on the 42 mm grid, wall hooks, cable clips, corner brackets, honeycomb panels.
- **Bent Pipe:** a tube or solid rod with a bend. Set the outside diameter, the wall
  (0 makes a solid rod), the bend radius, the bend angle (0° is straight, 180° is a
  U-turn), the straight length at each end, and the smoothness. Set it to Hole and group
  it with a block to cut a curved channel.
- **Loft / Vase:** blends one outline at the bottom into another at the top, with an
  optional twist, bulge and hollow wall.

### More tools

Open **More tools** on the toolbar.

| Tool | What it does |
| --- | --- |
| **Align to face** | Click a flat face of the shape that should move, then a face of another shape. The first shape turns and moves until the two faces lie against each other, middle on middle. If the shape is part of the selection, everything selected goes with it. |
| **Snap to point** | Click a point on the shape that should move, then the point it should go to, on another shape or on the workplane. A click near a corner takes the corner exactly. The shape is moved, not turned. |
| **Silhouette** | Makes a flat plate in the outline of the selection, as it is seen from straight above. Set its thickness, how far it stands out all round, whether openings inside the outline are filled, and whether it goes under the shape (the shape is lifted to make room) or into the bottom of it. Good for a solid back behind lettering. |
| **Plane cut** | Shows a see-through plane through the selection. Drag the orange arrow to slide it, and the two round handles to tilt it (`Shift` for steps of 15°), or type the position and the angles in the bar at the bottom. Choose **X**, **Y** or **Z** for the direction of the cut, and whether to keep both halves or one side. **Cut** (`Enter`) makes the cut; `Esc` leaves the shape as it was. The shape becomes a mesh when it is cut. |
| **Lay flat on a face** | Click a face and the shape turns to sit on it. Good before printing. |
| **Arrange on the bed** | Packs the shapes onto the workplane by their real outlines. |
| **Split for printing** | Cuts a part in two across X, Y or Z, with loose dowels, pegs on one piece, or a plain cut. |
| **Bend, twist or taper** | Reshapes one shape. |
| **Wrap round a cylinder** | Select text or a flat shape and a round one: the first is wrapped onto the second, raised or sunk in. |
| **Sweep along an outline** | Runs a round, square or flat bar, or a tube, along the outline of a Sketch or Scribble. |
| **Exploded view** | A slider spreads the parts apart so you can see how they fit. Only the picture changes. |
| **Turntable animation (GIF)** | Saves a looping picture of the view turning once. |
| **Fit test, sockets, print check, slicing, colours, textures, values** | See [Getting ready to print](#getting-ready-to-print). |
| **Lessons** | Three short walk-throughs: a first shape, a hole, and getting ready to print. |

### Getting ready to print

These tools are in **More tools**, and in the search (`Ctrl+K`).

**My printer** (also in **Settings > 3D printing**) keeps what the app knows about your
printer: the size of the bed, the nozzle, the layer height, the plastic, the number of
walls, the infill, and the **gap for a sliding fit**. The print check, the split tools,
the weight estimate and the slicer all read it.

**Fit test** finds that gap. Add the test piece (a plate with a row of holes, each a
little bigger than the last, and a pin), print it once, and tell the app which hole the
pin slid into. From then on new lids, hinges, knobs, nuts, screw holes, split pegs and
sockets start with that gap. Shapes you have already made keep the clearance they have.

| Tool | What it does |
| --- | --- |
| **Fit one part into another** | Select two shapes: the part that goes in, and the shape it goes into. Put the part where it should sit, set the room on every side (it starts at your printer's gap) and, if you like, the side it goes in from. The bigger shape gets a socket that the part fits. |
| **Cut out a test piece** | Click a joint, a thread or a detail. The part of the design inside a box round that point is copied and set down beside the design, so you can print the small piece first. The design itself is not changed. |
| **Print check** | Looks for shapes that are not closed, parts floating above the plate, thin walls, steep overhangs, round holes lying on their side, parts that nearly touch, and designs too big for the bed. **Show** lights the place up in the view. Where there is a fix, a button does it: drop the part onto the plate, split it to fit the bed, give sideways holes a pointed top that prints without support (holes made in the app with a cylinder set to Hole), or arrange the parts. It also says about how much plastic the print takes, in grams and metres. |
| **Slice for printing** | Cuts the design into layers inside the app. Drag the slider to look through the layers, read the print time and the plastic used, and **Save G-code**. See the limits below. |
| **Colours by height** | Cuts one shape into bands of colour, from the bottom up. On a printer with one nozzle, that is a filament change at each height: the app's slicer adds the stops. |
| **Filament painting** | Turns a photo or drawing into a flat picture made of a few layers of filament, where the thickness of the plastic at each point sets the shade. Choose the filaments from the plate up, darkest first. The app tells you at which heights to change filament. |
| **Texture** | Puts a pattern on the faces of a shape as real geometry, so it prints as it looks: knurling, ribs, rings, bumps, honeycomb, leather, weave, or a pattern from a picture. Set the size of one repeat and the depth, and whether it is raised or cut in. On a round shape it can go round without a seam. The shape becomes a mesh. |
| **Values** | Give a number a name, such as `wall = 2`, and type the name into any size box in the Shape panel: `wall`, or a sum such as `wall*2 + 1`. Change the value (there is a slider for each) and every size that uses it follows. The values are saved with the design. |

**Limits to know about**

- The slicer in the app is a basic one: walls, infill, solid tops and bottoms, and a skirt
  or brim. It makes **no supports**, and its G-code is plain Marlin style, as most hobby
  printers read. It is not for Bambu Lab printers. Its G-code has been checked by tests
  but **has not yet been run on a real printer**: look through the layers, and watch the
  first print. For anything demanding, use **Open in slicer** or export a file.
- A design in several colours whose colours share layers needs a multi-colour printer.
  Export it as 3MF with **A part for each colour** ticked and give each part its filament
  in your slicer.
- The "hides in" figure of each filament in **Filament painting** is a rough starting
  value. It differs from one maker's plastic to the next, so expect to adjust it.
- The weight in the print check is an estimate from the walls and infill of **My
  printer**; the slicer's figure is closer.

### Mesh tools

The **Mesh tools** tab is beside the Shapes tab. These tools work on any shape, group or
imported model.

- **Sculpt:** push and pull the surface with brushes (Draw, Inflate, Flatten, Pinch, Move,
  Smooth and more). Set the size, strength and left-right symmetry. `Shift` + drag
  smooths, `Alt` + drag reverses the brush, `[` and `]` change the brush size.
- **Select faces:** paint or lasso part of the surface, then erase and fill it, pull it
  out, offset it, cut it off as a new shape, smooth it or refine it. Double-click selects
  a whole connected piece.
- **Edit:** mirror, plane cut (the same tool as under [More tools](#more-tools)), close cracks, fill holes, make solid, hollow (with
  drain holes), offset, reduce, remesh, smooth, make a pattern (wireframe, honeycomb,
  lattice), make slices for sheet material, separate pieces, combine, add a tube, and
  convert units.
- **Analysis:** find and repair faults in one click, measure, check stability and
  strength, colour thin walls and overhangs, generate supports, find the best way up for
  printing, and check clearance between parts.
- **Shaders:** change how a shape is drawn: matte, glossy, faceted, wireframe, X-ray.

While you sculpt or select, press **Done** (`Enter`) to keep the changes or **Cancel**
(`Esc`) to throw them away.

### Looking around

| To do this | Mouse and keyboard |
| --- | --- |
| Turn the view (orbit) | Right-drag, or `Ctrl` + drag |
| Slide the view (pan) | Hold both mouse buttons and drag, middle-drag, or `Shift` + right-drag |
| Zoom | Scroll wheel, or `+` and `-` |
| Fit the selection in view | `F` |
| Home view | `Home` |
| Perspective or flat (orthographic) view | `O` |

The **view cube** in the corner shows which way you are looking: click a face to look from
that side, or drag it to turn the view. The buttons under it are Home, Fit, Zoom in, Zoom
out, and perspective.

### Import and Export

**Import** takes STL, STEP, OBJ, GLB/glTF, 3MF and PLY models, SVG drawings, PNG and JPG
pictures, and `.dabble` designs. A STEP file keeps its parts, their names and their colours.
A G-code file is for a machine, not a 3D shape: the app asks whether to open it in the Laser
or the CNC workspace.

**Export** (`Ctrl+E`) saves STL, 3MF, OBJ, GLB, SVG outlines, PNG pictures and `.dabble`.

- **Print check** looks for problems before you print, shows where they are and fixes
  some of them. See [Getting ready to print](#getting-ready-to-print).
- **A part for each colour, for a multi-colour printer (3MF)** saves a 3MF file in which
  each colour of the design is a part of its own, so that a slicer can give each part a
  filament.
- **Slice…** cuts the design into layers inside the app and saves G-code.
- **Open in slicer** sends the design straight to your slicing program (desktop only).
- **A separate file for each part** saves every shape as its own file, together in one `.zip`.
- **Drawing .PDF / .SVG** makes a sheet with top, front and side views and the overall sizes.

## Laser

Switch to **Laser** in the workspace row. You draw on a picture of the laser's bed, give
each colour (layer) its settings, and save G-code or run the laser.

**Drawing tools** (the column on the left):

| Tool | Shortcut | What it does |
| --- | --- | --- |
| **Select** | `Esc` | Select, move, resize and rotate shapes. |
| **Edit nodes** | `` ` `` | Move the points of a shape and bend its curves. |
| **Lines and curves** | `Ctrl+L` | Click for corners, drag for curves, double-click to finish. |
| **Rectangle** | `Ctrl+R` | Hold `Shift` for a square. |
| **Ellipse** | `Ctrl+E` | Hold `Shift` for a circle. |
| **Polygon** | | A shape with equal sides. |
| **Text** | `Ctrl+T` | Type text in any font. |
| **Measure** | `Alt+M` | Read a distance on the drawing. |
| **Move laser here** | | Click a spot and the laser head goes there. |

**Top bar:**

- **Import** (`Ctrl+I`): SVG, DXF and pictures. It also opens LightBurn projects.
  A **G-code file** (`.gcode`, `.nc`, `.ngc`, `.cnc`, `.tap` or `.gc`) can be imported too,
  or dropped on the window. The app shows the path of the file and asks what to do with it:
  **Run it on the laser** sends the file as it is, and **Add its lines to the drawing** draws
  the lines the beam follows, so you can change them and burn them with your own settings.
  A file with very many lines, such as an engraving, can only be run.
- **Export:** Save G-code, save G-code as tiles (for a design bigger than the bed), SVG, DXF.
- **Cube button:** brings in the outline of your 3D design where it meets the workplane.
- **Arrange:** align, distribute, move to the centre or a corner, flip, rotate, bring to
  front, send to back, lock.
- **Modify:** weld, subtract, intersect, exclude, offset, convert to path, close path, break
  apart, auto-join open paths, delete duplicates, cut order, text on a path, mask a
  picture with a shape, grid and circular arrays, **nest** (fit parts onto the bed), and
  trace a picture into outlines.
- **Create:** depth map, **box maker** (finger-jointed boxes), variable text (serial
  numbers, dates, lists), print and cut, camera overlay, QR code, and test patterns for
  material, interval, kerf and focus.
- **Depth Map Studio** and **Preview** (`Alt+P`), which shows the path and the time the
  job will take.
- **Device:** the work area, the origin and the kind of controller. Choose *Plasma
  cutter* here for torch G-code. **When a job finishes** sets where the head goes
  afterwards: back to the origin, nowhere, or to the home position. For the home
  position the machine homes itself once a job started from the Laser panel is done, so
  it needs limit switches; a stopped job leaves the head where it is.

**Panels on the right:**

- **Layers:** every colour is a layer with its own mode (Line, Fill, or Offset Fill),
  speed, power and number of passes. Drag layers into cut order. Right-click a layer to
  rename it, copy its settings, lock it or hide it. A layer can have sub-layers: a second
  operation on the same shapes, for example engrave and then cut. Save a layer's settings
  as a **material** to use again.
- **Laser:** Connect, **Start**, **Pause**, **Stop**, **Frame** (trace the outside of the
  job with the laser off), Home, Go to origin, Unlock, Set origin, Save G-code, and Run
  G-code file.
- **Move:** jog the head, and **Fire** to hold the laser on at low power for positioning.
- **Console:** type commands for the controller.

Right-click a shape to choose where a cut starts. Follow your laser's safety
instructions and never leave a working laser alone.

## CNC

Switch to **CNC**. It has two halves: **Design**, where you draw and choose what is cut,
and **Machine**, where you run the router.

**Design**

- The drawing tools and the Arrange and Modify menus work as in the Laser workspace, with
  **Round corners** and a small shape library added.
- **Material:** its size, thickness and type, where X0 Y0 is, and whether Z zero is the
  top of the material or the machine bed.
- **Toolpaths:** select shapes, then choose what to do with them.

| Toolpath | What it does |
| --- | --- |
| **Cut out** | Cuts along the outline: outside, inside or on the line. Tabs hold the part in place. |
| **Pocket** | Clears out the inside of a shape to a depth. |
| **V-carve** | Carves with a V-bit, deeper where the shape is wider, for sharp lettering. |
| **Engrave** | Follows the line at a shallow depth. |
| **Drill** | Drills a hole at each point or circle. |
| **Chamfer** | Cuts a sloped edge. |
| **Inlay** | Makes a pocket and a matching plug. |
| **Texture** | Covers an area with a pattern of cuts. |
| **3D relief** | Carves a height map picture: a rough pass, then a fine pass. |
| **Drag knife** | Cuts thin material (card, vinyl, leather, foam board, veneer) with a drag knife. |

**Drag knife.** A drag knife is a blade in a holder that turns freely. It goes in the
machine in place of a bit, and the spindle stays **off**. The tip of the blade trails a
little way behind the centre of the knife: that distance is the **blade offset**, and the
maker of the knife gives it. Because of it, the knife has to run past every corner and
swing round before it carries on. This toolpath works that out, so the tip of the blade
follows the lines you drew.

- **Knife:** pick your knife. Its blade offset is set in the bit library (the cog beside
  **Knife**): a drag knife has a blade offset there in place of a diameter. The standard
  set has a 4 mm and a 0.25 mm knife as examples. Enter the figure for your own knife.
- **Depth**, or **Cut all the way through**. Turn **Automatic** off to cut in several
  passes with **Depth per pass**.
- **Swivel depth:** at a sharp corner the blade is lifted until it is only this deep,
  turned, and pushed back down. Set it to the depth or more to turn without lifting, as a
  vinyl cutter does.
- **Corner angle:** a change of direction sharper than this counts as a corner. Gentler
  bends, and curves, are cut without lifting.
- **More options:** **Run-in** is how far the blade is dragged along the line, at the
  swivel depth, before each cut, so that it points the right way when the cut starts.
  **Overcut** is how far a closed shape is cut past its starting point.
- Every line is cut where it is drawn, closed shapes and open lines alike. Shapes inside
  other shapes are cut first.
- Before you start, turn the blade by hand so that its tip is on the left of the knife
  (it points along +X). The run-in lines it up if you do not, but it can then leave a
  light mark beside the first shape.
- Set Z zero with the tip of the blade touching the top of the material.
- In the drawing, the path is where the centre of the knife goes, with a small swing at
  each corner. The **3D preview** shows where the blade cuts.

- Feeds and speeds are suggested from the material and the bit; switch that off on a
  toolpath to set your own. The bit library can be changed and added to.
- **3D preview** (`Alt+P`) carves the material on screen. Play it or drag the slider.
- **Save G-code** writes a file for your controller. **Send to machine** loads the job on
  the Machine half.
- **Import** (`Ctrl+I`) also takes a **G-code file** made in another program (`.gcode`,
  `.nc`, `.ngc`, `.cnc`, `.tap` or `.gc`); so does dropping the file on the window. The
  app shows the path of the file and asks what to do with it: **Open it in the Machine
  tab** to look at it in 3D and run it as it is, or **Add its lines to the drawing**. The
  lines are where the middle of the bit moves, not the outline of the part: give them an
  Engrave or a Cut out *on the line* toolpath to cut the same path with your own bit, depth
  and speeds. With the Machine half open, the file goes straight there.

**Machine**

- **Connect** by USB cable, over the network, or to the **demo machine**, which needs no
  hardware.
- The position read-out, **Zero** buttons for each axis, jogging, **Home**, **Unlock**
  and **Reset**.
- **Start**, **Pause**, **Stop**, open a G-code file, start from a line, and trace the
  outline of the job with the spindle off.
- Feed, rapid and spindle overrides; spindle and coolant switches.
- **Probe:** a Z touch plate, a corner plate, or the centre of a hole.
- Wizards for flattening the bed and calibrating an axis, controller settings in plain
  words, macros and a console.
- **Diagnostics:** a light for each limit switch, the probe, the safety door and the
  hold, reset and start buttons. A light is on while the controller senses that input.
  Use it to check the wiring: press a switch by hand and its light should come on. If a
  light is on when nothing is touching, that input needs inverting under **Controller
  settings**. Nothing on this tab moves or changes the machine.
- **When finished** (in **Setup**) chooses what the machine does after a job: stay above
  the last cut, go back to X0 Y0, or go to the home position. For the home position the
  machine homes itself, as if you had pressed **Home**, so it needs limit switches and
  homing switched on in the controller. This happens for jobs run from the Machine half;
  a saved G-code file does not contain it. A job that is stopped, or that had lines the
  controller did not accept, leaves the machine where it is.

Check the preview and the first moves of every job, and keep the stop button in reach.

## Visual CNC

Switch to **Visual CNC**. The drawing is on the left and the carved piece is shown in 3D
on the right. Every change is carved again at once.

- Select a shape and choose its **cut** on the card: clear it out, cut outside or inside
  the outline, follow the line, or leave it. Drag the **depth** slider from nothing to all
  the way through.
- **Material** and **Bit** open cards that show how each one cuts. You can add a second,
  finer **detail bit** for inside corners.
- **3D model** puts an STL or STEP model, or a picture, on the material as a relief.
- **Add a tab** puts a small bridge on a part that is cut all the way through, so it
  cannot come loose.
- Play the job or drag the slider to step through it.
- **Carve** runs a short checklist, then sends the job to the Machine screen or saves its G-code.
- **Edit as toolpaths in the CNC tab** copies the drawing to the CNC workspace for finer control.

## Depth Map Studio

The studio turns a 3D model (STL or STEP), a picture, or your 3D design into a **height
map**: a grey picture where bright is high and dark is deep.

- **Open model or image**, or **Use 3D design**.
- Adjust levels, gamma, smoothing and inversion. **Auto levels** stretches the range to
  full black and white. A 3D view shows the result.
- **Export** a 16-bit or 8-bit PNG, or slice masks.
- **Add to laser workspace** places it as one grey engraving. **Add as slice passes**
  places one mask per pass, so the laser cuts the relief step by step.
- From the CNC workspaces, **Add to the material** places it to be carved as a 3D relief.

## Your designs, saving and tabs

- Click the **DabbleCAD** logo for **Your designs**: open, duplicate, rename or delete a
  design, **Open file…** to open a `.dabble` or STEP file from disk, and **Library
  folder** to see where designs are kept.
- Designs are saved automatically. `Ctrl+S` saves at once.
- **Tabs:** `Ctrl+N` opens a new design in its own tab. `Ctrl+Tab` steps through the
  tabs and `Ctrl+W` closes one; the design stays in Your designs.
- **Version history** (the clock): DabbleCAD keeps an earlier copy about every ten
  minutes. Go back to one, or open it as a separate copy. **Keep this version** saves
  one under a name.

## Settings and languages

Open **Settings** with the cog.

- **Language:** choose English, Español, Русский, Deutsch, Français or Türkçe. The change
  is made at once. Most translations are first drafts made by machine (Turkish was
  contributed by a user); a text with no translation is shown in English.
- **Translate DabbleCAD:** **Save the file to translate** gives you the list of the app's
  texts. Fill in your language in any text editor, then **Add a language file…** to try
  it at once. [CONTRIBUTING.md](CONTRIBUTING.md#translate-dabblecad) says how to send
  it in so that everyone gets it.
- Also here: **Appearance** (the dark or light look), **Graphics** (quality, shadows and
  edges), **Navigation**, **Files** (auto-save, version history, and the folder that
  exported files go to), **3D printing** (**My printer** and, on a computer, your slicer)
  and, on a computer, **Updates**.

## Touch screens and pens

| To do this | On a touch screen |
| --- | --- |
| Turn the view | Drag one finger on empty space |
| Slide and zoom the view | Drag two fingers; pinch to zoom |
| Select and move | Tap a shape, then drag it |
| Open the menu | Press and hold a shape |
| Select several shapes | Press and hold empty space, then drag a box |

A pen works like the mouse: tap to select, drag to move, press and hold for the menu.
While the pen touches the screen your hand can rest on the glass.

## Keyboard shortcuts

Press `?` in the app for this list.

| Viewing | |
| --- | --- |
| Orbit | Right-drag, or `Ctrl` + drag |
| Pan | Both mouse buttons + drag, middle-drag, or `Shift` + right-drag |
| Zoom | Scroll, `+`, `-` |
| Fit view to selection | `F` |
| Home view | `Home` |
| Perspective / orthographic | `O` |

| Moving shapes | |
| --- | --- |
| Move along X / Y | Arrow keys |
| Move along Z | `Ctrl` + up / down |
| Move ten times as far | `Shift` + arrows |
| Keep to one axis | `Shift` + drag |
| Drag a copy | `Alt` + drag |
| Drop to workplane | `D` |
| Cruise | `C` |

| Resizing and rotating | |
| --- | --- |
| Keep the proportions | `Shift` + handle |
| Resize about the middle | `Alt` + handle |
| Rotate in 45° steps | `Shift` + rotate |
| Type a size | Click a size label |

| Shape properties | |
| --- | --- |
| Solid / Hole / Transparent | `S` / `H` / `T` |
| Lock or unlock | `Ctrl+L` |
| Hide / Show all | `Ctrl+H` / `Ctrl+Shift+H` |

| Tools | |
| --- | --- |
| Workplane / Workplane on selection | `W` / `Shift+W` |
| Ruler / Notes | `R` / `N` |
| Section view / Measure | `X` / `U` |
| Align / Mirror | `L` / `M` |
| Leave a tool | `Esc` |

| Commands | |
| --- | --- |
| Search | `Ctrl+K` |
| Copy / Cut / Paste | `Ctrl+C` / `Ctrl+X` / `Ctrl+V` |
| Paste in place | `Ctrl+Shift+V` |
| Duplicate and repeat | `Ctrl+D` |
| Delete | `Del` |
| Undo / Redo | `Ctrl+Z` / `Ctrl+Y` |
| Select all | `Ctrl+A` |
| New design / Close tab | `Ctrl+N` / `Ctrl+W` |
| Next / previous design | `Ctrl+Tab` / `Ctrl+Shift+Tab` |
| Group / Intersect / Bundle / Ungroup | `Ctrl+G` / `Ctrl+I` / `Ctrl+B` / `Ctrl+Shift+G` |
| Save | `Ctrl+S` |
| Export | `Ctrl+E` |

Something missing or unclear? Open an issue at
<https://github.com/DJMcNewgent/DabbleCAD/issues>.
