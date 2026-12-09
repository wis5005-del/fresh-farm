import { errorMessage, fail, json, requireAdmin, serverSupabase, uploadImage } from '@/lib/admin-api'

/** POST /api/admin/upload  (multipart: file, folder=products|templates|reviews) → { url } */
export async function POST(request: Request) {
  const denied = await requireAdmin(request)
  if (denied) return denied
  try {
    const form = await request.formData()
    const file = form.get('file')
    const f = form.get('folder')
    const folder = f === 'templates' ? 'templates' : f === 'reviews' ? 'reviews' : 'products'
    if (!(file instanceof File)) return fail(400, 'file is required')
    const url = await uploadImage(serverSupabase(), { file }, folder)
    return json({ url }, 201)
  } catch (e) {
    return fail(400, errorMessage(e))
  }
}
