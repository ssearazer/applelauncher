// The applelauncher.site forum inside the launcher: sections, topics, posts, replies and new topics.
// Entering needs a site account, or a licensed Microsoft account that signs in for it (offline names do not count).
import { ChevronLeft, ChevronRight, Lock, LogIn, MessageSquare, MessagesSquare, Pin, Plus, Send, Sparkles, CheckCircle2 } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import type { ForumAuthor, ForumSection, ForumTopic, ForumTopicView, OwnProfile, SiteAccount } from '../../../shared/types'
import { Markdown } from '../components/Markdown'
import { SiteAvatar, SiteNick } from '../components/SiteUser'
import { openUser, takeTopic } from '../components/people'
import { api, useApp } from '../state'
import { Button, Empty, Modal, PageHeader, Select, Skeleton, cx } from '../ui'
import { EditProfile } from './Profile'

type View = { kind: 'home' } | { kind: 'section'; id: string; page: number } | { kind: 'topic'; id: number; page: number | 'last'; from?: string }

function Who({ a, size = 22 }: { a: ForumAuthor; size?: number }) {
  const { go } = useApp()
  if (!a.nick) return <span className="text-muted">—</span>
  return (
    <button type="button" onClick={(e) => { e.stopPropagation(); openUser(a.id); go('profile') }} className="inline-flex min-w-0 items-center gap-1.5 rounded-[6px] hover:underline">
      <SiteAvatar user={{ id: a.id, nick: a.nick, avatar: a.avatar ?? 0, frame: a.frame }} size={size} />
      <SiteNick user={{ nick: a.nick, color: a.color }} className="truncate font-medium" />
    </button>
  )
}

function Pager({ page, pages, onPage }: { page: number; pages: number; onPage: (p: number) => void }) {
  const { t } = useApp()
  if (pages < 2) return null
  return (
    <div className="flex items-center justify-center gap-2 text-[13px]">
      <Button size="sm" disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label={t('forum.prev')}><ChevronLeft size={14} /></Button>
      <span className="tabular-nums text-muted">{page} / {pages}</span>
      <Button size="sm" disabled={page >= pages} onClick={() => onPage(page + 1)} aria-label={t('forum.next')}><ChevronRight size={14} /></Button>
    </div>
  )
}

/** Signing in before the forum: a site account, or the licensed Microsoft account from the launcher. */
function Gate({ onIn }: { onIn: () => void }) {
  const { t, accounts, go, attempt } = useApp()
  const [busy, setBusy] = useState(false)
  const licensed = accounts.some((a) => !a.offline)
  const ms = async () => {
    setBusy(true)
    const r = await attempt(() => api.account.msLogin())
    setBusy(false)
    if (r) { window.dispatchEvent(new Event('al-site-account')); onIn() }
  }
  return (
    <section className="mx-auto mt-6 flex max-w-[520px] flex-col items-center gap-3 rounded-[24px] border border-line bg-card p-8 text-center">
      <span className="grid size-14 place-items-center rounded-[16px] bg-accent/15 text-accent"><MessagesSquare size={26} /></span>
      <h2 className="text-[20px] font-semibold">{t('forum.gateTitle')}</h2>
      <p className="text-[13px] text-muted">{t('forum.gateText')}</p>
      <div className="mt-2 flex w-full flex-col gap-2">
        <Button variant="primary" onClick={() => go('settings')}><LogIn size={14} /> {t('forum.siteLogin')}</Button>
        <Button disabled={!licensed || busy} onClick={() => void ms()}>{t('forum.msLogin')}</Button>
        {!licensed && <p className="text-[12px] text-muted">{t('forum.msNeed')}</p>}
      </div>
    </section>
  )
}

