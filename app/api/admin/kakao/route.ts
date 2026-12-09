import { errorMessage, fail, json, requireAdmin, serverSupabase } from '@/lib/admin-api'
import { isISODate, todayKST } from '@/lib/kst'
import { loadProducts, loadSettings } from '@/lib/kakao/server'

const STATUSES = ['review', 'ordered', 'ignored', 'not_order', 'new']

/** GET /api/admin/kakao?date=YYYY-MM-DD&status=review|all&limit=200 — 카톡 메시지, 건수, 연결 상태, 그날 상품 */
export async function GET(request: Request) {
  const denied = await requireAdmin(request)
  if (denied) return denied
  const u = new URL(request.url)
  const date = u.searchParams.get('date') || todayKST()
  if (!isISODate(date)) return fail(400, 'date must be YYYY-MM-DD')
  const status = u.searchParams.get('status') || 'all'
  const limit = Math.min(500, Math.max(1, Number(u.searchParams.get('limit')) || 200))
  try {
    const db = serverSupabase()
    let q = db.from('kakao_messages').select('*, orders(order_number, pickup_code, total_amount, status)').eq('sale_date', date)
    if (status !== 'all') {
      if (!STATUSES.includes(status)) return fail(400, 'invalid status')
      q = q.eq('status', status)
    }
    const [msgs, counts, settingsRow, lastRelay, products, reviewAll] = await Promise.all([
      q.order('sent_at', { ascending: status === 'review' }).limit(limit),
      db.from('kakao_messages').select('status').eq('sale_date', date).limit(5000),
      db.from('kakao_settings').select('relay_last_seen_at, relay_info').eq('id', 1).maybeSingle(),
      db.from('kakao_messages').select('received_at').eq('source', 'relay').order('received_at', { ascending: false }).limit(1),
      loadProducts(db, date),
      db.from('kakao_messages').select('id', { count: 'exact', head: true }).eq('status', 'review'),
    ])
    if (msgs.error) return fail(500, msgs.error.message)
    const c: Record<string, number> = { review: 0, ordered: 0, ignored: 0, not_order: 0, new: 0, total: 0 }
    for (const r of counts.data ?? []) {
      c[r.status as string] = (c[r.status as string] ?? 0) + 1
      c.total++
    }
    return json({
      date,
      messages: msgs.data,
      counts: c,
      review_all_days: reviewAll.count ?? 0,
      settings: await loadSettings(db),
      relay: {
        configured: !!process.env.KAKAO_INGEST_SECRET && process.env.KAKAO_INGEST_SECRET.length >= 24,
        last_seen_at: settingsRow.data?.relay_last_seen_at ?? null,
        info: settingsRow.data?.relay_info ?? null,
        last_message_at: lastRelay.data?.[0]?.received_at ?? null,
      },
      products: products.map((p) => ({ id: p.id, name: p.name, aliases: p.aliases, price: p.price, stock: p.stock, state: p.state, image_url: p.image_url })),
    })
  } catch (e) {
    return fail(500, errorMessage(e))
  }
}
