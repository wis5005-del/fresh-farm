import { errorMessage, fail, json, serverSupabase } from '@/lib/admin-api'
import { clientIp } from '@/lib/login-limit'

/**
 * POST /api/kiosk/checkout — 키오스크 "매장 상품 계산" (공개, 로그인 없음)
 * { items: [{ product_id, quantity }], idempotency_key }
 * 서버(service_role)가 DB 함수 kiosk_checkout 하나를 부릅니다:
 *   오늘(한국 시간) 판매 상품만, 가격은 DB 값, 재고 차감, channel 'kiosk',
 *   결제완료(paid, 카드, paid_at)·픽업완료(completed)로 저장. 같은 키로 다시 오면 처음 주문을 돌려줍니다.
 * 브라우저는 더 이상 place_order를 직접 부르지 않습니다.
 *
 * 남용 막기: 같은 출처(Origin)에서 온 요청만, JSON만, 본문 8KB 이하,
 *   같은 IP 1분에 30번·전체 1분에 300번까지 (서버 메모리 기준).
 */

const WINDOW_MS = 60_000
const MAX_PER_IP = 30
const MAX_GLOBAL = 300
const MAX_BODY = 8 * 1024
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const KEY_RE = /^[A-Za-z0-9_.:-]{1,100}$/

const hits = new Map<string, number[]>()
let globalHits: number[] = []

function limited(ip: string) {
  const now = Date.now()
  globalHits = globalHits.filter((t) => now - t < WINDOW_MS)
  const mine = (hits.get(ip) ?? []).filter((t) => now - t < WINDOW_MS)
  const over = mine.length >= MAX_PER_IP || globalHits.length >= MAX_GLOBAL
  if (!over) {
    mine.push(now)
    globalHits.push(now)
  }
  hits.set(ip, mine)
  if (hits.size > 5000) {
    for (const [k, v] of hits) if (!v.some((t) => now - t < WINDOW_MS)) hits.delete(k)
  }
  return over
}

function sameOrigin(request: Request) {
  const origin = request.headers.get('origin')
  const host = request.headers.get('x-forwarded-host') || request.headers.get('host')
  if (!origin) return false
  try {
    return new URL(origin).host === host
  } catch {
    return false
  }
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return fail(403, 'cross-origin request rejected')
  if (!(request.headers.get('content-type') || '').includes('application/json')) return fail(415, 'invalid_items')
  if (limited(clientIp(request))) return fail(429, 'too_many_requests')
  try {
    const text = await request.text()
    if (text.length > MAX_BODY) return fail(413, 'invalid_items')
    let body: Record<string, unknown>
    try {
      const parsed = JSON.parse(text)
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return fail(400, 'invalid_items')
      body = parsed as Record<string, unknown>
    } catch {
      return fail(400, 'invalid_items')
    }
    const key = typeof body.idempotency_key === 'string' ? body.idempotency_key.trim() : ''
    if (!key || !KEY_RE.test(key)) return fail(400, 'invalid_idempotency_key')
    const raw = Array.isArray(body.items) ? (body.items as Record<string, unknown>[]) : []
    if (raw.length < 1 || raw.length > 30) return fail(400, 'invalid_items')
    const items: { product_id: string; quantity: number }[] = []
    for (const i of raw) {
      if (!i || typeof i !== 'object') return fail(400, 'invalid_items')
      const pid = String(i.product_id ?? '')
      const qty = Number(i.quantity)
      if (!UUID_RE.test(pid)) return fail(400, 'invalid_items')
      if (!Number.isInteger(qty) || qty < 1 || qty > 99) return fail(400, 'invalid_quantity')
      items.push({ product_id: pid, quantity: qty })
    }

    // 키오스크 결제는 옆 카드 단말기 → 결제 수단은 카드로 기록
    const { data, error } = await serverSupabase().rpc('kiosk_checkout', {
      p_items: items,
      p_idempotency_key: key,
      p_payment_method: 'card',
    })
    if (error) {
      const msg = error.message || 'unknown_error'
      return fail(error.code === 'P0001' ? 400 : 500, msg)
    }
    const r = (data ?? {}) as Record<string, unknown>
    if (!r.order_id || !r.order_number) return fail(500, 'unexpected_result')
    return json({
      order_id: r.order_id,
      order_number: r.order_number,
      total_amount: r.total_amount,
      sale_date: r.sale_date,
      items: r.items ?? [],
      idempotent_replay: r.idempotent_replay === true,
    })
  } catch (e) {
    return fail(500, errorMessage(e))
  }
}
