'use client'

import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  POS_MAX_QTY,
  cartCount,
  cartTotal,
  channelLabel,
  kstDateTime,
  kstTime,
  methodLabel,
  newPosIdempotencyKey,
  paymentLabel,
  posErrorMessage,
  statusLabel,
  won,
  type PosCartItem,
  type PosMethod,
  type PosOrder,
  type PosProduct,
} from '@/lib/pos'

// 매장 POS (직원 계산) — /pos
// • 관리자 로그인(서명 세션 쿠키)이 있어야 씁니다. 모든 데이터는 /api/pos/* (서버, service_role)로만.
// • 계산: 바코드 스캔(스캐너가 Enter를 보냄) 또는 이름 검색 → 장바구니 → 카드/현금 → 주문 저장(channel 'pos', 결제완료)
// • 예약 픽업: 오늘 찾아갈 주문(웹·카톡·키오스크)을 찾아 결제/픽업 처리
// • 오늘 판매: 오늘 주문 전체와 결제 상태, POS 계산 취소(재고 복구), 영수증 다시 인쇄

type Tab = 'sell' | 'pickup' | 'sales'
type Auth = 'checking' | 'login' | 'ready'
type Toast = { text: string; tone: 'ok' | 'error' | 'info'; key: number }
type PayStep = null | { method: PosMethod; key: string }
type Totals = { paid: number; paid_count: number; card: number; cash: number; pos: number; unpaid_count: number }

type ApiResult<T> = { ok: true; data: T } | { ok: false; status: number; error: string }

async function api<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<ApiResult<T>> {
  let res: Response
  try {
    res = await fetch(path, {
      method: init.method || 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: init.body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    })
  } catch {
    return { ok: false, status: 0, error: 'network_error' }
  }
  let data: unknown = null
  try {
    data = await res.json()
  } catch {
    data = null
  }
  if (!res.ok) return { ok: false, status: res.status, error: (data as { error?: string } | null)?.error || `HTTP ${res.status}` }
  return { ok: true, data: data as T }
}

const QUICK_CASH = [1000, 5000, 10000, 50000]

function Sprout({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M12 21v-9" />
      <path d="M12 12c0-4 3-7 8-7 0 4-3 7-8 7Z" />
      <path d="M12 14c0-3-2.5-5.5-7-5.5 0 3 2.5 5.5 7 5.5Z" />
    </svg>
  )
}
function XIcon() {
  return (
    <svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" aria-hidden>
      <path d="M6 6l12 12M18 6 6 18" />
    </svg>
  )
}
function CheckIcon({ size = 40 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="m5 12.5 4.5 4.5L19 7.5" />
    </svg>
  )
}

function Receipt({ order, preview = false }: { order: PosOrder; preview?: boolean }) {
  const paidAt = order.paid_at || order.created_at
  return (
    <div className={`pos-receipt${preview ? ' is-preview' : ''}`} data-testid={preview ? 'receipt-preview' : 'receipt'}>
      <div className="pos-rc-store">프레시팜</div>
      <div className="pos-rc-sub">매장 영수증</div>
      <hr className="pos-rc-hr" />
      <div className="pos-rc-row">
        <span>주문번호</span>
        <span>{order.order_number}</span>
      </div>
      <div className="pos-rc-row">
        <span>일시</span>
        <span>{kstDateTime(paidAt)} (KST)</span>
      </div>
      <hr className="pos-rc-hr" />
      {order.items.map((i, idx) => (
        <div className="pos-rc-item" key={`${i.product_id}-${idx}`}>
          <div className="pos-rc-item-name">{i.name}</div>
          <div className="pos-rc-row">
            <span>
              {won(i.price)} × {i.quantity}
            </span>
            <span>{won(i.price * i.quantity)}</span>
          </div>
        </div>
      ))}
      <hr className="pos-rc-hr" />
      <div className="pos-rc-row pos-rc-total">
        <span>합계</span>
        <span>{won(order.total_amount)}</span>
      </div>
      <div className="pos-rc-row">
        <span>결제</span>
        <span>
          {order.status === 'cancelled' && order.payment_status === 'refunded'
            ? '환불'
            : order.status === 'cancelled'
              ? '취소'
              : order.payment_status === 'refunded'
              ? '환불'
              : order.payment_status === 'paid'
                ? methodLabel(order.payment_method)
                : '미결제'}
        </span>
      </div>
      {order.memo && /받은 현금/.test(order.memo) ? <div className="pos-rc-sub">{order.memo.replace(/^매장 POS 계산 · /, '')}</div> : null}
      <hr className="pos-rc-hr" />
      <div className="pos-rc-foot">감사합니다. 신선하게 드세요!</div>
    </div>
  )
}

