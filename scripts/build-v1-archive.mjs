#!/usr/bin/env node
// Frozen archive of the v1 Cyber Ready Clinic capstone build. It is served at the original address,
// https://ammaarrehman.github.io/asset-security-dashboard/, which the presentation's QR code encodes.
// The files are byte-identical to the deployment verified live on 2026-11-16.
//
// The archive in archive/v1/ is committed bytes. It is never rebuilt on deploy and never edited by hand.
// scripts/assemble-pages.mjs places it at the site root and the v2 demo under demo/.
//
//   node scripts/build-v1-archive.mjs            verify archive/v1/ against MANIFEST.json (fast, no network)
//   node scripts/build-v1-archive.mjs --rebuild  rebuild from the source commit in a temporary folder and
//                                                compare with the manifest (proves reproducibility)
//   node scripts/build-v1-archive.mjs --write    rebuild and replace archive/v1/ and its manifest (owner only)
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const sourceCommit = '6ef0136d516979e10841fcbee30ae655b951bbba'
export const sourceTag = 'v1.0.0'
export const basePath = '/asset-security-dashboard/'
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
export const archiveDir = path.join(root, 'archive', 'v1')
export const manifestName = 'MANIFEST.json'

function listFiles(dir, prefix = '') {
  return readdirSync(dir).sort().flatMap((name) => {
    const full = path.join(dir, name)
    const rel = prefix ? `${prefix}/${name}` : name
    return statSync(full).isDirectory() ? listFiles(full, rel) : [rel]
  })
}

export function hashTree(dir) {
  return Object.fromEntries(listFiles(dir).filter((file) => file !== manifestName).map((file) =>
    [file, createHash('sha256').update(readFileSync(path.join(dir, file))).digest('hex')]))
}

export function readManifest(dir = archiveDir) {
  return JSON.parse(readFileSync(path.join(dir, manifestName), 'utf8'))
}

/** Differences between the files on disk and the manifest. Empty means the archive is intact. */
export function verifyArchive(dir = archiveDir) {
  const manifest = readManifest(dir)
  const actual = hashTree(dir)
  const problems = []
  for (const [file, hash] of Object.entries(manifest.files)) {
    if (!(file in actual)) problems.push(`missing: ${file}`)
    else if (actual[file] !== hash) problems.push(`changed: ${file}`)
  }
  for (const file of Object.keys(actual)) if (!(file in manifest.files)) problems.push(`unexpected: ${file}`)
  if (manifest.sourceCommit !== sourceCommit) problems.push('manifest source commit differs from the script')
  if (manifest.basePath !== basePath) problems.push('manifest base path differs from the script')
  return problems
}

function rebuild() {
  const work = mkdtempSync(path.join(tmpdir(), 'v1-archive-'))
  const source = path.join(work, 'source')
  const out = path.join(work, 'out')
  execFileSync('mkdir', ['-p', source])
  // The whole tree, not a subset: Tailwind v4 scans project files for class names, so a partial
  // tree could change the generated CSS.
  const tarball = path.join(work, 'source.tar')
  execFileSync('git', ['-C', root, 'archive', '-o', tarball, sourceCommit])
  execFileSync('tar', ['-x', '-f', tarball, '-C', source])
  execFileSync('npm', ['ci', '--no-audit', '--no-fund', '--loglevel=error'], { cwd: source, stdio: 'inherit' })
  execFileSync('npx', ['vite', 'build', '--base', basePath, '--outDir', out, '--emptyOutDir'], { cwd: source, stdio: 'inherit' })
  return { work, out }
}

function tagCommit() {
  try {
    return execFileSync('git', ['-C', root, 'rev-parse', '--verify', '--quiet', `${sourceTag}^{commit}`]).toString().trim()
  } catch {
    return null
  }
}

function main(argv) {
  const tag = tagCommit()
  if (tag && tag !== sourceCommit) {
    console.error(`${sourceTag} points at ${tag}, but the archive was built from ${sourceCommit}.`)
    return 1
  }
  if (argv.includes('--rebuild') || argv.includes('--write')) {
    const { work, out } = rebuild()
    try {
      const built = hashTree(out)
      if (argv.includes('--write')) {
        rmSync(archiveDir, { recursive: true, force: true })
        cpSync(out, archiveDir, { recursive: true })
        writeFileSync(path.join(archiveDir, manifestName), JSON.stringify({
          description: 'Frozen build of the v1 Cyber Ready Clinic capstone app. Do not edit or rebuild on deploy.',
          sourceCommit, sourceTag, basePath,
          command: `git archive ${sourceCommit} | tar -x; npm ci; npx vite build --base ${basePath}`,
          node: process.version,
          files: built,
        }, null, 2) + '\n')
        console.log(`Wrote ${Object.keys(built).length} files to archive/v1/.`)
      } else {
        const expected = readManifest().files
        const same = JSON.stringify(built) === JSON.stringify(expected)
        console.log(same ? 'Rebuild matches the manifest byte for byte.' : 'Rebuild differs from the manifest.')
        if (!same) return 1
      }
    } finally {
      rmSync(work, { recursive: true, force: true })
    }
  }
  if (!existsSync(path.join(archiveDir, manifestName))) {
    console.error('archive/v1/MANIFEST.json is missing.')
    return 1
  }
  const problems = verifyArchive()
  for (const problem of problems) console.error(problem)
  if (!problems.length) console.log(`archive/v1/ matches its manifest (${Object.keys(readManifest().files).length} files).`)
  return problems.length ? 1 : 0
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2))
}
