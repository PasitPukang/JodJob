import type { ReportResponse } from '../../../../shared/schemas/report'
import { useDb } from '../../../db'
import { getStudentIdForUser } from '../../../services/logs'
import { getReport } from '../../../services/reports'

// GET /api/me/report (RPT-1) ฉบับล่าสุดของตัวเอง (null = ยังไม่เคยสร้าง) เนื้อหาคำนวณจากบันทึกล่าสุด
export default defineEventHandler(async (event): Promise<ReportResponse> => {
  const user = await requireRole(event, 'student')
  const studentId = await getStudentIdForUser(useDb(), user.id)
  if (!studentId) throw createError({ statusCode: 404, message: 'ยังไม่มีข้อมูลนักศึกษาของบัญชีนี้' })
  return { report: await getReport(useDb(), studentId) }
})
