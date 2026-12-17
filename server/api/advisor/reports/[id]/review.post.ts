import {
  reportIdSchema,
  reportReviewSchema,
  type AdvisorReportDetail
} from '../../../../../shared/schemas/report'
import { useDb } from '../../../../db'
import { assertSameOrigin, validationError } from '../../../../services/cohorts'
import { reviewReport } from '../../../../services/reports'

// POST /api/advisor/reports/:id/review (RPT-3) ส่งกลับให้แก้ (revise) หรืออนุมัติ (approved)
// ตรวจได้เฉพาะเล่ม submitted ของนักศึกษาที่ดูแล ไม่ใช่ = 404, สถานะไม่ใช่ submitted = 409
export default defineEventHandler(async (event): Promise<AdvisorReportDetail> => {
  assertSameOrigin(event)
  const user = await requireRole(event, 'advisor')
  const id = reportIdSchema.safeParse(getRouterParam(event, 'id'))
  if (!id.success) throw validationError(id.error)
  const parsed = reportReviewSchema.safeParse(await readBody(event).catch(() => undefined))
  if (!parsed.success) throw validationError(parsed.error)
  const result = await reviewReport(useDb(), user.id, id.data, parsed.data, requestIp(event))
  if (result.kind === 'not_found') throw createError({ statusCode: 404, message: 'ไม่พบเล่ม' })
  if (result.kind === 'conflict') {
    throw createError({
      statusCode: 409,
      message: result.status === 'approved' ? 'เล่มนี้อนุมัติแล้ว' : 'เล่มนี้ไม่ได้อยู่ในสถานะรอตรวจ'
    })
  }
  return result.detail
})
