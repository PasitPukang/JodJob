import { useDb } from '../../db'
import { unreadLogDates } from '../../services/comments'
import { getStudentIdForUser } from '../../services/logs'

// GET /api/me/comments-unread (ADV-2) วันที่ของบันทึกตัวเองที่มีคอมเมนต์ใหม่ อ่านอย่างเดียว ไม่อัปเดต last_seen
export default defineEventHandler(async (event): Promise<{ dates: string[] }> => {
  const user = await requireRole(event, 'student')
  const studentId = await getStudentIdForUser(useDb(), user.id)
  if (!studentId) throw createError({ statusCode: 404, message: 'ยังไม่มีข้อมูลนักศึกษาของบัญชีนี้' })
  return { dates: await unreadLogDates(useDb(), user.id, studentId) }
})
