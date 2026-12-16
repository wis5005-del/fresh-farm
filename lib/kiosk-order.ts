import type { KioskCartItem } from '@/lib/kiosk'

// 키오스크 주문 (유일한 주문 지점)
// 서버 API /api/kiosk/checkout 만 부릅니다. 브라우저에서 Supabase를 직접 부르지 않습니다.
//  - 가격은 DB 값으로 계산하고, 재고는 함수 안에서 한 번에 차감합니다.
//  - 오늘(한국 시간) 판매 중인지, 공개 시각이 지났는지, 재고가 충분한지도 함수가 확인합니다.
//  - 성공하면 결제완료(카드)·픽업완료로 저장됩니다.
//  - 하나라도 실패하면 주문 전체가 취소됩니다(되돌리기 코드가 필요 없어요).

// 손님 이름·연락처·메모·채널 고정값은 서버(DB 함수 kiosk_checkout)가 넣습니다.

export type PlaceOrderErrorKind =
  | 'out_of_stock' // 재고 부족 / 품절
  | 'product_not_published' // 아직 공개 전
  | 'not_on_sale_today' // 오늘 판매일이 아님
  | 'product_unavailable' // 없거나 판매 중지
  | 'invalid_quantity' // 수량 1~99 밖
  | 'invalid_input' // invalid_name / invalid_phone / invalid_items (키오스크 설정 문제)
  | 'idempotency_invalid' // invalid_idempotency_key (중복 방지 키 형식 오류)
  | 'idempotency_conflict' // idempotency_key_conflict (같은 키를 다른 연락처가 사용)
  | 'network' // 요청이 서버에 닿지 않음 → "다시 시도" 모달
  | 'unknown' // 그 밖의 서버 오류 → "다시 시도" 모달

export type PlaceOrderResult =
  | {
      ok: true
      orderId: string
      orderNumber: string
      total: number
      /** 같은 키로 다시 보내서 DB가 처음 만든 주문을 돌려준 경우 (새 주문이 아니고 재고도 다시 줄지 않음) */
      replay: boolean
    }
  | {
      ok: false
      kind: PlaceOrderErrorKind
      /** 오류에 나온 상품 (이름 또는 id를 장바구니에서 찾아 이름으로 바꿈) */
      productName?: string
      /** out_of_stock일 때 남은 수량 */
      remaining?: number
    }

type PlaceOrderRaw = {
  order_id?: string
  order_number?: string
  total_amount?: number | string
  idempotent_replay?: boolean
}

const KNOWN: PlaceOrderErrorKind[] = [
  'out_of_stock',
  'product_not_published',
  'not_on_sale_today',
  'product_unavailable',
  'invalid_quantity',
]

/** "out_of_stock: 사과 (남은 수량 3)" 같은 DB 오류 문구를 해석합니다. */
export function parsePlaceOrderError(message: string, items: KioskCartItem[]): PlaceOrderResult & { ok: false } {
  const text = (message || '').trim()
  const m = /^([a-z_]+)\s*(?::\s*([\s\S]*))?$/.exec(text)
  const code = m?.[1] ?? ''
  const detail = (m?.[2] ?? '').trim()

  if (code === 'invalid_idempotency_key') return { ok: false, kind: 'idempotency_invalid' }
  if (code === 'idempotency_key_conflict') return { ok: false, kind: 'idempotency_conflict' }
  if (code === 'invalid_name' || code === 'invalid_phone' || code === 'invalid_items') {
    return { ok: false, kind: 'invalid_input' }
  }
  if (KNOWN.includes(code as PlaceOrderErrorKind)) {
    const kind = code as PlaceOrderErrorKind
    let name = detail
    let remaining: number | undefined
    const stock = /^([\s\S]*?)\s*\(남은 수량\s*(\d+)\)\s*$/.exec(detail)
    if (stock) {
      name = stock[1].trim()
      remaining = Number(stock[2])
    }
    // product_unavailable 은 상품 id만 줄 때가 있어서 장바구니에서 이름을 찾습니다
    const byId = items.find((item) => item.id === name)
    if (byId) name = byId.name
    return { ok: false, kind, productName: name || undefined, remaining }
  }
  // 코드가 없는 오류: 요청이 서버까지 못 간 경우(fetch 실패)와 그 밖의 서버 오류를 나눕니다
  if (/failed to fetch|networkerror|network request failed|load failed|fetch failed|timeout|aborted/i.test(text)) {
    return { ok: false, kind: 'network' }
  }
  return { ok: false, kind: 'unknown' }
}

// ───────── 결제 시도 키 (중복 주문 방지) ─────────
// 한 번의 결제 시도마다 kiosk-<uuid> 하나를 만들고, 응답이 끊겨 "다시 시도"를 누르면 같은 키를 다시 보냅니다.
// DB는 같은 키의 두 번째 요청에 처음 만든 주문을 돌려주므로 주문이 두 번 생기지 않습니다.
// 허용 형식: ^[A-Za-z0-9_.:-]{1,100}$
export function newKioskIdempotencyKey(): string {
  let id: string
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    id = crypto.randomUUID()
  } else {
    id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}-${Math.random().toString(36).slice(2, 12)}`
  }
  return `kiosk-${id}`
}

export async function placeKioskOrder(items: KioskCartItem[], idempotencyKey?: string | null): Promise<PlaceOrderResult> {
  try {
    // 브라우저 → 우리 서버(/api/kiosk/checkout) → DB 함수 kiosk_checkout (service_role 전용).
    // 서버가 오늘 판매 상품만 받고, 결제완료·픽업완료(카드)로 저장합니다.
    const res = await fetch('/api/kiosk/checkout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      cache: 'no-store',
      body: JSON.stringify({
        items: items.map((item) => ({ product_id: item.id, quantity: item.quantity })),
        idempotency_key: idempotencyKey ?? newKioskIdempotencyKey(),
      }),
      signal: AbortSignal.timeout(15000),
    })
    let data: unknown = null
    try {
      data = await res.json()
    } catch {
      data = null
    }
    if (!res.ok) {
      const msg = data && typeof data === 'object' && typeof (data as { error?: unknown }).error === 'string'
        ? ((data as { error: string }).error)
        : ''
      console.error('kiosk checkout failed', res.status, msg)
      // 429·5xx 는 "다시 시도" 모달로 (같은 키로 다시 보내도 주문은 한 번만)
      if (res.status === 429 || res.status >= 500 || !msg) return { ok: false, kind: res.status >= 500 ? 'network' : 'unknown' }
      return parsePlaceOrderError(msg, items)
    }
    const raw = (data ?? {}) as PlaceOrderRaw
    if (!raw.order_id || !raw.order_number) {
      console.error('kiosk checkout returned an unexpected result', data)
      return { ok: false, kind: 'unknown' }
    }
    return {
      ok: true,
      orderId: String(raw.order_id),
      orderNumber: String(raw.order_number),
      total: Number(raw.total_amount),
      replay: raw.idempotent_replay === true,
    }
  } catch (error) {
    console.error(error)
    return { ok: false, kind: 'network' }
  }
}
