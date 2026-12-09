import type { SupabaseClient } from '@supabase/supabase-js'

// 손님 주문은 DB 함수 place_order 하나로만 들어갑니다.
// 가격·재고·공개 여부는 DB가 직접 확인하고, 재고 차감도 같은 트랜잭션에서 합니다.
export type PlaceOrderInput = {
  name: string
  phone: string
  items: { product_id: string; quantity: number }[]
  pickupTime?: string | null
  memo?: string | null
}
export type PlacedOrder = { order_id: string; order_number: string; total_amount: number }

const MESSAGES: Record<string, string> = {
  invalid_name: '이름을 확인해 주세요 (1~40자)',
  invalid_phone: '연락처를 확인해 주세요 (숫자 9~12자리)',
  invalid_items: '주문할 상품이 없어요',
  invalid_quantity: '수량을 확인해 주세요 (1~99개)',
  product_unavailable: '지금은 판매하지 않는 상품이에요',
  product_not_published: '아직 공개되지 않은 상품이에요',
  not_on_sale_today: '오늘 판매하는 상품이 아니에요',
  out_of_stock: '재고가 부족해요',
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
): Promise<{ ok: true; order: PlacedOrder } | { ok: false; message: string }> {
  const { data, error } = await supabase.rpc('place_order', {
    p_customer_name: input.name,
    p_customer_phone: input.phone,
    p_items: input.items,
    p_pickup_time: input.pickupTime || null,
    p_memo: input.memo || null,
    p_channel: 'web',
  })
  if (error || !data) return { ok: false, message: orderErrorMessage(error?.message) }
  return { ok: true, order: data as PlacedOrder }
}
