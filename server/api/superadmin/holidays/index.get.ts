import { holidayListQuerySchema, type HolidayItem } from '../../../../shared/schemas/holiday'
import { useDb } from '../../../db'
import { validationError } from '../../../services/cohorts'
import { listHolidays } from '../../../services/holidays'

// GET /api/superadmin/holidays?year=2027 (SYS-3) วันหยุดเรียงตามวันที่ ไม่ส่ง year = ทุกปี
export default defineEventHandler(async (event): Promise<HolidayItem[]> => {
  await requireRole(event, 'superadmin')
  const parsed = holidayListQuerySchema.safeParse(getQuery(event))
  if (!parsed.success) throw validationError(parsed.error)
  return listHolidays(useDb(), parsed.data.year)
})
