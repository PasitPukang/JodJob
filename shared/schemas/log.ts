// Zod schema ของบันทึกรายวัน (LOG-1) ใช้ร่วมกันทั้งหน้า /student/today และ server
// สัญญา API ดู docs/api/logs.md
import { z } from 'zod'

export const LOG_TIME_ZONE = 'Asia/Bangkok'
export const MAX_TEXT = 5000

// วันที่แบบ YYYY-MM-DD ตามเวลาไทย (วันทำงานของนักศึกษาอิงเวลาไทยเสมอ ไม่ใช่ UTC)
export function todayInBangkok(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: LOG_TIME_ZONE }).format(now)
}

export const workDateSchema = z.iso.date({ error: 'วันที่ไม่ถูกต้อง' })

const optionalText = z
  .string()
  .trim()
  .max(MAX_TEXT, { error: `ยาวได้ไม่เกิน ${MAX_TEXT} ตัวอักษร` })
  .optional()
  .transform((v) => v || null)

export const logEntrySchema = z.object({
  did: z
    .string({ error: 'กรุณากรอกว่าวันนี้ทำอะไร' })
    .trim()
    .min(1, { error: 'กรุณากรอกว่าวันนี้ทำอะไร' })
    .max(MAX_TEXT, { error: `ยาวได้ไม่เกิน ${MAX_TEXT} ตัวอักษร` }),
  learned: optionalText,
  problem: optionalText,
  hours: z
    .number({ error: 'กรุณากรอกจำนวนชั่วโมง' })
    .gt(0, { error: 'ชั่วโมงต้องมากกว่า 0' })
    .max(24, { error: 'ชั่วโมงต้องไม่เกิน 24' })
    // numeric(4,2) ปัดทศนิยม จึงบังคับทีละ 15 นาที กันค่าอย่าง 0.001 กลายเป็น 0
    .multipleOf(0.25, { error: 'ชั่วโมงต้องเป็นทีละ 0.25 (15 นาที)' })
})

export type LogEntryInput = z.input<typeof logEntrySchema>
export type LogEntryBody = z.output<typeof logEntrySchema>

export interface LogEntry {
  workDate: string
  hours: number
  did: string
  learned: string | null
  problem: string | null
  updatedAt: string
}

export interface LogResponse {
  entry: LogEntry | null
}

// ตรวจวันที่ใน URL: ต้องเป็น YYYY-MM-DD ที่มีจริง และไม่เกินวันนี้ (เวลาไทย) คืนข้อความ error หรือ null
export function workDateError(value: unknown, today: string = todayInBangkok()): string | null {
  const parsed = workDateSchema.safeParse(value)
  // ขอบล่างกันปีที่ Postgres ไม่รับ (เช่นปี 0) และวันที่เก่าเกินจริง
  if (!parsed.success || parsed.data < '2000-01-01') return 'วันที่ไม่ถูกต้อง'
  if (parsed.data > today) return 'เขียนบันทึกล่วงหน้าไม่ได้'
  return null
}
