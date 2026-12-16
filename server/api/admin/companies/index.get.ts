import type { CompanyItem } from '../../../../shared/schemas/company'
import { useDb } from '../../../db'
import { listCompanies } from '../../../services/companies'

// GET /api/admin/companies (ADM-5) รายชื่อบริษัททั้งหมดพร้อมจำนวนนักศึกษา
export default defineEventHandler(async (event): Promise<CompanyItem[]> => {
  await requireRole(event, 'admin')
  return listCompanies(useDb())
})
