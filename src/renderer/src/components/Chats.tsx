import { BarChart3, CalendarClock, Check, CheckCheck, CircleAlert, Clock, Copy, Forward, Gamepad2, Globe, Download, FileText, Mic, Paperclip, Pause, Pencil, Pin, PinOff, Play, Plus, Reply, RotateCcw, SendHorizontal, Settings2, Smile, SquareCheck, Trash2, Users, Video, X } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react'
import { createPortal } from 'react-dom'
import { parseEventQuestion } from '../../../shared/hosting'
import type { ChatEntry, ChatKind, ChatMessage, Friend } from '../../../shared/types'
import { api, useApp } from '../state'
import { Button, IconButton, Input, Modal, Toggle, cx } from '../ui'
import { Recorder } from './ChatRecorder'
import { SiteAvatar } from './SiteUser'
import { WorldHost } from './WorldHost'

export const FILE_MAX = 20 * 1024 * 1024
const fileUrl = (id: number) => `alchat://file/${id}`

/** what a picked, dropped or pasted file is sent as */
export function kindOf(mime: string): Exclude<ChatKind, 'text' | 'poll' | 'voice' | 'round' | 'ask' | 'invite'> {
  if (/^image\/(png|jpeg|gif|webp)$/.test(mime)) return 'image'
  if (/^video\/(mp4|webm|quicktime)$/.test(mime)) return 'video'
  if (/^audio\//.test(mime)) return 'audio'
  return 'file'
}
const size = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} МБ` : n >= 1024 ? `${Math.round(n / 1024)} КБ` : `${n} Б`)
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

/** Chats with friends and groups: the list on the left, the open chat on the right. */
export function Chats({ friends, openChat, onOpened }: { friends: Friend[]; openChat?: number; onOpened: () => void }) {
  const { t, attempt } = useApp()
  const [chats, setChats] = useState<ChatEntry[]>()
  const [current, setCurrent] = useState<number>()
  const [groupOpen, setGroupOpen] = useState<'new' | ChatEntry>()
  const [me, setMe] = useState<number>()
  useEffect(() => void api.account.profile().then((p) => setMe(p.id ?? undefined), () => undefined), [])

  const load = useCallback(() => api.chat.list().then(setChats, () => setChats((x) => x ?? [])), [])
  useEffect(() => {
    void load()
    const off = api.chat.onChanged(() => void load())
    return () => {
      off()
      void api.chat.closed()
    }
  }, [load])
  useEffect(() => {
    if (!openChat) return
    setCurrent(openChat)
    onOpened()
    void load()
  }, [openChat, onOpened, load])
  const chat = chats?.find((c) => c.id === current)

  return (
    <div className="flex h-[calc(100vh-210px)] min-h-[420px] overflow-hidden rounded-[16px] border border-line bg-card">
      <aside className="flex w-[250px] shrink-0 flex-col border-r border-line">
        <div className="flex items-center justify-between px-3 py-2.5">
          <span className="text-[13px] font-semibold">{t('chat.title')}</span>
          <IconButton label={t('chat.newGroup')} onClick={() => setGroupOpen('new')}>
            <Plus size={15} />
          </IconButton>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {chats?.length === 0 && <p className="px-4 py-6 text-center text-[12px] text-muted">{t('chat.none')}</p>}
          {chats?.map((c) => (
            <button
              key={c.id}
              onClick={() => setCurrent(c.id)}
              className={cx('flex w-full items-center gap-2.5 px-3 py-2 text-left transition-colors hover:bg-hover', c.id === current && 'bg-hover')}
            >
              <ChatAvatar chat={c} me={me} />
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5">
                  <span className="truncate text-[13px] font-medium">{c.title}</span>
                  {c.last && <span className="ml-auto shrink-0 text-[10px] text-muted">{shortTime(c.last.at)}</span>}
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="truncate text-[12px] text-muted">{c.last ? `${c.last.mine ? `${t('chat.you')}: ` : c.kind === 'group' ? `${c.last.nick}: ` : ''}${preview(t, c.last.kind, c.last.text)}` : t('chat.empty')}</span>
                  {c.unread > 0 && <span className="ml-auto grid h-4 min-w-4 shrink-0 place-items-center rounded-full bg-[#ff3b30] px-1 text-[10px] font-semibold text-white">{c.unread > 99 ? '99+' : c.unread}</span>}
                </span>
              </span>
            </button>
          ))}
        </div>
      </aside>
      {chat ? (
        <ChatView key={chat.id} chat={chat} chats={chats ?? []} me={me} onSettings={() => setGroupOpen(chat)} onRead={() => void load()} />
      ) : (
        <div className="grid flex-1 place-items-center p-6 text-center text-[13px] text-muted">{t('chat.pick')}</div>
      )}
      <GroupDialog
        target={groupOpen}
        friends={friends}
        me={me}
        onClose={() => setGroupOpen(undefined)}
        onDone={(c) => {
          setGroupOpen(undefined)
          void load()
          setCurrent(c?.id)
        }}
        attempt={attempt}
      />
    </div>
  )
}

function shortTime(ms: number) {
  const d = new Date(ms)
  return d.toDateString() === new Date().toDateString() ? d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }) : d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' })
}
function preview(t: ReturnType<typeof useApp>['t'], kind: ChatKind, text: string) {
  if (kind === 'text') return text
  const label = t(`chat.k.${kind}`)
  return kind === 'poll' ? `${label}: ${text}` : text ? `${label} · ${text}` : label
}

function ChatAvatar({ chat, me }: { chat: ChatEntry; me?: number }) {
  const { t } = useApp()
  if (chat.kind === 'dm') {
    const other = chat.members.find((m) => m.id !== me) ?? chat.members[0]
    return other ? <SiteAvatar user={other} size={36} /> : null
  }
  return (
    <span className="grid size-9 shrink-0 place-items-center rounded-full bg-hover text-muted" aria-label={t('chat.group')}>
      <Users size={16} />
    </span>
  )
}

/* ---------- one chat ---------- */

/** a text message not yet on the server: shown with a clock, or a red mark when it failed (kept across restarts) */
interface Pending extends ChatMessage {
  status: 'sending' | 'error'
  replyTo?: number
}
const pendingKey = (chat: number) => `al-chat-pending:${chat}`
const loadPending = (chat: number): Pending[] => {
  try {
    return (JSON.parse(localStorage.getItem(pendingKey(chat)) ?? '[]') as Pending[]).map((p) => ({ ...p, status: 'error' }))
  } catch {
    return []
  }
}
const savePending = (chat: number, list: Pending[]) => {
  const failed = list.filter((p) => p.status === 'error')
  if (failed.length) localStorage.setItem(pendingKey(chat), JSON.stringify(failed))
  else localStorage.removeItem(pendingKey(chat))
}

function ChatView({ chat, chats, me, onSettings, onRead }: { chat: ChatEntry; chats: ChatEntry[]; me?: number; onSettings: () => void; onRead: () => void }) {
  const { t, toast } = useApp()
  const [msgs, setMsgs] = useState<ChatMessage[]>()
  const [more, setMore] = useState(false)
  const [seen, setSeen] = useState(0)
  const [pinned, setPinned] = useState<ChatMessage | null>(null)
  const [pending, setPending] = useState<Pending[]>(() => loadPending(chat.id))
  const [menu, setMenu] = useState<{ m: ChatMessage; x: number; y: number }>()
  const [reply, setReply] = useState<ChatMessage>()
  const [editing, setEditing] = useState<ChatMessage>()
  const [selected, setSelected] = useState<Set<number>>()
  const [forward, setForward] = useState<string>()
  const [flash, setFlash] = useState<number>()
  const ver = useRef<number | undefined>(undefined)
  const list = useRef<HTMLDivElement>(null)
  const stick = useRef(true) // the view follows new messages only while it is at the bottom
  useEffect(() => savePending(chat.id, pending), [chat.id, pending])

  // the newest messages replace the window; older ones loaded by scrolling up are kept
  const merge = (fresh: ChatMessage[]) =>
    setMsgs((old) => {
      const first = fresh[0]?.id ?? Infinity
      return [...(old ?? []).filter((m) => m.id < first), ...fresh]
    })
  const read = useRef(onRead)
  read.current = onRead
  const poll = useCallback(async () => {
    const r = await api.chat.messages(chat.id, ver.current)
    if (r.seen !== undefined) setSeen(r.seen)
    if (r.pinned !== undefined) setPinned(r.pinned)
    if (r.same) return
    if (ver.current === undefined) setMore(!!r.more)
    ver.current = r.ver
    merge(r.messages ?? [])
    read.current()
  }, [chat.id])
  // one request at a time: the next check is planned only after the last one answered
  useEffect(() => {
    let live = true
    let timer: ReturnType<typeof setTimeout> | undefined
    const tick = async () => {
      await poll().catch(() => setMsgs((x) => x ?? []))
      if (live) timer = setTimeout(() => void tick(), 3000)
    }
    void tick()
    return () => {
      live = false
      if (timer) clearTimeout(timer)
    }
  }, [poll])
  useLayoutEffect(() => {
    if (stick.current) list.current?.scrollTo({ top: list.current.scrollHeight })
  }, [msgs, pending])

  const older = async () => {
    const first = msgs?.[0]?.id
    if (!first) return
    const el = list.current!
    const from = el.scrollHeight - el.scrollTop
    const r = await api.chat.messages(chat.id, undefined, first).catch(() => undefined)
    if (!r?.messages) return
    setMore(!!r.more)
    setMsgs((old) => [...r.messages!, ...(old ?? [])])
    requestAnimationFrame(() => el.scrollTo({ top: el.scrollHeight - from }))
  }
  const sent = (m: ChatMessage) => {
    stick.current = true
    setMsgs((old) => [...(old ?? []).filter((x) => x.id !== m.id), m])
    ver.current = undefined // the next poll brings the server's view of the chat
  }
  const fail = (e: unknown) => toast((e as Error).message, 'error')
  const remove = async (m: ChatMessage) => {
    if (m.id < 0) return setPending((p) => p.filter((x) => x.id !== m.id))
    try {
      await api.chat.remove(m.id)
      setMsgs((old) => old?.map((x) => (x.id === m.id ? { ...x, kind: 'deleted', text: '', file: undefined, poll: undefined, reply: undefined } : x)))
    } catch (e) {
      fail(e)
    }
  }
  const vote = async (m: ChatMessage, options: number[]) => {
    try {
      const v = await api.chat.vote(m.id, options)
      setMsgs((old) => old?.map((x) => (x.id === v.id ? v : x)))
      // "Play together": answering "I'll come" sets a reminder 10 minutes before
      const ev = m.poll && parseEventQuestion(m.poll.q)
      if (ev) await (options[0] === 0 ? api.server.remember({ key: `chat-${m.id}`, chat: chat.id, title: ev.title, at: ev.at }) : api.server.forget(`chat-${m.id}`))
    } catch (e) {
      fail(e)
    }
  }

  // a text goes into the list at once with a clock; the answer swaps it for the real message or marks it failed
  const deliver = async (p: Pending) => {
    setPending((old) => [...old.filter((x) => x.id !== p.id), { ...p, status: 'sending' }])
    stick.current = true
    try {
      const m = await api.chat.send(chat.id, p.text, p.replyTo)
      setPending((old) => old.filter((x) => x.id !== p.id))
      sent(m)
    } catch {
      setPending((old) => old.map((x) => (x.id === p.id ? { ...x, status: 'error' } : x)))
    }
  }
  const onText = async (text: string) => {
    if (editing) {
      try {
        const m = await api.chat.editMsg(chat.id, editing.id, text)
        setMsgs((old) => old?.map((x) => (x.id === m.id ? m : x)))
        setEditing(undefined)
        return true
      } catch (e) {
        fail(e)
        return false
      }
    }
    const self = chat.members.find((x) => x.id === me) ?? { id: me ?? 0, nick: '', avatar: 0 }
    const r = reply
    setReply(undefined)
    void deliver({
      id: -Date.now(),
      author: self,
      mine: true,
      kind: 'text',
      text,
      at: Date.now(),
      status: 'sending',
      replyTo: r?.id,
      ...(r ? { reply: { id: r.id, nick: r.author.nick, kind: r.kind, text: r.text } } : {})
    })
    return true
  }

  const jump = (id: number) => {
    const el = list.current?.querySelector(`[data-msg="${id}"]`)
    if (!el) return toast(t('chat.tooOld'))
    el.scrollIntoView({ block: 'center', behavior: 'smooth' })
    setFlash(id)
    setTimeout(() => setFlash((f) => (f === id ? undefined : f)), 1400)
  }
  const pin = async (msg: number) => {
    try {
      const r = await api.chat.pin(chat.id, msg)
      setPinned(r.pinned)
    } catch (e) {
      fail(e)
    }
  }
  const canPin = chat.kind === 'dm' || chat.owner
  const all: (ChatMessage | Pending)[] = [...(msgs ?? []), ...pending]
  const picked = all.filter((m) => selected?.has(m.id))
  const toggle = (id: number) =>
    setSelected((s) => {
      const n = new Set(s)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n.size ? n : undefined
    })
  const copy = (text: string) => void navigator.clipboard.writeText(text).then(() => toast(t('chat.copied')))
  const textOf = (ms: ChatMessage[]) => ms.filter((m) => m.text && m.kind !== 'invite').map((m) => (ms.length > 1 ? `${m.author.nick}: ${m.text}` : m.text)).join('\n')

  return (
    <section className="flex min-w-0 flex-1 flex-col">
      <header className="flex items-center gap-2.5 border-b border-line px-4 py-2.5">
        {selected ? (
          <>
            <IconButton label={t('common.cancel')} onClick={() => setSelected(undefined)}>
              <X size={15} />
            </IconButton>
            <p className="flex-1 text-[14px] font-semibold">{t('chat.selected', { n: selected.size })}</p>
            {textOf(picked) && (
              <Button size="sm" variant="ghost" onClick={() => setForward(textOf(picked))}>
                <Forward size={13} /> {t('chat.m.forward')}
              </Button>
            )}
            {textOf(picked) && (
              <Button size="sm" variant="ghost" onClick={() => { copy(textOf(picked)); setSelected(undefined) }}>
                <Copy size={13} /> {t('chat.m.copy')}
              </Button>
            )}
            {picked.every((m) => m.mine) && (
              <Button size="sm" variant="ghost" onClick={() => { for (const m of picked) void remove(m); setSelected(undefined) }}>
                <Trash2 size={13} /> {t('chat.delete')}
              </Button>
            )}
          </>
        ) : (
          <>
            <ChatAvatar chat={chat} me={me} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[14px] font-semibold">{chat.title}</p>
              {chat.kind === 'group' && <p className="truncate text-[11px] text-muted">{t('chat.members', { n: chat.members.length })}</p>}
            </div>
            {chat.kind === 'group' && (
              <IconButton label={t('chat.groupSettings')} onClick={onSettings}>
                <Settings2 size={15} />
              </IconButton>
            )}
          </>
        )}
      </header>
      {pinned && (
        <div className="flex items-center gap-2 border-b border-line px-4 py-1.5">
          <button onClick={() => jump(pinned.id)} className="flex min-w-0 flex-1 items-center gap-2.5 text-left">
            <span className="h-7 w-[3px] shrink-0 rounded-full bg-fg" aria-hidden />
            <span className="min-w-0">
              <span className="block text-[11px] font-semibold">{t('chat.pinned')}</span>
              <span className="block truncate text-[12px] text-muted">{preview(t, pinned.kind as ChatKind, pinned.kind === 'poll' ? pinned.poll?.q ?? '' : pinned.text)}</span>
            </span>
          </button>
          {canPin && (
            <IconButton label={t('chat.m.unpin')} onClick={() => void pin(0)}>
              <PinOff size={14} />
            </IconButton>
          )}
        </div>
      )}
      <div
        ref={list}
        className="min-h-0 flex-1 overflow-y-auto px-4 py-3"
        onScroll={(e) => {
          const el = e.currentTarget
          stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80
          setMenu(undefined)
        }}
        aria-live="polite"
      >
        {more && (
          <div className="mb-2 text-center">
            <Button size="sm" variant="ghost" onClick={() => void older()}>{t('chat.older')}</Button>
          </div>
        )}
        {msgs === undefined && <p className="py-10 text-center text-[13px] text-muted">{t('friends.chatLoading')}</p>}
        {msgs?.length === 0 && !pending.length && <p className="py-10 text-center text-[13px] text-muted">{t('friends.chatEmpty')}</p>}
        <div className="flex flex-col gap-1.5">
          {all.map((m, i) => (
            <Bubble
              key={m.id}
              m={m}
              group={chat.kind === 'group'}
              firstOfRun={i === 0 || all[i - 1].author.id !== m.author.id}
              status={'status' in m ? m.status : m.mine ? (m.id <= seen ? 'read' : 'sent') : undefined}
              selecting={!!selected}
              selected={!!selected?.has(m.id)}
              flash={flash === m.id}
              onDelete={() => void remove(m)}
              onVote={(o) => void vote(m, o)}
              onMenu={(e) => setMenu({ m, x: e.clientX, y: e.clientY })}
              onSelect={() => toggle(m.id)}
              onJump={jump}
            />
          ))}
        </div>
      </div>
      <Composer chat={chat} onSent={sent} onText={onText} reply={reply} editing={editing} onCancel={() => { setReply(undefined); setEditing(undefined) }} />
      {menu && (
        <MessageMenu
          at={menu}
          onClose={() => setMenu(undefined)}
          items={
            'status' in menu.m
              ? [
                  ...((menu.m as Pending).status === 'error' ? [{ icon: RotateCcw, label: t('chat.m.retry'), run: () => void deliver(menu.m as Pending) }] : []),
                  { icon: Copy, label: t('chat.m.copy'), run: () => copy(menu.m.text) },
                  { icon: Trash2, label: t('chat.delete'), danger: true, run: () => void remove(menu.m) }
                ]
              : [
                  { icon: Reply, label: t('chat.m.reply'), run: () => { setEditing(undefined); setReply(menu.m) } },
                  ...(menu.m.text && menu.m.kind !== 'invite' ? [{ icon: Copy, label: t('chat.m.copy'), run: () => copy(menu.m.text) }] : []),
                  ...(menu.m.text && menu.m.kind !== 'invite' ? [{ icon: Forward, label: t('chat.m.forward'), run: () => setForward(menu.m.text) }] : []),
                  ...(canPin ? [pinned?.id === menu.m.id ? { icon: PinOff, label: t('chat.m.unpin'), run: () => void pin(0) } : { icon: Pin, label: t('chat.m.pin'), run: () => void pin(menu.m.id) }] : []),
                  ...(menu.m.mine && menu.m.kind === 'text' ? [{ icon: Pencil, label: t('chat.m.edit'), run: () => { setReply(undefined); setEditing(menu.m) } }] : []),
                  ...(menu.m.file ? [{ icon: Download, label: t('chat.m.saveAs'), run: () => void api.chat.save(menu.m.id, menu.m.file!.name).then((ok) => ok && toast(t('chat.saved')), fail) }] : []),
                  { icon: SquareCheck, label: t('chat.m.select'), run: () => toggle(menu.m.id) },
                  ...(menu.m.mine ? [{ icon: Trash2, label: t('chat.delete'), danger: true, sep: true, run: () => void remove(menu.m) }] : [])
                ]
          }
        />
      )}
      <Modal open={forward !== undefined} onClose={() => setForward(undefined)} title={t('chat.forwardTo')} width={380}>
        <div className="flex max-h-[360px] flex-col overflow-y-auto">
          {chats.map((c) => (
            <button
              key={c.id}
              className="flex items-center gap-2.5 rounded-[10px] px-2 py-2 text-left hover:bg-hover"
              onClick={async () => {
                const text = forward!
                setForward(undefined)
                setSelected(undefined)
                try {
                  await api.chat.send(c.id, text)
                  toast(t('chat.forwarded', { name: c.title }))
                  if (c.id === chat.id) ver.current = undefined
                } catch (e) {
                  fail(e)
                }
              }}
            >
              <ChatAvatar chat={c} me={me} />
              <span className="truncate text-[13px] font-medium">{c.title}</span>
            </button>
          ))}
        </div>
      </Modal>
    </section>
  )
}

interface MenuItem {
  icon: typeof Copy
  label: string
  run: () => void
  danger?: boolean
  sep?: boolean
}
/** the right-click menu of a message, Telegram-style: frosted, kept inside the window, closed by Esc or a click elsewhere */
function MessageMenu({ at, items, onClose }: { at: { x: number; y: number }; items: MenuItem[]; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState({ left: at.x, top: at.y })
  useLayoutEffect(() => {
    const r = box.current!.getBoundingClientRect()
    setPos({ left: Math.min(at.x, window.innerWidth - r.width - 8), top: Math.min(at.y, window.innerHeight - r.height - 8) })
    box.current!.querySelector('button')?.focus()
  }, [at.x, at.y])
  useEffect(() => {
    const down = (e: MouseEvent) => !box.current?.contains(e.target as Node) && onClose()
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('mousedown', down)
    window.addEventListener('keydown', key)
    window.addEventListener('blur', onClose)
    window.addEventListener('resize', onClose)
    return () => {
      window.removeEventListener('mousedown', down)
      window.removeEventListener('keydown', key)
      window.removeEventListener('blur', onClose)
      window.removeEventListener('resize', onClose)
    }
  }, [onClose])
  return createPortal(
    <div
      ref={box}
      role="menu"
      style={pos}
      onContextMenu={(e) => e.preventDefault()}
      className="msg-menu fixed z-[200] w-[210px] rounded-[12px] border border-white/10 bg-[rgba(28,28,30,0.88)] p-1 text-[13px] text-white shadow-[0_16px_40px_rgba(0,0,0,0.5)] backdrop-blur-xl"
      onKeyDown={(e) => {
        if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
        e.preventDefault()
        const all = [...box.current!.querySelectorAll('button')]
        const i = all.indexOf(document.activeElement as HTMLButtonElement)
        all[(i + (e.key === 'ArrowDown' ? 1 : all.length - 1)) % all.length]?.focus()
      }}
    >
      {items.map(({ icon: Icon, label, run, danger, sep }) => (
        <div key={label}>
          {sep && <div className="mx-1.5 my-1 h-px bg-white/10" />}
          <button
            role="menuitem"
            className={cx('flex w-full items-center gap-2.5 rounded-[8px] px-2.5 py-1.5 text-left outline-none hover:bg-white/10 focus-visible:bg-white/10', danger && 'text-[#ff453a]')}
            onClick={() => {
              onClose()
              run()
            }}
          >
            <Icon size={15} aria-hidden /> {label}
          </button>
        </div>
      ))}
    </div>,
    document.body
  )
}

type Status = 'sending' | 'error' | 'sent' | 'read'
interface BubbleProps {
  m: ChatMessage
  group: boolean
  firstOfRun: boolean
  status?: Status
  selecting: boolean
  selected: boolean
  flash: boolean
  onDelete: () => void
  onVote: (options: number[]) => void
  onMenu: (e: ReactMouseEvent) => void
  onSelect: () => void
  onJump: (id: number) => void
}
function Bubble({ m, group, firstOfRun, status, selecting, selected, flash, onDelete, onVote, onMenu, onSelect, onJump }: BubbleProps) {
  const { t, toast } = useApp()
  const [full, setFull] = useState(false)
  const [host, setHost] = useState(false)
  const time = new Date(m.at).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
  const bare = m.kind === 'round' || (m.kind === 'image' && !m.text)
  const save = async () => {
    try {
      if (m.file && (await api.chat.save(m.id, m.file.name))) toast(t('chat.saved'))
    } catch (e) {
      toast((e as Error).message, 'error')
    }
  }
  return (
    <div
      data-msg={m.id}
      onContextMenu={(e) => {
        if (m.kind === 'deleted') return
        e.preventDefault()
        onMenu(e)
      }}
      onClickCapture={(e) => {
        if (!selecting) return
        e.preventDefault()
        e.stopPropagation()
        onSelect()
      }}
      className={cx(
        'group/msg relative flex max-w-[78%] items-end gap-2 rounded-[16px] transition-[background-color,box-shadow] duration-300',
        m.mine ? 'self-end flex-row-reverse' : 'self-start',
        selecting && 'cursor-pointer',
        (selected || flash) && 'bg-hover shadow-[0_0_0_4px_var(--hover)]'
      )}
    >
      {selecting && (
        <span className={cx('grid size-5 shrink-0 place-items-center self-center rounded-full border', selected ? 'border-transparent bg-accent text-accent-fg' : 'border-line')} aria-hidden>
          {selected && <Check size={12} />}
        </span>
      )}
      {status === 'error' && (
        <span className="grid size-5 shrink-0 place-items-center self-center rounded-full bg-[#ff453a] text-white" aria-label={t('chat.notSent')}>
          <CircleAlert size={13} />
        </span>
      )}
      {group && !m.mine && <span className="w-7 shrink-0">{firstOfRun && <SiteAvatar user={m.author} size={28} />}</span>}
      <div className={cx('min-w-0', !bare && 'rounded-[14px] px-3 py-1.5', !bare && (status === 'error' ? 'border border-[#ff453a]/50 bg-[#ff453a]/12' : m.mine ? 'bg-accent text-accent-fg' : 'border border-line bg-hover'), status === 'sending' && 'opacity-75')} title={time}>
        {group && !m.mine && firstOfRun && <p className="mb-0.5 text-[11px] font-semibold text-muted">{m.author.nick}</p>}
        {m.reply && (
          <button
            onClick={() => onJump(m.reply!.id)}
            className={cx('mb-1 block max-w-[280px] rounded-[6px] border-l-2 py-0.5 pr-2 pl-2 text-left text-[12px]', m.mine && status !== 'error' ? 'border-accent-fg/60 bg-black/10' : 'border-fg/50 bg-hover')}
          >
            <span className="block font-semibold">{m.reply.nick || t('chat.deleted')}</span>
            <span className="block truncate opacity-80">{m.reply.kind === 'deleted' ? t('chat.deleted') : preview(t, m.reply.kind, m.reply.text)}</span>
          </button>
        )}
        {m.kind === 'deleted' && <p className="text-[12px] italic opacity-70">{t('chat.deleted')}</p>}
        {m.kind === 'image' && (
          <button onClick={() => setFull(true)} className="block overflow-hidden rounded-[12px]" aria-label={t('chat.k.image')}>
            <img src={fileUrl(m.id)} alt="" loading="lazy" className="max-h-[320px] max-w-[320px] object-contain" style={m.meta?.w && m.meta.h ? { aspectRatio: `${m.meta.w} / ${m.meta.h}`, width: Math.min(320, m.meta.w) } : undefined} />
          </button>
        )}
        {m.kind === 'video' && <video src={fileUrl(m.id)} controls preload="metadata" className="max-h-[320px] max-w-[360px] rounded-[10px]" />}
        {m.kind === 'audio' && (
          <div className="flex flex-col gap-1">
            <span className="flex items-center gap-1.5 text-[12px]"><FileText size={13} aria-hidden /> {m.file?.name}</span>
            <audio src={fileUrl(m.id)} controls preload="metadata" className="h-9 w-[260px]" />
          </div>
        )}
        {m.kind === 'voice' && <VoicePlayer id={m.id} dur={m.meta?.dur ?? 0} mine={m.mine} />}
        {m.kind === 'round' && <RoundPlayer id={m.id} dur={m.meta?.dur ?? 0} />}
        {m.kind === 'file' && (
          <button onClick={() => void save()} className="flex items-center gap-2.5 text-left">
            <span className={cx('grid size-9 shrink-0 place-items-center rounded-[10px]', m.mine ? 'bg-black/15' : 'bg-card')}><Download size={15} aria-hidden /></span>
            <span className="min-w-0">
              <span className="block max-w-[240px] truncate text-[13px] font-medium">{m.file?.name}</span>
              <span className="block text-[11px] opacity-70">{size(m.file?.size ?? 0)} · {t('chat.save')}</span>
            </span>
          </button>
        )}
        {m.kind === 'poll' && m.poll && (parseEventQuestion(m.poll.q) ? <EventCard poll={m.poll} mine={m.mine} onVote={onVote} /> : <PollView poll={m.poll} mine={m.mine} onVote={onVote} />)}
        {m.kind === 'ask' && (
          <div className="flex max-w-[280px] flex-col gap-1.5 py-0.5">
            <p className="flex items-center gap-1.5 text-[13px] font-medium"><Globe size={14} aria-hidden /> {m.mine ? t('world.askedMine') : t('world.askedBy', { nick: m.author.nick })}</p>
            {m.mine ? <p className="text-[12px] opacity-80">{t('world.askedMineHint')}</p> : (
              <Button size="sm" variant="primary" onClick={() => setHost(true)}>{t('world.open')}</Button>
            )}
          </div>
        )}
        {m.kind === 'ask' && !m.mine && <WorldHost open={host} onClose={() => setHost(false)} nick={m.author.nick} />}
        {m.kind === 'invite' && <InviteCard m={m} />}
        {m.text && m.kind !== 'deleted' && m.kind !== 'invite' && <p className={cx('select-text whitespace-pre-wrap break-words text-[13px]', m.kind !== 'text' && 'mt-1')}>{m.text}</p>}
        {!bare && (
          <p className={cx('mt-0.5 flex items-center justify-end gap-1 text-[10px]', status === 'error' ? 'text-[#ff8a80]' : m.mine ? 'opacity-70' : 'text-muted')}>
            {m.edited && <span>{t('chat.edited')}</span>}
            {status === 'error' ? t('chat.notSent') : time.split(', ').pop()}
            {m.mine && status && status !== 'error' && <StatusMark status={status} />}
          </p>
        )}
      </div>
      <span className="flex shrink-0 flex-col gap-1 opacity-0 transition-opacity group-hover/msg:opacity-100 focus-within:opacity-100">
        {m.file && m.kind !== 'file' && (
          <IconButton label={t('chat.save')} onClick={() => void save()}>
            <Download size={13} />
          </IconButton>
        )}
        {m.mine && m.kind !== 'deleted' && m.id > 0 && (
          <IconButton label={t('chat.delete')} onClick={onDelete}>
            <Trash2 size={13} />
          </IconButton>
        )}
      </span>
      {m.kind === 'image' && (
        <Modal open={full} onClose={() => setFull(false)} title={m.file?.name ?? ''} width={900}>
          <img src={fileUrl(m.id)} alt="" className="mx-auto max-h-[70vh] max-w-full object-contain" />
        </Modal>
      )}
    </div>
  )
}

function StatusMark({ status }: { status: Exclude<Status, 'error'> }) {
  const { t } = useApp()
  const Icon = status === 'sending' ? Clock : status === 'read' ? CheckCheck : Check
  return <Icon size={status === 'sending' ? 10 : 12} aria-label={t(`chat.st.${status}`)} />
}

function VoicePlayer({ id, dur, mine }: { id: number; dur: number; mine: boolean }) {
  const { t } = useApp()
  const audio = useRef<HTMLAudioElement>(null)
  const [playing, setPlaying] = useState(false)
  const [at, setAt] = useState(0)
  const length = dur || audio.current?.duration || 0
  return (
    <div className="flex w-[220px] items-center gap-2.5">
      <button
        aria-label={playing ? t('chat.pause') : t('chat.play')}
        onClick={() => (playing ? audio.current?.pause() : void audio.current?.play())}
        className={cx('grid size-8 shrink-0 place-items-center rounded-full', mine ? 'bg-black/20' : 'bg-accent text-accent-fg')}
      >
        {playing ? <Pause size={14} /> : <Play size={14} className="translate-x-px" />}
      </button>
      <div className="min-w-0 flex-1">
        <div className="h-1 overflow-hidden rounded-full bg-current/20" style={{ backgroundColor: 'color-mix(in srgb, currentColor 22%, transparent)' }}>
          <div className="h-full bg-current" style={{ width: `${length ? Math.min(100, (at / length) * 100) : 0}%` }} />
        </div>
        <p className="mt-1 text-[10px] opacity-75">{clock(playing || at ? at : length)}</p>
      </div>
      <audio ref={audio} src={fileUrl(id)} preload="none" onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => { setPlaying(false); setAt(0) }} onTimeUpdate={(e) => setAt(e.currentTarget.currentTime)} />
    </div>
  )
}

function RoundPlayer({ id, dur }: { id: number; dur: number }) {
  const { t } = useApp()
  const video = useRef<HTMLVideoElement>(null)
  const [playing, setPlaying] = useState(false)
  const [at, setAt] = useState(0)
  const length = dur || 1
  const r = 98
  return (
    <button aria-label={playing ? t('chat.pause') : t('chat.play')} onClick={() => (playing ? video.current?.pause() : void video.current?.play())} className="relative block size-[200px]">
      <video ref={video} src={fileUrl(id)} preload="metadata" playsInline className="size-full rounded-full object-cover" onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => { setPlaying(false); setAt(0) }} onTimeUpdate={(e) => setAt(e.currentTarget.currentTime)} />
      <svg viewBox="0 0 200 200" className="pointer-events-none absolute inset-0 -rotate-90" aria-hidden>
        <circle cx="100" cy="100" r={r} fill="none" stroke="var(--accent)" strokeWidth="3" strokeDasharray={2 * Math.PI * r} strokeDashoffset={2 * Math.PI * r * (1 - Math.min(1, at / length))} />
      </svg>
      {!playing && (
        <span className="absolute bottom-2 left-1/2 -translate-x-1/2 rounded-full bg-black/55 px-2 py-0.5 text-[11px] text-white">{clock(at || dur)}</span>
      )}
    </button>
  )
}

function PollView({ poll, mine, onVote }: { poll: NonNullable<ChatMessage['poll']>; mine: boolean; onVote: (options: number[]) => void }) {
  const { t } = useApp()
  const [pick, setPick] = useState<number[]>(poll.mine)
  useEffect(() => setPick(poll.mine), [poll.mine])
  const voted = poll.mine.length > 0
  const total = poll.counts.reduce((a, b) => a + b, 0)
  return (
    <div className="w-[280px]">
      <p className="flex items-center gap-1.5 text-[13px] font-semibold"><BarChart3 size={14} aria-hidden /> {poll.q}</p>
      <p className="mb-2 text-[11px] opacity-70">{poll.multi ? t('chat.pollMulti') : t('chat.pollSingle')}</p>
      <div className="flex flex-col gap-1.5">
        {poll.options.map((o, i) => {
          const share = total ? Math.round((poll.counts[i] / total) * 100) : 0
          const on = pick.includes(i)
          return (
            <button
              key={i}
              onClick={() => {
                if (!poll.multi) return onVote(poll.mine.includes(i) ? [] : [i])
                setPick((p) => (p.includes(i) ? p.filter((x) => x !== i) : [...p, i]))
              }}
              className={cx('relative overflow-hidden rounded-[10px] border px-2.5 py-1.5 text-left text-[12px]', mine ? 'border-black/20' : 'border-line', on && 'font-semibold')}
            >
              {voted && <span className="absolute inset-y-0 left-0 bg-current opacity-15" style={{ width: `${share}%` }} />}
              <span className="relative flex items-center gap-2">
                <span className={cx('grid size-4 shrink-0 place-items-center border', poll.multi ? 'rounded-[4px]' : 'rounded-full', on ? 'bg-current' : 'opacity-60')}>{on && <Check size={10} className={mine ? 'text-accent' : 'text-card'} />}</span>
                <span className="min-w-0 flex-1 break-words">{o}</span>
                {voted && <span className="shrink-0 opacity-80">{share}%</span>}
              </span>
            </button>
          )
        })}
      </div>
      <div className="mt-1.5 flex items-center justify-between text-[11px] opacity-75">
        <span>{t('chat.voters', { n: poll.voters })}</span>
        {poll.multi && (pick.length !== poll.mine.length || pick.some((x) => !poll.mine.includes(x))) && (
          <button className="font-semibold underline" onClick={() => onVote(pick)}>{t('chat.vote')}</button>
        )}
      </div>
    </div>
  )
}

/** "Play together": a poll "I'll come / Can't" whose question is the event; the server's invite follows it */
function EventCard({ poll, mine, onVote }: { poll: NonNullable<ChatMessage['poll']>; mine: boolean; onVote: (options: number[]) => void }) {
  const { t } = useApp()
  const ev = parseEventQuestion(poll.q)!
  const when = new Date(ev.at)
  const past = ev.at < Date.now() - 3 * 3_600_000
  return (
    <div className="w-[280px]">
      <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide opacity-75"><CalendarClock size={13} aria-hidden /> {t('event.label')}</p>
      <p className="mt-1 text-[15px] font-semibold leading-snug">{ev.title}</p>
      <p className="mb-2 text-[12px] opacity-80">{when.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })} · {when.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}</p>
      <div className="flex gap-1.5">
        {[t('event.yes'), t('event.no')].map((o, i) => (
          <button
            key={i}
            disabled={past}
            onClick={() => onVote(poll.mine.includes(i) ? [] : [i])}
            className={cx('flex-1 rounded-[10px] border px-2 py-1.5 text-[12px] font-medium', mine ? 'border-black/20' : 'border-line', poll.mine.includes(i) && (mine ? 'bg-black/20' : 'bg-fg text-bg'), past && 'opacity-50')}
          >
            {o} · {poll.counts[i] ?? 0}
          </button>
        ))}
      </div>
      <p className="mt-1.5 text-[11px] opacity-70">{past ? t('event.past') : t('event.hint')}</p>
    </div>
  )
}

/* ---------- writing ---------- */

const EMOJI = '😀 😃 😄 😁 😆 😅 😂 🤣 🙂 😉 😊 😇 🥰 😍 🤩 😘 😋 😛 😜 🤪 😝 🤗 🤭 🤫 🤔 🤐 😐 😑 😶 😏 😒 🙄 😬 😌 😔 😪 😴 😷 🤒 🤕 🤢 🥵 🥶 😵 🤯 🤠 🥳 😎 🤓 🧐 😕 😟 🙁 😮 😯 😲 😳 🥺 😦 😧 😨 😰 😥 😢 😭 😱 😖 😣 😞 😓 😩 😫 🥱 😤 😡 😠 🤬 😈 👿 💀 💩 🤡 👻 👽 🤖 👋 🤚 ✋ 🖖 👌 🤌 🤏 ✌️ 🤞 🤟 🤘 🤙 👈 👉 👆 👇 👍 👎 ✊ 👊 👏 🙌 👐 🤲 🤝 🙏 💪 🧠 👀 ❤️ 🧡 💛 💚 💙 💜 🖤 🤍 💔 💯 💥 💫 ✨ 🔥 ⭐ 🌟 🎉 🎊 🎁 🏆 🥇 🎮 🕹️ ⛏️ 🗡️ 🛡️ 🏹 🧱 🪓 💎 🍎 🍏 🍞 🍖 🍰 ☕ 🌍 🌙 ☀️ ⛅ 🌧️ ❄️ 🌈 🐶 🐱 🐷 🐮 🐔 🐺 🦊 🐻 🐼 🐸 🐍 🐝 🦋 ✅ ❌ ⚠️ ❓ ❗ 💤 💬 🕒'.split(' ')

/** "Everyone join": the sender's pack and server; one button installs the same pack (once) and joins. */
function InviteCard({ m }: { m: ChatMessage }) {
  const { t, attempt, jobs, launch } = useApp()
  const job = jobs.join
  const busy = (!!job && !job.done) || ['preparing', 'downloading', 'verifying', 'launching', 'running'].includes(launch.phase)
  return (
    <div className="flex max-w-[300px] flex-col gap-1.5 py-0.5">
      <p className="flex items-center gap-1.5 text-[13px] font-medium"><Gamepad2 size={14} aria-hidden /> {m.mine ? t('invite.mine') : t('invite.by', { nick: m.author.nick })}</p>
      <p className="truncate text-[12px] opacity-80">{m.text}</p>
      {!m.mine && (
        <Button size="sm" variant="primary" disabled={busy} onClick={() => void attempt(() => api.chat.joinInvite(m.id, m.text, m.author.nick))}>
          {busy ? t('invite.busy') : t('invite.join')}
        </Button>
      )}
    </div>
  )
}

function Composer({ chat, onSent, onText, reply, editing, onCancel }: {
  chat: ChatEntry
  onSent: (m: ChatMessage) => void
  /** a text message: shown at once with a clock, sent by the chat view */
  onText: (text: string) => Promise<boolean>
  reply?: ChatMessage
  editing?: ChatMessage
  onCancel: () => void
}) {
  const { t, toast, launch } = useApp()
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [emoji, setEmoji] = useState(false)
  const [pollOpen, setPollOpen] = useState(false)
  const [record, setRecord] = useState<'voice' | 'round'>()
  const [progress, setProgress] = useState<string>()
  const box = useRef<HTMLTextAreaElement>(null)
  const pick = useRef<HTMLInputElement>(null)

  const run = async (fn: () => Promise<ChatMessage>) => {
    try {
      onSent(await fn())
      return true
    } catch (e) {
      toast((e as Error).message, 'error')
      return false
    }
  }
  // the text being changed fills the box; leaving edit mode empties it
  useEffect(() => {
    setText(editing ? editing.text : '')
    if (editing || reply) requestAnimationFrame(() => box.current?.focus())
  }, [editing, reply])
  const send = async () => {
    const body = text.trim()
    if (!body || busy) return
    if (editing) {
      setBusy(true)
      if (await onText(body)) setText('')
      setBusy(false)
      return
    }
    setText('')
    void onText(body)
  }
  const sendFiles = async (files: File[]) => {
    for (const f of files) {
      if (f.size > FILE_MAX) {
        toast(t('chat.tooBig', { name: f.name }), 'error')
        continue
      }
      setProgress(t('chat.sending', { name: f.name }))
      const kind = kindOf(f.type)
      let dims: { w?: number; h?: number } = {}
      if (kind === 'image') dims = await createImageBitmap(f).then((b) => ({ w: b.width, h: b.height }), () => ({}))
      await run(async () => api.chat.upload({ chat: chat.id, kind, name: f.name, mime: f.type || 'application/octet-stream', ...dims }, new Uint8Array(await f.arrayBuffer())))
    }
    setProgress(undefined)
  }
  const insert = (e: string) => {
    const el = box.current
    const at = el?.selectionStart ?? text.length
    setText((s) => s.slice(0, at) + e + s.slice(el?.selectionEnd ?? at))
    requestAnimationFrame(() => {
      el?.focus()
      el?.setSelectionRange(at + e.length, at + e.length)
    })
  }

  return (
    <div
      className="relative border-t border-line p-3"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault()
        if (e.dataTransfer.files.length) void sendFiles([...e.dataTransfer.files])
      }}
    >
      {progress && <p className="mb-2 truncate text-[12px] text-muted" role="status">{progress}</p>}
      {(reply || editing) && (
        <div className="mb-2 flex items-center gap-2.5 rounded-[10px] border-l-[3px] border-fg bg-hover py-1.5 pr-1.5 pl-3">
          {editing ? <Pencil size={14} className="shrink-0 text-muted" /> : <Reply size={14} className="shrink-0 text-muted" />}
          <div className="min-w-0 flex-1 text-[12px]">
            <p className="font-semibold">{editing ? t('chat.editing') : t('chat.replyTo', { nick: reply!.author.nick })}</p>
            <p className="truncate text-muted">{preview(t, (editing ?? reply)!.kind as ChatKind, (editing ?? reply)!.text)}</p>
          </div>
          <IconButton label={t('common.cancel')} onClick={onCancel}>
            <X size={14} />
          </IconButton>
        </div>
      )}
      {record ? (
        <Recorder
          mode={record}
          onCancel={() => setRecord(undefined)}
          onDone={async (blob, dur) => {
            setRecord(undefined)
            setProgress(t('chat.sendingRec'))
            const mime = blob.type.split(';')[0] || (record === 'voice' ? 'audio/webm' : 'video/webm')
            await run(async () => api.chat.upload({ chat: chat.id, kind: record, name: record === 'voice' ? 'voice.webm' : 'round.webm', mime, dur }, new Uint8Array(await blob.arrayBuffer())))
            setProgress(undefined)
          }}
        />
      ) : (
        <form
          className="flex items-end gap-1.5"
          onSubmit={(e) => {
            e.preventDefault()
            void send()
          }}
        >
          <IconButton label={t('chat.attach')} onClick={() => pick.current?.click()}>
            <Paperclip size={16} />
          </IconButton>
          <input ref={pick} type="file" multiple hidden onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ''; void sendFiles(f) }} />
          <IconButton label={t('chat.poll')} onClick={() => setPollOpen(true)}>
            <BarChart3 size={16} />
          </IconButton>
          {launch.phase === 'running' && (
            <IconButton label={t('invite.send')} onClick={() => void run(() => api.chat.invite(chat.id))}>
              <Gamepad2 size={16} />
            </IconButton>
          )}
          <textarea
            ref={box}
            className="max-h-32 min-h-[36px] flex-1 resize-none rounded-[10px] border border-line bg-hover px-3 py-2 text-[13px] outline-none focus:border-fg/40"
            rows={1}
            maxLength={2000}
            placeholder={t('friends.chatPlaceholder')}
            aria-label={t('friends.chatPlaceholder')}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onPaste={(e) => {
              const files = [...e.clipboardData.files]
              if (files.length) {
                e.preventDefault()
                void sendFiles(files)
              }
            }}
            onKeyDown={(e) => {
              // Enter sends, Shift+Enter starts a new line
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                void send()
              } else if (e.key === 'Escape' && (reply || editing)) onCancel()
            }}
          />
          <IconButton label={t('chat.emoji')} onClick={() => setEmoji((v) => !v)}>
            <Smile size={16} />
          </IconButton>
          {text.trim() ? (
            <Button type="submit" variant="primary" disabled={busy} aria-label={t('friends.chatSend')}>
              <SendHorizontal size={14} aria-hidden />
            </Button>
          ) : (
            <>
              <IconButton label={t('chat.voice')} onClick={() => setRecord('voice')}>
                <Mic size={16} />
              </IconButton>
              <IconButton label={t('chat.round')} onClick={() => setRecord('round')}>
                <Video size={16} />
              </IconButton>
            </>
          )}
        </form>
      )}
      {emoji && !record && (
        <div className="absolute right-3 bottom-[60px] z-10 grid max-h-[240px] w-[320px] grid-cols-9 gap-0.5 overflow-y-auto rounded-[14px] border border-line bg-card p-2 shadow-[var(--shadow-pop)]" role="listbox" aria-label={t('chat.emoji')}>
          {EMOJI.map((e) => (
            <button key={e} type="button" className="grid size-8 place-items-center rounded-[8px] text-[18px] hover:bg-hover" onClick={() => insert(e)}>
              {e}
            </button>
          ))}
        </div>
      )}
      <PollDialog open={pollOpen} onClose={() => setPollOpen(false)} onCreate={async (q, o, multi) => (await run(() => api.chat.poll(chat.id, q, o, multi))) && setPollOpen(false)} />
    </div>
  )
}

function PollDialog({ open, onClose, onCreate }: { open: boolean; onClose: () => void; onCreate: (q: string, options: string[], multi: boolean) => Promise<unknown> }) {
  const { t } = useApp()
  const [q, setQ] = useState('')
  const [options, setOptions] = useState(['', ''])
  const [multi, setMulti] = useState(false)
  useEffect(() => {
    if (!open) return
    setQ('')
    setOptions(['', ''])
    setMulti(false)
  }, [open])
  // repeated options count once, as on the server
  const filled = [...new Set(options.map((o) => o.trim()).filter(Boolean))]
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('chat.pollNew')}
      footer={<Button variant="primary" disabled={!q.trim() || filled.length < 2} onClick={() => void onCreate(q.trim(), filled, multi)}>{t('chat.pollCreate')}</Button>}
    >
      <div className="flex flex-col gap-2">
        <Input placeholder={t('chat.pollQuestion')} aria-label={t('chat.pollQuestion')} maxLength={200} value={q} onChange={(e) => setQ(e.target.value)} />
        {options.map((o, i) => (
          <Input
            key={i}
            placeholder={t('chat.pollOption', { n: i + 1 })}
            aria-label={t('chat.pollOption', { n: i + 1 })}
            maxLength={100}
            value={o}
            onChange={(e) => {
              const v = e.target.value
              setOptions((list) => {
                const next = list.map((x, j) => (j === i ? v : x))
                // a new empty field appears once the last one is used, up to ten
                return next[next.length - 1].trim() && next.length < 10 ? [...next, ''] : next
              })
            }}
          />
        ))}
        <label className="mt-1 flex items-center justify-between text-[13px]">
          {t('chat.pollMultiLabel')}
          <Toggle label={t('chat.pollMultiLabel')} checked={multi} onChange={setMulti} />
        </label>
      </div>
    </Modal>
  )
}

/* ---------- groups ---------- */

function GroupDialog({ target, friends, me, onClose, onDone, attempt }: { target?: 'new' | ChatEntry; friends: Friend[]; me?: number; onClose: () => void; onDone: (c?: ChatEntry) => void; attempt: ReturnType<typeof useApp>['attempt'] }) {
  const { t } = useApp()
  const edit = target && target !== 'new' ? target : undefined
  const [title, setTitle] = useState('')
  const [pick, setPick] = useState<Set<number>>(new Set())
  useEffect(() => {
    if (!target) return
    setTitle(edit?.title ?? '')
    setPick(new Set(edit?.members.map((m) => m.id).filter((x) => x !== me) ?? []))
  }, [target, edit, me])
  const canEdit = !edit || edit.owner
  // people already in the group who are not on this player's friend list stay listed, so they can be removed
  const people = [...friends, ...(edit?.members.filter((m) => m.id !== me && !friends.some((f) => f.id === m.id)) ?? [])]
  const save = async () => {
    if (!edit) {
      const c = await attempt(() => api.chat.group(title.trim(), [...pick]))
      if (c) onDone(c)
      return
    }
    const before = new Set(edit.members.map((m) => m.id))
    const c = await attempt(() =>
      api.chat.edit(edit.id, {
        ...(title.trim() !== edit.title ? { title: title.trim() } : {}),
        add: [...pick].filter((x) => !before.has(x)),
        remove: [...before].filter((x) => !pick.has(x) && x !== me)
      })
    )
    if (c) onDone(c)
  }
  return (
    <Modal
      open={!!target}
      onClose={onClose}
      title={edit ? t('chat.groupSettings') : t('chat.newGroup')}
      footer={
        <>
          {edit && (
            <Button variant="ghost" onClick={async () => (await attempt(() => api.chat.leave(edit.id))) && onDone(undefined)}>
              {t('chat.leave')}
            </Button>
          )}
          {canEdit && <Button variant="primary" disabled={!title.trim() || (!edit && pick.size === 0)} onClick={() => void save()}>{edit ? t('common.save') : t('chat.create')}</Button>}
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <Input placeholder={t('chat.groupName')} aria-label={t('chat.groupName')} maxLength={60} disabled={!canEdit} value={title} onChange={(e) => setTitle(e.target.value)} />
        <p className="text-[12px] text-muted">{canEdit ? t('chat.groupWho') : t('chat.membersList')}</p>
        <div className="flex max-h-[300px] flex-col overflow-y-auto rounded-[12px] border border-line">
          {(canEdit ? people : edit?.members ?? []).map((f) => (
            <label key={f.id} className="flex items-center gap-2.5 border-b border-line px-3 py-2 last:border-b-0">
              <SiteAvatar user={f} size={26} />
              <span className="flex-1 truncate text-[13px]">{f.nick}</span>
              {canEdit && <input type="checkbox" checked={pick.has(f.id)} onChange={() => setPick((s) => { const n = new Set(s); if (n.has(f.id)) n.delete(f.id); else n.add(f.id); return n })} />}
            </label>
          ))}
          {canEdit && people.length === 0 && <p className="px-3 py-4 text-center text-[12px] text-muted">{t('chat.noFriends')}</p>}
        </div>
      </div>
    </Modal>
  )
}
