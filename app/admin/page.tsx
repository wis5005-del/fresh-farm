'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { adminApi } from '@/lib/admin-client'
import { dateKST, publishLabel, todayKST } from '@/lib/kst'
import { mdSlashW } from '@/lib/pickup'
import { shortDate, won } from '@/lib/admin-ui'
import type { OrderItem, PaymentMethod, PaymentStatus } from '@/types'
import { fetchSales, totalsOf, type MissingCost, type Totals } from '@/lib/sales'
import { AdminShell, adminLogout, useAdminToast } from '@/components/admin/AdminShell'
import { MoreMenu } from '@/components/admin/MoreMenu'
import { ChevronRightIcon, PlusIcon } from '@/components/Icons'

type OrderRow = {
  id: string
  order_number: string | null
  customer_name: string
  customer_phone: string
  pickup_time: string | null
  pickup_slot?: string | null
  memo: string | null
  total_amount: number
  status: string
  created_at: string
  channel?: string | null
  pickup_code?: string | null
  /** 픽업 날짜(판매일). 예전 웹 주문은 비어 있어서 접수일로 보여줘요 */
  sale_date?: string | null
  payment_status?: PaymentStatus | null
  payment_method?: PaymentMethod | null
  paid_at?: string | null
  order_items?: OrderItem[]
}

const PAY_METHODS: { key: PaymentMethod; label: string }[] = [
  { key: 'card', label: '카드' },
  { key: 'cash', label: '현금' },
  { key: 'transfer', label: '계좌이체' },
]
const PAY_METHOD_LABEL: Record<string, string> = { card: '카드', cash: '현금', transfer: '계좌이체', other: '기타' }

function paymentBadge(o: OrderRow): { label: string; tone: string } {
  const s = o.payment_status ?? 'unpaid'
  if (s === 'paid') {
    const m = o.payment_method ? PAY_METHOD_LABEL[o.payment_method] : ''
    return { label: m ? `결제완료 · ${m}` : '결제완료', tone: 'bg-accent-soft text-accent' }
  }
  if (s === 'refunded') return { label: '환불', tone: 'bg-fill text-text-3' }
  return { label: '미결제', tone: 'bg-amber-50 text-amber-700 shadow-[inset_0_0_0_1px_rgba(180,83,9,0.18)]' }
}

function hhmm(iso: string) {
  const d = new Date(iso)
  return d.toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Seoul' })
}

const STATUS: Record<string, { label: string; tone: string; next?: { to: string; label: string } }> = {
  pending: { label: '대기중', tone: 'bg-accent-soft text-accent', next: { to: 'preparing', label: '준비 시작' } },
  preparing: { label: '준비중', tone: 'bg-fill text-text-2', next: { to: 'ready', label: '픽업 준비 완료' } },
  ready: { label: '픽업가능', tone: 'bg-accent text-white', next: { to: 'completed', label: '픽업 완료' } },
  completed: { label: '완료', tone: 'bg-fill text-text-3' },
  cancelled: { label: '취소', tone: 'bg-danger-soft text-danger' },
}
const STATUS_ORDER = ['pending', 'preparing', 'ready', 'completed', 'cancelled']
const ACTIVE = ['pending', 'preparing', 'ready']

type Filter = 'active' | 'completed' | 'cancelled' | 'all'
const PAGE = 30

export default function AdminHome() {
  return (
    <AdminShell title="프레시팜 관리자" right={<HomeMenu />}>
      <Dashboard />
    </AdminShell>
  )
}

function HomeMenu() {
  return (
    <MoreMenu
      items={[
        { label: '고객 화면 보기', href: '/' },
        { label: '로그아웃', onClick: adminLogout, danger: true },
      ]}
    />
  )
}

