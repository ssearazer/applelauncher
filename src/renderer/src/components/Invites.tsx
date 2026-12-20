// 2.1 "Server in one click": a link that adds a server, installs its pack and starts the game.
import { useEffect, useState } from 'react'
import { Check, Copy, Link2, Play } from 'lucide-react'
import type { Server } from '../../../shared/servers'
import type { MarketItem } from '../../../shared/types'
import type { InviteInfo } from '../../../main/invites'
import { api, useApp } from '../state'
import { Button, Input, Modal, cx } from '../ui'

/** The owner of a server makes a link for it: with a pack from the marketplace, a game version, or neither. */
export function InviteCreateDialog({ server, onClose }: { server?: Server; onClose: () => void }) {
  const { settings, attempt, toast } = useApp()
  const L = (ru: string, eng: string) => (settings.language === 'en' ? eng : ru)
  const [packs, setPacks] = useState<MarketItem[]>()
  const [signedIn, setSignedIn] = useState<boolean>()
  const [pack, setPack] = useState<number>()
  const [mc, setMc] = useState('')
  const [about, setAbout] = useState('')
  const [link, setLink] = useState<string>()
  const [busy, setBusy] = useState(false)
  const open = !!server

  useEffect(() => {
    if (!open) return
    setLink(undefined)
    setPack(undefined)
    setMc('')
    setAbout('')
    void api.account.get().then(async (a) => {
      setSignedIn(!!a)
      if (a) setPacks((await api.market.mine().catch(() => ({ items: [] }))).items)
    }, () => setSignedIn(false))
  }, [open, server?.id])

  const create = async () => {
    if (!server) return
    setBusy(true)
    const r = await attempt(() => api.invites.create({ name: server.name, address: server.address, pack, minecraft: !pack && mc.trim() ? mc.trim() : undefined, about: about.trim() || undefined }))
    setBusy(false)
    if (r) setLink(r.link)
  }
  const copy = async () => {
    if (!link) return
    await navigator.clipboard.writeText(link)
    toast(L('Ссылка скопирована', 'Link copied'))
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={L('Пригласить на сервер', 'Invite to the server')}
      width={500}
      footer={link
        ? <><Button onClick={onClose}>{L('Готово', 'Done')}</Button><Button variant="primary" onClick={() => void copy()}><Copy size={14} /> {L('Копировать ссылку', 'Copy link')}</Button></>
        : <><Button onClick={onClose}>{L('Отмена', 'Cancel')}</Button><Button variant="primary" disabled={busy || !signedIn} onClick={() => void create()}><Link2 size={14} /> {L('Сделать ссылку', 'Make a link')}</Button></>}
    >
      {link ? (
        <div className="flex flex-col gap-3 pt-1">
          <p className="text-[13px] text-muted">{L('Отправь ссылку игрокам. По ней AppleLauncher сам добавит сервер, поставит нужную сборку и запустит игру.', 'Send it to players. AppleLauncher adds the server, installs the pack and starts the game by itself.')}</p>
          <button onClick={() => void copy()} className="truncate rounded-[12px] bg-hover px-3 py-2.5 text-left font-mono text-[13px]">{link}</button>
        </div>
      ) : signedIn === false ? (
        <p className="pt-1 text-[13px] text-muted">{L('Войди в аккаунт applelauncher.site в разделе «Аккаунт»: ссылка принадлежит твоему аккаунту.', 'Sign in to applelauncher.site under Account: the link belongs to your account.')}</p>
      ) : (
        <div className="flex flex-col gap-3 pt-1">
          <p className="text-[13px] text-muted">{server?.name} · {server?.address}</p>
          <div className="flex flex-col gap-1.5">
            <span className="text-[12px] font-medium text-muted">{L('Сборка для сервера', 'Pack for the server')}</span>
            <div className="flex max-h-[180px] flex-col gap-1 overflow-y-auto">
              <Choice on={pack === undefined} onClick={() => setPack(undefined)} title={L('Без сборки', 'No pack')} text={L('Игрок заходит той сборкой, что выбрана, или чистой версией ниже', 'The player joins with their selected pack, or the plain version below')} />
              {packs?.map((p) => (
                <Choice key={p.id} on={pack === p.id} onClick={() => setPack(p.id)} title={p.title} text={`${p.minecraft} · ${p.loader} · ${p.mods} ${L('модов', 'mods')}`} />
              ))}
            </div>
            {packs && packs.length === 0 && <span className="text-[12px] text-muted">{L('Чтобы игроки получили моды сервера, выложи сборку в «Сборки игроков» (можно «только по ссылке»).', 'To hand players the server mods, publish the pack in the player market (link-only works).')}</span>}
          </div>
          {pack === undefined && (
            <label className="flex flex-col gap-1.5">
              <span className="text-[12px] font-medium text-muted">{L('Версия игры (необязательно)', 'Game version (optional)')}</span>
              <Input value={mc} onChange={(e) => setMc(e.target.value.replace(/[^\w.\-]/g, '').slice(0, 20))} placeholder="1.21.4" />
            </label>
          )}
          <label className="flex flex-col gap-1.5">
            <span className="text-[12px] font-medium text-muted">{L('Пара слов (необязательно)', 'A few words (optional)')}</span>
            <Input value={about} onChange={(e) => setAbout(e.target.value.slice(0, 300))} placeholder={L('Выживание с друзьями, вайп раз в месяц', 'Survival with friends, monthly wipe')} />
          </label>
        </div>
      )}
    </Modal>
  )
}

