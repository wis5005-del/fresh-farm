import { createClient } from '@/lib/supabase'

// 키오스크 바코드 조회 (유일한 조회 지점)
// 스토어와 똑같이 public_products() RPC만 씁니다. (테이블에 직접 접근하지 않습니다)
//  = 활성(is_active) + 판매일이 오늘(한국 시간, DB 시계) + 공개 시각이 없거나 이미 지난 상품
// 나중에 재고 관리 테이블이 따로 생기면 이 파일만 바꾸고 BarcodeLookupResult 모양은 유지하세요.

export type BarcodeProduct = {
  id: string
  name: string
  price: number
  stock: number
  image_url: string | null
}

export type BarcodeLookupErrorKind =
  | 'empty'
  | 'notOnSale'
  | 'ambiguous'
  | 'soldOut'
  | 'failed'
  | 'unavailable'

export type BarcodeLookupResult =
  | { ok: true; product: BarcodeProduct }
  | {
      ok: false
      kind: BarcodeLookupErrorKind
      message: string
      /** 입력된(정리된) 바코드 */
      code: string
      /** 상품을 특정할 수 있을 때만 (오늘 판매 안 함, 품절) */
      productName?: string
    }

type ProductBarcodeRow = {
  id: string
  name: string
  price: number | string
  stock: number | string
  image_url: string | null
}

const LOOKUP_TIMEOUT_MS = 8000

export const LOOKUP_MESSAGES: Record<BarcodeLookupErrorKind, string> = {
  empty: '바코드를 입력해 주세요',
  // 공개 함수는 "오늘 판매 중인 상품"만 보여 주므로, 없는 바코드와 다른 날·공개 전 상품을 구분할 수 없어요
  notOnSale: '오늘 판매하는 상품이 아니에요',
  ambiguous: '같은 바코드 상품이 여러 개예요',
  soldOut: '품절된 상품이에요',
  failed: '상품을 불러오지 못했어요',
  unavailable: '바코드를 조회할 수 없어요',
}

export function normalizeBarcode(raw: string) {
  return raw.replace(/[\u0000-\u001F\u007F]/g, '').trim()
}

function withTimeout<T>(promise: PromiseLike<T>, ms: number) {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), ms)
    Promise.resolve(promise).then(
      (value) => {
        clearTimeout(timer)
        resolve(value)
      },
      (error: unknown) => {
        clearTimeout(timer)
        reject(error)
      }
    )
  })
}

function fail(kind: BarcodeLookupErrorKind, code: string, productName?: string): BarcodeLookupResult {
  return { ok: false, kind, message: LOOKUP_MESSAGES[kind], code, productName }
}

function failureKind(errorMessage: string): BarcodeLookupErrorKind {
  if (/barcode/i.test(errorMessage) && /column|schema cache/i.test(errorMessage)) {
    return 'unavailable'
  }
  return 'failed'
}

export function resolveBarcodeRows(rows: ProductBarcodeRow[], code: string): BarcodeLookupResult {
  if (rows.length === 0) return fail('notOnSale', code)
  if (rows.length > 1) return fail('ambiguous', code)

  const row = rows[0]
  const name = String(row.name ?? '')
  const stock = Number(row.stock)
  if (!(stock > 0)) return fail('soldOut', code, name)

  return {
    ok: true,
    product: {
      id: String(row.id),
      name,
      price: Number(row.price),
      stock,
      image_url: row.image_url ?? null,
    },
  }
}

export async function lookupProductByBarcode(raw: string): Promise<BarcodeLookupResult> {
  const code = normalizeBarcode(raw)
  if (!code) return fail('empty', code)

  try {
    const supabase = createClient()

    // 오늘 공개된 상품 중에서 찾기 (스토어 목록과 같은 기준)
    const { data, error } = await withTimeout(
      supabase
        .rpc('public_products')
        .select('id, name, price, stock, image_url')
        .eq('barcode', code),
      LOOKUP_TIMEOUT_MS
    )
    if (error) return fail(failureKind(error.message || ''), code)

    return resolveBarcodeRows((data ?? []) as ProductBarcodeRow[], code)
  } catch (error) {
    const message = error instanceof Error ? error.message : ''
    return fail(failureKind(message), code)
  }
}
