import { SendHorizontal, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useApp } from '../state'
import { Button, IconButton } from '../ui'

const LIMIT = { voice: 300, round: 60 } // seconds
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
const pickType = (list: string[]) => list.find((x) => MediaRecorder.isTypeSupported(x)) ?? ''

/**
 * Records a voice message (microphone) or a round video message (camera + microphone, shown in a circle). Recording starts
 * at once; the send button stops it and hands the result over, the bin throws it away. It stops by itself at the limit.
 */
export function Recorder({ mode, onDone, onCancel }: { mode: 'voice' | 'round'; onDone: (blob: Blob, seconds: number) => void; onCancel: () => void }) {
  const { t, toast } = useApp()
  const [secs, setSecs] = useState(0)
  const [ready, setReady] = useState(false)
  const preview = useRef<HTMLVideoElement>(null)
  const rec = useRef<MediaRecorder | undefined>(undefined)
  const keep = useRef(false)
  const started = useRef(0)
  const done = useRef({ onDone, onCancel })
  done.current = { onDone, onCancel }

  useEffect(() => {
    let stream: MediaStream | undefined
    let tick: ReturnType<typeof setInterval> | undefined
    let live = true
    void (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia(
          mode === 'voice' ? { audio: { echoCancellation: true, noiseSuppression: true } } : { audio: { echoCancellation: true }, video: { width: { ideal: 480 }, height: { ideal: 480 }, facingMode: 'user' } }
        )
      } catch {
        toast(t(mode === 'voice' ? 'chat.noMic' : 'chat.noCam'), 'error')
        return done.current.onCancel()
      }
      if (!live) return stream.getTracks().forEach((x) => x.stop())
      if (preview.current) preview.current.srcObject = stream
      const mimeType = mode === 'voice' ? pickType(['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus']) : pickType(['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'])
      // the bit rates keep a full-length message well under the 20 MB limit
      const r = new MediaRecorder(stream, { mimeType: mimeType || undefined, audioBitsPerSecond: 64_000, ...(mode === 'round' ? { videoBitsPerSecond: 900_000 } : {}) })
      const parts: Blob[] = []
      r.ondataavailable = (e) => e.data.size && parts.push(e.data)
      r.onstop = () => {
        stream?.getTracks().forEach((x) => x.stop())
        const seconds = Math.max(1, Math.round((Date.now() - started.current) / 1000))
        if (keep.current && parts.length) done.current.onDone(new Blob(parts, { type: r.mimeType || mimeType }), seconds)
        else done.current.onCancel()
      }
      rec.current = r
      started.current = Date.now()
      r.start(1000)
      setReady(true)
      tick = setInterval(() => {
        const s = (Date.now() - started.current) / 1000
        setSecs(s)
        if (s >= LIMIT[mode]) stop(true)
      }, 200)
    })()
    return () => {
      live = false
      if (tick) clearInterval(tick)
      if (rec.current?.state === 'recording') {
        keep.current = false
        rec.current.stop()
      } else stream?.getTracks().forEach((x) => x.stop())
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode])

  const stop = (send: boolean) => {
    keep.current = send
    if (rec.current?.state === 'recording') rec.current.stop()
    else if (!send) onCancel()
  }

  return (
    <div className="flex items-center gap-3" role="status" aria-live="polite">
      {mode === 'round' && (
        <div className="absolute bottom-[70px] left-1/2 z-10 -translate-x-1/2 rounded-full border-4 border-accent shadow-[var(--shadow-pop)]">
          <video ref={preview} autoPlay muted playsInline className="size-[220px] -scale-x-100 rounded-full bg-black object-cover" />
        </div>
      )}
      <IconButton label={t('chat.recCancel')} onClick={() => stop(false)}>
        <Trash2 size={16} />
      </IconButton>
      <span className="flex flex-1 items-center gap-2 text-[13px]">
        <span className={ready ? 'size-2.5 animate-pulse rounded-full bg-[#ff3b30]' : 'size-2.5 rounded-full bg-muted'} aria-hidden />
        {ready ? t(mode === 'voice' ? 'chat.recVoice' : 'chat.recRound') : t('chat.recStarting')}
        <span className="tabular-nums text-muted">{clock(secs)} / {clock(LIMIT[mode])}</span>
      </span>
      <Button variant="primary" disabled={!ready} onClick={() => stop(true)} aria-label={t('chat.recSend')}>
        <SendHorizontal size={14} aria-hidden />
      </Button>
    </div>
  )
}
