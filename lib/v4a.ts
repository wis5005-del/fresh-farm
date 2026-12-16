// v4a '마켓 저널' 손님 화면 도우미: 할인·단가 표시, 카테고리, 최근 본 상품, 표시용 추가 정보
import { inferCategory } from './brand'

/** 상품 표시용 추가 정보 (DB 새 컬럼 · /api/products/display 에서 받아요) */
export type ProductExtra = {
  id: string
  category: string | null
  original_price: number | null
  unit_grams: number | null
  servings: number | null
}
export type ExtraMap = Record<string, ProductExtra>

/** 손님 화면 카테고리 칩 */
export const V4_CATEGORIES = ['과일', '채소', '반찬', '밀키트'] as const
export type V4Category = (typeof V4_CATEGORIES)[number] | '기타'

/** 카테고리: 관리자가 정한 값이 있으면 그 값, '기타'(기본값)면 상품명으로 추정해요 */
export function categoryOf(name: string, description: string | null | undefined, extra?: ProductExtra | null): V4Category {
  const c = (extra?.category || '').trim()
  if ((V4_CATEGORIES as readonly string[]).includes(c)) return c as V4Category
  if (/밀키트/.test(name)) return '밀키트'
  const g = inferCategory(name, description)
  return g === 'fruit' ? '과일' : g === 'veg' ? '채소' : g === 'side' ? '반찬' : '기타'
}

/** 할인율(%) — 정가가 판매가보다 클 때만 */
export function discountPct(price: number, original?: number | null): number | null {
  if (!original || original <= price || price <= 0) return null
  const pct = Math.round(((original - price) / original) * 100)
  return pct >= 1 ? pct : null
}

/** '100g당 1,380원' 또는 '1인분 4,950원' (둘 다 없으면 null) */
export function unitLine(price: number, extra?: Pick<ProductExtra, 'unit_grams' | 'servings'> | null): string | null {
  if (extra?.unit_grams && extra.unit_grams > 0) return '100g당 ' + Math.round((price / extra.unit_grams) * 100).toLocaleString() + '원'
  if (extra?.servings && extra.servings > 1) return '1인분 ' + Math.round(price / extra.servings).toLocaleString() + '원'
  return null
}

export const won = (n: number) => n.toLocaleString() + '원'

/** 품절임박 기준 (spec: 재고 3개 이하. 매장 설정 low_stock_threshold가 생기면 그 값으로 바꿔요) */
export const LOW_STOCK_BADGE = 3

/** 휴대폰 번호 표시용 하이픈 (숫자만 11자리까지) */
export function formatPhone(v: string): string {
  const d = v.replace(/\D/g, '').slice(0, 11)
  if (d.length < 4) return d
  if (d.startsWith('02')) {
    if (d.length <= 5) return d.slice(0, 2) + '-' + d.slice(2)
    if (d.length <= 9) return d.slice(0, 2) + '-' + d.slice(2, d.length - 4) + '-' + d.slice(-4)
    return d.slice(0, 2) + '-' + d.slice(2, 6) + '-' + d.slice(6, 10)
  }
  if (d.length <= 7) return d.slice(0, 3) + '-' + d.slice(3)
  if (d.length <= 10) return d.slice(0, 3) + '-' + d.slice(3, 6) + '-' + d.slice(6)
  return d.slice(0, 3) + '-' + d.slice(3, 7) + '-' + d.slice(7)
}

// ───────── 최근 본 상품 (이 기기에만, 최대 10개) ─────────
const RECENT_KEY = 'ff_recent'
export function readRecent(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]')
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string').slice(0, 10) : []
  } catch {
    return []
  }
}
export function pushRecent(id: string): string[] {
  const next = [id, ...readRecent().filter((x) => x !== id)].slice(0, 10)
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(next))
  } catch {
    /* 저장소를 못 쓰면 무시 */
  }
  return next
}

// ───────── 최근 검색어 (이 기기에만, 최대 6개) ─────────
const QUERY_KEY = 'ff_recent_q'
export function readRecentQueries(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(QUERY_KEY) || '[]')
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string').slice(0, 6) : []
  } catch {
    return []
  }
}
export function pushRecentQuery(q: string): string[] {
  const t = q.trim()
  if (!t) return readRecentQueries()
  const next = [t, ...readRecentQueries().filter((x) => x !== t)].slice(0, 6)
  try {
    localStorage.setItem(QUERY_KEY, JSON.stringify(next))
  } catch {
    /* 무시 */
  }
  return next
}

/** 표시용 추가 정보 불러오기 (실패하면 빈 값 → 할인·단가 줄만 숨겨져요) */
export async function fetchExtras(ids: string[]): Promise<ExtraMap> {
  const uniq = Array.from(new Set(ids.filter(Boolean))).slice(0, 200)
  if (uniq.length === 0) return {}
  try {
    const res = await fetch('/api/products/display?ids=' + encodeURIComponent(uniq.join(',')), { cache: 'no-store' })
    if (!res.ok) return {}
    const body = (await res.json()) as { items?: ProductExtra[] }
    const map: ExtraMap = {}
    for (const it of body.items || []) map[it.id] = it
    return map
  } catch {
    return {}
  }
}

/** 영어 요일 3글자 (WED) */
export function weekdayEn3(d: string) {
  const [y, m, day] = d.split('-').map(Number)
  return ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'][new Date(Date.UTC(y, m - 1, day)).getUTCDay()]
}
/** '12.16' */
export function mdDot(d: string) {
  const [, m, day] = d.split('-').map(Number)
  return m + '.' + day
}
