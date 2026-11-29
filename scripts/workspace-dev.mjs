import { execFileSync, spawn } from 'node:child_process'

try {
  const { API_URL, PUBLISHABLE_KEY } = JSON.parse(execFileSync('supabase', ['status', '-o', 'json'], {
    stdio: ['ignore', 'pipe', 'pipe'],
    encoding: 'utf8',
  }))
  if (API_URL !== 'http://127.0.0.1:55421' || !/^sb_publishable_[\w-]+$/.test(PUBLISHABLE_KEY ?? '')) {
    throw new Error('Local API unavailable')
  }
  const child = spawn('npm', ['run', 'dev:workspace', '--', '--host', '127.0.0.1', '--port', '5173', '--strictPort'], {
    stdio: 'inherit',
    env: { ...process.env, VITE_WORKSPACE_API_URL: API_URL, VITE_WORKSPACE_PUBLISHABLE_KEY: PUBLISHABLE_KEY },
  })
  child.on('exit', (code) => { process.exitCode = code ?? 1 })
} catch {
  process.stderr.write('Start the local stack with npm run db:start and check the Docker socket.\n')
  process.exitCode = 1
}
