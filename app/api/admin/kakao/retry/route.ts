import { date, errorMessage, fail, json, parseBody, requireAdmin, serverSupabase } from '@/lib/admin-api'
import { todayKST } from '@/lib/kst'
import { loadSettings, newCtx, processMessage, type MessageRow } from '@/lib/kakao/server'

/** POST /api/admin/kakao/retry { sale_date? } — 그날 검수함 메시지를 지금 상품·별칭으로 다시 맞추기 */
export async function POST(request: Request) {
  const denied = await requireAdmin(request)
  if (denied) return denied
  try {
    const { fields } = await parseBody(request)
    const saleDate = date(fields.sale_date) ?? todayKST()
    const db = serverSupabase()
    const { data, error } = await db.from('kakao_messages').select('*').eq('sale_date', saleDate).eq('status', 'review').order('sent_at').limit(300)
    if (error) return fail(500, error.message)
    const ctx = newCtx(await loadSettings(db))
    const summary: Record<string, number> = {}
    for (const m of (data ?? []) as MessageRow[]) {
      const r = await processMessage(db, m, ctx)
      summary[r.status] = (summary[r.status] ?? 0) + 1
    }
    return json({ checked: data?.length ?? 0, summary })
  } catch (e) {
    return fail(500, errorMessage(e))
  }
}
