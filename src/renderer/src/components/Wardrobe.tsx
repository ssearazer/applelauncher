import { Check, Pencil, Plus, Save, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import type { Account, WardrobeSkin } from '../../../shared/types'
import { api, useApp } from '../state'
import { Button, IconButton, Input, Skeleton, cx } from '../ui'

/** The front of a skin drawn from its texture: head and body, flat, crisp pixels. */
function SkinFront({ data, slim }: { data: string; slim: boolean }) {
  const [url, setUrl] = useState<string>()
  useEffect(() => {
    const img = new Image()
    img.onload = () => {
      const c = document.createElement('canvas')
      c.width = 16
      c.height = 32
      const g = c.getContext('2d')!
      const a = slim ? 3 : 4
      const legacy = img.height === 32
      // base layer, then the outer layer on top (64x64 skins only for arms and legs)
      g.drawImage(img, 8, 8, 8, 8, 4, 0, 8, 8)
      g.drawImage(img, 40, 8, 8, 8, 4, 0, 8, 8)
      g.drawImage(img, 20, 20, 8, 12, 4, 8, 8, 12)
      g.drawImage(img, 44, 20, a, 12, 4 - a, 8, a, 12)
      g.drawImage(img, legacy ? 44 : 36, legacy ? 20 : 52, a, 12, 12, 8, a, 12)
      g.drawImage(img, 4, 20, 4, 12, 4, 20, 4, 12)
      g.drawImage(img, legacy ? 4 : 20, legacy ? 20 : 52, 4, 12, 8, 20, 4, 12)
      if (!legacy) {
        g.drawImage(img, 20, 36, 8, 12, 4, 8, 8, 12)
        g.drawImage(img, 44, 36, a, 12, 4 - a, 8, a, 12)
        g.drawImage(img, 52, 52, a, 12, 12, 8, a, 12)
        g.drawImage(img, 4, 36, 4, 12, 4, 20, 4, 12)
        g.drawImage(img, 4, 52, 4, 12, 8, 20, 4, 12)
      }
      setUrl(c.toDataURL())
    }
    img.src = data
  }, [data, slim])
  return url ? <img src={url} alt="" className="h-[96px] w-[48px]" style={{ imageRendering: 'pixelated' }} /> : <span className="h-[96px] w-[48px]" />
}

/** Skins kept on this computer: save the current one, add files, put any on with one click. */
export function Wardrobe({ account, variant, onWorn }: { account: Account; variant: 'classic' | 'slim'; onWorn: () => void }) {
  const { t, attempt, toast } = useApp()
  const [list, setList] = useState<WardrobeSkin[]>()
  const [busy, setBusy] = useState<string>()
  const [editing, setEditing] = useState<{ id: string; name: string }>()
  const reload = useCallback(async () => setList(await attempt(() => api.wardrobe.list()) ?? []), [attempt])
  useEffect(() => void reload(), [reload])

  const act = async (key: string, fn: () => Promise<unknown>, done?: string) => {
    setBusy(key)
    const ok = await attempt(async () => (await fn(), true))
    setBusy(undefined)
    if (ok) {
      await reload()
      if (done) toast(done)
    }
  }
  return (
    <section className="mt-6">
      <div className="mb-3 flex items-center justify-between gap-3">
        <div>
          <h2 className="text-[15px] font-semibold">{t('wardrobe.title')}</h2>
          <p className="text-[12px] text-muted">{t('wardrobe.text')}</p>
        </div>
        <div className="flex gap-2">
          <Button size="sm" disabled={!!busy} onClick={() => void act('current', () => api.wardrobe.addCurrent(account.id, variant), t('wardrobe.saved'))}><Save size={13} /> {t('wardrobe.saveCurrent')}</Button>
          <Button size="sm" disabled={!!busy} onClick={() => void act('file', () => api.wardrobe.addFile(variant))}><Plus size={13} /> {t('wardrobe.addFile')}</Button>
        </div>
      </div>
      {!list ? (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(120px,1fr))] gap-2">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-[170px] rounded-[14px]" />)}</div>
      ) : !list.length ? (
        <p className="rounded-[14px] border border-dashed border-line p-6 text-center text-[13px] text-muted">{t('wardrobe.empty')}</p>
      ) : (
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(120px,1fr))] gap-2">
          {list.map((s) => (
            <li key={s.id} className={cx('group flex flex-col items-center gap-2 rounded-[14px] border border-line bg-card p-3', busy === s.id && 'opacity-60')}>
              <SkinFront data={s.data} slim={s.variant === 'slim'} />
              {editing?.id === s.id ? (
                <form
                  className="w-full"
                  onSubmit={(e) => {
                    e.preventDefault()
                    const name = editing.name.trim()
                    setEditing(undefined)
                    if (name && name !== s.name) void act(s.id, () => api.wardrobe.update(s.id, { name }))
                  }}
                >
                  <Input autoFocus value={editing.name} maxLength={40} onChange={(e) => setEditing({ id: s.id, name: e.target.value })} onBlur={(e) => e.currentTarget.form?.requestSubmit()} className="h-7 text-[12px]" aria-label={t('wardrobe.rename')} />
                </form>
              ) : (
                <p className="w-full truncate text-center text-[12px] font-medium" title={s.name}>{s.name}</p>
              )}
              <div className="flex w-full items-center gap-1">
                <Button size="sm" className="flex-1" disabled={!!busy} onClick={() => void act(s.id, async () => { await api.wardrobe.wear(account.id, s.id); onWorn() }, t('wardrobe.worn', { name: s.name }))}>
                  <Check size={13} /> {t('wardrobe.wear')}
                </Button>
                <IconButton label={t('wardrobe.rename')} onClick={() => setEditing({ id: s.id, name: s.name })}><Pencil size={13} /></IconButton>
                <IconButton label={t('common.remove')} onClick={() => { if (confirm(t('wardrobe.confirmRemove', { name: s.name }))) void act(s.id, () => api.wardrobe.remove(s.id)) }}><Trash2 size={13} /></IconButton>
              </div>
              <span className="text-[11px] text-muted">{s.variant === 'slim' ? t('skins.slim') : t('skins.classic')}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
