import { errorMessage, fail, json, parseBody, requireAdmin, serverSupabase, str } from '@/lib/admin-api'
import { addAlias, applyOrder, loadSettings, newCtx, processMessage, type MessageRow } from '@/lib/kakao/server'

type Line = { product_id: string; op: 'add' | 'sub' | 'set' | 'remove'; qty: number }

/**
 * POST /api/admin/kakao/messages/:id
 *  { action: 'approve', lines: [{product_id, op, qty}], code?: '3857' | null, aliases?: [{product_id, alias}] }  검수 승인
 *  { action: 'not_order' }   주문 아님
 *  { action: 'retry' }       다시 맞추기 (별칭·상품을 고친 뒤)
 *  { action: 'revert' }      반영된 주문 되돌리기 → 검수함으로
 */
export async function POST(request: Request, ctx: RouteContext<'/api/admin/kakao/messages/[id]'>) {
  const denied = await requireAdmin(request)
  if (denied) return denied
  const { id } = await ctx.params
  try {
    const { fields } = await parseBody(request)
    const action = str(fields.action)
    const db = serverSupabase()
    const { data: msg, error } = await db.from('kakao_messages').select('*').eq('id', id).maybeSingle()
    if (error) return fail(500, error.message)
    if (!msg) return fail(404, 'message not found')
    const m = msg as MessageRow
    const touch = (patch: Record<string, unknown>) =>
      db.from('kakao_messages').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', id).select('*').single()

    if (action === 'not_order') {
      if (m.status === 'ordered') return fail(409, '이미 주문에 반영된 메시지예요. 먼저 되돌리기를 해 주세요')
      const r = await touch({ status: 'not_order', reason: '관리자: 주문 아님', resolved_at: new Date().toISOString() })
      return r.error ? fail(500, r.error.message) : json({ message: r.data })
    }

    if (action === 'retry') {
      if (m.status === 'ordered') return fail(409, '이미 주문에 반영된 메시지예요')
      const out = await processMessage(db, m, newCtx(await loadSettings(db)))
      const { data } = await db.from('kakao_messages').select('*').eq('id', id).single()
      return json({ outcome: out, message: data })
    }

    if (action === 'revert') {
      if (m.status !== 'ordered') return fail(409, '주문에 반영된 메시지만 되돌릴 수 있어요')
      const { data: lines } = await db.from('kakao_order_lines').select('product_id, delta').eq('message_id', id)
      const inv = new Map<string, number>()
      for (const l of lines ?? []) if (l.product_id) inv.set(l.product_id as string, (inv.get(l.product_id as string) ?? 0) + (l.delta as number))
      const undo = [...inv].filter(([, d]) => d !== 0).map(([product_id, d]) => ({ product_id, op: d > 0 ? 'sub' : 'add', qty: Math.abs(d) }))
      if (undo.length > 0) {
        const r = await applyOrder(db, m, undo as Line[], m.pickup_code, m.customer_key)
        if (!r.ok) return fail(409, '되돌리지 못했어요: ' + r.reason)
      }
      const r = await touch({ status: 'review', reason: '관리자가 되돌림', order_id: null, resolved_at: null })
      return r.error ? fail(500, r.error.message) : json({ message: r.data })
    }

    if (action === 'approve') {
      if (m.status === 'ordered') return fail(409, '이미 주문에 반영된 메시지예요')
      const raw = Array.isArray(fields.lines) ? fields.lines : []
      const lines: Line[] = []
      for (const x of raw) {
        const o = (x ?? {}) as Record<string, unknown>
        const op = String(o.op ?? 'add')
        const qty = Number(o.qty ?? 0)
        if (typeof o.product_id !== 'string' || !['add', 'sub', 'set', 'remove'].includes(op)) return fail(400, 'invalid line')
        if (op !== 'remove' && (!Number.isInteger(qty) || qty < 1 || qty > 99)) return fail(400, '수량은 1~99개')
        lines.push({ product_id: o.product_id, op: op as Line['op'], qty: op === 'remove' ? 0 : qty })
      }
      const cancelAll = fields.cancel_all === true
      if (lines.length === 0 && !cancelAll) return fail(400, '상품을 하나 이상 골라 주세요')
      const codeRaw = fields.code === null ? null : str(fields.code)
      if (codeRaw && !/^\d{4}$/.test(codeRaw)) return fail(400, '번호는 숫자 4자리')
      const code = codeRaw ?? null
      const aliases = Array.isArray(fields.aliases) ? fields.aliases : []
      const saved: string[] = []
      for (const a of aliases) {
        const o = (a ?? {}) as Record<string, unknown>
        if (typeof o.product_id === 'string' && typeof o.alias === 'string' && (await addAlias(db, o.product_id, o.alias))) saved.push(o.alias)
      }
      const r = await applyOrder(db, m, cancelAll ? [{ op: 'remove_all' }] : lines, code)
      if (!r.ok) return fail(409, r.reason)
      const u = await touch({
        status: 'ordered',
        reason: '관리자 승인' + (saved.length ? ' · 별칭 저장: ' + saved.join(', ') : ''),
        parsed: { ...(m.parsed ?? {}), manual: { lines, cancel_all: cancelAll, code }, applied: r.result },
        customer_key: r.key,
        pickup_code: r.code,
        order_id: r.result.order_id,
        resolved_at: new Date().toISOString(),
      })
      return u.error ? fail(500, u.error.message) : json({ message: u.data, order: r.result })
    }
    return fail(400, 'action must be approve, not_order, retry or revert')
  } catch (e) {
    return fail(500, errorMessage(e))
  }
}
