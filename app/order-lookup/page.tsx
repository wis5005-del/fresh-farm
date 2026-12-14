'use client'

import { useRef, useState } from 'react'
import { createClient } from '@/lib/supabase'
import { PageHeader } from '@/components/PageHeader'
import { ProductImage } from '@/components/ProductImage'
import { CalendarIcon, CheckIcon, ChevronRightIcon, InfoIcon } from '@/components/Icons'
import { EmptyState } from '@/components/EmptyState'
import { displayName } from '@/lib/brand'
import { dateKST } from '@/lib/kst'
import { mdKoW, mdSlashW } from '@/lib/pickup'

type LookupItem = { id: string; product_name: string; quantity: number; price: number; image_url: string | null }
type LookupOrder = {
  id: string
  order_number: string
  customer_name: string
  pickup_time: string | null
  status: string
  total_amount: number
  created_at: string
  /** 픽업(수령) 날짜. DB가 주문 픽업 날짜 → 주문 상품 판매일 → 접수일 순으로 채워요 */
  pickup_date?: string | null
  order_items: LookupItem[]
}
type Group = {
  date: string
  orders: LookupOrder[]
  /** 수령할 상품 (취소 주문 제외) */
  items: (LookupItem & { order_number: string })[]
  qty: number
  total: number
  past: boolean
  today: boolean
}
type Mode = 'phone' | 'number'

const STEPS = [
  { key: 'pending', label: '접수' },
  { key: 'preparing', label: '준비중' },
  { key: 'ready', label: '픽업가능' },
  { key: 'completed', label: '완료' },
]
const PILL: Record<string, { label: string; tone: string }> = {
  pending: { label: '접수', tone: 'bg-accent text-white' },
  preparing: { label: '준비중', tone: 'bg-accent text-white' },
  ready: { label: '픽업가능', tone: 'bg-accent text-white' },
  completed: { label: '완료', tone: 'bg-fill text-text-2' },
  cancelled: { label: '취소됨', tone: 'bg-danger-soft text-danger' },
}

const digits = (s: string) => s.replace(/\D/g, '')
function prettyPhone(s: string) {
  const d = digits(s)
  if (d.length === 11) return `${d.slice(0, 3)}-${d.slice(3, 7)}-${d.slice(7)}`
  if (d.length === 10) return `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}`
  return s
}

const ERRORS: Record<string, string> = {
  too_many_attempts: '조회 시도가 너무 많아요. 15분 뒤에 다시 시도해 주세요',
  invalid_phone: '연락처를 확인해 주세요 (숫자 9~12자리)',
  invalid_name: '주문할 때 입력한 이름을 적어 주세요',
  order_not_found: '주문을 찾지 못했어요. 주문번호와 연락처를 확인해 주세요',
  not_cancellable: '준비가 시작되어 직접 취소할 수 없어요',
}
const errorText = (msg?: string) => ERRORS[(msg || '').split(':')[0].trim()] || '잠시 후 다시 시도해 주세요'

