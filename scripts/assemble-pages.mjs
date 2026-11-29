#!/usr/bin/env node
// Assembles the GitHub Pages site in dist/pages:
//   /asset-security-dashboard/        the frozen v1 capstone (archive/v1), byte-identical to the
//                                     original deployment and the destination of the presentation QR code
//   /asset-security-dashboard/demo/   the v2 public demo (dist/demo)
// A separate notices directory serves the license texts for both versions.
// Pass --v1-only to publish the frozen v1 files and notices during a rollback.
import { copyFileSync, cpSync, existsSync, mkdirSync, rmSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { archiveDir, manifestName, verifyArchive } from './build-v1-archive.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
export const pagesDir = path.join(root, 'dist', 'pages')
export const demoSubdir = 'demo'

export function assemble({ v1Only = false } = {}) {
  const problems = verifyArchive()
  if (problems.length) throw new Error('The v1 archive does not match its manifest:\n' + problems.join('\n'))
  const demo = path.join(root, 'dist', 'demo')
  if (!v1Only && !existsSync(path.join(demo, 'index.html'))) throw new Error('Build the demo first (npm run build:demo).')
  rmSync(pagesDir, { recursive: true, force: true })
  mkdirSync(pagesDir, { recursive: true })
  cpSync(archiveDir, pagesDir, { recursive: true, filter: (source) => path.basename(source) !== manifestName })
  if (existsSync(path.join(pagesDir, demoSubdir))) throw new Error('The v1 archive must not contain a demo/ folder.')
  const noticesDir = path.join(pagesDir, 'notices')
  mkdirSync(noticesDir)
  copyFileSync(path.join(root, 'THIRD-PARTY-NOTICES.txt'), path.join(noticesDir, 'THIRD-PARTY-NOTICES.txt'))
  if (!v1Only) cpSync(demo, path.join(pagesDir, demoSubdir), { recursive: true })
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const v1Only = process.argv.includes('--v1-only')
  assemble({ v1Only })
  console.log(v1Only ? 'Assembled dist/pages: v1 archive and notices.' :
    'Assembled dist/pages: v1 archive at the root, v2 demo under demo/, and notices.')
}
