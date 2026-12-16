import { errorMessage, fail, json, requireAdmin, serverSupabase } from '@/lib/admin-api'
import { todayKST } from '@/lib/kst'
import { ORDER_SELECT, toPosOrder } from '@/lib/pos-server'

/**
 * GET /api/pos/orders?q=  — 오늘 찾아갈 예약 주문 (웹·카톡·키오스크)
 * q: 주문번호(ORD-12345678 또는 8자리), 연락처 전체(9~12자리), 연락처 끝 4자리 또는 카톡 픽업 번호(4자리)
 * 범위: 픽업 날짜(없으면 접수일, 한국 시간)가 오늘, 취소 제외, POS 계산 제외. 최대 20건.
 */
export async function GET(request: Request) {
  const denied = await requireAdmin(request)
  if (denied) return denied
  const raw = (new URL(request.url).searchParams.get('q') || '').trim()
  const digits = raw.replace(/\D/g, '')
  const orderNo = /^(ORD-?)?\d{8}$/i.test(raw.replace(/\s/g, '')) ? `ORD-${digits}` : null
  if (!orderNo && !(digits.length === 4 || (digits.length >= 9 && digits.length <= 12))) return fail(400, 'invalid_query')

  try {
    const today = todayKST()
    const start = new Date(`${today}T00:00:00+09:00`).toISOString()
    const end = new Date(new Date(start).getTime() + 24 * 3600 * 1000).toISOString()
    const { data, error } = await serverSupabase()
      .from('orders')
      .select(ORDER_SELECT)
      .neq('status', 'cancelled')
      .or(`sale_date.eq.${today},and(sale_date.is.null,created_at.gte.${start},created_at.lt.${end})`)
      .order('created_at', { ascending: false })
      .limit(500)
    if (error) return fail(500, error.message)
    const rows = (data ?? []).filter((o) => (o.channel ?? 'web') !== 'pos')
    const match = rows.filter((o) => {
      const phone = String(o.customer_phone ?? '').replace(/\D/g, '')
      if (orderNo) return String(o.order_number ?? '').toUpperCase() === orderNo
      if (digits.length === 4) return phone.endsWith(digits) || o.pickup_code === digits || String(o.order_number ?? '').endsWith(digits)
      return phone === digits
    })
    // 키오스크 현장 주문은 연락처가 자리값(000-0000-0000)이라 주문번호로만 찾습니다
    const visible = match.filter((o) => orderNo || (o.channel ?? 'web') !== 'kiosk')
    return json({ orders: visible.slice(0, 20).map((o) => toPosOrder(o as Record<string, unknown>)) })
  } catch (e) {
    return fail(500, errorMessage(e))
  }
}
