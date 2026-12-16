import { errorMessage, fail, parseBody, requireAdmin, serverSupabase, str } from '@/lib/admin-api'
import { rpcJson } from '@/lib/pos-server'

/**
 * POST /api/pos/checkout
 * { items: [{ product_id, quantity }], payment_method: 'card'|'cash', idempotency_key, cash_received? }
 * DB 함수 pos_checkout 하나로: 가격은 DB 값, 재고 차감, channel 'pos', 결제완료·픽업완료 저장.
 * 같은 idempotency_key로 다시 보내면 처음 주문을 돌려줍니다 (replay: true).
 */
export async function POST(request: Request) {
  const denied = await requireAdmin(request)
  if (denied) return denied
  try {
    const { fields } = await parseBody(request)
    const method = str(fields.payment_method)
    if (method !== 'card' && method !== 'cash') return fail(400, 'invalid_payment_method')
    const key = str(fields.idempotency_key)
    if (!key || !/^[A-Za-z0-9_.:-]{1,100}$/.test(key)) return fail(400, 'invalid_idempotency_key')
    const raw = Array.isArray(fields.items) ? (fields.items as Record<string, unknown>[]) : []
    if (raw.length < 1 || raw.length > 30) return fail(400, 'invalid_items')
    const items = raw.map((i) => ({ product_id: String(i.product_id ?? ''), quantity: Number(i.quantity) }))
    if (items.some((i) => !i.product_id || !Number.isInteger(i.quantity) || i.quantity < 1 || i.quantity > 99)) {
      return fail(400, 'invalid_quantity')
    }
    let cash: number | null = null
    if (method === 'cash' && fields.cash_received !== undefined && fields.cash_received !== null && fields.cash_received !== '') {
      cash = Number(fields.cash_received)
      if (!Number.isInteger(cash) || cash < 0 || cash > 100_000_000) return fail(400, 'cash_not_enough')
    }
    return await rpcJson(serverSupabase(), 'pos_checkout', {
      p_items: items,
      p_payment_method: method,
      p_idempotency_key: key,
      p_cash_received: cash,
    })
  } catch (e) {
    return fail(500, errorMessage(e))
  }
}
