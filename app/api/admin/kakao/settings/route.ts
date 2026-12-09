import { errorMessage, fail, json, parseBody, requireAdmin, serverSupabase } from '@/lib/admin-api'
import { loadSettings, normalizeList } from '@/lib/kakao/server'

/** PUT /api/admin/kakao/settings { manager_nicknames?: string[] | "a, b", room_names?: string[] | "방" } */
export async function PUT(request: Request) {
  const denied = await requireAdmin(request)
  if (denied) return denied
  try {
    const { fields } = await parseBody(request)
    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() }
    if (fields.manager_nicknames !== undefined) patch.manager_nicknames = normalizeList(fields.manager_nicknames)
    if (fields.room_names !== undefined) patch.room_names = normalizeList(fields.room_names)
    const db = serverSupabase()
    const { error } = await db.from('kakao_settings').upsert({ id: 1, ...patch })
    if (error) return fail(500, error.message)
    return json({ settings: await loadSettings(db) })
  } catch (e) {
    return fail(400, errorMessage(e))
  }
}
