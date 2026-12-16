import { describe, expect, it } from 'vitest'
import { countMissing, sortByMissing } from '../../server/services/advisor'
import { studentIdSchema, type AdvisorStudent } from '../../shared/schemas/advisor'

describe('ADV-1 countMissing', () => {
  // 2026-12-14 จันทร์ ถึง 2026-12-18 ศุกร์ = 5 วันทำงาน
  it('นับวันทำงานที่ยังไม่มีบันทึก', () => {
    expect(
      countMissing('2026-12-14', '2027-03-01', '2026-12-18', ['2026-12-14', '2026-12-16'])
    ).toEqual({
      workdays: 5,
      missingDays: 3
    })
  })

  it('ไม่นับเสาร์อาทิตย์ และบันทึกวันหยุดไม่ช่วยลดวันขาด', () => {
    expect(countMissing('2026-12-14', '2027-03-01', '2026-12-20', ['2026-12-19'])).toEqual({
      workdays: 5,
      missingDays: 5
    })
  })

  it('วันนี้เลยวันจบรุ่น นับถึงวันจบรุ่น', () => {
    expect(countMissing('2026-12-14', '2026-12-15', '2027-01-01', [])).toEqual({
      workdays: 2,
      missingDays: 2
    })
  })

  it('รุ่นยังไม่เริ่ม ไม่มีวันขาด', () => {
    expect(countMissing('2027-01-04', '2027-03-01', '2026-12-18', [])).toEqual({
      workdays: 0,
      missingDays: 0
    })
  })

  it('บันทึกก่อนวันเริ่มรุ่นไม่นับ', () => {
    expect(countMissing('2026-12-14', '2027-03-01', '2026-12-14', ['2026-12-11']).missingDays).toBe(
      1
    )
  })

  it('วันหยุด (SYS-3) ไม่นับเป็นวันทำงานและไม่นับเป็นวันขาด', () => {
    // จันทร์ 14 ถึงศุกร์ 18 หยุดพุธ 16 เขียนจันทร์ 14 -> ทำงาน 4 ขาด 3 (อังคาร พฤหัส ศุกร์)
    expect(
      countMissing(
        '2026-12-14',
        '2027-03-01',
        '2026-12-18',
        ['2026-12-14'],
        new Set(['2026-12-16'])
      )
    ).toEqual({ workdays: 4, missingDays: 3 })
  })
})

describe('ADV-1 sortByMissing', () => {
  const row = (studentCode: string, missingDays: number): AdvisorStudent => ({
    id: studentCode,
    name: studentCode,
    studentCode,
    missingDays,
    workdays: 10,
    totalHours: 0,
    lastLogDate: null
  })

  it('ขาดมากสุดก่อน เท่ากันเรียงตามรหัส และไม่แก้ array เดิม', () => {
    const input = [row('b', 1), row('c', 5), row('a', 1)]
    expect(sortByMissing(input).map((r) => r.studentCode)).toEqual(['c', 'a', 'b'])
    expect(input.map((r) => r.studentCode)).toEqual(['b', 'c', 'a'])
  })
})

describe('ADV-1 studentIdSchema', () => {
  it('รับเฉพาะ uuid', () => {
    expect(studentIdSchema.safeParse('3f2b8d0e-5c1a-4b7e-9d3a-1a2b3c4d5e6f').success).toBe(true)
    expect(studentIdSchema.safeParse('abc').success).toBe(false)
  })
})
