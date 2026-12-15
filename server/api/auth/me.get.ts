import type { MeResponse } from '../../../shared/schemas/auth'

// GET /api/auth/me ตอบผู้ใช้ปัจจุบัน ตรวจกับตาราง sessions ทุกครั้ง (logout/หมดอายุ/ปิดใช้งาน = 401)
// ใช้ requireLogin เพราะหน้าเว็บต้องรู้ว่าต้องเปลี่ยนรหัสหรือไม่
export default defineEventHandler(async (event): Promise<MeResponse> => {
  return { user: await requireLogin(event) }
})
