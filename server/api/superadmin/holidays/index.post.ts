import { holidayInputSchema, type HolidayItem } from '../../../../shared/schemas/holiday'
import { useDb } from '../../../db'
import { assertSameOrigin, validationError } from '../../../services/cohorts'
import { createHoliday } from '../../../services/holidays'

// POST /api/superadmin/holidays (SYS-3) เพิ่มวันหยุด + audit holiday_created ใน transaction เดียว
export default defineEventHandler(async (event): Promise<HolidayItem> => {
  assertSameOrigin(event)
  const user = await requireRole(event, 'superadmin')
  const parsed = holidayInputSchema.safeParse(await readBody(event).catch(() => undefined))
  if (!parsed.success) throw validationError(parsed.error)

  const result = await createHoliday(useDb(), parsed.data, user.id, requestIp(event))
  if (result.kind === 'duplicate') {
    throw createError({ statusCode: 409, message: 'มีวันหยุดวันนี้อยู่แล้ว' })
  }
  setResponseStatus(event, 201)
  return result.holiday
})
