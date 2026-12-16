'use client'

import { FormEvent, PointerEvent, useCallback, useEffect, useRef, useState } from 'react'
import { lookupProductByBarcode } from '@/lib/barcode-lookup'
import { newKioskIdempotencyKey, placeKioskOrder } from '@/lib/kiosk-order'
import { listKioskProducts, type KioskProduct } from '@/lib/kiosk-products'
import {
  LOOKUP_ORDER_MESSAGES,
  formatLookupDigits,
  isLookupQueryValid,
  lookupKioskOrders,
  type KioskFoundOrder,
} from '@/lib/kiosk-orders'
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
/** 아무 입력이 없으면 처음 화면으로 (기본 60초, 마지막 10초는 안내) */
const IDLE_MS_DEFAULT = 60_000
const IDLE_WARN_MS = 10_000
const PRODUCTS_REFRESH_MS = 60_000
const LOOKUP_MAX_DIGITS = 12

type Mode = 'home' | 'lookup' | 'shop'
type Phase = 'scan' | 'pay' | 'done'
type LookupState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'done'; orders: KioskFoundOrder[]; query: string }
  | { status: 'error'; message: string }

// ─── 디자인 스펙 클래스 (프레시팜 디자인 봇 kiosk-mockup/SPEC.md 부록 A 기반) ───
const C = {
  root: 'flex h-dvh flex-col overflow-hidden bg-bg text-text touch-manipulation select-none',
  header: 'flex h-20 shrink-0 items-center justify-between gap-6 border-b border-line-soft bg-surface px-8',
  logoWrap: 'inline-flex items-center gap-3',
  logoMark: 'grid size-10 place-items-center rounded-[11px] bg-accent',
  logoText: 'text-[28px] font-bold leading-none tracking-[-0.04em]',
  headerRight: 'flex items-center gap-5',
  headerMode: 'text-xl font-semibold leading-6 text-accent',
  headerDate: 'text-lg leading-6 text-text-3 tabular-nums',
  homeBtn:
    'inline-flex h-14 items-center gap-2 rounded-[16px] bg-fill px-5 text-[22px] font-semibold text-text transition active:scale-[0.97] active:bg-fill-strong',

  // 처음 화면 (모드 선택)
  homeBody: 'flex min-h-0 flex-1 flex-col items-center justify-center gap-10 px-8 py-10',
  homeTitle: 'text-center text-[44px] font-bold leading-[1.2] tracking-[-0.03em] lg:text-[40px]',
  homeSub: 'mt-3 text-center text-2xl leading-8 text-text-2',
  homeGrid: 'grid w-full max-w-[1040px] grid-cols-1 gap-6 lg:grid-cols-2',
  modeCard:
    'group flex min-h-[300px] flex-col items-start justify-between rounded-[28px] bg-surface p-10 text-left ring-1 ring-line-soft transition active:scale-[0.985] active:ring-2 active:ring-accent lg:min-h-[360px]',
  modeIcon: 'grid size-20 place-items-center rounded-[22px] bg-accent-soft text-accent',
  modeTitle: 'mt-8 text-[40px] font-bold leading-[1.2] tracking-[-0.03em]',
  modeDesc: 'mt-3 text-[22px] leading-8 text-text-2',
  modeGo: 'mt-8 inline-flex h-16 items-center gap-2 rounded-[18px] bg-accent px-8 text-[24px] font-bold text-white',
  modeGoSecondary: 'mt-8 inline-flex h-16 items-center gap-2 rounded-[18px] bg-dark px-8 text-[24px] font-bold text-white',
  homeNote: 'text-xl text-text-3',

  // 예약 주문 찾기
  lookupBody: 'flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-8 py-6 lg:flex-row lg:overflow-hidden',
  padCol: 'flex shrink-0 flex-col lg:w-[460px]',
  padTitle: 'text-[32px] font-bold leading-[1.25] tracking-[-0.03em]',
  padSub: 'mt-2 text-xl leading-7 text-text-2',
  display:
    'mt-5 flex h-[88px] items-center justify-center rounded-[20px] border-2 border-line bg-surface px-5 text-[40px] font-bold tabular-nums tracking-[0.04em]',
  displayEmpty: 'text-[24px] font-medium tracking-normal text-text-3',
  displayHint: 'mt-2 h-7 text-center text-lg text-text-3',
  keypad: 'mt-3 grid grid-cols-3 gap-3',
  key: 'h-[84px] rounded-[20px] bg-surface text-[36px] font-semibold tabular-nums text-text ring-1 ring-line-soft transition active:scale-[0.97] active:bg-fill',
  keyFn: 'h-[84px] rounded-[20px] bg-fill text-[22px] font-semibold text-text-2 transition active:scale-[0.97] active:bg-fill-strong',
  findBtn:
    'mt-4 inline-flex h-20 items-center justify-center gap-3 rounded-[20px] bg-accent text-[28px] font-bold text-white transition active:scale-[0.98] active:bg-accent-press disabled:bg-fill-strong disabled:text-text-3',
  resultCol: 'flex min-h-0 flex-1 flex-col lg:overflow-y-auto lg:pb-6',
  resultEmpty: 'flex flex-1 flex-col items-center justify-center rounded-[28px] bg-surface px-10 py-14 text-center ring-1 ring-line-soft',
  resultEmptyIcon: 'grid size-24 place-items-center rounded-full bg-accent-soft text-accent',
  resultEmptyTitle: 'mt-6 text-[32px] font-bold leading-[1.25] tracking-[-0.03em]',
  resultEmptySub: 'mt-3 text-[22px] leading-8 text-text-2',
  resultHead: 'mb-4 flex items-baseline justify-between',
  resultTitle: 'text-2xl font-bold tracking-[-0.02em]',
  resultCount: 'text-xl text-text-2 tabular-nums',
  orderCard: 'mb-4 rounded-[24px] bg-surface p-7 ring-1 ring-line-soft animate-kiosk-in motion-reduce:animate-none',
  orderTop: 'flex items-start justify-between gap-4',
  orderChip: 'inline-flex h-8 items-center rounded-full bg-fill px-3 text-lg font-semibold text-text-2',
  orderName: 'mt-2 text-[32px] font-bold leading-[1.2] tracking-[-0.03em]',
  orderMeta: 'mt-1 text-xl text-text-2 tabular-nums',
  payBadge: 'inline-flex h-11 shrink-0 items-center rounded-full px-5 text-xl font-bold',
  payBadgeUnpaid: 'bg-amber-50 text-amber-700 ring-1 ring-amber-700/20',
  payBadgePaid: 'bg-accent-soft text-accent',
  payBadgeRefunded: 'bg-fill text-text-3',
  orderItems: 'mt-5 space-y-1 border-t border-line-soft pt-4',
  orderItem: 'flex items-center justify-between gap-4 py-1.5 text-[22px] leading-8',
  orderTotal: 'mt-3 flex items-end justify-between border-t border-line-soft pt-4',
  orderTotalLabel: 'text-xl text-text-2',
  orderTotalAmount: 'text-[40px] font-bold leading-none tracking-[-0.03em] tabular-nums',
  callout: 'mt-5 flex items-start gap-4 rounded-[18px] px-5 py-4 text-[22px] font-semibold leading-8',
  calloutPay: 'bg-accent-soft text-accent',
  calloutPaid: 'bg-fill text-text',
  calloutIcon: 'mt-0.5 size-8 shrink-0',
  calloutSub: 'block text-lg font-medium leading-7 text-text-2',
  lookupErr: 'rounded-[20px] bg-danger-soft px-6 py-5 text-[22px] font-semibold leading-8 text-danger',

  // 매장 상품 계산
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
  gridHead: 'mb-3 mt-6 flex shrink-0 items-baseline justify-between',
  gridTitle: 'text-2xl font-bold tracking-[-0.02em]',
  gridSub: 'text-xl text-text-2',
  grid: '-mx-1 grid min-h-0 flex-1 auto-rows-min grid-cols-2 gap-4 overflow-y-auto px-1 pb-6 pt-1 md:grid-cols-3 xl:grid-cols-4',
  tile: 'relative flex flex-col rounded-[20px] bg-surface p-3 text-left ring-1 ring-line-soft transition active:scale-[0.98] active:ring-2 active:ring-accent',
  tileSoldOut: 'opacity-55',
  tileInCart: '!ring-2 !ring-accent',
  tileImg: 'aspect-[4/3] w-full rounded-[14px] bg-fill object-cover',
  tileName: 'mt-3 line-clamp-2 min-h-[56px] text-[22px] font-semibold leading-7 tracking-[-0.02em]',
  tileBottom: 'mt-2 flex items-end justify-between gap-2',
  tilePrice: 'text-[26px] font-bold leading-8 tracking-[-0.02em] tabular-nums',
  tileStock: 'text-lg leading-6 text-text-3 tabular-nums',
  tileStockLow: 'text-lg font-semibold leading-6 text-danger tabular-nums',
  tileBadge:
    'absolute right-5 top-5 grid h-11 min-w-11 place-items-center rounded-full bg-accent px-3 text-[22px] font-bold text-white tabular-nums ring-4 ring-surface',
  tileSoldOutTag: 'absolute left-5 top-5 rounded-full bg-dark/80 px-3 py-1 text-lg font-semibold text-white',
  gridEmpty: 'flex flex-1 flex-col items-center justify-center rounded-[28px] bg-surface px-8 py-10 text-center ring-1 ring-line-soft',
  gridEmptyTitle: 'mt-6 text-[30px] font-bold leading-[1.25] tracking-[-0.03em]',
  gridEmptySub: 'mt-2 text-[22px] leading-8 text-text-2',

  aside:
    'flex max-h-[44%] shrink-0 flex-col border-t border-line-soft bg-surface lg:max-h-none lg:w-[440px] lg:border-l lg:border-t-0',
  asideHead: 'flex shrink-0 items-baseline justify-between px-6 pb-2 pt-5',
  asideTitle: 'text-2xl font-bold tracking-[-0.02em]',
  asideCount: 'text-xl text-text-2 tabular-nums',
  cartList: 'min-h-0 flex-1 space-y-2 overflow-y-auto px-4 pb-3',
  cartEmpty: 'flex min-h-[96px] flex-1 flex-col items-center justify-center gap-2 px-6 text-center text-xl leading-7 text-text-3',
  row: 'flex gap-3 rounded-[18px] bg-bg p-3 transition-[background-color,box-shadow] duration-500 animate-kiosk-in motion-reduce:animate-none',
  rowNew: '!bg-accent-soft ring-2 ring-accent',
  thumb: 'size-[72px] shrink-0 rounded-[12px] bg-fill object-cover',
  rowBody: 'flex min-w-0 flex-1 flex-col justify-between gap-2',
  rowTop: 'flex items-start justify-between gap-2',
  name: 'line-clamp-1 text-[22px] font-semibold leading-7 tracking-[-0.02em]',
  unit: 'text-lg leading-6 text-text-3 tabular-nums',
  del: '-mr-1 -mt-1 grid size-11 shrink-0 place-items-center rounded-[12px] text-text-3 transition active:bg-danger-soft active:text-danger',
  rowBottom: 'flex items-center justify-between gap-3',
  stepper: 'inline-flex items-center rounded-[14px] bg-surface p-1 ring-1 ring-line-soft',
  stepBtn:
    'grid size-12 place-items-center rounded-[10px] text-text transition active:scale-95 active:bg-fill disabled:text-text-4',
  stepBtnPlus: 'text-accent',
  stepBtnMaxed: '!text-text-4',
  qty: 'w-11 text-center text-[24px] font-bold tabular-nums',
  lineTotal: 'text-[24px] font-bold leading-8 tracking-[-0.02em] tabular-nums',
  footer: 'shrink-0 border-t border-line-soft px-6 pb-6 pt-4',
  footerIn: 'flex items-center justify-between gap-6 lg:flex-col lg:items-stretch lg:gap-4',
  sumLabel: 'text-xl leading-7 text-text-2 tabular-nums',
  sumAmount: 'text-[44px] font-bold leading-[1.15] tracking-[-0.03em] tabular-nums',
  pay: 'h-20 min-w-[280px] rounded-[20px] bg-accent px-10 text-[28px] font-bold text-white transition active:scale-[0.98] active:bg-accent-press disabled:bg-fill-strong disabled:text-text-3 lg:w-full lg:min-w-0',

  // 공용 모달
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

  // 완료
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
  doneGuide:
    'mt-8 flex max-w-[620px] items-center gap-4 rounded-[20px] bg-accent-soft px-6 py-5 text-[26px] font-semibold leading-9 tracking-[-0.02em] text-accent lg:mt-5',
  doneGuideIcon: 'size-9 shrink-0',
  countWrap: 'mt-10 w-full max-w-[620px] lg:mt-6',
  countText: 'text-center text-xl text-text-2',
  countNum: 'font-bold tabular-nums text-text',
  countTrack: 'mt-3 h-1.5 overflow-hidden rounded-full bg-fill-strong',
  countFill: 'h-full rounded-full bg-accent animate-kiosk-countdown motion-reduce:animate-none',
  nextBtn:
    'mt-5 h-[72px] w-full rounded-[20px] bg-accent text-[28px] font-bold text-white transition active:scale-[0.98] active:bg-accent-press',

  // 토스트·오류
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

  // 자리 비움 안내
  idleDialog:
    'w-full max-w-[560px] rounded-[28px] bg-surface p-8 text-center shadow-[var(--shadow-float)] animate-kiosk-pop motion-reduce:animate-none',
  idleNum: 'mx-auto grid size-24 place-items-center rounded-full bg-accent-soft text-[44px] font-bold tabular-nums text-accent',
  idleTitle: 'mt-6 text-[34px] font-bold leading-[1.25] tracking-[-0.03em]',
  idleSub: 'mt-2 text-[22px] leading-8 text-text-2',
}

