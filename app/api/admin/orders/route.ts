import { errorMessage, fail, json, requireAdmin, serverSupabase } from '@/lib/admin-api'

/** GET /api/admin/orders?limit=300 — 최근 주문(상품 포함) */
export async function GET(request: Request) {
  const denied = await requireAdmin(request)
  if (denied) return denied
  const limit = Math.min(1000, Math.max(1, Number(new URL(request.url).searchParams.get('limit')) || 300))
  try {
    const { data, error } = await serverSupabase()
      .from('orders')
      .select('*, order_items(*)')
      .order('created_at', { ascending: false })
      .limit(limit)
    if (error) return fail(500, error.message)
    return json({ orders: data })
  } catch (e) {
    return fail(500, errorMessage(e))
  }
}
