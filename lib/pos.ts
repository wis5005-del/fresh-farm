// 매장 POS (직원 계산) — 브라우저·서버 공용 타입과 도우미
// 데이터는 모두 서버 API(/api/pos/*, 관리자 세션 필요)로만 오갑니다. 브라우저는 Supabase에 직접 붙지 않습니다.

export type PosMethod = 'card' | 'cash'

export type PosProduct = {
  id: string
  name: string
  price: number
  stock: number
  barcode: string | null
  image_url: string | null
}

export type PosCartItem = PosProduct & { quantity: number }

export type PosOrderItem = { product_id: string | null; name: string; price: number; quantity: number }

export type PosOrder = {
  id: string
  order_number: string
  customer_name: string
  customer_phone?: string | null
  channel: string | null
  status: string
  payment_status: 'unpaid' | 'paid' | 'refunded'
  payment_method: string | null
  paid_at: string | null
  total_amount: number
  sale_date: string | null
  pickup_code: string | null
  pickup_time: string | null
  memo: string | null
  created_at: string
  items: PosOrderItem[]
}

export const POS_MAX_QTY = 99

export function won(n: number) {
  return `${Math.round(Number(n) || 0).toLocaleString('ko-KR')}원`
}

export function cartTotal(cart: PosCartItem[]) {
  return cart.reduce((sum, i) => sum + i.price * i.quantity, 0)
}
export function cartCount(cart: PosCartItem[]) {
  return cart.reduce((sum, i) => sum + i.quantity, 0)
}

/** 한 번의 결제 시도마다 새 키 (응답이 끊겨 다시 보내도 주문은 하나) */
export function newPosIdempotencyKey() {
  const id =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}-${Math.random().toString(36).slice(2, 12)}`
  return `pos-${id}`
}

export const CHANNEL_LABEL: Record<string, string> = {
  pos: 'POS',
  kiosk: '키오스크',
  kakao: '카톡',
  web: '웹',
}
export function channelLabel(c: string | null | undefined) {
  return CHANNEL_LABEL[c || 'web'] ?? (c || '웹')
}

export const METHOD_LABEL: Record<string, string> = { card: '카드', cash: '현금', transfer: '계좌이체', other: '기타' }
export function methodLabel(m: string | null | undefined) {
  return m ? (METHOD_LABEL[m] ?? m) : ''
}

export function paymentLabel(o: Pick<PosOrder, 'payment_status' | 'payment_method' | 'status'>) {
  if (o.status === 'cancelled' && o.payment_status === 'refunded') return '취소·환불'
  if (o.status === 'cancelled') return '취소'
  if (o.payment_status === 'refunded') return '환불'
  if (o.payment_status === 'paid') return `결제완료${o.payment_method ? ` · ${methodLabel(o.payment_method)}` : ''}`
  return '미결제'
}

export const STATUS_LABEL: Record<string, string> = {
  pending: '접수',
  preparing: '준비 중',
  ready: '준비 완료',
  completed: '픽업 완료',
  cancelled: '취소',
}
export function statusLabel(s: string) {
  return STATUS_LABEL[s] ?? s
}

/** KST 시각 "2026. 12. 16. 14:05" */
export function kstDateTime(iso: string | null | undefined) {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const p = new Intl.DateTimeFormat('ko-KR', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(d)
  const g = (t: string) => p.find((x) => x.type === t)?.value ?? ''
  return `${g('year')}. ${g('month')}. ${g('day')}. ${g('hour')}:${g('minute')}`
}
export function kstTime(iso: string | null | undefined) {
  return kstDateTime(iso).slice(-5)
}

/** 서버 오류 코드 → 직원용 안내 */
export function posErrorMessage(code: string | undefined | null): string {
  const raw = (code || '').trim()
  const m = /^([a-z_]+)\s*(?::\s*([\s\S]*))?$/.exec(raw)
  const c = m?.[1] ?? ''
  const detail = (m?.[2] ?? '').trim()
  const who = detail && !/^[0-9a-f-]{36}$/i.test(detail) ? ` (${detail})` : ''
  switch (c) {
    case 'out_of_stock':
      return `재고가 부족해요${who}`
    case 'product_unavailable':
      return `판매 중지된 상품이 있어요${who}`
    case 'product_not_published':
      return `아직 공개 전인 상품이 있어요${who}`
    case 'not_on_sale_today':
      return `오늘 판매 상품이 아니에요${who}`
    case 'mixed_sale_dates':
      return `판매일이 다른 상품이 섞여 있어요${who}`
    case 'invalid_quantity':
      return '수량은 1~99개로 해 주세요'
    case 'invalid_items':
      return '담긴 상품이 없어요'
    case 'invalid_payment_method':
      return '결제 수단을 골라 주세요'
    case 'cash_not_enough':
      return '받은 금액이 결제 금액보다 적어요'
    case 'invalid_idempotency_key':
    case 'idempotency_key_conflict':
      return '결제 요청이 겹쳤어요. 다시 시도해 주세요'
    case 'order_not_found':
      return '주문을 찾지 못했어요'
    case 'order_cancelled':
    case 'already_cancelled':
      return '이미 취소된 주문이에요'
    case 'order_refunded':
      return '환불된 주문이에요'
    case 'not_pos_order':
      return 'POS에서 계산한 주문만 여기서 취소할 수 있어요'
    case 'invalid_query':
      return '전화번호(전체 또는 끝 4자리)나 주문번호를 입력해 주세요'
    case 'unauthorized':
      return '로그인이 필요해요'
    case 'network_error':
      return '네트워크 연결을 확인해 주세요'
    default:
      return '처리하지 못했어요. 잠시 후 다시 시도해 주세요'
  }
}
