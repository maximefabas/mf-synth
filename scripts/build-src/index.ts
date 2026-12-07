/**
 * Bundles the app into `dist`.
 *
 * esbuild and nothing else: one entry point, ESM out. `ESBUILD_WATCH=true` keeps it
 * running and rebuilding, which is what `npm start` uses while `http-server` serves the
 * same directory.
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
  entryPoints: [path.join(CWD, 'src/index.tsx')],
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
