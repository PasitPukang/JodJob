import { describe, expect, it } from 'vitest'
import { maskAuditDetail } from '../../server/services/audit-query'

describe('maskAuditDetail (ADM-3)', () => {
  it('login_failed: ปิดบัง detail.email เหลือ 2 ตัวแรก + *** และคงฟิลด์อื่น', () => {
    expect(
      maskAuditDetail('login_failed', { email: 'student@jodjob.test', reason: 'unknown_email' })
    ).toEqual({ email: 'st***', reason: 'unknown_email' })
  })

  it('email ที่ไม่ใช่ string ถูกแทนด้วย ***', () => {
    expect(maskAuditDetail('login_failed', { email: 12345 })).toEqual({ email: '***' })
  })

  it('ไม่มี email หรือ detail เป็น null คืนเดิม', () => {
    expect(maskAuditDetail('login_failed', { reason: 'locked' })).toEqual({ reason: 'locked' })
    expect(maskAuditDetail('login_failed', null)).toBeNull()
  })

  it('action อื่นไม่แตะ detail', () => {
    const detail = { email: 'a@b.test' }
    expect(maskAuditDetail('password_changed', detail)).toEqual(detail)
  })

  it('ปิดบัง key อ่อนไหวทุก action: sessionId เหลือ 4 ตัวแรก + ***', () => {
    expect(
      maskAuditDetail('login_success', { sessionId: '0a1b2c3d-1111-2222-3333-444455556666' })
    ).toEqual({ sessionId: '0a1b***' })
    expect(maskAuditDetail('logout', { sessionId: 'abcdef', reason: 'user' })).toEqual({
      sessionId: 'abcd***',
      reason: 'user'
    })
  })

  it('key อ่อนไหวไม่สนตัวพิมพ์ ค่าไม่ใช่ string เป็น ***', () => {
    expect(
      maskAuditDetail('x', { AccessToken: 'tok-12345', passwordHash: 42, cookie: null })
    ).toEqual({
      AccessToken: 'tok-***',
      passwordHash: '***',
      cookie: '***'
    })
  })

  it('ไล่ลึกใน object และ array ซ้อน', () => {
    expect(
      maskAuditDetail('x', {
        a: { b: { secret: 'hunter2-long' }, ok: 'keep' },
        list: [{ token: 'abcdefgh' }, 'plain', [{ session_id: 'zyxwvu' }]]
      })
    ).toEqual({
      a: { b: { secret: 'hunt***' }, ok: 'keep' },
      list: [{ token: 'abcd***' }, 'plain', [{ session_id: 'zyxw***' }]]
    })
  })

  it('login_failed: ปิดทั้ง email และ key อ่อนไหวพร้อมกัน', () => {
    expect(maskAuditDetail('login_failed', { email: 'ab@c.test', sessionId: 'abcdefgh' })).toEqual({
      email: 'ab***',
      sessionId: 'abcd***'
    })
  })
})