/** "오늘 15:41 접수" / "12/8(월) 15:41 접수" — 오늘 판단 기준(now)은 조회 버튼을 누른 시각 */
function receivedLabel(iso: string, now: Date) {
  const tz = { timeZone: 'Asia/Seoul' } as const
  const day = (d: Date) => d.toLocaleDateString('en-CA', tz)
  const d = new Date(iso)
  const time = d.toLocaleTimeString('ko-KR', { ...tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
  if (day(d) === day(now)) return `오늘 ${time} 접수`
  const md = d.toLocaleDateString('ko-KR', { ...tz, month: 'numeric', day: 'numeric' }).replace(/\.\s?/g, '/').replace(/\/$/, '')
  const wd = d.toLocaleDateString('ko-KR', { ...tz, weekday: 'short' })
  return `${md}(${wd}) ${time} 접수`
}

/** 주문의 수령 날짜 (pickup_date가 없던 예전 응답이면 접수일) */
const pickupOf = (o: LookupOrder) => o.pickup_date || dateKST(new Date(o.created_at))

/** 수령 날짜별로 묶기: 오늘·다가오는 날은 가까운 순, 지난 날짜는 맨 아래(최근 순) */
function groupByPickup(orders: LookupOrder[], today: string): Group[] {
  const map = new Map<string, LookupOrder[]>()
  for (const o of orders) {
    const d = pickupOf(o)
    map.set(d, [...(map.get(d) ?? []), o])
  }
  const groups: Group[] = [...map.entries()].map(([date, list]) => {
    const live = list.filter((o) => o.status !== 'cancelled')
    const items = live.flatMap((o) => o.order_items.map((it) => ({ ...it, order_number: o.order_number })))
    return {
      date,
      orders: [...list].sort((a, b) => b.created_at.localeCompare(a.created_at)),
      items,
      qty: items.reduce((s, i) => s + i.quantity, 0),
      total: live.reduce((s, o) => s + o.total_amount, 0),
      past: date < today,
      today: date === today,
    }
  })
  const upcoming = groups.filter((g) => !g.past).sort((a, b) => a.date.localeCompare(b.date))
  const past = groups.filter((g) => g.past).sort((a, b) => b.date.localeCompare(a.date))
  return [...upcoming, ...past]
}

function Steps({ status }: { status: string }) {
  const cur = STEPS.findIndex((s) => s.key === status)
  return (
    <ol className="mt-5 grid grid-cols-4" aria-label="주문 진행 단계">
      {STEPS.map((s, i) => {
        const done = i < cur || status === 'completed'
        const now = i === cur && status !== 'completed'
        return (
          <li key={s.key} className="relative flex flex-col items-center" aria-current={now ? 'step' : undefined}>
            {i > 0 && (
              <span className={`absolute top-[11px] right-1/2 w-full h-0.5 ${i <= cur ? 'bg-accent' : 'bg-fill-strong'}`} aria-hidden="true" />
            )}
            <span
              className={`relative z-10 w-6 h-6 rounded-full grid place-items-center ${
                done ? 'bg-accent text-white' : now ? 'bg-surface shadow-[inset_0_0_0_2px_var(--accent)]' : 'bg-fill-strong'
              }`}
            >
              {done ? <CheckIcon className="w-3.5 h-3.5" strokeWidth={2.5} /> : now ? <span className="w-2.5 h-2.5 rounded-full bg-accent" /> : null}
            </span>
            <span className={`mt-2 text-micro ${now ? 'text-accent font-bold' : done ? 'text-text-2' : 'text-text-4'}`}>{s.label}</span>
          </li>
        )
      })}
    </ol>
  )
}

export default function OrderLookupPage() {
  const [mode, setMode] = useState<Mode>('phone')
  const [phone, setPhone] = useState('')
  const [name, setName] = useState('')
  const [orderNumber, setOrderNumber] = useState('')
  const [orders, setOrders] = useState<LookupOrder[]>([])
  const [loading, setLoading] = useState(false)
  const [searched, setSearched] = useState<{ phone: string; at: Date } | null>(null)
  const [error, setError] = useState('')
  const [cancelling, setCancelling] = useState('')
  const phoneRef = useRef<HTMLInputElement>(null)
  const nameRef = useRef<HTMLInputElement>(null)
  const orderRef = useRef<HTMLInputElement>(null)
  const resultsRef = useRef<HTMLDivElement>(null)

  const phoneDigits = digits(phone)
  const phoneOk = phoneDigits.length === 11
  const ready = phoneOk && (mode === 'phone' ? name.trim().length > 0 : orderNumber.trim().length > 0)

  async function handleSearch(e: React.FormEvent) {
    e.preventDefault()
    if (loading) return
    // 아직 다 입력하지 않았으면 빈 칸으로 안내해요
    if (!ready) {
      if (mode === 'number' && !orderNumber.trim()) orderRef.current?.focus()
      else if (!phoneOk) phoneRef.current?.focus()
      else nameRef.current?.focus()
      return
    }
    setLoading(true)
    setError('')
    const supabase = createClient()
    const at = new Date()
    if (mode === 'phone') {
      // 전화번호만으로는 남의 주문을 볼 수 있어서, 주문자 이름도 함께 확인해요 (같은 번호로 여러 번 틀리면 잠깐 잠겨요)
      const { data, error } = await supabase.rpc('lookup_orders_by_phone', { p_phone: phone, p_name: name })
      if (error) {
        setError(errorText(error.message))
        setOrders([])
        setSearched(null)
      } else {
        setOrders((data as LookupOrder[]) || [])
        setSearched({ phone, at })
      }
    } else {
      const { data, error } = await supabase.rpc('lookup_order', { p_order_number: orderNumber.trim(), p_phone: phone })
      if (error) setError(errorText(error.message))
      setOrders(data ? [data as LookupOrder] : [])
      setSearched(error ? null : { phone, at })
    }
    setLoading(false)
  }

  async function cancel(o: LookupOrder) {
    if (!searched || cancelling) return
    if (!confirm(`${o.order_number} 주문을 취소할까요?`)) return
    setCancelling(o.id)
    const { data, error } = await createClient().rpc('cancel_order', { p_order_number: o.order_number, p_phone: searched.phone })
    setCancelling('')
    if (error) {
      setError(errorText(error.message))
      // 그 사이에 준비가 시작됐을 수 있으니 상태를 다시 맞춰요
      if (/not_cancellable/.test(error.message)) {
        const st = error.message.split(':')[1]?.trim()
        if (st) setOrders((list) => list.map((x) => (x.id === o.id ? { ...x, status: st } : x)))
      }
      return
    }
    const updated = data as LookupOrder
    setOrders((list) => list.map((x) => (x.id === o.id ? { ...x, ...updated } : x)))
  }

  function retry() {
    setSearched(null)
    setOrders([])
    window.scrollTo({ top: 0, behavior: 'smooth' })
    phoneRef.current?.focus({ preventScroll: true })
  }

  const firstOrder = orders[0]
  const thumbs = orders.flatMap((o) => o.order_items).slice(0, 2)
  const today = searched ? dateKST(searched.at) : ''
  const groups = searched ? groupByPickup(orders, today) : []
  // 가장 가까운 수령일: 오늘 이후 + 취소 아님. 없으면 가장 최근 수령일
  const nextPickup =
    groups.find((g) => !g.past && g.orders.some((o) => o.status !== 'cancelled'))?.date ?? null
  const lastPickup = nextPickup ? null : (groups.find((g) => g.past)?.date ?? null)

  return (
    <div className="min-h-screen bg-bg">
      <PageHeader title="주문 내역 조회" />

      <main className="container-narrow pt-6 pb-16 space-y-3">
        <form onSubmit={handleSearch} className="card p-5">
          <div className="grid grid-cols-2 bg-fill rounded-[12px] p-1" role="tablist" aria-label="조회 방법">
            {(
              [
                ['phone', '전화번호'],
                ['number', '주문번호'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                role="tab"
                aria-selected={mode === k}
                onClick={() => {
                  setMode(k)
                  setError('')
                }}
                className={`h-10 rounded-[9px] text-[14px] font-semibold ${
                  mode === k ? 'bg-surface text-text shadow-[0_1px_2px_rgba(25,31,40,0.08)]' : 'text-text-3'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {mode === 'number' && (
            <div className="mt-4">
              <label htmlFor="lookup-order" className="field-label">
                주문번호
              </label>
              <input
                ref={orderRef}
                id="lookup-order"
                value={orderNumber}
                onChange={(e) => setOrderNumber(e.target.value)}
                placeholder="ORD-00000000"
                className="field num"
                autoCapitalize="characters"
                autoComplete="off"
                required
              />
            </div>
          )}
          <div className="mt-4">
            <label htmlFor="lookup-phone" className="field-label">
              연락처
            </label>
            <div className="relative">
              <input
                ref={phoneRef}
                id="lookup-phone"
                type="tel"
                inputMode="numeric"
                autoComplete="tel"
                value={phone}
                onChange={(e) => setPhone(digits(e.target.value).slice(0, 11))}
                placeholder="01012345678"
                maxLength={13}
                aria-describedby="lookup-phone-help"
                className={'field num pr-24 ' + (phoneOk ? '!border-accent shadow-[0_0_0_3px_rgba(31,92,63,0.12)]' : '')}
                required
              />
              <span
                className={'absolute right-4 top-1/2 -translate-y-1/2 text-caption num pointer-events-none inline-flex items-center gap-1 ' + (phoneOk ? 'text-accent font-semibold' : 'text-text-4 font-medium')}
                aria-hidden="true"
              >
                {phoneOk ? (
                  <>
                    <CheckIcon className="w-4 h-4" strokeWidth={2.2} />
                    11자리
                  </>
                ) : (
                  <>{phoneDigits.length}/11</>
                )}
              </span>
            </div>
            <p id="lookup-phone-help" className={'mt-2 flex items-center gap-1.5 text-caption ' + (phoneOk ? 'text-accent font-medium' : 'text-text-3')} aria-live="polite">
              {phoneOk ? (
                <>
                  <CheckIcon className="w-3.5 h-3.5 flex-none" strokeWidth={2.2} />
                  번호 확인 완료 · {mode === 'phone' && !name.trim() ? '주문자 이름만 입력하면 돼요' : '바로 조회할 수 있어요'}
                </>
              ) : (
                <>
                  <InfoIcon className="w-3.5 h-3.5 flex-none" />
                  주문 시 입력한 휴대폰 번호 11자리 (숫자만 입력돼요)
                </>
              )}
            </p>
          </div>
          {mode === 'phone' && (
            <div className="mt-4">
              <label htmlFor="lookup-name" className="field-label">
                주문자 이름
              </label>
              <input
                ref={nameRef}
                id="lookup-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="주문할 때 입력한 이름"
                className="field"
                autoComplete="name"
                required
              />
            </div>
          )}
          {error && (
            <p className="mt-3 text-caption text-danger" role="alert">
              {error}
            </p>
          )}
          <button
            type="submit"
            disabled={loading}
            aria-disabled={!ready}
            className={
              'btn w-full h-14 rounded-[14px] text-[17px] mt-4 ' +
              (ready
                ? 'bg-accent text-white hover:bg-accent-hover active:bg-accent-press'
                : 'bg-[var(--mint)] text-accent shadow-[inset_0_0_0_1.5px_var(--accent)] hover:bg-accent-soft')
            }
          >
            {loading ? (
              '조회 중...'
            ) : (
              <>
                조회하기
                <svg viewBox="0 0 24 24" className="w-[18px] h-[18px]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M5 12h14M13 6l6 6-6 6" />
                </svg>
              </>
            )}
          </button>

          {searched && firstOrder && (
            <button
              type="button"
              onClick={() => resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
              className="relative mt-3.5 w-full text-left bg-[var(--mint)] rounded-[14px] px-4 py-3.5 flex items-center gap-3 shadow-[inset_0_0_0_1px_var(--sage-2)]"
            >
              <span className="absolute -top-1.5 left-12 w-3 h-3 rotate-45 bg-[var(--mint)] shadow-[-1px_-1px_0_var(--sage-2)]" aria-hidden="true" />
              {thumbs.length > 0 && (
                <span className="flex flex-none">
                  {thumbs.map((it, i) => (
                    <ProductImage
                      key={it.id}
                      src={it.image_url}
                      alt=""
                      name={it.product_name}
                      className={'w-10 h-10 rounded-[10px] shadow-[0_0_0_2px_var(--mint)] ' + (i > 0 ? '-ml-3' : '')}
                      iconClassName="w-6 h-6"
                    />
                  ))}
                </span>
              )}
              <span className="min-w-0 flex-1 relative">
                <span className="flex items-center gap-2">
                  <span className="min-w-0 flex-1">
                    <span className="block text-[14px] leading-5 font-semibold text-text">
                      주문 <span className="num">{orders.length}</span>건을 찾았어요
                    </span>
                    <span className="block text-micro text-text-2 num truncate">
                      {firstOrder.order_number}
                      {orders.length > 1 ? ` 외 ${orders.length - 1}건` : ''}
                    </span>
                  </span>
                  <span className={'flex-none h-[22px] px-[9px] rounded-full text-[11px] leading-[22px] font-semibold ' + (PILL[firstOrder.status]?.tone ?? 'bg-fill text-text-2')}>
                    {PILL[firstOrder.status]?.label ?? firstOrder.status}
                  </span>
                </span>
                {(nextPickup || lastPickup) && (
                  <span className="mt-2 flex items-center gap-1.5 border-t border-[var(--sage-2)] pt-2 text-micro font-semibold text-accent num break-keep">
                    <CalendarIcon className="w-3.5 h-3.5 flex-none" />
                    <span>
                      {nextPickup ? '가장 가까운 수령일' : '최근 수령일'}{' '}
                      <span className="whitespace-nowrap">{mdSlashW((nextPickup ?? lastPickup) as string)}</span>
                    </span>
                  </span>
                )}
              </span>
            </button>
          )}
        </form>

        {searched && (
          <div ref={resultsRef} className="space-y-3 scroll-mt-20">
            {orders.length === 0 ? (
              <EmptyState
                kind="orders"
                title="조회된 주문 내역이 없어요"
                description={mode === 'phone' ? '주문 시 입력한 전화번호와 이름을 다시 확인해 주세요' : '주문번호와 연락처를 다시 확인해 주세요'}
                action={{ label: '다시 입력하기', onClick: retry }}
              />
            ) : (
              <>
                <p className="px-1 pt-2 text-caption font-semibold text-text-2">
                  주문 <span className="num">{orders.length}</span>건{' '}
                  <span className="text-text-3 font-medium num">· {prettyPhone(searched.phone)}</span>
                  <span className="text-text-3 font-medium"> · 수령일별로 모아 보여요</span>
                </p>
                {groups.map((g) => {
                  const body = (
                    <>
                      {g.orders.map((o) => {
                        const pill = PILL[o.status] ?? { label: o.status, tone: 'bg-fill text-text-2' }
                        return (
                          <div key={o.id} className={`px-5 py-4 border-t border-line-soft ${o.status === 'cancelled' ? 'opacity-70' : ''}`}>
                            <div className="flex items-center justify-between gap-3">
                              <div className="min-w-0">
                                <p className="text-headline font-semibold num">{o.order_number}</p>
                                <p className="mt-0.5 text-caption text-text-3 num">
                                  {receivedLabel(o.created_at, searched.at)}
                                  {o.pickup_time ? ` · 픽업 ${o.pickup_time}` : ''}
                                </p>
                              </div>
                              <span className={`shrink-0 h-6 px-2.5 rounded-full text-micro font-semibold inline-flex items-center ${pill.tone}`}>{pill.label}</span>
                            </div>
                            {o.status !== 'cancelled' && <Steps status={o.status} />}
                            {o.status === 'cancelled' && <p className="mt-2 text-micro leading-[18px] text-text-3">취소된 주문이에요 · {o.total_amount.toLocaleString()}원</p>}
                            {(o.status === 'pending' || o.status === 'preparing' || o.status === 'ready') && (
                              <div className="mt-4">
                                <button
                                  type="button"
                                  onClick={() => cancel(o)}
                                  disabled={o.status !== 'pending' || cancelling === o.id}
                                  className={`w-full h-11 rounded-[12px] text-[14px] font-semibold ${
                                    o.status === 'pending' ? 'bg-surface text-danger shadow-[inset_0_0_0_1px_var(--line)]' : 'bg-fill text-text-4'
                                  }`}
                                >
                                  {cancelling === o.id ? '취소하는 중…' : '주문 취소'}
                                </button>
                                <p className="mt-2 text-micro leading-[18px] text-text-3">
                                  {o.status === 'pending'
                                    ? '준비가 시작되기 전까지 직접 취소할 수 있어요.'
                                    : '준비가 시작되어 직접 취소할 수 없어요. 취소가 필요하면 매장에 문의해 주세요.'}
                                </p>
                              </div>
                            )}
                          </div>
                        )
                      })}

                      {g.items.length > 0 && (
                        <div className="mx-5 mb-4 px-3.5 pt-3 pb-1 rounded-[12px] bg-bg">
                          <div className="flex justify-between items-center">
                            <span className="text-caption font-semibold text-text-2">{g.past ? '수령한 상품' : '수령할 상품'}</span>
                            <span className="text-caption text-text-3 num">{g.qty}개</span>
                          </div>
                          <ul className="mt-1">
                            {g.items.map((it) => (
                              <li key={it.id} className="flex items-center gap-3 py-2.5">
                                <ProductImage src={it.image_url} alt="" name={it.product_name} className="w-14 h-14 rounded-[10px] flex-none" iconClassName="w-5 h-5" />
                                <div className="min-w-0">
                                  <p className="text-[14px] leading-5 tracking-[-0.02em] line-clamp-2">{displayName(it.product_name)}</p>
                                  <p className="mt-0.5 text-micro text-text-3 num">
                                    {it.quantity}개 · 개당 {it.price.toLocaleString()}원
                                  </p>
                                </div>
                                <span className="ml-auto text-[14px] font-bold whitespace-nowrap num">{(it.price * it.quantity).toLocaleString()}원</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}

                      <div className="px-5 py-3.5 border-t border-line-soft flex items-center justify-between text-[14px]">
                        <span className="text-text-3">
                          수령 상품 <span className="num">{g.qty}</span>개
                        </span>
                        <span className="font-bold num">합계 {g.total.toLocaleString()}원</span>
                      </div>
                    </>
                  )
                  const live = g.orders.filter((o) => o.status !== 'cancelled').length
                  const title = `${g.today ? '오늘 · ' : ''}${mdKoW(g.date)} 수령`
                  const sub = `주문 ${g.orders.length}건 · 수령 상품 ${g.qty}개 · 합계 ${g.total.toLocaleString()}원`
                  const chip = g.today ? (
                    <span className="flex-none h-6 px-2.5 rounded-full bg-accent text-white text-micro leading-6 font-semibold">오늘 수령</span>
                  ) : g.past ? (
                    <span className="flex-none h-6 px-2.5 rounded-full bg-fill text-text-3 text-micro leading-6 font-semibold">지난 수령</span>
                  ) : (
                    <span className="flex-none h-6 px-2.5 rounded-full bg-[var(--mint)] text-accent text-micro leading-6 font-semibold">{live > 0 ? '미리 주문' : '취소됨'}</span>
                  )

                  if (g.past) {
                    return (
                      <details key={g.date} className="group card overflow-hidden opacity-70 open:opacity-100 transition-opacity">
                        <summary className="list-none cursor-pointer px-5 py-4 flex items-center gap-3 [&::-webkit-details-marker]:hidden">
                          <span className="min-w-0 flex-1">
                            <span className="block text-headline font-semibold text-text-2 num">{title}</span>
                            <span className="block mt-0.5 text-caption text-text-3 num truncate">{sub}</span>
                          </span>
                          {chip}
                          <ChevronRightIcon className="w-5 h-5 text-text-4 flex-none transition-transform group-open:rotate-90" />
                        </summary>
                        {body}
                      </details>
                    )
                  }
                  return (
                    <section key={g.date} className={`card overflow-hidden ${g.today ? 'shadow-[0_0_0_1.5px_var(--accent)]' : ''}`} aria-label={title}>
                      <div className="px-5 pt-5 pb-4 flex items-start gap-3">
                        <div className="min-w-0 flex-1">
                          <h3 className={`text-[17px] leading-6 font-bold tracking-[-0.025em] num ${g.today ? 'text-accent' : 'text-text'}`}>{title}</h3>
                          <p className="mt-0.5 text-caption text-text-3 num">{sub}</p>
                        </div>
                        {chip}
                      </div>
                      {body}
                    </section>
                  )
                })}
              </>
            )}
          </div>
        )}
      </main>
    </div>
  )
}
