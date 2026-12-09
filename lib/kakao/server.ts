import 'server-only'
import { createHash } from 'node:crypto'
import type { SupabaseClient } from '@supabase/supabase-js'
import { dateKST } from '@/lib/kst'
import {
  nicknameBase,
  norm,
  parseMessage,
  REVIEW_LABEL,
  type LineOp,
  type ParseResult,
  type ParserProduct,
} from './parse'

// 카톡 메시지 저장 → 해석 → 주문 반영 (서버 전용, service_role 클라이언트로만 호출)

export type IncomingMessage = {
  room?: string | null
  sender: string
  text: string
  /** ISO 또는 epoch(ms). 없으면 받은 시각 */
  timestamp?: string | number | null
  message_id?: string | null
}
export type KakaoSettings = { manager_nicknames: string[]; room_names: string[] }
export type MessageRow = {
  id: string
  dedupe_key: string
  source: 'relay' | 'paste'
  external_id: string | null
  room: string | null
  sender: string
  text: string
  sent_at: string
  received_at: string
  sale_date: string
  status: 'new' | 'ordered' | 'review' | 'ignored' | 'not_order'
  reason: string | null
  parsed: Record<string, unknown> | null
  customer_key: string | null
  pickup_code: string | null
  order_id: string | null
}
export type ProcessOutcome = { id: string | null; status: MessageRow['status'] | 'duplicate'; reason: string | null; order_number?: string | null }

const RPC_ERRORS: Record<string, string> = {
  invalid_customer: '손님 정보가 없어요',
  invalid_code: '번호는 숫자 4자리여야 해요',
  invalid_lines: '주문 내용을 읽지 못했어요',
  invalid_quantity: '수량은 1~99개만 돼요',
  product_unavailable: '판매하지 않는 상품',
  product_not_published: '아직 공개 전 상품',
  not_on_sale_today: '이 판매일 상품이 아님',
  out_of_stock: '재고 부족',
  not_in_order: '취소할 주문이 없어요',
}
export function rpcErrorText(raw: string | undefined | null): string {
  const msg = raw || ''
  const code = msg.split(':')[0].trim()
  const base = RPC_ERRORS[code]
  if (!base) return '주문 반영 실패: ' + msg.slice(0, 120)
  const detail = msg.slice(code.length + 1).trim()
  return detail && !/^[0-9a-f-]{36}$/i.test(detail) ? base + ': ' + detail : base
}

export function normalizeList(v: unknown): string[] {
  const arr = Array.isArray(v) ? v : typeof v === 'string' ? v.split(/[\n,]/) : []
  const out: string[] = []
  for (const x of arr) {
    const s = String(x ?? '').normalize('NFKC').trim().slice(0, 60)
    if (s && !out.some((o) => norm(o) === norm(s))) out.push(s)
  }
  return out.slice(0, 50)
}

export async function loadSettings(db: SupabaseClient): Promise<KakaoSettings> {
  const { data } = await db.from('kakao_settings').select('manager_nicknames, room_names').eq('id', 1).maybeSingle()
  return { manager_nicknames: data?.manager_nicknames ?? [], room_names: data?.room_names ?? [] }
}

/** 그 판매일의 상품 전부(숨김·예약·품절 포함)를 해석기 형식으로 */
export async function loadProducts(db: SupabaseClient, saleDate: string): Promise<(ParserProduct & { price: number; stock: number; image_url: string | null })[]> {
  const { data, error } = await db
    .from('products')
    .select('id, name, aliases, price, stock, is_active, publish_at, image_url, sort_order, created_at')
    .eq('sale_date', saleDate)
    .order('sort_order', { ascending: true, nullsFirst: false })
    .order('created_at', { ascending: true })
  if (error) throw new Error('products: ' + error.message)
  const now = Date.now()
  return (data ?? []).map((p) => ({
    id: p.id as string,
    name: p.name as string,
    aliases: (p.aliases as string[] | null) ?? [],
    price: p.price as number,
    stock: p.stock as number,
    image_url: (p.image_url as string | null) ?? null,
    state: !p.is_active
      ? 'inactive'
      : p.publish_at && new Date(p.publish_at as string).getTime() > now
        ? 'not_published'
        : (p.stock as number) <= 0
          ? 'sold_out'
          : 'ok',
  }))
}

