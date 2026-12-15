import type { H3Event } from 'h3'
import { MUST_CHANGE_PASSWORD_MESSAGE, type AuthUser, type Role } from '../../shared/schemas/auth'
import { useDb } from '../db'
import { canAccessStudent, getSessionUser, roleCheck } from '../services/auth'

// ผู้ใช้ปัจจุบันจาก cookie + ตรวจแถว sessions ในฐานข้อมูลทุกครั้ง
// (requireUserSession ของ nuxt-auth-utils ตรวจแค่ cookie จึงห้ามใช้แทน)
export async function getCurrentUser(event: H3Event): Promise<AuthUser | null> {
  const session = await getUserSession(event)
  const sessionId = session.secure?.sessionId
  return sessionId ? await getSessionUser(useDb(), sessionId) : null
}

// ทุก API ที่ต้องล็อกอินเรียกตัวนี้ ไม่ส่ง roles = แค่ต้องล็อกอิน
// ผู้ใช้ที่ยังไม่เปลี่ยนรหัสครั้งแรกได้ 403 (AUTH-2)
// API ที่อ่าน/แก้ข้อมูลของนักศึกษาคนใดคนหนึ่ง ใช้ requireStudentAccess แทน (AUTH-3)
export function requireRole(event: H3Event, ...roles: Role[]): Promise<AuthUser> {
  return authorize(event, roles, false)
}

// ใช้เฉพาะ API ที่ผู้ใช้ต้องเรียกได้ก่อนเปลี่ยนรหัสครั้งแรก (me, change-password)
export function requireLogin(event: H3Event): Promise<AuthUser> {
  return authorize(event, [], true)
}

async function authorize(event: H3Event, roles: Role[], allowMustChange: boolean) {
  const user = await getCurrentUser(event)
  const status = roleCheck(user, roles, allowMustChange)
  if (status === 401) {
    await clearUserSession(event)
    throw createError({ statusCode: 401, message: 'กรุณาเข้าสู่ระบบ' })
  }
  if (status === 'must_change_password') {
    throw createError({
      statusCode: 403,
      message: MUST_CHANGE_PASSWORD_MESSAGE,
      data: { redirectTo: '/change-password' }
    })
  }
  if (status === 403) {
    throw createError({ statusCode: 403, message: 'ไม่มีสิทธิ์เข้าถึง' })
  }
  return user!
}

// ล็อกอินแล้ว และมีสิทธิ์ดูข้อมูลของนักศึกษาคนนี้ (studentId = students.id) ไม่งั้น 403
// route ต้อง query ด้วย studentId ตัวนี้เท่านั้น และ API ที่เขียนข้อมูลต้องจำกัด role เพิ่ม (อาจารย์ผ่าน guard นี้ด้วย)
export async function requireStudentAccess(event: H3Event, studentId: string): Promise<AuthUser> {
  const user = await requireRole(event)
  if (!(await canAccessStudent(useDb(), user, studentId))) {
    throw createError({ statusCode: 403, message: 'ไม่มีสิทธิ์เข้าถึง' })
  }
  return user
}
