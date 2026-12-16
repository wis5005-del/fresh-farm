import { errorMessage, fail, json, requireAdmin, serverSupabase } from '@/lib/admin-api'
import { todayKST } from '@/lib/kst'
import { ORDER_SELECT, toPosOrder } from '@/lib/pos-server'

/**
 * GET /api/pos/sales — 오늘(한국 시간) 주문 전체 (모든 채널): 오늘 접수했거나 픽업 날짜가 오늘인 주문, 최근 순 최대 300건
 * 합계: 결제완료 금액(채널별·수단별)
 */
export async function GET(request: Request) {
  const denied = await requireAdmin(request)
  if (denied) return denied
  try {
    const today = todayKST()
    const start = new Date(`${today}T00:00:00+09:00`).toISOString()
    const end = new Date(new Date(start).getTime() + 24 * 3600 * 1000).toISOString()
    const { data, error } = await serverSupabase()
      .from('orders')
      .select(ORDER_SELECT)
      .or(`sale_date.eq.${today},and(created_at.gte.${start},created_at.lt.${end})`)
      .order('created_at', { ascending: false })
      .limit(300)
    if (error) return fail(500, error.message)
    const orders = (data ?? []).map((o) => toPosOrder(o as Record<string, unknown>))
    const paid = orders.filter((o) => o.payment_status === 'paid' && o.status !== 'cancelled')
    const sum = (list: typeof orders) => list.reduce((s, o) => s + o.total_amount, 0)
    return json({
      date: today,
      orders,
      totals: {
        paid: sum(paid),
        paid_count: paid.length,
        card: sum(paid.filter((o) => o.payment_method === 'card')),
        cash: sum(paid.filter((o) => o.payment_method === 'cash')),
        pos: sum(paid.filter((o) => o.channel === 'pos')),
        unpaid_count: orders.filter((o) => o.payment_status === 'unpaid' && o.status !== 'cancelled').length,
      },
    })
  } catch (e) {
    return fail(500, errorMessage(e))
  }
}
