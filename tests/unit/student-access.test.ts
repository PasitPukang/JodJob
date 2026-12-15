import { describe, expect, it } from 'vitest'
import { roleCheck, studentAccessCheck } from '../../server/services/auth'
import type { AuthUser, Role } from '../../shared/schemas/auth'

const user = (id: string, role: Role): AuthUser => ({
  id,
  name: id,
  email: `${id}@jodjob.test`,
  role,
  mustChangePassword: false
})
const student = { userId: 's1', advisorId: 'a1' }

describe('เรียก API ข้าม role (requireRole)', () => {
  it('ทุก role ที่ไม่ตรงได้ 403', () => {
    expect(roleCheck(user('s1', 'student'), ['advisor'])).toBe(403)
    expect(roleCheck(user('s1', 'student'), ['admin'])).toBe(403)
    expect(roleCheck(user('a1', 'advisor'), ['admin'])).toBe(403)
    expect(roleCheck(user('a1', 'advisor'), ['student'])).toBe(403)
    expect(roleCheck(user('x', 'admin'), ['student', 'advisor'])).toBe(403)
  })
})

describe('studentAccessCheck', () => {
  it('นักศึกษาเข้าได้เฉพาะของตัวเอง', () => {
    expect(studentAccessCheck(user('s1', 'student'), student)).toBe(true)
    expect(studentAccessCheck(user('s2', 'student'), student)).toBe(false)
  })

  it('อาจารย์เข้าได้เฉพาะนักศึกษาที่ดูแล', () => {
    expect(studentAccessCheck(user('a1', 'advisor'), student)).toBe(true)
    expect(studentAccessCheck(user('a2', 'advisor'), student)).toBe(false)
    expect(studentAccessCheck(user('a1', 'advisor'), { ...student, advisorId: null })).toBe(false)
  })

  it('แอดมินเข้าได้ทุกคน แต่ไม่พบนักศึกษา = ไม่มีสิทธิ์', () => {
    expect(studentAccessCheck(user('x', 'admin'), student)).toBe(true)
    expect(studentAccessCheck(user('x', 'admin'), null)).toBe(false)
  })
})
