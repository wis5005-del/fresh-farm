import { errorMessage, fail, json, requireAdmin, serverSupabase } from '@/lib/admin-api'
import { dateKST, isISODate, todayKST } from '@/lib/kst'

/** GET /api/admin/kakao/pickup?code=3857&date=YYYY-MM-DD — 번호 4자리로 그날 주문 찾기 (카톡: 픽업 번호, 웹·키오스크: 전화 뒤 4자리) */
export async function GET(request: Request) {
  const denied = await requireAdmin(request)
  if (denied) return denied
  const u = new URL(request.url)
  const code = (u.searchParams.get('code') || '').trim()
  const date = u.searchParams.get('date') || todayKST()
  if (!/^\d{4}$/.test(code)) return fail(400, 'code must be 4 digits')
  if (!isISODate(date)) return fail(400, 'date must be YYYY-MM-DD')
  try {
    const db = serverSupabase()
    const sel = '*, order_items(*), kakao_order_lines(product_name, delta, quantity_after, created_at, kakao_messages(text, sent_at))'
    // KST 하루 범위
    const start = new Date(date + 'T00:00:00+09:00').toISOString()
    const end = new Date(new Date(date + 'T00:00:00+09:00').getTime() + 86400000).toISOString()
    const [kakao, others] = await Promise.all([
      db.from('orders').select(sel).eq('channel', 'kakao').eq('sale_date', date).eq('pickup_code', code).order('created_at'),
      db.from('orders').select(sel).or('channel.is.null,channel.neq.kakao').gte('created_at', start).lt('created_at', end).like('customer_phone', '%' + code).order('created_at'),
    ])
    if (kakao.error) return fail(500, kakao.error.message)
    const list = [...(kakao.data ?? []), ...((others.data ?? []).filter((o) => dateKST(new Date(o.created_at as string)) === date))]
    return json({ date, code, orders: list })
  } catch (e) {
    return fail(500, errorMessage(e))
  }
}