function Dashboard() {
  const showToast = useAdminToast()
  const [orders, setOrders] = useState<OrderRow[]>([])
  const [loading, setLoading] = useState(true)
  const [today, setToday] = useState('')
  const [productStats, setProductStats] = useState<{ total: number; scheduled: number } | null>(null)
  const [filter, setFilter] = useState<Filter>('active')
  const [open, setOpen] = useState<string | null>(null)
  const [limit, setLimit] = useState(PAGE)
  const [sales, setSales] = useState<{ totals: Totals; missing: MissingCost[] } | null>(null)
  const [salesError, setSalesError] = useState(false)
  const [kakaoReview, setKakaoReview] = useState<number | null>(null)
  const [payMethod, setPayMethod] = useState<Record<string, PaymentMethod>>({})
  const [payBusy, setPayBusy] = useState<string | null>(null)

  // 오늘 매출·매입·이익은 DB에서 한국 시간 기준으로 집계 (취소 주문 제외)
  const loadSales = useCallback(async (t: string) => {
    const r = await fetchSales(t, t)
    if (!r) {
      setSalesError(true)
      return
    }
    setSalesError(false)
    setSales({ totals: totalsOf(r.rows), missing: r.missing })
  }, [])

  const load = useCallback(async () => {
    const t = todayKST()
    const [o, p, k] = await Promise.all([
      adminApi<{ orders: OrderRow[] }>('/api/admin/orders?limit=500'),
      adminApi<{ products: { publish_at: string | null }[] }>(`/api/admin/products?date=${t}&templates=0`),
      adminApi<{ counts: Record<string, number> }>(`/api/admin/kakao?date=${t}&status=review&limit=1`),
    ])
    setKakaoReview(k.ok ? (k.data.counts.review ?? 0) : null)
    setToday(t)
    if (!o.ok) showToast('주문을 불러오지 못했어요', 'error')
    setOrders(o.ok ? o.data.orders : [])
    await loadSales(t)
    if (p.ok) {
      const now = Date.now()
      setProductStats({
        total: p.data.products.length,
        scheduled: p.data.products.filter((x) => x.publish_at && new Date(x.publish_at).getTime() > now).length,
      })
    }
    setLoading(false)
  }, [showToast, loadSales])

  useEffect(() => {
    Promise.resolve().then(load)
  }, [load])

  async function setStatus(id: string, status: string) {
    const prev = orders
    setOrders((list) => list.map((o) => (o.id === id ? { ...o, status } : o)))
    const r = await adminApi<{ order?: Partial<OrderRow> | null }>(`/api/admin/orders/${id}`, { method: 'PATCH', body: { status } })
    if (!r.ok) {
      setOrders(prev)
      showToast('상태를 바꾸지 못했어요', 'error')
      return
    }
    // 서버가 돌려준 값(POS 취소 시 결제 상태 'refunded' 등)을 바로 반영
    if (r.data.order) {
      const saved = r.data.order
      setOrders((list) => list.map((o) => (o.id === id ? { ...o, ...saved } : o)))
    }
    showToast(`${STATUS[status]?.label ?? status}(으)로 바꿨어요`)
    // 취소 ↔ 다른 상태로 바뀌면 오늘 매출이 달라지므로 다시 집계
    if (today) loadSales(today)
  }

  async function setPayment(id: string, next: 'paid' | 'unpaid') {
    if (payBusy) return
    const method = payMethod[id] ?? 'card'
    const prev = orders
    setPayBusy(id)
    setOrders((list) =>
      list.map((o) =>
        o.id === id
          ? next === 'paid'
            ? { ...o, payment_status: 'paid', payment_method: method, paid_at: new Date().toISOString() }
            : { ...o, payment_status: 'unpaid', payment_method: null, paid_at: null }
          : o
      )
    )
    const r = await adminApi<{ order: Pick<OrderRow, 'id' | 'payment_status' | 'payment_method' | 'paid_at'> }>(`/api/admin/orders/${id}`, {
      method: 'PATCH',
      body: next === 'paid' ? { payment_status: 'paid', payment_method: method } : { payment_status: 'unpaid' },
    })
    setPayBusy(null)
    if (!r.ok) {
      setOrders(prev)
      showToast('결제 상태를 바꾸지 못했어요', 'error')
      return
    }
    setOrders((list) => list.map((o) => (o.id === id ? { ...o, ...r.data.order } : o)))
    showToast(next === 'paid' ? `${PAY_METHOD_LABEL[method]} 결제완료로 표시했어요` : '미결제로 되돌렸어요')
  }

  const counts = useMemo(
    () => ({
      active: orders.filter((o) => ACTIVE.includes(o.status)).length,
      completed: orders.filter((o) => o.status === 'completed').length,
      cancelled: orders.filter((o) => o.status === 'cancelled').length,
      all: orders.length,
    }),
    [orders]
  )

  const visible = useMemo(() => {
    if (filter === 'all') return orders
    if (filter === 'active') return orders.filter((o) => ACTIVE.includes(o.status))
    return orders.filter((o) => o.status === filter)
  }, [orders, filter])

  return (
    <main className="container-narrow pt-5 pb-16">
      {/* 오늘 */}
      <TodayCard today={today} loading={loading} sales={sales} error={salesError} />

      {/* 주요 동작 */}
      <a href="/admin/library" className="btn btn-primary mt-3">
        <PlusIcon className="w-5 h-5" strokeWidth={2.25} /> 상품 올리기
      </a>
      <a href="/admin/products" className="mt-2 flex items-center h-12 px-4 rounded-xl bg-surface shadow-[inset_0_0_0_1px_var(--line-soft)] text-body font-medium text-text">
        <span className="flex-1">
          판매 상품 {productStats ? `${productStats.total}개` : ''}
          {productStats && productStats.scheduled > 0 && <span className="ml-2 text-caption font-semibold text-amber-700">예약 {productStats.scheduled}</span>}
        </span>
        <ChevronRightIcon className="w-5 h-5 text-text-4" />
      </a>
      <a href="/admin/sales" className="mt-2 flex items-center h-12 px-4 rounded-xl bg-surface shadow-[inset_0_0_0_1px_var(--line-soft)] text-body font-medium text-text">
        <span className="flex-1">매출 리포트 <span className="text-caption font-normal text-text-3">요일별·일별</span></span>
        <ChevronRightIcon className="w-5 h-5 text-text-4" />
      </a>
      <a href="/admin/kakao" className="mt-2 flex items-center h-12 px-4 rounded-xl bg-surface shadow-[inset_0_0_0_1px_var(--line-soft)] text-body font-medium text-text" data-testid="kakao-link">
        <span className="flex-1">
          카톡 주문 <span className="text-caption font-normal text-text-3">검수·픽업</span>
          {!!kakaoReview && <span className="ml-2 text-caption font-semibold text-amber-700">검수 {kakaoReview}</span>}
        </span>
        <ChevronRightIcon className="w-5 h-5 text-text-4" />
      </a>
      <a href="/admin/reviews" className="mt-2 flex items-center h-12 px-4 rounded-xl bg-surface shadow-[inset_0_0_0_1px_var(--line-soft)] text-body font-medium text-text">
        <span className="flex-1">고객 후기 <span className="text-caption font-normal text-text-3">올리기·숨기기</span></span>
        <ChevronRightIcon className="w-5 h-5 text-text-4" />
      </a>

      {/* 주문 */}
      <section className="mt-8">
        <h2 className="text-headline font-bold text-text">주문</h2>
        <div className="mt-3 flex gap-1.5 overflow-x-auto -mx-5 px-5 pb-1" role="tablist" aria-label="주문 필터">
          {(
            [
              ['active', '진행 중'],
              ['completed', '완료'],
              ['cancelled', '취소'],
              ['all', '전체'],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              role="tab"
              aria-selected={filter === k}
              onClick={() => {
                setFilter(k)
                setLimit(PAGE)
              }}
              className={`shrink-0 h-11 px-4 rounded-[4px] text-caption font-semibold num transition-colors ${
                filter === k ? 'bg-dark text-white' : 'bg-surface text-text-2 shadow-[inset_0_0_0_1px_var(--line)]'
              }`}
            >
              {label}
              {k === 'active' && counts.active > 0 ? ` ${counts.active}` : ''}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="mt-3 space-y-2">
            {[0, 1].map((i) => (
              <div key={i} className="skeleton h-28 rounded-2xl" />
            ))}
          </div>
        ) : visible.length === 0 ? (
          <p className="mt-10 text-center text-body text-text-3">
            {filter === 'active' ? '처리할 주문이 없어요' : '주문이 없어요'}
          </p>
        ) : (
          <ul className="mt-3 space-y-2">
            {visible.slice(0, limit).map((o) => {
              const st = STATUS[o.status] ?? { label: o.status, tone: 'bg-fill text-text-2' }
              const items = o.order_items || []
              const first = items[0]
              const summary = first
                ? `${first.product_name} ${first.quantity}개${items.length > 1 ? ` 외 ${items.length - 1}건` : ''}`
                : '상품 정보 없음'
              const expanded = open === o.id
              const pay = paymentBadge(o)
              const paid = o.payment_status === 'paid'
              const method = payMethod[o.id] ?? 'card'
              const showPay = paid || o.status !== 'cancelled'
              return (
                <li key={o.id} className="card overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setOpen(expanded ? null : o.id)}
                    aria-expanded={expanded}
                    className="w-full text-left p-4 pb-3"
                  >
                    <div className="flex items-start gap-3">
                      <div className="flex-1 min-w-0">
                        <p className="text-headline font-semibold text-text flex flex-wrap items-center gap-y-1">
                          <span className="truncate max-w-full">{o.customer_name}</span>
                          {o.channel === 'kakao' && (
                            <span className="ml-2 align-middle inline-block h-6 px-2 rounded-full text-micro leading-6 font-semibold bg-fill text-text-2 num">카톡{o.pickup_code ? ' ' + o.pickup_code : ''}</span>
                          )}
                          {(o.channel === 'pos' || o.channel === 'kiosk') && (
                            <span className="ml-2 align-middle inline-block h-6 px-2 rounded-full text-micro leading-6 font-semibold bg-fill text-text-2" data-testid="channel-badge">{o.channel === 'pos' ? 'POS' : '키오스크'}</span>
                          )}
                          <span className={`ml-2 align-middle inline-block h-6 px-2.5 rounded-full text-micro leading-6 font-semibold ${st.tone}`}>{st.label}</span>
                          <span
                            className={`ml-1.5 align-middle inline-block h-6 px-2.5 rounded-full text-micro leading-6 font-semibold ${pay.tone}`}
                            data-testid="payment-badge"
                          >
                            {pay.label}
                          </span>
                        </p>
                        <p className="mt-0.5 text-caption text-text-3 truncate">{summary}</p>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="text-headline font-bold num text-text">{won(o.total_amount)}</p>
                        <p className="text-micro text-text-3 num">{publishLabel(o.created_at, today)}</p>
                      </div>
                    </div>
                    {(() => {
                      const pd = o.sale_date || dateKST(new Date(o.created_at))
                      const isToday = pd === today
                      const future = !!today && pd > today
                      return (
                        <p className="mt-2 flex flex-wrap items-center gap-1.5 text-caption font-medium text-text-2">
                          <span
                            className={`h-6 px-2 rounded-full text-micro leading-6 font-semibold num ${
                              isToday ? 'bg-accent text-white' : future ? 'bg-accent-soft text-accent' : 'bg-fill text-text-2'
                            }`}
                          >
                            {isToday ? '오늘 픽업' : `${mdSlashW(pd)} 픽업`}
                          </span>
                          {o.pickup_time && <span>{o.pickup_time}</span>}
                          {o.pickup_slot && <span className="inline-flex items-center h-6 px-2 rounded-[2px] shadow-[inset_0_0_0_1px_#8F8777] text-micro font-semibold">시간대 {o.pickup_slot}</span>}
                        </p>
                      )
                    })()}
                  </button>

                  {expanded && (
                    <div className="px-4 pb-3 fade-up">
                      <div className="rounded-xl bg-fill p-3 space-y-1">
                        {items.map((it) => (
                          <div key={it.id} className="flex justify-between gap-3 text-caption text-text-2">
                            <span className="truncate">{it.product_name}</span>
                            <span className="num shrink-0">
                              {it.quantity}개 × {won(it.price)}
                            </span>
                          </div>
                        ))}
                      </div>
                      <dl className="mt-3 space-y-1.5 text-caption">
                        {o.customer_phone && (
                        <div className="flex gap-3">
                          <dt className="w-14 text-text-3">연락처</dt>
                          <dd>
                            <a href={`tel:${o.customer_phone}`} className="font-medium text-accent num">
                              {o.customer_phone}
                            </a>
                          </dd>
                        </div>
                        )}
                        {o.memo && (
                          <div className="flex gap-3">
                            <dt className="w-14 text-text-3">요청</dt>
                            <dd className="text-text-2">{o.memo}</dd>
                          </div>
                        )}
                        {o.order_number && (
                          <div className="flex gap-3">
                            <dt className="w-14 text-text-3">주문번호</dt>
                            <dd className="text-text-3 num">{o.order_number}</dd>
                          </div>
                        )}
                      </dl>
                      <label className="mt-3 flex items-center gap-3 text-caption text-text-3">
                        상태 변경
                        <select
                          value={o.status}
                          onChange={(e) => setStatus(o.id, e.target.value)}
                          className="flex-1 h-11 px-3 rounded-xl bg-surface border border-line text-body text-text"
                        >
                          {STATUS_ORDER.map((s) => (
                            <option key={s} value={s}>
                              {STATUS[s].label}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                  )}

                  {showPay && (
                    <div className="px-4 pb-3" data-testid="payment-row">
                      {paid ? (
                        <div className="flex items-center justify-between gap-3 h-11 px-3 rounded-xl bg-fill">
                          <span className="text-caption font-medium text-text-2 num">
                            {o.payment_method ? PAY_METHOD_LABEL[o.payment_method] : ''} 결제완료
                            {o.paid_at ? <span className="ml-1.5 text-text-3">{hhmm(o.paid_at)}</span> : null}
                          </span>
                          <button
                            type="button"
                            onClick={() => setPayment(o.id, 'unpaid')}
                            disabled={payBusy === o.id}
                            className="h-11 px-3 rounded-[4px] text-caption font-semibold text-text-3 disabled:opacity-50"
                          >
                            미결제로 되돌리기
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-2">
                          <div className="flex flex-1 h-[3.25rem] p-1 rounded-xl bg-fill" role="radiogroup" aria-label="결제 수단">
                            {PAY_METHODS.map((m) => (
                              <button
                                key={m.key}
                                type="button"
                                role="radio"
                                aria-checked={method === m.key}
                                onClick={() => setPayMethod((s) => ({ ...s, [o.id]: m.key }))}
                                className={`flex-1 rounded-lg text-caption font-semibold transition-colors ${
                                  method === m.key ? 'bg-surface text-text shadow-[0_1px_2px_rgba(25,31,40,0.08)]' : 'text-text-3'
                                }`}
                              >
                                {m.label}
                              </button>
                            ))}
                          </div>
                          <button
                            type="button"
                            onClick={() => setPayment(o.id, 'paid')}
                            disabled={payBusy === o.id}
                            className="btn btn-primary !w-auto !h-11 !px-4 text-body shrink-0"
                            data-testid="mark-paid"
                          >
                            결제완료
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {st.next && (
                    <div className="px-4 pb-4">
                      <button type="button" onClick={() => setStatus(o.id, st.next!.to)} className="btn btn-secondary w-full !h-11 text-body">
                        {st.next.label}
                      </button>
                    </div>
                  )}
                  {!st.next && <div className="h-1" />}
                </li>
              )
            })}
          </ul>
        )}

        {visible.length > limit && (
          <button type="button" onClick={() => setLimit((n) => n + PAGE)} className="btn btn-secondary w-full mt-3">
            더 보기
          </button>
        )}
      </section>
    </main>
  )
}

function TodayCard({
  today,
  loading,
  sales,
  error,
}: {
  today: string
  loading: boolean
  sales: { totals: Totals; missing: MissingCost[] } | null
  error: boolean
}) {
  const t = sales?.totals
  const ready = !loading && !!t
  const dash = '–'
  const missing = sales?.missing ?? []
  const profitTone = !ready ? 'text-text' : t!.profit < 0 ? 'text-danger' : 'text-accent'
  return (
    <section className="card p-5" aria-label="오늘 매출">
      <div className="flex items-baseline justify-between">
        <p className="text-caption font-semibold text-text-3">오늘 · {today ? shortDate(today) : ''}</p>
        <p className="text-caption text-text-3 num">{ready ? `주문 ${t!.orders}건` : ''}</p>
      </div>

      <p className="mt-3 text-micro text-text-3">매출</p>
      <p className="mt-0.5 text-display font-bold num text-text" data-testid="today-sales">
        {ready ? won(t!.sales) : dash}
      </p>

      <div className="mt-4 grid grid-cols-2 gap-4 pt-4 border-t border-line-soft">
        <div>
          <p className="text-micro text-text-3">매입금</p>
          <p className="mt-0.5 text-title font-bold num text-text" data-testid="today-cost">
            {ready ? won(t!.cost) : dash}
          </p>
        </div>
        <div>
          <p className="text-micro text-text-3">순이익</p>
          <p className={`mt-0.5 text-title font-bold num ${profitTone}`} data-testid="today-profit">
            {ready ? won(t!.profit) : dash}
          </p>
        </div>
      </div>

      {ready && (
        <details className="group mt-4 pt-1 border-t border-line-soft">
          <summary className="min-h-11 flex items-center justify-between gap-2 cursor-pointer list-none text-caption text-text-2">
            <span className="num">
              <span className="font-semibold text-text">과세</span> {won(t!.taxable)}
              <span className="mx-1.5 text-text-4">·</span>
              <span className="font-semibold text-text">면세</span> {won(t!.exempt)}
            </span>
            <ChevronRightIcon className="w-4 h-4 text-text-4 shrink-0 transition-transform group-open:rotate-90" />
          </summary>
          <dl className="pb-1 space-y-1.5 text-caption num">
            <div className="flex justify-between">
              <dt className="text-text-3">과세 매출 (부가세 포함)</dt>
              <dd className="text-text">{won(t!.taxable)}</dd>
            </div>
            <div className="flex justify-between pl-3">
              <dt className="text-text-3">공급가액</dt>
              <dd className="text-text-2" data-testid="today-supply">{won(t!.supply)}</dd>
            </div>
            <div className="flex justify-between pl-3">
              <dt className="text-text-3">부가세</dt>
              <dd className="text-text-2" data-testid="today-vat">{won(t!.vat)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-text-3">면세 매출</dt>
              <dd className="text-text">{won(t!.exempt)}</dd>
            </div>
          </dl>
        </details>
      )}

      {ready && t!.missingLines > 0 && (
        <a
          href={`/admin/products?date=${today}`}
          className="mt-3 flex items-start gap-2 rounded-xl bg-amber-50 px-3.5 py-3 text-caption text-amber-800"
          data-testid="missing-warning"
        >
          <span className="flex-1 leading-5">
            <span className="font-semibold">매입가 미입력 {missing.length}개</span>
            <span className="block text-amber-700 truncate">
              {missing.slice(0, 3).map((m) => m.product_name).join(', ')}
              {missing.length > 3 ? ` 외 ${missing.length - 3}개` : ''} · 매입금 0원으로 계산돼요
            </span>
          </span>
          <ChevronRightIcon className="w-4 h-4 mt-0.5 shrink-0" />
        </a>
      )}
      {error && <p className="mt-3 text-caption text-danger">매출을 집계하지 못했어요. 새로고침해 주세요.</p>}
    </section>
  )
}
