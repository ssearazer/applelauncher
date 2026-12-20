// 2.1 "Server in one click": the owner of a server makes a link (applelauncher.site/join/<code>). A player who opens it
// gets the server added, the right pack from the marketplace (or the right game version) installed, and the game started.
import * as siteAccount from './site-account'

export interface InviteInfo {
  code: string
  name: string
  address: string
  about: string
  author: { id: number; nick: string | null }
  pack: { id: number; title: string; minecraft: string; loader: string; mods: number } | null
  minecraft: string | null
}
export interface MyInvite { code: string; name: string; address: string; pack: number | null; mc: string; opens: number; created: number }

const CODE = /^[a-z0-9]{6,10}$/
export const validCode = (c: string) => CODE.test(c)
export const link = (code: string) => `${siteAccount.SITE}/join/${code}`

export function info(code: string, count = true): Promise<InviteInfo> {
  if (!CODE.test(code)) throw new Error('Неверная ссылка-приглашение')
  return siteAccount.api<InviteInfo>(`invite?c=${code}${count ? '' : '&count=0'}`, undefined, false)
}
export const create = (input: { name: string; address: string; pack?: number; minecraft?: string; about?: string }) =>
  siteAccount.api<{ code: string }>('invite/create', input)
export const mine = () => siteAccount.api<{ items: MyInvite[] }>('invite/mine')
export const remove = (code: string) => siteAccount.api<{ ok: true }>('invite/remove', { code })

/** applelauncher://join/<code> from the site's "Play" button (Windows passes it on the command line) */
export function codeFromArgv(argv: string[]): string | undefined {
  for (const a of argv) {
    const m = /^applelauncher:\/\/join\/([a-z0-9]{6,10})\/?$/i.exec(a.trim())
    if (m) return m[1].toLowerCase()
  }
  return undefined
}
