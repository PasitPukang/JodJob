import type { H3Event } from 'h3'
import { MUST_CHANGE_PASSWORD_MESSAGE, type AuthUser, type Role } from '../../shared/schemas/auth'
import { useDb } from '../db'
import { getSessionUser, roleCheck } from '../services/auth'

// ผู้ใช้ปัจจุบันจาก cookie + ตรวจแถว sessions ในฐานข้อมูลทุกครั้ง
// (requireUserSession ของ nuxt-auth-utils ตรวจแค่ cookie จึงห้ามใช้แทน)
export async function getCurrentUser(event: H3Event): Promise<AuthUser | null> {
  const session = await getUserSession(event)
  const sessionId = session.secure?.sessionId
  return sessionId ? await getSessionUser(useDb(), sessionId) : null
}

// ทุก API ที่ต้องล็อกอินเรียกตัวนี้ ไม่ส่ง roles = แค่ต้องล็อกอิน
// ผู้ใช้ที่ยังไม่เปลี่ยนรหัสครั้งแรกได้ 403 (AUTH-2)
// AUTH-3 จะเพิ่ม canAccessStudent สำหรับสิทธิ์ระดับข้อมูล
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
