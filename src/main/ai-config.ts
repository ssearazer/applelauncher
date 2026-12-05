/*
 * Credentials and models of the AI assistant: the player is never asked for a key and never sees which model answers.
 *
 * Two ways to give the assistant access, in order of preference:
 *
 * 1. PROXY (use this for anything you publish). MAIN_VITE_AI_PROXY_URL in .env (build time) or APPLELAUNCHER_AI_PROXY in the
 *    environment (run time) is the https base URL of your own server. It receives Gemini's normal
 *    POST /v1beta/models/<model>:generateContent, adds the API key itself and forwards the request. The key then never
 *    leaves your server, and you can rate-limit per player there.
 * 2. DIRECT KEY (development only). MAIN_VITE_GEMINI_KEY in .env is compiled into the app, and GEMINI_API_KEY in the
 *    environment is read at run time. Anything shipped inside an installed app can be extracted from it, and one key has
 *    one shared quota for every player, so `npm run release` refuses to publish a build that has a key inside
 *    (set ALLOW_EMBEDDED_KEY=1 to override on purpose).
 *
 * .env is in .gitignore: public keys get found and revoked within hours.
 */
const devKey = import.meta.env?.DEV ? (process.env.GEMINI_API_KEY?.trim() || import.meta.env.MAIN_VITE_GEMINI_KEY?.trim() || '') : ''
// with nothing set, the assistant goes through applelauncher.site, whose server holds the key (beta-bot/worker aiRelay)
const proxy = process.env.APPLELAUNCHER_AI_PROXY?.trim() || import.meta.env?.MAIN_VITE_AI_PROXY_URL?.trim() || (devKey ? '' : 'https://applelauncher.site/api/ai')
export const AI_PROXY_URL = URL.canParse(proxy) && new URL(proxy).protocol === 'https:' ? proxy : ''
export const AI_API_KEY = AI_PROXY_URL ? '' : devKey

/**
 * Models in order of preference. The next one is used when a model is rate-limited, out of quota (quotas are per
 * model), retired or answers badly. Re-run test-gemini.mjs from time to time to see which ids are still served.
 */
export const AI_MODELS = ['gemini-2.5-flash', 'gemini-2.5-flash-lite']
