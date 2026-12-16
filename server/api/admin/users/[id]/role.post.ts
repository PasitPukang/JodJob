import { userRoleSchema, type AdminUserItem } from '../../../../../shared/schemas/user-admin'
import { useDb } from '../../../../db'
import {
  changeUserRole,
  mutationError,
  rejectCrossSite,
  userIdParam
} from '../../../../services/users-admin'

// POST /api/admin/users/:id/role (SYS-1) body { role } เฉพาะซูเปอร์แอดมิน เปลี่ยน role ตัวเองไม่ได้
// ลบ session ทั้งหมดของคนที่ถูกเปลี่ยน + audit role_changed ใน transaction เดียว
export default defineEventHandler(async (event): Promise<AdminUserItem> => {
  rejectCrossSite(event)
  const actor = await requireRole(event, 'superadmin')
  const id = userIdParam(event)
  const parsed = userRoleSchema.safeParse(await readBody(event).catch(() => undefined))
  if (!parsed.success) throw createError({ statusCode: 400, message: 'ข้อมูลไม่ถูกต้อง' })
  const result = await changeUserRole(useDb(), id, parsed.data.role, {
    actorId: actor.id,
    actorRole: actor.role,
    ip: requestIp(event)
  })
  if (result.kind !== 'ok') throw mutationError(result.kind)
  return result.user
})
