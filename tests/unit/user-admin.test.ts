import { describe, expect, it } from 'vitest'
import {
  USERS_MAX_LIMIT,
  userActiveSchema,
  userListQuerySchema,
  userUpdateSchema
} from '../../shared/schemas/user-admin'
import { escapeLike, isProtectedRole } from '../../server/services/users-admin'

describe('userUpdateSchema (ADM-4)', () => {
  it('แอดมินเปลี่ยน role ไม่ได้: ส่ง role มาด้วยไม่ผ่าน', () => {
    expect(userUpdateSchema.safeParse({ role: 'admin' }).success).toBe(false)
    expect(userUpdateSchema.safeParse({ name: 'ก', role: 'admin' }).success).toBe(false)
  })

  it('แก้อีเมลหรือฟิลด์อื่นนอกขอบเขตไม่ได้', () => {
    expect(userUpdateSchema.safeParse({ email: 'x@jodjob.test' }).success).toBe(false)
    expect(userUpdateSchema.safeParse({ isActive: false }).success).toBe(false)
    expect(userUpdateSchema.safeParse({ passwordHash: 'x' }).success).toBe(false)
  })

  it('รับชื่อ รหัสนักศึกษา ตำแหน่ง และ trim ตำแหน่งว่าง = null', () => {
    expect(
      userUpdateSchema.parse({ name: ' สมชาย ', studentCode: ' 650001 ', position: '  ' })
    ).toEqual({ name: 'สมชาย', studentCode: '650001', position: null })
    expect(userUpdateSchema.parse({ position: null })).toEqual({ position: null })
  })

  it('body ว่าง ชื่อว่าง หรือรหัสยาวเกินไม่ผ่าน', () => {
    expect(userUpdateSchema.safeParse({}).success).toBe(false)
    expect(userUpdateSchema.safeParse({ name: '  ' }).success).toBe(false)
    expect(userUpdateSchema.safeParse({ studentCode: '1'.repeat(21) }).success).toBe(false)
  })
})

describe('userListQuerySchema (ADM-4)', () => {
  it('ค่าเริ่มต้นและ limit สูงสุด 100', () => {
    expect(userListQuerySchema.parse({})).toEqual({ page: 1, limit: 20 })
    expect(userListQuerySchema.safeParse({ limit: String(USERS_MAX_LIMIT + 1) }).success).toBe(
      false
    )
    expect(userListQuerySchema.parse({ limit: '100' }).limit).toBe(100)
  })

  it('role และรุ่นต้องถูกรูปแบบ', () => {
    expect(userListQuerySchema.safeParse({ role: 'root' }).success).toBe(false)
    expect(userListQuerySchema.safeParse({ cohortId: 'x' }).success).toBe(false)
  })
})

describe('userActiveSchema', () => {
  it('รับเฉพาะ boolean', () => {
    expect(userActiveSchema.safeParse({ isActive: 'false' }).success).toBe(false)
    expect(userActiveSchema.parse({ isActive: false })).toEqual({ isActive: false })
  })
})

describe('escapeLike', () => {
  it('escape % _ และ \\ ให้ค้นเป็นตัวอักษรธรรมดา', () => {
    expect(escapeLike('50%_a\\b')).toBe('50\\%\\_a\\\\b')
    expect(escapeLike('สมชาย')).toBe('สมชาย')
  })
})

describe('isProtectedRole', () => {
  it('บัญชี admin/superadmin เป็นสิทธิ์ซูเปอร์แอดมิน', () => {
    expect(isProtectedRole('admin')).toBe(true)
    expect(isProtectedRole('student')).toBe(false)
    expect(isProtectedRole('advisor')).toBe(false)
  })
})
