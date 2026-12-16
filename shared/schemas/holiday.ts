// Zod schema ของวันหยุด (SYS-3) ใช้ร่วมกันทั้งหน้า /superadmin/holidays และ server
// สัญญา API ดู docs/api/superadmin-holidays.md
import { z } from 'zod'

export const HOLIDAY_MIN_YEAR = 2000
export const HOLIDAY_MAX_YEAR = 2100
export const HOLIDAY_IMPORT_MAX_ROWS = 400
// 400 แถว x (วันที่ + ชื่อภาษาไทย 200 ตัว) ยังไม่ถึง 100,000 ตัวอักษร
export const HOLIDAY_IMPORT_MAX_CHARS = 100_000
export const HOLIDAY_CSV_COLUMNS = ['date', 'name'] as const

// วันที่จริงเท่านั้น (z.iso.date ตรวจวันในเดือนและปีอธิกสุรทิน) ปีเป็น ค.ศ. กันพิมพ์ พ.ศ. มา
export const holidayDateSchema = z.iso
  .date({ error: 'วันที่ต้องเป็นรูปแบบ YYYY-MM-DD และมีอยู่จริง' })
  .refine(
    (d) => {
      const y = Number(d.slice(0, 4))
      return y >= HOLIDAY_MIN_YEAR && y <= HOLIDAY_MAX_YEAR
    },
    { error: `ปีต้องเป็น ค.ศ. ${HOLIDAY_MIN_YEAR}-${HOLIDAY_MAX_YEAR}` }
  )

export const holidayNameSchema = z
  .string({ error: 'ต้องกรอกชื่อวันหยุด' })
  .trim()
  .min(1, { error: 'ต้องกรอกชื่อวันหยุด' })
  .max(200, { error: 'ชื่อวันหยุดยาวเกิน 200 ตัว' })
  // NUL ทำให้ PostgreSQL ตอบ 500 ส่วน U+FFFD คือไฟล์ที่ไม่ใช่ UTF-8 (เช่น CSV จาก Excel ไทย) ถูกถอดรหัสผิด
  .refine((s) => !s.includes('\u0000') && !s.includes('\uFFFD'), {
    error: 'ชื่อวันหยุดมีอักขระที่ไม่ถูกต้อง (ไฟล์ต้องเป็น UTF-8)'
  })

// body ของ POST /api/superadmin/holidays
export const holidayInputSchema = z.strictObject({
  date: holidayDateSchema,
  name: holidayNameSchema
})
export type HolidayInput = z.output<typeof holidayInputSchema>

// body ของ POST /api/superadmin/holidays/import: ข้อความ CSV ทั้งไฟล์ (หน้าเว็บอ่านไฟล์เป็นข้อความก่อนส่ง)
export const holidayImportSchema = z.strictObject({
  csv: z
    .string({ error: 'กรุณาเลือกไฟล์ CSV' })
    .min(1, { error: 'กรุณาเลือกไฟล์ CSV' })
    .max(HOLIDAY_IMPORT_MAX_CHARS, { error: 'ไฟล์ใหญ่เกินไป' })
})

// query ของ GET /api/superadmin/holidays ไม่ส่ง year = ทุกปี
export const holidayListQuerySchema = z.strictObject({
  year: z.coerce
    .number({ error: 'ปีไม่ถูกต้อง' })
    .int({ error: 'ปีไม่ถูกต้อง' })
    .min(HOLIDAY_MIN_YEAR, { error: 'ปีไม่ถูกต้อง' })
    .max(HOLIDAY_MAX_YEAR, { error: 'ปีไม่ถูกต้อง' })
    .optional()
})

export interface HolidayItem {
  date: string
  name: string
}

export interface HolidayImportResult {
  // แถวที่เพิ่มใหม่ / แถวที่ข้ามเพราะมีวันนั้นในระบบแล้ว (ชื่อเดิมไม่ถูกเขียนทับ)
  inserted: number
  skipped: number
}

export interface HolidayCsvError {
  row: number
  message: string
}
