import type { AdminUserItem } from '../../../../../shared/schemas/user-admin'
import { useDb } from '../../../../db'
import {
  mutationError,
  rejectCrossSite,
  unlockUser,
  userIdParam
} from '../../../../services/users-admin'

// POST /api/admin/users/:id/unlock (ADM-4) ปลดล็อกบัญชีที่ใส่รหัสผิดเกินกำหนด
// บัญชี admin ได้ 403 (สิทธิ์ซูเปอร์แอดมิน)
export default defineEventHandler(async (event): Promise<AdminUserItem> => {
  rejectCrossSite(event)
  const admin = await requireRole(event, 'admin')
  const result = await unlockUser(useDb(), userIdParam(event), {
    actorId: admin.id,
    ip: requestIp(event)
  })
  if (result.kind !== 'ok') throw mutationError(result.kind)
  return result.user
})
