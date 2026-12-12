import {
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
} from '@/lib/admin-api'
import { normalizeList } from '@/lib/kakao/server'

/** PATCH /api/admin/templates/:id — name, description, default_price, default_stock, cost_price, tax_type, image | image_url */
export async function PATCH(request: Request, ctx: RouteContext<'/api/admin/templates/[id]'>) {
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
    if (fields.default_price !== undefined) patch.default_price = int(fields.default_price, 'default_price') ?? null
    if (fields.default_stock !== undefined) patch.default_stock = int(fields.default_stock, 'default_stock') ?? null
    if (fields.cost_price !== undefined) patch.cost_price = int(fields.cost_price, 'cost_price') ?? null
    const tax = taxType(fields.tax_type)
    if (tax !== undefined) patch.tax_type = tax
    if (fields.aliases !== undefined) patch.aliases = normalizeList(fields.aliases)
    const code = barcodeValue(fields.barcode)
    if (code !== undefined) patch.barcode = code
    if (fields.image_url !== undefined) patch.image_url = str(fields.image_url) ?? null
    Object.assign(patch, readDetails(fields, null, true))
    const b64 = str(fields.image ?? fields.image_base64)
    if (file || b64) patch.image_url = await uploadImage(supabase, { file, base64: b64, mime: str(fields.image_type) }, 'templates')
    if (Object.keys(patch).length === 0) return fail(400, 'nothing to update')

    const { data, error } = await supabase.from('product_templates').update(patch).eq('id', id).select('*').maybeSingle()
    if (error) return fail(500, error.message)
    if (!data) return fail(404, 'template not found')
    return json({ template: data })
  } catch (e) {
    return fail(400, errorMessage(e))
  }
}

/** DELETE /api/admin/templates/:id — 템플릿만 지우고, 이미 만든 판매 상품은 그대로 둡니다 */
export async function DELETE(request: Request, ctx: RouteContext<'/api/admin/templates/[id]'>) {
  const denied = await requireAdmin(request)
  if (denied) return denied
  const { id } = await ctx.params
  try {
    const supabase = serverSupabase()
    const { data, error } = await supabase.from('product_templates').delete().eq('id', id).select('id')
    if (error) return fail(500, error.message)
    if (!data || data.length === 0) return fail(404, 'template not found')
    return json({ deleted: id })
  } catch (e) {
    return fail(500, errorMessage(e))
  }
}
