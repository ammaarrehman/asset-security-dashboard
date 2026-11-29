#!/usr/bin/env node
// Assembles the GitHub Pages site in dist/pages:
//   /asset-security-dashboard/        the frozen v1 capstone (archive/v1), byte-identical to the
//                                     original deployment and the destination of the presentation QR code
//   /asset-security-dashboard/demo/   the v2 public demo (dist/demo)
// The manifest is not published, so the root serves exactly the files it served before v2.
import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { archiveDir, manifestName, verifyArchive } from './build-v1-archive.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
export const pagesDir = path.join(root, 'dist', 'pages')
export const demoSubdir = 'demo'

export function assemble() {
  const problems = verifyArchive()
  if (problems.length) throw new Error('The v1 archive does not match its manifest:\n' + problems.join('\n'))
  const demo = path.join(root, 'dist', 'demo')
  if (!existsSync(path.join(demo, 'index.html'))) throw new Error('Build the demo first (npm run build:demo).')
  rmSync(pagesDir, { recursive: true, force: true })
  mkdirSync(pagesDir, { recursive: true })
  cpSync(archiveDir, pagesDir, { recursive: true, filter: (source) => path.basename(source) !== manifestName })
  if (existsSync(path.join(pagesDir, demoSubdir))) throw new Error('The v1 archive must not contain a demo/ folder.')
  cpSync(demo, path.join(pagesDir, demoSubdir), { recursive: true })
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  assemble()
  console.log('Assembled dist/pages: v1 archive at the root, v2 demo under demo/.')
}
