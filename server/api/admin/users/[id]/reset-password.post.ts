import type { ResetPasswordResponse } from '../../../../../shared/schemas/user-admin'
import { useDb } from '../../../../db'
import {
  mutationError,
  rejectCrossSite,
  resetUserPassword,
  userIdParam
} from '../../../../services/users-admin'

// POST /api/admin/users/:id/reset-password (ADM-4) สุ่มรหัสใหม่ คืนครั้งเดียว บังคับเปลี่ยนตอนล็อกอิน
// บัญชี admin/superadmin เฉพาะซูเปอร์แอดมิน (SYS-1) และบัญชีตัวเองได้ 403
export default defineEventHandler(async (event): Promise<ResetPasswordResponse> => {
  rejectCrossSite(event)
  const admin = await requireRole(event, 'admin')
  const result = await resetUserPassword(useDb(), userIdParam(event), {
    actorId: admin.id,
    actorRole: admin.role,
    ip: requestIp(event)
  })
  if (result.kind !== 'ok') throw mutationError(result.kind)
  // รหัสผ่านอยู่ใน response นี้เท่านั้น ห้ามให้ browser หรือ proxy เก็บ
  setResponseHeader(event, 'cache-control', 'no-store')
  return { password: result.password }
})