// ─── 키오스크 전용 선 아이콘 ───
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
const ReceiptIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M6 3h12v18l-3-2-3 2-3-2-3 2z" />
    <path d="M9 8h6M9 12h6M9 16h3" />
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
const HomeIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4 11l8-7 8 7M6 9.5V20h12V9.5" />
  </Svg>
)
const BackspaceIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M9 5h11a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H9l-6-7z" />
    <path d="M12.5 9.5l5 5M17.5 9.5l-5 5" />
  </Svg>
)
const SearchIcon = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="11" cy="11" r="6.5" />
    <path d="M16 16l4.5 4.5" />
  </Svg>
)
const ArrowIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M5 12h14M13 6l6 6-6 6" />
  </Svg>
)

const PAY_METHOD_LABEL: Record<string, string> = { card: '카드', cash: '현금', transfer: '계좌이체', other: '기타' }
const STATUS_LABEL: Record<string, string> = { pending: '접수', preparing: '준비 중', ready: '픽업 가능' }

// 마우스로 버튼을 눌러도 바코드 입력칸 포커스를 뺏기지 않게 (스캐너 입력 유지)
function keepInputFocus(event: PointerEvent<HTMLButtonElement>) {
  if (event.pointerType === 'mouse') event.preventDefault()
}

function todayLabel() {
  const [, m, d] = todayKST().split('-').map(Number)
  return `${m}월 ${d}일`
}

