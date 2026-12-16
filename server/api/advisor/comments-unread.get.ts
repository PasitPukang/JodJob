import { useDb } from '../../db'
import { unreadStudentIds } from '../../services/comments'

// GET /api/advisor/comments-unread (ADV-2) students.id ที่ดูแลและมีคอมเมนต์ใหม่ อ่านอย่างเดียว
export default defineEventHandler(async (event): Promise<{ studentIds: string[] }> => {
  const user = await requireRole(event, 'advisor')
  return { studentIds: await unreadStudentIds(useDb(), user.id) }
})
