// Zod schema และชนิดข้อมูลของรุ่นและการจับคู่อาจารย์ที่ปรึกษา (ADM-2)
// สัญญา API ดู docs/api/admin-cohorts.md
import { z } from 'zod'

export const COHORT_NAME_MAX = 100
// จับคู่ได้ครั้งละไม่เกินนี้ (ตรงกับนำเข้า CSV ครั้งละ 200 แต่จับคู่ทีละรุ่นจึงตั้งไว้ต่ำกว่า)
export const ASSIGN_MAX_STUDENTS = 100

const dateField = (label: string) => z.iso.date({ error: `${label}ไม่ถูกต้อง` })

// สร้างและแก้รุ่นใช้ schema เดียวกัน (แก้ = ส่งค่าใหม่ทั้งชุด)
export const cohortInputSchema = z
  .object({
    name: z
      .string({ error: 'ต้องกรอกชื่อรุ่น' })
      .trim()
      .min(1, { error: 'ต้องกรอกชื่อรุ่น' })
      .max(COHORT_NAME_MAX, { error: `ชื่อรุ่นยาวเกิน ${COHORT_NAME_MAX} ตัว` }),
    startDate: dateField('วันเริ่ม'),
    endDate: dateField('วันจบ')
  })
  .refine((v) => v.endDate >= v.startDate, {
    path: ['endDate'],
    error: 'วันจบต้องไม่ก่อนวันเริ่ม'
  })

export type CohortInput = z.output<typeof cohortInputSchema>

export const cohortIdSchema = z.uuid({ error: 'รหัสรุ่นไม่ถูกต้อง' })

export const assignAdvisorSchema = z.object({
  studentIds: z
    .array(z.uuid({ error: 'รหัสนักศึกษาไม่ถูกต้อง' }), { error: 'ต้องเลือกนักศึกษา' })
    .min(1, { error: 'ต้องเลือกนักศึกษาอย่างน้อย 1 คน' })
    .max(ASSIGN_MAX_STUDENTS, { error: `เลือกได้ครั้งละไม่เกิน ${ASSIGN_MAX_STUDENTS} คน` })
    .refine((ids) => new Set(ids).size === ids.length, { error: 'มีนักศึกษาซ้ำในรายการ' }),
  advisorId: z.uuid({ error: 'ต้องเลือกอาจารย์' })
})

export type AssignAdvisorInput = z.output<typeof assignAdvisorSchema>

export interface CohortItem {
  id: string
  name: string
  startDate: string
  endDate: string
  studentCount: number
}

export interface CohortStudent {
  id: string
  studentCode: string
  name: string
  advisorId: string | null
  advisorName: string | null
}

export interface AdvisorOption {
  id: string
  name: string
  email: string
}

// unchanged = นักศึกษาที่มีอาจารย์คนนี้อยู่แล้ว (ข้าม ไม่เขียน audit)
export interface AssignAdvisorResponse {
  changed: number
  unchanged: number
}
