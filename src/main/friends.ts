import type { Friend, FriendsView, PresenceState, SiteUser } from '../shared/types'
import * as siteAccount from './site-account'
import { getSettings, readStore, writeJson } from './store'
import { isPublicServer } from '../shared/servers'

/*
 * Friends from the applelauncher.site forum and who of them is in the launcher or in the game.
 * The launcher reports itself every 2 minutes while it runs; the server forgets it after 5 minutes of silence.
 */

let state: PresenceState = 'online'
let detail = ''
let timer: NodeJS.Timeout | undefined
/** what friends need to join: the public server the game is on and the pack's share code */
let server = ''
let pack = ''
/** the join info changed and the server has not got it yet (the regular report does not repeat it: a pack can be big) */
let joinDirty = false

const joinAllowed = () => getSettings().friendsJoin !== 'off'

function report() {
  if (!siteAccount.signedIn()) return
  const send = joinDirty
  const join = state === 'playing' && server && joinAllowed() ? { server, ...(pack ? { pack } : {}) } : null
  void siteAccount.api('presence', { state, detail, ...(send ? { join } : {}) }).then(
    () => {
      if (send) joinDirty = false
    },
    () => undefined
  )
}

/** called at start-up and again right after signing in, so friends see the player at once */
export function startPresence(): void {
  report()
  timer ??= setInterval(report, 2 * 60_000)
}

/**
 * What the game shows to friends: the profile name and the game version. While "let friends join" is on, also the
 * server (only a public one: never a home-network or local address) and the pack, so a friend can join with one button.
 */
export function setPlaying(what: string | undefined, join?: { server?: string; pack?: string }): void {
  state = what ? 'playing' : 'online'
  detail = what ? what.slice(0, 80) : ''
  server = what && join?.server && isPublicServer(join.server) ? join.server : ''
  pack = what ? join?.pack ?? '' : ''
  joinDirty = true
  report()
}

/** the public server the running game is on ('' in single player, the menu or when no game runs) */
export const playingServer = () => (state === 'playing' ? server : '')

/** the pack's share code became ready after the game started */
export function setPack(code: string): void {
  if (state !== 'playing' || pack === code) return
  pack = code
  if (server) {
    joinDirty = true
    report()
  }
}

/** the game joined a server (read from its log) or left for a single-player world (null) */
export function setServer(address: string | null): void {
  if (state !== 'playing') return
  const next = address && isPublicServer(address) ? address : ''
  if (next === server) return
  server = next
  joinDirty = true
  report()
}

/** "let friends join" was switched: send or take back the join info at once */
export function joinSettingChanged(): void {
  joinDirty = true
  report()
}

/** a friend's server and pack, to join them */
export const joinInfo = (id: number) => siteAccount.api<{ server: string; pack: string | null }>('friends/join', { id })

/** the launcher is closing: friends see it at once instead of after 5 minutes */
export async function goOffline(): Promise<void> {
  if (timer) clearInterval(timer)
  timer = undefined
  if (!siteAccount.signedIn()) return
  await Promise.race([siteAccount.api('presence', { state: 'offline' }).catch(() => undefined), new Promise((r) => setTimeout(r, 1500))])
}

/* ---------- friend requests: a notice for each new one, and the count for the sidebar ---------- */

const SEEN_FILE = 'friend-requests.json'
let requestTimer: NodeJS.Timeout | undefined
let onRequests: ((incoming: SiteUser[], fresh: SiteUser[]) => void) | undefined

/* ---------- a notice when a friend comes online or starts a game ---------- */

let lastStates: Map<number, { state: PresenceState; detail: string; server: string }> | undefined
let onFriend: ((f: Friend, what: 'online' | 'playing') => void) | undefined
export const watchFriends = (cb: typeof onFriend) => void (onFriend = cb)
/** the phone's request to set up "play from the phone", carried by the friends list */
let onRemoteInvite: ((inv: { device: string; at: number } | null) => void) | undefined
export const watchRemoteInvite = (cb: typeof onRemoteInvite) => void (onRemoteInvite = cb)

/** compares the friends list with the previous one; the first list after start-up only sets the baseline */
function noteFriends(v: FriendsView): void {
  const next = new Map(v.friends.map((f) => [f.id, { state: f.state, detail: f.detail, server: f.join?.server ?? '' }]))
  const prev = lastStates
  lastStates = next
  if (!prev || !getSettings().friendNotify) return
  for (const f of v.friends) {
    const was = prev.get(f.id)
    if (!was) continue
    if (f.state === 'playing' && (was.state !== 'playing' || (f.join?.server && f.join.server !== was.server))) onFriend?.(f, 'playing')
    else if (f.state === 'online' && was.state === 'offline') onFriend?.(f, 'online')
  }
}

/** compares the requests with the ones already announced; only the new ones get a notice, and only once */
export function noteRequests(v: FriendsView | undefined): void {
  if (!v) return
  noteFriends(v)
  onRemoteInvite?.(v.remoteInvite ?? null)
  const seen = new Set(readStore<number[]>(SEEN_FILE, []))
  const fresh = v.incoming.filter((u) => !seen.has(u.id))
  // only requests still waiting are kept, so an id that comes back after a decline is announced again
  writeJson(SEEN_FILE, v.incoming.map((u) => u.id))
  onRequests?.(v.incoming, fresh)
}

/** checks for new requests now and every minute while signed in */
export function watchRequests(cb: (incoming: SiteUser[], fresh: SiteUser[]) => void): void {
  onRequests = cb
  const check = () => {
    if (!siteAccount.signedIn()) return cb([], [])
    // without a forum nickname there is no friends list: the phone's request is then asked for on its own
    void list().then(noteRequests, () =>
      siteAccount.api<{ invite: { device: string; at: number } | null }>('remote').then((r) => onRemoteInvite?.(r.invite), () => undefined)
    )
  }
  check()
  requestTimer ??= setInterval(check, 60_000)
}

export const list = () => siteAccount.api<FriendsView>('friends')
export const add = (nick: string) => siteAccount.api<FriendsView>('friends/add', { nick })
export const accept = (id: number) => siteAccount.api<FriendsView>('friends/accept', { id })
export const remove = (id: number) => siteAccount.api<FriendsView>('friends/remove', { id })
export const hide = (hidden: boolean) => siteAccount.api<FriendsView>('friends/hide', { hidden })
