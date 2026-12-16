import { z } from 'zod'
import { useDb } from '../../../db'
import { assertSameOrigin, validationError } from '../../../services/cohorts'
import { deleteHoliday } from '../../../services/holidays'

const paramsSchema = z.strictObject({ date: z.iso.date({ error: 'วันที่ไม่ถูกต้อง' }) })

// DELETE /api/superadmin/holidays/2027-01-01 (SYS-3) ลบวันหยุด + audit holiday_deleted ใน transaction เดียว
export default defineEventHandler(async (event) => {
  assertSameOrigin(event)
  const user = await requireRole(event, 'superadmin')
  const parsed = paramsSchema.safeParse(getRouterParams(event))
  if (!parsed.success) throw validationError(parsed.error)

  if (!(await deleteHoliday(useDb(), parsed.data.date, user.id, requestIp(event)))) {
    throw createError({ statusCode: 404, message: 'ไม่พบวันหยุดนี้' })
  }
  setResponseStatus(event, 204)
  return null
})
