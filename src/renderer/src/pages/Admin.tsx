import { BadgeCheck, LogOut, RefreshCw, Send, ShieldCheck } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import type { AdminOrder, AdminOverview, AdminSub, AdminUser, AdminUserCard } from '../../../shared/admin'
import { api, useApp } from '../state'
import { Button, Group, Input, Modal, PageHeader, Row, Segmented, Select, cx } from '../ui'

/*
 * The developer's admin panel. It exists only on the computer where the AppleLauncher bot runs; signing in is confirmed
 * in the developer's Telegram. Everything here goes through the bot (beta-bot/bot.mjs). Developer-only, so Russian only.
 */

type Tab = 'overview' | 'users' | 'subs' | 'cast' | 'beta'

const date = (ms?: number) => (ms ? new Date(ms).toLocaleString('ru-RU', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—')
const day = (ms?: number) => (ms ? new Date(ms).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' }) : 'навсегда')
const subState = (s: AdminSub) => (s.revoked ? 'отменена' : s.active ? 'активна' : 'истекла')

function Textarea({ className, ...p }: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...p} className={cx('w-full resize-y rounded-[10px] border border-line bg-card px-3 py-2 text-[13px] text-fg outline-none placeholder:text-muted focus:border-accent/60', className)} />
}

function Stat({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="rounded-[14px] border border-line bg-card px-4 py-3">
      <div className="text-[22px] font-semibold tabular-nums">{value}</div>
      <div className="text-[12px] text-muted">{label}</div>
    </div>
  )
}

/** Developer sign-in: shows the code that has to be picked in the Telegram bot, then opens the panel. */
export function useDevLogin() {
  const { admin, attempt, go, toast } = useApp()
  const [code, setCode] = useState<string>()
  const [busy, setBusy] = useState(false)
  const start = async () => {
    setBusy(true)
    const r = await attempt(() => api.admin.loginStart())
    if (r) {
      setCode(r.code)
      const ok = await attempt(async () => (await api.admin.loginWait(r.request), true))
      setCode(undefined)
      await admin.reload()
      if (ok) {
        toast('Вход выполнен')
        go('admin')
      }
    }
    setBusy(false)
  }
  return { code, busy, start }
}

export function Admin() {
  const { admin, attempt, toast } = useApp()
  const [tab, setTab] = useState<Tab>('overview')
  const dev = useDevLogin()
  const [open, setOpen] = useState<number>()

  if (!admin.available) {
    return (
      <>
        <PageHeader title="Админ-панель" />
        <p className="text-[13px] text-muted">Сессия администратора закончилась. Войдите снова: Настройки → Telegram → «Вход для разработчика».</p>
      </>
    )
  }
  if (!admin.signedIn) {
    return (
      <>
        <PageHeader title="Админ-панель" />
        <div className="mx-auto mt-10 flex max-w-[420px] flex-col items-center gap-3 rounded-[20px] border border-line bg-card p-8 text-center">
          <ShieldCheck size={32} className="text-accent" aria-hidden />
          <h2 className="text-[17px] font-semibold">Вход через Telegram</h2>
          <p className="text-[13px] text-muted">
            Бот @{admin.bot ?? 'applelauncherbot'} пришлёт запрос на вход с четырьмя кодами. Нажмите тот, что показан здесь, и панель откроется. Сессия действует 30 дней.
          </p>
          {dev.code && <p className="font-mono text-[32px] font-semibold tracking-[0.2em]" aria-live="polite">{dev.code}</p>}
          <Button variant="primary" className="mt-2 w-full" disabled={dev.busy} onClick={dev.start}>
            {dev.busy ? 'Выберите этот код в Telegram…' : 'Войти через Telegram'}
          </Button>
        </div>
      </>
    )
  }
  return (
    <>
      <PageHeader title="Админ-панель" subtitle={`через @${admin.bot ?? 'applelauncherbot'}`}>
        <Button size="sm" variant="ghost" onClick={async () => { await attempt(() => api.admin.logout()); await admin.reload() }}>
          <LogOut size={14} /> Выйти
        </Button>
      </PageHeader>
      <div className="mb-5">
        <Segmented<Tab>
          label="Раздел"
          value={tab}
          onChange={setTab}
          options={[
            { value: 'overview', label: 'Обзор' },
            { value: 'users', label: 'Пользователи' },
            { value: 'subs', label: 'Подписки' },
            { value: 'cast', label: 'Рассылка' },
            { value: 'beta', label: 'Бета' }
          ]}
        />
      </div>
      {tab === 'overview' && <Overview onOpen={setOpen} />}
      {tab === 'users' && <Users onOpen={setOpen} />}
      {tab === 'subs' && <Subs onOpen={setOpen} />}
      {tab === 'cast' && <Broadcast />}
      {tab === 'beta' && <Beta />}
      <UserCard id={open} onClose={() => setOpen(undefined)} />
    </>
  )
}

function useLoad<T>(load: () => Promise<T>) {
  const { attempt } = useApp()
  const [data, setData] = useState<T>()
  const [busy, setBusy] = useState(false)
  const reload = useCallback(async () => {
    setBusy(true)
    const r = await attempt(load)
    setBusy(false)
    if (r !== undefined) setData(r)
  }, [attempt, load])
  useEffect(() => void reload(), [reload])
  return { data, reload, busy }
}

function Overview({ onOpen }: { onOpen: (id: number) => void }) {
  const { attempt, toast } = useApp()
  const { data: o, reload, busy } = useLoad<AdminOverview>(api.admin.overview)
  const act = async (id: number, action: 'ok' | 'no') => {
    if (await attempt(async () => (await api.admin.order(id, action), true))) {
      toast(action === 'ok' ? `Код по заявке №${id} отправлен покупателю` : `Заявка №${id} отклонена`)
      await reload()
    }
  }
  if (!o) return <p className="text-[13px] text-muted">Загрузка…</p>
  return (
    <>
      <div className="mb-6 grid grid-cols-5 gap-3">
        <Stat label="пользователей" value={o.users} />
        <Stat label="за неделю" value={o.week} />
        <Stat label="подписаны на версии" value={o.notify} />
        <Stat label="на беты" value={o.betaNotify} />
        <Stat label="активных подписок" value={o.activeSubs} />
      </div>
      <div className="mb-6 grid grid-cols-5 gap-3">
        <Stat label="звёзд получено (без возвратов)" value={`${o.stars} ⭐`} />
      </div>
      <Group title={`Новые заявки: ${o.orders.length}`}>
        {o.orders.length === 0 && <p className="px-4 py-3 text-[13px] text-muted">Новых заявок нет.</p>}
        {o.orders.map((r) => (
          <Row key={r.id} label={`№${r.id} · ${r.tierName} — $${r.price}`} hint={`${r.userName} · ${date(r.at)}`}>
            <Button size="sm" variant="ghost" onClick={() => onOpen(r.user)}>Карточка</Button>
            <Button size="sm" variant="ghost" onClick={() => act(r.id, 'no')}>Отклонить</Button>
            <Button size="sm" variant="primary" onClick={() => act(r.id, 'ok')}>Оплачено — выдать код</Button>
          </Row>
        ))}
      </Group>
      <Group title="Последние оплаты звёздами">
        {o.paid.length === 0 && <p className="px-4 py-3 text-[13px] text-muted">Оплат звёздами пока не было.</p>}
        {o.paid.map((r) => (
          <Row key={r.id} label={`№${r.id} · ${r.tierName} — ${r.paidStars} ⭐${r.refunded ? ' · возвращено' : ''}`} hint={`${r.userName} · ${date(r.paid)}`}>
            <Button size="sm" variant="ghost" onClick={() => onOpen(r.user)}>Карточка</Button>
          </Row>
        ))}
      </Group>
      <Group title="Версии">
        <Row label="Релиз" hint={o.versions.stable ?? '—'}><span /></Row>
        <Row label="Последняя бета" hint={o.versions.beta ?? '—'}><span /></Row>
        <Row label="Сборка беты" hint={o.building ? 'идёт сейчас' : 'не идёт'}>
          <Button size="sm" disabled={busy} onClick={reload}><RefreshCw size={13} /> Обновить</Button>
        </Row>
      </Group>
    </>
  )
}

function Users({ onOpen }: { onOpen: (id: number) => void }) {
  const { data: list } = useLoad<AdminUser[]>(api.admin.users)
  const [q, setQ] = useState('')
  const [only, setOnly] = useState<'all' | 'subs'>('all')
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase().replace(/^@/, '')
    return (list ?? []).filter((u) => (only === 'all' || u.supporter) && (!s || u.name.toLowerCase().includes(s) || u.username.toLowerCase().includes(s) || String(u.id).includes(s)))
  }, [list, q, only])
  return (
    <>
      <div className="mb-4 flex items-center gap-3">
        <Input className="w-72" placeholder="Имя, @ник или id" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Поиск пользователя" />
        <Segmented label="Кого показать" value={only} onChange={setOnly} options={[{ value: 'all', label: 'Все' }, { value: 'subs', label: 'Подписчики' }]} />
        <span className="ml-auto text-[12px] text-muted">{shown.length} из {list?.length ?? 0}</span>
      </div>
      <Group>
        {!list && <p className="px-4 py-3 text-[13px] text-muted">Загрузка…</p>}
        {list && shown.length === 0 && <p className="px-4 py-3 text-[13px] text-muted">Никого не нашлось.</p>}
        {shown.slice(0, 200).map((u) => (
          <button key={u.id} onClick={() => onOpen(u.id)} className="flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-hover">
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-1.5 text-[13px] font-medium">
                <span className="truncate">{u.name || 'Без имени'}</span>
                {u.supporter && <BadgeCheck size={14} className="shrink-0 text-accent" aria-label="Подписчик" />}
              </span>
              <span className="block truncate text-[12px] text-muted">{u.username ? `@${u.username} · ` : ''}{u.id}</span>
            </span>
            <span className="shrink-0 text-[12px] text-muted">был {date(u.seen)}</span>
          </button>
        ))}
      </Group>
    </>
  )
}

