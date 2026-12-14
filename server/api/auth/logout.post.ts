import { useDb } from '../../db'
import { deleteSession } from '../../services/auth'

// POST /api/auth/logout ลบแถว sessions และ cookie แล้วตอบ 204 (เรียกซ้ำได้ แม้ไม่ได้ล็อกอิน)
export default defineEventHandler(async (event) => {
  const session = await getUserSession(event)
  const sessionId = session.secure?.sessionId
  if (sessionId) {
    await deleteSession(useDb(), sessionId)
  }
  if (session.user) {
    await writeAudit(event, 'logout', {
      actorId: session.user.id,
      targetType: 'user',
      targetId: session.user.id,
      detail: sessionId ? { sessionId } : null
    })
  }
  await clearUserSession(event)
  setResponseStatus(event, 204)
  return null
})
