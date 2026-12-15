import { describe, expect, it } from 'vitest'
import { loginSchema } from '../../shared/schemas/auth'

describe('loginSchema', () => {
  it('รับอีเมลและรหัสผ่านที่ถูกต้อง', () => {
    const r = loginSchema.safeParse({ email: 'a@b.com', password: 'secret' })
    expect(r.success).toBe(true)
  })

  it('ปฏิเสธอีเมลที่รูปแบบผิด', () => {
    const r = loginSchema.safeParse({ email: 'not-an-email', password: 'x' })
    expect(r.success).toBe(false)
    expect(r.error?.issues[0]?.message).toBe('รูปแบบอีเมลไม่ถูกต้อง')
  })

  it('ปฏิเสธรหัสผ่านว่าง', () => {
    const r = loginSchema.safeParse({ email: 'a@b.com', password: '' })
    expect(r.success).toBe(false)
    expect(r.error?.issues[0]?.message).toBe('กรุณากรอกรหัสผ่าน')
  })

  it('ตัดช่องว่างและแปลงอีเมลเป็นตัวพิมพ์เล็ก', () => {
    const r = loginSchema.parse({ email: '  Student@Example.COM ', password: 'p' })
    expect(r.email).toBe('student@example.com')
  })
})
