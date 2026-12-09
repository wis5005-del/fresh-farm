import { errorMessage, fail, json, safeCompare, serverSupabase } from '@/lib/admin-api'
import { ingestMessages, type IncomingMessage } from '@/lib/kakao/server'

// 안드로이드 릴레이(메신저봇R)가 카톡 메시지를 보내는 곳
// 인증: Authorization: Bearer <KAKAO_INGEST_SECRET>  또는  X-Ingest-Secret: <값>
// 본문: { room, sender, text, timestamp?, message_id? }  또는  { messages: [...] } (최대 50)  또는  { ping: true }
function authorized(request: Request): boolean | null {
  const expected = process.env.KAKAO_INGEST_SECRET
  if (!expected || expected.length < 24) return null
  const h = request.headers.get('authorization') || ''
  const m = /^Bearer\s+(.+)$/i.exec(h.trim())
  const given = (m ? m[1] : request.headers.get('x-ingest-secret') || '').trim()
  return given.length > 0 && safeCompare(given, expected)
}

export async function POST(request: Request) {
  const ok = authorized(request)
  if (ok === null) return fail(503, 'KAKAO_INGEST_SECRET is not configured on the server')
  if (!ok) return fail(401, 'unauthorized')

  let body: Record<string, unknown>
  try {
    body = (await request.json()) as Record<string, unknown>
  } catch {
    return fail(400, 'body must be JSON')
  }
  if (!body || typeof body !== 'object') return fail(400, 'body must be a JSON object')

  try {
    const db = serverSupabase()
    const info = typeof body.info === 'string' ? body.info.slice(0, 120) : null
    await db.from('kakao_settings').update({ relay_last_seen_at: new Date().toISOString(), ...(info ? { relay_info: info } : {}) }).eq('id', 1)
    if (body.ping === true && !body.messages && !body.text) return json({ ok: true, pong: true })

    const raw = Array.isArray(body.messages) ? body.messages : [body]
    if (raw.length === 0) return json({ received: 0, results: [] })
    if (raw.length > 50) return fail(400, 'at most 50 messages per request')
    const msgs: IncomingMessage[] = []
    for (const r of raw) {
      if (!r || typeof r !== 'object') return fail(400, 'each message must be an object')
      const m = r as Record<string, unknown>
      const sender = typeof m.sender === 'string' ? m.sender : typeof m.author === 'string' ? m.author : ''
      const text = typeof m.text === 'string' ? m.text : typeof m.content === 'string' ? m.content : ''
      if (!sender.trim() || !text.trim()) return fail(400, 'sender and text are required')
      const ts = m.timestamp ?? m.time ?? null
      msgs.push({
        room: typeof m.room === 'string' ? m.room : null,
        sender,
        text,
        timestamp: typeof ts === 'number' || typeof ts === 'string' ? ts : null,
        message_id: m.message_id === undefined || m.message_id === null ? null : String(m.message_id),
      })
    }
    const results = await ingestMessages(db, msgs, 'relay')
    return json({ received: msgs.length, results: results.map((r) => ({ status: r.status, reason: r.reason })) })
  } catch (e) {
    return fail(500, errorMessage(e))
  }
}
