import { cohortInputSchema, type CohortItem } from '../../../../shared/schemas/cohort'
import { useDb } from '../../../db'
import {
  DUPLICATE_COHORT_MESSAGE,
  assertSameOrigin,
  createCohort,
  validationError
} from '../../../services/cohorts'

// POST /api/admin/cohorts (ADM-2) สร้างรุ่น + audit cohort_created ใน transaction เดียว
export default defineEventHandler(async (event): Promise<Omit<CohortItem, 'studentCount'>> => {
  assertSameOrigin(event)
  const admin = await requireRole(event, 'admin')
  const parsed = cohortInputSchema.safeParse(await readBody(event).catch(() => undefined))
  if (!parsed.success) throw validationError(parsed.error)

  const result = await createCohort(useDb(), parsed.data, admin.id, requestIp(event))
  if (result.kind === 'duplicate') {
    throw createError({ statusCode: 409, message: DUPLICATE_COHORT_MESSAGE })
  }
  setResponseStatus(event, 201)
  return result.cohort
})
