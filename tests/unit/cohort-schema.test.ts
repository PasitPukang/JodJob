import { describe, expect, it } from 'vitest'
import {
  ASSIGN_MAX_STUDENTS,
  COHORT_NAME_MAX,
  assignAdvisorSchema,
  cohortInputSchema
} from '../../shared/schemas/cohort'

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`

describe('cohortInputSchema (ADM-2)', () => {
  const ok = { name: '2/2569', startDate: '2026-11-01', endDate: '2027-02-28' }

  it('รับข้อมูลถูกต้อง และตัดช่องว่างชื่อรุ่น', () => {
    expect(cohortInputSchema.parse({ ...ok, name: '  2/2569  ' })).toEqual(ok)
  })

  it('วันจบเท่ากับวันเริ่มได้ แต่ก่อนวันเริ่มไม่ได้ (error อยู่ที่ช่องวันจบ)', () => {
    expect(cohortInputSchema.safeParse({ ...ok, endDate: ok.startDate }).success).toBe(true)
    const r = cohortInputSchema.safeParse({ ...ok, endDate: '2026-10-31' })
    expect(r.success).toBe(false)
    expect(!r.success && r.error.issues[0]).toMatchObject({
      path: ['endDate'],
      message: 'วันจบต้องไม่ก่อนวันเริ่ม'
    })
  })

  it('ชื่อว่าง/ยาวเกิน และวันที่ผิดรูปแบบหรือไม่มีจริง ถูกปฏิเสธ', () => {
    expect(cohortInputSchema.safeParse({ ...ok, name: '   ' }).success).toBe(false)
    expect(
      cohortInputSchema.safeParse({ ...ok, name: 'ก'.repeat(COHORT_NAME_MAX + 1) }).success
    ).toBe(false)
    expect(cohortInputSchema.safeParse({ ...ok, startDate: '01/11/2026' }).success).toBe(false)
    expect(cohortInputSchema.safeParse({ ...ok, endDate: '2027-02-30' }).success).toBe(false)
    expect(cohortInputSchema.safeParse({}).success).toBe(false)
    expect(cohortInputSchema.safeParse(undefined).success).toBe(false)
  })
})

describe('assignAdvisorSchema (ADM-2)', () => {
  it('รับนักศึกษาหลายคนกับอาจารย์ 1 คน', () => {
    const r = assignAdvisorSchema.safeParse({ studentIds: [uuid(1), uuid(2)], advisorId: uuid(9) })
    expect(r.success).toBe(true)
  })

  it('รายการว่าง เกินเพดาน หรือซ้ำ ถูกปฏิเสธ', () => {
    const advisorId = uuid(9)
    expect(assignAdvisorSchema.safeParse({ studentIds: [], advisorId }).success).toBe(false)
    const max = Array.from({ length: ASSIGN_MAX_STUDENTS }, (_, i) => uuid(i + 1))
    expect(assignAdvisorSchema.safeParse({ studentIds: max, advisorId }).success).toBe(true)
    expect(
      assignAdvisorSchema.safeParse({ studentIds: [...max, uuid(999)], advisorId }).success
    ).toBe(false)
    expect(
      assignAdvisorSchema.safeParse({ studentIds: [uuid(1), uuid(1)], advisorId }).success
    ).toBe(false)
  })

  it('id ที่ไม่ใช่ uuid หรือไม่ส่งอาจารย์ ถูกปฏิเสธ', () => {
    expect(assignAdvisorSchema.safeParse({ studentIds: ['x'], advisorId: uuid(9) }).success).toBe(
      false
    )
    expect(assignAdvisorSchema.safeParse({ studentIds: [uuid(1)], advisorId: 'x' }).success).toBe(
      false
    )
    expect(assignAdvisorSchema.safeParse({ studentIds: [uuid(1)] }).success).toBe(false)
  })
})