function OrderChip({ o }: { o: PosOrder }) {
  const tone =
    o.status === 'cancelled' || o.payment_status === 'refunded' ? 'is-cancel' : o.payment_status === 'paid' ? 'is-paid' : 'is-unpaid'
  return (
    <span className={`pos-chip ${tone}`} data-testid="pay-chip">
      {paymentLabel(o)}
    </span>
  )
}

export default function PosPage() {
  const [auth, setAuth] = useState<Auth>('checking')
  const [tab, setTab] = useState<Tab>('sell')
  const [toast, setToast] = useState<Toast | null>(null)
  const toastTimer = useRef<number | null>(null)
  const [clock, setClock] = useState('')

  // 계산
  const [products, setProducts] = useState<PosProduct[]>([])
  const [cart, setCart] = useState<PosCartItem[]>([])
  const [scan, setScan] = useState('')
  const [scanError, setScanError] = useState(false)
  const [search, setSearch] = useState('')
  const [flashId, setFlashId] = useState<string | null>(null)
  const [pay, setPay] = useState<PayStep>(null)
  const [cash, setCash] = useState('')
  const [payError, setPayError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [done, setDone] = useState<PosOrder | null>(null)
  const scanRef = useRef<HTMLInputElement>(null)
  const cashRef = useRef<HTMLInputElement>(null)

  // 예약 픽업
  const [query, setQuery] = useState('')
  const [found, setFound] = useState<PosOrder[] | null>(null)
  const [finding, setFinding] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)

  // 오늘 판매
  const [sales, setSales] = useState<PosOrder[] | null>(null)
  const [totals, setTotals] = useState<Totals | null>(null)
  const [confirmCancel, setConfirmCancel] = useState<PosOrder | null>(null)

  // 영수증
  const [receipt, setReceipt] = useState<PosOrder | null>(null)
  const [printNonce, setPrintNonce] = useState(0)

  const total = cartTotal(cart)
  const count = cartCount(cart)
  const cashNum = Number(cash.replace(/\D/g, '')) || 0
  const change = cashNum - total

  const showToast = useCallback((text: string, tone: Toast['tone'] = 'info') => {
    if (toastTimer.current) window.clearTimeout(toastTimer.current)
    setToast({ text, tone, key: Date.now() })
    toastTimer.current = window.setTimeout(() => setToast(null), 3500)
  }, [])

  const handleAuthFail = useCallback((r: { ok: false; status: number }) => {
    if (r.status === 401) setAuth('login')
  }, [])

  const focusScan = useCallback(() => {
    window.requestAnimationFrame(() => scanRef.current?.focus())
  }, [])

  const loadProducts = useCallback(async () => {
    const r = await api<{ products: PosProduct[] }>('/api/pos/products')
    if (!r.ok) {
      handleAuthFail(r)
      return null
    }
    setProducts(r.data.products)
    return r.data.products
  }, [handleAuthFail])

  const loadSales = useCallback(async () => {
    const r = await api<{ orders: PosOrder[]; totals: Totals }>('/api/pos/sales')
    if (!r.ok) {
      handleAuthFail(r)
      showToast(posErrorMessage(r.error), 'error')
      return
    }
    setSales(r.data.orders)
    setTotals(r.data.totals)
  }, [handleAuthFail, showToast])

  // 로그인 확인
  useEffect(() => {
    let alive = true
    void (async () => {
      const r = await api<{ authenticated: boolean }>('/api/admin/session')
      if (!alive) return
      const ok = r.ok && r.data.authenticated
      setAuth(ok ? 'ready' : 'login')
      if (ok) await loadProducts()
    })()
    return () => {
      alive = false
    }
  }, [loadProducts])

  useEffect(() => {
    const tick = () => setClock(kstDateTime(new Date().toISOString()))
    tick()
    const id = window.setInterval(tick, 15000)
    return () => window.clearInterval(id)
  }, [])

  // 영수증 인쇄: 영수증을 그린 다음 프레임에 인쇄 창
  useEffect(() => {
    if (!printNonce) return
    const id = window.setTimeout(() => window.print(), 60)
    return () => window.clearTimeout(id)
  }, [printNonce])

  function printReceipt(o: PosOrder) {
    setReceipt(o)
    setPrintNonce((n) => n + 1)
  }

  // ───────── 계산 ─────────
  function addToCart(p: PosProduct) {
    const existing = cart.find((i) => i.id === p.id)
    const want = (existing?.quantity ?? 0) + 1
    const max = Math.min(p.stock, POS_MAX_QTY)
    if (p.stock <= 0) {
      showToast(`품절된 상품이에요 · ${p.name}`, 'error')
      return false
    }
    if (want > max) {
      showToast(want > POS_MAX_QTY ? `한 번에 ${POS_MAX_QTY}개까지 계산할 수 있어요` : `남은 수량은 ${p.stock}개예요 · ${p.name}`, 'error')
      return false
    }
    setPay(null)
    setCart((c) =>
      existing ? c.map((i) => (i.id === p.id ? { ...i, ...p, quantity: want } : i)) : [{ ...p, quantity: 1 }, ...c]
    )
    setFlashId(p.id)
    window.setTimeout(() => setFlashId((f) => (f === p.id ? null : f)), 1500)
    return true
  }

  async function handleScan(e: FormEvent) {
    e.preventDefault()
    const code = scan.replace(/[\u0000-\u001F\u007F]/g, '').trim()
    setScan('')
    if (!code) return
    let list = products
    let p = list.find((x) => x.barcode === code)
    if (!p) {
      const fresh = await loadProducts()
      if (fresh) list = fresh
      p = list.find((x) => x.barcode === code)
    }
    if (!p) {
      setScanError(true)
      window.setTimeout(() => setScanError(false), 600)
      showToast(`오늘 판매 상품에 없는 바코드예요 · ${code}`, 'error')
      focusScan()
      return
    }
    addToCart(p)
    focusScan()
  }

  function changeQty(id: string, delta: number) {
    const item = cart.find((i) => i.id === id)
    if (!item) return
    const next = item.quantity + delta
    if (next < 1) return
    const max = Math.min(item.stock, POS_MAX_QTY)
    if (next > max) {
      showToast(next > POS_MAX_QTY ? `한 번에 ${POS_MAX_QTY}개까지 계산할 수 있어요` : `남은 수량은 ${item.stock}개예요 · ${item.name}`, 'error')
      return
    }
    setCart((c) => c.map((i) => (i.id === id ? { ...i, quantity: next } : i)))
    focusScan()
  }

  function removeItem(id: string) {
    setCart((c) => c.filter((i) => i.id !== id))
    focusScan()
  }

  function openPay(method: PosMethod) {
    if (cart.length === 0 || submitting) return
    // 결제 시도 키: 결제 창을 열 때 새로 만들고, 같은 창에서 다시 시도하면 같은 키를 씁니다
    setPay({ method, key: newPosIdempotencyKey() })
    setCash('')
    setPayError(null)
    if (method === 'cash') window.setTimeout(() => cashRef.current?.focus(), 50)
  }

  function closePay() {
    if (submitting) return
    setPay(null)
    setPayError(null)
    focusScan()
  }

  async function confirmPay() {
    if (!pay || submitting || cart.length === 0) return
    if (pay.method === 'cash' && cash !== '' && cashNum < total) {
      setPayError('받은 금액이 결제 금액보다 적어요')
      return
    }
    setSubmitting(true)
    setPayError(null)
    const r = await api<{ order: PosOrder; replay: boolean }>('/api/pos/checkout', {
      method: 'POST',
      body: {
        items: cart.map((i) => ({ product_id: i.id, quantity: i.quantity })),
        payment_method: pay.method,
        idempotency_key: pay.key,
        cash_received: pay.method === 'cash' && cash !== '' ? cashNum : null,
      },
    })
    setSubmitting(false)
    if (!r.ok) {
      handleAuthFail(r)
      setPayError(
        r.status === 0
          ? '네트워크 연결이 불안정해요. 같은 결제로 다시 시도해도 주문은 한 번만 저장돼요'
          : posErrorMessage(r.error)
      )
      if (/^out_of_stock|^product_|^not_on_sale/.test(r.error)) void loadProducts()
      return
    }
    setDone(r.data.order)
    setPay(null)
    setCart([])
    setCash('')
    void loadProducts()
  }

  function nextCustomer() {
    setDone(null)
    setReceipt(null)
    focusScan()
  }

  // ───────── 예약 픽업 ─────────
  async function findOrders(e?: FormEvent) {
    e?.preventDefault()
    const q = query.trim()
    if (!q) return
    setFinding(true)
    const r = await api<{ orders: PosOrder[] }>(`/api/pos/orders?q=${encodeURIComponent(q)}`)
    setFinding(false)
    if (!r.ok) {
      handleAuthFail(r)
      setFound(null)
      showToast(posErrorMessage(r.error), 'error')
      return
    }
    setFound(r.data.orders)
  }

  async function settle(o: PosOrder, method: PosMethod | null) {
    if (busyId) return
    setBusyId(o.id)
    const r = await api<{ order: PosOrder }>(`/api/pos/orders/${o.id}/settle`, {
      method: 'POST',
      body: { ...(method ? { payment_method: method } : {}), picked_up: true },
    })
    setBusyId(null)
    if (!r.ok) {
      handleAuthFail(r)
      showToast(posErrorMessage(r.error), 'error')
      return
    }
    setFound((list) => (list ? list.map((x) => (x.id === o.id ? { ...x, ...r.data.order } : x)) : list))
    showToast(method ? `${methodLabel(method)} 결제·픽업 완료 · ${o.order_number}` : `픽업 완료 · ${o.order_number}`, 'ok')
  }

  // ───────── 오늘 판매 ─────────
  async function cancelSale(o: PosOrder) {
    if (busyId) return
    setBusyId(o.id)
    const r = await api<{ order: PosOrder }>(`/api/pos/orders/${o.id}/cancel`, { method: 'POST' })
    setBusyId(null)
    setConfirmCancel(null)
    if (!r.ok) {
      handleAuthFail(r)
      showToast(posErrorMessage(r.error), 'error')
      return
    }
    showToast(`환불했어요 · ${o.order_number} (재고 복구)`, 'ok')
    void loadSales()
    void loadProducts()
  }

  // 검색 결과
  const results = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return products.filter((p) => !p.barcode).slice(0, 24)
    return products.filter((p) => p.name.toLowerCase().includes(q) || (p.barcode ?? '').includes(q)).slice(0, 24)
  }, [products, search])

  // 계산 화면에서는 아무 데나 눌러도 스캔 입력칸으로 (스캐너 입력이 새지 않도록)
  useEffect(() => {
    if (auth !== 'ready' || tab !== 'sell' || pay || done) return
    const onKey = (ev: KeyboardEvent) => {
      const t = ev.target as HTMLElement | null
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return
      if (ev.key.length === 1 && /[0-9A-Za-z]/.test(ev.key)) scanRef.current?.focus()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [auth, tab, pay, done])

  // ───────── 화면 ─────────
  if (auth !== 'ready') {
    return (
      <div className="pos-root">
        <header className="pos-header">
          <span className="pos-brand">
            <span className="pos-logo">
              <Sprout />
            </span>
            프레시팜 <span className="pos-badge">POS</span>
          </span>
        </header>
        {auth === 'checking' ? <div className="pos-login" /> : <LoginForm
            onDone={() => {
              setAuth('ready')
              void loadProducts()
            }}
          />}
      </div>
    )
  }

  return (
    <div className="pos-root">
      <header className="pos-header">
        <span className="pos-brand">
          <span className="pos-logo">
            <Sprout />
          </span>
          프레시팜 <span className="pos-badge">POS</span>
        </span>
        <nav className="pos-tabs" role="tablist" aria-label="POS 메뉴">
          {(
            [
              ['sell', '계산'],
              ['pickup', '예약 픽업'],
              ['sales', '오늘 판매'],
            ] as [Tab, string][]
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              className="pos-tab"
              onClick={() => {
                setTab(id)
                if (id === 'sell') focusScan()
                if (id === 'sales') void loadSales()
              }}
            >
              {label}
            </button>
          ))}
        </nav>
        <div className="pos-header-right">
          <span className="pos-num" data-testid="pos-clock">
            {clock}
          </span>
          <a className="pos-link-btn" href="/admin" style={{ display: 'inline-flex', alignItems: 'center' }}>
            관리자
          </a>
        </div>
      </header>

      {tab === 'sell' && done ? (
        <div className="pos-done">
          <div className="pos-done-card">
            <div className="pos-done-check">
              <CheckIcon />
            </div>
            <h2>결제 완료</h2>
            <div className="pos-card pos-done-info" data-testid="done-info">
              <div>
                <span>주문번호</span>
                <strong data-testid="done-order-number">{done.order_number}</strong>
              </div>
              <div>
                <span>결제 금액</span>
                <strong className="pos-num" data-testid="done-total">
                  {won(done.total_amount)}
                </strong>
              </div>
              <div>
                <span>결제 수단</span>
                <strong>{methodLabel(done.payment_method)}</strong>
              </div>
              {done.memo && /거스름돈/.test(done.memo) ? (
                <div>
                  <span>거스름돈</span>
                  <strong className="pos-num" data-testid="done-change">
                    {(/거스름돈 (\d+)원/.exec(done.memo)?.[1] ?? '0').replace(/\B(?=(\d{3})+(?!\d))/g, ',')}원
                  </strong>
                </div>
              ) : null}
            </div>
            <div className="pos-pay-grid">
              <button type="button" className="pos-btn pos-btn-outline pos-btn-xl" onClick={() => printReceipt(done)}>
                영수증 인쇄
              </button>
              <button type="button" className="pos-btn pos-btn-primary pos-btn-xl" onClick={nextCustomer} autoFocus>
                다음 계산
              </button>
            </div>
          </div>
        </div>
      ) : tab === 'sell' ? (
        <main className="pos-main">
          <section className="pos-left">
            <div className="pos-row" style={{ alignItems: 'flex-end' }}>
              <form onSubmit={handleScan} style={{ flex: 1.2 }}>
                <label className="pos-scan-label" htmlFor="pos-scan">
                  바코드 스캔
                </label>
                <input
                  id="pos-scan"
                  ref={scanRef}
                  className={`pos-input pos-num${scanError ? ' is-error' : ''}`}
                  value={scan}
                  onChange={(e) => setScan(e.target.value)}
                  placeholder="스캐너로 찍거나 숫자 입력 후 Enter"
                  autoComplete="off"
                  inputMode="numeric"
                  autoFocus
                />
              </form>
              <div style={{ flex: 1 }}>
                <label className="pos-scan-label" htmlFor="pos-search">
                  상품 이름 검색
                </label>
                <input
                  id="pos-search"
                  className="pos-input"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="바코드 없는 상품은 이름으로"
                  autoComplete="off"
                />
              </div>
            </div>
            {results.length > 0 ? (
              <div className="pos-search-results" data-testid="search-results">
                {results.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    className="pos-product-btn"
                    disabled={p.stock <= 0}
                    onClick={() => {
                      if (addToCart(p)) setSearch('')
                      focusScan()
                    }}
                  >
                    <span className="pos-product-name">{p.name}</span>
                    <span className="pos-product-meta pos-num">
                      {won(p.price)} · {p.stock <= 0 ? '품절' : `재고 ${p.stock}`}
                    </span>
                  </button>
                ))}
              </div>
            ) : search.trim() ? (
              <p className="pos-hint">검색 결과가 없어요</p>
            ) : null}
            <div className="pos-card pos-cart" data-testid="pos-cart">
              <div className="pos-cart-head">
                <span>담은 상품 {cart.length}종</span>
                {cart.length > 0 ? (
                  <button
                    type="button"
                    className="pos-btn pos-btn-secondary pos-btn-sm"
                    onClick={() => {
                      setCart([])
                      focusScan()
                    }}
                  >
                    전체 비우기
                  </button>
                ) : null}
              </div>
              {cart.length === 0 ? (
                <div className="pos-cart-empty">
                  상품 바코드를 스캔하거나
                  <br />
                  이름으로 검색해서 담아 주세요
                </div>
              ) : (
                cart.map((i) => {
                  const max = Math.min(i.stock, POS_MAX_QTY)
                  return (
                    <div key={i.id} className={`pos-cart-row${flashId === i.id ? ' is-flash' : ''}`} data-testid="cart-row">
                      <div style={{ minWidth: 0 }}>
                        <div className="pos-cart-name">{i.name}</div>
                        <div className="pos-cart-unit pos-num">개당 {won(i.price)}</div>
                      </div>
                      <div className="pos-qty">
                        <button
                          type="button"
                          className="pos-qty-btn"
                          aria-label={`${i.name} 수량 줄이기`}
                          disabled={i.quantity <= 1}
                          onClick={() => changeQty(i.id, -1)}
                        >
                          −
                        </button>
                        <span className="pos-qty-val pos-num" data-testid="cart-qty">
                          {i.quantity}
                        </span>
                        <button
                          type="button"
                          className="pos-qty-btn"
                          aria-label={`${i.name} 수량 늘리기`}
                          aria-disabled={i.quantity >= max}
                          style={i.quantity >= max ? { opacity: 0.35 } : undefined}
                          onClick={() => changeQty(i.id, 1)}
                        >
                          +
                        </button>
                      </div>
                      <div className="pos-line-total pos-num">{won(i.price * i.quantity)}</div>
                      <button type="button" className="pos-remove" aria-label={`${i.name} 빼기`} onClick={() => removeItem(i.id)}>
                        <XIcon />
                      </button>
                    </div>
                  )
                })
              )}
            </div>
          </section>
          <aside className="pos-right">
            <div className="pos-total-box">
              <div className="pos-total-label">합계 · {count}개</div>
              <div className="pos-total pos-num" data-testid="pos-total">
                {won(total)}
              </div>
            </div>
            <p className="pos-hint">카드는 카드 단말기에서 먼저 결제한 뒤, 여기서 결과만 기록해요.</p>
            <div className="pos-spacer" />
            <div className="pos-pay-grid">
              <button type="button" className="pos-btn pos-btn-primary pos-btn-xl" disabled={cart.length === 0} onClick={() => openPay('card')}>
                카드
              </button>
              <button type="button" className="pos-btn pos-btn-primary pos-btn-xl" disabled={cart.length === 0} onClick={() => openPay('cash')}>
                현금
              </button>
            </div>
          </aside>
        </main>
      ) : tab === 'pickup' ? (
        <div className="pos-page">
          <form className="pos-row" onSubmit={findOrders}>
            <input
              className="pos-input pos-num"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="전화번호(전체 또는 끝 4자리) · 픽업 번호 · 주문번호"
              autoComplete="off"
              aria-label="예약 주문 찾기"
              autoFocus
            />
            <button type="submit" className="pos-btn pos-btn-primary" disabled={finding || !query.trim()} style={{ minWidth: 120 }}>
              {finding ? <span className="pos-spin" /> : '찾기'}
            </button>
          </form>
          <p className="pos-hint">오늘 찾아가는 주문(웹·카톡·키오스크)만 보여요. 키오스크 주문은 주문번호로 찾아 주세요.</p>
          {found && found.length === 0 ? <div className="pos-card pos-cart-empty">찾은 주문이 없어요</div> : null}
          {(found ?? []).map((o) => (
            <div key={o.id} className="pos-card pos-order" data-testid="found-order">
              <div className="pos-order-top">
                <span className="pos-order-no">{o.order_number}</span>
                <span className="pos-chip">{channelLabel(o.channel)}</span>
                <OrderChip o={o} />
                <span className="pos-chip" data-testid="status-chip">
                  {statusLabel(o.status)}
                </span>
                <span className="pos-hint" style={{ marginLeft: 'auto' }}>
                  {o.customer_name}
                  {o.pickup_code ? ` · 픽업 번호 ${o.pickup_code}` : ''}
                  {o.pickup_time ? ` · ${o.pickup_time}` : ''}
                </span>
              </div>
              <div className="pos-order-items">
                {o.items.map((i, idx) => (
                  <div key={idx}>
                    <span>
                      {i.name} × {i.quantity}
                    </span>
                    <span className="pos-num">{won(i.price * i.quantity)}</span>
                  </div>
                ))}
              </div>
              <div className="pos-order-foot">
                <span className="pos-order-total pos-num">{won(o.total_amount)}</span>
                {o.status === 'completed' ? (
                  <span className="pos-hint">픽업 완료됐어요</span>
                ) : o.payment_status === 'paid' ? (
                  <button type="button" className="pos-btn pos-btn-primary" disabled={busyId === o.id} onClick={() => void settle(o, null)}>
                    결제됨 · 픽업 완료
                  </button>
                ) : (
                  <>
                    <button type="button" className="pos-btn pos-btn-outline" disabled={busyId === o.id} onClick={() => void settle(o, 'card')}>
                      카드 결제·픽업
                    </button>
                    <button type="button" className="pos-btn pos-btn-primary" disabled={busyId === o.id} onClick={() => void settle(o, 'cash')}>
                      현금 결제·픽업
                    </button>
                  </>
                )}
                {o.payment_status === 'paid' ? (
                  <button type="button" className="pos-btn pos-btn-secondary pos-btn-sm" onClick={() => printReceipt(o)}>
                    영수증
                  </button>
                ) : null}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="pos-page">
          <div className="pos-row">
            <h2 style={{ margin: 0, fontSize: 22, fontWeight: 800 }}>오늘 판매</h2>
            <button type="button" className="pos-btn pos-btn-secondary pos-btn-sm" style={{ marginLeft: 'auto' }} onClick={() => void loadSales()}>
              새로고침
            </button>
          </div>
          {totals ? (
            <div className="pos-stats" data-testid="sales-stats">
              <div className="pos-card pos-stat">
                <span>결제 완료 ({totals.paid_count}건)</span>
                <strong className="pos-num">{won(totals.paid)}</strong>
              </div>
              <div className="pos-card pos-stat">
                <span>카드</span>
                <strong className="pos-num">{won(totals.card)}</strong>
              </div>
              <div className="pos-card pos-stat">
                <span>현금</span>
                <strong className="pos-num">{won(totals.cash)}</strong>
              </div>
              <div className="pos-card pos-stat">
                <span>미결제</span>
                <strong className="pos-num">{totals.unpaid_count}건</strong>
              </div>
            </div>
          ) : null}
          <div className="pos-card" style={{ overflow: 'auto' }}>
            <table className="pos-table" data-testid="sales-table">
              <thead>
                <tr>
                  <th>시각</th>
                  <th>주문번호</th>
                  <th>채널</th>
                  <th>상품</th>
                  <th style={{ textAlign: 'right' }}>금액</th>
                  <th>결제</th>
                  <th>상태</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {(sales ?? []).length === 0 ? (
                  <tr>
                    <td colSpan={8} className="pos-cart-empty">
                      {sales ? '오늘 주문이 아직 없어요' : '불러오는 중…'}
                    </td>
                  </tr>
                ) : (
                  (sales ?? []).map((o) => (
                    <tr key={o.id} className={o.status === 'cancelled' ? 'is-cancelled' : undefined} data-testid="sales-row" data-order={o.order_number}>
                      <td className="pos-num">{kstTime(o.created_at)}</td>
                      <td className="pos-num">{o.order_number}</td>
                      <td>{channelLabel(o.channel)}</td>
                      <td className="pos-items-cell">{o.items.map((i) => `${i.name}×${i.quantity}`).join(', ')}</td>
                      <td className="pos-num" style={{ textAlign: 'right', fontWeight: 700 }}>
                        {won(o.total_amount)}
                      </td>
                      <td>
                        <OrderChip o={o} />
                      </td>
                      <td>{statusLabel(o.status)}</td>
                      <td style={{ whiteSpace: 'nowrap', textAlign: 'right' }}>
                        <button type="button" className="pos-btn pos-btn-secondary pos-btn-sm" onClick={() => printReceipt(o)}>
                          영수증
                        </button>{' '}
                        {o.channel === 'pos' && o.status !== 'cancelled' ? (
                          <button
                            type="button"
                            className="pos-btn pos-btn-danger pos-btn-sm"
                            disabled={busyId === o.id}
                            onClick={() => setConfirmCancel(o)}
                          >
                            환불
                          </button>
                        ) : null}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {pay ? (
        <div className="pos-scrim">
          <div className="pos-dialog" role="dialog" aria-modal="true" aria-labelledby="pos-pay-title">
            <h2 id="pos-pay-title">{pay.method === 'card' ? '카드 결제' : '현금 결제'}</h2>
            <div className="pos-dialog-amount">
              <span>결제할 금액 · {count}개</span>
              <strong className="pos-num">{won(total)}</strong>
            </div>
            {pay.method === 'card' ? (
              <p className="pos-hint" style={{ fontSize: 17 }}>
                카드 단말기에서 {won(total)} 결제가 승인된 뒤 <b>결제 완료</b>를 눌러 주세요.
              </p>
            ) : (
              <>
                <label className="pos-scan-label" htmlFor="pos-cash">
                  받은 금액
                </label>
                <input
                  id="pos-cash"
                  ref={cashRef}
                  className="pos-input pos-num"
                  inputMode="numeric"
                  value={cash ? Number(cash).toLocaleString('ko-KR') : ''}
                  onChange={(e) => {
                    setCash(e.target.value.replace(/\D/g, '').slice(0, 9))
                    setPayError(null)
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void confirmPay()
                  }}
                  placeholder="받은 금액 (비우면 금액만큼 받은 것으로)"
                />
                <div className="pos-quick">
                  <button type="button" className="pos-btn pos-btn-outline pos-btn-sm" onClick={() => setCash(String(total))}>
                    딱 맞게
                  </button>
                  {QUICK_CASH.map((v) => (
                    <button key={v} type="button" className="pos-btn pos-btn-outline pos-btn-sm" onClick={() => setCash(String(cashNum + v))}>
                      +{v.toLocaleString('ko-KR')}
                    </button>
                  ))}
                  <button type="button" className="pos-btn pos-btn-secondary pos-btn-sm" onClick={() => setCash('')}>
                    지우기
                  </button>
                </div>
                {cash !== '' ? (
                  <div className={`pos-change${change < 0 ? ' is-short' : ''}`} data-testid="pos-change">
                    <span>{change < 0 ? '부족한 금액' : '거스름돈'}</span>
                    <strong className="pos-num">{won(Math.abs(change))}</strong>
                  </div>
                ) : null}
              </>
            )}
            {payError ? (
              <div className="pos-alert" role="alert">
                {payError}
              </div>
            ) : null}
            <div className="pos-dialog-btns">
              <button type="button" className="pos-btn pos-btn-secondary pos-btn-xl" onClick={closePay} disabled={submitting}>
                취소
              </button>
              <button
                type="button"
                className="pos-btn pos-btn-primary pos-btn-xl"
                onClick={() => void confirmPay()}
                disabled={submitting || (pay.method === 'cash' && cash !== '' && change < 0)}
              >
                {submitting ? <span className="pos-spin" /> : null}
                {submitting ? '저장 중' : pay.method === 'card' ? '결제 완료' : '현금 받음'}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {confirmCancel ? (
        <div className="pos-scrim">
          <div className="pos-dialog" role="dialog" aria-modal="true" aria-labelledby="pos-cancel-title">
            <h2 id="pos-cancel-title">계산을 환불할까요?</h2>
            <div className="pos-dialog-amount">
              <span>
                {confirmCancel.order_number} · {methodLabel(confirmCancel.payment_method)}
              </span>
              <strong className="pos-num">{won(confirmCancel.total_amount)}</strong>
            </div>
            <p className="pos-hint" style={{ fontSize: 16 }}>
              주문이 취소되고 재고가 다시 늘어나요. 카드 결제는 카드 단말기에서 따로 승인 취소해 주세요. 현금은 돌려드려 주세요.
            </p>
            <div className="pos-dialog-btns">
              <button type="button" className="pos-btn pos-btn-secondary pos-btn-xl" onClick={() => setConfirmCancel(null)} disabled={busyId !== null}>
                닫기
              </button>
              <button type="button" className="pos-btn pos-btn-primary pos-btn-xl" style={{ background: 'var(--pos-danger)' }} onClick={() => void cancelSale(confirmCancel)} disabled={busyId !== null}>
                환불 처리
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {toast ? (
        <div key={toast.key} className={`pos-toast${toast.tone === 'ok' ? ' is-ok' : toast.tone === 'error' ? ' is-error' : ''}`} role="status" data-testid="pos-toast" onClick={() => setToast(null)}>
          {toast.text}
        </div>
      ) : null}

      {receipt ? <Receipt order={receipt} /> : null}
    </div>
  )
}

function LoginForm({ onDone }: { onDone: () => void }) {
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (busy || !password) return
    setBusy(true)
    setError('')
    let res: Response | null = null
    try {
      res = await fetch('/api/admin/login', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      })
    } catch {
      res = null
    }
    setBusy(false)
    setPassword('')
    if (res?.ok) {
      onDone()
      return
    }
    if (res?.status === 429) setError('여러 번 틀려서 잠시 잠겼어요. 잠시 뒤에 다시 시도해 주세요')
    else if (res?.status === 401) setError('비밀번호가 맞지 않아요')
    else setError('로그인하지 못했어요. 잠시 후 다시 시도해 주세요')
  }

  return (
    <div className="pos-login">
      <form className="pos-card" onSubmit={submit}>
        <h1>직원 로그인</h1>
        <p className="pos-hint">관리자 비밀번호로 로그인하면 POS를 쓸 수 있어요.</p>
        <input
          type="password"
          className="pos-input"
          aria-label="관리자 비밀번호"
          autoComplete="current-password"
          value={password}
          onChange={(e) => {
            setPassword(e.target.value)
            setError('')
          }}
          autoFocus
        />
        {error ? (
          <div className="pos-alert" role="alert">
            {error}
          </div>
        ) : null}
        <button type="submit" className="pos-btn pos-btn-primary pos-btn-xl" disabled={busy || !password}>
          {busy ? <span className="pos-spin" /> : '로그인'}
        </button>
      </form>
    </div>
  )
}
