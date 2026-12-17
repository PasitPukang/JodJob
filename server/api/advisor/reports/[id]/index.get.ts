import { reportIdSchema, type AdvisorReportDetail } from '../../../../../shared/schemas/report'
import { useDb } from '../../../../db'
import { validationError } from '../../../../services/cohorts'
import { getReportForAdvisor } from '../../../../services/reports'

// GET /api/advisor/reports/:id (RPT-3) อ่านเล่ม (คำนวณสดแบบ RPT-1) + ประวัติการตรวจ
// ไม่ใช่นักศึกษาที่ดูแลหรือไม่มีเล่ม ได้ 404 เหมือนกัน (ไม่บอกว่าเล่มมีอยู่)
export default defineEventHandler(async (event): Promise<AdvisorReportDetail> => {
  const user = await requireRole(event, 'advisor')
  const id = reportIdSchema.safeParse(getRouterParam(event, 'id'))
  if (!id.success) throw validationError(id.error)
  const detail = await getReportForAdvisor(useDb(), user.id, id.data)
  if (!detail) throw createError({ statusCode: 404, message: 'ไม่พบเล่ม' })
  return detail
})
