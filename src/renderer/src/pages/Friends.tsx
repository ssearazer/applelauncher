import { Check, Gamepad2, Globe, LogIn, MessageCircle, UserPlus, Users, X } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import type { Friend, FriendsView, SiteUser } from '../../../shared/types'
import { Chats } from '../components/Chats'
import { SiteAvatar, SiteNick } from '../components/SiteUser'
import { api, useApp } from '../state'
import { Button, Empty, Group, IconButton, Input, PageHeader, Row, Segmented, Toggle, cx } from '../ui'

/** Friends from the applelauncher.site forum: who is in the launcher and who is playing what right now. */
export function Friends() {
  const { t, attempt, toast, go, settings, setSettings, reloadInstances, jobs, launch } = useApp()
  const [signed, setSigned] = useState<boolean | null>(null)
  const [view, setView] = useState<FriendsView>()
  const [nick, setNick] = useState('')
  const [busy, setBusy] = useState(false)
  const [tab, setTab] = useState<'friends' | 'chats'>('friends')
  // Rich Presence needs a Discord application id built in; without one the switch would do nothing
  const [discord, setDiscord] = useState(false)
  useEffect(() => { void api.app.discordAvailable().then(setDiscord, () => setDiscord(false)) }, [])
  const [openChat, setOpenChat] = useState<number>()
  const opened = useCallback(() => setOpenChat(undefined), [])
  const [unread, setUnread] = useState(0)
  const en = settings.language === 'en'
  const joining = !!jobs.join && !jobs.join.done

  useEffect(() => {
    let live = true
    const load = () => api.friends.list().then((v) => live && setView(v), () => undefined)
    void api.account.get().then((a) => {
      if (!live) return
      setSigned(!!a)
      if (a) void attempt(() => api.friends.list()).then((v) => live && v && setView(v))
    })
    // statuses change while the page is open
    const timer = setInterval(load, 30_000)
    const off = api.chat.onOpen((id) => {
      setTab('chats')
      setOpenChat(id)
    })
    const countUnread = () => api.chat.list().then((c) => live && setUnread(c.reduce((n, x) => n + x.unread, 0)), () => undefined)
    void countUnread()
    const offChanged = api.chat.onChanged(() => void countUnread())
    return () => {
      live = false
      clearInterval(timer)
      off()
      offChanged()
    }
  }, [attempt])
  const chatWith = async (friend: number) => {
    const c = await attempt(() => api.chat.open(friend))
    if (!c) return
    setTab('chats')
    setOpenChat(c.id)
  }

  // a message in the one-to-one chat; the friend's launcher shows it with an "Open world" button
  const askWorld = async (f: Friend) => {
    setBusy(true)
    const sent = await attempt(async () => api.chat.ask((await api.chat.open(f.id)).id))
    setBusy(false)
    if (sent) toast(t('world.askSent', { nick: f.nick }))
  }

  const run = async (fn: () => Promise<FriendsView>) => {
    setBusy(true)
    const v = await attempt(fn)
    setBusy(false)
    if (v) setView(v)
    return !!v
  }

  if (signed === false)
    return (
      <div>
        <PageHeader title={t('friends.title')} />
        <Empty icon={<Users size={20} />} title={t('friends.signIn')} text={t('friends.signInText')} action={<Button variant="primary" onClick={() => {
            sessionStorage.setItem('settings:section', 'site')
            go('settings')
          }}>{t('friends.toAccount')}</Button>} />
      </div>
    )

  const seen = (f: Friend) => {
    if (f.state === 'playing') return f.detail ? t('friends.playingWhat', { what: f.detail }) : t('friends.playing')
    if (f.state === 'online') return t('friends.online')
    if (!f.seen) return t('friends.offline')
    return t('friends.seen', { when: new Date(f.seen).toLocaleString(en ? 'en-GB' : 'ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) })
  }

  return (
    <div>
      <PageHeader title={t('friends.title')} subtitle={t('friends.subtitle')} />
      <div className="mb-4">
        <Segmented
          label={t('friends.title')}
          value={tab}
          onChange={setTab}
          options={[
            { value: 'friends', label: view ? t('friends.tabFriends', { n: view.friends.length }) : t('friends.title') },
            { value: 'chats', label: unread ? t('chat.tabN', { n: unread }) : t('chat.title') }
          ]}
        />
      </div>
      {tab === 'chats' ? (
        <Chats friends={view?.friends ?? []} openChat={openChat} onOpened={opened} />
      ) : (
      <>
      <form
        className="mb-5 flex gap-2"
        onSubmit={async (e) => {
          e.preventDefault()
          if (nick.trim() && !busy && (await run(() => api.friends.add(nick.trim())))) setNick('')
        }}
      >
        <Input className="max-w-xs" placeholder={t('friends.nick')} aria-label={t('friends.nick')} maxLength={20} value={nick} onChange={(e) => setNick(e.target.value)} />
        <Button type="submit" variant="primary" disabled={busy || !nick.trim()}>
          <UserPlus size={14} aria-hidden /> {t('friends.add')}
        </Button>
      </form>

      {view && view.incoming.length > 0 && (
        <Group title={t('friends.incoming')}>
          {view.incoming.map((u) => (
            <Person key={u.id} user={u} sub={t('friends.wants')}>
              <Button size="sm" variant="primary" disabled={busy} onClick={() => void run(() => api.friends.accept(u.id))}>
                <Check size={13} aria-hidden /> {t('friends.accept')}
              </Button>
              <IconButton label={t('friends.decline')} disabled={busy} onClick={() => void run(() => api.friends.remove(u.id))}>
                <X size={14} />
              </IconButton>
            </Person>
          ))}
        </Group>
      )}

      {view && !view.friends.length && !view.incoming.length && !view.outgoing.length ? (
        <Empty icon={<Users size={20} />} title={t('friends.empty')} text={t('friends.emptyText')} />
      ) : (
        view && view.friends.length > 0 && (
          <Group title={t('friends.list', { n: view.friends.length })}>
            {view.friends.map((f) => (
              <Person key={f.id} user={f} state={f.state} sub={seen(f)} server={f.join?.server}>
                {/* shown whenever the friend is in game: when there is nothing to join yet, the button says why instead of hiding */}
                {/* playing, but nothing to join: ask them to open their world (e4mc) */}
                {!f.join?.server && f.state === 'playing' && (
                  <Button size="sm" variant="secondary" title={t('world.askHint', { nick: f.nick })} disabled={busy} onClick={() => void askWorld(f)}>
                    <Globe size={13} aria-hidden /> {t('world.ask')}
                  </Button>
                )}
                {f.join?.server && (
                  <Button
                    size="sm"
                    variant={f.join?.pack ? 'primary' : 'secondary'}
                    title={f.join?.server ? t('friends.joinHint', { server: f.join.server }) : t('friends.joinNoServer', { nick: f.nick })}
                    disabled={joining || (launch.phase !== 'idle' && launch.phase !== 'error')}
                    onClick={async () => {
                      if (!f.join?.server) return toast(t('friends.joinNoServer', { nick: f.nick }))
                      if (!f.join.pack) return toast(t('friends.joinNoPack', { nick: f.nick }))
                      if (await attempt(() => api.friends.join(f.id, f.nick))) void reloadInstances()
                    }}
                  >
                    <LogIn size={13} aria-hidden /> {t('friends.join')}
                  </Button>
                )}
                <span className="relative">
                  <IconButton label={t('friends.chat', { nick: f.nick })} onClick={() => void chatWith(f.id)}>
                    <MessageCircle size={15} />
                  </IconButton>
                  {!!f.unread && (
                    <span className="pointer-events-none absolute -top-1 -right-1 grid h-4 min-w-4 place-items-center rounded-full bg-[#ff3b30] px-1 text-[10px] font-semibold text-white" aria-label={t('friends.unread', { n: f.unread })}>
                      {f.unread > 99 ? '99+' : f.unread}
                    </span>
                  )}
                </span>
                <IconButton label={t('friends.remove')} disabled={busy} onClick={() => void run(() => api.friends.remove(f.id))}>
                  <X size={14} />
                </IconButton>
              </Person>
            ))}
          </Group>
        )
      )}

      {view && view.outgoing.length > 0 && (
        <Group title={t('friends.outgoing')}>
          {view.outgoing.map((u) => (
            <Person key={u.id} user={u} sub={t('friends.waiting')}>
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => void run(() => api.friends.remove(u.id))}>{t('friends.cancel')}</Button>
            </Person>
          ))}
        </Group>
      )}

      {view && (
        <Group>
          <Row label={t('friends.hide')} hint={t('friends.hideHint')}>
            <Toggle label={t('friends.hide')} checked={view.hidden} disabled={busy} onChange={(v) => void run(() => api.friends.hide(v))} />
          </Row>
          <Row label={t('friends.allowJoin')} hint={t('friends.allowJoinHint')}>
            <Toggle label={t('friends.allowJoin')} checked={settings.friendsJoin !== 'off'} disabled={view.hidden} onChange={(v) => void setSettings({ friendsJoin: v ? 'on' : 'off' })} />
          </Row>
          <Row label={t('friends.notify')} hint={t('friends.notifyHint')}>
            <Toggle label={t('friends.notify')} checked={settings.friendNotify} onChange={(v) => void setSettings({ friendNotify: v })} />
          </Row>
          <Row label={t('friends.phone')} hint={t('friends.phoneHint')}>
            <Toggle label={t('friends.phone')} checked={settings.phoneNotify} onChange={(v) => void setSettings({ phoneNotify: v })} />
          </Row>
          {discord && (
            <Row label={t('friends.discord')} hint={t('friends.discordHint')}>
              <Toggle label={t('friends.discord')} checked={settings.discordRpc} onChange={(v) => void setSettings({ discordRpc: v })} />
            </Row>
          )}
        </Group>
      )}
      </>
      )}
    </div>
  )
}

function Person({ user, sub, state, server, children }: { user: SiteUser; sub: string; state?: Friend['state']; server?: string; children?: React.ReactNode }) {
  const { t } = useApp()
  return (
    <div className="flex items-center gap-3 border-b border-line px-4 py-2.5 last:border-b-0">
      <span className="relative">
        <SiteAvatar user={user} size={34} />
        {state && (
          <span
            aria-label={t(`friends.${state}`)}
            className={cx('absolute -right-0.5 -bottom-0.5 size-3 rounded-full border-2 border-[var(--bg)]', state === 'playing' ? 'bg-[#34c759]' : state === 'online' ? 'bg-[#0a84ff]' : 'bg-[#8e8e93]')}
          />
        )}
      </span>
      <div className="min-w-0 flex-1">
        <SiteNick user={user} className="block truncate text-[14px] font-medium" />
        <span className={cx('flex items-center gap-1 truncate text-[12px]', state === 'playing' ? 'text-fg' : 'text-muted')}>
          {state === 'playing' && <Gamepad2 size={12} aria-hidden />}
          {sub}
          {server && <span className="truncate text-muted">· {server}</span>}
        </span>
      </div>
      <div className="flex shrink-0 items-center gap-1.5">{children}</div>
    </div>
  )
}
