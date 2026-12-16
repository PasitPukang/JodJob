import {
  HOLIDAY_IMPORT_MAX_CHARS,
  holidayImportSchema,
  type HolidayImportResult
} from '../../../../shared/schemas/holiday'
import { useDb } from '../../../db'
import { assertSameOrigin, validationError } from '../../../services/cohorts'
import { importHolidays, parseHolidayCsv } from '../../../services/holidays'

// ไทย 1 ตัว = 3 ไบต์ใน UTF-8 เผื่อหัว JSON
const MAX_BODY_BYTES = HOLIDAY_IMPORT_MAX_CHARS * 3 + 1024

// POST /api/superadmin/holidays/import (SYS-3) body { csv } หัวตาราง date,name
// มีแถวผิดแม้แถวเดียว = 400 ไม่บันทึกเลย วันที่มีในระบบแล้วข้าม (นับใน skipped) audit holidays_imported
export default defineEventHandler(async (event): Promise<HolidayImportResult> => {
  assertSameOrigin(event)
  const user = await requireRole(event, 'superadmin')
  // ตัดขนาดก่อนอ่าน body เข้า memory
  const length = Number(getRequestHeader(event, 'content-length'))
  if (!length || length > MAX_BODY_BYTES) {
    throw createError({ statusCode: 413, message: 'ไฟล์ใหญ่เกินไป' })
  }
  const parsed = holidayImportSchema.safeParse(await readBody(event).catch(() => undefined))
  if (!parsed.success) throw validationError(parsed.error)

  const csv = parseHolidayCsv(parsed.data.csv)
  if (csv.kind === 'invalid') {
    throw createError({ statusCode: 400, message: 'ไฟล์ไม่ถูกต้อง', data: { errors: csv.errors } })
  }
  return importHolidays(useDb(), csv.rows, user.id, requestIp(event))
})
