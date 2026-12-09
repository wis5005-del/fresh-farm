import { NextResponse } from 'next/server'
import { errorMessage, fail, safeCompare, serverSupabase } from '@/lib/admin-api'
import { createSessionToken, SESSION_COOKIE, sessionCookieOptions } from '@/lib/admin-session'
import { clientIp, lockedFor, recordAttempt } from '@/lib/login-limit'
import type { SupabaseClient } from '@supabase/supabase-js'

/** POST /api/admin/login  { password } → 서명된 세션 쿠키 */
export async function POST(request: Request) {
  const expected = process.env.ADMIN_PASSWORD
  if (!expected) return fail(500, 'ADMIN_PASSWORD is not configured on the server')

  // 다른 사이트에서 로그인 폼을 대신 보내는 것 방지
  const origin = request.headers.get('origin')
  const host = request.headers.get('x-forwarded-host') || request.headers.get('host')
  if (origin) {
    try {
      if (new URL(origin).host !== host) return fail(403, 'cross-origin request rejected')
    } catch {
      return fail(403, 'cross-origin request rejected')
    }
  }

  let password = ''
  try {
    const body = await request.json()
    password = typeof body?.password === 'string' ? body.password : ''
  } catch {
    return fail(400, 'invalid body')
  }
  if (password.length === 0 || password.length > 200) return fail(400, 'password required')

  let db: SupabaseClient | null = null
  try {
    db = serverSupabase()
  } catch {
    db = null
  }
  const ip = clientIp(request)
  try {
    const wait = await lockedFor(db, ip)
    if (wait > 0) {
      return NextResponse.json(
        { error: 'too_many_attempts', retry_after: wait },
        { status: 429, headers: { 'Retry-After': String(wait), 'Cache-Control': 'no-store' } }
      )
    }

    const ok = safeCompare(password, expected)
    await recordAttempt(db, ip, ok)
    if (!ok) {
      await new Promise((r) => setTimeout(r, 400))
      return fail(401, 'wrong_password')
    }

    const token = await createSessionToken()
    if (!token) return fail(500, 'session is not configured')
    const res = NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } })
    res.cookies.set(SESSION_COOKIE, token, sessionCookieOptions())
    return res
  } catch (e) {
    return fail(500, errorMessage(e))
  }
}
