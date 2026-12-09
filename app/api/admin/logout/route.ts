import { NextResponse } from 'next/server'
import { SESSION_COOKIE, sessionCookieOptions } from '@/lib/admin-session'

/** POST /api/admin/logout — 세션 쿠키 삭제 */
export async function POST() {
  const res = NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } })
  res.cookies.set(SESSION_COOKIE, '', sessionCookieOptions(0))
  return res
}
