'use client'

import { FormEvent, PointerEvent, useCallback, useEffect, useRef, useState } from 'react'
import { lookupProductByBarcode } from '@/lib/barcode-lookup'
import { placeKioskOrder } from '@/lib/kiosk-order'
import { todayKST } from '@/lib/kst'
import { ProductImage } from '@/components/ProductImage'
import {
  KIOSK_MESSAGES,
  addProductToKioskCart,
  changeKioskQuantity,
  formatWon,
  kioskCount,
  kioskTotal,
  lookupErrorToast,
  maxQuantityFor,
  outOfStockMessage,
  removeKioskItem,
  validateKioskCart,
  type KioskCartItem,
  type KioskToast,
} from '@/lib/kiosk'

const RESET_AFTER_MS = 8000
const RESET_SECONDS = RESET_AFTER_MS / 1000
const FLASH_MS = 1800
const TOAST_MS = 4000
const SHAKE_MS = 400

type Phase = 'scan' | 'pay' | 'done'

// ─── 디자인 스펙 클래스 (프레시팜 디자인 봇 kiosk-mockup/SPEC.md 부록 A) ───
const C = {
  root: 'flex h-dvh flex-col overflow-hidden bg-bg text-text touch-manipulation select-none',
  header: 'flex h-20 shrink-0 items-center justify-between border-b border-line-soft bg-surface px-8',
  logoWrap: 'inline-flex items-center gap-3',
  logoMark: 'grid size-10 place-items-center rounded-[11px] bg-accent',
  logoText: 'text-[28px] font-bold leading-none tracking-[-0.04em]',
  headerMode: 'text-xl font-semibold leading-6 text-accent',
  headerDate: 'text-lg leading-6 text-text-3 tabular-nums',
  body: 'flex min-h-0 flex-1 flex-col lg:flex-row',
  main: 'relative flex min-h-0 flex-1 flex-col px-8 pt-6 lg:pr-6',
  form: 'flex shrink-0 gap-3',
  inputWrap: 'relative min-w-0 flex-1',
  inputIcon: 'pointer-events-none absolute left-5 top-1/2 size-8 -translate-y-1/2 text-accent',
  input:
    'h-[72px] w-full select-text rounded-[20px] border-2 border-line bg-surface pl-[68px] pr-5 text-[30px] font-semibold tabular-nums tracking-widest text-text outline-none transition placeholder:text-[22px] placeholder:font-medium placeholder:tracking-normal placeholder:text-text-3 focus:border-accent focus:ring-4 focus:ring-accent/15 disabled:bg-fill',
  inputError: 'border-danger focus:border-danger focus:ring-danger/15 animate-kiosk-shake motion-reduce:animate-none',
  confirmBtn:
    'h-[72px] w-[120px] shrink-0 rounded-[20px] bg-accent text-[26px] font-semibold text-white transition active:scale-[0.97] active:bg-accent-press disabled:bg-fill-strong disabled:text-text-3',
  hero: 'mt-5 mb-6 flex min-h-0 flex-1 flex-col items-center justify-center rounded-[28px] bg-surface px-8 py-10 text-center ring-1 ring-line-soft',
  heroIconWrap: 'relative grid size-44 place-items-center rounded-full bg-accent-soft text-accent lg:size-32',
  heroIcon: 'size-24 lg:size-16',
  heroScanLine: 'absolute inset-x-10 top-1/2 h-0.5 rounded-full bg-accent animate-kiosk-scan motion-reduce:animate-none',
  heroTitle: 'mt-10 text-[44px] font-bold leading-[1.2] tracking-[-0.03em] lg:mt-6 lg:text-[36px]',
  heroSub: 'mt-3 text-2xl leading-8 text-text-2 lg:text-[22px]',
  steps: 'mt-14 grid w-full max-w-[600px] grid-cols-3 gap-4 border-t border-line-soft pt-8 lg:mt-8 lg:pt-6',
  step: 'flex flex-col items-center gap-3 text-xl font-medium leading-7 text-text-2',
  stepNum: 'grid size-10 shrink-0 place-items-center rounded-full text-xl font-bold tabular-nums',
  stepNumTodo: 'bg-fill text-text-2',
  stepNumActive: 'bg-accent text-white',
  stepNumDone: 'bg-accent-soft text-accent',
  stepActiveText: '!font-semibold !text-text',
  rail: 'hidden lg:mb-auto lg:block',
  railStep: 'flex items-center gap-4 py-3 text-[22px] font-medium leading-7 text-text-2',
  listHead: 'mb-3 mt-6 flex shrink-0 items-baseline justify-between',
  listTitle: 'text-2xl font-bold tracking-[-0.02em]',
  listCount: 'text-xl text-text-2 tabular-nums',
  list: '-mx-1 flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-1 pb-6 pt-1',
  row: 'flex shrink-0 gap-5 rounded-[20px] bg-surface p-4 ring-1 ring-line-soft transition-[background-color,box-shadow] duration-500 animate-kiosk-in motion-reduce:animate-none',
  rowNew: '!bg-accent-soft !ring-2 !ring-accent',
  thumbWrap: 'relative size-[104px] shrink-0',
  thumb: 'size-full rounded-[14px] bg-fill object-cover',
  thumbCheck: 'absolute -right-2 -top-2 grid size-8 place-items-center rounded-full bg-accent text-white ring-4 ring-bg',
  rowBody: 'flex min-w-0 flex-1 flex-col justify-between',
  rowTop: 'flex items-start justify-between gap-3',
  name: 'line-clamp-1 text-[26px] font-semibold leading-8 tracking-[-0.02em]',
  del: '-mr-2 -mt-2 inline-flex h-14 shrink-0 items-center gap-1.5 rounded-[14px] px-4 text-xl font-medium text-text-2 transition active:bg-danger-soft active:text-danger',
  rowBottom: 'flex items-end justify-between gap-4',
  stepper: 'inline-flex items-center rounded-[16px] bg-fill p-1',
  stepBtn:
    'grid size-14 place-items-center rounded-[12px] bg-surface text-text shadow-[0_1px_2px_rgba(25,31,40,0.08)] transition active:scale-95 active:bg-fill-strong disabled:text-text-4 disabled:shadow-none',
  stepBtnPlus: 'text-accent',
  stepBtnMaxed: '!text-text-4 !shadow-none',
  qty: 'w-14 text-center text-[28px] font-bold tabular-nums',
  priceCol: 'text-right',
  unit: 'text-lg leading-6 text-text-2 tabular-nums',
  lineTotal: 'text-[32px] font-bold leading-9 tracking-[-0.02em] tabular-nums',
  footer:
    'shrink-0 border-t border-line-soft bg-surface px-8 pb-8 pt-5 lg:flex lg:w-[360px] lg:flex-col lg:border-l lg:border-t-0 lg:px-6 lg:pt-8',
  footerIn: 'flex items-center justify-between gap-6 lg:flex-col lg:items-stretch',
  sumLabel: 'text-xl leading-7 text-text-2 tabular-nums',
  sumAmount: 'text-[48px] font-bold leading-[1.15] tracking-[-0.03em] tabular-nums lg:text-[44px]',
  pay: 'h-20 min-w-[300px] rounded-[20px] bg-accent px-10 text-[28px] font-bold text-white transition active:scale-[0.98] active:bg-accent-press disabled:bg-fill-strong disabled:text-text-3 lg:w-full lg:min-w-0',
  scrim: 'fixed inset-0 z-50 flex items-center justify-center bg-dark/60 p-6',
  dialog:
    'max-h-[92dvh] w-full max-w-[640px] overflow-y-auto rounded-[28px] bg-surface p-8 shadow-[var(--shadow-float)] outline-none animate-kiosk-pop motion-reduce:animate-none',
  dEyebrow: 'text-xl font-semibold text-accent',
  dTitle: 'mt-1 text-[36px] font-bold leading-[1.25] tracking-[-0.03em]',
  dGuide: 'mt-5 space-y-3 rounded-[16px] bg-fill px-5 py-4 text-xl leading-7 text-text-2',
  dGuideRow: 'flex items-start gap-3',
  dGuideIcon: 'mt-0.5 size-6 shrink-0 text-accent',
  dList: 'mt-5 max-h-[240px] space-y-1 overflow-y-auto',
  dItem: 'flex items-center justify-between gap-4 py-2 text-[22px] leading-8',
  dItemName: 'min-w-0 truncate',
  dItemQty: 'ml-1 text-text-3 tabular-nums',
  dItemPrice: 'shrink-0 font-semibold tabular-nums',
  dTotal: 'mt-4 flex items-end justify-between border-t border-line-soft pt-5',
  dTotalLabel: 'text-xl text-text-2',
  dTotalAmount: 'text-[44px] font-bold leading-none tracking-[-0.03em] text-accent tabular-nums',
  dBtns: 'mt-6 grid grid-cols-[1fr_1.4fr] gap-3',
  btnSecondary:
    'h-[72px] rounded-[20px] bg-surface text-[26px] font-semibold text-text shadow-[inset_0_0_0_1px_var(--line)] transition active:scale-[0.98] active:bg-fill disabled:text-text-4',
  btnPrimary:
    'inline-flex h-[72px] items-center justify-center gap-3 rounded-[20px] bg-accent text-[26px] font-bold text-white transition active:scale-[0.98] active:bg-accent-press disabled:bg-fill-strong disabled:text-text-3',
  spinner: 'size-7 animate-kiosk-spin motion-reduce:animate-none',
  doneBody: 'flex flex-1 flex-col items-center justify-center px-8 pb-10',
  doneCheck: 'grid size-[120px] place-items-center rounded-full bg-accent text-white lg:size-20',
  doneTitle: 'mt-8 text-[40px] font-bold leading-[1.2] tracking-[-0.03em] lg:mt-5 lg:text-[32px]',
  doneCard: 'mt-8 w-full max-w-[620px] rounded-[28px] bg-surface p-10 text-center ring-1 ring-line-soft lg:mt-5 lg:p-7',
  doneLabel: 'text-2xl leading-8 text-text-3',
  doneNumber: 'mt-2 font-bold leading-none tracking-[-0.03em] tabular-nums',
  doneNumberSize: 'text-[84px] lg:text-[68px]',
  doneNumberSizeLong: 'text-[72px] lg:text-[64px]',
  doneRule: 'my-8 h-px bg-line-soft lg:my-5',
  doneAmountRow: 'flex items-end justify-between',
  doneAmount: 'text-[48px] font-bold leading-none tracking-[-0.03em] text-accent tabular-nums lg:text-[40px]',
  doneGuide: 'mt-8 flex items-center gap-3 text-[26px] font-semibold leading-8 tracking-[-0.02em] lg:mt-5',
  doneGuideIcon: 'size-8 text-accent',
  countWrap: 'mt-10 w-full max-w-[620px] lg:mt-6',
  countText: 'text-center text-xl text-text-2',
  countNum: 'font-bold tabular-nums text-text',
  countTrack: 'mt-3 h-1.5 overflow-hidden rounded-full bg-fill-strong',
  countFill: 'h-full rounded-full bg-accent animate-kiosk-countdown motion-reduce:animate-none',
  nextBtn:
    'mt-5 h-[72px] w-full rounded-[20px] bg-accent text-[28px] font-bold text-white transition active:scale-[0.98] active:bg-accent-press',
  toast:
    'absolute inset-x-8 top-[108px] z-30 flex items-center gap-4 rounded-[20px] bg-dark px-6 py-5 text-left text-white shadow-[var(--shadow-float)] animate-kiosk-toast motion-reduce:animate-none lg:right-6',
  toastIcon: 'grid size-12 shrink-0 place-items-center rounded-full bg-danger text-white',
  toastTitle: 'text-[26px] font-semibold leading-8 tracking-[-0.02em]',
  toastSub: 'text-xl leading-7 text-white/70',
  errIcon: 'grid size-[72px] place-items-center rounded-full bg-danger-soft text-danger',
  errTitle: 'mt-5 text-[34px] font-bold leading-[1.25] tracking-[-0.03em]',
  errBody: 'mt-3 text-[22px] leading-8 text-text-2',
  errBox: 'mt-4 flex items-center justify-between rounded-[16px] bg-fill px-5 py-4 text-xl text-text-2',
  inlineErr: 'mt-4 rounded-[16px] bg-danger-soft px-5 py-4 text-xl font-semibold leading-7 text-danger',
}

