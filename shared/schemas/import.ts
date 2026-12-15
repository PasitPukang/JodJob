// Zod schema และชนิดข้อมูลของการนำเข้ารายชื่อนักศึกษาจาก CSV (ADM-1)
// สัญญา API ดู docs/api/admin-import.md
import { z } from 'zod'

// หัวตาราง CSV (ลำดับคอลัมน์ไม่สำคัญ) ไม่มีคอลัมน์รหัสผ่าน: ระบบสุ่มให้รายคน
export const IMPORT_COLUMNS = ['email', 'name', 'student_code', 'cohort'] as const

export const IMPORT_MAX_BYTES = 100 * 1024
export const IMPORT_MAX_ROWS = 200

export const importRowSchema = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .pipe(z.email({ error: 'รูปแบบอีเมลไม่ถูกต้อง' }).max(255, { error: 'อีเมลยาวเกิน 255 ตัว' })),
  name: z.string().trim().min(1, { error: 'ต้องกรอกชื่อ' }).max(200, { error: 'ชื่อยาวเกิน 200 ตัว' }),
  studentCode: z
    .string()
    .trim()
    .min(1, { error: 'ต้องกรอกรหัสนักศึกษา' })
    .max(20, { error: 'รหัสนักศึกษายาวเกิน 20 ตัว' }),
  cohort: z
    .string()
    .trim()
    .min(1, { error: 'ต้องกรอกชื่อรุ่น' })
    .max(100, { error: 'ชื่อรุ่นยาวเกิน 100 ตัว' })
})

export type ImportRow = z.output<typeof importRowSchema>

// row = เลขแถวในไฟล์ตามที่เห็นใน Excel (แถวที่ 1 คือหัวตาราง)
export interface ImportRowError {
  row: number
  message: string
}

export interface ImportPreviewResponse {
  ok: true
  rows: ImportRow[]
}

export interface ImportInvalidResponse {
  ok: false
  errors: ImportRowError[]
}

// รหัสผ่านเริ่มต้นแสดงครั้งเดียวในการตอบกลับนี้ ไม่เก็บและไม่เขียนลง log
export interface ImportCommitResponse {
  created: Array<ImportRow & { password: string }>
}
