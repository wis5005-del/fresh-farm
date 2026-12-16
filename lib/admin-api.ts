import { createHash, timingSafeEqual, randomUUID } from 'node:crypto'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import 'server-only'
import { todayKST, isISODate } from './kst'
import { readSessionCookie, verifySessionToken } from './admin-session'

export const BUCKET = 'product-images'
const MAX_IMAGE_BYTES = 3 * 1024 * 1024 // Vercel 함수 본문 한도(4.5MB) 안쪽

// ───────── 응답 도우미 ─────────
export function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } })
}
export function fail(status: number, error: string, details?: unknown) {
  return json({ error, ...(details !== undefined ? { details } : {}) }, status)
}

// ───────── 인증 ─────────
// 1) Authorization: Bearer <ADMIN_API_TOKEN>  (봇·자동화용)
// 2) 관리자 화면 세션 쿠키 (서명된 httpOnly 쿠키). 쓰기 요청은 같은 출처(Origin)에서 온 것만 허용(CSRF 방지)
function digest(v: string) {
  return createHash('sha256').update(v, 'utf8').digest()
}

/** 일정 시간 비교 (길이 정보도 새지 않도록 SHA-256으로 고정 길이 비교) */
export function safeCompare(given: string, expected: string) {
  return timingSafeEqual(digest(given), digest(expected)) && given.length > 0
}

function bearerOk(request: Request): boolean | null {
  const header = request.headers.get('authorization') || ''
  const match = /^Bearer\s+(.+)$/i.exec(header.trim())
  if (!match) return null
  const expected = process.env.ADMIN_API_TOKEN
  if (!expected || expected.length < 16) return false
  return safeCompare(match[1].trim(), expected)
}

function sameOrigin(request: Request) {
  const origin = request.headers.get('origin')
  const host = request.headers.get('x-forwarded-host') || request.headers.get('host')
  if (!origin) {
    // 일부 브라우저는 같은 출처 GET/HEAD에 Origin을 안 붙입니다. 쓰기 요청은 Origin 필수.
    return request.method === 'GET' || request.method === 'HEAD'
  }
  try {
    return new URL(origin).host === host
  } catch {
    return false
  }
}

/** 통과하면 null, 아니면 401/403 응답 */
export async function requireAdmin(request: Request): Promise<Response | null> {
  const bearer = bearerOk(request)
  if (bearer === true) return null
  if (bearer === false) return fail(401, 'unauthorized')
  const ok = await verifySessionToken(readSessionCookie(request.headers.get('cookie')))
  if (!ok) return fail(401, 'unauthorized')
  if (!sameOrigin(request)) return fail(403, 'cross-origin request rejected')
  return null
}

// ───────── Supabase (서버 전용, service_role) ─────────
// 관리자 데이터는 항상 service_role 키로만 읽고 씁니다. 브라우저에는 이 키가 절대 가지 않습니다.
// 실수로 공개(anon/publishable) 키를 넣으면 거부합니다.
export function serviceKeyProblem(key: string | undefined): string | null {
  if (!key) return 'SUPABASE_SERVICE_ROLE_KEY is not configured on the server'
  if (process.env.ALLOW_NON_SERVICE_KEY_FOR_LOCAL_TESTS === '1' && process.env.VERCEL !== '1') return null
  if (key.startsWith('sb_publishable_')) return 'SUPABASE_SERVICE_ROLE_KEY holds a publishable (public) key, not a secret key'
  if (key.startsWith('sb_secret_')) return null
  const parts = key.split('.')
  if (parts.length === 3) {
    try {
      const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'))
      return payload.role === 'service_role' ? null : `SUPABASE_SERVICE_ROLE_KEY has role "${payload.role}", not service_role`
    } catch {
      return 'SUPABASE_SERVICE_ROLE_KEY is not a valid key'
    }
  }
  return 'SUPABASE_SERVICE_ROLE_KEY is not a recognised Supabase secret key'
}

export function serverSupabase(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  const problem = serviceKeyProblem(key)
  if (!url) throw new Error('NEXT_PUBLIC_SUPABASE_URL is not configured')
  if (problem) throw new Error(problem)
  return createClient(url, key!, { auth: { persistSession: false, autoRefreshToken: false } })
}

