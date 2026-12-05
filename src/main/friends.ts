import type { FriendsView, PresenceState } from '../shared/types'
import * as siteAccount from './site-account'

/*
 * Friends from the applelauncher.site forum and who of them is in the launcher or in the game.
 * The launcher reports itself every 2 minutes while it runs; the server forgets it after 5 minutes of silence.
 */

let state: PresenceState = 'online'
let detail = ''
let timer: NodeJS.Timeout | undefined

function report() {
  if (!siteAccount.signedIn()) return
  void siteAccount.api('presence', { state, detail }).catch(() => undefined)
}

/** called at start-up and again right after signing in, so friends see the player at once */
export function startPresence(): void {
  report()
  timer ??= setInterval(report, 2 * 60_000)
}

/** what the game shows to friends: the profile name and the game version, never the server address */
export function setPlaying(what: string | undefined): void {
  state = what ? 'playing' : 'online'
  detail = what ? what.slice(0, 80) : ''
  report()
}

/** the launcher is closing: friends see it at once instead of after 5 minutes */
export async function goOffline(): Promise<void> {
  if (timer) clearInterval(timer)
  timer = undefined
  if (!siteAccount.signedIn()) return
  await Promise.race([siteAccount.api('presence', { state: 'offline' }).catch(() => undefined), new Promise((r) => setTimeout(r, 1500))])
}

export const list = () => siteAccount.api<FriendsView>('friends')
export const add = (nick: string) => siteAccount.api<FriendsView>('friends/add', { nick })
export const accept = (id: number) => siteAccount.api<FriendsView>('friends/accept', { id })
export const remove = (id: number) => siteAccount.api<FriendsView>('friends/remove', { id })
export const hide = (hidden: boolean) => siteAccount.api<FriendsView>('friends/hide', { hidden })
