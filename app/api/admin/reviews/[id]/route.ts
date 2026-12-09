import { errorMessage, fail, json, parseBody, requireAdmin, serverSupabase, str, uploadImage } from '@/lib/admin-api'
import { reviewFields } from '@/lib/reviews-api'

/** PATCH /api/admin/reviews/:id — 바꿀 필드만 (is_visible로 숨기기/보이기) */
export async function PATCH(request: Request, ctx: RouteContext<'/api/admin/reviews/[id]'>) {
  const denied = await requireAdmin(request)
  if (denied) return denied
  const { id } = await ctx.params
  try {
    const { fields, file } = await parseBody(request)
    const supabase = serverSupabase()
    const patch = reviewFields(fields, true)
    const b64 = str(fields.image ?? fields.image_base64)
    if (file || b64) patch.image_url = await uploadImage(supabase, { file, base64: b64, mime: str(fields.image_type) }, 'reviews')
    if (Object.keys(patch).length === 0) return fail(400, 'nothing to update')
    const { data, error } = await supabase.from('reviews').update(patch).eq('id', id).select('*').maybeSingle()
    if (error) return fail(500, error.message)
    if (!data) return fail(404, 'review not found')
    return json({ review: data })
  } catch (e) {
    return fail(400, errorMessage(e))
  }
}

/** DELETE /api/admin/reviews/:id */
export async function DELETE(request: Request, ctx: RouteContext<'/api/admin/reviews/[id]'>) {
  const denied = await requireAdmin(request)
  if (denied) return denied
  const { id } = await ctx.params
  try {
    const { data, error } = await serverSupabase().from('reviews').delete().eq('id', id).select('id')
    if (error) return fail(500, error.message)
    if (!data || data.length === 0) return fail(404, 'review not found')
    return json({ deleted: id })
  } catch (e) {
    return fail(500, errorMessage(e))
  }
}