// ─── 키오스크 전용 선 아이콘 (스펙 build.mjs의 경로 그대로) ───
type IconProps = { className?: string; strokeWidth?: number }
function Svg({ className = 'size-6', strokeWidth = 1.9, children }: IconProps & { children: React.ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  )
}
const SproutIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M12 19v-7M12 12.5c0-3.4-2.4-5.3-6-5 0 3.4 2.4 5.3 6 5zM12 12.5c0-3.4 2.4-5.3 6-5 0 3.4-2.4 5.3-6 5z" />
  </Svg>
)
const BarcodeIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4 5v14M8 5v14M12 5v14M15 5v14M20 5v14" />
  </Svg>
)
const ScanIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2" />
    <path d="M8 8v8M11.5 8v8M15 8v8M17 8v8" strokeWidth={1.5} />
  </Svg>
)
const MinusIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M6 12h12" />
  </Svg>
)
const PlusIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M12 6v12M6 12h12" />
  </Svg>
)
const TrashIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" />
  </Svg>
)
const CheckIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </Svg>
)
const AlertIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M12 7v6.5M12 17.2v.1" />
    <circle cx="12" cy="12" r="9.5" />
  </Svg>
)
const BanIcon = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="9.5" />
    <path d="M5.3 5.3l13.4 13.4" />
  </Svg>
)
const WifiOffIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M2.5 9a14 14 0 0 1 19 0M6 12.8a9 9 0 0 1 12 0M9.2 16.4a4.5 4.5 0 0 1 5.6 0" />
    <path d="M12 19.6v.1" />
    <path d="M4 4l16 16" />
  </Svg>
)
const CardIcon = (p: IconProps) => (
  <Svg {...p}>
    <rect x="3" y="5" width="18" height="14" rx="2.5" />
    <path d="M3 10h18" />
  </Svg>
)
const StoreIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4 9l1.5-5h13L20 9M4 9v10a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1V9M4 9c0 1.7 1.3 3 3 3s3-1.3 3-3c0 1.7 1.3 3 3 3s3-1.3 3-3c0 1.7 1.3 3 3 3" />
  </Svg>
)
const RefreshIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7" />
  </Svg>
)
const SpinnerIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M12 3a9 9 0 1 0 9 9" />
  </Svg>
)

