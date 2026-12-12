import { createClient } from '@/lib/supabase'
import type { PaymentMethod, PaymentStatus } from '@/types'

// 키오스크 "예약 주문 찾기"
// DB 함수 kiosk_lookup_orders(p_query) 하나만 부릅니다. 주문을 만들거나 재고를 바꾸지 않습니다.
//  - 입력: 연락처 전체(숫자 9~12자리) 또는 4자리(연락처 끝 4자리 / 카톡 픽업 번호)
//  - 결과: 어제~오늘, 취소·픽업완료가 아닌 주문 최대 10건. 이름은 가려서(홍*동) 오고, 연락처·메모는 오지 않습니다.

export type KioskOrderItem = { name: string; quantity: number; price: number; subtotal: number }

export type KioskFoundOrder = {
  order_number: string
  customer_name_masked: string
  pickup_code: string | null
  items: KioskOrderItem[]
  total_amount: number
  payment_status: PaymentStatus
  payment_method: PaymentMethod | null
  status: string
  pickup_time: string | null
  channel: string | null
  created_at: string
}

export type KioskLookupResult =
  | { ok: true; orders: KioskFoundOrder[] }
  | { ok: false; kind: 'invalid' | 'too_many' | 'network' | 'unknown' }

export const LOOKUP_ORDER_MESSAGES = {
  invalid: '전화번호 전체나 4자리 번호를 입력해 주세요',
  too_many: '조회가 너무 많아요. 잠시 후 다시 시도하거나 직원을 불러 주세요',
  network: '주문을 불러오지 못했어요. 다시 시도해 주세요',
  unknown: '주문을 불러오지 못했어요. 직원을 불러 주세요',
} as const

/** 입력 가능한 길이: 4자리 또는 9~12자리 */
export function isLookupQueryValid(digits: string) {
  return /^\d{4}$/.test(digits) || /^\d{9,12}$/.test(digits)
}

const TIMEOUT_MS = 8000

export async function lookupKioskOrders(digits: string): Promise<KioskLookupResult> {
  const q = digits.replace(/\D/g, '')
  if (!isLookupQueryValid(q)) return { ok: false, kind: 'invalid' }
  try {
    const supabase = createClient()
    const result = await Promise.race([
      supabase.rpc('kiosk_lookup_orders', { p_query: q }),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), TIMEOUT_MS)),
    ])
    if (result.error) {
      const msg = result.error.message || ''
      if (msg.startsWith('invalid_query')) return { ok: false, kind: 'invalid' }
      if (msg.startsWith('too_many_attempts')) return { ok: false, kind: 'too_many' }
      if (/failed to fetch|network|load failed|timeout/i.test(msg)) return { ok: false, kind: 'network' }
      return { ok: false, kind: 'unknown' }
    }
    const rows = Array.isArray(result.data) ? (result.data as KioskFoundOrder[]) : []
    return {
      ok: true,
      orders: rows.map((o) => ({
        ...o,
        total_amount: Number(o.total_amount) || 0,
        payment_status: (o.payment_status ?? 'unpaid') as PaymentStatus,
        items: (o.items ?? []).map((i) => ({
          name: String(i.name ?? ''),
          quantity: Number(i.quantity) || 0,
          price: Number(i.price) || 0,
          subtotal: Number(i.subtotal) || 0,
        })),
      })),
    }
  } catch {
    return { ok: false, kind: 'network' }
  }
}

/** 입력 중인 번호 보기 좋게: 01012345678 → 010-1234-5678 */
export function formatLookupDigits(d: string) {
  if (d.length <= 4) return d
  if (d.startsWith('02')) {
    if (d.length <= 5) return `${d.slice(0, 2)}-${d.slice(2)}`
    if (d.length <= 9) return `${d.slice(0, 2)}-${d.slice(2, d.length - 4)}-${d.slice(-4)}`.replace(/-$/, '')
    return `${d.slice(0, 2)}-${d.slice(2, 6)}-${d.slice(6)}`
  }
  if (d.length <= 7) return `${d.slice(0, 3)}-${d.slice(3)}`
  if (d.length <= 10) return `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}`
  return `${d.slice(0, 3)}-${d.slice(3, 7)}-${d.slice(7)}`
}
