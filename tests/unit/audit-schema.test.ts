import { describe, expect, it } from 'vitest'
import {
  AUDIT_DEFAULT_LIMIT,
  AUDIT_MAX_LIMIT,
  AUDIT_MAX_PAGE,
  auditDateRange,
  auditQuerySchema
} from '../../shared/schemas/audit'

describe('auditQuerySchema (ADM-3)', () => {
  it('ไม่ส่งอะไรมา ใช้หน้า 1 และ limit เริ่มต้น', () => {
    const r = auditQuerySchema.parse({})
    expect(r).toMatchObject({ page: 1, limit: AUDIT_DEFAULT_LIMIT })
    expect(r.action).toBeUndefined()
  })

  it('แปลงตัวเลขจาก query string และตัดช่องว่าง action', () => {
    const r = auditQuerySchema.parse({ page: '3', limit: '20', action: ' login_failed ' })
    expect(r).toMatchObject({ page: 3, limit: 20, action: 'login_failed' })
  })

  it('limit เกินเพดาน หน้าน้อยกว่า 1 หรือไม่ใช่จำนวนเต็ม ถูกปฏิเสธ', () => {
    expect(auditQuerySchema.safeParse({ limit: String(AUDIT_MAX_LIMIT + 1) }).success).toBe(false)
    expect(auditQuerySchema.safeParse({ limit: String(AUDIT_MAX_LIMIT) }).success).toBe(true)
    expect(auditQuerySchema.safeParse({ limit: '0' }).success).toBe(false)
    expect(auditQuerySchema.safeParse({ page: '0' }).success).toBe(false)
    expect(auditQuerySchema.safeParse({ page: String(AUDIT_MAX_PAGE) }).success).toBe(true)
    expect(auditQuerySchema.safeParse({ page: String(AUDIT_MAX_PAGE + 1) }).success).toBe(false)
    expect(auditQuerySchema.safeParse({ page: '1.5' }).success).toBe(false)
    expect(auditQuerySchema.safeParse({ page: 'abc' }).success).toBe(false)
  })

  it('action ว่างหรือยาวเกิน 100 ถูกปฏิเสธ', () => {
    expect(auditQuerySchema.safeParse({ action: '  ' }).success).toBe(false)
    expect(auditQuerySchema.safeParse({ action: 'a'.repeat(101) }).success).toBe(false)
  })

  it('วันที่ผิดรูปแบบ หรือวันสิ้นสุดก่อนวันเริ่ม ถูกปฏิเสธ', () => {
    expect(auditQuerySchema.safeParse({ from: '2026-13-01' }).success).toBe(false)
    expect(auditQuerySchema.safeParse({ to: '15/12/2026' }).success).toBe(false)
    expect(auditQuerySchema.safeParse({ from: '2026-12-15', to: '2026-12-14' }).success).toBe(false)
    expect(auditQuerySchema.safeParse({ from: '2026-12-15', to: '2026-12-15' }).success).toBe(true)
  })
})

describe('auditDateRange (ADM-3)', () => {
  it('ไม่ระบุวัน = ไม่จำกัด', () => {
    expect(auditDateRange({})).toEqual({ from: null, to: null })
  })

  it('นับทั้งวันตามเวลาไทย: เริ่ม 00:00+07 ถึงก่อน 00:00+07 ของวันถัดไป', () => {
    const r = auditDateRange({ from: '2026-12-01', to: '2026-12-31' })
    expect(r.from?.toISOString()).toBe('2026-11-30T17:00:00.000Z')
    expect(r.to?.toISOString()).toBe('2026-12-31T17:00:00.000Z')
  })
})
