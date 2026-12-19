# Contributing to DabbleCAD

Thanks for helping make this a useful workspace for tinkerers. Bug fixes,
documentation, accessibility improvements, and practical feature ideas are welcome.
Keep discussion constructive and respectful.

## Report a bug

Use the GitHub bug-report template. Include the app version, operating system and
CPU architecture, installed/ZIP/source build, steps to reproduce, expected result,
and actual result. For geometry or import bugs, a small example is especially useful.

Only attach files you are allowed to share. Remove personal information, private
designs, local paths, and secrets from screenshots and logs. Do not put security
vulnerability details in a public issue; see [SECURITY.md](SECURITY.md).

For laser issues, include the controller/firmware and relevant settings, but do
not reproduce unsafe machine behavior just to collect a report.

## Suggest a feature

Describe the thing you are trying to make and the friction in your current workflow.
Explain how it fits the goal of bringing tinkering tools together. For substantial
changes, discuss the approach in an issue before writing a large pull request.

## Translate DabbleCAD

You do not need to program, or to build the app, to add a language or to correct one.

1. In DabbleCAD open **Settings > Language** and press **Save the file to translate**. With
   English showing you get every text of the app with nothing filled in; with another language
   showing you get that language as far as it goes, ready to carry on with or to correct.
2. Open the file in any text editor. It looks like this:

   ```json
   {
    "language": "Español",
    "code": "es",
    "strings": {
     "Group": "Agrupar",
     "{0} shapes selected": "{0} formas seleccionadas",
     "Deleted {0} shape{1}": "{0} forma{1||s} {1|borrada|borradas}"
    }
   }
   ```

   - `language` is the name of the language in the language itself, `code` its two-letter code.
   - On the left is the English text, which must stay exactly as it is. On the right goes the
     translation. Leave a translation empty (`""`) to keep that text in English.
   - `{0}`, `{1}`... are values the app puts in (a number, a name). Keep each of them; they may
     change order.
   - Where English glues a plural ending to a word (`shape{1}` is "shape" or "shapes"), write
     `{1|one|many}` in the translation: the text before the second bar is used for one, the text
     after it for several. `forma{1||s}` gives "forma" and "formas". To leave the value out
     altogether write `{1||}`.
   - Keep names, file formats, key names and units as they are (DabbleCAD, STL, G-code, Ctrl, mm).
3. Back in **Settings > Language** press **Add a language file…** and pick your file. The app
   switches to it at once, so you can see every text in its place. Change the file and add it
   again as often as you like. It is kept on your device only.
4. To share it with everyone, open an issue or a pull request with the file attached. In a pull
   request the file goes in `src/renderer/lang/` as `<code>.json`.

Translations of safety notes (lasers, CNC machines, dust, fire) must say exactly what the English
says.

For developers: English is the text in the code, and nothing has to be wrapped. `src/renderer/i18n.js`
swaps the text as it reaches the page, and `node tools/lang.js` (run by `npm run build`) reads the
code and rewrites `src/renderer/lang/template.json`, the list translators fill in, and
`index.json`, the list of languages in Settings. It also reports what each language lacks
(`node tools/lang.js --missing`). Text drawn on a canvas, or handed to the system, goes through
`t('Text')` or `t('{0} mm wide', width)`. Mark an element that shows something the user typed (a
design's name) with `translate: false`. A text the tool cannot find by reading the code can be
listed in `src/renderer/lang/extra.txt`, one to a line. `npm run test:lang` checks all of it.

## Development

Use Node.js 24.x and the committed npm lockfile:

```sh
npm ci
npm start
npm run test:all
```

The functional tests use isolated temporary design libraries, software rendering,
and blocked HTTP/WebSocket requests. They do not operate real laser hardware. The save
suite deliberately logs simulated save failures while checking that edits survive.
Failures must produce a nonzero process exit code.

Targeted commands are `npm test`, `npm run test:laser`, `npm run test:depth`, and
`npm run test:save`. For release-related changes, also build and test the packaged app:

```sh
npm run package:win
npm run test:packaged
```

Use `npm run package:mac` on a Mac and `npm run package:linux` on Linux. See [RELEASING.md](RELEASING.md) for both architectures.

## Code layout

- `electron/`: desktop main process, persistence, native dialogs, preload bridge.
- `src/renderer/core/`: document model, geometry, shapes, fonts, import/export.
- `src/renderer/view/`: viewport, gizmos, view cube, voxel views.
- `src/renderer/ui/`: panels and dialogs.
- `src/renderer/laser/`: 2D editor, planning, laser device support, depth maps.
- `src/renderer/i18n.js`, `src/renderer/lang/`: interface languages (see Translate DabbleCAD).
- `tools/`: launcher and functional tests.

Keep patches focused. Follow surrounding JavaScript conventions, preserve existing
designs and save behavior, and add a regression test when fixing a behavior bug.
Do not introduce network requirements for normal desktop editing. Update the README
or release notes when user-visible behavior changes.

Commit source, build configuration, small original assets, and the lockfile.
Do not commit generated release binaries, dependencies, personal designs,
credentials, certificates, or local configuration.

## Pull requests

Explain the problem, the change, and the checks you ran. For UI changes, screenshots
can help; for platform-specific work, state which OS/architecture you actually tested.
Do not describe a build as tested on a platform you did not run.

By contributing, you agree that your contributions may be distributed under this
project's Apache License 2.0. Preserve third-party notices and update them when adding or
changing bundled components.
