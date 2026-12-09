import { NextResponse, type NextRequest } from 'next/server'
import { SESSION_COOKIE, verifySessionToken } from '@/lib/admin-session'

// 관리자 화면 보호: 서명된 세션 쿠키가 없으면 로그인 화면으로 보냅니다.
// (관리자 API는 각 route에서 토큰 또는 세션을 다시 검사합니다)
export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl
  const ok = await verifySessionToken(request.cookies.get(SESSION_COOKIE)?.value)

  if (pathname === '/admin/login') {
    if (ok) return NextResponse.redirect(new URL('/admin', request.url))
    return noStore(NextResponse.next())
  }
  if (!ok) {
    const url = new URL('/admin/login', request.url)
    const next = pathname + search
    if (next !== '/admin') url.searchParams.set('next', next)
    return noStore(NextResponse.redirect(url))
  }
  return noStore(NextResponse.next())
}

function noStore(res: NextResponse) {
  res.headers.set('Cache-Control', 'private, no-store')
  res.headers.set('X-Robots-Tag', 'noindex, nofollow')
  return res
}

export const config = {
  matcher: ['/admin', '/admin/:path*'],
}
