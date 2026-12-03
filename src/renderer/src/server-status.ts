import { useCallback, useEffect, useRef, useState } from 'react'
import type { Server, ServerStatus } from '../../shared/servers'
import { api } from './state'

const cache = new Map<string, { at: number; status: ServerStatus }>()
const FRESH = 30_000

/**
 * Status of one server (online, players, ping). Asks once when the row appears and again when `tick` changes;
 * answers of the last 30 seconds are reused so moving between pages does not ping every server again.
 */
export function useServerStatus(server: Server, tick = 0) {
  const key = `${server.id}|${server.address}`
  const [status, setStatus] = useState<ServerStatus | undefined>(() => cache.get(key)?.status)
  const [loading, setLoading] = useState(false)
  const lastTick = useRef(tick)

  const refresh = useCallback(async () => {
    setLoading(true)
    try {
      const st = await api.servers.status(server.id)
      cache.set(key, { at: Date.now(), status: st })
      setStatus(st)
    } catch (e) {
      setStatus({ online: false, error: e instanceof Error ? e.message : String(e) })
    } finally {
      setLoading(false)
    }
  }, [key, server.id])

  useEffect(() => {
    const hit = cache.get(key)
    setStatus(hit?.status)
    const forced = tick !== lastTick.current
    lastTick.current = tick
    if (forced || !hit || Date.now() - hit.at > FRESH) void refresh()
  }, [key, tick, refresh])

  return { status, loading, refresh }
}
