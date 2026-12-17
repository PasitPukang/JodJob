import type { AdvisorReportQueueResponse } from '../../../../shared/schemas/report'
import { useDb } from '../../../db'
import { listReviewQueue } from '../../../services/reports'

// GET /api/advisor/reports (RPT-3) คิวตรวจ: เล่มที่ส่งแล้วรอตรวจของนักศึกษาที่อาจารย์ดูแล
export default defineEventHandler(async (event): Promise<AdvisorReportQueueResponse> => {
  const user = await requireRole(event, 'advisor')
  return { reports: await listReviewQueue(useDb(), user.id) }
})
