/** Data the AppleLauncher bot gives the admin panel (see beta-bot/bot.mjs, the local API). */

export interface AdminTier { id: string; name: string; days: number; price: number; stars: number }

export interface AdminOrder {
  id: number
  user: number
  userName: string
  tier: string
  tierName: string
  price?: number
  at: number
  /** new: a request paid some other way, pay: a Stars invoice not paid yet */
  status: 'new' | 'pay' | 'done' | 'rejected'
  code?: string
  paidByStars?: boolean
  paidStars?: number
  paid?: number
  refunded?: number
}

export interface AdminSub {
  id: string
  user: number
  userName?: string
  tier: string
  tierName: string
  issued: number
  expires: number
  revoked?: number
  active: boolean
}

export interface AdminUser {
  id: number
  name: string
  username: string
  joined: number
  seen: number
  notify: 'off' | 'release' | 'beta'
  supporter: boolean
}

export interface AdminOverview {
  users: number
  week: number
  notify: number
  betaNotify: number
  activeSubs: number
  /** stars received and not refunded */
  stars: number
  /** latest orders paid in stars */
  paid: AdminOrder[]
  orders: AdminOrder[]
  tiers: AdminTier[]
  versions: { stable?: string; beta?: string }
  building: boolean
}

export interface AdminUserCard extends AdminUser {
  subs: AdminSub[]
  orders: AdminOrder[]
}
