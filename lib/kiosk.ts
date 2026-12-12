import type { BarcodeLookupResult, BarcodeProduct } from '@/lib/barcode-lookup'

export type KioskCartItem = BarcodeProduct & {
  quantity: number
}

/** 입력칸 아래 어두운 토스트 (가벼운 오류) */
export type KioskToast = {
  icon: 'alert' | 'ban'
  title: string
  sub?: string
}

export function formatWon(amount: number) {
  return `${amount.toLocaleString('ko-KR')}원`
}

function hasBatchim(word: string) {
  const trimmed = word.trim()
  if (!trimmed) return false
  const last = trimmed.charCodeAt(trimmed.length - 1)
  if (last < 0xac00 || last > 0xd7a3) return false
  return (last - 0xac00) % 28 !== 0
}

/** 은/는 */
export function topicParticle(word: string) {
  return hasBatchim(word) ? '은' : '는'
}

/** 주문 함수(place_order)가 한 상품에 허용하는 최대 수량 */
export const MAX_QUANTITY = 99

/** 한 상품을 담을 수 있는 최대 수량 (재고와 99 중 작은 값) */
export function maxQuantityFor(item: { stock: number }) {
  return Math.min(item.stock, MAX_QUANTITY)
}

export function stockToast(name: string, stock: number): KioskToast {
  return { icon: 'alert', title: `남은 수량은 ${stock}개예요`, sub: name }
}

function limitToast(name: string, stock: number): KioskToast {
  return stock > MAX_QUANTITY
    ? { icon: 'alert', title: `한 번에 ${MAX_QUANTITY}개까지 담을 수 있어요`, sub: name }
    : stockToast(name, stock)
}

export function outOfStockMessage(name: string, left: number) {
  return left <= 0
    ? `${name}${topicParticle(name)} 품절됐어요. 목록에서 빼 주세요.`
    : `${name}의 남은 수량은 ${left}개예요. 수량을 줄여 주세요.`
}

export function insufficientStockMessage(name: string, stock: number) {
  return outOfStockMessage(name, stock)
}

/** 바코드 조회 실패 → 토스트 문구 (스펙 §4-6 표) */
export function lookupErrorToast(result: Extract<BarcodeLookupResult, { ok: false }>): KioskToast {
  const name = result.productName
  switch (result.kind) {
    case 'notOnSale':
      return { icon: 'ban', title: result.message, sub: `${name ?? result.code} · 직원에게 문의해 주세요` }
    case 'soldOut':
      return {
        icon: 'ban',
        title: result.message,
        sub: name ? `${name}${topicParticle(name)} 지금 담을 수 없어요` : undefined,
      }
    case 'ambiguous':
      return { icon: 'alert', title: result.message, sub: '직원에게 문의해 주세요' }
    case 'empty':
      return { icon: 'alert', title: result.message }
    case 'unavailable':
      return { icon: 'alert', title: result.message, sub: '관리자에게 문의해 주세요' }
    default:
      return { icon: 'alert', title: result.message, sub: '잠시 후 다시 스캔해 주세요' }
  }
}

export const KIOSK_MESSAGES = {
  // 아래 두 개는 "다시 시도" 모달로 보여줍니다
  orderFailed: '주문을 접수하지 못했어요',
  itemsFailed: '주문 상품을 저장하지 못했어요',
  // 아래는 결제 안내 창 안 빨간 상자
  emptyCart: '담긴 상품이 없어요',
  badQuantity: '수량이 올바르지 않아요',
  unavailable: '지금 주문할 수 없는 상품이 있어요',
  invalidOrder: '주문 정보를 처리하지 못했어요. 직원에게 문의해 주세요',
  notPublished: '아직 판매 전인 상품이 있어요',
  notOnSaleNow: '지금 판매하지 않는 상품이 있어요',
  idempotencyInvalid: '주문 요청이 올바르지 않아요. 다시 시도해 주세요. 계속 안 되면 직원을 불러 주세요',
  idempotencyConflict: '이전 주문 요청과 겹쳐서 접수하지 못했어요. 다시 시도해 주세요. 계속 안 되면 직원을 불러 주세요',
} as const

export function addProductToKioskCart(
  cart: KioskCartItem[],
  product: BarcodeProduct
): { cart: KioskCartItem[]; added: boolean; toast: KioskToast | null } {
  if (product.stock <= 0) {
    return {
      cart,
      added: false,
      toast: { icon: 'ban', title: '품절된 상품이에요', sub: `${product.name}${topicParticle(product.name)} 지금 담을 수 없어요` },
    }
  }

  const existing = cart.find((item) => item.id === product.id)
  if (existing && existing.quantity >= maxQuantityFor(product)) {
    return { cart, added: false, toast: limitToast(product.name, product.stock) }
  }

  const nextItem: KioskCartItem = {
    ...product,
    quantity: existing ? existing.quantity + 1 : 1,
  }

  // 새로 담거나 다시 스캔한 상품은 맨 위로
  return {
    cart: [nextItem, ...cart.filter((item) => item.id !== product.id)],
    added: true,
    toast: null,
  }
}

/** 수량 +/-. 1 미만으로는 내려가지 않고(삭제는 따로), 재고를 넘지 않습니다. */
export function changeKioskQuantity(
  cart: KioskCartItem[],
  id: string,
  delta: number
): { cart: KioskCartItem[]; toast: KioskToast | null } {
  const item = cart.find((row) => row.id === id)
  if (!item) return { cart, toast: null }
  const next = item.quantity + delta
  if (next < 1) return { cart, toast: null }
  if (next > maxQuantityFor(item)) return { cart, toast: limitToast(item.name, item.stock) }
  return {
    cart: cart.map((row) => (row.id === id ? { ...row, quantity: next } : row)),
    toast: null,
  }
}

export function removeKioskItem(cart: KioskCartItem[], id: string) {
  return cart.filter((item) => item.id !== id)
}

export function kioskTotal(cart: KioskCartItem[]) {
  return cart.reduce((sum, item) => sum + item.price * item.quantity, 0)
}

export function kioskCount(cart: KioskCartItem[]) {
  return cart.reduce((sum, item) => sum + item.quantity, 0)
}

export function validateKioskCart(cart: KioskCartItem[]) {
  if (cart.length === 0) return KIOSK_MESSAGES.emptyCart
  for (const item of cart) {
    if (!Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > MAX_QUANTITY) {
      return KIOSK_MESSAGES.badQuantity
    }
    if (item.quantity > item.stock) return insufficientStockMessage(item.name, item.stock)
  }
  return null
}