/** 테스트용: /kiosk?idle=15 → 15초 (5~600초), 없으면 60초 */
function idleMsFromUrl() {
  if (typeof window === 'undefined') return IDLE_MS_DEFAULT
  const v = Number(new URLSearchParams(window.location.search).get('idle'))
  return Number.isFinite(v) && v >= 5 && v <= 600 ? v * 1000 : IDLE_MS_DEFAULT
}

function PaymentBadge({ order }: { order: KioskFoundOrder }) {
  if (order.payment_status === 'paid') {
    const m = order.payment_method ? PAY_METHOD_LABEL[order.payment_method] : ''
    return (
      <span className={`${C.payBadge} ${C.payBadgePaid}`} data-testid="lookup-pay-badge">
        결제완료{m ? ` · ${m}` : ''}
      </span>
    )
  }
  if (order.payment_status === 'refunded') {
    return (
      <span className={`${C.payBadge} ${C.payBadgeRefunded}`} data-testid="lookup-pay-badge">
        환불
      </span>
    )
  }
  return (
    <span className={`${C.payBadge} ${C.payBadgeUnpaid}`} data-testid="lookup-pay-badge">
      미결제
    </span>
  )
}

function FoundOrderCard({ order }: { order: KioskFoundOrder }) {
  const channel = order.channel === 'kakao' ? '카톡 주문' : '온라인 주문'
  const status = STATUS_LABEL[order.status] ?? ''
  return (
    <article className={C.orderCard} data-testid="lookup-order">
      <div className={C.orderTop}>
        <div className="min-w-0">
          <span className={C.orderChip}>
            {channel}
            {status ? ` · ${status}` : ''}
          </span>
          <h3 className={C.orderName} data-testid="lookup-name">
            {order.customer_name_masked || '손님'}님
          </h3>
          <p className={C.orderMeta}>
            주문번호 <span data-testid="lookup-order-number">{order.order_number}</span>
            {order.pickup_code ? ` · 픽업번호 ${order.pickup_code}` : ''}
            {order.pickup_time ? ` · 픽업 ${order.pickup_time}` : ''}
          </p>
        </div>
        <PaymentBadge order={order} />
      </div>
      <ul className={C.orderItems}>
        {order.items.map((item, index) => (
          <li key={`${item.name}-${index}`} className={C.orderItem}>
            <span className="min-w-0 truncate">
              {item.name}
              <span className="ml-1.5 text-text-3 tabular-nums">× {item.quantity}</span>
            </span>
            <span className="shrink-0 font-semibold tabular-nums">{formatWon(item.subtotal)}</span>
          </li>
        ))}
      </ul>
      <div className={C.orderTotal}>
        <span className={C.orderTotalLabel}>합계</span>
        <span className={C.orderTotalAmount} data-testid="lookup-total">
          {formatWon(order.total_amount)}
        </span>
      </div>
      {order.payment_status === 'paid' ? (
        <p className={`${C.callout} ${C.calloutPaid}`}>
          <CheckIcon className={`${C.calloutIcon} text-accent`} strokeWidth={2.4} />
          <span>
            결제가 완료된 주문이에요
            <span className={C.calloutSub}>직원에게 주문번호를 알려 주시면 상품을 드려요</span>
          </span>
        </p>
      ) : order.payment_status === 'refunded' ? (
        <p className={`${C.callout} ${C.calloutPaid}`}>
          <AlertIcon className={`${C.calloutIcon} text-text-3`} strokeWidth={2} />
          <span>환불된 주문이에요. 직원에게 문의해 주세요</span>
        </p>
      ) : (
        <p className={`${C.callout} ${C.calloutPay}`} data-testid="lookup-pay-guide">
          <CardIcon className={C.calloutIcon} strokeWidth={1.9} />
          <span>
            옆 카드 단말기에서 결제한 뒤 직원에게 확인을 요청해 주세요
            <span className={C.calloutSub}>결제할 금액 {formatWon(order.total_amount)}</span>
          </span>
        </p>
      )}
    </article>
  )
}

