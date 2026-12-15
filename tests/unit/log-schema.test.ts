import { describe, expect, it } from 'vitest'
import { logEntrySchema, todayInBangkok, workDateError } from '../../shared/schemas/log'

const valid = { did: 'ทำหน้า login', learned: '', problem: '  ', hours: 8 }

describe('logEntrySchema', () => {
  it('รับบันทึกที่ถูกต้อง และแปลงช่องว่างเป็น null', () => {
    expect(logEntrySchema.parse(valid)).toEqual({
      did: 'ทำหน้า login',
      learned: null,
      problem: null,
      hours: 8,
      tags: []
    })
  })

  it('แท็ก: ตัดช่องว่าง ตัดชื่อซ้ำ และจำกัดจำนวนกับความยาว', () => {
    expect(logEntrySchema.parse({ ...valid, tags: ['  Vue  js ', 'Vue js', 'SQL'] }).tags).toEqual([
      'Vue js',
      'SQL'
    ])
    expect(logEntrySchema.safeParse({ ...valid, tags: ['  '] }).success).toBe(false)
    expect(logEntrySchema.safeParse({ ...valid, tags: ['x'.repeat(51)] }).success).toBe(false)
    const eleven = Array.from({ length: 11 }, (_, i) => `t${i}`)
    expect(logEntrySchema.safeParse({ ...valid, tags: eleven }).success).toBe(false)
  })

  it('ชั่วโมงเกิน 24 หรือไม่มากกว่า 0 ไม่ผ่าน', () => {
    const msg = (hours: number) =>
      logEntrySchema.safeParse({ ...valid, hours }).error?.issues[0]?.message
    expect(msg(24.5)).toBe('ชั่วโมงต้องไม่เกิน 24')
    expect(msg(0)).toBe('ชั่วโมงต้องมากกว่า 0')
    expect(logEntrySchema.safeParse({ ...valid, hours: 24 }).success).toBe(true)
    expect(msg(0.001)).toBe('ชั่วโมงต้องเป็นทีละ 0.25 (15 นาที)')
    expect(logEntrySchema.safeParse({ ...valid, hours: 7.75 }).success).toBe(true)
  })

  it('ต้องกรอกว่าทำอะไร', () => {
    const r = logEntrySchema.safeParse({ ...valid, did: '   ' })
    expect(r.error?.issues[0]?.message).toBe('กรุณากรอกว่าวันนี้ทำอะไร')
  })
})

describe('วันที่', () => {
  it('todayInBangkok ใช้เวลาไทย ไม่ใช่ UTC', () => {
    // 2026-12-14 18:30 UTC = 2026-12-15 01:30 เวลาไทย
    expect(todayInBangkok(new Date('2026-12-14T18:30:00Z'))).toBe('2026-12-15')
  })

  it('workDateError: รูปแบบผิด วันที่ไม่มีจริง และวันในอนาคตไม่ผ่าน', () => {
    const today = '2026-12-15'
    expect(workDateError('2026-12-15', today)).toBeNull()
    expect(workDateError('2026-12-01', today)).toBeNull()
    expect(workDateError('2026-12-16', today)).toBe('เขียนบันทึกล่วงหน้าไม่ได้')
    expect(workDateError('2026-02-30', today)).toBe('วันที่ไม่ถูกต้อง')
    expect(workDateError('15-12-2026', today)).toBe('วันที่ไม่ถูกต้อง')
    expect(workDateError(undefined, today)).toBe('วันที่ไม่ถูกต้อง')
    expect(workDateError('0000-01-01', today)).toBe('วันที่ไม่ถูกต้อง')
  })
})
