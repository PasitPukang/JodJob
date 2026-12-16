import type { PresentationSummary } from '../../../shared/schemas/presentation'
import { useDb } from '../../db'
import { getStudentIdForUser } from '../../services/logs'
import { getPresentationSummary } from '../../services/presentation'

// GET /api/me/presentation (PRE-1) สรุปงานพรีเซ็นจากบันทึกทั้งหมดของนักศึกษาที่ล็อกอิน
export default defineEventHandler(async (event): Promise<PresentationSummary> => {
  const user = await requireRole(event, 'student')
  const studentId = await getStudentIdForUser(useDb(), user.id)
  if (!studentId) throw createError({ statusCode: 404, message: 'ยังไม่มีข้อมูลนักศึกษาของบัญชีนี้' })
  return getPresentationSummary(useDb(), studentId)
})
