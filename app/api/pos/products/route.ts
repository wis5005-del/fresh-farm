import { errorMessage, fail, json, requireAdmin, serverSupabase } from '@/lib/admin-api'
import type { PosProduct } from '@/lib/pos'

/**
 * GET /api/pos/products — 오늘(한국 시간) 판매 상품 (스토어·키오스크와 같은 기준: public_products)
 * 활성 + 판매일 오늘 + 공개 시각 지남. 바코드·재고 포함.
 */
export async function GET(request: Request) {
  const denied = await requireAdmin(request)
  if (denied) return denied
  try {
    const { data, error } = await serverSupabase().rpc('public_products').select('id, name, price, stock, barcode, image_url')
    if (error) return fail(500, error.message)
    const products: PosProduct[] = ((data ?? []) as Record<string, unknown>[]).map((r) => ({
      id: String(r.id),
      name: String(r.name ?? ''),
      price: Number(r.price) || 0,
      stock: Math.max(0, Number(r.stock) || 0),
      barcode: (r.barcode as string | null) ?? null,
      image_url: (r.image_url as string | null) ?? null,
    }))
    return json({ products })
  } catch (e) {
    return fail(500, errorMessage(e))
  }
}
