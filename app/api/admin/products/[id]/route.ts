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
  uploadImage,
} from '@/lib/admin-api'

/**
 * PATCH /api/admin/products/:id
 * 바꿀 필드만 보내세요: name, description, price, stock, is_active, sale_date, sort_order,
 * image(base64) 또는 image_url(문자열, null이면 사진 삭제)
 */
export async function PATCH(request: Request, ctx: RouteContext<'/api/admin/products/[id]'>) {
  const denied = requireAdmin(request)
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
    const active = bool(fields.is_active)
    if (active !== undefined) patch.is_active = active
    const saleDate = date(fields.sale_date)
    if (saleDate !== undefined) patch.sale_date = saleDate
    const sortOrder = int(fields.sort_order, 'sort_order')
    if (sortOrder !== undefined) patch.sort_order = sortOrder
    if (fields.image_url !== undefined) patch.image_url = str(fields.image_url) ?? null
    const b64 = str(fields.image ?? fields.image_base64)
    if (file || b64) patch.image_url = await uploadImage(supabase, { file, base64: b64, mime: str(fields.image_type) }, 'products')

    if (Object.keys(patch).length === 0) return fail(400, 'nothing to update')

    const { data, error } = await supabase.from('products').update(patch).eq('id', id).select('*').maybeSingle()
    if (error) return fail(500, error.message)
    if (!data) return fail(404, 'product not found')
    return json({ product: data })
  } catch (e) {
    return fail(400, errorMessage(e))
  }
}

/** DELETE /api/admin/products/:id  (주문에 쓰인 상품은 삭제 대신 is_active=false 권장) */
export async function DELETE(request: Request, ctx: RouteContext<'/api/admin/products/[id]'>) {
  const denied = requireAdmin(request)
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