export default function KioskPage() {
  const inputRef = useRef<HTMLInputElement>(null)
  const dialogRef = useRef<HTMLDivElement>(null)
  const modeRef = useRef<Mode>('home')
  const phaseRef = useRef<Phase>('scan')
  const cartRef = useRef<KioskCartItem[]>([])
  const submittingRef = useRef(false)
  const scanningRef = useRef(false)
  const lookupBusyRef = useRef(false)
  const flashTimer = useRef<number | null>(null)
  const toastTimer = useRef<number | null>(null)
  const shakeTimer = useRef<number | null>(null)
  const lastActivityRef = useRef(0)
  const idleMsRef = useRef(IDLE_MS_DEFAULT)
  const homeScanRef = useRef<{ buf: string; at: number }>({ buf: '', at: 0 })
  // 결제 시도 키: 결제 창을 열 때 만들고, "다시 시도"에서 다시 씁니다.
  // 주문이 끝나거나 화면이 초기화되거나 장바구니가 바뀌면 버려서 다음 결제는 새 키를 씁니다.
  const idemKeyRef = useRef<string | null>(null)

  const [mode, setMode] = useState<Mode>('home')
  const [phase, setPhase] = useState<Phase>('scan')
  const [barcode, setBarcode] = useState('')
  const [cart, setCart] = useState<KioskCartItem[]>([])
  const [products, setProducts] = useState<KioskProduct[] | null>(null)
  const [productsError, setProductsError] = useState(false)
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
  const [digits, setDigits] = useState('')
  const [lookup, setLookup] = useState<LookupState>({ status: 'idle' })
  const [idleLeft, setIdleLeft] = useState<number | null>(null)

  const total = kioskTotal(cart)
  const count = kioskCount(cart)

  // 최신 값을 타이머·키보드 처리에서 읽을 수 있게
  useEffect(() => {
    modeRef.current = mode
  }, [mode])
  useEffect(() => {
    cartRef.current = cart
  }, [cart])
  useEffect(() => {
    submittingRef.current = submitting
  }, [submitting])
  const digitsRef = useRef('')
  useEffect(() => {
    digitsRef.current = digits
  }, [digits])

  const focusScanInput = useCallback(() => {
    if (modeRef.current !== 'shop' || phaseRef.current !== 'scan') return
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

  /** 모든 상태를 지우고 처음 화면(모드 선택)으로 */
  const resetAll = useCallback(() => {
    idemKeyRef.current = null
    setCart([])
    cartRef.current = []
    setBarcode('')
    clearToast()
    setFlashId(null)
    setOrderNumber(null)
    setPaidTotal(0)
    setPayError(null)
    setFailOpen(false)
    setSubmitting(false)
    setDigits('')
    setLookup({ status: 'idle' })
    setIdleLeft(null)
    phaseRef.current = 'scan'
    setPhase('scan')
    modeRef.current = 'home'
    setMode('home')
    homeScanRef.current = { buf: '', at: 0 }
    lastActivityRef.current = Date.now()
  }, [clearToast])

  const loadProducts = useCallback(async () => {
    const result = await listKioskProducts()
    if (!result.ok) {
      setProductsError(true)
      return
    }
    setProductsError(false)
    setProducts(result.products)
    // 담긴 상품의 재고·가격을 최신 값으로 (수량은 그대로, 넘치면 결제 때 안내)
    const byId = new Map(result.products.map((p) => [p.id, p]))
    setCart((current) =>
      current.some((item) => byId.has(item.id))
        ? current.map((item) => {
            const p = byId.get(item.id)
            return p ? { ...item, stock: p.stock, price: p.price } : item
          })
        : current
    )
  }, [])

  useEffect(() => {
    // 날짜는 한국 시간 기준. 서버/브라우저 렌더 차이를 피하려고 마운트 후에 넣습니다.
    const tick = () => setDateLabel(todayLabel())
    const first = window.setTimeout(tick, 0)
    const id = window.setInterval(tick, 60_000)
    idleMsRef.current = idleMsFromUrl()
    lastActivityRef.current = Date.now()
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

  // 매장 상품 계산: 들어올 때와 1분마다 오늘 상품 목록을 새로 받음
  useEffect(() => {
    if (mode !== 'shop') return
    const first = window.setTimeout(() => void loadProducts(), 0)
    const id = window.setInterval(() => void loadProducts(), PRODUCTS_REFRESH_MS)
    return () => {
      window.clearTimeout(first)
      window.clearInterval(id)
    }
  }, [mode, loadProducts])

  useEffect(() => {
    phaseRef.current = phase
    if (mode === 'shop' && phase === 'scan') inputRef.current?.focus()
    else if (phase === 'pay') dialogRef.current?.focus()
  }, [mode, phase, failOpen])

  // 완료 화면: 8초 뒤 처음 화면으로, 숫자는 1초마다 줄임
  useEffect(() => {
    if (phase !== 'done') return
    const resetId = window.setTimeout(resetAll, RESET_AFTER_MS)
    const tickId = window.setInterval(() => setSecondsLeft((s) => Math.max(1, s - 1)), 1000)
    return () => {
      window.clearTimeout(resetId)
      window.clearInterval(tickId)
    }
  }, [phase, resetAll])

  // 자리 비움: 처음 화면이 아니거나 담은 상품이 있는데 60초 동안 입력이 없으면 처음 화면으로
  // (마지막 10초는 "계속하기" 안내, 주문 접수 중·완료 화면은 제외 — 완료 화면은 8초 자동 복귀)
  useEffect(() => {
    const touch = () => {
      lastActivityRef.current = Date.now()
    }
    const opts = { capture: true, passive: true } as const
    window.addEventListener('pointerdown', touch, opts)
    window.addEventListener('keydown', touch, opts)
    window.addEventListener('wheel', touch, opts)
    window.addEventListener('touchstart', touch, opts)
    const id = window.setInterval(() => {
      const busy = modeRef.current !== 'home' || cartRef.current.length > 0
      if (!busy || phaseRef.current === 'done' || submittingRef.current) {
        setIdleLeft(null)
        return
      }
      const left = idleMsRef.current - (Date.now() - lastActivityRef.current)
      if (left <= 0) {
        resetAll()
        return
      }
      setIdleLeft(left <= IDLE_WARN_MS ? Math.ceil(left / 1000) : null)
    }, 250)
    return () => {
      window.removeEventListener('pointerdown', touch, opts)
      window.removeEventListener('keydown', touch, opts)
      window.removeEventListener('wheel', touch, opts)
      window.removeEventListener('touchstart', touch, opts)
      window.clearInterval(id)
    }
  }, [resetAll])

  // ───────── 매장 상품 계산 ─────────
  const lookupCode = useCallback(
    async (typed: string) => {
      if (scanningRef.current || phaseRef.current !== 'scan') return
      scanningRef.current = true
      setScanning(true)
      try {
        const result = await lookupProductByBarcode(typed)
        if (!result.ok) {
          showToast(lookupErrorToast(result))
          return
        }
        const next = addProductToKioskCart(cartRef.current, result.product)
        if (!next.added) {
          if (next.toast) showToast(next.toast)
          return
        }
        clearToast()
        idemKeyRef.current = null // 장바구니 내용이 바뀜 → 새 결제 시도
        cartRef.current = next.cart
        setCart(next.cart)
        flashRow(result.product.id)
      } finally {
        scanningRef.current = false
        setScanning(false)
        focusScanInput()
      }
    },
    [showToast, clearToast, flashRow, focusScanInput]
  )

  const enterShop = useCallback(
    (scanned?: string) => {
      clearToast()
      phaseRef.current = 'scan'
      setPhase('scan')
      modeRef.current = 'shop'
      setMode('shop')
      if (scanned) void lookupCode(scanned)
    },
    [clearToast, lookupCode]
  )

  const enterLookup = useCallback(() => {
    setDigits('')
    setLookup({ status: 'idle' })
    modeRef.current = 'lookup'
    setMode('lookup')
  }, [])

  function handleInputBlur() {
    window.setTimeout(() => {
      if (modeRef.current !== 'shop' || phaseRef.current !== 'scan') return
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

  function handleScan(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const typed = barcode
    setBarcode('')
    void lookupCode(typed)
  }

  function addFromGrid(product: KioskProduct) {
    if (phaseRef.current !== 'scan') return
    const next = addProductToKioskCart(cartRef.current, product)
    if (!next.added) {
      if (next.toast) showToast(next.toast)
      focusScanInput()
      return
    }
    clearToast()
    idemKeyRef.current = null // 장바구니 내용이 바뀜 → 새 결제 시도
    cartRef.current = next.cart
    setCart(next.cart)
    flashRow(product.id)
    focusScanInput()
  }

  function changeQuantity(id: string, delta: number) {
    const next = changeKioskQuantity(cart, id, delta)
    if (next.toast) showToast(next.toast)
    else {
      idemKeyRef.current = null // 장바구니 내용이 바뀜 → 새 결제 시도
      setCart(next.cart)
    }
    focusScanInput()
  }

  function removeItem(id: string) {
    idemKeyRef.current = null // 장바구니 내용이 바뀜 → 새 결제 시도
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
    if (!idemKeyRef.current) idemKeyRef.current = newKioskIdempotencyKey()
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
    submittingRef.current = true
    setPayError(null)

    // 주문은 서버 API(/api/kiosk/checkout → DB 함수 kiosk_checkout)로 처리합니다: 오늘 상품·공개·재고 확인 → 저장 → 재고 차감 → 결제완료·픽업완료가 한 번에,
    // 실패하면 아무것도 저장되지 않습니다. 같은 키로 다시 보내면 처음 만든 주문을 돌려받습니다(replay).
    if (!idemKeyRef.current) idemKeyRef.current = newKioskIdempotencyKey()
    const result = await placeKioskOrder(items, idemKeyRef.current)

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
        case 'idempotency_invalid':
        case 'idempotency_conflict':
          // 이 키로는 다시 보내도 같은 오류가 나므로 버리고, 다음 "주문 접수"는 새 키로 보냅니다
          idemKeyRef.current = null
          setPayError(
            result.kind === 'idempotency_invalid' ? KIOSK_MESSAGES.idempotencyInvalid : KIOSK_MESSAGES.idempotencyConflict
          )
          break
        default:
          // 네트워크/서버 오류: "다시 시도" 모달 (장바구니·키 유지 → 다시 시도해도 주문은 한 번만)
          setFailOpen(true)
      }
      setSubmitting(false)
      submittingRef.current = false
      return
    }

    idemKeyRef.current = null // 주문 완료 → 다음 손님은 새 키
    setOrderNumber(result.orderNumber)
    setPaidTotal(Number.isFinite(result.total) ? result.total : kioskTotal(items))
    setSecondsLeft(RESET_SECONDS)
    phaseRef.current = 'done'
    setPhase('done')
    setSubmitting(false)
    submittingRef.current = false
    void loadProducts()
  }

  function retryPay() {
    setFailOpen(false)
    void confirmPay()
  }

  // ───────── 예약 주문 찾기 ─────────
  const pressDigit = useCallback((d: string) => {
    setDigits((cur) => (cur.length >= LOOKUP_MAX_DIGITS ? cur : cur + d))
    setLookup((s) => (s.status === 'error' ? { status: 'idle' } : s))
  }, [])
  const backspace = useCallback(() => setDigits((cur) => cur.slice(0, -1)), [])
  const clearDigits = useCallback(() => {
    setDigits('')
    setLookup({ status: 'idle' })
  }, [])

  const runLookup = useCallback(async (query: string) => {
    if (lookupBusyRef.current) return
    if (!isLookupQueryValid(query)) {
      setLookup({ status: 'error', message: LOOKUP_ORDER_MESSAGES.invalid })
      return
    }
    lookupBusyRef.current = true
    setLookup({ status: 'loading' })
    const result = await lookupKioskOrders(query)
    lookupBusyRef.current = false
    if (modeRef.current !== 'lookup') return
    if (!result.ok) {
      setLookup({ status: 'error', message: LOOKUP_ORDER_MESSAGES[result.kind] })
      return
    }
    setLookup({ status: 'done', orders: result.orders, query })
  }, [])

  // 물리 키보드: 예약 주문 찾기에서는 숫자·지우기·Enter, 처음 화면에서는 바코드 스캐너 입력을 받아 바로 계산으로
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.ctrlKey || event.metaKey || event.altKey) return
      const target = event.target
      if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) return
      if (modeRef.current === 'lookup') {
        if (/^\d$/.test(event.key)) {
          event.preventDefault()
          pressDigit(event.key)
        } else if (event.key === 'Backspace') {
          event.preventDefault()
          backspace()
        } else if (event.key === 'Enter') {
          event.preventDefault()
          void runLookup(digitsRef.current)
        } else if (event.key === 'Escape') {
          event.preventDefault()
          resetAll()
        }
        return
      }
      if (modeRef.current === 'home') {
        const now = Date.now()
        const scan = homeScanRef.current
        if (event.key === 'Enter') {
          const code = scan.buf
          homeScanRef.current = { buf: '', at: 0 }
          if (code.length >= 6) {
            event.preventDefault()
            enterShop(code)
          }
          return
        }
        if (event.key.length === 1 && /[0-9A-Za-z._-]/.test(event.key)) {
          // 스캐너는 아주 빠르게 입력합니다. 0.3초 넘게 쉬면 새로 시작
          homeScanRef.current = { buf: now - scan.at > 300 ? event.key : scan.buf + event.key, at: now }
        }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [pressDigit, backspace, runLookup, resetAll, enterShop])

  // ───────── 화면 ─────────
  const modeLabel = mode === 'lookup' ? '예약 주문 찾기' : mode === 'shop' ? '매장 상품 계산' : '셀프 계산대'

  const header = (
    <header className={C.header}>
      <span className={C.logoWrap}>
        <span className={C.logoMark}>
          <SproutIcon className="size-6 text-white" />
        </span>
        <span className={C.logoText}>프레시팜</span>
      </span>
      <div className={C.headerRight}>
        <div className="text-right">
          <p className={C.headerMode}>{modeLabel}</p>
          <p className={C.headerDate}>{dateLabel ? `${dateLabel}` : '\u00a0'}</p>
        </div>
        {mode !== 'home' && phase !== 'done' ? (
          <button
            type="button"
            onPointerDown={keepInputFocus}
            onClick={resetAll}
            disabled={submitting}
            className={C.homeBtn}
            data-testid="kiosk-home"
          >
            <HomeIcon className="size-6" strokeWidth={2} />
            처음으로
          </button>
        ) : null}
      </div>
    </header>
  )

  const idleNotice =
    idleLeft !== null ? (
      <div className={C.scrim} data-testid="idle-notice">
        <div role="alertdialog" aria-modal="true" aria-labelledby="kiosk-idle-title" className={C.idleDialog}>
          <p className={C.idleNum} data-testid="idle-seconds">
            {idleLeft}
          </p>
          <h2 id="kiosk-idle-title" className={C.idleTitle}>
            계속 이용하시나요?
          </h2>
          <p className={C.idleSub}>
            {idleLeft}초 뒤 처음 화면으로 돌아가요.
            {cart.length > 0 ? ' 담은 상품도 비워져요.' : ''}
          </p>
          <div className={C.dBtns}>
            <button type="button" onClick={resetAll} className={C.btnSecondary}>
              처음으로
            </button>
            <button
              type="button"
              onClick={() => {
                lastActivityRef.current = Date.now()
                setIdleLeft(null)
                focusScanInput()
              }}
              className={C.btnPrimary}
              data-testid="idle-continue"
            >
              계속하기
            </button>
          </div>
        </div>
      </div>
    ) : null

  // ─── 처음 화면: 2가지 모드 ───
  if (mode === 'home') {
    return (
      <div className={C.root}>
        {header}
        <main className={C.homeBody} data-testid="kiosk-idle">
          <div>
            <h1 className={C.homeTitle}>어떤 걸 도와드릴까요?</h1>
            <p className={C.homeSub}>원하는 메뉴를 눌러 주세요</p>
          </div>
          <div className={C.homeGrid}>
            <button type="button" onClick={enterLookup} className={C.modeCard} data-testid="mode-lookup">
              <span>
                <span className={C.modeIcon}>
                  <ReceiptIcon className="size-11" strokeWidth={1.6} />
                </span>
                <span className={`block ${C.modeTitle}`}>예약 주문 찾기</span>
                <span className={`block ${C.modeDesc}`}>
                  미리 주문하셨나요?
                  <br />
                  전화번호나 픽업 번호로 찾아 결제해요
                </span>
              </span>
              <span className={C.modeGo}>
                주문 찾기
                <ArrowIcon className="size-7" strokeWidth={2.2} />
              </span>
            </button>
            <button type="button" onClick={() => enterShop()} className={C.modeCard} data-testid="mode-shop">
              <span>
                <span className={C.modeIcon}>
                  <ScanIcon className="size-11" strokeWidth={1.6} />
                </span>
                <span className={`block ${C.modeTitle}`}>매장 상품 계산</span>
                <span className={`block ${C.modeDesc}`}>
                  바코드를 찍거나
                  <br />
                  화면에서 상품을 골라 담아요
                </span>
              </span>
              <span className={C.modeGoSecondary}>
                상품 담기
                <ArrowIcon className="size-7" strokeWidth={2.2} />
              </span>
            </button>
          </div>
          <p className={C.homeNote}>바코드를 바로 스캔해도 계산을 시작해요</p>
        </main>
      </div>
    )
  }

  // ─── 예약 주문 찾기 ───
  if (mode === 'lookup') {
    const valid = isLookupQueryValid(digits)
    const hint =
      digits.length === 0
        ? '전화번호 전체, 끝 4자리, 또는 카톡 픽업 번호 4자리'
        : digits.length < 4
          ? `${4 - digits.length}자리 더 입력해 주세요`
          : digits.length > 4 && digits.length < 9
            ? '4자리 또는 전화번호 전체를 입력해 주세요'
            : '\u00a0'
    return (
      <div className={C.root}>
        {header}
        <main className={C.lookupBody}>
          <section className={C.padCol} aria-label="번호 입력">
            <h1 className={C.padTitle}>주문할 때 쓴 번호를 입력해 주세요</h1>
            <p className={C.padSub}>예약 주문을 찾아 결제할 금액을 알려 드려요</p>
            <div className={C.display} aria-live="polite" data-testid="lookup-display">
              {digits ? formatLookupDigits(digits) : <span className={C.displayEmpty}>번호를 눌러 주세요</span>}
            </div>
            <p className={C.displayHint}>{hint}</p>
            <div className={C.keypad}>
              {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
                <button key={d} type="button" onClick={() => pressDigit(d)} className={C.key} data-testid={`key-${d}`}>
                  {d}
                </button>
              ))}
              <button type="button" onClick={clearDigits} className={C.keyFn}>
                전체 지우기
              </button>
              <button type="button" onClick={() => pressDigit('0')} className={C.key} data-testid="key-0">
                0
              </button>
              <button type="button" onClick={backspace} className={C.keyFn} aria-label="한 자리 지우기">
                <BackspaceIcon className="mx-auto size-9" strokeWidth={1.8} />
              </button>
            </div>
            <button
              type="button"
              onClick={() => void runLookup(digits)}
              disabled={!valid || lookup.status === 'loading'}
              className={C.findBtn}
              data-testid="lookup-submit"
            >
              {lookup.status === 'loading' ? (
                <>
                  <SpinnerIcon className={C.spinner} strokeWidth={2.4} />
                  찾는 중이에요
                </>
              ) : (
                <>
                  <SearchIcon className="size-8" strokeWidth={2.2} />
                  주문 찾기
                </>
              )}
            </button>
          </section>

          <section className={C.resultCol} aria-label="찾은 주문" data-testid="lookup-results">
            {lookup.status === 'error' ? (
              <p role="alert" className={C.lookupErr}>
                {lookup.message}
              </p>
            ) : lookup.status === 'done' && lookup.orders.length > 0 ? (
              <>
                <div className={C.resultHead}>
                  <h2 className={C.resultTitle}>찾은 주문</h2>
                  <p className={C.resultCount}>{lookup.orders.length}건</p>
                </div>
                {lookup.orders.map((order) => (
                  <FoundOrderCard key={order.order_number} order={order} />
                ))}
              </>
            ) : lookup.status === 'done' ? (
              <div className={C.resultEmpty} data-testid="lookup-none">
                <span className={C.resultEmptyIcon}>
                  <AlertIcon className="size-12" strokeWidth={1.7} />
                </span>
                <h2 className={C.resultEmptyTitle}>주문을 찾지 못했어요</h2>
                <p className={C.resultEmptySub}>
                  어제·오늘 주문만 찾을 수 있어요.
                  <br />
                  번호를 다시 확인하거나 직원에게 문의해 주세요.
                </p>
              </div>
            ) : (
              <div className={C.resultEmpty}>
                <span className={C.resultEmptyIcon}>
                  <ReceiptIcon className="size-12" strokeWidth={1.6} />
                </span>
                <h2 className={C.resultEmptyTitle}>예약 주문을 찾아 드려요</h2>
                <p className={C.resultEmptySub}>
                  주문 내용과 결제할 금액이 여기에 나와요.
                  <br />
                  결제는 옆 카드 단말기에서 해 주세요.
                </p>
              </div>
            )}
          </section>
        </main>
        {idleNotice}
      </div>
    )
  }

  // ─── 매장 상품 계산 · 완료 (전체 화면) ───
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
          <p className={C.doneGuide} data-testid="done-guide">
            <CardIcon className={C.doneGuideIcon} strokeWidth={1.8} />
            옆 카드 단말기에서 결제한 뒤 직원에게 확인해 주세요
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
            <button type="button" onClick={resetAll} className={C.nextBtn}>
              다음 손님
            </button>
          </div>
        </main>
      </div>
    )
  }

  // ─── 매장 상품 계산 ───
  const inCart = new Map(cart.map((item) => [item.id, item.quantity]))
  return (
    <div className={C.root}>
      {header}

      <div className={C.body}>
        <main className={C.main}>
          {/* 바코드 입력 (스캐너가 Enter까지 보냄) */}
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
                placeholder="바코드를 스캔하거나 아래에서 상품을 눌러 주세요"
                className={errorShake ? `${C.input} ${C.inputError}` : C.input}
              />
            </div>
            <button type="submit" onPointerDown={keepInputFocus} disabled={scanning} className={C.confirmBtn}>
              {scanning ? '조회 중' : '확인'}
            </button>
          </form>

          <div className={C.gridHead}>
            <h2 className={C.gridTitle}>오늘의 상품</h2>
            <p className={C.gridSub}>눌러서 담기</p>
          </div>
          {products === null && !productsError ? (
            <div className={C.grid} aria-busy="true">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="h-[260px] rounded-[20px] bg-surface ring-1 ring-line-soft" />
              ))}
            </div>
          ) : products === null || products.length === 0 ? (
            <section className={C.gridEmpty} data-testid="grid-empty">
              <ScanIcon className="size-20 text-accent" strokeWidth={1.5} />
              <h3 className={C.gridEmptyTitle}>
                {productsError ? '상품 목록을 불러오지 못했어요' : '화면에서 고를 수 있는 상품이 없어요'}
              </h3>
              <p className={C.gridEmptySub}>상품 바코드를 스캔해 주세요</p>
              {productsError ? (
                <button
                  type="button"
                  onPointerDown={keepInputFocus}
                  onClick={() => void loadProducts()}
                  className={`${C.btnSecondary} mt-6 inline-flex items-center gap-2 px-8`}
                >
                  <RefreshIcon className="size-6" strokeWidth={2} />
                  다시 불러오기
                </button>
              ) : null}
            </section>
          ) : (
            <ul className={C.grid} data-testid="kiosk-grid">
              {products.map((p) => {
                const qty = inCart.get(p.id) ?? 0
                const soldOut = p.stock <= 0
                return (
                  <li key={p.id} className="min-w-0">
                    <button
                      type="button"
                      onPointerDown={keepInputFocus}
                      onClick={() => addFromGrid(p)}
                      aria-label={`${p.name} ${formatWon(p.price)} 담기${soldOut ? ' (품절)' : ''}`}
                      className={`${C.tile} w-full${soldOut ? ` ${C.tileSoldOut}` : ''}${qty > 0 ? ` ${C.tileInCart}` : ''}`}
                      data-testid="grid-item"
                    >
                      <ProductImage src={p.image_url} alt="" className={C.tileImg} iconClassName="size-10" />
                      {qty > 0 ? <span className={C.tileBadge}>{qty}</span> : null}
                      {soldOut ? <span className={C.tileSoldOutTag}>품절</span> : null}
                      <span className={C.tileName}>{p.name}</span>
                      <span className={C.tileBottom}>
                        <span className={C.tilePrice}>{formatWon(p.price)}</span>
                        {!soldOut && p.stock <= 5 ? <span className={C.tileStockLow}>{p.stock}개 남음</span> : null}
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}

          {/* 오류 토스트 (입력칸 아래, 목록을 밀지 않음) */}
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

        {/* 담은 상품 + 합계 (가로: 오른쪽, 세로: 아래) */}
        <aside className={C.aside} aria-label="담은 상품">
          <div className={C.asideHead}>
            <h2 className={C.asideTitle}>담은 상품</h2>
            <p className={C.asideCount}>{cart.length}종</p>
          </div>
          {cart.length === 0 ? (
            <div className={C.cartEmpty}>
              <span>
                바코드를 스캔하거나
                <br />
                상품을 눌러 담아 주세요
              </span>
            </div>
          ) : (
            <ul className={C.cartList} data-testid="kiosk-cart">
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
                    <ProductImage src={item.image_url} alt={item.name} className={C.thumb} iconClassName="size-7" />
                    <div className={C.rowBody}>
                      <div className={C.rowTop}>
                        <div className="min-w-0">
                          <p className={C.name} data-testid="row-name">
                            {item.name}
                          </p>
                          <p className={C.unit} data-testid="row-unit">
                            개당 {formatWon(item.price)}
                          </p>
                        </div>
                        <button
                          type="button"
                          onPointerDown={keepInputFocus}
                          onClick={() => removeItem(item.id)}
                          className={C.del}
                          aria-label={`${item.name} 삭제`}
                        >
                          <TrashIcon className="size-6" strokeWidth={1.8} />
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
                            <MinusIcon className="size-6" strokeWidth={2.2} />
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
                            <PlusIcon className="size-6" strokeWidth={2.2} />
                          </button>
                        </div>
                        <p className={C.lineTotal} data-testid="row-total">
                          {formatWon(item.price * item.quantity)}
                        </p>
                      </div>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
          <div className={C.footer}>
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
                data-testid="kiosk-pay"
              >
                계산하기
              </button>
            </div>
          </div>
        </aside>
      </div>

      {phase === 'pay' && failOpen ? (
        /* 접수 실패 모달 (결제 안내 창을 교체, 장바구니 유지) */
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
              네트워크 연결이 불안정한 것 같아요. 담은 상품은 그대로 있으니 다시 시도해 주세요. 다시 시도해도 주문은 한
              번만 접수돼요. 계속 안 되면 직원을 불러 주세요.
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
        /* 결제 안내 */
        <div className={C.scrim}>
          <div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="kiosk-pay-title"
            tabIndex={-1}
            className={C.dialog}
            data-testid="pay-dialog"
          >
            <p className={C.dEyebrow}>계산하기</p>
            <h2 id="kiosk-pay-title" className={C.dTitle}>
              주문을 접수할까요?
            </h2>
            <div className={C.dGuide}>
              <p className={C.dGuideRow}>
                <CheckIcon className={C.dGuideIcon} strokeWidth={2.2} />
                <span>주문을 접수하면 주문번호가 나와요.</span>
              </p>
              <p className={C.dGuideRow}>
                <CardIcon className={C.dGuideIcon} strokeWidth={1.8} />
                <span>옆 카드 단말기에서 결제한 뒤 직원에게 확인해 주세요.</span>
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
              <button
                type="button"
                onClick={() => void confirmPay()}
                disabled={submitting}
                className={C.btnPrimary}
                data-testid="pay-confirm"
              >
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
      {idleNotice}
    </div>
  )
}
