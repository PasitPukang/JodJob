import { todayInBangkok, type LogSummary } from '../../../shared/schemas/log'
import { useDb } from '../../db'
import { getStudentIdForUser } from '../../services/logs'
import { getSummary } from '../../services/summary'

// GET /api/me/summary (LOG-3) วันขาดและชั่วโมงสะสมของนักศึกษาที่ล็อกอิน
export default defineEventHandler(async (event): Promise<LogSummary> => {
  const user = await requireRole(event, 'student')
  const studentId = await getStudentIdForUser(useDb(), user.id)
  const summary = studentId ? await getSummary(useDb(), studentId, todayInBangkok()) : null
  if (!summary) throw createError({ statusCode: 404, message: 'ยังไม่มีข้อมูลนักศึกษาของบัญชีนี้' })
  return summary
})
