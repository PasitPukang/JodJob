import { describe, expect, it } from 'vitest'
import { loginSchema } from '../../shared/schemas/auth'
import {
  INVALID_CREDENTIALS_MESSAGE,
  isJsonContentType,
  isLocked,
  loginResponse,
  nextFailedState,
  redirectFor,
  retryAfterMinutes,
  roleCheck
} from '../../server/services/auth'

const now = new Date('2026-12-14T10:00:00Z')
const plus = (ms: number) => new Date(now.getTime() + ms)
const policy = { maxFailedAttempts: 5, lockMinutes: 15 } // ค่าเริ่มต้นของค่าตั้ง

describe('redirectFor', () => {
  it('พาไปหน้าตาม role', () => {
    expect(redirectFor({ role: 'student', mustChangePassword: false })).toBe('/student')
    expect(redirectFor({ role: 'advisor', mustChangePassword: false })).toBe('/advisor')
    expect(redirectFor({ role: 'admin', mustChangePassword: false })).toBe('/admin')
  })

  it('ต้องเปลี่ยนรหัสก่อน ไปหน้า /change-password ทุก role', () => {
    expect(redirectFor({ role: 'admin', mustChangePassword: true })).toBe('/change-password')
    expect(redirectFor({ role: 'student', mustChangePassword: true })).toBe('/change-password')
  })
})

describe('nextFailedState', () => {
  it('ผิดครั้งที่ 1–4 นับเพิ่มและยังไม่ล็อก', () => {
    for (let n = 0; n < 4; n++) {
      expect(nextFailedState(n, now, policy)).toEqual({
        failedAttempts: n + 1,
        lockedUntil: null,
        locked: false
      })
    }
  })

  it('ผิดครั้งที่ 5 ล็อก 15 นาทีและนับใหม่จาก 0', () => {
    expect(nextFailedState(4, now, policy)).toEqual({
      failedAttempts: 0,
      lockedUntil: plus(15 * 60_000),
      locked: true
    })
  })

  it('ใช้ค่าตั้ง maxFailedAttempts และ lockMinutes ที่ส่งเข้ามา (SYS-2)', () => {
    const strict = { maxFailedAttempts: 3, lockMinutes: 60 }
    expect(nextFailedState(1, now, strict)).toMatchObject({ failedAttempts: 2, locked: false })
    expect(nextFailedState(2, now, strict)).toEqual({
      failedAttempts: 0,
      lockedUntil: plus(60 * 60_000),
      locked: true
    })
    // ลดเพดานลงต่ำกว่าจำนวนที่ผิดสะสมไว้แล้ว: ผิดครั้งถัดไปล็อกทันที
    expect(nextFailedState(4, now, strict).locked).toBe(true)
  })
})

describe('isLocked / retryAfterMinutes', () => {
  it('ล็อกเฉพาะเมื่อ locked_until อยู่ในอนาคต', () => {
    expect(isLocked(null, now)).toBe(false)
    expect(isLocked(plus(-1), now)).toBe(false)
    expect(isLocked(now, now)).toBe(false)
    expect(isLocked(plus(1), now)).toBe(true)
  })

  it('ปัดนาทีขึ้น และอย่างน้อย 1 นาที', () => {
    expect(retryAfterMinutes(plus(15 * 60_000), now)).toBe(15)
    expect(retryAfterMinutes(plus(14 * 60_000 + 1), now)).toBe(15)
    expect(retryAfterMinutes(plus(500), now)).toBe(1)
  })
})

describe('loginResponse', () => {
  const user = {
    id: 'u1',
    name: 'ทดสอบ',
    email: 'a@b.test',
    role: 'advisor' as const,
    mustChangePassword: false
  }

  it('200 พร้อม redirectTo', () => {
    expect(loginResponse({ kind: 'ok', user, sessionId: 's1', expiresAt: now })).toEqual({
      status: 200,
      body: { user, redirectTo: '/advisor' }
    })
  })

  it('401 ข้อความเดียวกันเสมอ', () => {
    expect(loginResponse({ kind: 'invalid' })).toEqual({
      status: 401,
      body: { message: INVALID_CREDENTIALS_MESSAGE }
    })
  })

  it('423 พร้อมจำนวนนาที', () => {
    expect(loginResponse({ kind: 'locked', retryAfterMinutes: 7 })).toEqual({
      status: 423,
      body: { message: 'บัญชีถูกล็อกชั่วคราว ลองใหม่ใน 7 นาที', retryAfterMinutes: 7 }
    })
  })
})

describe('loginSchema', () => {
  it('ตัดช่องว่างและแปลงอีเมลเป็นตัวพิมพ์เล็ก', () => {
    expect(loginSchema.parse({ email: '  Admin@JodJob.Test ', password: 'x' })).toEqual({
      email: 'admin@jodjob.test',
      password: 'x'
    })
  })

  it('ปฏิเสธอีเมลผิดรูปแบบ รหัสว่าง และรหัสยาวเกิน 200', () => {
    expect(loginSchema.safeParse({ email: 'not-an-email', password: 'x' }).success).toBe(false)
    expect(loginSchema.safeParse({ email: 'a@b.test', password: '' }).success).toBe(false)
    expect(loginSchema.safeParse({ email: 'a@b.test', password: 'x'.repeat(201) }).success).toBe(
      false
    )
    expect(loginSchema.safeParse({ email: 'a@b.test', password: 'x'.repeat(200) }).success).toBe(
      true
    )
    expect(loginSchema.safeParse({}).success).toBe(false)
  })
})

describe('isJsonContentType (กัน login CSRF)', () => {
  it('รับ application/json และมี charset', () => {
    expect(isJsonContentType('application/json')).toBe(true)
    expect(isJsonContentType('Application/JSON; charset=utf-8')).toBe(true)
  })
  it('ปฏิเสธฟอร์มและค่าว่าง', () => {
    expect(isJsonContentType('application/x-www-form-urlencoded')).toBe(false)
    expect(isJsonContentType('multipart/form-data; boundary=x')).toBe(false)
    expect(isJsonContentType('text/plain')).toBe(false)
    expect(isJsonContentType(undefined)).toBe(false)
  })
})

describe('roleCheck', () => {
  const user = {
    id: 'u1',
    name: 'ทดสอบ',
    email: 'a@b.c',
    role: 'student' as const,
    mustChangePassword: false
  }
  it('ไม่มีผู้ใช้ได้ 401', () => {
    expect(roleCheck(null, [])).toBe(401)
    expect(roleCheck(null, ['admin'])).toBe(401)
  })
  it('role ไม่ตรงได้ 403', () => {
    expect(roleCheck(user, ['admin', 'advisor'])).toBe(403)
  })
  it('role ตรงหรือไม่กำหนด role ผ่าน', () => {
    expect(roleCheck(user, ['student'])).toBeNull()
    expect(roleCheck(user, [])).toBeNull()
  })
  it('ยังไม่เปลี่ยนรหัสครั้งแรก ใช้ได้เฉพาะ API ที่อนุญาต', () => {
    const fresh = { ...user, mustChangePassword: true }
    expect(roleCheck(fresh, [])).toBe('must_change_password')
    expect(roleCheck(fresh, ['student'])).toBe('must_change_password')
    expect(roleCheck(fresh, [], true)).toBeNull()
  })
})
