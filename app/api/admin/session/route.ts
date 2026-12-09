import { json } from '@/lib/admin-api'
import { readSessionCookie, verifySessionToken } from '@/lib/admin-session'

/** GET /api/admin/session — 로그인 상태 확인 */
export async function GET(request: Request) {
  const ok = await verifySessionToken(readSessionCookie(request.headers.get('cookie')))
  return json({ authenticated: ok }, ok ? 200 : 401)
}
