'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { adminApi } from '@/lib/admin-client'
import { kstHHMM, todayKST } from '@/lib/kst'
import { digits, shortDate, won } from '@/lib/admin-ui'
import { AdminShell, useAdminToast } from '@/components/admin/AdminShell'
import { Sheet } from '@/components/admin/Sheet'
import { AliasField } from '@/components/admin/AliasField'
import { CalendarIcon, CheckIcon, CloseIcon, MinusIcon, PlusIcon } from '@/components/Icons'

// ───────── 타입 ─────────
type Status = 'new' | 'ordered' | 'review' | 'ignored' | 'not_order'
type PLine = { product_id: string; product_name: string; op: 'add' | 'sub' | 'set' | 'remove'; qty: number; matched?: string }
type Msg = {
  id: string
  source: 'relay' | 'paste'
  room: string | null
  sender: string
  text: string
  sent_at: string
  sale_date: string
  status: Status
  reason: string | null
  pickup_code: string | null
  order_id: string | null
  parsed: {
    kind?: string
    lines?: PLine[]
    code?: string | null
    hint?: string
    cancelAll?: boolean
    applied?: { order_number?: string; total_amount?: number; applied?: { name: string; delta: number; quantity: number }[] }
  } | null
  orders: { order_number: string | null; pickup_code: string | null; total_amount: number; status: string } | null
}
type Prod = { id: string; name: string; aliases: string[]; price: number; stock: number; state: 'ok' | 'sold_out' | 'not_published' | 'inactive'; image_url: string | null }
type Overview = {
  date: string
  messages: Msg[]
  counts: Record<string, number>
  review_all_days: number
  settings: { manager_nicknames: string[]; room_names: string[] }
  relay: { configured: boolean; last_seen_at: string | null; info: string | null; last_message_at: string | null }
  products: Prod[]
}
type Tab = 'review' | 'feed' | 'pickup' | 'paste' | 'settings'

const STATUS_BADGE: Record<Status, { label: string; tone: string }> = {
  ordered: { label: '주문 반영', tone: 'bg-accent-soft text-accent' },
  review: { label: '검수 필요', tone: 'bg-amber-50 text-amber-800' },
  ignored: { label: '대화', tone: 'bg-fill text-text-3' },
  not_order: { label: '주문 아님', tone: 'bg-fill text-text-3' },
  new: { label: '처리 중', tone: 'bg-fill text-text-2' },
}
const STATE_LABEL: Record<Prod['state'], string> = { ok: '', sold_out: '품절', not_published: '공개 전', inactive: '숨김' }
const ORDER_STATUS: Record<string, string> = { pending: '대기중', preparing: '준비중', ready: '픽업가능', completed: '완료', cancelled: '취소' }

function ago(iso: string | null) {
  if (!iso) return null
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000)
  if (m < 1) return '방금'
  if (m < 60) return m + '분 전'
  const h = Math.round(m / 60)
  if (h < 24) return h + '시간 전'
  return Math.round(h / 24) + '일 전'
}

export default function KakaoPage() {
  return (
    <AdminShell title="카톡 주문" backHref="/admin">
      <Kakao />
    </AdminShell>
  )
}

