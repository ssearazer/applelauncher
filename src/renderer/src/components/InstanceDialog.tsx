import { ImagePlus, Shuffle } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { LOADERS, type Instance, type Loader, type McVersion, type PackIcon } from '../../../shared/types'
import { api, useApp } from '../state'
import { Button, Input, Modal, Row, Segmented, Select, Toggle } from '../ui'
import { IconPicker } from './PackIcon'

export const LOADER_NAME: Record<Loader, string> = { vanilla: 'Vanilla', fabric: 'Fabric', forge: 'Forge', neoforge: 'NeoForge', quilt: 'Quilt' }

let mcCache: Promise<McVersion[]> | undefined
export function useMinecraftVersions() {
  const [list, setList] = useState<McVersion[]>()
  const [error, setError] = useState<string>()
  useEffect(() => {
    mcCache ??= api.versions.minecraft()
    mcCache.then(setList, (e: Error) => {
      mcCache = undefined
      setError(e.message)
    })
  }, [])
  return { list, error }
}

/** Create a new instance, or edit an existing one's name and overrides. */
export function InstanceDialog({ open, onClose, edit, preset, onCreated }: {
  open: boolean
  onClose: () => void
  edit?: Instance
  preset?: { minecraft?: string; loader?: Loader }
  onCreated?: (i: Instance) => void
}) {
  const { t, attempt, reloadInstances, setSettings, toast } = useApp()
  const { list } = useMinecraftVersions()
  const [name, setName] = useState('')
  const [mc, setMc] = useState('')
  const [loader, setLoader] = useState<Loader>('vanilla')
  const [loaderVersion, setLoaderVersion] = useState<string>()
  const [loaderVersions, setLoaderVersions] = useState<string[]>()
  const [snapshots, setSnapshots] = useState(false)
  const [memory, setMemory] = useState('')
  const [rec, setRec] = useState<{ ram: number; mods: number; memory: number }>()
  const [javaPath, setJavaPath] = useState('')
  const [jvmArgs, setJvmArgs] = useState('')
  const [icon, setIcon] = useState<PackIcon>('block')
  // the picture: one from the list, a random mod's icon, or the player's own file
  const [iconMode, setIconMode] = useState<'list' | 'mod' | 'file'>('list')
  const [image, setImage] = useState<{ mod?: string; file?: string }>({})
  const [modTitle, setModTitle] = useState<string>()
  const [iconBusy, setIconBusy] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!open) return
    setName(edit?.name ?? '')
    setIcon(edit?.icon ?? 'block')
    const src = edit?.iconImage ? (edit.iconSource ?? 'file') : undefined
    setIconMode(src ?? 'list')
    setImage(src && edit?.iconImage ? { [src]: edit.iconImage } : {})
    setModTitle(undefined)
    setMc(edit?.minecraft ?? preset?.minecraft ?? '')
    setLoader(edit?.loader ?? preset?.loader ?? 'vanilla')
    setMemory(edit?.memory ? String(edit.memory) : '')
    setRec(undefined)
    if (edit) void api.instances.recommendMemory(edit.id).then(setRec, () => undefined)
    setJavaPath(edit?.javaPath ?? '')
    setJvmArgs(edit?.jvmArgs ?? '')
  }, [open, edit, preset])

  useEffect(() => {
    if (!mc && list) setMc(list.find((v) => v.type === 'release')?.id ?? '')
  }, [list, mc])

  useEffect(() => {
    setLoaderVersion(undefined)
    setLoaderVersions(undefined)
    if (edit || loader === 'vanilla' || !mc) return
    let live = true
    api.versions.loaders(loader, mc).then(
      (v) => live && (setLoaderVersions(v), setLoaderVersion(v[0])),
      () => live && setLoaderVersions([])
    )
    return () => {
      live = false
    }
  }, [loader, mc, edit])

  const options = useMemo(
    () => (list ?? []).filter((v) => v.type === 'release' || (snapshots && v.type === 'snapshot') || v.id === mc).map((v) => ({ value: v.id, label: v.id, hint: v.type === 'snapshot' ? t('versions.snapshot') : undefined })),
    [list, snapshots, mc, t]
  )

  const rollMod = async () => {
    if (!edit) return
    setIconBusy(true)
    const r = await attempt(() => api.instances.iconFromMod(edit.id, modTitle))
    setIconBusy(false)
    if (r) {
      setImage((x) => ({ ...x, mod: r.image }))
      setModTitle(r.title)
    }
  }
  // what the picture choice saves: a list icon clears the image; the other two keep theirs
  const picture = (): Pick<Instance, 'icon' | 'iconImage' | 'iconSource'> => {
    const img = iconMode === 'list' ? undefined : image[iconMode]
    return img ? { icon, iconImage: img, iconSource: iconMode as 'mod' | 'file' } : { icon, iconImage: '' }
  }

  const submit = async () => {
    setBusy(true)
    if (edit) {
      const mem = Number(memory)
      const r = await attempt(() => api.instances.update(edit.id, { name: name.trim() || edit.name, memory: memory ? Math.round(mem) : 0, javaPath, jvmArgs, ...picture() }))
      if (r) toast(t('instance.saved'))
    } else {
      const r = await attempt(() => api.instances.create({ name: name.trim() || `${LOADER_NAME[loader]} ${mc}`, minecraft: mc, loader, loaderVersion, icon }))
      const pic = picture()
      if (r && pic.iconImage) await attempt(() => api.instances.update(r.id, { iconImage: pic.iconImage, iconSource: pic.iconSource }))
      if (r) {
        await setSettings({ selectedInstance: r.id })
        onCreated?.(r)
      }
    }
    await reloadInstances()
    setBusy(false)
    onClose()
  }

  const noLoader = !edit && loader !== 'vanilla' && loaderVersions?.length === 0
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={edit ? t('instance.edit') : t('instance.new')}
      width={500}
      footer={<><Button onClick={onClose}>{t('common.cancel')}</Button><Button variant="primary" onClick={submit} disabled={busy || !mc || noLoader || (!edit && loader !== 'vanilla' && !loaderVersion)}>{edit ? t('common.save') : t('instance.create')}</Button></>}
    >
      <div className="flex flex-col gap-4">
        <label className="flex flex-col gap-1.5">
          <span className="text-[12px] text-muted">{t('instance.name')}</span>
          <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={64} placeholder={edit?.name ?? `${LOADER_NAME[loader]} ${mc}`} />
        </label>
        <div className="flex flex-col gap-1.5">
          <span className="text-[12px] text-muted">{t('instance.icon')}</span>
          <Segmented
            label={t('instance.icon')}
            value={iconMode}
            onChange={(m) => {
              setIconMode(m)
              if (m === 'mod' && !image.mod && edit) void rollMod()
            }}
            options={[{ value: 'list', label: t('icon.fromList') }, { value: 'mod', label: t('icon.fromMod') }, { value: 'file', label: t('icon.fromFile') }]}
          />
          {iconMode === 'list' && <IconPicker value={icon} onChange={setIcon} />}
          {iconMode === 'mod' && (
            <div className="flex items-center gap-3 rounded-[12px] border border-line p-2.5">
              {image.mod ? <img src={image.mod} alt="" className="size-14 shrink-0 rounded-[12px] border border-line object-cover" /> : <span className="grid size-14 shrink-0 place-items-center rounded-[12px] border border-dashed border-line text-muted"><Shuffle size={18} /></span>}
              <span className="min-w-0 flex-1 text-[12.5px] text-muted">{!edit ? t('icon.modNew') : iconBusy ? t('icon.modLoading') : modTitle ? t('icon.modOf', { name: modTitle }) : image.mod ? t('icon.modSaved') : ''}</span>
              {edit && <Button size="sm" disabled={iconBusy} onClick={() => void rollMod()}><Shuffle size={13} /> {t('icon.another')}</Button>}
            </div>
          )}
          {iconMode === 'file' && (
            <div className="flex items-center gap-3 rounded-[12px] border border-line p-2.5">
              {image.file ? <img src={image.file} alt="" className="size-14 shrink-0 rounded-[12px] border border-line object-cover" /> : <span className="grid size-14 shrink-0 place-items-center rounded-[12px] border border-dashed border-line text-muted"><ImagePlus size={18} /></span>}
              <span className="min-w-0 flex-1 text-[12.5px] text-muted">{t('icon.fileHint')}</span>
              <Button size="sm" onClick={() => void attempt(() => api.instances.iconFromFile()).then((d) => d && setImage((x) => ({ ...x, file: d })))}><ImagePlus size={13} /> {t('icon.pick')}</Button>
            </div>
          )}
        </div>
        {!edit ? (
          <>
            <div className="flex flex-col gap-1.5">
              <span className="text-[12px] text-muted">{t('instance.loader')}</span>
              <Segmented label={t('instance.loader')} value={loader} onChange={setLoader} options={LOADERS.map((l) => ({ value: l, label: LOADER_NAME[l] }))} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-1.5">
                <span className="text-[12px] text-muted">Minecraft</span>
                <Select label="Minecraft" value={mc} onChange={setMc} options={options} searchable loading={!list} />
              </div>
              <div className="flex flex-col gap-1.5">
                <span className="text-[12px] text-muted">{t('instance.loaderVersion')}</span>
                <Select
                  label={t('instance.loaderVersion')}
                  value={loaderVersion}
                  onChange={setLoaderVersion}
                  options={(loaderVersions ?? []).map((v) => ({ value: v, label: v }))}
                  searchable
                  loading={loader !== 'vanilla' && !loaderVersions}
                  placeholder={loader === 'vanilla' ? t('instance.noLoader') : t('instance.pick')}
                />
              </div>
            </div>
            <div className="rounded-[14px] border border-line">
              <Row label={t('instance.showSnapshots')}><Toggle label={t('instance.showSnapshots')} checked={snapshots} onChange={setSnapshots} /></Row>
            </div>
            {noLoader && <p className="text-[12px] text-muted">{t('instance.loaderMissing', { loader: LOADER_NAME[loader], mc })}</p>}
          </>
        ) : (
          <>
            <label className="flex flex-col gap-1.5">
              <span className="text-[12px] text-muted">{t('instance.memory')}</span>
              <div className="flex items-center gap-2">
                <Input className="flex-1" type="number" min={512} max={65536} step={256} value={memory} onChange={(e) => setMemory(e.target.value)} placeholder={t('instance.useGlobal')} />
                {rec && String(rec.memory) !== memory && (
                  <Button size="sm" onClick={() => setMemory(String(rec.memory))}>{t('instance.memRec', { gb: Math.round(rec.memory / 102.4) / 10 })}</Button>
                )}
              </div>
              {rec && <span className="text-[12px] text-muted">{t('instance.memRecHint', { ram: Math.round(rec.ram / 1024), mods: rec.mods, gb: Math.round(rec.memory / 102.4) / 10 })}</span>}
            </label>
            <div className="flex flex-col gap-1.5">
              <span className="text-[12px] text-muted">{t('settings.java')}</span>
              <div className="flex gap-2">
                <Input className="flex-1" value={javaPath} readOnly placeholder={t('settings.javaAuto')} />
                <Button onClick={async () => { const p = await attempt(() => api.app.pickJava()); if (p) setJavaPath(p) }}>{t('common.choose')}</Button>
                {javaPath && <Button variant="ghost" onClick={() => setJavaPath('')}>{t('common.reset')}</Button>}
              </div>
            </div>
            <label className="flex flex-col gap-1.5">
              <span className="text-[12px] text-muted">{t('settings.jvmArgs')}</span>
              <Input value={jvmArgs} onChange={(e) => setJvmArgs(e.target.value)} placeholder={t('instance.useGlobal')} maxLength={2000} />
            </label>
          </>
        )}
      </div>
    </Modal>
  )
}
