import { createClient } from '@/lib/supabase'
import type { BarcodeProduct } from '@/lib/barcode-lookup'

// 키오스크 "매장 상품 계산" 화면의 오늘 상품 목록
// 스토어와 같은 public_products() RPC만 씁니다. (테이블에 직접 접근하지 않습니다)
//  = 활성 + 판매일이 오늘(한국 시간) + 공개 시각이 지난 상품, 정렬도 스토어와 같음

export type KioskProduct = BarcodeProduct & { barcode: string | null }

export type KioskProductsResult = { ok: true; products: KioskProduct[] } | { ok: false }

type Row = {
  id: string
  name: string
  price: number | string
  stock: number | string
  image_url: string | null
  barcode: string | null
}

const TIMEOUT_MS = 8000

export async function listKioskProducts(): Promise<KioskProductsResult> {
  try {
    const supabase = createClient()
    const request = supabase.rpc('public_products').select('id, name, price, stock, image_url, barcode')
    const result = await Promise.race([
      request,
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), TIMEOUT_MS)),
    ])
    if (result.error) return { ok: false }
    const rows = (result.data ?? []) as Row[]
    return {
      ok: true,
      products: rows.map((r) => ({
        id: String(r.id),
        name: String(r.name ?? ''),
        price: Number(r.price),
        stock: Math.max(0, Number(r.stock) || 0),
        image_url: r.image_url ?? null,
        barcode: r.barcode ?? null,
      })),
    }
  } catch {
    return { ok: false }
  }
}
