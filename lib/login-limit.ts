import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'

// 로그인 시도 제한: 같은 IP에서 15분 동안 5번 틀리면 15분 잠금, 전체적으로 15분에 50번 틀리면 잠금.
// 기록은 DB(admin_login_attempts, service_role 전용)에 남기고, DB를 못 쓰면 서버 메모리로 대신합니다.
const WINDOW_MS = 15 * 60 * 1000
export const MAX_PER_IP = 5
const MAX_GLOBAL = 50

const mem = new Map<string, number[]>()

function memFailures(ip: string, now: number) {
  const list = (mem.get(ip) || []).filter((t) => now - t < WINDOW_MS)
  mem.set(ip, list)
  return list
}

export function clientIp(request: Request) {
  const fwd = request.headers.get('x-forwarded-for')
  return (fwd ? fwd.split(',')[0] : request.headers.get('x-real-ip') || 'unknown').trim().slice(0, 64)
}

/** 잠겨 있으면 남은 초, 아니면 0 */
export async function lockedFor(db: SupabaseClient | null, ip: string): Promise<number> {
  const now = Date.now()
  const since = new Date(now - WINDOW_MS).toISOString()
  if (db) {
    const [mine, all] = await Promise.all([
      db.from('admin_login_attempts').select('at').eq('ip', ip).eq('ok', false).gte('at', since).order('at', { ascending: true }),
      db.from('admin_login_attempts').select('id', { count: 'exact', head: true }).eq('ok', false).gte('at', since),
    ])
    if (!mine.error && !all.error) {
      const fails = mine.data || []
      if (fails.length >= MAX_PER_IP) {
        const oldest = new Date(fails[fails.length - MAX_PER_IP].at as string).getTime()
        return Math.max(1, Math.ceil((oldest + WINDOW_MS - now) / 1000))
      }
      if ((all.count ?? 0) >= MAX_GLOBAL) return 60
      return 0
    }
  }
  const list = memFailures(ip, now)
  if (list.length >= MAX_PER_IP) return Math.max(1, Math.ceil((list[list.length - MAX_PER_IP] + WINDOW_MS - now) / 1000))
  return 0
}

export async function recordAttempt(db: SupabaseClient | null, ip: string, ok: boolean) {
  if (db) {
    const r = ok
      ? await db.from('admin_login_attempts').delete().eq('ip', ip).eq('ok', false)
      : await db.from('admin_login_attempts').insert({ ip, ok: false })
    // 오래된 기록 정리(하루 지난 것)
    await db.from('admin_login_attempts').delete().lt('at', new Date(Date.now() - 86400000).toISOString())
    if (!r.error) return
  }
  if (ok) mem.delete(ip)
  else memFailures(ip, Date.now()).push(Date.now())
}