function Kakao() {
  const showToast = useAdminToast()
  const [date, setDate] = useState('')
  const [tab, setTab] = useState<Tab>('review')
  const [data, setData] = useState<Overview | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadedAt, setLoadedAt] = useState(0)

  const load = useCallback(
    async (d: string) => {
      const r = await adminApi<Overview>('/api/admin/kakao?date=' + d + '&limit=300')
      setLoadedAt(Date.now())
      if (!r.ok) showToast('불러오지 못했어요', 'error')
      else setData(r.data)
      setLoading(false)
    },
    [showToast]
  )

  useEffect(() => {
    Promise.resolve().then(() => {
      const q = new URLSearchParams(window.location.search)
      const qd = q.get('date')
      const t = qd && /^\d{4}-\d{2}-\d{2}$/.test(qd) ? qd : todayKST()
      const qt = q.get('tab') as Tab | null
      if (qt && ['review', 'feed', 'pickup', 'paste', 'settings'].includes(qt)) setTab(qt)
      setDate(t)
      load(t)
    })
  }, [load])

  // 열려 있는 동안 30초마다 새로고침 (자동 수신 메시지 반영)
  useEffect(() => {
    if (!date) return
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible' && (tab === 'review' || tab === 'feed')) load(date)
    }, 30000)
    return () => window.clearInterval(id)
  }, [date, tab, load])

  const reload = useCallback(() => load(date), [load, date])
  const review = useMemo(() => (data?.messages ?? []).filter((m) => m.status === 'review').sort((a, b) => a.sent_at.localeCompare(b.sent_at)), [data])
  const relayAgo = ago(data?.relay.last_seen_at ?? null)
  const relayLive = !!data?.relay.last_seen_at && loadedAt - new Date(data.relay.last_seen_at).getTime() < 25 * 60000

  const tabs: [Tab, string][] = [
    ['review', '검수' + (data?.counts.review ? ' ' + data.counts.review : '')],
    ['feed', '기록'],
    ['pickup', '픽업'],
    ['paste', '붙여넣기'],
    ['settings', '설정'],
  ]

  return (
    <main className="container-narrow pt-4 pb-16">
      <div className="flex gap-2">
        <label className="relative flex-1 min-w-0 h-11 px-3.5 rounded-xl bg-surface shadow-[inset_0_0_0_1px_var(--line)] inline-flex items-center gap-2 text-body font-semibold text-text cursor-pointer">
          <CalendarIcon className="w-4 h-4 text-text-3 shrink-0" />
          <span className="truncate">{date ? shortDate(date) : ''}</span>
          <input
            type="date"
            value={date}
            onChange={(e) => {
              if (!e.target.value) return
              setDate(e.target.value)
              setLoading(true)
              load(e.target.value)
            }}
            className="absolute inset-0 opacity-0 cursor-pointer"
            aria-label="판매일"
          />
        </label>
        <button
          type="button"
          onClick={() => setTab('settings')}
          className="h-11 px-3.5 rounded-xl bg-surface shadow-[inset_0_0_0_1px_var(--line)] inline-flex items-center gap-2 text-caption font-semibold text-text-2"
          data-testid="relay-status"
        >
          <span className={'w-2 h-2 rounded-full ' + (relayLive ? 'bg-accent' : 'bg-text-4')} />
          {relayLive ? '자동 수신 중' : relayAgo ? '연결 끊김' : '자동 수신 꺼짐'}
        </button>
      </div>

      <div className="mt-3 flex gap-1.5 overflow-x-auto -mx-5 px-5 pb-1" role="tablist">
        {tabs.map(([k, label]) => (
          <button
            key={k}
            role="tab"
            aria-selected={tab === k}
            onClick={() => setTab(k)}
            className={'shrink-0 h-9 px-4 rounded-full text-caption font-semibold num transition-colors ' + (tab === k ? 'bg-dark text-white' : 'bg-surface text-text-2 shadow-[inset_0_0_0_1px_var(--line)]')}
          >
            {label}
          </button>
        ))}
      </div>

      {loading || !data ? (
        <div className="mt-4 space-y-2">
          {[0, 1, 2].map((i) => (
            <div key={i} className="skeleton h-24 rounded-2xl" />
          ))}
        </div>
      ) : tab === 'review' ? (
        <ReviewTab date={date} items={review} products={data.products} counts={data.counts} onChanged={reload} />
      ) : tab === 'feed' ? (
        <FeedTab items={data.messages} counts={data.counts} onChanged={reload} />
      ) : tab === 'pickup' ? (
        <PickupTab date={date} />
      ) : tab === 'paste' ? (
        <PasteTab
          date={date}
          onDone={() => {
            reload()
            setTab('feed')
          }}
        />
      ) : (
        <SettingsTab data={data} onSaved={reload} />
      )}
    </main>
  )
}

