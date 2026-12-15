import { describe, expect, it } from 'vitest'
import { isLocked } from '../../shared/schemas/log'

describe('isLocked (LOG-4)', () => {
  const today = '2026-12-15'

  it('แก้ได้ถึง 7 วันย้อนหลัง เกินนั้นล็อก', () => {
    expect(isLocked('2026-12-15', null, today)).toBe(false)
    expect(isLocked('2026-12-08', null, today)).toBe(false)
    expect(isLocked('2026-12-07', null, today)).toBe(true)
  })

  it('ข้ามเดือนและปีนับถูก', () => {
    expect(isLocked('2026-12-29', null, '2027-01-05')).toBe(false)
    expect(isLocked('2026-12-28', null, '2027-01-05')).toBe(true)
  })

  it('locked_at ไม่ว่างล็อกเสมอ แม้เป็นวันนี้', () => {
    expect(isLocked(today, new Date(), today)).toBe(true)
    expect(isLocked(today, '2026-12-15T03:00:00Z', today)).toBe(true)
  })
})