function Choice({ on, onClick, title, text }: { on: boolean; onClick: () => void; title: string; text: string }) {
  return (
    <button onClick={onClick} className={cx('flex items-center gap-3 rounded-[12px] border px-3 py-2 text-left', on ? 'border-accent' : 'border-line hover:bg-hover')}>
      <span className={cx('flex h-4 w-4 shrink-0 items-center justify-center rounded-full border', on ? 'border-accent bg-accent text-white' : 'border-line')}>{on && <Check size={10} />}</span>
      <span className="min-w-0">
        <span className="block truncate text-[13px] font-medium">{title}</span>
        <span className="block truncate text-[11px] text-muted">{text}</span>
      </span>
    </button>
  )
}

/** A player opened an invite link (applelauncher://join/<code> from the site): what it is, and one Play button. */
export function InviteOpenDialog() {
  const { settings, attempt, reloadInstances, reloadServers, jobs } = useApp()
  const L = (ru: string, eng: string) => (settings.language === 'en' ? eng : ru)
  const [code, setCode] = useState<string>()
  const [info, setInfo] = useState<InviteInfo>()
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    void api.invites.startCode().then((c) => c && setCode(c), () => undefined)
    return api.invites.onOpen(setCode)
  }, [])
  useEffect(() => {
    setInfo(undefined)
    if (!code) return
    void attempt(() => api.invites.info(code)).then((i) => (i ? setInfo(i) : setCode(undefined)))
  }, [code]) // eslint-disable-line react-hooks/exhaustive-deps

  const close = () => setCode(undefined)
  const play = async () => {
    if (!code) return
    setBusy(true)
    const r = await attempt(() => api.invites.join(code))
    setBusy(false)
    if (!r) return
    await Promise.all([reloadInstances(), reloadServers()])
    close()
  }
  const job = jobs.join

  return (
    <Modal
      open={!!code && !!info}
      onClose={close}
      title={info?.name ?? ''}
      footer={<><Button onClick={close}>{L('Не сейчас', 'Not now')}</Button><Button variant="primary" disabled={busy} onClick={() => void play()}><Play size={14} /> {busy ? (job?.title ?? L('Готовлю…', 'Getting ready…')) : L('Играть', 'Play')}</Button></>}
    >
      {info && (
        <div className="flex flex-col gap-2 pt-1 text-[13px]">
          <div className="text-muted">{info.address}{info.author.nick ? ` · ${L('приглашает', 'from')} ${info.author.nick}` : ''}</div>
          {info.about && <p>{info.about}</p>}
          <div className="rounded-[12px] bg-hover px-3 py-2.5">
            {info.pack
              ? <>{L('Поставим сборку', 'Installs the pack')} <b>{info.pack.title}</b> · {info.pack.minecraft} · {info.pack.loader} · {info.pack.mods} {L('модов', 'mods')}</>
              : info.minecraft ? <>{L('Поставим Minecraft', 'Installs Minecraft')} <b>{info.minecraft}</b></> : L('Зайдём выбранной сборкой', 'Joins with your selected pack')}
          </div>
          <p className="text-[12px] text-muted">{L('Сервер добавится в список, а игра сразу подключится к нему.', 'The server is added to your list and the game connects right away.')}</p>
        </div>
      )}
    </Modal>
  )
}
