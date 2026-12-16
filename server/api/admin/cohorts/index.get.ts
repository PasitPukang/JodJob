import type { CohortItem } from '../../../../shared/schemas/cohort'
import { useDb } from '../../../db'
import { listCohorts } from '../../../services/cohorts'

// GET /api/admin/cohorts (ADM-2) รายการรุ่นทั้งหมดพร้อมจำนวนนักศึกษา
export default defineEventHandler(async (event): Promise<CohortItem[]> => {
  await requireRole(event, 'admin')
  return listCohorts(useDb())
})
