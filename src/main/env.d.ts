// electron-vite exposes MAIN_VITE_* variables from .env to the main process at build time
interface ImportMetaEnv {
  readonly DEV: boolean
  readonly MAIN_VITE_GEMINI_KEY?: string
  readonly MAIN_VITE_AI_PROXY_URL?: string
}
interface ImportMeta {
  readonly env?: ImportMetaEnv
}
