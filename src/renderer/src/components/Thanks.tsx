import { Heart } from 'lucide-react'
import { useEffect, useState } from 'react'
import { api, useApp } from '../state'
import { Button, Modal } from '../ui'

type Person = { id: number; nick: string; avatar: number; months: number }
const SITE = 'https://applelauncher.site'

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
                {p.avatar ? <img src={`${SITE}/api/acc/avatar/${p.id}?v=${p.avatar}`} alt="" className="size-10 rounded-full object-cover" /> : <span className="grid size-10 place-items-center rounded-full bg-hover font-semibold">{p.nick.slice(0, 1).toUpperCase()}</span>}
                <span className="max-w-full truncate font-medium">{p.nick}</span>
                {p.months > 0 && <span className="text-[11px] text-accent">{t('thanks.months', { n: p.months })}</span>}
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
