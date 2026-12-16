import { assignAdvisorSchema, type AssignAdvisorResponse } from '../../../shared/schemas/cohort'
import { useDb } from '../../db'
import { assertSameOrigin, assignAdvisor, validationError } from '../../services/cohorts'

// POST /api/admin/assign-advisor (ADM-2) จับคู่นักศึกษาหลายคนกับอาจารย์ 1 คนใน transaction เดียว
// เขียน audit advisor_changed หนึ่งแถวต่อนักศึกษาที่อาจารย์เปลี่ยนจริง
export default defineEventHandler(async (event): Promise<AssignAdvisorResponse> => {
  assertSameOrigin(event)
  const admin = await requireRole(event, 'admin')
  const parsed = assignAdvisorSchema.safeParse(await readBody(event).catch(() => undefined))
  if (!parsed.success) throw validationError(parsed.error)

  const result = await assignAdvisor(useDb(), parsed.data, admin.id, requestIp(event))
  if (result.kind === 'advisor_invalid') {
    throw createError({ statusCode: 422, message: 'ต้องเลือกอาจารย์ที่ยังใช้งานอยู่เท่านั้น' })
  }
  if (result.kind === 'students_not_found') {
    throw createError({ statusCode: 422, message: 'ไม่พบนักศึกษาบางคนที่เลือก ยังไม่ได้บันทึกอะไร' })
  }
  return { changed: result.changed, unchanged: result.unchanged }
})
