import { adminCreateSchema, type AdminCreateResponse } from '../../../../shared/schemas/user-admin'
import { useDb } from '../../../db'
import { validationError } from '../../../services/cohorts'
import { createAdminUser, mutationError, rejectCrossSite } from '../../../services/users-admin'

// POST /api/admin/users (SYS-1) ซูเปอร์แอดมินสร้างบัญชีแอดมิน คืนรหัสเริ่มต้นครั้งเดียว + audit user_created
export default defineEventHandler(async (event): Promise<AdminCreateResponse> => {
  rejectCrossSite(event)
  const actor = await requireRole(event, 'superadmin')
  const parsed = adminCreateSchema.safeParse(await readBody(event).catch(() => undefined))
  if (!parsed.success) throw validationError(parsed.error)
  const result = await createAdminUser(useDb(), parsed.data, {
    actorId: actor.id,
    actorRole: actor.role,
    ip: requestIp(event)
  })
  if (result.kind !== 'ok') throw mutationError(result.kind)
  // รหัสผ่านอยู่ใน response นี้เท่านั้น ห้ามให้ browser หรือ proxy เก็บ
  setResponseHeader(event, 'cache-control', 'no-store')
  setResponseStatus(event, 201)
  return { user: result.user, password: result.password }
})
