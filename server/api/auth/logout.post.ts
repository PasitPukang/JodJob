import { useDb } from '../../db'
import { deleteSession, sessionRef } from '../../services/auth'

// POST /api/auth/logout ลบแถว sessions และ cookie แล้วตอบ 204 (เรียกซ้ำได้ แม้ไม่ได้ล็อกอิน)
// audit เขียนเฉพาะเมื่อลบแถวได้จริง จึงไม่ซ้ำเมื่อส่ง cookie เก่ามาอีก
export default defineEventHandler(async (event) => {
  const session = await getUserSession(event)
  const sessionId = session.secure?.sessionId
  const deleted = sessionId ? await deleteSession(useDb(), sessionId) : false
  if (deleted && session.user) {
    await writeAudit(event, 'logout', {
      actorId: session.user.id,
      targetType: 'user',
      targetId: session.user.id,
      detail: { sessionRef: sessionRef(sessionId!) }
    })
  }
  // clear hook จะลองลบแถวอีกครั้ง (ไม่มีผลเพราะลบไปแล้ว)
  await clearUserSession(event)
  setResponseStatus(event, 204)
  return null
})
