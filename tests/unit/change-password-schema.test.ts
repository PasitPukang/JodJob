import { describe, expect, it } from 'vitest'
import { changePasswordSchema } from '../../shared/schemas/auth'

const valid = {
  currentPassword: 'old-pass',
  newPassword: 'new-pass-1',
  confirmPassword: 'new-pass-1'
}
const messages = (input: unknown) =>
  changePasswordSchema.safeParse(input).error?.issues.map((i) => i.message) ?? []

describe('changePasswordSchema', () => {
  it('รับรหัสใหม่ที่ถูกต้อง', () => {
    expect(changePasswordSchema.safeParse(valid).success).toBe(true)
  })

  it('รหัสใหม่ต้องมีอย่างน้อย 8 ตัว', () => {
    expect(messages({ ...valid, newPassword: '1234567', confirmPassword: '1234567' })).toEqual([
      'รหัสผ่านใหม่ต้องมีอย่างน้อย 8 ตัว'
    ])
    expect(
      changePasswordSchema.safeParse({
        ...valid,
        newPassword: '12345678',
        confirmPassword: '12345678'
      }).success
    ).toBe(true)
  })

  it('ห้ามซ้ำรหัสเดิม', () => {
    expect(
      messages({
        currentPassword: 'same-pass',
        newPassword: 'same-pass',
        confirmPassword: 'same-pass'
      })
    ).toEqual(['รหัสผ่านใหม่ต้องไม่ซ้ำรหัสเดิม'])
  })

  it('รหัสยืนยันต้องตรงกัน', () => {
    expect(messages({ ...valid, confirmPassword: 'other-pass' })).toEqual(['รหัสผ่านยืนยันไม่ตรงกัน'])
  })
})
