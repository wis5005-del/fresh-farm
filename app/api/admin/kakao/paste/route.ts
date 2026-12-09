import { date, errorMessage, fail, json, parseBody, requireAdmin, serverSupabase, str } from '@/lib/admin-api'
import { todayKST } from '@/lib/kst'
import { parseKakaoExport } from '@/lib/kakao/export'
import { parseMessage, REVIEW_LABEL } from '@/lib/kakao/parse'
import { ingestMessages, loadProducts, loadSettings } from '@/lib/kakao/server'

/**
 * POST /api/admin/kakao/paste
 * { text: 카톡 대화 내보내기/복사 텍스트, sale_date?: 'YYYY-MM-DD'(기본 오늘), room?: string, dry_run?: true }
 * dry_run이면 저장하지 않고 미리보기만 돌려줍니다.
 */
export async function POST(request: Request) {
  const denied = await requireAdmin(request)
  if (denied) return denied
  try {
    const { fields } = await parseBody(request)
    const text = typeof fields.text === 'string' ? fields.text : ''
    if (!text.trim()) return fail(400, 'text is required')
    if (text.length > 300_000) return fail(400, 'text is too long (max 300,000 chars)')
    const saleDate = date(fields.sale_date) ?? todayKST()
    const room = str(fields.room) ?? null
    const parsed = parseKakaoExport(text, saleDate)
    if (parsed.messages.length > 2000) return fail(400, 'too many messages at once (max 2000)')
    const db = serverSupabase()
    // 날짜가 있는 형식이어도 '판매일'은 고른 날짜로 맞춥니다(어제 밤 대화를 오늘 주문으로 넣는 경우 등)
    if (fields.dry_run === true || fields.dry_run === 'true') {
      const [products, settings] = await Promise.all([loadProducts(db, saleDate), loadSettings(db)])
      const preview = parsed.messages.map((m) => {
        const r = parseMessage(m.text, m.sender, { products, managers: settings.manager_nicknames })
        return {
          sender: m.sender,
          text: m.text,
          sent_at: m.sentAt,
          kind: r.kind,
          reason: r.kind === 'review' ? REVIEW_LABEL[r.code_] + ' · ' + r.reason : r.kind === 'ignore' ? r.reason : null,
          lines: r.kind === 'ignore' ? [] : r.lines.map((l) => ({ name: l.product_name, op: l.op, qty: l.qty })),
          cancel_all: r.kind === 'order' ? r.cancelAll : false,
          code: r.kind === 'ignore' ? null : r.code,
        }
      })
      return json({ room: parsed.room ?? room, format: parsed.format, skipped: parsed.skipped, sale_date: saleDate, preview })
    }
    const results = await ingestMessages(
      db,
      parsed.messages.map((m) => ({ sender: m.sender, text: m.text, timestamp: m.sentAt, room: room ?? parsed.room })),
      'paste',
      { saleDate, room: room ?? parsed.room }
    )
    const summary: Record<string, number> = {}
    for (const r of results) summary[r.status] = (summary[r.status] ?? 0) + 1
    return json({ received: results.length, summary, skipped: parsed.skipped, format: parsed.format, sale_date: saleDate })
  } catch (e) {
    return fail(500, errorMessage(e))
  }
}
