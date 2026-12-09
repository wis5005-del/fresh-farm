import { fail, requireAdmin, serverSupabase } from '@/lib/admin-api'
import { buildRelayScript } from '@/lib/kakao/relay-script'

/** GET /api/admin/kakao/relay-script — 메신저봇R에 붙여 넣을 스크립트 (이 사이트 주소·비밀값·받을 방 이름이 채워짐) */
export async function GET(request: Request) {
  const denied = await requireAdmin(request)
  if (denied) return denied
  const secret = process.env.KAKAO_INGEST_SECRET
  if (!secret || secret.length < 24) return fail(503, 'KAKAO_INGEST_SECRET is not configured on the server')
  const host = request.headers.get('x-forwarded-host') || request.headers.get('host') || new URL(request.url).host
  const proto = request.headers.get('x-forwarded-proto') || (host.startsWith('localhost') ? 'http' : 'https')
  const { data } = await serverSupabase().from('kakao_settings').select('room_names').eq('id', 1).maybeSingle()
  const script = buildRelayScript({ url: proto + '://' + host + '/api/kakao/ingest', secret, rooms: (data?.room_names as string[] | null) ?? [] })
  return new Response(script, { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } })
}
