import { Link2, Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { parseAddress, type Server } from '../../../shared/servers'
import { ServerIcon, StatusLine } from '../components/ServerParts'
import { InviteCreateDialog } from '../components/Invites'
import { useServerStatus } from '../server-status'
import { api, useApp } from '../state'
import { Button, Empty, IconButton, Input, Modal, PageHeader } from '../ui'

/** The player's saved servers. Joining asks which profile to use (see JoinServerDialog). */
export function Servers() {
  const { t, servers, join } = useApp()
  const [edit, setEdit] = useState<Server | 'new'>()
  const [removing, setRemoving] = useState<Server>()
  const [inviting, setInviting] = useState<Server>()
  const [tick, setTick] = useState(0)

  return (
    <div className="pt-1 pb-8">
      <PageHeader title={t('servers.title')} subtitle={t('servers.subtitle')}>
        {servers.length > 0 && (
          <IconButton label={t('servers.refresh')} onClick={() => setTick((n) => n + 1)}>
            <RefreshCw size={16} />
          </IconButton>
        )}
        <Button variant="primary" onClick={() => setEdit('new')}>
          <Plus size={14} /> {t('servers.add')}
        </Button>
      </PageHeader>

      {servers.length === 0 ? (
        <div className="flex min-h-[320px] items-center justify-center rounded-[24px] border border-line bg-card">
          <Empty
            icon={<Plus size={20} />}
            title={t('servers.emptyTitle')}
            text={t('servers.emptyText')}
            action={<Button variant="primary" onClick={() => setEdit('new')}><Plus size={14} /> {t('servers.add')}</Button>}
          />
        </div>
      ) : (
        <ul className="flex flex-col gap-3">
          {servers.map((s) => (
            <ServerRow key={s.id} server={s} tick={tick} onJoin={() => join.open(s.id)} onEdit={() => setEdit(s)} onRemove={() => setRemoving(s)} onInvite={() => setInviting(s)} />
          ))}
        </ul>
      )}

      <ServerDialog edit={edit} onClose={() => setEdit(undefined)} />
      <RemoveDialog server={removing} onClose={() => setRemoving(undefined)} />
      <InviteCreateDialog server={inviting} onClose={() => setInviting(undefined)} />
    </div>
  )
}

function ServerRow({ server, tick, onJoin, onEdit, onRemove, onInvite }: { server: Server; tick: number; onJoin: () => void; onEdit: () => void; onRemove: () => void; onInvite: () => void }) {
  const { t } = useApp()
  const { status, loading } = useServerStatus(server, tick)
  return (
    <li className="flex min-h-[76px] items-center gap-4 rounded-[18px] border border-line bg-card py-3 pr-3 pl-4 transition-colors hover:bg-hover">
      <ServerIcon status={status} size={48} />
      <div className="min-w-0 flex-1">
        <div className="truncate text-[16px] font-semibold tracking-[-0.01em]">{server.name}</div>
        <div className="truncate text-[12px] text-muted">
          {server.address}
          {status?.online && status.version ? ` · ${status.version}` : ''}
        </div>
        {status?.online && status.motd && <div className="mt-0.5 truncate text-[12px] text-muted">{status.motd}</div>}
      </div>
      <StatusLine status={status} loading={loading} className="w-[130px] shrink-0 justify-end" />
      <Button variant="primary" className="h-9 px-5" onClick={onJoin}>{t('servers.join')}</Button>
      <IconButton label={t('servers.invite')} onClick={onInvite}><Link2 size={16} /></IconButton>
      <IconButton label={t('servers.edit')} onClick={onEdit}><Pencil size={16} /></IconButton>
      <IconButton label={t('servers.remove')} onClick={onRemove}><Trash2 size={16} /></IconButton>
    </li>
  )
}

/** Add a server or change an existing one: a name and an address. */
function ServerDialog({ edit, onClose }: { edit?: Server | 'new'; onClose: () => void }) {
  const { t, attempt, reloadServers } = useApp()
  const [name, setName] = useState('')
  const [address, setAddress] = useState('')
  const [busy, setBusy] = useState(false)
  const open = edit !== undefined
  const current = edit && edit !== 'new' ? edit : undefined

  useEffect(() => {
    if (!open) return
    setName(current?.name ?? '')
    setAddress(current?.address ?? '')
  }, [open, current])

  const addressOk = !!parseAddress(address)
  const ok = name.trim().length > 0 && addressOk
  const save = async () => {
    if (!ok || busy) return
    setBusy(true)
    const input = { name: name.trim(), address: address.trim() }
    const saved = await attempt(() => (current ? api.servers.update(current.id, input) : api.servers.add(input)))
    setBusy(false)
    if (saved) {
      await reloadServers()
      onClose()
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={current ? t('servers.edit') : t('servers.new')}
      footer={
        <>
          <Button onClick={onClose}>{t('common.cancel')}</Button>
          <Button variant="primary" disabled={!ok || busy} onClick={save}>{t('common.save')}</Button>
        </>
      }
    >
      <form className="flex flex-col gap-3 pt-1" onSubmit={(e) => { e.preventDefault(); void save() }}>
        <label className="flex flex-col gap-1.5">
          <span className="text-[12px] font-medium text-muted">{t('servers.name')}</span>
          <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} placeholder="Hypixel" autoComplete="off" />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="text-[12px] font-medium text-muted">{t('servers.address')}</span>
          <Input value={address} onChange={(e) => setAddress(e.target.value)} maxLength={260} placeholder="mc.hypixel.net" spellCheck={false} autoComplete="off" />
          <span className="text-[12px] text-muted">{address && !addressOk ? t('servers.badAddress') : t('servers.addressHint')}</span>
        </label>
        {/* lets Enter submit the form */}
        <button type="submit" hidden />
      </form>
    </Modal>
  )
}

function RemoveDialog({ server, onClose }: { server?: Server; onClose: () => void }) {
  const { t, attempt, reloadServers } = useApp()
  // the dialog fades out after `server` is cleared, so keep the last one to show during the animation
  const [last, setLast] = useState<Server>()
  useEffect(() => {
    if (server) setLast(server)
  }, [server])
  const shown = server ?? last
  return (
    <Modal
      open={!!server}
      onClose={onClose}
      title={t('servers.remove')}
      footer={
        <>
          <Button onClick={onClose}>{t('common.cancel')}</Button>
          <Button
            variant="primary"
            onClick={async () => {
              if (!server) return
              if (await attempt(async () => (await api.servers.remove(server.id), true))) {
                await reloadServers()
                onClose()
              }
            }}
          >
            {t('common.remove')}
          </Button>
        </>
      }
    >
      <p className="text-[13px] text-muted">{t('servers.removeText', { name: shown?.name ?? '' })}</p>
    </Modal>
  )
}
