import { errorMessage, fail, json, parseBody, requireAdmin, serverSupabase, str } from '@/lib/admin-api'

const STATUSES = ['pending', 'preparing', 'ready', 'completed', 'cancelled']
const PAYMENT_STATUSES = ['unpaid', 'paid', 'refunded']
const PAYMENT_METHODS = ['card', 'cash', 'transfer', 'other']

/**
 * PATCH /api/admin/orders/:id
 * { status?, payment_status?('unpaid'|'paid'|'refunded'), payment_method?('card'|'cash'|'transfer'|'other') }
 * - payment_status 'paid': 결제 수단(기본 card)과 결제 시각(paid_at=지금)을 함께 저장
 * - payment_status 'unpaid': 결제 수단·시각을 지움
 * - payment_status 'refunded': 결제 수단·시각은 그대로 둠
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

    const { data, error } = await serverSupabase()
      .from('orders')
      .update(patch)
      .eq('id', id)
      .select('id, status, payment_status, payment_method, paid_at')
      .maybeSingle()
    if (error) return fail(500, error.message)
    if (!data) return fail(404, 'order not found')
    return json({ order: data })
  } catch (e) {
    return fail(400, errorMessage(e))
  }
}
