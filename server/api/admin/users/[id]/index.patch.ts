import { userUpdateSchema, type AdminUserItem } from '../../../../../shared/schemas/user-admin'
import { useDb } from '../../../../db'
import {
  mutationError,
  rejectCrossSite,
  updateUser,
  userIdParam
} from '../../../../services/users-admin'

// PATCH /api/admin/users/:id (ADM-4) แก้ชื่อ รหัสนักศึกษา ตำแหน่ง ส่ง role/email มาได้ 400
export default defineEventHandler(async (event): Promise<AdminUserItem> => {
  rejectCrossSite(event)
  const admin = await requireRole(event, 'admin')
  const id = userIdParam(event)
  const parsed = userUpdateSchema.safeParse(await readBody(event).catch(() => undefined))
  if (!parsed.success) {
    throw createError({
      statusCode: 400,
      message: 'ข้อมูลไม่ถูกต้อง',
      data: { issues: parsed.error.issues.map((i) => ({ path: i.path, message: i.message })) }
    })
  }
  const result = await updateUser(useDb(), id, parsed.data, {
    actorId: admin.id,
    actorRole: admin.role,
    ip: requestIp(event)
  })
  if (result.kind !== 'ok') throw mutationError(result.kind)
  return result.user
})
