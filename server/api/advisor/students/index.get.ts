import type { AdvisorStudentsResponse } from '../../../../shared/schemas/advisor'
import { todayInBangkok } from '../../../../shared/schemas/log'
import { useDb } from '../../../db'
import { listAdvisedStudents } from '../../../services/advisor'

// GET /api/advisor/students (ADV-1) นักศึกษาที่อาจารย์ที่ล็อกอินดูแล เรียงคนขาดมากสุดก่อน
export default defineEventHandler(async (event): Promise<AdvisorStudentsResponse> => {
  const user = await requireRole(event, 'advisor')
  return { students: await listAdvisedStudents(useDb(), user.id, todayInBangkok()) }
})
