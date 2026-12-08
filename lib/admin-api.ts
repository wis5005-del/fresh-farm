import { createHash, timingSafeEqual, randomUUID } from 'node:crypto'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { todayKST, isISODate } from './kst'

export const BUCKET = 'product-images'
const MAX_IMAGE_BYTES = 3 * 1024 * 1024 // Vercel 함수 본문 한도(4.5MB) 안쪽

// ───────── 응답 도우미 ─────────
export function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } })
}
export function fail(status: number, error: string, details?: unknown) {
  return json({ error, ...(details !== undefined ? { details } : {}) }, status)
}

// ───────── 인증: Authorization: Bearer <ADMIN_API_TOKEN> ─────────
function digest(v: string) {
  return createHash('sha256').update(v, 'utf8').digest()
}

/** 토큰이 맞으면 null, 아니면 401/500 응답을 돌려줍니다. (상수 시간 비교) */
export function requireAdmin(request: Request): Response | null {
  const expected = process.env.ADMIN_API_TOKEN
  if (!expected || expected.length < 16) {
    return fail(500, 'ADMIN_API_TOKEN is not configured on the server')
  }
  const header = request.headers.get('authorization') || ''
  const match = /^Bearer\s+(.+)$/i.exec(header.trim())
  const given = match ? match[1].trim() : ''
  // 길이 정보가 새지 않도록 양쪽을 SHA-256으로 고정 길이로 만든 뒤 비교
  const ok = timingSafeEqual(digest(given), digest(expected)) && given.length > 0
  return ok ? null : fail(401, 'unauthorized')
}

// ───────── Supabase (서버 전용) ─────────
// SUPABASE_SERVICE_ROLE_KEY가 있으면 그것을, 없으면 앱과 같은 anon 키를 씁니다.
// (현재 RLS가 anon 쓰기를 허용하므로 anon으로도 동작합니다. 토큰 검사가 이 API의 문지기입니다.)
export function serverSupabase(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (!url || !key) throw new Error('Supabase env is not configured')
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
}

export function writeMode(): 'service_role' | 'anon' {
  return process.env.SUPABASE_SERVICE_ROLE_KEY ? 'service_role' : 'anon'
}

// ───────── 입력 파싱 (JSON 또는 multipart/form-data) ─────────
export type ParsedBody = { fields: Record<string, unknown>; file: File | null }

export async function parseBody(request: Request): Promise<ParsedBody> {
  const type = request.headers.get('content-type') || ''
  if (type.includes('multipart/form-data')) {
    const form = await request.formData()
    const fields: Record<string, unknown> = {}
    let file: File | null = null
    for (const [k, v] of form.entries()) {
      if (typeof v === 'string') fields[k] = v
      else if (k === 'image' || k === 'file') file = v
    }
    return { fields, file }
  }
  const text = await request.text()
  if (!text) return { fields: {}, file: null }
  const parsed = JSON.parse(text)
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('body must be a JSON object')
  return { fields: parsed as Record<string, unknown>, file: null }
}

// ───────── 값 검사 ─────────
export function str(v: unknown): string | undefined {
  if (v === undefined || v === null) return undefined
  const s = String(v).trim()
  return s === '' ? undefined : s
}
export function int(v: unknown, name: string): number | undefined {
  if (v === undefined || v === null || v === '') return undefined
  const n = typeof v === 'number' ? v : Number(String(v).replace(/[,\s원]/g, ''))
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < 0) throw new Error(`${name} must be a non-negative integer`)
  return n
}
/** 'taxable' | 'exempt' (한글 '과세' | '면세'도 허용). 비어 있으면 undefined */
export function taxType(v: unknown): 'taxable' | 'exempt' | undefined {
  const s = str(v)
  if (s === undefined) return undefined
  const t = s.toLowerCase()
  if (t === 'taxable' || s === '과세') return 'taxable'
  if (t === 'exempt' || s === '면세') return 'exempt'
  throw new Error("tax_type must be 'taxable' or 'exempt'")
}
export function bool(v: unknown): boolean | undefined {
  if (v === undefined || v === null || v === '') return undefined
  if (typeof v === 'boolean') return v
  const s = String(v).toLowerCase()
  if (['true', '1', 'yes', 'y', 'on'].includes(s)) return true
  if (['false', '0', 'no', 'n', 'off'].includes(s)) return false
  throw new Error('boolean field has an invalid value')
}
export function date(v: unknown): string | undefined {
  const s = str(v)
  if (s === undefined) return undefined
  if (s === 'today') return todayKST()
  if (!isISODate(s)) throw new Error('sale_date must be YYYY-MM-DD')
  return s
}

// ───────── 이미지 업로드 ─────────
const EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/heic': 'heic',
  'image/heif': 'heif',
}

function sniff(bytes: Uint8Array): string | undefined {
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return 'image/jpeg'
  if (bytes[0] === 0x89 && bytes[1] === 0x50) return 'image/png'
  if (bytes[0] === 0x47 && bytes[1] === 0x49) return 'image/gif'
  if (bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) return 'image/webp'
  return undefined
}

/** base64(데이터 URL 포함) 문자열이나 File을 Storage에 올리고 공개 URL을 돌려줍니다. */
export async function uploadImage(
  supabase: SupabaseClient,
  input: { base64?: string; file?: File | null; mime?: string },
  folder: 'products' | 'templates'
): Promise<string> {
  let bytes: Uint8Array
  let mime = input.mime
  if (input.file) {
    bytes = new Uint8Array(await input.file.arrayBuffer())
    mime = mime || input.file.type
  } else if (input.base64) {
    let b64 = input.base64.trim()
    const m = /^data:([\w/+.-]+);base64,([\s\S]*)$/.exec(b64)
    if (m) {
      mime = mime || m[1]
      b64 = m[2]
    }
    bytes = new Uint8Array(Buffer.from(b64.replace(/\s/g, ''), 'base64'))
  } else {
    throw new Error('no image provided')
  }
  if (bytes.byteLength === 0) throw new Error('image is empty')
  if (bytes.byteLength > MAX_IMAGE_BYTES) throw new Error('image is larger than 3MB; resize it before sending')
  mime = (mime && EXT[mime.toLowerCase()] ? mime.toLowerCase() : undefined) || sniff(bytes)
  if (!mime) throw new Error('unsupported image type (use jpeg, png, webp, gif or heic)')

  const path = `${folder}/${todayKST()}-${randomUUID()}.${EXT[mime]}`
  const { error } = await supabase.storage.from(BUCKET).upload(path, bytes, {
    contentType: mime,
    upsert: false,
  })
  if (error) throw new Error(`image upload failed: ${error.message}`)
  return supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl
}

export function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : String(e)
}
