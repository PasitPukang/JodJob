import { describe, expect, it } from 'vitest'
import { slotCreateSchema } from '../../shared/schemas/slot'
import {
  SLOT_STARTS_UNIQUE,
  SLOT_STUDENT_UNIQUE,
  isUniqueViolation
} from '../../server/services/slots'

describe('slotCreateSchema (SLOT-1)', () => {
  const cohortId = '7c9e6679-7425-40de-944b-e07fc1f90ae7'

  it('รับ ISO 8601 ที่มี offset', () => {
    expect(
      slotCreateSchema.safeParse({ cohortId, startsAt: '2027-01-05T09:00:00+07:00' }).success
    ).toBe(true)
    expect(
      slotCreateSchema.safeParse({ cohortId, startsAt: '2027-01-05T02:00:00.000Z' }).success
    ).toBe(true)
  })

  it('ไม่มี offset, วันที่เพี้ยน, รุ่นไม่ใช่ uuid หรือมี field เกินไม่ผ่าน', () => {
    expect(slotCreateSchema.safeParse({ cohortId, startsAt: '2027-01-05T09:00:00' }).success).toBe(
      false
    )
    expect(slotCreateSchema.safeParse({ cohortId, startsAt: 'พรุ่งนี้' }).success).toBe(false)
    expect(
      slotCreateSchema.safeParse({ cohortId: 'x', startsAt: '2027-01-05T09:00:00Z' }).success
    ).toBe(false)
    expect(
      slotCreateSchema.safeParse({ cohortId, startsAt: '2027-01-05T09:00:00Z', studentId: 'x' })
        .success
    ).toBe(false)
  })
})

describe('isUniqueViolation (SLOT-1)', () => {
  it('แยก unique ของนักศึกษา (จองซ้ำ) กับของเวลาอาจารย์ (รอบซ้ำ) ตามชื่อ constraint', () => {
    const student = { code: '23505', constraint_name: SLOT_STUDENT_UNIQUE }
    expect(isUniqueViolation(student, SLOT_STUDENT_UNIQUE)).toBe(true)
    expect(isUniqueViolation({ cause: student }, SLOT_STUDENT_UNIQUE)).toBe(true)
    expect(isUniqueViolation(student, SLOT_STARTS_UNIQUE)).toBe(false)
    expect(
      isUniqueViolation(
        { code: '23503', constraint_name: SLOT_STUDENT_UNIQUE },
        SLOT_STUDENT_UNIQUE
      )
    ).toBe(false)
    expect(isUniqueViolation(null, SLOT_STUDENT_UNIQUE)).toBe(false)
  })
})
