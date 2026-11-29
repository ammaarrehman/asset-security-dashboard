import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'
import { loadEnv } from 'vite'
import { brand } from './src/brand/brand'
import { parseWorkspaceConfig, workspaceHeaders } from './src/data/supabase/config'

// One codebase, two builds. `vite build --mode workspace` builds the authenticated workspace;
// every other mode (development, test, demo) builds the public demo.
export default defineConfig(({ command, mode }) => {
  const beta = mode === 'beta'
  const app = beta || mode === 'workspace' ? 'workspace' : 'demo'
  const description = 'A shared record of devices, the security controls people have recorded for them, and the follow-up work on each.' +
    (app === 'demo' ? ' Fictional demo data.' : '')
  const env = beta ? loadEnv(mode, '.') : {}
  const config = beta ? parseWorkspaceConfig('beta', env.VITE_WORKSPACE_API_URL, env.VITE_WORKSPACE_PUBLISHABLE_KEY) : null
  if (beta && env.VITE_WORKSPACE_TURNSTILE_SITEKEY && !/^[\w-]{16,100}$/.test(env.VITE_WORKSPACE_TURNSTILE_SITEKEY)) {
    throw new Error('Beta build requires a valid public Turnstile sitekey when CAPTCHA is selected.')
  }
  if (beta && (command !== 'build' || !config)) throw new Error('Beta build requires one hosted Supabase project URL and its publishable key.')
  return {
    // The original address keeps the frozen v1 capstone; the v2 demo lives under demo/.
    base: app === 'demo' ? '/asset-security-dashboard/demo/' : '/',
    // The demo ships the sample CSV; the workspace origin ships its own files.
    publicDir: app === 'demo' ? 'public' : 'public-workspace',
    define: { 'import.meta.env.VITE_APP_MODE': JSON.stringify(app), 'import.meta.env.WORKSPACE_TARGET': JSON.stringify(beta ? 'beta' : 'local') },
    build: { outDir: beta ? 'dist/workspace-beta' : `dist/${app}`, emptyOutDir: true },
    plugins: [react(), {
      name: 'product-title',
      transformIndexHtml: { order: 'pre', handler: (html) => html.replace('%PRODUCT_NAME%', brand.name).replace('%PRODUCT_DESCRIPTION%', description) },
    }, app === 'workspace' && {
      name: 'workspace-auth-url',
      transformIndexHtml: () => [
        { tag: 'meta', attrs: { name: 'referrer', content: 'no-referrer' }, injectTo: 'head-prepend' },
        { tag: 'script', attrs: { src: '/auth-url.js' }, injectTo: 'head-prepend' },
      ],
    }, config && {
      name: 'workspace-beta-headers',
      generateBundle() { this.emitFile({ type: 'asset', fileName: '_headers', source: workspaceHeaders(config.url, !!env.VITE_WORKSPACE_TURNSTILE_SITEKEY) }) },
    }, {
      name: 'demo-connect-policy',
      transformIndexHtml: () => app === 'demo' && command === 'build' ? [{
        tag: 'meta',
        attrs: { 'http-equiv': 'Content-Security-Policy', content: "connect-src 'none'" },
        injectTo: 'head-prepend',
      }] : [],
    }],
    // Unit and local-store tests only. Browser tests in e2e/ run under Playwright.
    test: { include: ['src/**/*.test.ts', 'scripts/**/*.test.mjs', 'docs/presentation/source/**/*.test.mjs'] },
  }
})
