import type { MeResponse } from '../../../shared/schemas/auth'

// GET /api/auth/me ตอบผู้ใช้ปัจจุบัน ตรวจกับตาราง sessions ทุกครั้ง (logout/หมดอายุ/ปิดใช้งาน = 401)
export default defineEventHandler(async (event): Promise<MeResponse> => {
  return { user: await requireRole(event) }
})
