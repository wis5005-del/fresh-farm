// 관리자 화면 공용 도우미
export const won = (n: number) => `${n.toLocaleString('ko-KR')}원`
export const digits = (v: string) => v.replace(/[^\d]/g, '')
export const toInt = (v: string) => (v === '' ? NaN : Number(v))

/** 'YYYY-MM-DD' → '12월 9일 (수)' */
export function shortDate(d: string) {
  if (!d) return ''
  const [y, m, day] = d.split('-').map(Number)
  const w = ['일', '월', '화', '수', '목', '금', '토'][new Date(Date.UTC(y, m - 1, day)).getUTCDay()]
  return `${m}월 ${day}일 (${w})`
}

/** 'YYYY-MM-DD'에 일수를 더한 날짜 */
export function addDays(d: string, n: number) {
  const [y, m, day] = d.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, day + n)).toISOString().slice(0, 10)
}

export function isMissingTable(err: { message?: string; code?: string } | null) {
  if (!err) return false
  return err.code === 'PGRST205' || err.code === '42P01' || /product_templates.*(does not exist|schema cache)|Could not find the table/.test(err.message || '')
}
