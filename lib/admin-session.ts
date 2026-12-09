// 관리자 세션 (서버 전용). 서명된 httpOnly 쿠키, Web Crypto만 사용해서 proxy·route 어디서나 동작합니다.
// 토큰 형식: v1.<만료 epoch초>.<nonce>.<HMAC-SHA256 base64url>
// 서명 키 = HMAC(ADMIN_SESSION_SECRET(없으면 ADMIN_API_TOKEN), "ff-admin-session-v1|" + ADMIN_PASSWORD)
//  → 비밀번호를 바꾸면 기존 세션이 모두 무효가 됩니다.

export const SESSION_COOKIE = 'ff_admin'
export const SESSION_TTL_SECONDS = 12 * 60 * 60

const enc = new TextEncoder()

function b64url(bytes: ArrayBuffer | Uint8Array) {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)
  let s = ''
  for (const b of arr) s += String.fromCharCode(b)
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

async function hmacKey(raw: Uint8Array<ArrayBuffer> | string) {
  return crypto.subtle.importKey('raw', typeof raw === 'string' ? enc.encode(raw) : raw, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
}

let cached: { material: string; key: CryptoKey } | null = null

/** 설정이 없으면 null (그때는 로그인 자체가 불가) */
async function signingKey(): Promise<CryptoKey | null> {
  const base = process.env.ADMIN_SESSION_SECRET || process.env.ADMIN_API_TOKEN
  const pw = process.env.ADMIN_PASSWORD
  if (!base || base.length < 16 || !pw) return null
  const material = `${base}\u0000${pw}`
  if (cached?.material === material) return cached.key
  const derived = await crypto.subtle.sign('HMAC', await hmacKey(base), enc.encode(`ff-admin-session-v1|${pw}`))
  const key = await hmacKey(new Uint8Array(derived))
  cached = { material, key }
  return key
}

/** 길이가 같아도 다른 문자열을 일정 시간에 비교 (Web Crypto 환경용) */
function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

export async function createSessionToken(nowMs = Date.now()): Promise<string | null> {
  const key = await signingKey()
  if (!key) return null
  const exp = Math.floor(nowMs / 1000) + SESSION_TTL_SECONDS
  const nonce = b64url(crypto.getRandomValues(new Uint8Array(16)))
  const body = `v1.${exp}.${nonce}`
  const sig = b64url(await crypto.subtle.sign('HMAC', key, enc.encode(body)))
  return `${body}.${sig}`
}

export async function verifySessionToken(token: string | undefined | null, nowMs = Date.now()): Promise<boolean> {
  if (!token || token.length > 200) return false
  const parts = token.split('.')
  if (parts.length !== 4 || parts[0] !== 'v1') return false
  const exp = Number(parts[1])
  if (!Number.isFinite(exp) || exp * 1000 <= nowMs || exp * 1000 > nowMs + (SESSION_TTL_SECONDS + 60) * 1000) return false
  const key = await signingKey()
  if (!key) return false
  const expected = b64url(await crypto.subtle.sign('HMAC', key, enc.encode(`${parts[0]}.${parts[1]}.${parts[2]}`)))
  return safeEqual(expected, parts[3])
}

/** Cookie 헤더에서 세션 값 꺼내기 */
export function readSessionCookie(cookieHeader: string | null): string | null {
  if (!cookieHeader) return null
  for (const part of cookieHeader.split(';')) {
    const i = part.indexOf('=')
    if (i > 0 && part.slice(0, i).trim() === SESSION_COOKIE) return decodeURIComponent(part.slice(i + 1).trim())
  }
  return null
}

export function sessionCookieOptions(maxAge = SESSION_TTL_SECONDS) {
  return {
    httpOnly: true,
    secure: true, // localhost도 브라우저가 보안 출처로 취급해서 개발 중에도 동작
    sameSite: 'lax' as const,
    path: '/',
    maxAge,
  }
}
