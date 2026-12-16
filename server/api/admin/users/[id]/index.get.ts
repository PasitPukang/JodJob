import type { AdminUserItem } from '../../../../../shared/schemas/user-admin'
import { useDb } from '../../../../db'
import { getUser, userIdParam } from '../../../../services/users-admin'

// GET /api/admin/users/:id (ADM-4) รายละเอียดผู้ใช้ (ไม่มี passwordHash)
export default defineEventHandler(async (event): Promise<AdminUserItem> => {
  await requireRole(event, 'admin')
  const user = await getUser(useDb(), userIdParam(event))
  if (!user) throw createError({ statusCode: 404, message: 'ไม่พบผู้ใช้' })
  return user
})
