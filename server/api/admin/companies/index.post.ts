import { companyInputSchema, type CompanyItem } from '../../../../shared/schemas/company'
import { useDb } from '../../../db'
import { assertSameOrigin, validationError } from '../../../services/cohorts'
import { DUPLICATE_COMPANY_MESSAGE, createCompany } from '../../../services/companies'

// POST /api/admin/companies (ADM-5) เพิ่มบริษัท + audit company_created ใน transaction เดียว
export default defineEventHandler(async (event): Promise<Omit<CompanyItem, 'studentCount'>> => {
  assertSameOrigin(event)
  const admin = await requireRole(event, 'admin')
  const parsed = companyInputSchema.safeParse(await readBody(event).catch(() => undefined))
  if (!parsed.success) throw validationError(parsed.error)

  const result = await createCompany(useDb(), parsed.data, admin.id, requestIp(event))
  if (result.kind === 'duplicate') {
    throw createError({ statusCode: 409, message: DUPLICATE_COMPANY_MESSAGE })
  }
  if (result.kind !== 'ok') throw createError({ statusCode: 500, message: 'บันทึกไม่สำเร็จ' })
  setResponseStatus(event, 201)
  return result.company
})
