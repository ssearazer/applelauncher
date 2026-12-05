import { Laptop } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { SiteAccount } from '../../../shared/types'
import { api, useApp } from '../state'
import { Polls } from './Polls'
import { CloudSync } from './CloudSync'
import { ProfileLook } from './ProfileLook'
import { Button, Group, Input, PageHeader, Row } from '../ui'

const SITE = 'https://applelauncher.site'

/** Settings → Account: the applelauncher.site account (e-mail, password, then the code from the e-mail). */
export function AccountSettings() {
  const { t, attempt, toast, supporter, settings: s } = useApp()
  const [acc, setAcc] = useState<SiteAccount | undefined | null>(null)
  const [step, setStep] = useState<'form' | 'code'>('form')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  // the site was opened in the browser to create an account: say so, and that signing in still works here
  const [siteOpened, setSiteOpened] = useState(false)
  // signing in through the site: the short code shown here and on the site page, while the launcher waits
  const [device, setDevice] = useState<{ user: string; url: string } | null>(null)
  const live = useRef(true)
  useEffect(() => {
    live.current = true
    return () => {
      live.current = false
      void api.account.deviceCancel()
    }
  }, [])
  const en = s.language === 'en'
  const date = (ms: number) => new Date(ms).toLocaleDateString(en ? 'en-GB' : 'ru-RU', { day: 'numeric', month: 'long', year: 'numeric' })

  const [tenure, setTenure] = useState(0)
  useEffect(() => {
    void api.account.get().then(setAcc, () => setAcc(undefined))
  }, [])
  useEffect(() => {
    if (acc) void api.account.profile().then((p) => setTenure(p.tenure), () => undefined)
  }, [acc])

  const run = async (fn: () => Promise<void>) => {
    setBusy(true)
    await attempt(fn)
    setBusy(false)
  }
  const login = () => {
    // the button never greys out: an empty field gets a hint instead, so the form never looks locked
    if (!email.trim() || !password) return toast(t('acc.fillIn'))
    return run(async () => {
      await api.account.login(email.trim(), password)
      setStep('code')
      setSiteOpened(false)
      toast(t('acc.codeSent'))
    })
  }
  const verify = () =>
    run(async () => {
      const a = await api.account.verify(email.trim(), code.trim())
      setAcc(a)
      setPassword('')
      setCode('')
      setStep('form')
      await supporter.reload()
      window.dispatchEvent(new Event('al-site-account'))
      toast(t('acc.signedIn'))
    })
  const viaSite = async () => {
    setBusy(true)
    const d = await attempt(() => api.account.deviceStart())
    setBusy(false)
    if (!d) return
    setDevice(d)
    const a = await attempt(() => api.account.deviceWait())
    if (!live.current) return
    setDevice(null)
    if (!a) return
    setAcc(a)
    await supporter.reload()
    window.dispatchEvent(new Event('al-site-account'))
    toast(t('acc.signedIn'))
  }
  const cancelDevice = () => {
    void api.account.deviceCancel()
    setDevice(null)
  }
  const logout = () =>
    run(async () => {
      await api.account.logout()
      setAcc(undefined)
      window.dispatchEvent(new Event('al-site-account'))
    })
  const open = (path: string) => attempt(() => api.app.openLink(SITE + path))

  if (acc === null) return <PageHeader title={t('settings.site')} />

  if (acc) {
    const live = acc.subs.filter((x) => !x.revoked && (!x.expires || x.expires > Date.now()))
    return (
      <>
        <PageHeader title={t('settings.site')} subtitle={t('acc.signedAs', { email: acc.email })} />
        <Group>
          <Row label={t('acc.subscription')} hint={live.length ? undefined : t('acc.noSub')}>
            <span className="text-[13px]">
              {live.length ? (live.some((x) => !x.expires) ? t('sup.forever') : t('sup.until', { date: date(Math.max(...live.map((x) => x.expires ?? 0))) })) : '—'}
            </span>
          </Row>
          {tenure > 0 && (
            <Row label={t('acc.tenure')}>
              <span className="text-[13px] text-accent">{t('acc.tenureValue', { n: tenure })}</span>
            </Row>
          )}
          <Row label="Telegram" hint={acc.tg ? undefined : t('acc.tgHint')}>
            <span className="text-[13px]">{acc.tg ? acc.tg.name || `@${acc.tg.username}` : t('acc.tgNone')}</span>
          </Row>
        </Group>
        <ProfileLook />
        <CloudSync />
        <Polls />
        <Group>
          <Row label={t('acc.cabinet')} hint={t('acc.cabinetHint')}>
            <Button size="sm" onClick={() => open(en ? '/account-en.html' : '/account.html')}>{t('acc.openSite')}</Button>
          </Row>
          <Row label={t('acc.logout')}>
            <Button size="sm" variant="ghost" disabled={busy} onClick={logout}>{t('acc.logout')}</Button>
          </Row>
        </Group>
      </>
    )
  }

  return (
    <>
      <PageHeader title={t('settings.site')} subtitle={t('acc.pitch')} />
      <Group>
        {device ? (
          <div className="flex flex-col items-center gap-3 px-4 py-7 text-center" role="status">
            <Laptop size={40} strokeWidth={1.3} aria-hidden />
            <div className="text-[16px] font-semibold">{t('acc.deviceWait')}</div>
            <p className="max-w-sm text-[13px] text-muted">{t('acc.deviceHint')}</p>
            <div className="rounded-[10px] border border-line bg-hover px-4 py-2 font-mono text-[20px] font-semibold tracking-[0.18em]" aria-label={t('acc.deviceCode')}>{device.user}</div>
            <div className="mt-1 flex items-center gap-2">
              <Button variant="secondary" onClick={() => void attempt(() => api.account.deviceOpen())}>{t('acc.deviceOpen')}</Button>
              <Button variant="ghost" onClick={cancelDevice}>{t('common.cancel')}</Button>
            </div>
          </div>
        ) : step === 'form' ? (
          <div className="flex flex-col">
          <div className="flex flex-col items-start gap-2 border-b border-line p-4">
            <Button variant="primary" disabled={busy} onClick={() => void viaSite()}>
              <Laptop size={15} aria-hidden /> {t('acc.viaSite')}
            </Button>
            <p className="text-[12px] text-muted">{t('acc.viaSiteHint')}</p>
          </div>
          <form
            className="flex flex-col gap-2.5 p-4"
            onSubmit={(e) => {
              e.preventDefault()
              if (!busy) void login()
            }}
          >
            <Input type="email" autoComplete="email" placeholder={t('acc.email')} aria-label={t('acc.email')} value={email} onChange={(e) => setEmail(e.target.value)} />
            <Input type="password" autoComplete="current-password" placeholder={t('acc.password')} aria-label={t('acc.password')} value={password} onChange={(e) => setPassword(e.target.value)} />
            <div className="flex items-center gap-2">
              <Button type="submit" variant="secondary" disabled={busy}>{busy ? t('acc.signingIn') : t('acc.signInEmail')}</Button>
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  setSiteOpened(true)
                  void open(en ? '/account-en.html' : '/account.html')
                }}
              >
                {t('acc.signUp')}
              </Button>
            </div>
            {siteOpened && <p className="text-[12px] text-muted" role="status">{t('acc.siteOpened')}</p>}
          </form>
          </div>
        ) : (
          <form
            className="flex flex-col gap-2.5 p-4"
            onSubmit={(e) => {
              e.preventDefault()
              if (!busy) void verify()
            }}
          >
            <p className="text-[13px] text-muted">{t('acc.codeHint', { email: email.trim() })}</p>
            <Input inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="000000" aria-label={t('acc.code')} className="w-40 font-mono tracking-[0.3em]" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
            <div className="flex items-center gap-2">
              <Button type="submit" variant="primary" disabled={busy || code.length !== 6}>{t('acc.confirm')}</Button>
              <Button type="button" variant="ghost" onClick={() => setStep('form')}>{t('common.back')}</Button>
            </div>
          </form>
        )}
      </Group>
      <p className="mt-3 text-[12px] text-muted">{t('acc.why')}</p>
    </>
  )
}
