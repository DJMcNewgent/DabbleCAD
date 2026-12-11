# App Store listing

Text to paste into App Store Connect when the iPad app is submitted (see
[RELEASING.md](../RELEASING.md#ipad-app-store) for the steps). Change anything you like: it is
your listing. Apple's limits are given with each field. Do not name other phone, tablet or
computer systems, or other companies' apps, in any of these fields; Apple rejects that.

## Name (30 characters at most)

```
DabbleCAD
```

If Apple says the name is taken, use `DabbleCAD: 3D, Laser and CNC`.

## Subtitle (30)

```
3D design, laser and CNC
```

## Promotional text (170)

```
Build 3D parts from simple shapes, draw laser and CNC jobs, and turn pictures into reliefs. It all runs on your iPad: no account, no internet connection needed.
```

## Description (4000)

```
DabbleCAD is one workshop app for people who make things: 3D design for printing, laser projects, CNC carving and depth maps, together in one place.

3D DESIGN
• Drag shapes onto the workplane, resize them and combine them into parts.
• Cut holes, group, align, mirror, and set exact sizes in millimetres or inches.
• Text, sketches, rounded and bevelled edges, and a ruler for exact placement.
• Bring in STL, OBJ, GLB and 3MF models, and export your design for 3D printing.

LASER
• Draw or import artwork, set up layers for cutting and engraving, and preview the job.
• Save G-code, or send the job to a laser controller on your own network.

CNC
• Visual CNC: draw a shape, choose how deep to cut, and watch the finished piece appear in 3D beside the drawing.
• Pockets, outlines, holes, tabs, two bits in one job, and carving a 3D model as a relief.

DEPTH MAPS
• Turn a 3D model or a picture into a height map for relief engraving.

MADE FOR IPAD AND APPLE PENCIL
• Fingers move the view: one finger orbits, two pan and zoom.
• Apple Pencil selects, drags and draws precisely. Press and hold for the menu.
• Double-tap the pencil to undo. Squeeze Apple Pencil Pro to open the menu at its tip.
• Rest your hand on the screen while you work with the pencil.

YOURS
• Works without an internet connection.
• No account, no advertising, no tracking. Your designs stay on your iPad.
• Free and open source.

DabbleCAD is an early project. Check every job before you run it on a machine, and follow your machine's safety instructions.
```

## Keywords (100, separated by commas, no spaces needed)

```
3d,cad,3d printing,stl,laser,engraving,cnc,gcode,design,modeling,maker,router,relief,pencil
```

## Categories

Primary **Graphics & Design**, secondary **Productivity**.

## Addresses

| Field | Value |
| --- | --- |
| Support URL | `https://github.com/DJMcNewgent/DabbleCAD/issues` |
| Marketing URL (optional) | `https://github.com/DJMcNewgent/DabbleCAD` |
| Privacy Policy URL | `https://github.com/DJMcNewgent/DabbleCAD/blob/main/PRIVACY.md` |

## App Privacy

**Data Not Collected.** The app has no account, no analytics and no advertising, and sends
nothing to a server of ours (see [PRIVACY.md](../PRIVACY.md)).

## Age rating

Answer **None** or **No** to every question. The app has no user-made content that is shared,
no web browsing, no purchases and no restricted content.

## Screenshots

Use the pictures from the `ipad-check` artifact of an **iPad app** workflow run started with
**Take the App Store screenshots** ticked. They are 2064 × 2752, the size Apple asks for under
**iPad 13-inch display**. Apple needs at least one and takes up to ten.

## Notes for the reviewer (App Review Information)

```
DabbleCAD needs no account and no sign-in. Everything works offline.

To try it: on the first screen close the welcome guide, tap a shape in the Shapes panel on the right (for example Box), then tap the workplane to place it. Drag the shape to move it, drag its handles to resize it. The tabs under the top bar switch between 3D Design, Laser, CNC and Visual CNC.

Connecting to a laser or CNC machine is optional and needs the user's own machine on the local network; every design feature works without one. The camera is used only if the user chooses "Use camera" in Laser > Create > Camera overlay, to place a design on a photo of the machine's bed.

The app collects no data.
```

## Before you press Submit

Install the build from TestFlight on a real iPad and try at least: placing and moving shapes with
a finger and with Apple Pencil, **Import** and **Export** (the Files screen), closing and
reopening the app (your design should still be there), and both ways of holding the iPad. The
simulator used by the build cannot test a real pencil, the Files screens or the camera.
