import { errorMessage, fail, requireAdmin, serverSupabase } from '@/lib/admin-api'
import { isUuid, rpcJson } from '@/lib/pos-server'

/** POST /api/pos/orders/:id/cancel — POS 계산 취소(환불 처리) + 재고 복구 (channel 'pos' 주문만) */
export async function POST(request: Request, ctx: RouteContext<'/api/pos/orders/[id]/cancel'>) {
  const denied = await requireAdmin(request)
  if (denied) return denied
  const { id } = await ctx.params
  if (!isUuid(id)) return fail(400, 'order_not_found')
  try {
    return await rpcJson(serverSupabase(), 'pos_cancel_order', { p_order_id: id })
  } catch (e) {
    return fail(500, errorMessage(e))
  }
}