function Subs({ onOpen }: { onOpen: (id: number) => void }) {
  const { data: list } = useLoad<AdminSub[]>(api.admin.subs)
  return (
    <Group title={`Выданные коды: ${list?.length ?? 0}`}>
      {list?.length === 0 && <p className="px-4 py-3 text-[13px] text-muted">Через бота ещё не выдано ни одного кода.</p>}
      {list?.map((s) => (
        <Row key={s.id} label={`${s.userName ?? s.user} · ${s.tierName}`} hint={`${subState(s)} · до ${day(s.expires)} · выдан ${date(s.issued)} · ${s.id}`}>
          <Button size="sm" variant="ghost" onClick={() => onOpen(s.user)}>Карточка</Button>
        </Row>
      ))}
    </Group>
  )
}

function UserCard({ id, onClose }: { id?: number; onClose: () => void }) {
  const { attempt, toast } = useApp()
  const [u, setU] = useState<AdminUserCard>()
  const [tiers, setTiers] = useState<AdminOverview['tiers']>([])
  const [tier, setTier] = useState('m1')
  const [msg, setMsg] = useState('')
  const [confirm, setConfirm] = useState<AdminSub>()
  const [refundOf, setRefundOf] = useState<AdminOrder>()
  const load = useCallback(async () => {
    if (id === undefined) return
    const r = await attempt(() => api.admin.user(id))
    if (r) setU(r)
  }, [id, attempt])
  useEffect(() => {
    setU(undefined)
    setMsg('')
    void load()
    void api.admin.overview().then((o) => setTiers(o.tiers), () => undefined)
  }, [load])
  const revoke = async (s: AdminSub) => {
    setConfirm(undefined)
    if (await attempt(async () => (await api.admin.revoke(s.id), true))) {
      toast('Подписка отменена. Лаунчер перестанет принимать код в течение суток')
      await load()
    }
  }
  return (
    <>
      <Modal open={id !== undefined} onClose={onClose} title={u ? u.name || 'Пользователь' : 'Пользователь'} width={560}>
        {!u ? (
          <p className="text-[13px] text-muted">Загрузка…</p>
        ) : (
          <div className="flex flex-col gap-4 text-[13px]">
            <p className="text-muted">
              {u.username ? `@${u.username} · ` : ''}id {u.id} · с нами с {date(u.joined)} · был {date(u.seen)} · уведомления: {{ off: 'выключены', release: 'версии', beta: 'версии и беты' }[u.notify]}
            </p>
            <section>
              <h3 className="mb-1.5 text-[12px] font-medium text-muted">Подписки</h3>
              {u.subs.length === 0 && <p className="text-muted">Нет.</p>}
              {u.subs.map((s) => (
                <div key={s.id} className="mb-1.5 flex items-center gap-3 rounded-[12px] border border-line px-3 py-2">
                  <span className="flex-1">
                    <b>{s.tierName}</b> · {subState(s)} · до {day(s.expires)}
                    <span className="block font-mono text-[11px] text-muted">{s.id}</span>
                  </span>
                  {s.active && <Button size="sm" variant="ghost" onClick={() => setConfirm(s)}>Отменить подписку</Button>}
                </div>
              ))}
            </section>
            {u.orders.length > 0 && (
              <section>
                <h3 className="mb-1.5 text-[12px] font-medium text-muted">Заявки</h3>
                {u.orders.map((o) => (
                  <div key={o.id} className="mb-1.5 flex items-center gap-3 rounded-[12px] border border-line px-3 py-2">
                    <span className="flex-1">
                      №{o.id} · <b>{o.tierName}</b> · {o.refunded ? 'звёзды возвращены' : o.paidByStars ? `оплачен ${o.paidStars} ⭐` : { new: 'ждёт оплаты по заявке', pay: 'счёт не оплачен', done: 'выдан код', rejected: 'отклонена' }[o.status]}
                      <span className="block text-[11px] text-muted">{date(o.paid ?? o.at)}</span>
                    </span>
                    {o.paidByStars && !o.refunded && <Button size="sm" variant="ghost" onClick={() => setRefundOf(o)}>Вернуть звёзды</Button>}
                  </div>
                ))}
              </section>
            )}
            <section className="flex items-center gap-2">
              <Select className="w-44" label="Тариф" value={tier} onChange={setTier} options={tiers.map((x) => ({ value: x.id, label: `${x.name} — ${x.stars} ⭐` }))} />
              <Button onClick={async () => { const r = await attempt(() => api.admin.issue(u.id, tier)); if (r) { toast(`Код выдан и отправлен, id ${r.id}`); await load() } }}>Выдать код</Button>
            </section>
            <section>
              <h3 className="mb-1.5 text-[12px] font-medium text-muted">Написать в Telegram</h3>
              <Textarea rows={3} value={msg} onChange={(e) => setMsg(e.target.value)} placeholder="Сообщение придёт от бота с пометкой «Сообщение от разработчика»" />
              <Button className="mt-2" disabled={!msg.trim()} onClick={async () => { if (await attempt(async () => (await api.admin.message(u.id, msg), true))) { setMsg(''); toast('Отправлено') } }}>
                <Send size={13} /> Отправить
              </Button>
            </section>
          </div>
        )}
      </Modal>
      <Modal
        open={!!refundOf}
        onClose={() => setRefundOf(undefined)}
        title="Вернуть звёзды?"
        footer={<><Button variant="ghost" onClick={() => setRefundOf(undefined)}>Нет</Button><Button variant="primary" onClick={async () => { const o = refundOf; setRefundOf(undefined); if (o && (await attempt(async () => (await api.admin.refund(o.id), true)))) { toast('Звёзды возвращены, код отменён'); await load() } }}>Да, вернуть</Button></>}
      >
        <p className="text-[13px]">{refundOf?.paidStars} ⭐ по заказу №{refundOf?.id} вернутся покупателю, а его код будет отменён.</p>
      </Modal>
      <Modal
        open={!!confirm}
        onClose={() => setConfirm(undefined)}
        title="Отменить подписку?"
        footer={<><Button variant="ghost" onClick={() => setConfirm(undefined)}>Нет</Button><Button variant="primary" onClick={() => confirm && revoke(confirm)}>Да, отменить</Button></>}
      >
        <p className="text-[13px]">Подписка «{confirm?.tierName}» будет отменена, код попадёт в список отзыва на сайте. Пользователь получит сообщение об отмене, а лаунчер перестанет принимать код в течение суток.</p>
      </Modal>
    </>
  )
}

