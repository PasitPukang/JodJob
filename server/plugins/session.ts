import { useDb } from '../db'
import { deleteSession, getSessionUser } from '../services/auth'

// ผูก endpoint ในตัวของ nuxt-auth-utils (/api/_auth/session) เข้ากับตาราง sessions
export default defineNitroPlugin(() => {
  // GET /api/_auth/session: ถ้าแถว sessions ถูกลบ/หมดอายุ/ผู้ใช้ถูกปิด ให้ล้าง cookie และตอบ {}
  sessionHooks.hook('fetch', async (session, event) => {
    const sessionId = session.secure?.sessionId
    const user = sessionId ? await getSessionUser(useDb(), sessionId) : null
    if (!user) {
      await clearUserSession(event)
    }
  })

  // ทุกทางที่ล้าง session (รวม DELETE /api/_auth/session) ต้องลบแถว sessions ด้วย
  // audit logout เขียนใน /api/auth/logout เพราะต้องใช้ H3Event เพื่อเก็บ IP
  sessionHooks.hook('clear', async (session) => {
    const sessionId = session.secure?.sessionId
    if (sessionId) {
      await deleteSession(useDb(), sessionId)
    }
  })
})
