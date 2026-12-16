import type { AdvisorSlotsResponse } from '../../../../shared/schemas/slot'
import { useDb } from '../../../db'
import { listAdvisorSlots } from '../../../services/slots'

// GET /api/advisor/slots (SLOT-1) รอบพรีเซ็นของอาจารย์ที่ล็อกอิน + รุ่นที่สร้างรอบได้
export default defineEventHandler(async (event): Promise<AdvisorSlotsResponse> => {
  const user = await requireRole(event, 'advisor')
  return listAdvisorSlots(useDb(), user.id)
})
