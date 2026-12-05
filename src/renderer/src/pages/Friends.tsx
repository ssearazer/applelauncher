import { Check, Gamepad2, LogIn, UserPlus, Users, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { Friend, FriendsView, SiteUser } from '../../../shared/types'
import { SiteAvatar, SiteNick } from '../components/SiteUser'
import { api, useApp } from '../state'
import { Button, Empty, Group, IconButton, Input, PageHeader, Row, Toggle, cx } from '../ui'

/** Friends from the applelauncher.site forum: who is in the launcher and who is playing what right now. */
export function Friends() {
  const { t, attempt, go, settings, setSettings, reloadInstances, jobs, launch } = useApp()
  const [signed, setSigned] = useState<boolean | null>(null)
  const [view, setView] = useState<FriendsView>()
  const [nick, setNick] = useState('')
  const [busy, setBusy] = useState(false)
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
    return () => {
      live = false
      clearInterval(timer)
    }
  }, [attempt])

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
                {f.join?.pack && (
                  <Button
                    size="sm"
                    variant="primary"
                    title={t('friends.joinHint', { server: f.join.server })}
                    disabled={joining || (launch.phase !== 'idle' && launch.phase !== 'error')}
                    onClick={async () => {
                      if (await attempt(() => api.friends.join(f.id, f.nick))) void reloadInstances()
                    }}
                  >
                    <LogIn size={13} aria-hidden /> {t('friends.join')}
                  </Button>
                )}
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
        </Group>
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
