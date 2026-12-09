import type { StorageType } from '@/types'

// 손님 화면에서 쓰는 표시용 도우미 (보관 배지, 소비기한, 오픈 시각, 재고 문구)

export const STORAGE_LABEL: Record<StorageType, { badge: string; title: string; hint: string }> = {
  cold: { badge: '냉장', title: '냉장 보관', hint: '0~5℃에서 보관하세요' },
  frozen: { badge: '냉동', title: '냉동 보관', hint: '-18℃ 이하에서 보관하세요' },
  room: { badge: '실온', title: '실온 보관', hint: '직사광선을 피해 서늘한 곳에 보관하세요' },
}

/** 카드에서 "N개 남았어요"를 보여주는 기준 */
export const LOW_STOCK = 5
/** 상세 시트에서 남은 수량을 보여주는 기준 */
export const SHOW_STOCK = 20

/** 판매일 + N일 → "2026.12.16까지" */
export function expiryLabel(saleDate: string | null | undefined, days: number | null | undefined) {
  if (!saleDate || days == null) return null
  const [y, m, d] = saleDate.split('-').map(Number)
  const t = new Date(Date.UTC(y, m - 1, d + days))
  const p = (n: number) => String(n).padStart(2, '0')
  return `${t.getUTCFullYear()}.${p(t.getUTCMonth() + 1)}.${p(t.getUTCDate())}까지`
}

function kstParts(d: Date) {
  const f = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(d)
  const g = (t: string) => f.find((x) => x.type === t)?.value || ''
  return { date: `${g('year')}-${g('month')}-${g('day')}`, h: Number(g('hour')), m: Number(g('minute')) }
}

/**
 * 오픈 시각 문구. now는 브라우저 시각(effect 안에서 계산해서 넘김).
 * badge: "내일 9시 오픈", line: "내일 09:00부터 주문"
 */
export function opensLabel(opensAt: string, now: Date) {
  const o = kstParts(new Date(opensAt))
  const n = kstParts(now)
  const diff = Math.round((Date.parse(o.date) - Date.parse(n.date)) / 86400000)
  const day = diff <= 0 ? '오늘' : diff === 1 ? '내일' : diff === 2 ? '모레' : `${Number(o.date.slice(5, 7))}/${Number(o.date.slice(8, 10))}`
  const hh = String(o.h).padStart(2, '0')
  const mm = String(o.m).padStart(2, '0')
  const short = o.m === 0 ? `${o.h}시` : `${o.h}:${mm}`
  return { badge: `${day} ${short} 오픈`, line: `${day} ${hh}:${mm}부터 주문` }
}
