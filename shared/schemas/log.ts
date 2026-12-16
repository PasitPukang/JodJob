// Zod schema ของบันทึกรายวัน (LOG-1) ใช้ร่วมกันทั้งหน้า /student/today และ server
// สัญญา API ดู docs/api/logs.md
import { z } from 'zod'

export const LOG_TIME_ZONE = 'Asia/Bangkok'
export const MAX_TEXT = 5000

// วันที่แบบ YYYY-MM-DD ตามเวลาไทย (วันทำงานของนักศึกษาอิงเวลาไทยเสมอ ไม่ใช่ UTC)
export function todayInBangkok(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: LOG_TIME_ZONE }).format(now)
}

// ล็อกบันทึก (LOG-4): เก่ากว่า lockDays วันนับจากวันนี้ (เวลาไทย) หรือ locked_at ไม่ว่าง (เช่นเล่มอนุมัติแล้ว) แก้ไม่ได้
// lockDays มาจากค่าตั้ง logLockDays (SYS-2) ผู้เรียกอ่านจาก getSettings() ทุก request
export const LOCKED_MESSAGE = 'บันทึกถูกล็อก แก้ไขไม่ได้'

export function isLocked(
  workDate: string,
  lockedAt: Date | string | null,
  lockDays: number,
  today: string = todayInBangkok()
): boolean {
  if (lockedAt) return true
  const days = (Date.parse(`${today}T00:00:00Z`) - Date.parse(`${workDate}T00:00:00Z`)) / 86_400_000
  return days > lockDays
}

export const workDateSchema = z.iso.date({ error: 'วันที่ไม่ถูกต้อง' })

const optionalText = z
  .string()
  .trim()
  .max(MAX_TEXT, { error: `ยาวได้ไม่เกิน ${MAX_TEXT} ตัวอักษร` })
  .optional()
  .transform((v) => v || null)

// แท็กสกิล (LOG-2): ตัดช่องว่างซ้ำ ยาวไม่เกิน varchar(50) ของตาราง tags
export const MAX_TAGS = 10
export const tagNameSchema = z
  .string()
  .transform((v) => v.trim().replace(/\s+/g, ' '))
  .pipe(
    z.string().min(1, { error: 'ชื่อแท็กว่างไม่ได้' }).max(50, { error: 'ชื่อแท็กยาวได้ไม่เกิน 50 ตัวอักษร' })
  )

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
    .multipleOf(0.25, { error: 'ชั่วโมงต้องเป็นทีละ 0.25 (15 นาที)' }),
  // ไม่ส่งมา = ไม่มีแท็ก ชื่อซ้ำตัดออก
  tags: z
    .array(tagNameSchema)
    .max(MAX_TAGS, { error: `ติดแท็กได้ไม่เกิน ${MAX_TAGS} แท็ก` })
    .default([])
    .transform((v) => [...new Set(v)])
})

export type LogEntryInput = z.input<typeof logEntrySchema>
export type LogEntryBody = z.output<typeof logEntrySchema>

export interface LogEntry {
  workDate: string
  hours: number
  did: string
  learned: string | null
  problem: string | null
  tags: string[]
  attachments: Attachment[]
  locked: boolean
  updatedAt: string
}

// ไฟล์แนบ (LOG-2) ดาวน์โหลดผ่าน /api/attachments/:id ขนาดและชนิดต่อไฟล์มาจากค่าตั้ง (SYS-2)
export const MAX_ATTACHMENTS_PER_LOG = 10
// โควตารวมต่อนักศึกษา กันสร้างบันทึกย้อนหลังหลายวันแล้วอัปโหลดจนดิสก์เต็ม
export const MAX_ATTACHMENT_BYTES_PER_STUDENT = 200 * 1024 * 1024

// ชื่อชนิดไฟล์ที่แสดงให้ผู้ใช้เห็น
export const ATTACHMENT_TYPE_LABEL: Record<string, string> = {
  'image/png': 'PNG',
  'image/jpeg': 'JPEG',
  'image/webp': 'WebP',
  'application/pdf': 'PDF'
}

export interface Attachment {
  id: string
  mime: string
  sizeBytes: number
  createdAt: string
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

// สรุปปฏิทิน (LOG-3) ช่วงฝึกงาน = วันเริ่มรุ่นถึงวันนี้ (ไม่เกินวันจบรุ่น)
export interface LogSummary {
  startDate: string
  endDate: string
  totalHours: number
  workdays: number
  logged: { date: string; hours: number }[]
  missing: string[]
}
