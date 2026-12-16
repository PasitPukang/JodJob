import { todayInBangkok } from '../../../shared/schemas/log'
import { overviewQuerySchema, type AdminOverview } from '../../../shared/schemas/overview'
import { useDb } from '../../db'
import { getOverview } from '../../services/overview'

// GET /api/admin/overview?cohortId= (ADM-6) ตัวเลขภาพรวมของรุ่นที่เลือก
export default defineEventHandler(async (event): Promise<AdminOverview> => {
  await requireRole(event, 'admin')
  const parsed = overviewQuerySchema.safeParse(getQuery(event))
  if (!parsed.success) {
    throw createError({
      statusCode: 400,
      message: 'ข้อมูลไม่ถูกต้อง',
      data: { issues: parsed.error.issues.map((i) => ({ path: i.path, message: i.message })) }
    })
  }
  const overview = await getOverview(useDb(), parsed.data.cohortId, todayInBangkok())
  if (!overview) throw createError({ statusCode: 404, message: 'ไม่พบรุ่นนี้' })
  return overview
})
