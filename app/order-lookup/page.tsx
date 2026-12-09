'use client'

import { useState } from 'react'
import { createClient } from '@/lib/supabase'
import { PageHeader } from '@/components/PageHeader'
import { ProductImage } from '@/components/ProductImage'
import { CheckIcon, InfoIcon, ReceiptIcon } from '@/components/Icons'

type LookupItem = { id: string; product_name: string; quantity: number; price: number; image_url: string | null }
type LookupOrder = {
  id: string
  order_number: string
  customer_name: string
  pickup_time: string | null
  status: string
  total_amount: number
  created_at: string
  order_items: LookupItem[]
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

  async function handleSearch(e: React.FormEvent) {
    e.preventDefault()
    if (loading) return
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

  const canSubmit = digits(phone).length >= 9 && (mode === 'phone' ? name.trim().length > 0 : orderNumber.trim().length > 0)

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
            <input
              id="lookup-phone"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="01012345678"
              className="field num"
              required
            />
            <p className="mt-2 flex items-center gap-1.5 text-micro text-text-3">
              <InfoIcon className="w-3.5 h-3.5 flex-none" />
              하이픈(-)·공백 없이 입력해도, 다르게 써도 찾아드려요.
            </p>
          </div>
          {mode === 'phone' && (
            <div className="mt-4">
              <label htmlFor="lookup-name" className="field-label">
                주문자 이름
              </label>
              <input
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
          <button type="submit" disabled={loading || !canSubmit} className="btn btn-primary mt-4">
            {loading ? '조회 중...' : '조회하기'}
          </button>
        </form>

        {searched && (
          <div className="space-y-3">
            {orders.length === 0 ? (
              <div className="card py-12 px-6 text-center">
                <div className="mx-auto w-12 h-12 rounded-full bg-fill grid place-items-center text-text-3">
                  <ReceiptIcon className="w-6 h-6" strokeWidth={1.5} />
                </div>
                <p className="mt-3 text-headline font-semibold">주문 내역이 없습니다</p>
                <p className="mt-1 text-caption text-text-3">
                  {mode === 'phone' ? '연락처와 주문자 이름을 다시 확인해 주세요' : '주문번호와 연락처를 다시 확인해 주세요'}
                </p>
              </div>
            ) : (
              <>
                <p className="px-1 pt-2 text-caption font-semibold text-text-2">
                  주문 <span className="num">{orders.length}</span>건{' '}
                  <span className="text-text-3 font-medium num">· {prettyPhone(searched.phone)}</span>
                </p>
                {orders.map((o) => {
                  const pill = PILL[o.status] ?? { label: o.status, tone: 'bg-fill text-text-2' }
                  const itemCount = o.order_items.reduce((s, i) => s + i.quantity, 0)
                  return (
                    <article key={o.id} className="card p-5">
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-caption text-text-3 num">{receivedLabel(o.created_at, searched.at)}</p>
                          <p className="mt-0.5 text-headline font-semibold num">{o.order_number}</p>
                        </div>
                        <span className={`shrink-0 h-6 px-2.5 rounded-full text-micro font-semibold inline-flex items-center ${pill.tone}`}>
                          {pill.label}
                        </span>
                      </div>

                      {o.status !== 'cancelled' && <Steps status={o.status} />}

                      <div className="mt-[18px] px-3.5 pt-3 pb-1 rounded-[12px] bg-bg">
                        <div className="flex justify-between items-center">
                          <span className="text-caption font-semibold text-text-2">주문 상품</span>
                          <span className="text-caption text-text-3 num">{itemCount}개</span>
                        </div>
                        <ul className="mt-1">
                          {o.order_items.map((it) => (
                            <li key={it.id} className="flex items-center gap-3 py-2.5">
                              <ProductImage src={it.image_url} alt="" className="w-14 h-14 rounded-[10px] flex-none" iconClassName="w-5 h-5" />
                              <div className="min-w-0">
                                <p className="text-[14px] leading-5 tracking-[-0.02em] line-clamp-2">{it.product_name}</p>
                                <p className="mt-0.5 text-micro text-text-3 num">
                                  {it.quantity}개 · 개당 {it.price.toLocaleString()}원
                                </p>
                              </div>
                              <span className="ml-auto text-[14px] font-bold whitespace-nowrap num">
                                {(it.price * it.quantity).toLocaleString()}원
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>

                      <dl className="mt-3.5 grid gap-2 text-[14px]">
                        {o.pickup_time && (
                          <div className="flex justify-between gap-3">
                            <dt className="text-text-3">픽업 시간</dt>
                            <dd className="font-medium num">{o.pickup_time}</dd>
                          </div>
                        )}
                        <div className="flex justify-between gap-3">
                          <dt className="text-text-3">{o.status === 'cancelled' ? '취소 금액' : '결제 예정'}</dt>
                          <dd className="font-bold num">{o.total_amount.toLocaleString()}원</dd>
                        </div>
                      </dl>

                      {o.status !== 'completed' && (
                        <div className="mt-[18px] pt-4 border-t border-line-soft">
                          {o.status === 'cancelled' ? (
                            <p className="text-micro leading-[18px] text-text-3">취소된 주문이에요.</p>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => cancel(o)}
                                disabled={o.status !== 'pending' || cancelling === o.id}
                                className={`w-full h-12 rounded-[12px] text-body font-semibold ${
                                  o.status === 'pending'
                                    ? 'bg-surface text-danger shadow-[inset_0_0_0_1px_var(--line)]'
                                    : 'bg-fill text-text-4'
                                }`}
                              >
                                {cancelling === o.id ? '취소하는 중…' : '주문 취소'}
                              </button>
                              <p className="mt-2.5 text-micro leading-[18px] text-text-3">
                                {o.status === 'pending'
                                  ? '준비가 시작되기 전까지 직접 취소할 수 있어요.'
                                  : '준비가 시작되어 직접 취소할 수 없어요. 취소가 필요하면 매장에 문의해 주세요.'}
                              </p>
                            </>
                          )}
                        </div>
                      )}
                    </article>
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
