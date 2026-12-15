import { describe, expect, it } from 'vitest'
import { countWorkdays, workdaysBetween } from '../../server/utils/workdays'

describe('countWorkdays', () => {
  it('นับจันทร์–ศุกร์ รวมวันต้นและวันปลาย', () => {
    // จันทร์ 2 มี.ค. 2026 ถึง ศุกร์ 13 มี.ค. 2026 = 2 สัปดาห์
    expect(countWorkdays(new Date(2026, 2, 2), new Date(2026, 2, 13))).toBe(10)
  })

  it('ข้ามเสาร์-อาทิตย์เมื่อเริ่มต้นวันหยุด', () => {
    // เสาร์ 7 มี.ค. ถึง อังคาร 10 มี.ค. = จันทร์ + อังคาร
    expect(countWorkdays(new Date(2026, 2, 7), new Date(2026, 2, 10))).toBe(2)
  })

  it('วันเดียวกันที่เป็นวันทำงานได้ 1 และวันหยุดได้ 0', () => {
    expect(countWorkdays(new Date(2026, 2, 4), new Date(2026, 2, 4))).toBe(1)
    expect(countWorkdays(new Date(2026, 2, 8), new Date(2026, 2, 8))).toBe(0)
  })

  it('start หลัง end ได้ 0', () => {
    expect(countWorkdays(new Date(2026, 2, 13), new Date(2026, 2, 2))).toBe(0)
  })

  it('ไม่หลุดวันสุดท้ายเมื่อช่วงคร่อมวันเปลี่ยน DST ตอนเที่ยงคืน', () => {
    // ก.ย. 2026 มีวันทำงาน 22 วัน (Santiago เลื่อนเวลาเที่ยงคืน 6 ก.ย.)
    expect(countWorkdays(new Date(2026, 8, 1), new Date(2026, 8, 30))).toBe(22)
  })
})

describe('workdaysBetween (LOG-3)', () => {
  it('คืนวันจันทร์–ศุกร์เป็น YYYY-MM-DD รวมวันต้นและวันปลาย', () => {
    // 2026-12-11 ศุกร์ ถึง 2026-12-15 อังคาร ข้ามเสาร์อาทิตย์
    expect(workdaysBetween('2026-12-11', '2026-12-15')).toEqual([
      '2026-12-11',
      '2026-12-14',
      '2026-12-15'
    ])
  })

  it('ข้ามเดือนและปีได้ และ start หลัง end ได้ []', () => {
    expect(workdaysBetween('2026-12-31', '2027-01-04')).toEqual([
      '2026-12-31',
      '2027-01-01',
      '2027-01-04'
    ])
    expect(workdaysBetween('2026-12-15', '2026-12-14')).toEqual([])
  })
})
