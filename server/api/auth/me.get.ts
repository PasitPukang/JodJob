import type { MeResponse } from '../../../shared/schemas/auth'
import { useDb } from '../../db'
import { getSessionUser } from '../../services/auth'

// GET /api/auth/me ตอบผู้ใช้ปัจจุบัน ตรวจกับตาราง sessions ทุกครั้ง (logout/หมดอายุ/ปิดใช้งาน = 401)
export default defineEventHandler(async (event): Promise<MeResponse> => {
  const session = await getUserSession(event)
  const sessionId = session.secure?.sessionId
  const user = sessionId ? await getSessionUser(useDb(), sessionId) : null
  if (!user) {
    if (session.user) {
      await clearUserSession(event)
    }
    throw createError({ statusCode: 401, message: 'กรุณาเข้าสู่ระบบ' })
  }
  return { user }
})
