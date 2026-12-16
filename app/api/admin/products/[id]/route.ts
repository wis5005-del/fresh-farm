import {
  bool,
  date,
  errorMessage,
  fail,
  int,
  json,
  parseBody,
  requireAdmin,
  serverSupabase,
  str,
  taxType,
  uploadImage,
  readDetails,
  barcodeValue,
  barcodeConflict,
  readDisplayFields,
  checkOriginalPrice
} from '@/lib/admin-api'
import { parsePublishAt, todayKST } from '@/lib/kst'
import { normalizeList } from '@/lib/kakao/server'

/**
 * PATCH /api/admin/products/:id
 * 바꿀 필드만 보내세요: barcode(빈 값/null = 지우기, 같은 판매일 중복이면 409), name, description, price, stock, cost_price(원, null=지우기), tax_type('taxable'|'exempt'), is_active, sale_date, sort_order,
 * publish_at(ISO | "HH:MM" KST | null 또는 "now" = 바로 공개로 되돌리기),
 * image(base64) 또는 image_url(문자열, null이면 사진 삭제)
 */
export async function PATCH(request: Request, ctx: RouteContext<'/api/admin/products/[id]'>) {
  const denied = await requireAdmin(request)
  if (denied) return denied
  const { id } = await ctx.params

  try {
    const { fields, file } = await parseBody(request)
    const supabase = serverSupabase()
    const patch: Record<string, unknown> = {}

    if (fields.name !== undefined) {
      const name = str(fields.name)
      if (!name) return fail(400, 'name cannot be empty')
      patch.name = name
    }
    if (fields.description !== undefined) patch.description = str(fields.description) ?? null
    const price = int(fields.price, 'price')
    if (price !== undefined) patch.price = price
    const stock = int(fields.stock, 'stock')
    if (stock !== undefined) patch.stock = stock
    if (fields.cost_price !== undefined) patch.cost_price = int(fields.cost_price, 'cost_price') ?? null
    const tax = taxType(fields.tax_type)
    if (tax !== undefined) patch.tax_type = tax
    const active = bool(fields.is_active)
    if (active !== undefined) patch.is_active = active
    const todayOnly = bool(fields.today_only)
    if (todayOnly !== undefined) patch.today_only = todayOnly
    Object.assign(patch, readDetails(fields, null, true))
    Object.assign(patch, readDisplayFields(fields))
    if (patch.original_price !== undefined && patch.original_price !== null) {
      let basePrice = patch.price
      if (basePrice === undefined) {
        const { data: cur } = await supabase.from('products').select('price').eq('id', id).maybeSingle()
        basePrice = cur?.price
      }
      checkOriginalPrice(patch.original_price, basePrice)
    }
    const saleDate = date(fields.sale_date)
    if (saleDate !== undefined) patch.sale_date = saleDate
    const sortOrder = int(fields.sort_order, 'sort_order')
    if (sortOrder !== undefined) patch.sort_order = sortOrder
    if (fields.publish_at !== undefined) {
      // "HH:MM"은 판매일 기준이라, 판매일을 같이 바꾸지 않으면 현재 판매일을 조회합니다
      let base = saleDate
      if (!base) {
        const { data: cur, error: curErr } = await supabase.from('products').select('sale_date').eq('id', id).maybeSingle()
        if (curErr) return fail(500, curErr.message)
        if (!cur) return fail(404, 'product not found')
        base = (cur.sale_date as string | null) ?? undefined
      }
      patch.publish_at = parsePublishAt(fields.publish_at, base ?? todayKST())
    }
    if (fields.aliases !== undefined) patch.aliases = normalizeList(fields.aliases)
    const code = barcodeValue(fields.barcode)
    if (code !== undefined) patch.barcode = code
    // 바코드나 판매일이 바뀌면 같은 날 같은 바코드가 있는지 확인
    if (code !== null && (code !== undefined || saleDate !== undefined)) {
      const { data: cur, error: curErr } = await supabase.from('products').select('sale_date, barcode').eq('id', id).maybeSingle()
      if (curErr) return fail(500, curErr.message)
      if (!cur) return fail(404, 'product not found')
      const dup = await barcodeConflict(supabase, code ?? (cur.barcode as string | null), saleDate ?? (cur.sale_date as string | null), id)
      if (dup) return fail(409, `barcode_conflict: ${dup}`)
    }
    if (fields.image_url !== undefined) patch.image_url = str(fields.image_url) ?? null
    const b64 = str(fields.image ?? fields.image_base64)
    if (file || b64) patch.image_url = await uploadImage(supabase, { file, base64: b64, mime: str(fields.image_type) }, 'products')

    if (Object.keys(patch).length === 0) {
      if (str(fields.apply_to_orders)) {
        const { data: cur } = await supabase.from('products').select('cost_price').eq('id', id).maybeSingle()
        if (cur) patch.cost_price = cur.cost_price
      }
      if (Object.keys(patch).length === 0) return fail(400, 'nothing to update')
    }

    const { data, error } = await supabase.from('products').update(patch).eq('id', id).select('*').maybeSingle()
    if (error) return fail(500, error.message)
    if (!data) return fail(404, 'product not found')

    // apply_to_orders: "missing"(매입가 빈 주문 항목만 채움) | "all"(이 상품의 모든 주문 항목 덮어씀)
    const apply = str(fields.apply_to_orders)
    let applied: number | undefined
    if (apply === 'missing' || apply === 'all') {
      const r = await supabase.rpc('apply_product_cost_to_orders', {
        p_product_id: id,
        p_cost_price: data.cost_price ?? null,
        p_tax_type: data.tax_type ?? null,
        p_only_missing: apply === 'missing',
      })
      if (r.error) return json({ product: data, apply_error: r.error.message })
      applied = Number(r.data) || 0
    }
    return json({ product: data, ...(applied !== undefined ? { applied_order_items: applied } : {}) })
  } catch (e) {
    return fail(400, errorMessage(e))
  }
}

/** DELETE /api/admin/products/:id  (주문에 쓰인 상품은 삭제 대신 is_active=false 권장) */
export async function DELETE(request: Request, ctx: RouteContext<'/api/admin/products/[id]'>) {
  const denied = await requireAdmin(request)
  if (denied) return denied
  const { id } = await ctx.params

  try {
    const supabase = serverSupabase()
    const { data, error } = await supabase.from('products').delete().eq('id', id).select('id')
    if (error) {
      if (error.code === '23503') {
        return fail(409, 'product is referenced by orders; deactivate it instead (PATCH is_active=false)')
      }
      return fail(500, error.message)
    }
    if (!data || data.length === 0) return fail(404, 'product not found')
    return json({ deleted: id })
  } catch (e) {
    return fail(500, errorMessage(e))
  }
}