function toDate(ts: IncomingMessage['timestamp']): Date {
  if (ts === null || ts === undefined || ts === '') return new Date()
  const d = typeof ts === 'number' || /^\d{10,13}$/.test(String(ts)) ? new Date(Number(ts) < 1e12 ? Number(ts) * 1000 : Number(ts)) : new Date(String(ts))
  return Number.isNaN(d.getTime()) ? new Date() : d
}

/** 내용 기준 중복 키: 보낸 사람 + 내용 + 분 단위 시각 (방 이름은 경로마다 다를 수 있어 제외) */
export function contentKey(sender: string, text: string, sentAt: Date): string {
  const minute = new Date(Math.floor(sentAt.getTime() / 60000) * 60000).toISOString()
  return createHash('sha256').update(norm(sender) + '\u0000' + text.normalize('NFKC').trim() + '\u0000' + minute).digest('hex').slice(0, 40)
}

type Ctx = { settings: KakaoSettings; products: Map<string, Awaited<ReturnType<typeof loadProducts>>> }

async function productsFor(db: SupabaseClient, ctx: Ctx, saleDate: string) {
  let list = ctx.products.get(saleDate)
  if (!list) {
    list = await loadProducts(db, saleDate)
    ctx.products.set(saleDate, list)
  }
  return list
}

export function newCtx(settings: KakaoSettings): Ctx {
  return { settings, products: new Map() }
}

/** 메시지 여러 개 저장 + 처리 (보낸 시각 순서대로) */
export async function ingestMessages(
  db: SupabaseClient,
  input: IncomingMessage[],
  source: 'relay' | 'paste',
  opts: { saleDate?: string; room?: string | null } = {}
): Promise<ProcessOutcome[]> {
  const ctx = newCtx(await loadSettings(db))
  const prepared = input
    .map((m, i) => ({ m, i, at: toDate(m.timestamp) }))
    .sort((a, b) => a.at.getTime() - b.at.getTime() || a.i - b.i)
  const out: ProcessOutcome[] = new Array(input.length)
  const seen = new Map<string, number>()
  // 붙여넣기: 릴레이로 이미 받은 같은 메시지(±2분)는 건너뜀
  const relayIndex = new Map<string, number[]>()
  if (source === 'paste') {
    const dates = [...new Set(prepared.map((p) => opts.saleDate ?? dateKST(p.at)))]
    const { data } = await db.from('kakao_messages').select('sender, text, sent_at').eq('source', 'relay').in('sale_date', dates).limit(5000)
    for (const r of data ?? []) {
      const k = norm(r.sender as string) + '\u0000' + (r.text as string).normalize('NFKC').trim()
      relayIndex.set(k, [...(relayIndex.get(k) ?? []), new Date(r.sent_at as string).getTime()])
    }
  }
  for (const { m, i, at } of prepared) {
    const sender = String(m.sender ?? '').normalize('NFKC').trim().slice(0, 80)
    const text = String(m.text ?? '').normalize('NFKC').replace(/\r/g, '').slice(0, 2000)
    if (!sender || !text.trim()) {
      out[i] = { id: null, status: 'ignored', reason: '보낸 사람 또는 내용 없음' }
      continue
    }
    if (source === 'paste') {
      const times = relayIndex.get(norm(sender) + '\u0000' + text.trim()) ?? []
      if (times.some((t) => Math.abs(t - at.getTime()) <= 120_000)) {
        out[i] = { id: null, status: 'duplicate', reason: '이미 자동으로 받은 메시지' }
        continue
      }
    }
    let key = contentKey(sender, text, at)
    const n = (seen.get(key) ?? 0) + 1
    seen.set(key, n)
    if (n > 1) key += '#' + n
    const externalId = m.message_id ? String(m.message_id).slice(0, 80) : null
    const row = {
      dedupe_key: key,
      source,
      external_id: externalId,
      room: (m.room ?? opts.room ?? null) ? String(m.room ?? opts.room).normalize('NFKC').trim().slice(0, 120) : null,
      sender,
      text,
      sent_at: at.toISOString(),
      sale_date: opts.saleDate ?? dateKST(at),
      status: 'new' as const,
    }
    let inserted = await db.from('kakao_messages').upsert(row, { onConflict: 'dedupe_key', ignoreDuplicates: true }).select('*')
    if (inserted.error) throw new Error('kakao_messages: ' + inserted.error.message)
    if ((inserted.data ?? []).length === 0 && externalId) {
      // 같은 분에 같은 내용이지만 메시지 id가 다르면 진짜 새 메시지
      const { data: ex } = await db.from('kakao_messages').select('external_id').eq('dedupe_key', key).maybeSingle()
      if (ex?.external_id && ex.external_id !== externalId) {
        inserted = await db.from('kakao_messages').upsert({ ...row, dedupe_key: key + '#' + externalId }, { onConflict: 'dedupe_key', ignoreDuplicates: true }).select('*')
        if (inserted.error) throw new Error('kakao_messages: ' + inserted.error.message)
      }
    }
    const saved = (inserted.data ?? [])[0] as MessageRow | undefined
    if (!saved) {
      out[i] = { id: null, status: 'duplicate', reason: '이미 받은 메시지' }
      continue
    }
    out[i] = await processMessage(db, saved, ctx)
  }
  return out
}