export function writeMode(): 'service_role' {
  return 'service_role'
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

/**
 * 바코드: 앞뒤 공백·제어문자 제거, 빈 값은 null. 영문·숫자·. _ - 만 1~64자.
 * undefined = 보내지 않음(바꾸지 않음)
 */
export function barcodeValue(v: unknown): string | null | undefined {
  if (v === undefined) return undefined
  if (v === null) return null
  const s = String(v).replace(/[\u0000-\u001F\u007F]/g, '').trim()
  if (s === '') return null
  if (!/^[0-9A-Za-z._-]{1,64}$/.test(s)) throw new Error('barcode must be 1-64 letters, digits, ".", "_" or "-" (no spaces)')
  return s
}

/** 같은 판매일에 같은 바코드를 쓰는 다른 상품 이름 (키오스크 스캔이 모호해지지 않도록) */
export async function barcodeConflict(
  supabase: SupabaseClient,
  code: string | null | undefined,
  saleDate: string | null | undefined,
  excludeId?: string
): Promise<string | null> {
  if (!code || !saleDate) return null
  let q = supabase.from('products').select('id, name').eq('sale_date', saleDate).eq('barcode', code).limit(1)
  if (excludeId) q = q.neq('id', excludeId)
  const { data, error } = await q
  if (error) throw new Error(`barcode check failed: ${error.message}`)
  return data && data.length > 0 ? String(data[0].name) : null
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
  folder: 'products' | 'templates' | 'reviews'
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

// ───────── 상품 상세 정보 (보관·원산지·중량·구성·소비기한) ─────────
export const DETAIL_KEYS = [
  'storage_type',
  'storage_note',
  'origin',
  'origin_note',
  'weight',
  'composition',
  'shelf_life_days',
  'expiry_note',
] as const
const STORAGE: Record<string, 'cold' | 'frozen' | 'room'> = {
  cold: 'cold',
  frozen: 'frozen',
  room: 'room',
  냉장: 'cold',
  냉동: 'frozen',
  실온: 'room',
}

function detailValue(key: (typeof DETAIL_KEYS)[number], v: unknown): unknown {
  if (key === 'storage_type') {
    const s = str(v)
    if (!s) return null
    const t = STORAGE[s.toLowerCase()]
    if (!t) throw new Error("storage_type must be 'cold' | 'frozen' | 'room' (냉장|냉동|실온)")
    return t
  }
  if (key === 'shelf_life_days') {
    const n = int(v, 'shelf_life_days')
    if (n !== undefined && n > 3650) throw new Error('shelf_life_days must be 0~3650')
    return n ?? null
  }
  const s = str(v)
  return s ? s.slice(0, 60) : null
}

/**
 * 상세 정보 필드를 읽습니다.
 * base가 있으면(템플릿·원본 상품) 보내지 않은 항목은 base 값을 이어받고, partial이면 보낸 항목만 돌려줍니다.
 */
export function readDetails(
  fields: Record<string, unknown>,
  base: Record<string, unknown> | null = null,
  partial = false
): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const k of DETAIL_KEYS) {
    if (fields[k] === undefined) {
      if (!partial) out[k] = base?.[k] ?? null
    } else {
      out[k] = detailValue(k, fields[k])
    }
  }
  return out
}

export function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : String(e)
}

// ───────── v4a 표시용 선택 필드 (카테고리·정가·단가 기준) ─────────
export const PRODUCT_CATEGORIES = ['과일', '채소', '반찬', '밀키트', '기타'] as const

/** 보낸 필드만 읽어요. 빈 값/null = 지우기(카테고리는 '기타'). 정가는 판매가보다 커야 해요 */
export function readDisplayFields(fields: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  if (fields.category !== undefined) {
    const c = str(fields.category) ?? '기타'
    if (!(PRODUCT_CATEGORIES as readonly string[]).includes(c)) throw new Error('category must be one of ' + PRODUCT_CATEGORIES.join(', '))
    out.category = c
  }
  if (fields.original_price !== undefined) out.original_price = int(fields.original_price, 'original_price') ?? null
  if (fields.unit_grams !== undefined) {
    const g = int(fields.unit_grams, 'unit_grams') ?? null
    if (g !== null && (g < 1 || g > 100000)) throw new Error('unit_grams must be between 1 and 100000')
    out.unit_grams = g
  }
  if (fields.servings !== undefined) {
    const n = int(fields.servings, 'servings') ?? null
    if (n !== null && (n < 1 || n > 99)) throw new Error('servings must be between 1 and 99')
    out.servings = n
  }
  return out
}

/** 정가(설정됐을 때) > 판매가 검사 */
export function checkOriginalPrice(original: unknown, price: unknown) {
  if (original === null || original === undefined) return
  if (typeof price === 'number' && typeof original === 'number' && original <= price) {
    throw new Error('original_price must be greater than price')
  }
}
