import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { fail, json } from '@/lib/admin-api'
import type { PosOrder } from '@/lib/pos'

// 매장 POS 서버 도우미 (service_role 전용 — 라우트에서 requireAdmin 통과 후에만 사용)

type Row = Record<string, unknown> & { order_items?: Record<string, unknown>[] | null }

export function toPosOrder(r: Row): PosOrder {
  const items = Array.isArray(r.items) ? (r.items as Record<string, unknown>[]) : (r.order_items ?? [])
  return {
    id: String(r.id),
    order_number: String(r.order_number ?? ''),
    customer_name: String(r.customer_name ?? ''),
    customer_phone: (r.customer_phone as string | null | undefined) ?? null,
    channel: (r.channel as string | null) ?? null,
    status: String(r.status ?? 'pending'),
    payment_status: ((r.payment_status as string) || 'unpaid') as PosOrder['payment_status'],
    payment_method: (r.payment_method as string | null) ?? null,
    paid_at: (r.paid_at as string | null) ?? null,
    total_amount: Number(r.total_amount) || 0,
    sale_date: (r.sale_date as string | null) ?? null,
    pickup_code: (r.pickup_code as string | null) ?? null,
    pickup_time: (r.pickup_time as string | null) ?? null,
    memo: (r.memo as string | null) ?? null,
    created_at: String(r.created_at ?? ''),
    items: [...items]
      .sort((a, b) => String(a.created_at ?? '').localeCompare(String(b.created_at ?? '')))
      .map((i) => ({
        product_id: (i.product_id as string | null) ?? null,
        name: String(i.name ?? i.product_name ?? ''),
        price: Number(i.price) || 0,
        quantity: Number(i.quantity) || 0,
      })),
  }
}

/** DB 함수 오류(P0001 'code: detail')는 400, 그 밖은 500 */
export function rpcFail(error: { message?: string; code?: string } | null) {
  const msg = error?.message || 'unknown_error'
  return fail(error?.code === 'P0001' ? 400 : 500, msg)
}

export async function rpcJson(supabase: SupabaseClient, fn: string, args: Record<string, unknown>) {
  const { data, error } = await supabase.rpc(fn, args)
  if (error) return rpcFail(error)
  return json({ order: toPosOrder(data as Row), replay: (data as Row)?.idempotent_replay === true })
}

export const ORDER_SELECT =
  'id, order_number, customer_name, customer_phone, channel, status, payment_status, payment_method, paid_at, total_amount, sale_date, pickup_code, pickup_time, memo, created_at, order_items(product_id, product_name, price, quantity, created_at)'

export function isUuid(v: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)
}
