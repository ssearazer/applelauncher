import { ExternalLink } from 'lucide-react'
import { api, useApp } from '../state'
import { Button, Modal, Progress } from '../ui'
import { Markdown } from './Markdown'

/** "A new version is out. Install it?" Nothing is downloaded until the player agrees. */
export function UpdateDialog() {
  const { t, update, jobs, attempt } = useApp()
  const job = jobs['update']
  const busy = !!job && !job.done
  const close = () => !busy && update.setOffer(undefined)
  return (
    <Modal
      open={!!update.offer}
      onClose={close}
      title={t('update.title')}
      footer={<>
        <Button variant="ghost" disabled={busy} onClick={close}>{t('update.later')}</Button>
        <Button variant="primary" disabled={busy} onClick={() => void attempt(() => api.app.installUpdate())}>{t('update.install')}</Button>
      </>}
    >
      <p className="text-[13px] text-muted">{t('update.text', { v: update.offer?.version ?? '' })}</p>
      {busy && (
        <div className="mt-4 space-y-1.5">
          <Progress value={job.progress} />
          <p className="text-[12px] text-muted">{job.title}</p>
        </div>
      )}
    </Modal>
  )
}

/** Release notes of every version since the one the player had, shown once after an update. */
export function ChangelogDialog() {
  const { t, update, attempt, settings } = useApp()
  const entries = update.changelog
  const date = (d: string) => (d ? new Date(d).toLocaleDateString(settings.language === 'ru' ? 'ru-RU' : 'en-GB') : '')
  return (
    <Modal
      open={entries.length > 0}
      onClose={update.closeChangelog}
      title={t('changelog.title')}
      width={640}
      footer={<>
        <Button variant="ghost" onClick={() => void attempt(() => api.app.openLink('https://github.com/ssearazer/applelauncher/releases'))}><ExternalLink size={14} /> {t('changelog.all')}</Button>
        <Button variant="primary" onClick={update.closeChangelog}>{t('common.close')}</Button>
      </>}
    >
      <div className="max-h-[60vh] space-y-5 overflow-y-auto pr-1 text-[13px]">
        {entries.map((e, i) => (
          <section key={e.version} className={i ? 'border-t border-line pt-4' : ''}>
            <h3 className="mb-2 flex items-baseline gap-2 text-[14px] font-semibold">
              v{e.version}
              {date(e.date) && <span className="text-[12px] font-normal text-muted">{date(e.date)}</span>}
            </h3>
            {e.body.trim() ? <Markdown text={e.body} /> : <p className="text-muted">{e.title}</p>}
          </section>
        ))}
      </div>
    </Modal>
  )
}

/** mini-fixes install themselves on Windows only; elsewhere the package or AppImage is updated by hand */
export const WINDOWS = navigator.userAgent.includes('Windows')

/** Asked once: may mini-fixes (1.5.0 → 1.5.1) install by themselves when the launcher closes? Not while another dialog is open. */
export function AutoPatchDialog() {
  const { t, settings, setSettings, update } = useApp()
  const open = WINDOWS && settings.autoPatch === '' && settings.checkUpdates && !update.offer && update.changelog.length === 0
  const pick = (v: 'on' | 'off') => void setSettings({ autoPatch: v })
  return (
    <Modal
      open={open}
      onClose={() => pick('off')}
      title={t('patch.title')}
      footer={<>
        <Button variant="ghost" onClick={() => pick('off')}>{t('patch.no')}</Button>
        <Button variant="primary" onClick={() => pick('on')}>{t('patch.yes')}</Button>
      </>}
    >
      <p className="text-[13px] text-muted">{t('patch.text')}</p>
      <p className="mt-2 text-[13px] text-muted">{t('patch.text2')}</p>
    </Modal>
  )
}
