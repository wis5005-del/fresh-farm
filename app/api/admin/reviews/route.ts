import { errorMessage, fail, json, parseBody, requireAdmin, serverSupabase, str, uploadImage } from '@/lib/admin-api'
import { reviewFields } from '@/lib/reviews-api'

/** GET /api/admin/reviews — 숨긴 것까지 전체 후기 (최신순) */
export async function GET(request: Request) {
  const denied = await requireAdmin(request)
  if (denied) return denied
  try {
    const { data, error } = await serverSupabase()
      .from('reviews')
      .select('*')
      .order('sort_order', { ascending: true, nullsFirst: false })
      .order('created_at', { ascending: false })
      .limit(500)
    if (error) return fail(500, error.message)
    return json({ reviews: data })
  } catch (e) {
    return fail(500, errorMessage(e))
  }
}

/**
 * POST /api/admin/reviews
 * { body, author_name?, product_name?, product_id?, image_url? | image(base64), is_visible?, source? }
 */
export async function POST(request: Request) {
  const denied = await requireAdmin(request)
  if (denied) return denied
  try {
    const { fields, file } = await parseBody(request)
    const supabase = serverSupabase()
    const row = reviewFields(fields, false)
    const b64 = str(fields.image ?? fields.image_base64)
    if (file || b64) row.image_url = await uploadImage(supabase, { file, base64: b64, mime: str(fields.image_type) }, 'reviews')
    const { data, error } = await supabase.from('reviews').insert(row).select('*').single()
    if (error) return fail(500, error.message)
    return json({ review: data }, 201)
  } catch (e) {
    return fail(400, errorMessage(e))
  }
}
