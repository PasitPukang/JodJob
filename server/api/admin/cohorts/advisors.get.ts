import type { AdvisorOption } from '../../../../shared/schemas/cohort'
import { useDb } from '../../../db'
import { listActiveAdvisors } from '../../../services/cohorts'

// GET /api/admin/cohorts/advisors (ADM-2) อาจารย์ที่ยังใช้งานอยู่ ใช้เป็นตัวเลือกในหน้าจับคู่
export default defineEventHandler(async (event): Promise<AdvisorOption[]> => {
  await requireRole(event, 'admin')
  return listActiveAdvisors(useDb())
})
