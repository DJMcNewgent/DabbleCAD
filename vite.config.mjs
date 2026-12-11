import { defineConfig } from 'vite';
import path from 'node:path';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

const { version } = JSON.parse(readFileSync(path.join(here, 'package.json'), 'utf8'));

// The STEP reader (occt-import-js) comes with a loader that writes its call wrappers as text and
// turns the text into functions while the app runs. The app's content security policy forbids
// that (no 'unsafe-eval'), and it should stay that way. These two replacements make the loader
// build the same wrappers as ordinary functions instead, the way its own compiler (Emscripten)
// does when it is told not to generate code. If a new version of the loader no longer has these
// lines the build stops, so the change cannot go missing unnoticed.
const OCCT_SWAPS = [
  [
    // a function of the reader, called from the app
    'let[args,invokerFnBody]=createJsInvoker(argTypes,isClassMethodFunc,returns,isAsync);args.push(invokerFnBody);var invokerFn=newFunc(Function,args)(...closureArgs);',
    'var invokerFn=function(...given){var dtors=needsDestructorStack?[]:null;var wired=[cppTargetFunc];if(isClassMethodFunc){wired.push(argTypes[1]["toWireType"](dtors,this))}for(var i=0;i<argCount-2;++i){wired.push(argTypes[i+2]["toWireType"](dtors,given[i]))}var rv=cppInvokerFunc(...wired);if(needsDestructorStack){runDestructors(dtors)}else{for(var i=isClassMethodFunc?1:2;i<argTypes.length;++i){if(argTypes[i].destructorFunction!==null){argTypes[i].destructorFunction(wired[isClassMethodFunc?i:i-1])}}}if(returns){return argTypes[0]["fromWireType"](rv)}};',
  ],
  [
    // a function of the page (such as adding to a list), called from the reader
    'params.push(functionBody);var invokerFunction=newFunc(Function,params)(...args);',
    'var invokerFunction=function(obj,func,destructorsRef,argPtr){var argN=new Array(argCount);var at=0;for(var i=0;i<argCount;++i){argN[i]=types[i].readValueFromPointer(argPtr+at);at+=types[i].argPackAdvance}var rv=kind===1?Reflect.construct(func,argN):func.apply(obj,argN);if(!retType.isVoid){return emval_returnValue(retType,destructorsRef,rv)}};',
  ],
];

const OCCT_NOTE = '/*! occt-import-js (LGPL 2.1, https://github.com/kovacsv/occt-import-js), changed by DabbleCAD in December 2026: call wrappers are built as ordinary functions, not from text. See vite.config.mjs in https://github.com/DJMcNewgent/DabbleCAD */\n';

function occtWithoutEval() {
  return {
    name: 'dabblecad:occt-without-eval',
    enforce: 'pre',
    transform(code, id) {
      if (!/occt-import-js[\\/]dist[\\/]occt-import-js\.js/.test(id)) return null;
      let out = code;
      for (const [from, to] of OCCT_SWAPS) {
        if (out.split(from).length !== 2) throw new Error('occt-import-js has changed: the lines that vite.config.mjs replaces were not found once each. Check OCCT_SWAPS against the new loader.');
        out = out.replace(from, () => to);
      }
      return { code: OCCT_NOTE + out, map: null };
    },
    // The license of the loader asks that a changed copy says so. Minifying drops the note above,
    // so the built file is given it again.
    generateBundle(_options, bundle) {
      for (const chunk of Object.values(bundle)) {
        if (chunk.type === 'chunk' && /occt-import-js/.test(chunk.fileName) && !chunk.code.startsWith(OCCT_NOTE)) chunk.code = OCCT_NOTE + chunk.code;
      }
    },
  };
}

export default defineConfig({
  define: { __APP_VERSION__: JSON.stringify(version) },
  root: path.join(here, 'src/renderer'),
  base: './',
  plugins: [occtWithoutEval()],
  // (the dev server prepares packages ahead of time, apart from the plugins above)
  optimizeDeps: { rolldownOptions: { plugins: [occtWithoutEval()] } },
  build: {
    outDir: path.join(here, 'dist'),
    emptyOutDir: true,
    target: 'chrome120',
    // the iPad app runs in Safari's engine, which still needs some -webkit- names (user-select)
    cssTarget: ['chrome120', 'safari17'],
    chunkSizeWarningLimit: 4000,
    assetsInlineLimit: 0,
  },
  server: { port: 5183, strictPort: true },
});
