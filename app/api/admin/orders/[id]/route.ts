import { errorMessage, fail, json, parseBody, requireAdmin, serverSupabase, str } from '@/lib/admin-api'

const STATUSES = ['pending', 'preparing', 'ready', 'completed', 'cancelled']
const PAYMENT_STATUSES = ['unpaid', 'paid', 'refunded']
const PAYMENT_METHODS = ['card', 'cash', 'transfer', 'other']

const ORDER_RESULT = 'id, status, payment_status, payment_method, paid_at'

/**
 * PATCH /api/admin/orders/:id
 * { status?, payment_status?('unpaid'|'paid'|'refunded'), payment_method?('card'|'cash'|'transfer'|'other') }
 * - payment_status 'paid': 결제 수단(기본 card)과 결제 시각(paid_at=지금)을 함께 저장
 * - payment_status 'unpaid': 결제 수단·시각을 지움
 * - payment_status 'refunded': 결제 수단·시각은 그대로 둠
 * - status 'cancelled' 이고 주문의 channel 이 'pos' 이면: 직접 UPDATE 하지 않고
 *   DB 함수 pos_cancel_order(service_role 전용)로 취소합니다 (재고 복구 + 결제완료였으면 'refunded').
 *   결제 상태·수단을 함께 바꾸려는 요청은 409 로 거절합니다.
 *   이미 취소된 POS 주문이면 다시 처리하지 않고(재고 중복 복구 없음) 지금 상태를 돌려줍니다.
 */
export async function PATCH(request: Request, ctx: RouteContext<'/api/admin/orders/[id]'>) {
  const denied = await requireAdmin(request)
  if (denied) return denied
  const { id } = await ctx.params
  try {
    const { fields } = await parseBody(request)
    const patch: Record<string, unknown> = {}

    const status = str(fields.status)
    if (status !== undefined) {
      if (!STATUSES.includes(status)) return fail(400, `status must be one of ${STATUSES.join(', ')}`)
      patch.status = status
    }

    const payment = str(fields.payment_status)
    const method = str(fields.payment_method)
    if (method !== undefined && !PAYMENT_METHODS.includes(method)) {
      return fail(400, `payment_method must be one of ${PAYMENT_METHODS.join(', ')}`)
    }
    if (payment !== undefined) {
      if (!PAYMENT_STATUSES.includes(payment)) return fail(400, `payment_status must be one of ${PAYMENT_STATUSES.join(', ')}`)
      patch.payment_status = payment
      if (payment === 'paid') {
        patch.payment_method = method ?? 'card'
        patch.paid_at = new Date().toISOString()
      } else if (payment === 'unpaid') {
        patch.payment_method = null
        patch.paid_at = null
      } else if (method !== undefined) {
        patch.payment_method = method
      }
    } else if (method !== undefined) {
      patch.payment_method = method
    }

    if (Object.keys(patch).length === 0) return fail(400, 'nothing to update (status, payment_status, payment_method)')
    patch.updated_at = new Date().toISOString()

    const supabase = serverSupabase()

    // POS 주문 취소는 pos_cancel_order 로만 (재고 복구·환불 처리를 빠뜨리지 않도록)
    if (status === 'cancelled') {
      const { data: cur, error: curErr } = await supabase
        .from('orders')
        .select(`channel, ${ORDER_RESULT}`)
        .eq('id', id)
        .maybeSingle()
      if (curErr) return fail(500, curErr.message)
      if (!cur) return fail(404, 'order not found')

      if (cur.channel === 'pos') {
        if (payment !== undefined || method !== undefined) {
          return fail(409, 'pos_cancel_with_payment: POS 주문 취소는 결제 상태·수단과 함께 바꿀 수 없어요')
        }
        const current = {
          id: cur.id,
          status: cur.status,
          payment_status: cur.payment_status,
          payment_method: cur.payment_method,
          paid_at: cur.paid_at,
        }
        if (cur.status === 'cancelled') return json({ order: current })

        const { data: cancelled, error: rpcErr } = await supabase.rpc('pos_cancel_order', { p_order_id: id })
        if (rpcErr) {
          const msg = rpcErr.message || ''
          if (msg.includes('already_cancelled')) {
            // 동시에 다른 곳에서 먼저 취소됨 → 지금 상태를 돌려줌
            const { data: again, error: againErr } = await supabase.from('orders').select(ORDER_RESULT).eq('id', id).maybeSingle()
            if (againErr) return fail(500, againErr.message)
            if (!again) return fail(404, 'order not found')
            return json({ order: again })
          }
          if (msg.includes('order_not_found')) return fail(404, 'order not found')
          if (msg.includes('not_pos_order')) return fail(409, 'not_pos_order: POS 주문이 아니에요')
          if (rpcErr.code === 'PGRST202' || /pos_cancel_order/.test(msg)) {
            return fail(409, 'pos_cancel_unavailable: POS 취소 기능을 쓸 수 없어요. POS 화면에서 취소해 주세요')
          }
          return fail(500, msg || 'pos_cancel_order failed')
        }
        const o = (cancelled ?? {}) as Record<string, unknown>
        if (!o.id) return fail(500, 'pos_cancel_order returned an unexpected result')
        return json({
          order: {
            id: o.id,
            status: o.status,
            payment_status: o.payment_status,
            payment_method: o.payment_method ?? null,
            paid_at: o.paid_at ?? null,
          },
        })
      }
    }

    let q = supabase.from('orders').update(patch).eq('id', id)
    // 확인 뒤 채널이 바뀌는 일은 없지만, POS 주문이 직접 취소되지 않도록 한 번 더 막습니다
    if (status === 'cancelled') q = q.or('channel.is.null,channel.neq.pos')
    const { data, error } = await q.select(ORDER_RESULT).maybeSingle()
    if (error) return fail(500, error.message)
    if (!data) {
      if (status === 'cancelled') {
        const { data: exists } = await supabase.from('orders').select('id, channel').eq('id', id).maybeSingle()
        if (exists && exists.channel === 'pos') {
          return fail(409, 'pos_cancel_required: POS 주문은 POS 취소로 처리해야 해요')
        }
      }
      return fail(404, 'order not found')
    }
    return json({ order: data })
  } catch (e) {
    return fail(400, errorMessage(e))
  }
}
