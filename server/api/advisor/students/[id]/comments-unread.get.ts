import { studentIdSchema } from '../../../../../shared/schemas/advisor'
import { useDb } from '../../../../db'
import { isAdvisedStudent, unreadLogDates } from '../../../../services/comments'

// GET /api/advisor/students/:id/comments-unread (ADV-2) วันที่ที่มีคอมเมนต์ใหม่ของนักศึกษาคนนี้ อ่านอย่างเดียว
// ไม่ใช่นักศึกษาที่ดูแลได้ 404 เหมือน comments
export default defineEventHandler(async (event): Promise<{ dates: string[] }> => {
  const user = await requireRole(event, 'advisor')
  const id = studentIdSchema.safeParse(getRouterParam(event, 'id'))
  if (!id.success) throw createError({ statusCode: 400, message: id.error.issues[0]!.message })
  if (!(await isAdvisedStudent(useDb(), user.id, id.data))) {
    throw createError({ statusCode: 404, message: 'ไม่พบนักศึกษา' })
  }
  return { dates: await unreadLogDates(useDb(), user.id, id.data) }
})