function NewTopic({ sections, section, me, open, onClose, onMade }: { sections: ForumSection[]; section?: string; me: OwnProfile; open: boolean; onClose: () => void; onMade: (id: number) => void }) {
  const { t, attempt } = useApp()
  const can = sections.filter((s) => s.open && (!s.adminOnly || me.mod))
  const [sec, setSec] = useState(section ?? can[0]?.id ?? 'qa')
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => { if (open) { setSec(section && can.some((s) => s.id === section) ? section : can.find((s) => s.id === 'qa')?.id ?? can[0]?.id ?? 'qa'); setTitle(''); setBody('') } }, [open]) // eslint-disable-line react-hooks/exhaustive-deps
  const go = async () => {
    setBusy(true)
    const r = await attempt(() => api.forum.create(sec, title.trim(), body.trim()))
    setBusy(false)
    if (r) onMade(r.id)
  }
  const field = 'w-full rounded-[10px] border border-line bg-card px-3 py-2 text-[13px] outline-none transition-colors focus:border-accent/60'
  return (
    <Modal open={open} onClose={() => !busy && onClose()} title={t('forum.newTopic')} width={600}
      footer={<><Button onClick={onClose} disabled={busy}>{t('common.cancel')}</Button><Button variant="primary" disabled={busy || title.trim().length < 4 || body.trim().length < 2} onClick={() => void go()}><Send size={13} /> {t('forum.publish')}</Button></>}>
      <div className="flex flex-col gap-3">
        <Select label={t('forum.section')} value={sec} onChange={setSec} options={can.map((s) => ({ value: s.id, label: t(`forum.s.${s.id}` as 'forum.s.qa') }))} />
        <input className={field} value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} placeholder={t('forum.titlePh')} aria-label={t('forum.titlePh')} />
        <textarea className={cx(field, 'min-h-[180px] resize-y')} value={body} maxLength={10_000} onChange={(e) => setBody(e.target.value)} placeholder={t('forum.bodyPh')} aria-label={t('forum.bodyPh')} />
      </div>
    </Modal>
  )
}