// ───────── 검수함 ─────────
function ReviewTab({ date, items, products, counts, onChanged }: { date: string; items: Msg[]; products: Prod[]; counts: Record<string, number>; onChanged: () => void }) {
  const showToast = useAdminToast()
  const [approve, setApprove] = useState<Msg | null>(null)
  const [busy, setBusy] = useState<string | null>(null)

  async function act(m: Msg, action: 'not_order' | 'retry') {
    setBusy(m.id)
    const r = await adminApi<{ outcome?: { status: string; reason: string | null } }>('/api/admin/kakao/messages/' + m.id, { method: 'POST', body: { action } })
    setBusy(null)
    if (!r.ok) return showToast(r.error || '처리하지 못했어요', 'error')
    if (action === 'retry') {
      const st = r.data.outcome?.status
      showToast(st === 'ordered' ? '주문에 반영했어요' : st === 'review' ? '아직 확인이 필요해요: ' + (r.data.outcome?.reason ?? '') : '대화로 분류했어요', st === 'review' ? 'error' : 'success')
    } else showToast('주문 아님으로 표시했어요')
    onChanged()
  }

  async function retryAll() {
    setBusy('all')
    const r = await adminApi<{ checked: number; summary: Record<string, number> }>('/api/admin/kakao/retry', { method: 'POST', body: { sale_date: date } })
    setBusy(null)
    if (!r.ok) return showToast('다시 맞추지 못했어요', 'error')
    showToast(r.data.checked + '건 확인 · 반영 ' + (r.data.summary.ordered ?? 0) + '건')
    onChanged()
  }

  return (
    <section className="mt-4">
      <div className="grid grid-cols-3 gap-2 text-center">
        {(
          [
            ['주문 반영', counts.ordered ?? 0, 'text-accent'],
            ['검수 필요', counts.review ?? 0, 'text-amber-700'],
            ['대화·기타', (counts.ignored ?? 0) + (counts.not_order ?? 0), 'text-text-3'],
          ] as const
        ).map(([l, n, tone]) => (
          <div key={l} className="card py-3">
            <p className={'text-title font-bold num ' + tone}>{n}</p>
            <p className="text-micro text-text-3">{l}</p>
          </div>
        ))}
      </div>

      {items.length === 0 ? (
        <div className="mt-10 text-center">
          <CheckIcon className="w-8 h-8 mx-auto text-accent" />
          <p className="mt-2 text-body text-text-2">확인할 메시지가 없어요</p>
          <p className="mt-1 text-caption text-text-3">애매한 주문은 여기로 모여요</p>
        </div>
      ) : (
        <>
          <div className="mt-4 flex items-center justify-between">
            <p className="text-caption text-text-3">별칭을 고친 뒤 다시 맞추면 자동으로 들어가요</p>
            <button type="button" onClick={retryAll} disabled={busy !== null} className="h-9 px-3 rounded-full text-caption font-semibold text-accent">
              {busy === 'all' ? '맞추는 중…' : '전체 다시 맞추기'}
            </button>
          </div>
          <ul className="mt-2 space-y-2">
            {items.map((m) => (
              <li key={m.id} className="card p-4" data-testid="review-item">
                <div className="flex items-baseline gap-2">
                  <p className="flex-1 min-w-0 text-body font-semibold text-text truncate">{m.sender}</p>
                  <p className="text-micro text-text-3 num shrink-0">{kstHHMM(m.sent_at)}</p>
                </div>
                <p className="mt-2 rounded-xl bg-fill px-3.5 py-2.5 text-body text-text whitespace-pre-wrap break-words">{m.text}</p>
                <p className="mt-2 text-caption font-medium text-amber-800">{m.reason}</p>
                <div className="mt-3 grid grid-cols-[1fr_auto_auto] gap-2">
                  <button type="button" onClick={() => setApprove(m)} disabled={busy !== null} className="btn btn-primary !h-11 text-body">
                    승인
                  </button>
                  <button type="button" onClick={() => act(m, 'retry')} disabled={busy !== null} className="btn btn-secondary !h-11 !px-3.5 text-caption">
                    다시 맞추기
                  </button>
                  <button type="button" onClick={() => act(m, 'not_order')} disabled={busy !== null} className="btn btn-secondary !h-11 !px-3.5 text-caption text-text-2">
                    주문 아님
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
      {approve && (
        <ApproveSheet
          msg={approve}
          products={products}
          onClose={() => setApprove(null)}
          onDone={() => {
            setApprove(null)
            onChanged()
          }}
        />
      )}
    </section>
  )
}

type EditLine = { product_id: string; op: 'add' | 'sub'; qty: number }

function ApproveSheet({ msg, products, onClose, onDone }: { msg: Msg; products: Prod[]; onClose: () => void; onDone: () => void }) {
  const showToast = useAdminToast()
  const initial: EditLine[] = (msg.parsed?.lines ?? [])
    .filter((l) => products.some((p) => p.id === l.product_id))
    .map((l) => ({ product_id: l.product_id, op: l.op === 'sub' || l.op === 'remove' ? 'sub' : 'add', qty: Math.max(1, l.qty || 1) }))
  const [lines, setLines] = useState<EditLine[]>(initial.length ? initial : [{ product_id: '', op: 'add', qty: 1 }])
  const [code, setCode] = useState(msg.parsed?.code ?? msg.pickup_code ?? '')
  const hint = msg.parsed?.hint ?? ''
  const [aliasOn, setAliasOn] = useState(!!hint)
  const [alias, setAlias] = useState<string[]>(hint ? [hint] : [])
  const [busy, setBusy] = useState(false)

  const set = (i: number, patch: Partial<EditLine>) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)))
  const valid = lines.length > 0 && lines.every((l) => l.product_id && l.qty >= 1 && l.qty <= 99) && (code === '' || /^\d{4}$/.test(code))
  const total = lines.reduce((s, l) => s + (products.find((p) => p.id === l.product_id)?.price ?? 0) * l.qty * (l.op === 'sub' ? -1 : 1), 0)

  async function submit() {
    if (!valid || busy) return
    setBusy(true)
    const target = lines[0]?.product_id
    const r = await adminApi('/api/admin/kakao/messages/' + msg.id, {
      method: 'POST',
      body: {
        action: 'approve',
        lines: lines.map((l) => ({ product_id: l.product_id, op: l.op, qty: l.qty })),
        code: code || null,
        aliases: aliasOn && target ? alias.map((a) => ({ product_id: target, alias: a })) : [],
      },
    })
    setBusy(false)
    if (!r.ok) return showToast(r.error || '반영하지 못했어요', 'error')
    showToast('주문에 넣었어요')
    onDone()
  }

  return (
    <Sheet
      title="검수 승인"
      subtitle={msg.sender + ' · ' + kstHHMM(msg.sent_at)}
      onClose={() => !busy && onClose()}
      footer={
        <button type="button" onClick={submit} disabled={!valid || busy} className="btn btn-primary" data-testid="approve-submit">
          {busy ? '넣는 중…' : '주문에 넣기' + (total ? ' · ' + won(total) : '')}
        </button>
      }
    >
      <p className="rounded-xl bg-fill px-3.5 py-2.5 text-body text-text whitespace-pre-wrap break-words">{msg.text}</p>
      {msg.reason && <p className="mt-2 text-caption text-amber-800">{msg.reason}</p>}

      <div className="mt-5 space-y-2">
        {lines.map((l, i) => {
          const p = products.find((x) => x.id === l.product_id)
          return (
            <div key={i} className="rounded-2xl bg-surface p-3 shadow-[inset_0_0_0_1px_var(--line-soft)]">
              <div className="flex gap-2">
                <select
                  value={l.product_id}
                  onChange={(e) => set(i, { product_id: e.target.value })}
                  className="flex-1 min-w-0 h-11 px-3 rounded-xl bg-surface border border-line text-body text-text"
                  aria-label="상품"
                >
                  <option value="">상품 선택</option>
                  {products.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name}
                      {STATE_LABEL[x.state] ? ' (' + STATE_LABEL[x.state] + ')' : ' · 남은 ' + x.stock}
                    </option>
                  ))}
                </select>
                {lines.length > 1 && (
                  <button type="button" onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))} className="icon-btn" aria-label="줄 삭제">
                    <CloseIcon className="w-5 h-5" />
                  </button>
                )}
              </div>
              <div className="mt-2 flex items-center gap-2">
                <div className="flex h-11 p-1 rounded-xl bg-fill" role="radiogroup" aria-label="추가 또는 빼기">
                  {(
                    [
                      ['add', '추가'],
                      ['sub', '빼기'],
                    ] as const
                  ).map(([k, t]) => (
                    <button key={k} type="button" role="radio" aria-checked={l.op === k} onClick={() => set(i, { op: k })} className={'px-3.5 rounded-[10px] text-caption font-semibold ' + (l.op === k ? (k === 'add' ? 'bg-dark text-white' : 'bg-danger text-white') : 'text-text-3')}>
                      {t}
                    </button>
                  ))}
                </div>
                <div className="ml-auto flex items-center gap-1">
                  <button type="button" onClick={() => set(i, { qty: Math.max(1, l.qty - 1) })} className="icon-btn" aria-label="하나 빼기">
                    <MinusIcon className="w-5 h-5" />
                  </button>
                  <span className="w-8 text-center text-headline font-bold num">{l.qty}</span>
                  <button type="button" onClick={() => set(i, { qty: Math.min(99, l.qty + 1) })} className="icon-btn" aria-label="하나 더">
                    <PlusIcon className="w-5 h-5" />
                  </button>
                </div>
              </div>
              {p && <p className="mt-1 text-micro text-text-3 num">{won(p.price)} × {l.qty}</p>}
            </div>
          )
        })}
        <button type="button" onClick={() => setLines((ls) => [...ls, { product_id: '', op: 'add', qty: 1 }])} className="w-full h-11 rounded-xl text-body font-semibold text-accent">
          + 상품 추가
        </button>
      </div>

      <div className="mt-4">
        <label className="field-label" htmlFor="ap-code">
          손님 번호 4자리 <span className="font-normal text-text-4">없으면 닉네임으로 묶어요</span>
        </label>
        <input id="ap-code" className="field num" inputMode="numeric" maxLength={4} value={code} onChange={(e) => setCode(digits(e.target.value).slice(0, 4))} placeholder="예) 3857" />
      </div>

      {lines[0]?.product_id && (
        <div className="mt-4 rounded-2xl bg-surface p-3.5 shadow-[inset_0_0_0_1px_var(--line-soft)]">
          <label className="flex items-center justify-between gap-3 text-body font-medium text-text">
            <span>
              다음부터 자동으로 알아듣기
              <span className="block text-micro font-normal text-text-3">{products.find((p) => p.id === lines[0].product_id)?.name}의 별칭으로 저장</span>
            </span>
            <input type="checkbox" className="w-6 h-6 accent-[#1F5C3F] shrink-0" checked={aliasOn} onChange={(e) => setAliasOn(e.target.checked)} />
          </label>
          {aliasOn && (
            <div className="mt-3">
              <AliasField id="ap-alias" value={alias} onChange={setAlias} label="저장할 별칭" />
            </div>
          )}
        </div>
      )}
    </Sheet>
  )
}

