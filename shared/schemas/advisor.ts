// Zod schema และชนิดข้อมูลของหน้าอาจารย์ติดตามนักศึกษา (ADV-1) ใช้ร่วมกันทั้งหน้าเว็บและ server
// สัญญา API ดู docs/api/advisor.md
import { z } from 'zod'
import type { LogSummary } from './log'

export const studentIdSchema = z.uuid({ error: 'รหัสนักศึกษาไม่ถูกต้อง' })

// 1 แถวในหน้ารวม วันขาด/ชั่วโมงคำนวณด้วย logic เดียวกับ getSummary (LOG-3)
export interface AdvisorStudent {
  id: string
  name: string
  studentCode: string
  missingDays: number
  workdays: number
  totalHours: number
  // วันที่ของบันทึกล่าสุด (YYYY-MM-DD) null = ยังไม่เคยเขียน
  lastLogDate: string | null
}

export interface AdvisorStudentsResponse {
  students: AdvisorStudent[]
}

export interface AdvisorStudentDetail {
  student: { id: string; name: string; studentCode: string }
  summary: LogSummary
}
