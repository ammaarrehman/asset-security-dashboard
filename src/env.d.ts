/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Set by vite.config.ts from the build mode. Never read from the environment. */
  readonly VITE_APP_MODE: 'demo' | 'workspace'
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}

interface ImportMetaEnv {
  readonly VITE_WORKSPACE_TURNSTILE_SITEKEY?: string
  readonly VITE_WORKSPACE_API_URL?: string
  readonly VITE_WORKSPACE_PUBLISHABLE_KEY?: string
  readonly WORKSPACE_TARGET: 'local' | 'beta'
}

interface Window {
  takeWorkspaceMailToken?: () => string
}
