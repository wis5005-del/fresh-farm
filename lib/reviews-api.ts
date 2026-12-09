import 'server-only'
import { bool, int, str } from './admin-api'

/** 후기 입력값 검사 (관리자 API 전용) */
export function reviewFields(fields: Record<string, unknown>, partial: boolean) {
  const row: Record<string, unknown> = {}
  if (!partial || fields.body !== undefined) {
    const body = str(fields.body)
    if (!body) throw new Error('body is required')
    if (body.length > 1000) throw new Error('body must be 1000 characters or less')
    row.body = body
  }
  if (!partial || fields.author_name !== undefined) row.author_name = (str(fields.author_name) || '고객').slice(0, 30)
  if (fields.source !== undefined) row.source = (str(fields.source) || '카카오톡 후기').slice(0, 30)
  if (!partial || fields.product_name !== undefined) row.product_name = str(fields.product_name)?.slice(0, 80) ?? null
  if (fields.product_id !== undefined) row.product_id = str(fields.product_id) ?? null
  if (fields.image_url !== undefined) row.image_url = str(fields.image_url) ?? null
  const visible = bool(fields.is_visible)
  if (visible !== undefined) row.is_visible = visible
  if (fields.sort_order !== undefined) row.sort_order = int(fields.sort_order, 'sort_order') ?? null
  return row
}