// ───────── 기록 ─────────
function FeedTab({ items, counts, onChanged }: { items: Msg[]; counts: Record<string, number>; onChanged: () => void }) {
  const showToast = useAdminToast()
  const [filter, setFilter] = useState<'all' | 'ordered' | 'review' | 'other'>('all')
  const [busy, setBusy] = useState<string | null>(null)
  const list = items.filter((m) => (filter === 'all' ? true : filter === 'other' ? m.status === 'ignored' || m.status === 'not_order' : m.status === filter))

  async function act(m: Msg, action: 'revert' | 'retry') {
    if (action === 'revert' && !confirm('이 메시지로 바뀐 주문을 되돌리고 검수함으로 보낼까요?')) return
    setBusy(m.id)
    const r = await adminApi('/api/admin/kakao/messages/' + m.id, { method: 'POST', body: { action } })
    setBusy(null)
    if (!r.ok) return showToast(r.error || '처리하지 못했어요', 'error')
    showToast(action === 'revert' ? '되돌렸어요' : '다시 맞췄어요')
    onChanged()
  }

  return (
    <section className="mt-4">
      <div className="flex gap-1.5 overflow-x-auto -mx-5 px-5 pb-1">
        {(
          [
            ['all', '전체 ' + (counts.total ?? 0)],
            ['ordered', '주문 반영 ' + (counts.ordered ?? 0)],
            ['review', '검수 ' + (counts.review ?? 0)],
            ['other', '대화·기타 ' + ((counts.ignored ?? 0) + (counts.not_order ?? 0))],
          ] as const
        ).map(([k, l]) => (
          <button key={k} type="button" onClick={() => setFilter(k)} className={'shrink-0 h-8 px-3 rounded-full text-micro font-semibold num ' + (filter === k ? 'bg-accent text-white' : 'bg-fill text-text-2')}>
            {l}
          </button>
        ))}
      </div>
      {list.length === 0 ? (
        <p className="mt-10 text-center text-body text-text-3">메시지가 없어요</p>
      ) : (
        <ul className="mt-3 card divide-y divide-line-soft overflow-hidden">
          {list.map((m) => {
            const b = STATUS_BADGE[m.status]
            const applied = m.parsed?.applied?.applied ?? []
            return (
              <li key={m.id} className="px-4 py-3" data-testid="feed-item">
                <div className="flex items-center gap-2">
                  <span className="text-micro text-text-3 num w-10 shrink-0">{kstHHMM(m.sent_at)}</span>
                  <span className="flex-1 min-w-0 text-caption font-semibold text-text truncate">{m.sender}</span>
                  {m.source === 'paste' && <span className="text-micro text-text-4">붙여넣기</span>}
                  <span className={'h-6 px-2 rounded-full text-micro leading-6 font-semibold shrink-0 ' + b.tone}>{b.label}</span>
                </div>
                <p className="mt-1 pl-12 text-body text-text-2 whitespace-pre-wrap break-words">{m.text}</p>
                {m.status === 'ordered' && applied.length > 0 && (
                  <p className="mt-1 pl-12 text-caption text-accent num">
                    {applied.map((a) => a.name + ' ' + (a.delta > 0 ? '+' : '') + a.delta + ' → ' + a.quantity + '개').join(' · ')}
                    {m.orders?.pickup_code ? ' · 번호 ' + m.orders.pickup_code : ' · 번호 없음'}
                  </p>
                )}
                {m.reason && m.status !== 'ordered' && <p className="mt-1 pl-12 text-caption text-text-3">{m.reason}</p>}
                {m.reason && m.status === 'ordered' && <p className="mt-0.5 pl-12 text-micro text-text-3">{m.reason}</p>}
                {(m.status === 'ordered' || m.status === 'ignored' || m.status === 'not_order') && (
                  <div className="mt-1 pl-12">
                    <button type="button" disabled={busy !== null} onClick={() => act(m, m.status === 'ordered' ? 'revert' : 'retry')} className="h-8 text-micro font-semibold text-text-3 underline underline-offset-2">
                      {m.status === 'ordered' ? '되돌리기' : '다시 맞추기'}
                    </button>
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

// ───────── 픽업 ─────────
type PickupOrder = {
  id: string
  order_number: string | null
  customer_name: string
  customer_phone: string
  channel: string | null
  pickup_code: string | null
  status: string
  total_amount: number
  order_items: { id: string; product_name: string; quantity: number; price: number }[]
  kakao_order_lines?: { product_name: string; delta: number; quantity_after: number; created_at: string; kakao_messages: { text: string; sent_at: string } | null }[]
}

function PickupTab({ date }: { date: string }) {
  const showToast = useAdminToast()
  const [code, setCode] = useState('')
  const [orders, setOrders] = useState<PickupOrder[] | null>(null)
  const [busy, setBusy] = useState(false)

  const search = useCallback(
    async (c: string) => {
      setBusy(true)
      const r = await adminApi<{ orders: PickupOrder[] }>('/api/admin/kakao/pickup?code=' + c + '&date=' + date)
      setBusy(false)
      if (!r.ok) return showToast('찾지 못했어요', 'error')
      setOrders(r.data.orders)
    },
    [date, showToast]
  )

  async function complete(o: PickupOrder) {
    const r = await adminApi('/api/admin/orders/' + o.id, { method: 'PATCH', body: { status: 'completed' } })
    if (!r.ok) return showToast('바꾸지 못했어요', 'error')
    showToast(o.customer_name + ' 픽업 완료')
    setOrders((list) => (list ?? []).map((x) => (x.id === o.id ? { ...x, status: 'completed' } : x)))
  }

  const press = (d: string) => {
    const next = (code + d).slice(0, 4)
    setCode(next)
    if (next.length === 4) search(next)
    else setOrders(null)
  }

  return (
    <section className="mt-4">
      <div className="card p-5 text-center">
        <p className="text-caption text-text-3">손님 번호 4자리 (카톡 번호 · 전화 뒤 4자리)</p>
        <div className="mt-3 flex justify-center gap-2" aria-live="polite" data-testid="pickup-code">
          {[0, 1, 2, 3].map((i) => (
            <span key={i} className={'w-12 h-14 rounded-xl grid place-items-center text-display font-bold num ' + (code[i] ? 'bg-fill text-text' : 'bg-fill text-text-4')}>
              {code[i] ?? '·'}
            </span>
          ))}
        </div>
        <div className="mt-4 grid grid-cols-3 gap-2">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', '←'].map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => {
                if (k === 'C') {
                  setCode('')
                  setOrders(null)
                } else if (k === '←') {
                  setCode((c) => c.slice(0, -1))
                  setOrders(null)
                } else press(k)
              }}
              className={'h-14 rounded-xl text-title font-semibold num ' + (k === 'C' || k === '←' ? 'bg-fill text-text-2' : 'bg-surface text-text shadow-[inset_0_0_0_1px_var(--line)]')}
            >
              {k}
            </button>
          ))}
        </div>
      </div>

      {busy && <div className="mt-3 skeleton h-28 rounded-2xl" />}
      {orders && !busy && orders.length === 0 && <p className="mt-6 text-center text-body text-text-3">{code}번 주문이 없어요</p>}
      {orders && !busy && orders.length > 0 && (
        <ul className="mt-3 space-y-2">
          {orders.map((o) => (
            <li key={o.id} className="card p-4" data-testid="pickup-order">
              <div className="flex items-start gap-2">
                <div className="flex-1 min-w-0">
                  <p className="text-headline font-semibold text-text truncate">{o.customer_name}</p>
                  <p className="text-micro text-text-3 num">
                    {o.channel === 'kakao' ? '카톡 · 번호 ' + (o.pickup_code ?? '-') : o.channel === 'kiosk' ? '키오스크' : '웹 주문'} · {ORDER_STATUS[o.status] ?? o.status}
                  </p>
                </div>
                <p className="text-headline font-bold num">{won(o.total_amount)}</p>
              </div>
              <div className="mt-3 rounded-xl bg-fill p-3 space-y-1">
                {o.order_items.map((it) => (
                  <div key={it.id} className="flex justify-between gap-3 text-body text-text">
                    <span className="truncate">{it.product_name}</span>
                    <span className="num shrink-0 font-semibold">{it.quantity}개</span>
                  </div>
                ))}
              </div>
              {(o.kakao_order_lines?.length ?? 0) > 0 && (
                <details className="mt-2">
                  <summary className="h-9 flex items-center text-caption font-semibold text-text-3 cursor-pointer">카톡 원문 보기</summary>
                  <ul className="space-y-1 text-caption text-text-2">
                    {o.kakao_order_lines!.map((l, i) => (
                      <li key={i} className="flex gap-2">
                        <span className="text-text-4 num shrink-0">{l.kakao_messages ? kstHHMM(l.kakao_messages.sent_at) : ''}</span>
                        <span className="flex-1">“{l.kakao_messages?.text ?? '관리자 입력'}”</span>
                        <span className="num shrink-0">{l.product_name} {l.delta > 0 ? '+' : ''}{l.delta}</span>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
              {['pending', 'preparing', 'ready'].includes(o.status) ? (
                <button type="button" onClick={() => complete(o)} className="btn btn-primary mt-3 !h-12">
                  픽업 완료
                </button>
              ) : (
                <p className="mt-3 text-center text-caption text-text-3">{ORDER_STATUS[o.status] ?? o.status}된 주문이에요</p>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

// ───────── 붙여넣기 ─────────
type Preview = {
  room: string | null
  format: string
  skipped: number
  preview: { sender: string; text: string; sent_at: string | null; kind: 'order' | 'review' | 'ignore'; reason: string | null; lines: { name: string; op: string; qty: number }[]; cancel_all: boolean; code: string | null }[]
}

function PasteTab({ date, onDone }: { date: string; onDone: () => void }) {
  const showToast = useAdminToast()
  const [text, setText] = useState('')
  const [preview, setPreview] = useState<Preview | null>(null)
  const [busy, setBusy] = useState(false)
  const sum = useMemo(() => {
    const c = { order: 0, review: 0, ignore: 0 }
    for (const p of preview?.preview ?? []) c[p.kind]++
    return c
  }, [preview])

  async function run(dry: boolean) {
    if (!text.trim() || busy) return
    setBusy(true)
    const r = await adminApi<Preview & { received?: number; summary?: Record<string, number> }>('/api/admin/kakao/paste', { method: 'POST', body: { text, sale_date: date, dry_run: dry } })
    setBusy(false)
    if (!r.ok) return showToast(r.error || '읽지 못했어요', 'error')
    if (dry) {
      setPreview(r.data)
      if (r.data.preview.length === 0) showToast('메시지를 찾지 못했어요. 카톡 대화 형식인지 확인해 주세요', 'error')
      return
    }
    const s = r.data.summary ?? {}
    showToast('주문 ' + (s.ordered ?? 0) + ' · 검수 ' + (s.review ?? 0) + ' · 중복 ' + (s.duplicate ?? 0))
    setText('')
    setPreview(null)
    onDone()
  }

  const opText = (op: string, q: number) => (op === 'remove' ? '취소' : op === 'sub' ? '-' + q : op === 'set' ? '=' + q : '+' + q)

  return (
    <section className="mt-4">
      <p className="text-caption text-text-3 leading-5">
        카톡 대화를 복사하거나 내보낸 파일 내용을 붙여 넣으세요. <b className="font-semibold text-text-2">{shortDate(date)}</b> 상품으로 맞춰요. 이미 들어간 메시지는 다시 넣지 않아요.
      </p>
      <textarea
        value={text}
        onChange={(e) => {
          setText(e.target.value)
          setPreview(null)
        }}
        rows={8}
        className="field mt-3 !h-auto py-3 font-mono text-caption leading-5"
        placeholder={'[콩이맘3857] [오후 3:12] 당근1\n2026년 12월 9일 오후 3:13, 딸기러버 : 딸기 2 1234'}
        aria-label="카톡 대화"
      />
      {!preview ? (
        <button type="button" onClick={() => run(true)} disabled={!text.trim() || busy} className="btn btn-primary mt-3">
          {busy ? '읽는 중…' : '미리보기'}
        </button>
      ) : (
        <>
          <div className="mt-4 grid grid-cols-3 gap-2 text-center">
            {(
              [
                ['주문', sum.order, 'text-accent'],
                ['검수', sum.review, 'text-amber-700'],
                ['대화', sum.ignore, 'text-text-3'],
              ] as const
            ).map(([l, n, tone]) => (
              <div key={l} className="card py-3">
                <p className={'text-title font-bold num ' + tone}>{n}</p>
                <p className="text-micro text-text-3">{l}</p>
              </div>
            ))}
          </div>
          <ul className="mt-3 card divide-y divide-line-soft overflow-hidden max-h-[50dvh] overflow-y-auto">
            {preview.preview.map((p, i) => (
              <li key={i} className="px-4 py-2.5">
                <div className="flex items-center gap-2">
                  <span className="text-micro text-text-3 num w-10 shrink-0">{p.sent_at ? kstHHMM(p.sent_at) : ''}</span>
                  <span className="flex-1 min-w-0 text-caption font-semibold text-text truncate">{p.sender}</span>
                  <span className={'h-6 px-2 rounded-full text-micro leading-6 font-semibold ' + (p.kind === 'order' ? 'bg-accent-soft text-accent' : p.kind === 'review' ? 'bg-amber-50 text-amber-800' : 'bg-fill text-text-3')}>
                    {p.kind === 'order' ? '주문' : p.kind === 'review' ? '검수' : '대화'}
                  </span>
                </div>
                <p className="mt-0.5 pl-12 text-caption text-text-2 whitespace-pre-wrap break-words">{p.text}</p>
                {p.kind === 'order' && (
                  <p className="pl-12 text-micro text-accent num">
                    {p.cancel_all ? '전체 취소' : p.lines.map((l) => l.name + ' ' + opText(l.op, l.qty)).join(' · ')}
                    {p.code ? ' · 번호 ' + p.code : ''}
                  </p>
                )}
                {p.kind === 'review' && <p className="pl-12 text-micro text-amber-800">{p.reason}</p>}
              </li>
            ))}
          </ul>
          <button type="button" onClick={() => run(false)} disabled={busy || preview.preview.length === 0} className="btn btn-primary mt-3" data-testid="paste-commit">
            {busy ? '넣는 중…' : preview.preview.length + '개 메시지 넣기'}
          </button>
          <p className="mt-2 text-center text-micro text-text-3">재고가 바뀌었을 수 있어서 실제 결과는 미리보기와 조금 다를 수 있어요</p>
        </>
      )}
    </section>
  )
}

// ───────── 설정 ─────────
function SettingsTab({ data, onSaved }: { data: Overview; onSaved: () => void }) {
  const showToast = useAdminToast()
  const [managers, setManagers] = useState<string[]>(data.settings.manager_nicknames)
  const [rooms, setRooms] = useState<string[]>(data.settings.room_names)
  const [busy, setBusy] = useState(false)
  const [script, setScript] = useState<string | null>(null)
  const dirty = managers.join('\n') !== data.settings.manager_nicknames.join('\n') || rooms.join('\n') !== data.settings.room_names.join('\n')

  async function save() {
    setBusy(true)
    const r = await adminApi('/api/admin/kakao/settings', { method: 'PUT', body: { manager_nicknames: managers, room_names: rooms } })
    setBusy(false)
    if (!r.ok) return showToast('저장하지 못했어요', 'error')
    showToast('저장했어요')
    onSaved()
  }

  async function copyScript() {
    const res = await fetch('/api/admin/kakao/relay-script', { credentials: 'same-origin', cache: 'no-store' })
    if (!res.ok) return showToast('스크립트를 만들지 못했어요', 'error')
    const t = await res.text()
    setScript(t)
    try {
      await navigator.clipboard.writeText(t)
      showToast('복사했어요. 메신저봇R에 붙여 넣으세요')
    } catch {
      showToast('아래 내용을 길게 눌러 복사해 주세요')
    }
  }

  const r = data.relay
  return (
    <section className="mt-4 space-y-4">
      <div className="card p-5">
        <h2 className="text-headline font-bold text-text">자동 수신 (안드로이드 폰)</h2>
        <dl className="mt-3 space-y-2 text-caption">
          <div className="flex justify-between gap-3">
            <dt className="text-text-3">서버 준비</dt>
            <dd className={r.configured ? 'text-accent font-semibold' : 'text-danger font-semibold'}>{r.configured ? '됨' : '비밀값 없음'}</dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-text-3">마지막 연결</dt>
            <dd className="text-text num" data-testid="relay-last-seen">{r.last_seen_at ? ago(r.last_seen_at) + ' · ' + kstHHMM(r.last_seen_at) : '아직 없음'}</dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-text-3">마지막 메시지</dt>
            <dd className="text-text num">{r.last_message_at ? ago(r.last_message_at) : '아직 없음'}</dd>
          </div>
          {r.info && (
            <div className="flex justify-between gap-3">
              <dt className="text-text-3">폰 정보</dt>
              <dd className="text-text-2 truncate">{r.info}</dd>
            </div>
          )}
        </dl>
        <button type="button" onClick={copyScript} className="btn btn-secondary mt-4 !h-12">
          메신저봇R 스크립트 복사
        </button>
        <p className="mt-2 text-micro text-text-3 leading-4">이 사이트 주소와 비밀값, 받을 방 이름이 들어 있어요. 다른 사람에게 보내지 마세요.</p>
        {script && <textarea readOnly value={script} rows={6} className="field mt-3 !h-auto py-2 font-mono text-micro leading-4" aria-label="릴레이 스크립트" />}
      </div>

      <div className="card p-5 space-y-4">
        <AliasField id="set-rooms" value={rooms} onChange={setRooms} label="받을 방 이름" />
        <p className="-mt-2 text-micro text-text-3 leading-4">비워 두면 폰에 들어온 모든 단체·오픈채팅방 메시지를 받아요. 방 이름을 바꾸면 여기도 바꿔 주세요.</p>
        <AliasField id="set-managers" value={managers} onChange={setManagers} label="매니저 닉네임" />
        <p className="-mt-2 text-micro text-text-3 leading-4">이 닉네임이 쓴 글(공지, 안내)은 주문으로 보지 않아요.</p>
        <button type="button" onClick={save} disabled={!dirty || busy} className="btn btn-primary">
          {busy ? '저장 중…' : '저장'}
        </button>
      </div>
    </section>
  )
}
