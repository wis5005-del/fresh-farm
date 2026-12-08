'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '@/lib/supabase'
import { todayKST } from '@/lib/kst'
import { shortDate, won } from '@/lib/admin-ui'
import {
  daysBetween,
  fetchDaily,
  fetchMissing,
  rangeFor,
  totalsOf,
  weekdayStats,
  type DayRow,
  type MissingCost,
  type RangeKey,
} from '@/lib/sales'
import { AdminShell, useAdminToast } from '@/components/admin/AdminShell'
import { ChevronRightIcon } from '@/components/Icons'

export default function SalesPage() {
  return (
    <AdminShell title="매출 리포트" backHref="/admin">
      <Sales />
    </AdminShell>
  )
}

const RANGES: { key: RangeKey; label: string }[] = [
  { key: 'week', label: '이번 주' },
  { key: 'four', label: '최근 4주' },
  { key: 'month', label: '이번 달' },
  { key: 'custom', label: '직접' },
]

/** 만 원 단위로 줄여서 보여줍니다 (차트 위 짧은 라벨용) */
function short(n: number) {
  if (n === 0) return '0'
  if (Math.abs(n) >= 10000) return `${Math.round(n / 1000) / 10}만`
  return n.toLocaleString('ko-KR')
}

function Sales() {
  const showToast = useAdminToast()
  const [today, setToday] = useState('')
  const [key, setKey] = useState<RangeKey>('four')
  const [custom, setCustom] = useState<{ from: string; to: string } | null>(null)
  const [dayLimit, setDayLimit] = useState(14)
  const [data, setData] = useState<{ id: string; rows: DayRow[]; missing: MissingCost[] } | null>(null)

  useEffect(() => {
    // 오늘 날짜는 브라우저에서만 알 수 있어서 마운트 후에 초기화합니다
    const t = todayKST()
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setToday(t)
  }, [])

  const range = useMemo(() => {
    if (!today) return null
    if (key === 'custom') {
      const c = custom ?? rangeFor('four', today)
      return c.from <= c.to ? c : { from: c.to, to: c.from }
    }
    return rangeFor(key, today)
  }, [key, custom, today])

  const rangeId = range ? `${range.from}~${range.to}` : ''

  const load = useCallback(
    async (from: string, to: string, id: string) => {
      const supabase = createClient()
      const [rows, missing] = await Promise.all([fetchDaily(supabase, from, to), fetchMissing(supabase, from, to)])
      if (!rows) {
        showToast('매출을 불러오지 못했어요', 'error')
        setData({ id, rows: [], missing: [] })
        return
      }
      setDayLimit(14)
      setData({ id, rows, missing: missing ?? [] })
    },
    [showToast]
  )

  useEffect(() => {
    if (!range) return
    const { from, to } = range
    Promise.resolve().then(() => load(from, to, `${from}~${to}`))
  }, [range, load])

  const loading = !data || data.id !== rangeId
  const rows = useMemo(() => (loading ? [] : data!.rows), [loading, data])
  const totals = useMemo(() => totalsOf(rows), [rows])
  const wd = useMemo(() => (range ? weekdayStats(rows, range.from, range.to, today) : []), [rows, range, today])
  const days = useMemo(() => (range ? daysBetween(range.from, range.to, today) : []), [range, today])
  const byDay = useMemo(() => new Map(rows.map((r) => [r.day, r])), [rows])

  const maxAvg = Math.max(1, ...wd.map((w) => w.avgSales))
  const bestIdx = wd.reduce((b, w, i) => (w.avgSales > (wd[b]?.avgSales ?? 0) ? i : b), 0)
  const hasSales = totals.sales > 0

  const dayList = useMemo(() => [...rows].sort((a, b) => (a.day < b.day ? 1 : -1)), [rows])
  const maxDay = Math.max(1, ...days.map((d) => byDay.get(d)?.sales ?? 0))

  return (
    <main className="container-narrow pt-4 pb-16">
      {/* 기간 */}
      <div className="flex gap-1.5 overflow-x-auto -mx-5 px-5 pb-1" role="tablist" aria-label="기간">
        {RANGES.map((r) => (
          <button
            key={r.key}
            role="tab"
            aria-selected={key === r.key}
            onClick={() => {
              if (r.key === 'custom' && !custom && today) setCustom(rangeFor('four', today))
              setKey(r.key)
            }}
            className={`shrink-0 h-9 px-4 rounded-full text-caption font-semibold transition-colors ${
              key === r.key ? 'bg-dark text-white' : 'bg-surface text-text-2 shadow-[inset_0_0_0_1px_var(--line)]'
            }`}
          >
            {r.label}
          </button>
        ))}
      </div>

      {key === 'custom' && range && (
        <div className="mt-2 flex items-center gap-2">
          <input type="date" className="field num !min-h-11 !py-2 flex-1" value={range.from} max={today} aria-label="시작일" onChange={(e) => e.target.value && setCustom({ from: e.target.value, to: range.to })} />
          <span className="text-text-3">~</span>
          <input type="date" className="field num !min-h-11 !py-2 flex-1" value={range.to} max={today} aria-label="종료일" onChange={(e) => e.target.value && setCustom({ from: range.from, to: e.target.value })} />
        </div>
      )}
      {range && (
        <p className="mt-2 px-1 text-caption text-text-3 num">
          {shortDate(range.from)} ~ {shortDate(range.to)}
        </p>
      )}

      {/* 합계 */}
      <section className="card p-5 mt-3" aria-label="기간 합계">
        <p className="text-micro text-text-3">매출</p>
        <p className="mt-0.5 text-display font-bold num text-text" data-testid="range-sales">
          {loading ? '–' : won(totals.sales)}
        </p>
        <div className="mt-4 grid grid-cols-2 gap-4 pt-4 border-t border-line-soft">
          <div>
            <p className="text-micro text-text-3">매입금</p>
            <p className="mt-0.5 text-title font-bold num text-text" data-testid="range-cost">
              {loading ? '–' : won(totals.cost)}
            </p>
          </div>
          <div>
            <p className="text-micro text-text-3">순이익</p>
            <p className={`mt-0.5 text-title font-bold num ${!loading && totals.profit < 0 ? 'text-danger' : 'text-accent'}`} data-testid="range-profit">
              {loading ? '–' : won(totals.profit)}
            </p>
          </div>
        </div>
        {!loading && (
          <dl className="mt-4 pt-3 border-t border-line-soft space-y-1.5 text-caption num">
            <div className="flex justify-between">
              <dt className="text-text-3">주문</dt>
              <dd className="text-text">{totals.orders}건</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-text-3">과세 매출 (공급가액 {won(totals.supply)} · 부가세 {won(totals.vat)})</dt>
              <dd className="text-text">{won(totals.taxable)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-text-3">면세 매출</dt>
              <dd className="text-text">{won(totals.exempt)}</dd>
            </div>
          </dl>
        )}
        {!loading && totals.missingLines > 0 && (
          <div className="mt-3 rounded-xl bg-amber-50 px-3.5 py-3 text-caption text-amber-800 leading-5" data-testid="range-missing">
            <span className="font-semibold">매입가 미입력 {data!.missing.length}개</span>
            <span className="block text-amber-700">
              {data!.missing.slice(0, 4).map((m) => m.product_name).join(', ')}
              {data!.missing.length > 4 ? ` 외 ${data!.missing.length - 4}개` : ''} · 매입금 0원으로 계산돼서 순이익이 실제보다 커 보일 수 있어요
            </span>
          </div>
        )}
      </section>

      {/* 요일별 */}
      <section className="mt-8">
        <h2 className="text-headline font-bold text-text">요일별</h2>
        <p className="mt-0.5 text-caption text-text-3">하루 평균 매출 (그 요일이 며칠 있었는지로 나눠요)</p>

        {loading ? (
          <div className="skeleton h-56 rounded-2xl mt-3" />
        ) : (
          <>
            <div className="card mt-3 p-4">
              <div className="flex items-end gap-2 h-36" role="img" aria-label="요일별 평균 매출 막대 그래프">
                {wd.map((w, i) => {
                  const h = w.avgSales > 0 ? Math.max(4, Math.round((w.avgSales / maxAvg) * 100)) : 0
                  const best = hasSales && i === bestIdx && w.avgSales > 0
                  return (
                    <div key={w.label} className="flex-1 min-w-0 h-full flex flex-col justify-end items-center gap-1.5">
                      <span className="text-micro num text-text-3 leading-none">{w.avgSales > 0 ? short(w.avgSales) : ''}</span>
                      <div className="w-full flex items-end" style={{ height: '78%' }}>
                        <div className={`w-full rounded-t-md ${best ? 'bg-accent' : 'bg-fill-strong'}`} style={{ height: `${h}%` }} />
                      </div>
                    </div>
                  )
                })}
              </div>
              <div className="mt-1.5 flex gap-2">
                {wd.map((w, i) => (
                  <span key={w.label} className={`flex-1 text-center text-caption font-semibold ${i >= 5 ? 'text-text-3' : 'text-text-2'}`}>
                    {w.label}
                  </span>
                ))}
              </div>
            </div>

            <div className="card mt-3 overflow-hidden">
              <table className="w-full text-caption num" data-testid="weekday-table">
                <thead>
                  <tr className="text-micro text-text-3 text-right border-b border-line-soft">
                    <th className="text-left font-semibold pl-4 py-2.5 w-12">요일</th>
                    <th className="font-semibold py-2.5">평균 매출</th>
                    <th className="font-semibold py-2.5">합계 매출</th>
                    <th className="font-semibold pr-4 py-2.5">순이익</th>
                  </tr>
                </thead>
                <tbody>
                  {wd.map((w) => (
                    <tr key={w.label} className="text-right border-b border-line-soft last:border-0" data-row={w.label}>
                      <td className="text-left pl-4 py-3 font-semibold text-text">
                        {w.label}
                        <span className="ml-1 text-micro font-normal text-text-4">{w.days}일</span>
                      </td>
                      <td className="py-3 text-text">{won(w.avgSales)}</td>
                      <td className="py-3 text-text-2">{won(w.sales)}</td>
                      <td className={`pr-4 py-3 ${w.profit < 0 ? 'text-danger' : 'text-text-2'}`}>{won(w.profit)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="text-right bg-fill font-semibold text-text">
                    <td className="text-left pl-4 py-3">합계</td>
                    <td className="py-3">{won(days.length > 0 ? Math.round(totals.sales / days.length) : 0)}</td>
                    <td className="py-3">{won(totals.sales)}</td>
                    <td className="pr-4 py-3">{won(totals.profit)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
            <p className="mt-2 px-1 text-micro text-text-3">합계 행의 평균 매출은 하루 평균입니다.</p>
          </>
        )}
      </section>

      {/* 일별 */}
      <section className="mt-8">
        <h2 className="text-headline font-bold text-text">일별</h2>
        {loading ? (
          <div className="skeleton h-40 rounded-2xl mt-3" />
        ) : (
          <>
            {days.length > 1 && days.length <= 62 && (
              <div className="card mt-3 p-4">
                <div className="flex items-end gap-[3px] h-28" role="img" aria-label="일별 매출 막대 그래프">
                  {days.map((d) => {
                    const v = byDay.get(d)?.sales ?? 0
                    const h = v > 0 ? Math.max(3, Math.round((v / maxDay) * 100)) : 0
                    return (
                      <div key={d} className="flex-1 min-w-0 h-full flex items-end" title={`${shortDate(d)} ${won(v)}`}>
                        <div className={`w-full rounded-t-[3px] ${d === today ? 'bg-accent' : 'bg-fill-strong'}`} style={{ height: `${h}%` }} />
                      </div>
                    )
                  })}
                </div>
                <div className="mt-1.5 flex justify-between text-micro text-text-3 num">
                  <span>{days[0].slice(5).replace('-', '/')}</span>
                  <span>{days[days.length - 1].slice(5).replace('-', '/')}</span>
                </div>
              </div>
            )}

            {dayList.length === 0 ? (
              <p className="mt-10 text-center text-body text-text-3">이 기간에는 주문이 없어요</p>
            ) : (
              <ul className="mt-3 space-y-2" data-testid="day-list">
                {dayList.slice(0, dayLimit).map((r) => (
                  <li key={r.day} className="card px-4 py-3" data-day={r.day}>
                    <div className="flex items-baseline justify-between gap-3">
                      <p className="text-body font-semibold text-text num">
                        {shortDate(r.day)}
                        {r.day === today && <span className="ml-1.5 text-caption font-semibold text-accent">오늘</span>}
                      </p>
                      <p className="text-body font-bold text-text num">{won(r.sales)}</p>
                    </div>
                    <div className="mt-1 flex justify-between text-caption text-text-3 num">
                      <span>
                        주문 {r.orders}건 · 매입 {won(r.cost)}
                        {r.missing_lines > 0 && <span className="ml-1 font-semibold text-amber-700">· 매입가 미입력</span>}
                      </span>
                      <span className={`font-semibold ${r.sales - r.cost < 0 ? 'text-danger' : 'text-accent'}`}>이익 {won(r.sales - r.cost)}</span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {dayList.length > dayLimit && (
              <button type="button" onClick={() => setDayLimit((n) => n + 14)} className="btn btn-secondary w-full mt-3">
                더 보기
              </button>
            )}
          </>
        )}
      </section>

      <a href="/admin/products" className="mt-8 flex items-center h-12 px-4 rounded-xl bg-surface shadow-[inset_0_0_0_1px_var(--line-soft)] text-body font-medium text-text">
        <span className="flex-1">매입가·과세 구분 입력하기 <span className="text-caption font-normal text-text-3">판매 상품</span></span>
        <ChevronRightIcon className="w-5 h-5 text-text-4" />
      </a>
    </main>
  )
}
