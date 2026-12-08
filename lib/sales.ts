// 매출·매입·이익 계산 (관리자 전용)
// 매출 = Σ 가격×수량, 매입금 = Σ 주문 시점 매입가×수량(미입력은 0원), 순이익 = 매출 − 매입금
// 부가세: 과세 매출은 부가세 포함 금액이라 공급가액 = 과세매출 − 부가세, 부가세 = 과세매출 ÷ 11 (원 단위 반올림).
// 면세 매출은 부가세가 없습니다. 날짜는 모두 한국 시간(KST).
import type { SupabaseClient } from '@supabase/supabase-js'
import { addDays } from './admin-ui'

export type DayRow = {
  day: string // YYYY-MM-DD (KST)
  orders: number
  sales: number
  taxable_sales: number
  exempt_sales: number
  cost: number
  missing_lines: number
}

export type MissingCost = { product_id: string | null; product_name: string; qty: number }

export type Totals = {
  orders: number
  sales: number
  taxable: number
  exempt: number
  supply: number // 과세 공급가액
  vat: number // 부가세
  cost: number
  profit: number
  missingLines: number
}

/** 과세 매출(부가세 포함)에서 부가세와 공급가액을 나눕니다. */
export function vatSplit(taxableSales: number) {
  const vat = Math.round(taxableSales / 11)
  return { vat, supply: taxableSales - vat }
}

export function totalsOf(rows: DayRow[]): Totals {
  const sum = (f: (r: DayRow) => number) => rows.reduce((s, r) => s + f(r), 0)
  const sales = sum((r) => r.sales)
  const taxable = sum((r) => r.taxable_sales)
  const cost = sum((r) => r.cost)
  const { vat, supply } = vatSplit(taxable)
  return {
    orders: sum((r) => r.orders),
    sales,
    taxable,
    exempt: sum((r) => r.exempt_sales),
    supply,
    vat,
    cost,
    profit: sales - cost,
    missingLines: sum((r) => r.missing_lines),
  }
}

const num = (v: unknown) => Number(v ?? 0) || 0

export async function fetchDaily(supabase: SupabaseClient, from: string, to: string): Promise<DayRow[] | null> {
  const { data, error } = await supabase.rpc('sales_daily', { p_from: from, p_to: to })
  if (error || !data) return null
  return (data as Record<string, unknown>[]).map((r) => ({
    day: String(r.day),
    orders: num(r.orders),
    sales: num(r.sales),
    taxable_sales: num(r.taxable_sales),
    exempt_sales: num(r.exempt_sales),
    cost: num(r.cost),
    missing_lines: num(r.missing_lines),
  }))
}

export async function fetchMissing(supabase: SupabaseClient, from: string, to: string): Promise<MissingCost[] | null> {
  const { data, error } = await supabase.rpc('sales_missing_cost', { p_from: from, p_to: to })
  if (error || !data) return null
  return (data as Record<string, unknown>[]).map((r) => ({
    product_id: (r.product_id as string | null) ?? null,
    product_name: String(r.product_name),
    qty: num(r.qty),
  }))
}

// ───────── 요일 ─────────
export const WEEKDAYS = ['월', '화', '수', '목', '금', '토', '일'] as const

/** 'YYYY-MM-DD' → 월=0 … 일=6 */
export function weekdayIndex(d: string) {
  const [y, m, day] = d.split('-').map(Number)
  const js = new Date(Date.UTC(y, m - 1, day)).getUTCDay() // 일=0
  return (js + 6) % 7
}

/** from~to(포함) 날짜 목록. to가 today보다 뒤면 today까지만. */
export function daysBetween(from: string, to: string, today: string) {
  const end = to > today ? today : to
  const out: string[] = []
  for (let d = from; d <= end && out.length < 400; d = addDays(d, 1)) out.push(d)
  return out
}

export type WeekdayStat = {
  label: string
  days: number // 기간 안에 이 요일이 며칠 있었는지(오늘까지)
  orders: number
  sales: number
  cost: number
  profit: number
  avgSales: number
  avgProfit: number
}

/** 요일별 합계·평균. 평균은 "그 요일이 며칠 있었는지"로 나눕니다(매출 0원인 날도 포함). */
export function weekdayStats(rows: DayRow[], from: string, to: string, today: string): WeekdayStat[] {
  const stats: WeekdayStat[] = WEEKDAYS.map((label) => ({
    label,
    days: 0,
    orders: 0,
    sales: 0,
    cost: 0,
    profit: 0,
    avgSales: 0,
    avgProfit: 0,
  }))
  for (const d of daysBetween(from, to, today)) stats[weekdayIndex(d)].days += 1
  for (const r of rows) {
    const s = stats[weekdayIndex(r.day)]
    s.orders += r.orders
    s.sales += r.sales
    s.cost += r.cost
    s.profit += r.sales - r.cost
  }
  for (const s of stats) {
    s.avgSales = s.days > 0 ? Math.round(s.sales / s.days) : 0
    s.avgProfit = s.days > 0 ? Math.round(s.profit / s.days) : 0
  }
  return stats
}

// ───────── 기간 ─────────
export type RangeKey = 'week' | 'four' | 'month' | 'custom'

export function rangeFor(key: Exclude<RangeKey, 'custom'>, today: string): { from: string; to: string } {
  if (key === 'week') return { from: addDays(today, -weekdayIndex(today)), to: today } // 이번 주 월요일 ~ 오늘
  if (key === 'four') return { from: addDays(today, -27), to: today } // 오늘 포함 28일
  return { from: `${today.slice(0, 8)}01`, to: today } // 이번 달 1일 ~ 오늘
}
