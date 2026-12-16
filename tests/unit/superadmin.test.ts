// SYS-1: role superadmin สิทธิ์ทับ admin และกติกาจัดการบัญชีแอดมิน (ฟังก์ชันล้วน ไม่ต่อฐานข้อมูล)
import { describe, expect, it } from 'vitest'
import { redirectFor, roleCheck, studentAccessCheck } from '../../server/services/auth'
import { canManage, isProtectedRole } from '../../server/services/users-admin'
import { roleHome, type AuthUser, type Role } from '../../shared/schemas/auth'
import {
  adminCreateSchema,
  userListQuerySchema,
  userRoleSchema,
  userUpdateSchema
} from '../../shared/schemas/user-admin'

const user = (id: string, role: Role): AuthUser => ({
  id,
  name: id,
  email: `${id}@jodjob.test`,
  role,
  mustChangePassword: false
})

describe('requireRole: superadmin ผ่านทุกด่านของ admin', () => {
  it('ด่าน admin ผ่าน แต่ด่าน student/advisor ไม่ผ่าน', () => {
    expect(roleCheck(user('s', 'superadmin'), ['admin'])).toBeNull()
    expect(roleCheck(user('s', 'superadmin'), ['superadmin'])).toBeNull()
    expect(roleCheck(user('s', 'superadmin'), ['student'])).toBe(403)
    expect(roleCheck(user('s', 'superadmin'), ['advisor'])).toBe(403)
  })

  it('ด่าน superadmin: admin และ role อื่นไม่ผ่าน', () => {
    expect(roleCheck(user('a', 'admin'), ['superadmin'])).toBe(403)
    expect(roleCheck(user('a', 'advisor'), ['superadmin'])).toBe(403)
    expect(roleCheck(user('a', 'student'), ['superadmin'])).toBe(403)
  })

  it('superadmin ที่ยังไม่เปลี่ยนรหัสครั้งแรกยังโดนบังคับเหมือนคนอื่น', () => {
    const fresh = { ...user('s', 'superadmin'), mustChangePassword: true }
    expect(roleCheck(fresh, ['admin'])).toBe('must_change_password')
  })

  it('เข้าดูข้อมูลนักศึกษาได้ทุกคนเหมือนแอดมิน และใช้หน้า /admin', () => {
    expect(studentAccessCheck(user('s', 'superadmin'), { userId: 'x', advisorId: null })).toBe(true)
    expect(studentAccessCheck(user('s', 'superadmin'), null)).toBe(false)
    expect(redirectFor({ role: 'superadmin', mustChangePassword: false })).toBe('/admin')
    expect(roleHome('superadmin')).toBe('admin')
    expect(roleHome('advisor')).toBe('advisor')
  })
})

describe('canManage', () => {
  const sup = { id: 'sup', isSuperadmin: true }
  const adm = { id: 'adm', isSuperadmin: false }

  it('แอดมินจัดการได้เฉพาะนักศึกษาและอาจารย์', () => {
    expect(canManage(adm, { id: 'x', role: 'student' })).toBe(true)
    expect(canManage(adm, { id: 'x', role: 'advisor' })).toBe(true)
    expect(canManage(adm, { id: 'x', role: 'admin' })).toBe(false)
    expect(canManage(adm, { id: 'x', role: 'superadmin' })).toBe(false)
    expect(canManage(adm, { id: 'adm', role: 'admin' })).toBe(false)
  })

  it('ซูเปอร์แอดมินจัดการแอดมินและซูเปอร์แอดมินคนอื่นได้ แต่ไม่ใช่ตัวเอง', () => {
    expect(canManage(sup, { id: 'x', role: 'admin' })).toBe(true)
    expect(canManage(sup, { id: 'x', role: 'superadmin' })).toBe(true)
    expect(canManage(sup, { id: 'sup', role: 'superadmin' })).toBe(false)
  })

  it('บัญชี superadmin ถือเป็นบัญชีที่ต้องป้องกัน', () => {
    expect(isProtectedRole('superadmin')).toBe(true)
  })
})

describe('schema: กันยกระดับสิทธิ์ผ่าน body', () => {
  it('userRoleSchema รับเฉพาะ advisor/admin/superadmin และไม่มีฟิลด์อื่น', () => {
    expect(userRoleSchema.parse({ role: 'superadmin' })).toEqual({ role: 'superadmin' })
    expect(userRoleSchema.safeParse({ role: 'student' }).success).toBe(false)
    expect(userRoleSchema.safeParse({ role: 'root' }).success).toBe(false)
    expect(userRoleSchema.safeParse({}).success).toBe(false)
    expect(userRoleSchema.safeParse({ role: 'admin', userId: 'x' }).success).toBe(false)
  })

  it('สร้างแอดมิน: ส่ง role/password มาเองไม่ได้ อีเมลแปลงเป็นตัวพิมพ์เล็ก', () => {
    expect(adminCreateSchema.parse({ email: ' New@JodJob.test ', name: ' ก ' })).toEqual({
      email: 'new@jodjob.test',
      name: 'ก'
    })
    const base = { email: 'a@jodjob.test', name: 'ก' }
    expect(adminCreateSchema.safeParse({ ...base, role: 'superadmin' }).success).toBe(false)
    expect(adminCreateSchema.safeParse({ ...base, password: 'x' }).success).toBe(false)
    expect(adminCreateSchema.safeParse({ ...base, email: 'not-email' }).success).toBe(false)
  })

  it('PATCH ผู้ใช้ยังส่ง role มาไม่ได้ (เปลี่ยน role ต้องผ่าน /role เท่านั้น)', () => {
    expect(userUpdateSchema.safeParse({ name: 'ก', role: 'superadmin' }).success).toBe(false)
  })

  it('กรองรายชื่อด้วย role superadmin ได้', () => {
    expect(userListQuerySchema.parse({ role: 'superadmin' }).role).toBe('superadmin')
  })
})
