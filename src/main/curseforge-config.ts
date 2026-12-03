/*
 * Built-in CurseForge API key: the player is never asked for one.
 * CURSEFORGE_API_KEY in the environment is used only when no key is built in, so a stale variable left on a
 * player's machine cannot override the working built-in key.
 *
 * Anything shipped inside an installed app can be extracted from it. If the launcher is distributed widely,
 * consider routing CurseForge requests through your own proxy, and rotate the key at console.curseforge.com if it leaks.
 */
const BUILT_IN = '$2a$10$sN2sSTxPjYS7JiqOP.DDL.1ZvMQpN2AnVemkJg6DFmC8DzJhm/K0m'
export const CURSEFORGE_API_KEY = BUILT_IN || process.env.CURSEFORGE_API_KEY?.trim() || ''
