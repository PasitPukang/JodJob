import type { ReportResponse } from '../../../../shared/schemas/report'
import { useDb } from '../../../db'
import { assertSameOrigin } from '../../../services/cohorts'
import { getStudentIdForUser } from '../../../services/logs'
import { submitReport } from '../../../services/reports'

// POST /api/me/report/submit (RPT-3) ส่งเล่มฉบับล่าสุดให้อาจารย์ตรวจ (ไม่มี body) draft/revise -> submitted
// 409 = ส่งแล้วรอตรวจหรืออนุมัติแล้ว
export default defineEventHandler(async (event): Promise<ReportResponse> => {
  assertSameOrigin(event)
  const user = await requireRole(event, 'student')
  const studentId = await getStudentIdForUser(useDb(), user.id)
  if (!studentId) throw createError({ statusCode: 404, message: 'ยังไม่มีข้อมูลนักศึกษาของบัญชีนี้' })
  const result = await submitReport(useDb(), studentId, user.id, requestIp(event))
  if (result.kind === 'not_found') throw createError({ statusCode: 404, message: 'ยังไม่ได้สร้างเล่ม' })
  if (result.kind === 'conflict') {
    throw createError({
      statusCode: 409,
      message: result.status === 'approved' ? 'เล่มนี้อนุมัติแล้ว' : 'เล่มนี้ส่งแล้ว รออาจารย์ตรวจ'
    })
  }
  return { report: result.report }
})
