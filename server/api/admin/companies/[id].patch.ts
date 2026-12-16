import {
  companyIdSchema,
  companyInputSchema,
  type CompanyItem
} from '../../../../shared/schemas/company'
import { useDb } from '../../../db'
import { assertSameOrigin, validationError } from '../../../services/cohorts'
import { DUPLICATE_COMPANY_MESSAGE, updateCompany } from '../../../services/companies'

// PATCH /api/admin/companies/:id (ADM-5) แก้ชื่อ ที่อยู่ พิกัด (ส่งค่าใหม่ทั้งชุด) + audit company_updated
export default defineEventHandler(async (event): Promise<Omit<CompanyItem, 'studentCount'>> => {
  assertSameOrigin(event)
  const admin = await requireRole(event, 'admin')
  const id = companyIdSchema.safeParse(getRouterParam(event, 'id'))
  if (!id.success) throw createError({ statusCode: 404, message: 'ไม่พบบริษัท' })
  const parsed = companyInputSchema.safeParse(await readBody(event).catch(() => undefined))
  if (!parsed.success) throw validationError(parsed.error)

  const result = await updateCompany(useDb(), id.data, parsed.data, admin.id, requestIp(event))
  if (result.kind === 'duplicate') {
    throw createError({ statusCode: 409, message: DUPLICATE_COMPANY_MESSAGE })
  }
  if (result.kind === 'not_found') throw createError({ statusCode: 404, message: 'ไม่พบบริษัท' })
  return result.company
})
