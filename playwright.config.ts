import { defineConfig, devices } from '@playwright/test'

// End-to-end tests run against the built outputs (`npm run build` first). The demo is served
// in-process by a route handler, so no server, network, or deployment is involved.
export default defineConfig({
  testDir: 'e2e',
  outputDir: 'test-results',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }]] : 'list',
  use: {
    ...devices['Desktop Chrome'],
    viewport: { width: 1440, height: 900 },
    acceptDownloads: true,
    actionTimeout: 7000,
  },
  webServer: process.env.WORKSPACE_BROWSER ? {
    command: 'npm run dev:workspace -- --host 127.0.0.1 --port 5173 --strictPort',
    url: 'http://127.0.0.1:5173',
    reuseExistingServer: false,
  } : undefined,
  projects: [{ name: 'chromium' }, ...(process.env.TEST_WEBKIT ? [{ name: 'webkit', use: { browserName: 'webkit' as const } }] : [])],
})
