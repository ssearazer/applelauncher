import { ChevronRight, Heart } from 'lucide-react'
import { useEffect, useState } from 'react'
import { api, useApp } from '../state'
import { Button, Modal } from '../ui'

type Person = { id: number; nick: string; avatar: number; months: number; role?: 'owner' | 'admin' | 'life' | 'year' }
const SITE = 'https://applelauncher.site'

/** The person's status: admin in red like the badge by the name, supporters in the accent colour. */
function RoleTag({ role }: { role?: Person['role'] }) {
  const { t } = useApp()
  if (!role) return null
  return role === 'owner' ? (
    <span className="rounded-full border border-[#ffd60a]/60 bg-[#ffd60a]/15 px-1.5 py-px text-[10px] font-semibold text-[#ffd60a]">{t('badge.owner')}</span>
  ) : role === 'admin' ? (
    <span className="rounded-full border border-[#ff453a]/60 bg-[#ff453a]/15 px-1.5 py-px text-[10px] font-semibold text-[#ff6961]">{t('thanks.role.admin')}</span>
  ) : (
    <span className="rounded-full border border-accent/50 px-1.5 py-px text-[10px] font-semibold text-accent">{t(`thanks.role.${role}`)}</span>
  )
}

function Face({ p, size, className }: { p: Person; size: number; className?: string }) {
  const style = { width: size, height: size }
  return p.avatar ? (
    <img src={`${SITE}/api/acc/avatar/${p.id}?v=${p.avatar}`} alt="" style={style} className={'rounded-full object-cover ' + (className ?? '')} />
  ) : (
    <span style={style} className={'grid place-items-center rounded-full bg-hover text-[12px] font-semibold ' + (className ?? '')}>{p.nick.slice(0, 1).toUpperCase()}</span>
  )
}

/** The way into «Thanks» on the cosmetics page: the first faces of the list and how many people are in it. */
export function ThanksCard() {
  const { t } = useApp()
  const [open, setOpen] = useState(false)
  const [people, setPeople] = useState<Person[]>()
  useEffect(() => {
    void api.account.credits().then((r) => setPeople(r.people), () => setPeople([]))
  }, [])
  const faces = (people ?? []).slice(0, 5)
  return (
    <>
      <button onClick={() => setOpen(true)} className="group mt-4 flex w-full items-center gap-4 rounded-[14px] border border-line bg-gradient-to-r from-accent/10 to-transparent p-4 text-left transition-colors hover:bg-hover">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-accent/15 text-accent">
          <Heart size={18} strokeWidth={1.8} fill="currentColor" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[14px] font-semibold">{t('thanks.cardTitle')}</span>
          <span className="block truncate text-[12px] text-muted">{people?.length ? t('thanks.cardCount', { n: people.length }) : t('thanks.cardHint')}</span>
        </span>
        {faces.length > 0 && (
          <span className="flex shrink-0 -space-x-2" aria-hidden>
            {faces.map((p) => <Face key={p.id} p={p} size={28} className="ring-2 ring-surface" />)}
          </span>
        )}
        <ChevronRight size={16} className="shrink-0 text-muted transition-transform group-hover:translate-x-0.5" aria-hidden />
      </button>
      <ThanksDialog open={open} onClose={() => setOpen(false)} />
    </>
  )
}

/** «Thanks»: supporters with a year or lifetime code who chose to be listed (the same list as applelauncher.site/thanks). */
export function ThanksDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t, attempt, settings: s } = useApp()
  const [people, setPeople] = useState<Person[]>()
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    if (!open) return
    setFailed(false)
    void api.account.credits().then((r) => setPeople(r.people), () => setFailed(true))
  }, [open])
  const page = s.language === 'en' ? '/thanks-en.html' : '/thanks.html'
  return (
    <Modal open={open} onClose={onClose} title={t('thanks.title')} width={560} footer={<Button variant="primary" onClick={onClose}>{t('common.close')}</Button>}>
      <p className="mb-4 text-[13px] text-muted">{t('thanks.lead')}</p>
      {failed ? (
        <p className="text-[13px] text-muted">{t('thanks.error')}</p>
      ) : !people ? (
        <p className="text-[13px] text-muted">…</p>
      ) : people.length === 0 ? (
        <p className="rounded-[12px] border border-dashed border-line p-4 text-[13px] text-muted">{t('thanks.empty')}</p>
      ) : (
        <ul className="grid max-h-[340px] grid-cols-3 gap-2 overflow-y-auto">
          {people.map((p) => (
            <li key={p.id}>
              <button onClick={() => attempt(() => api.app.openLink(`${SITE}/${s.language === 'en' ? 'forum-en' : 'forum'}.html#/u/${p.id}`))} className="flex w-full flex-col items-center gap-1.5 rounded-[12px] border border-line p-3 text-[12.5px] transition-colors hover:bg-hover">
                <Face p={p} size={40} />
                <span className="max-w-full truncate font-medium">{p.nick}</span>
                <RoleTag role={p.role} />
                {p.months > 0 && <span className="text-[11px] text-muted">{t('thanks.months', { n: p.months })}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-4 flex items-center gap-1.5 text-[12px] text-muted">
        <Heart size={12} aria-hidden /> {t('thanks.how')}{' '}
        <button className="underline" onClick={() => attempt(() => api.app.openLink(SITE + page))}>{t('thanks.site')}</button>
      </p>
    </Modal>
  )
}
