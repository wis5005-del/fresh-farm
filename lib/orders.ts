import type { SupabaseClient } from '@supabase/supabase-js'

// 손님 주문은 DB 함수 place_order 하나로만 들어갑니다.
// 가격·재고·공개 여부는 DB가 직접 확인하고, 재고 차감도 같은 트랜잭션에서 합니다.
export type PlaceOrderInput = {
  name: string
  phone: string
  items: { product_id: string; quantity: number }[]
  pickupTime?: string | null
  memo?: string | null
  /** 같은 결제 시도를 다시 보내도 주문이 하나만 만들어지게 하는 키 (checkoutKey로 만드세요) */
  idempotencyKey?: string | null
}
export type PlacedOrder = {
  order_id: string
  order_number: string
  total_amount: number
  /** 픽업 날짜(판매일, YYYY-MM-DD) */
  sale_date?: string | null
  idempotent_replay?: boolean
}

const MESSAGES: Record<string, string> = {
  invalid_name: '이름을 확인해 주세요 (1~40자)',
  invalid_phone: '연락처를 확인해 주세요 (숫자 9~12자리)',
  invalid_items: '주문할 상품이 없어요',
  invalid_quantity: '수량을 확인해 주세요 (1~99개)',
  product_unavailable: '지금은 판매하지 않는 상품이에요',
  product_not_published: '아직 공개되지 않은 상품이에요',
  not_on_sale_today: '지금 주문할 수 있는 날짜의 상품이 아니에요',
  mixed_sale_dates: '한 주문에는 한 가지 픽업 날짜 상품만 담을 수 있어요',
  out_of_stock: '재고가 부족해요',
  invalid_idempotency_key: '주문 요청이 올바르지 않아요. 새로고침 후 다시 시도해 주세요',
  idempotency_key_conflict: '주문 요청이 올바르지 않아요. 새로고침 후 다시 시도해 주세요',
}

// ───────── 결제 시도 키 (중복 주문 방지) ─────────
// 한 번의 결제(브라우저 탭 기준)마다 임의 ID를 만들어 sessionStorage에 두고, 장바구니 내용·연락처가 같은 동안 같은 키를 씁니다.
// 응답이 늦거나 끊겨서 다시 눌러도 DB가 처음 만든 주문을 돌려주고, 주문이 성공하면 clearCheckoutKey()로 지웁니다.
const KEY_STORE = 'checkout_id'

function fnv(text: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return (h >>> 0).toString(36)
}

function randomId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}-${Math.random().toString(36).slice(2, 10)}`
}

export function checkoutKey(items: { product_id: string; quantity: number }[], phone: string): string {
  let id = ''
  try {
    id = sessionStorage.getItem(KEY_STORE) || ''
    if (!id) {
      id = randomId()
      sessionStorage.setItem(KEY_STORE, id)
    }
  } catch {
    id = randomId() // 저장소를 못 쓰는 브라우저: 이번 호출 안에서만 유효
  }
  const sig = [...items].sort((a, b) => a.product_id.localeCompare(b.product_id)).map((i) => `${i.product_id}x${i.quantity}`).join(',')
  return `web-${id}-${fnv(`${sig}|${phone.replace(/\D/g, '')}`)}`
}

export function clearCheckoutKey() {
  try {
    sessionStorage.removeItem(KEY_STORE)
  } catch {
    /* 저장소를 못 쓰면 무시 */
  }
}

export function orderErrorMessage(raw: string | undefined | null): string {
  const msg = raw || ''
  const code = msg.split(':')[0].trim()
  const base = MESSAGES[code]
  if (!base) return '주문하지 못했어요. 잠시 후 다시 시도해 주세요'
  const detail = msg.slice(code.length + 1).trim()
  // 상품 id(uuid)는 손님에게 보여주지 않아요
  if (!detail || /^[0-9a-f-]{36}$/i.test(detail)) return base
  return `${base}: ${detail}`
}

export async function placeOrder(
  supabase: SupabaseClient,
  input: PlaceOrderInput
): Promise<{ ok: true; order: PlacedOrder } | { ok: false; message: string; code?: string }> {
  const { data, error } = await supabase.rpc('place_order', {
    p_customer_name: input.name,
    p_customer_phone: input.phone,
    p_items: input.items,
    p_pickup_time: input.pickupTime || null,
    p_memo: input.memo || null,
    p_channel: 'web',
    ...(input.idempotencyKey ? { p_idempotency_key: input.idempotencyKey } : {}),
  })
  if (error || !data) return { ok: false, message: orderErrorMessage(error?.message), code: error ? (error.message || '').split(':')[0].trim() || 'unknown' : 'empty' }
  clearCheckoutKey()
  return { ok: true, order: data as PlacedOrder }
}
