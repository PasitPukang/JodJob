import { reportUpdateSchema, type ReportResponse } from '../../../../shared/schemas/report'
import { useDb } from '../../../db'
import { assertSameOrigin, validationError } from '../../../services/cohorts'
import { getStudentIdForUser } from '../../../services/logs'
import { updateReportDraft } from '../../../services/reports'

// PUT /api/me/report (RPT-1) แก้กิตติกรรมประกาศ/บทสรุปของฉบับล่าสุด เฉพาะ draft/revise + audit ใน transaction เดียว
export default defineEventHandler(async (event): Promise<ReportResponse> => {
  assertSameOrigin(event)
  const user = await requireRole(event, 'student')
  const parsed = reportUpdateSchema.safeParse(await readBody(event).catch(() => undefined))
  if (!parsed.success) throw validationError(parsed.error)
  const studentId = await getStudentIdForUser(useDb(), user.id)
  if (!studentId) throw createError({ statusCode: 404, message: 'ยังไม่มีข้อมูลนักศึกษาของบัญชีนี้' })
  const result = await updateReportDraft(useDb(), studentId, user.id, parsed.data, requestIp(event))
  if (result.kind === 'not_found') {
    throw createError({ statusCode: 404, message: 'ยังไม่ได้สร้างเล่ม' })
  }
  if (result.kind === 'locked') {
    throw createError({ statusCode: 409, message: 'เล่มนี้ส่งแล้ว แก้ไขไม่ได้' })
  }
  return { report: result.report }
})
