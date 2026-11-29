import { execFileSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'

const source = execFileSync('supabase', ['gen', 'types', 'typescript', '--local', '--schema', 'public'], {
  stdio: ['ignore', 'pipe', 'inherit'],
  encoding: 'utf8',
})
if (!/^export type Database = /m.test(source)) {
  throw new Error('Supabase did not return TypeScript definitions for the local workspace database.')
}

const target = new URL('../src/data/supabase/database.types.ts', import.meta.url)
writeFileSync(target, source.replace(/[ \t]+$/gm, '').trim() + '\n')