/** 손님 구분: 번호가 있으면 "번호|닉네임", 없으면 같은 날 같은 닉네임의 진행 중 주문 번호를 이어 씀 */
async function resolveCustomer(db: SupabaseClient, saleDate: string, sender: string, code: string | null) {
  const base = nicknameBase(sender)
  const { data } = await db
    .from('orders')
    .select('id, customer_key, pickup_code')
    .eq('channel', 'kakao')
    .eq('sale_date', saleDate)
    .in('status', ['pending', 'preparing', 'ready'])
    .like('customer_key', '%|' + base.replace(/[%_\\]/g, (c) => '\\' + c))
  const mine = (data ?? []).filter((o) => (o.customer_key as string).split('|').slice(1).join('|') === base)
  if (code) {
    const key = code + '|' + base
    if (!mine.some((o) => o.customer_key === key)) {
      const noCode = mine.find((o) => o.customer_key === '|' + base)
      if (noCode) {
        // 번호 없이 먼저 주문한 손님이 나중에 번호를 알려 줌 → 그 주문에 번호를 붙임
        await db.from('orders').update({ customer_key: key, pickup_code: code }).eq('id', noCode.id)
        return { key, code, note: '먼저 받은 주문에 번호를 붙였어요' }
      }
    }
    return { key, code, note: null }
  }
  const coded = mine.filter((o) => o.pickup_code)
  if (coded.length === 1) return { key: coded[0].customer_key as string, code: coded[0].pickup_code as string, note: '앞서 알려 준 번호 사용' }
  return { key: '|' + base, code: null, note: '번호 없음 · 닉네임으로 묶음' }
}

type ApplyLine = { product_id?: string; op: LineOp | 'remove_all'; qty?: number }

export async function applyOrder(
  db: SupabaseClient,
  msg: Pick<MessageRow, 'id' | 'sale_date' | 'sender'>,
  lines: ApplyLine[],
  code: string | null,
  forceKey?: string | null
): Promise<{ ok: true; result: Record<string, unknown>; key: string; code: string | null; note: string | null } | { ok: false; reason: string }> {
  const who = forceKey ? { key: forceKey, code, note: null } : await resolveCustomer(db, msg.sale_date, msg.sender, code)
  const { data, error } = await db.rpc('kakao_apply_order', {
    p_sale_date: msg.sale_date,
    p_customer_name: msg.sender,
    p_customer_key: who.key,
    p_pickup_code: who.code,
    p_message_id: msg.id,
    p_lines: lines,
  })
  if (error || !data) return { ok: false, reason: rpcErrorText(error?.message) }
  return { ok: true, result: data as Record<string, unknown>, key: who.key, code: who.code, note: who.note }
}

