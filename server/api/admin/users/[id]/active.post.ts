import { userActiveSchema, type AdminUserItem } from '../../../../../shared/schemas/user-admin'
import { useDb } from '../../../../db'
import {
  mutationError,
  rejectCrossSite,
  setUserActive,
  userIdParam
} from '../../../../services/users-admin'

// POST /api/admin/users/:id/active (ADM-4) body { isActive } ปิดใช้งานแล้วลบ session ทั้งหมดทันที
// บัญชี admin ได้ 403 (สิทธิ์ซูเปอร์แอดมิน) ไม่มีการลบบัญชี
export default defineEventHandler(async (event): Promise<AdminUserItem> => {
  rejectCrossSite(event)
  const admin = await requireRole(event, 'admin')
  const id = userIdParam(event)
  const parsed = userActiveSchema.safeParse(await readBody(event).catch(() => undefined))
  if (!parsed.success) throw createError({ statusCode: 400, message: 'ข้อมูลไม่ถูกต้อง' })
  const result = await setUserActive(useDb(), id, parsed.data.isActive, {
    actorId: admin.id,
    ip: requestIp(event)
  })
  if (result.kind !== 'ok') throw mutationError(result.kind)
  return result.user
})
