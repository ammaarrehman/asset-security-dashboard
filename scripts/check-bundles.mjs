#!/usr/bin/env node
// Checks the built outputs (run after `npm run build`):
//  1. The demo build contains no workspace or backend code and no backend address.
//  2. No secret key appears in either build or in any tracked repository file.
//  3. Size budgets hold (docs/v2/TEST_AND_RELEASE_PLAN.md, section 4.5).
import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const dist = path.join(root, 'dist')

// Ceilings: measured after Phase 1 plus ten percent, capped by the plan's limits.
// Phase 1 measurement: demo 106.7 kB JS, 12.1 kB CSS. Phase 2: four fonts, 7.2 kB CSS.
export const budgets = {
  demo: { initialJsGzip: 117 * 1024, cssGzip: 13.3 * 1024, fonts: 4 },
  workspace: { initialJsGzip: 200 * 1024, cssGzip: 15 * 1024, fonts: 4 },
}

// Content that must never be in the public demo bundle.
export const demoForbidden = [
  { name: 'workspace build marker', pattern: /asd-workspace-build/ },
  { name: 'Supabase client or address', pattern: /supabase/i },
  { name: 'Supabase publishable key', pattern: /sb_publishable_[A-Za-z0-9_-]{10,}/ },
]

const testCredentials = /Fictional workspace test passphrase|(?:admin|worker|viewer)-[ab](?:-peer)?@example\.test/i

// Secret formats that must appear nowhere: the Supabase secret key, and a JWT whose payload grants
// the service role. Patterns require a real key body so documentation that names the format passes.
export function findSecrets(text) {
  const found = []
  if (/sb_secret_[A-Za-z0-9_-]{20,}/.test(text)) found.push('Supabase secret key')
  for (const [token] of text.matchAll(/eyJ[A-Za-z0-9_-]{10,}\.(eyJ[A-Za-z0-9_-]{10,})\.[A-Za-z0-9_-]{10,}/g)) {
    try {
      const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8'))
      if (payload?.role === 'service_role') found.push('service-role JWT')
    } catch { /* not a JWT */ }
  }
  return found
}

function files(dir) {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name)
    return statSync(full).isDirectory() ? files(full) : [full]
  })
}

const textFile = (file) => /\.(html|js|css|json|txt|csv|svg|map|md|mjs|ts|tsx|toml|sql|yml|yaml|jsonc)$/.test(file) || path.basename(file).startsWith('_')

/** JS and CSS referenced directly by index.html: what the browser loads before the first render. */
function initialAssets(buildDir) {
  const html = readFileSync(path.join(buildDir, 'index.html'), 'utf8')
  const refs = [...html.matchAll(/(?:src|href)="([^"]+\.(?:js|css))"/g)].map((match) => match[1])
  const local = (ref) => path.join(buildDir, ref.replace(/^\/(asset-security-dashboard\/(demo\/)?)?/, ''))
  const gz = (ref) => gzipSync(readFileSync(local(ref))).length
  return {
    js: refs.filter((ref) => ref.endsWith('.js')).reduce((sum, ref) => sum + gz(ref), 0),
    css: refs.filter((ref) => ref.endsWith('.css')).reduce((sum, ref) => sum + gz(ref), 0),
  }
}

export function checkBuild(name, buildDir = path.join(dist, name)) {
  const problems = []
  if (!existsSync(path.join(buildDir, 'index.html'))) return [`${name}: no build output at ${path.relative(root, buildDir)}`]
  const all = files(buildDir)
  const own = all
  for (const file of own.filter(textFile)) {
    const text = readFileSync(file, 'utf8')
    if (testCredentials.test(text)) problems.push(`${name}: test credentials in ${path.relative(buildDir, file)}`)
    for (const secret of findSecrets(text)) problems.push(`${name}: ${secret} in ${path.relative(buildDir, file)}`)
    if (name === 'demo') for (const { name: label, pattern } of demoForbidden) {
      if (pattern.test(text)) problems.push(`demo: ${label} found in ${path.relative(buildDir, file)}`)
    }
  }
  const { js, css } = initialAssets(buildDir)
  const fonts = own.filter((file) => file.endsWith('.woff2')).length
  const budget = budgets[name]
  if (js > budget.initialJsGzip) problems.push(`${name}: initial JS ${(js / 1024).toFixed(1)} kB gzip exceeds ${(budget.initialJsGzip / 1024).toFixed(1)} kB`)
  if (css > budget.cssGzip) problems.push(`${name}: CSS ${(css / 1024).toFixed(1)} kB gzip exceeds ${(budget.cssGzip / 1024).toFixed(1)} kB`)
  if (fonts > budget.fonts) problems.push(`${name}: ${fonts} font files exceed ${budget.fonts}`)
  console.log(`${name}: initial JS ${(js / 1024).toFixed(1)} kB gzip, CSS ${(css / 1024).toFixed(1)} kB gzip, ${fonts} fonts`)
  return problems
}

export function checkRepository() {
  const tracked = execFileSync('git', ['-C', root, 'ls-files', '-z']).toString().split('\0').filter(Boolean)
  const problems = []
  for (const file of tracked) {
    const full = path.join(root, file)
    if (!existsSync(full) || !textFile(full) || statSync(full).size > 5 * 1024 * 1024) continue
    for (const secret of findSecrets(readFileSync(full, 'utf8'))) problems.push(`repository: ${secret} in ${file}`)
  }
  for (const file of tracked) {
    if (/(^|\/)\.env(\.|$)/.test(file) && !file.endsWith('.env.example')) problems.push(`repository: environment file is tracked: ${file}`)
  }
  return problems
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const buildProblems = process.argv.includes('--beta')
    ? checkBuild('workspace', path.join(dist, 'workspace-beta')) : [...checkBuild('demo'), ...checkBuild('workspace')]
  const problems = [...buildProblems, ...checkRepository()]
  for (const problem of problems) console.error(problem)
  if (!problems.length) console.log('Bundle and secret checks passed.')
  process.exitCode = problems.length ? 1 : 0
}