function Broadcast() {
  const { attempt, toast } = useApp()
  const [text, setText] = useState('')
  const [ask, setAsk] = useState(false)
  const send = async () => {
    setAsk(false)
    const r = await attempt(() => api.admin.broadcast(text))
    if (r) {
      setText('')
      toast(`Рассылка запущена: ${r.to} получателей. Итог придёт в Telegram`)
    }
  }
  return (
    <Group title="Рассылка всем пользователям бота">
      <div className="p-4">
        <Textarea rows={6} value={text} onChange={(e) => setText(e.target.value)} placeholder="Текст сообщения. Фото и видео можно разослать из Telegram: «📣 Рассылка» в админ-панели бота." />
        <Button className="mt-3" variant="primary" disabled={!text.trim()} onClick={() => setAsk(true)}><Send size={13} /> Разослать</Button>
      </div>
      <Modal open={ask} onClose={() => setAsk(false)} title="Разослать всем?" footer={<><Button variant="ghost" onClick={() => setAsk(false)}>Отмена</Button><Button variant="primary" onClick={send}>Разослать</Button></>}>
        <p className="whitespace-pre-wrap text-[13px]">{text}</p>
      </Modal>
    </Group>
  )
}

function Beta() {
  const { attempt, toast } = useApp()
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)
  return (
    <Group title="Собрать бету">
      <div className="p-4">
        <p className="mb-3 text-[12px] text-muted">Бета собирается на GitHub из текущей ветки main и выходит как пре-релиз. Её получат поддерживающие с включёнными бета-версиями. Ход сборки бот покажет в Telegram.</p>
        <Textarea rows={4} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Что нового в этой бете" />
        <Button
          className="mt-3"
          variant="primary"
          disabled={busy}
          onClick={async () => {
            setBusy(true)
            const r = await attempt(() => api.admin.beta(notes))
            setBusy(false)
            if (r) {
              setNotes('')
              toast(`Сборка ${r.version} запущена. Ход сборки в Telegram`)
            }
          }}
        >
          Собрать бету
        </Button>
      </div>
    </Group>
  )
}
