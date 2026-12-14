// 픽업 날짜(= 상품 판매일, KST) 도우미 · 장바구니 저장소
// 홈은 오늘 + 앞으로 4일(5일)의 상품을 날짜 탭으로 보여주고, 한 주문은 픽업 날짜 하나만 담을 수 있어요.
import { todayKST } from './kst'

/** 홈 날짜 탭 수 (오늘 포함) — DB 함수 public_products_range / place_order의 범위와 같아요 */
export const PICKUP_DAYS = 5

const WD_SHORT = ['일', '월', '화', '수', '목', '금', '토']
const WD_LONG = ['일요일', '월요일', '화요일', '수요일', '목요일', '금요일', '토요일']
const WD_EN = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY']

function parts(d: string) {
  const [y, m, day] = d.split('-').map(Number)
  const w = new Date(Date.UTC(y, m - 1, day)).getUTCDay()
  return { y, m, day, w }
}

/** 'YYYY-MM-DD' + n일 */
export function addDaysISO(d: string, n: number) {
  const { y, m, day } = parts(d)
  return new Date(Date.UTC(y, m - 1, day + n)).toISOString().slice(0, 10)
}

/** 오늘부터 PICKUP_DAYS일 */
export function pickupRange(today: string = todayKST()) {
  return Array.from({ length: PICKUP_DAYS }, (_, i) => addDaysISO(today, i))
}

/** '수' */
export const weekdayShort = (d: string) => WD_SHORT[parts(d).w]
/** '수요일' */
export const weekdayLong = (d: string) => WD_LONG[parts(d).w]
/** 'WEDNESDAY' */
export const weekdayEn = (d: string) => WD_EN[parts(d).w]
/** 16 */
export const dayOfMonth = (d: string) => parts(d).day
/** '12/16' */
export function mdSlash(d: string) {
  const { m, day } = parts(d)
  return `${m}/${day}`
}
/** '12/16 (수)' */
export const mdSlashW = (d: string) => `${mdSlash(d)} (${weekdayShort(d)})`
/** '12월 16일' */
export function mdKo(d: string) {
  const { m, day } = parts(d)
  return `${m}월 ${day}일`
}
/** '12월 16일 (수)' */
export const mdKoW = (d: string) => `${mdKo(d)} (${weekdayShort(d)})`
/** '12월 16일 수요일' */
export const mdKoLong = (d: string) => `${mdKo(d)} ${weekdayLong(d)}`

export const isISODay = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)

// ───────── 장바구니 (브라우저 저장소) ─────────
export type CartItem = {
  id: string
  name: string
  price: number
  image_url: string | null
  stock: number
  quantity: number
  /** 픽업 날짜(상품 판매일). 예전 장바구니에는 없을 수 있어요 → 장바구니 화면에서 채워요 */
  sale_date?: string | null
}

export function readCart(): CartItem[] {
  try {
    const v = JSON.parse(localStorage.getItem('cart') || '[]')
    return Array.isArray(v) ? v : []
  } catch {
    return []
  }
}

export function writeCart(items: CartItem[]) {
  try {
    if (items.length === 0) localStorage.removeItem('cart')
    else localStorage.setItem('cart', JSON.stringify(items))
  } catch {
    /* 저장소를 못 쓰면 무시 */
  }
}

/** 장바구니의 픽업 날짜 (가장 많이 담긴 날짜 하나, 없으면 null) */
export function cartPickupDate(items: CartItem[]): string | null {
  const count = new Map<string, number>()
  for (const it of items) if (it.sale_date) count.set(it.sale_date, (count.get(it.sale_date) ?? 0) + 1)
  let best: string | null = null
  let n = 0
  for (const [d, c] of count) if (c > n || (c === n && best !== null && d < best)) [best, n] = [d, c]
  return best
}
