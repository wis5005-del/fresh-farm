import { errorMessage, fail, json, requireAdmin, serverSupabase } from '@/lib/admin-api'
import { todayKST } from '@/lib/kst'
import { ORDER_SELECT, toPosOrder } from '@/lib/pos-server'

/**
 * GET /api/pos/sales — 오늘(한국 시간) 판매 (모든 채널)
 * 목록: 오늘 접수했거나 픽업 날짜가 오늘이거나 오늘 결제한 주문, 최근 순 최대 300건 (+ 합계에 들어가는 오늘 결제 주문)
 * 합계: 오늘(한국 시간) 결제한 금액 = payment_status 'paid' 이고 paid_at 이 오늘. 접수일·픽업일이 아니라 결제일 기준.
 */
export async function GET(request: Request) {
  const denied = await requireAdmin(request)
  if (denied) return denied
  try {
    const today = todayKST()
    const start = new Date(`${today}T00:00:00+09:00`).toISOString()
    const end = new Date(new Date(start).getTime() + 24 * 3600 * 1000).toISOString()
    const supabase = serverSupabase()
    const [list, paidToday] = await Promise.all([
      supabase
        .from('orders')
        .select(ORDER_SELECT)
        .or(`sale_date.eq.${today},and(created_at.gte.${start},created_at.lt.${end}),and(paid_at.gte.${start},paid_at.lt.${end})`)
        .order('created_at', { ascending: false })
        .limit(300),
      // 합계는 목록 300건 제한과 상관없이 오늘 결제한 주문 전체로 계산
      supabase
        .from('orders')
        .select(ORDER_SELECT)
        .eq('payment_status', 'paid')
        .neq('status', 'cancelled')
        .gte('paid_at', start)
        .lt('paid_at', end)
        .limit(5000),
    ])
    if (list.error) return fail(500, list.error.message)
    if (paidToday.error) return fail(500, paidToday.error.message)
    const orders = (list.data ?? []).map((o) => toPosOrder(o as Record<string, unknown>))
    const seen = new Set(orders.map((o) => o.id))
    for (const o of (paidToday.data ?? []).map((r) => toPosOrder(r as Record<string, unknown>))) {
      if (!seen.has(o.id)) orders.push(o)
    }
    const paid = (paidToday.data ?? []).map((r) => toPosOrder(r as Record<string, unknown>))
    const sum = (l: typeof orders) => l.reduce((s, o) => s + o.total_amount, 0)
    return json({
      date: today,
      orders,
      totals: {
        paid: sum(paid),
        paid_count: paid.length,
        card: sum(paid.filter((o) => o.payment_method === 'card')),
        cash: sum(paid.filter((o) => o.payment_method === 'cash')),
        pos: sum(paid.filter((o) => o.channel === 'pos')),
        kiosk: sum(paid.filter((o) => o.channel === 'kiosk')),
        unpaid_count: orders.filter((o) => o.payment_status === 'unpaid' && o.status !== 'cancelled').length,
      },
    })
  } catch (e) {
    return fail(500, errorMessage(e))
  }
}