export function Forum() {
  const { t, settings } = useApp()
  const lang = settings.language === 'en' ? 'en' : 'ru'
  const [acc, setAcc] = useState<SiteAccount | null>()
  const [home, setHome] = useState<Awaited<ReturnType<typeof api.forum.home>>>()
  const [view, setView] = useState<View>(() => { const id = takeTopic(); return id ? { kind: 'topic', id, page: 1 } : { kind: 'home' } })
  const [topics, setTopics] = useState<{ page: number; pages: number; topics: ForumTopic[] }>()
  const [topic, setTopic] = useState<ForumTopicView>()
  const [reply, setReply] = useState('')
  const [sending, setSending] = useState(false)
  const [making, setMaking] = useState(false)
  const [naming, setNaming] = useState(false)
  const [error, setError] = useState<string>()
  const when = (ms: number) => new Date(ms).toLocaleString(lang, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

  const loadAcc = useCallback(() => void api.account.get().then((a) => setAcc(a ?? null), () => setAcc(null)), [])
  useEffect(() => {
    loadAcc()
    const onTopic = () => { const id = takeTopic(); if (id) setView({ kind: 'topic', id, page: 1 }) }
    window.addEventListener('al-open-topic', onTopic)
    window.addEventListener('al-site-account', loadAcc)
    return () => { window.removeEventListener('al-open-topic', onTopic); window.removeEventListener('al-site-account', loadAcc) }
  }, [loadAcc])
  const loadHome = useCallback(() => void api.forum.home().then(setHome, (e: Error) => setError(e.message)), [])
  useEffect(() => { if (acc) loadHome() }, [acc, loadHome])
  useEffect(() => {
    if (!acc) return
    setError(undefined)
    if (view.kind === 'section') { setTopics(undefined); void api.forum.section(view.id, view.page).then(setTopics, (e: Error) => setError(e.message)) }
    if (view.kind === 'topic') { setTopic(undefined); void api.forum.topic(view.id, view.page).then(setTopic, (e: Error) => setError(e.message)) }
  }, [acc, view])

  const send = async () => {
    if (view.kind !== 'topic' || reply.trim().length < 2) return
    setSending(true)
    try {
      await api.forum.reply(view.id, reply.trim())
      setReply('')
      setTopic(await api.forum.topic(view.id, 'last'))
    } catch (e) { setError((e as Error).message) } finally { setSending(false) }
  }

  if (acc === undefined) return <Skeleton className="h-[300px] rounded-[24px]" />
  if (acc === null) return <div><PageHeader title={t('nav.forum')} subtitle={t('forum.subtitle')} /><Gate onIn={loadAcc} /></div>
  const me = home?.me ?? null
  const sections = home?.sections ?? []
  const back = view.kind === 'topic' ? (view.from ? { kind: 'section' as const, id: view.from, page: 1 } : { kind: 'home' as const }) : { kind: 'home' as const }
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t('nav.forum')} subtitle={t('forum.subtitle')}>
        {me?.nick && <Button variant="primary" onClick={() => setMaking(true)}><Plus size={14} /> {t('forum.newTopic')}</Button>}
      </PageHeader>
      {me && !me.nick && (
        <div className="flex flex-wrap items-center gap-3 rounded-[14px] border border-accent/50 bg-accent/10 p-3 text-[13px]">
          <Sparkles size={16} className="text-accent" />
          <span className="flex-1">{t('forum.needNick')}</span>
          <Button size="sm" variant="primary" onClick={() => setNaming(true)}>{t('forum.pickNick')}</Button>
        </div>
      )}
      {view.kind !== 'home' && <button type="button" onClick={() => setView(back)} className="-mb-1 flex w-fit items-center gap-1 rounded-[8px] px-1.5 py-1 text-[13px] text-muted hover:text-fg"><ChevronLeft size={15} /> {t('common.back')}</button>}
      {error && <p role="alert" className="rounded-[12px] border border-[#ff453a]/40 bg-[#ff453a]/10 p-3 text-[13px] text-[#ff6961]">{error}</p>}

      {view.kind === 'home' && (!home ? <Skeleton className="h-[300px] rounded-[20px]" /> : (
        <div className="grid gap-4 min-[1100px]:grid-cols-[1fr_300px]">
          <div className="flex flex-col gap-2">
            {sections.map((s) => (
              <button key={s.id} type="button" disabled={!s.open} onClick={() => setView({ kind: 'section', id: s.id, page: 1 })}
                className="forum-row flex items-center gap-4 rounded-[18px] border border-line bg-card p-4 text-left transition-[background-color,transform] hover:bg-hover active:scale-[0.995] disabled:opacity-60">
                <span className="grid size-10 shrink-0 place-items-center rounded-[12px] bg-accent/15 text-accent">{s.open ? <MessageSquare size={18} /> : <Lock size={18} />}</span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[14.5px] font-semibold">{t(`forum.s.${s.id}` as 'forum.s.qa')}</span>
                  <span className="block truncate text-[12px] text-muted">{s.lastTopic ? `${s.lastTopic.title} · ${when(s.lastTopic.at)}` : s.open ? t(`forum.d.${s.id}` as 'forum.d.qa') : t('forum.supOnly')}</span>
                </span>
                <span className="shrink-0 text-right text-[12px] text-muted tabular-nums">{t('forum.topicsN', { n: s.topics })}<br />{t('forum.postsN', { n: s.posts })}</span>
              </button>
            ))}
          </div>
          <aside className="flex flex-col gap-1 self-start rounded-[18px] border border-line bg-card p-3">
            <h3 className="px-1 pb-1 text-[13px] font-semibold">{t('forum.recent')}</h3>
            {home.recent.map((r) => (
              <button key={r.post} type="button" onClick={() => setView({ kind: 'topic', id: r.topic, page: 'last' })} className="rounded-[10px] px-2 py-1.5 text-left hover:bg-hover">
                <span className="block truncate text-[13px]">{r.title}</span>
                <span className="flex items-center gap-1 text-[11.5px] text-muted"><Who a={r.by} size={14} /> · {when(r.at)}</span>
              </button>
            ))}
          </aside>
        </div>
      ))}

      {view.kind === 'section' && (
        <>
          <h2 className="text-[18px] font-semibold">{t(`forum.s.${view.id}` as 'forum.s.qa')}</h2>
          {!topics ? <Skeleton className="h-[300px] rounded-[20px]" /> : topics.topics.length === 0 ? <Empty icon={<MessageSquare size={20} />} title={t('forum.noTopics')} text={t('forum.noTopicsText')} /> : (
            <div className="flex flex-col gap-1.5">
              {topics.topics.map((x) => (
                <div key={x.id} role="button" tabIndex={0} onClick={() => setView({ kind: 'topic', id: x.id, page: 1, from: view.id })} onKeyDown={(e) => e.key === 'Enter' && setView({ kind: 'topic', id: x.id, page: 1, from: view.id })}
                  className="forum-row flex cursor-pointer items-center gap-3 rounded-[14px] border border-line bg-card px-4 py-3 transition-colors hover:bg-hover">
                  {x.pinned ? <Pin size={14} className="shrink-0 text-accent" /> : x.solved ? <CheckCircle2 size={14} className="shrink-0 text-[#30d158]" /> : x.locked ? <Lock size={14} className="shrink-0 text-muted" /> : <MessageSquare size={14} className="shrink-0 text-muted" />}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13.5px] font-medium">{x.title}</span>
                    <span className="flex items-center gap-1 text-[12px] text-muted"><Who a={x.author} size={14} /> · {when(x.created)}</span>
                  </span>
                  <span className="shrink-0 text-[12px] text-muted tabular-nums">{t('forum.replies', { n: x.replies })}</span>
                </div>
              ))}
            </div>
          )}
          {topics && <Pager page={topics.page} pages={topics.pages} onPage={(p) => setView({ ...view, page: p })} />}
        </>
      )}

      {view.kind === 'topic' && (!topic ? <Skeleton className="h-[300px] rounded-[20px]" /> : (
        <>
          <h2 className="flex items-center gap-2 text-[20px] font-semibold tracking-[-0.01em]">{topic.topic.locked && <Lock size={16} className="text-muted" />}{topic.topic.title}</h2>
          <div className="flex flex-col gap-2">
            {topic.posts.map((p) => (
              <article key={p.id} className={cx('forum-post rounded-[18px] border bg-card p-4', topic.topic.solution === p.id ? 'border-[#30d158]/60' : 'border-line')}>
                <header className="mb-2 flex items-center gap-2 text-[12.5px]">
                  <Who a={p.author} size={26} />
                  {p.author.mod && <span className="rounded-full border border-[#ff453a]/50 px-1.5 text-[10.5px] text-[#ff6961]">Admin</span>}
                  <span className="text-muted">· {when(p.created)}{p.edited ? ` · ${t('forum.edited')}` : ''}</span>
                  {topic.topic.solution === p.id && <span className="ml-auto flex items-center gap-1 text-[12px] text-[#30d158]"><CheckCircle2 size={13} /> {t('forum.solution')}</span>}
                </header>
                <div className="text-[13.5px] leading-relaxed"><Markdown text={p.body} /></div>
              </article>
            ))}
          </div>
          <Pager page={topic.page} pages={topic.pages} onPage={(p) => setView({ ...view, page: p })} />
          {topic.can.reply ? (
            <div className="flex flex-col gap-2 rounded-[18px] border border-line bg-card p-3">
              <textarea value={reply} onChange={(e) => setReply(e.target.value)} maxLength={10_000} placeholder={t('forum.replyPh')} aria-label={t('forum.replyPh')}
                onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) void send() }}
                className="min-h-[90px] resize-y bg-transparent text-[13px] outline-none" />
              <div className="flex items-center justify-between text-[11.5px] text-muted">
                <span>Ctrl+Enter</span>
                <Button size="sm" variant="primary" disabled={sending || reply.trim().length < 2} onClick={() => void send()}><Send size={13} /> {t('forum.send')}</Button>
              </div>
            </div>
          ) : <p className="text-center text-[12.5px] text-muted">{topic.topic.locked ? t('forum.locked') : t('forum.needNick')}</p>}
        </>
      ))}

      {me && <NewTopic sections={sections} section={view.kind === 'section' ? view.id : undefined} me={me} open={making} onClose={() => setMaking(false)} onMade={(id) => { setMaking(false); loadHome(); setView({ kind: 'topic', id, page: 1 }) }} />}
      <EditProfile open={naming} onClose={() => setNaming(false)} onSaved={loadHome} />
    </div>
  )
}
