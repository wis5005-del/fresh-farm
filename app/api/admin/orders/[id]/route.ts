import { errorMessage, fail, json, parseBody, requireAdmin, serverSupabase, str } from '@/lib/admin-api'

const STATUSES = ['pending', 'preparing', 'ready', 'completed', 'cancelled']

/** PATCH /api/admin/orders/:id  { status } */
export async function PATCH(request: Request, ctx: RouteContext<'/api/admin/orders/[id]'>) {
  const denied = await requireAdmin(request)
  if (denied) return denied
  const { id } = await ctx.params
  try {
    const { fields } = await parseBody(request)
    const status = str(fields.status)
    if (!status || !STATUSES.includes(status)) return fail(400, `status must be one of ${STATUSES.join(', ')}`)
    const { data, error } = await serverSupabase()
      .from('orders')
      .update({ status, updated_at: new Date().toISOString() })
      .eq('id', id)
      .select('id, status')
      .maybeSingle()
    if (error) return fail(500, error.message)
    if (!data) return fail(404, 'order not found')
    return json({ order: data })
  } catch (e) {
    return fail(400, errorMessage(e))
  }
}