async function save(db: SupabaseClient, id: string, patch: Partial<MessageRow> & { resolved_at?: string | null }) {
  const { error } = await db.from('kakao_messages').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', id)
  if (error) throw new Error('kakao_messages update: ' + error.message)
}

/** 저장된 메시지 하나를 (다시) 해석해서 주문에 반영 */
export async function processMessage(db: SupabaseClient, msg: MessageRow, ctx: Ctx): Promise<ProcessOutcome> {
  const { settings } = ctx
  if (settings.room_names.length > 0 && msg.room && !settings.room_names.some((r) => norm(r) === norm(msg.room!))) {
    await save(db, msg.id, { status: 'ignored', reason: '다른 방 메시지', parsed: null })
    return { id: msg.id, status: 'ignored', reason: '다른 방 메시지' }
  }
  const products = await productsFor(db, ctx, msg.sale_date)
  const parsed: ParseResult = parseMessage(msg.text, msg.sender, { products, managers: settings.manager_nicknames })
  if (parsed.kind === 'ignore') {
    await save(db, msg.id, { status: 'ignored', reason: parsed.reason, parsed: parsed as unknown as Record<string, unknown> })
    return { id: msg.id, status: 'ignored', reason: parsed.reason }
  }
  if (parsed.kind === 'review') {
    const reason = REVIEW_LABEL[parsed.code_] + ' · ' + parsed.reason
    await save(db, msg.id, { status: 'review', reason, parsed: parsed as unknown as Record<string, unknown>, pickup_code: parsed.code })
    return { id: msg.id, status: 'review', reason }
  }
  const lines: ApplyLine[] = parsed.cancelAll ? [{ op: 'remove_all' }] : parsed.lines.map((l) => ({ product_id: l.product_id, op: l.op, qty: l.qty }))
  const r = await applyOrder(db, msg, lines, parsed.code)
  if (!r.ok) {
    await save(db, msg.id, { status: 'review', reason: r.reason, parsed: parsed as unknown as Record<string, unknown>, pickup_code: parsed.code })
    return { id: msg.id, status: 'review', reason: r.reason }
  }
  // 재고 바뀜 → 다음 메시지는 새로 불러온 상품 상태로 판단
  ctx.products.delete(msg.sale_date)
  const notes = [...parsed.notes, ...(r.note ? [r.note] : [])]
  await save(db, msg.id, {
    status: 'ordered',
    reason: notes.length ? notes.join(' · ') : null,
    parsed: { ...(parsed as unknown as Record<string, unknown>), applied: r.result },
    customer_key: r.key,
    pickup_code: r.code,
    order_id: r.result.order_id as string,
    resolved_at: new Date().toISOString(),
  })
  return { id: msg.id, status: 'ordered', reason: notes.join(' · ') || null, order_number: (r.result.order_number as string) ?? null }
}

/** 별칭 추가 (상품 + 같은 이름의 라이브러리 상품) */
export async function addAlias(db: SupabaseClient, productId: string, alias: string): Promise<boolean> {
  const a = alias.normalize('NFKC').trim().slice(0, 40)
  if (!norm(a)) return false
  const { data: p } = await db.from('products').select('id, name, aliases').eq('id', productId).maybeSingle()
  if (!p) return false
  const cur = (p.aliases as string[] | null) ?? []
  if (!cur.some((x) => norm(x) === norm(a)) && norm(p.name as string) !== norm(a)) {
    await db.from('products').update({ aliases: [...cur, a] }).eq('id', productId)
  }
  const { data: tpls } = await db.from('product_templates').select('id, aliases').eq('name', p.name as string)
  for (const t of tpls ?? []) {
    const ta = (t.aliases as string[] | null) ?? []
    if (!ta.some((x) => norm(x) === norm(a))) await db.from('product_templates').update({ aliases: [...ta, a] }).eq('id', t.id)
  }
  return true
}

