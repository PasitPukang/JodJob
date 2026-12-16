import {
  cohortIdSchema,
  cohortInputSchema,
  type CohortItem
} from '../../../../shared/schemas/cohort'
import { useDb } from '../../../db'
import {
  DUPLICATE_COHORT_MESSAGE,
  assertSameOrigin,
  updateCohort,
  validationError
} from '../../../services/cohorts'

// PATCH /api/admin/cohorts/:id (ADM-2) แก้ชื่อ/วันเริ่ม/วันจบ (ส่งค่าใหม่ทั้งชุด) + audit cohort_updated
// ไม่มี DELETE: students อ้างอิงรุ่นแบบ restrict
export default defineEventHandler(async (event): Promise<Omit<CohortItem, 'studentCount'>> => {
  assertSameOrigin(event)
  const admin = await requireRole(event, 'admin')
  const id = cohortIdSchema.safeParse(getRouterParam(event, 'id'))
  if (!id.success) throw createError({ statusCode: 404, message: 'ไม่พบรุ่น' })
  const parsed = cohortInputSchema.safeParse(await readBody(event).catch(() => undefined))
  if (!parsed.success) throw validationError(parsed.error)

  const result = await updateCohort(useDb(), id.data, parsed.data, admin.id, requestIp(event))
  if (result.kind === 'duplicate') {
    throw createError({ statusCode: 409, message: DUPLICATE_COHORT_MESSAGE })
  }
  if (result.kind === 'not_found') throw createError({ statusCode: 404, message: 'ไม่พบรุ่น' })
  return result.cohort
})
