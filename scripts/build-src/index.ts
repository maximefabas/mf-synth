/**
 * Bundles the app into `dist`.
 *
 * esbuild and nothing else, ESM out. `ESBUILD_WATCH=true` keeps it running and
 * rebuilding, which is what `npm start` uses while `http-server` serves the same
 * directory.
 *
 * **Two entry points, and the second one is not an import.** `src/gate-detector/` runs in
 * the audio thread rather than in the page, which means a file of its own at a URL the
 * page can hand to `addAudioWorkletModule` — so it is bundled separately and lands at
 * `dist/gate-detector.js`, under the name `audio/` asks for it by.
 */

import fs from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import esbuild, { type BuildOptions } from 'esbuild'
import { styles } from '@design-edito/tools/agnostic/misc/logs/styles/index.js'
import { CWD, DIST } from '../_config/index.js'

async function copyShell (): Promise<void> {
  await fs.mkdir(DIST, { recursive: true })
  await fs.copyFile(path.join(CWD, 'src/index.html'), path.join(DIST, 'index.html'))
}

const WATCH = process.env.ESBUILD_WATCH === 'true'

const options: BuildOptions = {
  entryPoints: {
    index: path.join(CWD, 'src/index.tsx'),
    'gate-detector': path.join(CWD, 'src/gate-detector/index.ts')
  },
  outdir: DIST,
  tsconfig: path.join(CWD, 'src/tsconfig.json'),
  format: 'esm',
  platform: 'browser',
  target: ['esnext'],
  bundle: true,
  jsx: 'automatic',
  jsxImportSource: 'preact',
  // `@mxfb/tools`/`@design-edito/tools` components are written against React and run
  // under Preact, as they do in mf-tools' own tests. Same four entries, so they resolve
  // the same way.
  alias: {
    react: 'preact/compat',
    'react-dom/test-utils': 'preact/test-utils',
    'react-dom': 'preact/compat',
    'react/jsx-runtime': 'preact/jsx-runtime'
  },
  sourcemap: true,
  logLevel: 'info'
}

console.log('')
console.log(styles.title(WATCH ? 'Watching the app...' : 'Building the app...'))

if (WATCH) {
  const context = await esbuild.context(options)
  await context.watch()
  await copyShell()
} else {
  await esbuild.build(options)
  await copyShell()
  console.log('')
  console.log(styles.success('App built.'))
  console.log('')
}
