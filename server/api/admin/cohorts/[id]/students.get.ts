import { cohortIdSchema, type CohortStudent } from '../../../../../shared/schemas/cohort'
import { useDb } from '../../../../db'
import { listCohortStudents } from '../../../../services/cohorts'

// GET /api/admin/cohorts/:id/students (ADM-2) นักศึกษาในรุ่นพร้อมอาจารย์ที่ปรึกษาปัจจุบัน (หน้าจับคู่)
export default defineEventHandler(async (event): Promise<CohortStudent[]> => {
  await requireRole(event, 'admin')
  const id = cohortIdSchema.safeParse(getRouterParam(event, 'id'))
  if (!id.success) throw createError({ statusCode: 404, message: 'ไม่พบรุ่น' })
  return listCohortStudents(useDb(), id.data)
})
