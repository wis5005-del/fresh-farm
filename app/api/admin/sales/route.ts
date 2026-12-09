import { errorMessage, fail, json, requireAdmin, serverSupabase } from '@/lib/admin-api'
import { isISODate } from '@/lib/kst'

/** GET /api/admin/sales?from=YYYY-MM-DD&to=YYYY-MM-DD — 일별 집계와 매입가 미입력 상품 */
export async function GET(request: Request) {
  const denied = await requireAdmin(request)
  if (denied) return denied
  const u = new URL(request.url)
  const from = u.searchParams.get('from') || ''
  const to = u.searchParams.get('to') || ''
  if (!isISODate(from) || !isISODate(to)) return fail(400, 'from and to must be YYYY-MM-DD')
  try {
    const db = serverSupabase()
    const [rows, missing] = await Promise.all([
      db.rpc('sales_daily', { p_from: from, p_to: to }),
      db.rpc('sales_missing_cost', { p_from: from, p_to: to }),
    ])
    if (rows.error) return fail(500, rows.error.message)
    return json({ rows: rows.data ?? [], missing: missing.error ? [] : (missing.data ?? []) })
  } catch (e) {
    return fail(500, errorMessage(e))
  }
}
