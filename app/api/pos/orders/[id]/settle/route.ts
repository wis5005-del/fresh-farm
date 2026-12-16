import { errorMessage, fail, parseBody, requireAdmin, serverSupabase, str } from '@/lib/admin-api'
import { isUuid, rpcJson } from '@/lib/pos-server'

/**
 * POST /api/pos/orders/:id/settle  { payment_method?: 'card'|'cash', picked_up?: boolean (기본 true) }
 * 미결제면 결제완료로(수단 필수), 이미 결제된 주문은 그대로 두고, picked_up이면 픽업 완료로 바꿉니다.
 */
export async function POST(request: Request, ctx: RouteContext<'/api/pos/orders/[id]/settle'>) {
  const denied = await requireAdmin(request)
  if (denied) return denied
  const { id } = await ctx.params
  if (!isUuid(id)) return fail(400, 'order_not_found')
  try {
    const { fields } = await parseBody(request)
    const method = str(fields.payment_method)
    if (method !== undefined && method !== 'card' && method !== 'cash') return fail(400, 'invalid_payment_method')
    return await rpcJson(serverSupabase(), 'pos_settle_order', {
      p_order_id: id,
      p_payment_method: method ?? null,
      p_picked_up: fields.picked_up === undefined ? true : fields.picked_up === true || fields.picked_up === 'true',
    })
  } catch (e) {
    return fail(500, errorMessage(e))
  }
}
