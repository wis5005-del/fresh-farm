// 한국 시간(KST, UTC+9) 기준 날짜·시간 도우미 (서버·브라우저 공용)
export function todayKST(): string {
  return dateKST(new Date())
}

export function dateKST(d: Date): string {
  // en-CA 형식은 YYYY-MM-DD
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d)
}

export function isISODate(v: unknown): v is string {
  return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v))
}

function kstParts(d: Date) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(d)
  const g = (t: string) => parts.find((p) => p.type === t)?.value ?? '00'
  return { date: `${g('year')}-${g('month')}-${g('day')}`, time: `${g('hour')}:${g('minute')}` }
}

/** ISO 시각 → 'HH:MM' (KST) */
export function kstHHMM(iso: string): string {
  return kstParts(new Date(iso)).time
}

/** ISO 시각 → 'YYYY-MM-DDTHH:mm' (KST, <input type="datetime-local"> 값) */
export function isoToKstInput(iso: string): string {
  const p = kstParts(new Date(iso))
  return `${p.date}T${p.time}`
}

/** 'YYYY-MM-DDTHH:mm' (KST로 해석) → ISO(UTC). 잘못된 값이면 null */
export function kstInputToISO(v: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(v)) return null
  const d = new Date(`${v.length === 16 ? v + ':00' : v}+09:00`)
  return Number.isNaN(d.getTime()) ? null : d.toISOString()
}

/** 공개 시각 문구: 예약이 아직 남았으면 true */
export function isScheduledFuture(iso: string | null | undefined, now = Date.now()): boolean {
  return !!iso && new Date(iso).getTime() > now
}

/** 'M월 D일 HH:MM' 또는 같은 날이면 'HH:MM' */
export function publishLabel(iso: string, saleDate?: string | null): string {
  const p = kstParts(new Date(iso))
  if (saleDate && p.date === saleDate) return p.time
  const [, m, d] = p.date.split('-').map(Number)
  return `${m}/${d} ${p.time}`
}

/**
 * API 입력 → ISO 또는 null(즉시 공개).
 *  - null, '', 'now' → null
 *  - 'HH:MM' → saleDate의 그 KST 시각
 *  - 'YYYY-MM-DDTHH:mm'(오프셋 없음) → KST로 해석
 *  - 오프셋/Z가 있는 ISO → 그대로
 * 잘못된 값이면 Error
 */
export function parsePublishAt(v: unknown, saleDate: string): string | null {
  if (v === null || v === undefined) return null
  const s = String(v).trim()
  if (s === '' || s.toLowerCase() === 'now') return null
  const hm = /^(\d{1,2}):(\d{2})$/.exec(s)
  if (hm) {
    const h = Number(hm[1])
    const m = Number(hm[2])
    if (h > 23 || m > 59) throw new Error('publish_at HH:MM is out of range')
    return kstInputToISO(`${saleDate}T${String(h).padStart(2, '0')}:${hm[2]}`) as string
  }
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(s)) {
    const iso = kstInputToISO(s)
    if (!iso) throw new Error('publish_at is not a valid time')
    return iso
  }
  const d = new Date(s)
  if (Number.isNaN(d.getTime()) || !/[zZ]|[+-]\d{2}:?\d{2}$/.test(s)) {
    throw new Error('publish_at must be ISO 8601 (with offset), YYYY-MM-DDTHH:mm (KST), HH:MM, "now" or null')
  }
  return d.toISOString()
}
