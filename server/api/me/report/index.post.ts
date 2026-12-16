import type { ReportResponse } from '../../../../shared/schemas/report'
import { useDb } from '../../../db'
import { assertSameOrigin } from '../../../services/cohorts'
import { getStudentIdForUser } from '../../../services/logs'
import { createReportDraft } from '../../../services/reports'

// POST /api/me/report (RPT-1) สร้างเล่มฉบับร่าง (ไม่มี body) 201 = สร้างใหม่, 200 = มีฉบับร่างที่แก้ได้อยู่แล้ว, 409 = เล่มส่งแล้ว/อนุมัติแล้ว
export default defineEventHandler(async (event): Promise<ReportResponse> => {
  assertSameOrigin(event)
  const user = await requireRole(event, 'student')
  const studentId = await getStudentIdForUser(useDb(), user.id)
  if (!studentId) throw createError({ statusCode: 404, message: 'ยังไม่มีข้อมูลนักศึกษาของบัญชีนี้' })
  const result = await createReportDraft(useDb(), studentId, user.id, requestIp(event))
  if (!result) throw createError({ statusCode: 404, message: 'ยังไม่มีข้อมูลนักศึกษาของบัญชีนี้' })
  if ('locked' in result)
    throw createError({
      statusCode: 409,
      message: 'เล่มถูกส่งแล้ว สร้างใหม่ไม่ได้ ต้องรออาจารย์ส่งกลับให้แก้ไข'
    })
  if (result.created) setResponseStatus(event, 201)
  return { report: result.report }
})
