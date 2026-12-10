// electron-vite exposes MAIN_VITE_* variables from .env to the main process at build time
interface ImportMetaEnv {
  readonly DEV: boolean
  readonly MAIN_VITE_GEMINI_KEY?: string
  readonly MAIN_VITE_AI_PROXY_URL?: string
  /** id of the Discord application for Rich Presence (public) */
  readonly MAIN_VITE_DISCORD_APP_ID?: string
}
interface ImportMeta {
  readonly env?: ImportMetaEnv
}
