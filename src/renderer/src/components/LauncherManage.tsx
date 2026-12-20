// 2.1: running a published launcher after the build: news on its home, a one-time message, going back to an earlier
// update, the beta channel, co-authors and the launcher's own Telegram bot.
import { useState } from 'react'
import { Bell, Bot, FlaskConical, History, Newspaper, Trash2, UserPlus, Users } from 'lucide-react'
import type { HubLauncher, HubManage } from '../../../main/launcher-hub'
import { api, useApp } from '../state'
import { Button, Input, Modal, Segmented, Toggle, cx } from '../ui'

type Managed = HubLauncher & { manage?: HubManage }
type Tab = 'news' | 'notice' | 'versions' | 'team' | 'bot'

const when = (t: number, en: boolean) => new Date(t).toLocaleString(en ? 'en-GB' : 'ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

export function ManageDialog({ l, open, onClose, onChanged }: { l: Managed; open: boolean; onClose: () => void; onChanged: (l: Managed) => void }) {
  const { settings } = useApp()
  const en = settings.language === 'en'
  const L = (ru: string, eng: string) => (en ? eng : ru)
  const [tab, setTab] = useState<Tab>('news')
  const m = l.manage
  const own = !l.team
  const tabs: { value: Tab; label: string }[] = [
    { value: 'news', label: L('Новости', 'News') },
    { value: 'notice', label: L('Уведомление', 'Notice') },
    { value: 'versions', label: L('Версии', 'Versions') },
    ...(own ? [{ value: 'team' as const, label: L('Соавторы', 'Co-authors') }, { value: 'bot' as const, label: 'Telegram' }] : [])
  ]
  return (
    <Modal open={open} onClose={onClose} title={`${L('Управление', 'Manage')}: ${l.name}`} width={620}>
      <div className="flex flex-col gap-4 pt-1">
        <Segmented label={L('Раздел', 'Section')} value={tab} onChange={setTab} options={tabs} />
        {!m ? null : tab === 'news' ? <NewsTab l={l} m={m} L={L} en={en} onChanged={onChanged} /> : tab === 'notice' ? <NoticeTab l={l} m={m} L={L} onChanged={onChanged} />
          : tab === 'versions' ? <VersionsTab l={l} m={m} L={L} en={en} onChanged={onChanged} /> : tab === 'team' ? <TeamTab l={l} m={m} L={L} onChanged={onChanged} /> : <BotTab l={l} m={m} L={L} onChanged={onChanged} />}
      </div>
    </Modal>
  )
}

type TabProps = { l: Managed; m: HubManage; L: (ru: string, en: string) => string; onChanged: (l: Managed) => void }
const area = 'resize-none rounded-[12px] border border-line bg-transparent px-3 py-2 text-[13px] outline-none focus:border-accent'

function NewsTab({ l, m, L, en, onChanged }: TabProps & { en: boolean }) {
  const { attempt, toast } = useApp()
  const [text, setText] = useState('')
  const [bot, setBot] = useState(true)
  const post = async () => {
    const r = await attempt(() => api.hub.news(l.slug, text.trim(), bot))
    if (!r) return
    setText('')
    onChanged(r)
    toast(L('Новость вышла: игроки увидят её на главной', 'Posted: players see it on Home'))
  }
  return (
    <div className="flex flex-col gap-3">
      <p className="text-[12px] text-muted">{L('Новость появится на главной у всех игроков при следующем запуске. Пересобирать лаунчер не нужно.', 'The post shows on every player\'s Home on their next start. No rebuild needed.')}</p>
      <textarea value={text} onChange={(e) => setText(e.target.value.slice(0, 1000))} rows={3} placeholder={L('Например: в субботу вайп и новый ивент!', 'For example: wipe and a new event on Saturday!')} className={area} />
      {m.bot && <Toggle label={L(`Отправить и в бота @${m.bot.username}`, `Also send to @${m.bot.username}`)} checked={bot} onChange={setBot} />}
      <Button variant="primary" className="self-start" disabled={text.trim().length < 2} onClick={() => void post()}><Newspaper size={14} /> {L('Опубликовать', 'Post')}</Button>
      {m.news.length > 0 && (
        <ul className="flex flex-col gap-1.5 border-t border-line pt-3">
          {m.news.map((n) => (
            <li key={n.id} className="flex items-start gap-2 rounded-[12px] bg-hover px-3 py-2">
              <div className="min-w-0 flex-1">
                <div className="text-[11px] text-muted">{when(n.at, en)}</div>
                <div className="whitespace-pre-wrap text-[13px]">{n.text}</div>
              </div>
              <Button size="sm" variant="ghost" aria-label={L('Удалить', 'Delete')} onClick={async () => { const r = await attempt(() => api.hub.newsRemove(l.slug, n.id)); if (r) onChanged(r) }}><Trash2 size={13} /></Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function NoticeTab({ l, m, L, onChanged }: TabProps) {
  const { attempt, toast } = useApp()
  const [text, setText] = useState('')
  const [bot, setBot] = useState(false)
  const send = async (t: string) => {
    const r = await attempt(() => api.hub.notice(l.slug, t, bot))
    if (!r) return
    setText('')
    onChanged(r)
    toast(t ? L('Уведомление отправлено', 'Notice sent') : L('Уведомление убрано', 'Notice removed'))
  }
  return (
    <div className="flex flex-col gap-3">
      <p className="text-[12px] text-muted">{L('Короткое сообщение в окне поверх лаунчера. Каждый игрок увидит его один раз, при следующем запуске.', 'A short message in a window over the launcher. Every player sees it once, on their next start.')}</p>
      {m.notice && (
        <div className="flex items-start gap-2 rounded-[12px] border border-accent/50 px-3 py-2">
          <Bell size={14} className="mt-0.5 shrink-0 text-accent" />
          <div className="min-w-0 flex-1 text-[13px]">{m.notice.text}</div>
          <Button size="sm" variant="ghost" onClick={() => void send('')}>{L('Убрать', 'Remove')}</Button>
        </div>
      )}
      <textarea value={text} onChange={(e) => setText(e.target.value.slice(0, 400))} rows={2} placeholder={L('Например: сервер снова работает!', 'For example: the server is back up!')} className={area} />
      {m.bot && <Toggle label={L(`Отправить и в бота @${m.bot.username}`, `Also send to @${m.bot.username}`)} checked={bot} onChange={setBot} />}
      <Button variant="primary" className="self-start" disabled={text.trim().length < 2} onClick={() => void send(text.trim())}><Bell size={14} /> {L('Отправить игрокам', 'Send to players')}</Button>
    </div>
  )
}

function VersionsTab({ l, m, L, en, onChanged }: TabProps & { en: boolean }) {
  const { attempt, toast } = useApp()
  const [sure, setSure] = useState<number>()
  const note = (n: string) =>
    n === 'beta' ? L('для тестеров', 'testers') : n === 'beta-all' ? L('тестеры → все', 'testers → all') : n.startsWith('back:') ? L(`возврат к #${n.slice(5)}`, `back to #${n.slice(5)}`) : ''
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-2 rounded-[14px] border border-line p-3">
        <div className="flex items-center gap-2 text-[13px] font-medium"><FlaskConical size={14} /> {L('Бета-канал', 'Beta channel')}</div>
        <p className="text-[12px] text-muted">
          {L('В карточке публикации включи «Сначала тестерам» — обновление получат только игроки с кодом. Код они вводят на главной своего лаунчера («Код тестера»).',
            'Turn on "Testers first" when publishing: only players with the code get the update. They enter it on their launcher\'s Home ("Tester code").')}
        </p>
        {m.beta.code && <div className="text-[13px]">{L('Код тестера', 'Tester code')}: <b className="font-mono tracking-wider select-all">{m.beta.code}</b></div>}
        {m.beta.rev > 0 && (
          <Button variant="primary" size="sm" className="self-start" onClick={async () => { const r = await attempt(() => api.hub.promote(l.slug)); if (r) { onChanged(r); toast(L('Бета-версия ушла всем игрокам', 'The beta went out to everyone')) } }}>
            {L(`Выпустить #${m.beta.rev} для всех`, `Release #${m.beta.rev} to everyone`)}
          </Button>
        )}
      </div>
      <div className="flex items-center gap-2 text-[13px] font-medium"><History size={14} /> {L('История обновлений', 'Update history')}</div>
      <p className="-mt-2 text-[12px] text-muted">{L('Неудачное обновление? Верни прошлое: оно выйдет как новое, и все лаунчеры вернутся к нему сами.', 'A bad update? Go back: it goes out as a new one and every launcher returns to it by itself.')}</p>
      <ul className="flex flex-col gap-1">
        {m.revs.map((r) => (
          <li key={r.rev} className="flex items-center gap-2 rounded-[10px] px-3 py-1.5 hover:bg-hover">
            <span className="w-10 font-mono text-[13px]">#{r.rev}</span>
            <span className="text-[12px] text-muted">{when(r.created, en)}</span>
            {note(r.note) && <span className="rounded-full border border-line px-2 text-[11px] text-muted">{note(r.note)}</span>}
            {r.rev === l.rev ? (
              <span className="ml-auto text-[12px] text-accent">{L('у игроков сейчас', 'live now')}</span>
            ) : r.note !== 'beta' || r.rev < l.rev ? (
              <Button size="sm" variant="ghost" className={cx('ml-auto', sure === r.rev && 'text-[#ff9f0a]')} onClick={async () => {
                if (sure !== r.rev) return setSure(r.rev)
                setSure(undefined)
                const x = await attempt(() => api.hub.rollback(l.slug, r.rev))
                if (x) { onChanged(x); toast(L(`Игроки вернутся к #${r.rev} при следующем запуске`, `Players go back to #${r.rev} on their next start`)) }
              }}>
                {sure === r.rev ? L('Точно вернуть?', 'Go back?') : L('Вернуть', 'Go back')}
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  )
}

function TeamTab({ l, m, L, onChanged }: TabProps) {
  const { attempt } = useApp()
  const [nick, setNick] = useState('')
  const change = async (n: string, remove: boolean) => {
    const r = await attempt(() => api.hub.team(l.slug, n, remove))
    if (r) { onChanged(r); setNick('') }
  }
  return (
    <div className="flex flex-col gap-3">
      <p className="text-[12px] text-muted">{L('Соавторы выпускают обновления, пишут новости и видят статистику. Удалить лаунчер, менять соавторов и бота можешь только ты. До 5 человек.', 'Co-authors release updates, post news and see the numbers. Only you can delete the launcher or change co-authors and the bot. Up to 5 people.')}</p>
      <div className="flex gap-2">
        <Input value={nick} onChange={(e) => setNick(e.target.value.slice(0, 21))} placeholder={L('Ник на applelauncher.site', 'Nickname on applelauncher.site')} className="flex-1" />
        <Button variant="primary" disabled={nick.trim().length < 3} onClick={() => void change(nick.trim(), false)}><UserPlus size={14} /> {L('Добавить', 'Add')}</Button>
      </div>
      {m.team.length === 0 ? <p className="text-[12px] text-muted">{L('Пока никого.', 'Nobody yet.')}</p> : (
        <ul className="flex flex-col gap-1">
          {m.team.map((p) => (
            <li key={p.id} className="flex items-center gap-2 rounded-[10px] bg-hover px-3 py-1.5 text-[13px]">
              <Users size={13} className="text-muted" /> {p.nick}
              <Button size="sm" variant="ghost" className="ml-auto" onClick={() => void change(p.nick, true)}>{L('Убрать', 'Remove')}</Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function BotTab({ l, m, L, onChanged }: TabProps) {
  const { attempt, toast } = useApp()
  const [token, setToken] = useState('')
  const ok = /^\d{5,12}:[\w-]{30,60}$/.test(token.trim())
  if (m.bot)
    return (
      <div className="flex flex-col gap-3">
        <div className="flex items-center gap-3 rounded-[14px] border border-accent/50 p-3">
          <Bot size={18} className="text-accent" />
          <div className="min-w-0 flex-1">
            <button className="text-[14px] font-semibold text-accent hover:underline" onClick={() => window.open(`https://t.me/${m.bot!.username}`)}>@{m.bot.username}</button>
            <div className="text-[12px] text-muted">{L(`Подписчиков: ${m.bot.subs}`, `Subscribers: ${m.bot.subs}`)}</div>
          </div>
          <Button size="sm" variant="ghost" onClick={async () => { const r = await attempt(() => api.hub.botRemove(l.slug)); if (r) onChanged(r) }}>{L('Отключить', 'Disconnect')}</Button>
        </div>
        <p className="text-[12px] text-muted">
          {L('Бот уже работает: /start подписывает на новости и даёт ссылку на скачивание, /status показывает, онлайн ли сервер, /news — последние новости. Новости из вкладки «Новости» приходят подписчикам сами.',
            'The bot is live: /start subscribes to news and gives the download link, /status shows whether the server is up, /news shows the latest posts. Posts from the News tab reach subscribers by themselves.')}
        </p>
      </div>
    )
  return (
    <div className="flex flex-col gap-3">
      <p className="text-[12px] text-muted">{L('Свой Telegram-бот у лаунчера: игроки подписываются, получают новости, узнают онлайн сервера и ссылку на скачивание. Сервер не нужен — бот работает у нас.', 'Your launcher\'s own Telegram bot: players subscribe, get news, see whether the server is up and get the download link. No server needed: the bot runs on our side.')}</p>
      <ol className="flex list-decimal flex-col gap-1 pl-5 text-[13px]">
        <li>{L('Открой в Telegram ', 'Open ')}<button className="text-accent hover:underline" onClick={() => window.open('https://t.me/BotFather')}>@BotFather</button>{L(' и отправь /newbot', ' in Telegram and send /newbot')}</li>
        <li>{L('Придумай имя и адрес бота (должен заканчиваться на bot)', 'Pick a name and a username ending in bot')}</li>
        <li>{L('Скопируй токен, который пришлёт BotFather, и вставь сюда', 'Copy the token BotFather sends and paste it here')}</li>
      </ol>
      <Input type="password" autoComplete="off" spellCheck={false} value={token} onChange={(e) => setToken(e.target.value.trim())} placeholder="123456789:AA..." aria-label={L('Токен бота', 'Bot token')} />
      <p className="text-[11px] text-muted">{L('Токен хранится на сервере в зашифрованном виде и на этом компьютере не остаётся. Никому его не показывай.', 'The token is stored encrypted on the server and is not kept on this computer. Never show it to anyone.')}</p>
      <Button variant="primary" className="self-start" disabled={!ok} onClick={async () => {
        const r = await attempt(() => api.hub.bot(l.slug, token.trim()))
        setToken('')
        if (r) { onChanged(r); toast(L('Бот подключён!', 'Bot connected!')) }
      }}><Bot size={14} /> {L('Подключить бота', 'Connect bot')}</Button>
    </div>
  )
}