const STEPS = ['상품 스캔', '현장결제 누르기', '카운터에서 결제'] as const

function StepNum({ index, current }: { index: number; current: number }) {
  const state = index < current ? 'done' : index === current ? 'active' : 'todo'
  const tone = state === 'done' ? C.stepNumDone : state === 'active' ? C.stepNumActive : C.stepNumTodo
  return (
    <span className={`${C.stepNum} ${tone}`}>
      {state === 'done' ? <CheckIcon className="size-5" strokeWidth={3} /> : index + 1}
    </span>
  )
}

// 마우스로 버튼을 눌러도 바코드 입력칸 포커스를 뺏기지 않게 (스캐너 입력 유지)
function keepInputFocus(event: PointerEvent<HTMLButtonElement>) {
  if (event.pointerType === 'mouse') event.preventDefault()
}

function todayLabel() {
  const [, m, d] = todayKST().split('-').map(Number)
  return `${m}월 ${d}일`
}

export default function KioskPage() {
  const inputRef = useRef<HTMLInputElement>(null)
  const dialogRef = useRef<HTMLDivElement>(null)
  const phaseRef = useRef<Phase>('scan')
  const scanningRef = useRef(false)
  const flashTimer = useRef<number | null>(null)
  const toastTimer = useRef<number | null>(null)
  const shakeTimer = useRef<number | null>(null)

  const [phase, setPhase] = useState<Phase>('scan')
  const [barcode, setBarcode] = useState('')
  const [cart, setCart] = useState<KioskCartItem[]>([])
  const [toast, setToast] = useState<(KioskToast & { key: number }) | null>(null)
  const [errorShake, setErrorShake] = useState(false)
  const [flashId, setFlashId] = useState<string | null>(null)
  const [scanning, setScanning] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [payError, setPayError] = useState<string | null>(null)
  const [failOpen, setFailOpen] = useState(false)
  const [orderNumber, setOrderNumber] = useState<string | null>(null)
  const [paidTotal, setPaidTotal] = useState(0)
  const [secondsLeft, setSecondsLeft] = useState(RESET_SECONDS)
  const [dateLabel, setDateLabel] = useState('')

  const total = kioskTotal(cart)
  const count = kioskCount(cart)

  const focusScanInput = useCallback(() => {
    if (phaseRef.current !== 'scan') return
    inputRef.current?.focus()
  }, [])

  const clearToast = useCallback(() => {
    if (toastTimer.current) window.clearTimeout(toastTimer.current)
    toastTimer.current = null
    setToast(null)
  }, [])

  const showToast = useCallback((next: KioskToast) => {
    if (toastTimer.current) window.clearTimeout(toastTimer.current)
    setToast({ ...next, key: Date.now() })
    toastTimer.current = window.setTimeout(() => setToast(null), TOAST_MS)
    // 입력칸 빨간 테두리 + 흔들림 (연속 오류에도 다시 흔들리도록 한 프레임 끄고 켬)
    if (shakeTimer.current) window.clearTimeout(shakeTimer.current)
    setErrorShake(false)
    window.requestAnimationFrame(() => {
      setErrorShake(true)
      shakeTimer.current = window.setTimeout(() => setErrorShake(false), SHAKE_MS)
    })
  }, [])

  const flashRow = useCallback((id: string) => {
    if (flashTimer.current) window.clearTimeout(flashTimer.current)
    setFlashId(id)
    flashTimer.current = window.setTimeout(() => setFlashId(null), FLASH_MS)
  }, [])

  const resetScreen = useCallback(() => {
    setCart([])
    setBarcode('')
    clearToast()
    setFlashId(null)
    setOrderNumber(null)
    setPaidTotal(0)
    setPayError(null)
    setFailOpen(false)
    setSubmitting(false)
    phaseRef.current = 'scan'
    setPhase('scan')
  }, [clearToast])

  useEffect(() => {
    // 날짜는 한국 시간 기준. 서버/브라우저 렌더 차이를 피하려고 마운트 후에 넣습니다.
    const tick = () => setDateLabel(todayLabel())
    const first = window.setTimeout(tick, 0)
    const id = window.setInterval(tick, 60_000)
    return () => {
      window.clearTimeout(first)
      window.clearInterval(id)
    }
  }, [])

  useEffect(() => {
    return () => {
      ;[flashTimer, toastTimer, shakeTimer].forEach((t) => {
        if (t.current) window.clearTimeout(t.current)
      })
    }
  }, [])

  useEffect(() => {
    phaseRef.current = phase
    if (phase === 'scan') inputRef.current?.focus()
    else if (phase === 'pay') dialogRef.current?.focus()
  }, [phase, failOpen])

  // 완료 화면: 8초 뒤 처음으로, 숫자는 1초마다 줄임
  useEffect(() => {
    if (phase !== 'done') return
    const resetId = window.setTimeout(resetScreen, RESET_AFTER_MS)
    const tickId = window.setInterval(() => setSecondsLeft((s) => Math.max(1, s - 1)), 1000)
    return () => {
      window.clearTimeout(resetId)
      window.clearInterval(tickId)
    }
  }, [phase, resetScreen])

  function handleInputBlur() {
    window.setTimeout(() => {
      if (phaseRef.current !== 'scan') return
      const active = document.activeElement
      if (
        active instanceof HTMLInputElement ||
        active instanceof HTMLTextAreaElement ||
        active instanceof HTMLSelectElement ||
        active instanceof HTMLButtonElement
      ) {
        return
      }
      inputRef.current?.focus()
    }, 150)
  }

  async function lookupBarcode() {
    if (scanningRef.current || phaseRef.current !== 'scan') return
    scanningRef.current = true
    setScanning(true)
    const typed = barcode
    setBarcode('')

    try {
      const result = await lookupProductByBarcode(typed)
      if (!result.ok) {
        showToast(lookupErrorToast(result))
        return
      }

      const next = addProductToKioskCart(cart, result.product)
      if (!next.added) {
        if (next.toast) showToast(next.toast)
        return
      }
      clearToast()
      setCart(next.cart)
      flashRow(result.product.id)
    } finally {
      scanningRef.current = false
      setScanning(false)
      focusScanInput()
    }
  }

  function handleScan(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void lookupBarcode()
  }

  function changeQuantity(id: string, delta: number) {
    const next = changeKioskQuantity(cart, id, delta)
    if (next.toast) showToast(next.toast)
    else setCart(next.cart)
    focusScanInput()
  }

  function removeItem(id: string) {
    setCart((current) => removeKioskItem(current, id))
    if (flashId === id) setFlashId(null)
    focusScanInput()
  }

  function openPay() {
    if (cart.length === 0 || submitting || phaseRef.current !== 'scan') return
    const problem = validateKioskCart(cart)
    if (problem) {
      showToast({ icon: 'alert', title: problem })
      focusScanInput()
      return
    }
    clearToast()
    phaseRef.current = 'pay'
    setPayError(null)
    setFailOpen(false)
    setPhase('pay')
  }

  function closePay() {
    if (submitting) return
    phaseRef.current = 'scan'
    setPayError(null)
    setFailOpen(false)
    setPhase('scan')
  }

  async function confirmPay() {
    if (submitting || phaseRef.current !== 'pay') return
    const items = cart
    const problem = validateKioskCart(items)
    if (problem) {
      setFailOpen(false)
      setPayError(problem)
      return
    }

    setFailOpen(false)
    setSubmitting(true)
    setPayError(null)

    // 주문은 DB 함수 하나(place_order)로 처리합니다: 공개·판매일·재고 확인 → 저장 → 재고 차감이 한 번에,
    // 실패하면 아무것도 저장되지 않습니다.
    const result = await placeKioskOrder(items)

    if (!result.ok) {
      const who = result.productName ? `: ${result.productName}` : ''
      switch (result.kind) {
        case 'out_of_stock': {
          const left = result.remaining ?? 0
          const name = result.productName ?? ''
          // 화면의 재고 숫자도 최신으로 맞춰서, 수량을 줄이면 바로 다시 주문할 수 있게 함
          setCart((current) => current.map((item) => (item.name === name ? { ...item, stock: left } : item)))
          setPayError(name ? outOfStockMessage(name, left) : KIOSK_MESSAGES.unavailable)
          break
        }
        case 'product_not_published':
          setPayError(`${KIOSK_MESSAGES.notPublished}${who}`)
          break
        case 'not_on_sale_today':
          setPayError(`${KIOSK_MESSAGES.notOnSaleNow}${who}`)
          break
        case 'product_unavailable':
          setPayError(`${KIOSK_MESSAGES.unavailable}${who}`)
          break
        case 'invalid_quantity':
          setPayError(KIOSK_MESSAGES.badQuantity)
          break
        case 'invalid_input':
          setPayError(KIOSK_MESSAGES.invalidOrder)
          break
        default:
          // 네트워크/서버 오류: "다시 시도" 모달 (장바구니 유지)
          setFailOpen(true)
      }
      setSubmitting(false)
      return
    }

    setOrderNumber(result.orderNumber)
    setPaidTotal(Number.isFinite(result.total) ? result.total : kioskTotal(items))
    setSecondsLeft(RESET_SECONDS)
    phaseRef.current = 'done'
    setPhase('done')
    setSubmitting(false)
  }

  function retryPay() {
    setFailOpen(false)
    void confirmPay()
  }

  const header = (
    <header className={C.header}>
      <span className={C.logoWrap}>
        <span className={C.logoMark}>
          <SproutIcon className="size-6 text-white" />
        </span>
        <span className={C.logoText}>프레시팜</span>
      </span>
      <div className="text-right">
        <p className={C.headerMode}>키오스크 · 현장결제</p>
        <p className={C.headerDate}>{dateLabel ? `${dateLabel} 오늘의 상품` : '\u00a0'}</p>
      </div>
    </header>
  )

  // ─── 화면 4 · 완료 (전체 화면) ───
  if (phase === 'done') {
    const number = orderNumber ?? '확인 중'
    return (
      <div className={C.root}>
        {header}
        <main className={C.doneBody}>
          <div className={C.doneCheck}>
            <CheckIcon className="size-16 lg:size-10" strokeWidth={2.6} />
          </div>
          <h1 className={C.doneTitle}>주문이 접수됐어요</h1>
          <section className={C.doneCard}>
            <p className={C.doneLabel}>주문번호</p>
            <p
              className={`${C.doneNumber} ${number.length >= 12 ? C.doneNumberSizeLong : C.doneNumberSize}`}
              data-testid="order-number"
            >
              {number}
            </p>
            <div className={C.doneRule} />
            <div className={C.doneAmountRow}>
              <span className={C.doneLabel}>결제할 금액</span>
              <span className={C.doneAmount} data-testid="done-amount">
                {formatWon(paidTotal)}
              </span>
            </div>
          </section>
          <p className={C.doneGuide}>
            <StoreIcon className={C.doneGuideIcon} strokeWidth={1.8} />
            카운터에서 결제하고 상품을 받아 가세요
          </p>
          <div className={C.countWrap}>
            <p className={C.countText}>
              <span className={C.countNum} data-testid="seconds-left">
                {secondsLeft}
              </span>
              초 후 처음 화면으로 돌아가요
            </p>
            <div
              className={C.countTrack}
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={RESET_SECONDS}
              aria-valuenow={secondsLeft}
            >
              <div className={C.countFill} />
            </div>
            <button type="button" onClick={resetScreen} className={C.nextBtn}>
              다음 손님
            </button>
          </div>
        </main>
      </div>
    )
  }

  const railStep = cart.length === 0 ? 0 : 1

  return (
    <div className={C.root}>
      {header}

      <div className={C.body}>
        <main className={C.main}>
          {/* 4-1 · 스캔 입력 (항상 맨 위) */}
          <form onSubmit={handleScan} className={C.form}>
            <div className={C.inputWrap}>
              <BarcodeIcon className={C.inputIcon} />
              <input
                id="kiosk-barcode"
                ref={inputRef}
                value={barcode}
                onChange={(event) => setBarcode(event.target.value.slice(0, 64))}
                onBlur={handleInputBlur}
                readOnly={phase !== 'scan'}
                inputMode="numeric"
                autoComplete="off"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                enterKeyHint="done"
                aria-label="바코드"
                aria-invalid={errorShake || undefined}
                placeholder="바코드를 스캔하거나 숫자를 입력하세요"
                className={errorShake ? `${C.input} ${C.inputError}` : C.input}
              />
            </div>
            <button
              type="submit"
              onPointerDown={keepInputFocus}
              disabled={scanning}
              className={C.confirmBtn}
            >
              {scanning ? '조회 중' : '확인'}
            </button>
          </form>

          {cart.length === 0 ? (
            /* 4-2 · 대기 */
            <section className={C.hero} data-testid="kiosk-idle">
              <div className={C.heroIconWrap}>
                <ScanIcon className={C.heroIcon} strokeWidth={1.5} />
                <span className={C.heroScanLine} />
              </div>
              <h1 className={C.heroTitle}>
                상품 바코드를
                <br className="lg:hidden" /> 스캔해 주세요
              </h1>
              <p className={C.heroSub}>스캐너에 바코드를 대면 자동으로 담겨요</p>
              <ol className={C.steps}>
                {STEPS.map((label, index) => (
                  <li key={label} className={index === 0 ? `${C.step} ${C.stepActiveText}` : C.step}>
                    <StepNum index={index} current={0} />
                    {label}
                  </li>
                ))}
              </ol>
            </section>
          ) : (
            /* 4-3 · 담은 상품 */
            <>
              <div className={C.listHead}>
                <h2 className={C.listTitle}>담은 상품</h2>
                <p className={C.listCount}>{cart.length}종</p>
              </div>
              <ul className={C.list} data-testid="kiosk-cart">
                {cart.map((item) => {
                  const isNew = item.id === flashId
                  const maxed = item.quantity >= maxQuantityFor(item)
                  return (
                    <li
                      key={item.id}
                      className={isNew ? `${C.row} ${C.rowNew}` : C.row}
                      data-testid="cart-row"
                      data-flash={isNew ? 'true' : undefined}
                    >
                      <div className={C.thumbWrap}>
                        <ProductImage src={item.image_url} alt={item.name} className={C.thumb} iconClassName="size-9" />
                        {isNew ? (
                          <span className={C.thumbCheck}>
                            <CheckIcon className="size-4" strokeWidth={3} />
                          </span>
                        ) : null}
                      </div>
                      <div className={C.rowBody}>
                        <div className={C.rowTop}>
                          <p className={C.name} data-testid="row-name">
                            {item.name}
                          </p>
                          <button
                            type="button"
                            onPointerDown={keepInputFocus}
                            onClick={() => removeItem(item.id)}
                            className={C.del}
                            aria-label={`${item.name} 삭제`}
                          >
                            <TrashIcon className="size-6" strokeWidth={1.8} />
                            삭제
                          </button>
                        </div>
                        <div className={C.rowBottom}>
                          <div className={C.stepper}>
                            <button
                              type="button"
                              onPointerDown={keepInputFocus}
                              onClick={() => changeQuantity(item.id, -1)}
                              disabled={item.quantity <= 1}
                              className={C.stepBtn}
                              aria-label={`${item.name} 수량 줄이기`}
                            >
                              <MinusIcon className="size-7" strokeWidth={2.2} />
                            </button>
                            <span className={C.qty} data-testid="cart-qty">
                              {item.quantity}
                            </span>
                            {/* 재고와 같으면 비활성처럼 보이지만, 누르면 "남은 수량" 토스트를 띄웁니다 */}
                            <button
                              type="button"
                              onPointerDown={keepInputFocus}
                              onClick={() => changeQuantity(item.id, 1)}
                              className={`${C.stepBtn} ${C.stepBtnPlus}${maxed ? ` ${C.stepBtnMaxed}` : ''}`}
                              aria-disabled={maxed || undefined}
                              aria-label={`${item.name} 수량 늘리기`}
                            >
                              <PlusIcon className="size-7" strokeWidth={2.2} />
                            </button>
                          </div>
                          <div className={C.priceCol}>
                            <p className={C.unit} data-testid="row-unit">
                              개당 {formatWon(item.price)}
                            </p>
                            <p className={C.lineTotal} data-testid="row-total">
                              {formatWon(item.price * item.quantity)}
                            </p>
                          </div>
                        </div>
                      </div>
                    </li>
                  )
                })}
              </ul>
            </>
          )}

          {/* 4-6 · 오류 토스트 (입력칸 아래, 목록을 밀지 않음) */}
          {toast ? (
            <button
              type="button"
              key={toast.key}
              role="alert"
              onPointerDown={keepInputFocus}
              onClick={clearToast}
              className={C.toast}
              data-testid="kiosk-toast"
            >
              <span className={C.toastIcon}>
                {toast.icon === 'ban' ? (
                  <BanIcon className="size-7" strokeWidth={2.2} />
                ) : (
                  <AlertIcon className="size-7" strokeWidth={2.2} />
                )}
              </span>
              <span className="min-w-0">
                <span className={`block ${C.toastTitle}`}>{toast.title}</span>
                {toast.sub ? <span className={`block truncate ${C.toastSub}`}>{toast.sub}</span> : null}
              </span>
            </button>
          ) : null}
        </main>

        {/* 하단 바 (세로) / 오른쪽 레일 (가로 lg:)
            결제 창이 떠 있을 때도 뒤 화면은 시안처럼 원래 색을 유지합니다.
            (스크림이 터치를 막고, 각 동작은 phaseRef로 한 번 더 막습니다) */}
        <footer className={C.footer}>
          <ol className={C.rail}>
            {STEPS.map((label, index) => (
              <li key={label} className={index === railStep ? `${C.railStep} ${C.stepActiveText}` : C.railStep}>
                <StepNum index={index} current={railStep} />
                {label}
              </li>
            ))}
          </ol>
          <div className={C.footerIn}>
            <div className="min-w-0">
              <p className={C.sumLabel}>합계 {count}개</p>
              <p className={C.sumAmount} data-testid="kiosk-total">
                {formatWon(total)}
              </p>
            </div>
            <button
              type="button"
              onPointerDown={keepInputFocus}
              onClick={openPay}
              disabled={cart.length === 0}
              className={C.pay}
            >
              현장결제
            </button>
          </div>
        </footer>
      </div>

      {phase === 'pay' && failOpen ? (
        /* 4-7 · 접수 실패 모달 (결제 안내 창을 교체, 장바구니 유지) */
        <div className={C.scrim}>
          <div
            ref={dialogRef}
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="kiosk-err-title"
            tabIndex={-1}
            className={`${C.dialog} !max-w-[600px]`}
          >
            <div className={C.errIcon}>
              <WifiOffIcon className="size-9" strokeWidth={1.8} />
            </div>
            <h2 id="kiosk-err-title" className={C.errTitle}>
              주문을 접수하지 못했어요
            </h2>
            <p className={C.errBody}>
              네트워크 연결이 불안정한 것 같아요. 담은 상품은 그대로 있으니 다시 시도해 주세요. 계속 안 되면 직원을 불러 주세요.
            </p>
            <div className={C.errBox}>
              <span>담은 상품 {count}개</span>
              <span className="font-bold tabular-nums text-text">{formatWon(total)}</span>
            </div>
            <div className={C.dBtns}>
              <button type="button" onClick={closePay} className={C.btnSecondary}>
                취소
              </button>
              <button type="button" onClick={retryPay} className={C.btnPrimary}>
                <RefreshIcon className="size-7" strokeWidth={2.2} />
                다시 시도
              </button>
            </div>
          </div>
        </div>
      ) : phase === 'pay' ? (
        /* 4-4 · 결제 안내 */
        <div className={C.scrim}>
          <div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="kiosk-pay-title"
            tabIndex={-1}
            className={C.dialog}
          >
            <p className={C.dEyebrow}>현장결제</p>
            <h2 id="kiosk-pay-title" className={C.dTitle}>
              카운터에서 결제해 주세요
            </h2>
            <div className={C.dGuide}>
              <p className={C.dGuideRow}>
                <CardIcon className={C.dGuideIcon} strokeWidth={1.8} />
                <span>이 화면에서는 결제되지 않아요.</span>
              </p>
              <p className={C.dGuideRow}>
                <StoreIcon className={C.dGuideIcon} strokeWidth={1.8} />
                <span>주문을 접수하면 주문번호가 나와요. 카운터에서 결제하고 상품을 받아 가세요.</span>
              </p>
            </div>
            <ul className={C.dList}>
              {cart.map((item) => (
                <li key={item.id} className={C.dItem}>
                  <span className={C.dItemName}>
                    {item.name}
                    <span className={C.dItemQty}>× {item.quantity}</span>
                  </span>
                  <span className={C.dItemPrice}>{formatWon(item.price * item.quantity)}</span>
                </li>
              ))}
            </ul>
            <div className={C.dTotal}>
              <span className={C.dTotalLabel}>결제할 금액 · {count}개</span>
              <span className={C.dTotalAmount}>{formatWon(total)}</span>
            </div>
            {payError ? (
              <p role="alert" className={C.inlineErr}>
                {payError}
              </p>
            ) : null}
            <div className={C.dBtns}>
              <button type="button" onClick={closePay} disabled={submitting} className={C.btnSecondary}>
                취소
              </button>
              <button type="button" onClick={() => void confirmPay()} disabled={submitting} className={C.btnPrimary}>
                {submitting ? (
                  <>
                    <SpinnerIcon className={C.spinner} strokeWidth={2.4} />
                    접수 중이에요
                  </>
                ) : (
                  '주문 접수'
                )}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}
