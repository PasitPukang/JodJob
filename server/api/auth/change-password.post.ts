import {
  WRONG_CURRENT_PASSWORD_MESSAGE,
  changePasswordSchema,
  type ChangePasswordResponse
} from '../../../shared/schemas/auth'
import { useDb } from '../../db'
import { changePassword, isJsonContentType, lockedMessage, redirectFor } from '../../services/auth'
import { enforceRateLimit, passwordChangeLimiter } from '../../services/rate-limit'
import { getSettings } from '../../services/settings'

// POST /api/auth/change-password (AUTH-2) เรียกได้แม้ยังไม่เปลี่ยนรหัสครั้งแรก
export default defineEventHandler(async (event): Promise<ChangePasswordResponse> => {
  // กัน CSRF แบบเดียวกับ login
  if (!isJsonContentType(getRequestHeader(event, 'content-type'))) {
    throw createError({ statusCode: 415, message: 'ต้องส่งข้อมูลเป็น JSON' })
  }
  const user = await requireLogin(event)
  enforceRateLimit(event, passwordChangeLimiter, user.id)
  const parsed = changePasswordSchema.safeParse(await readBody(event).catch(() => undefined))
  if (!parsed.success) {
    throw createError({
      statusCode: 400,
      message: 'ข้อมูลไม่ถูกต้อง',
      data: { issues: parsed.error.issues.map((i) => ({ path: i.path, message: i.message })) }
    })
  }

  // schema ตรวจขั้นต่ำ 8 ตัว ส่วนค่าที่ซูเปอร์แอดมินตั้ง (SYS-2) ตรวจที่นี่จากค่าปัจจุบัน
  const { passwordMinLength } = await getSettings(useDb())
  if (parsed.data.newPassword.length < passwordMinLength) {
    const message = `รหัสผ่านใหม่ต้องมีอย่างน้อย ${passwordMinLength} ตัว`
    throw createError({
      statusCode: 400,
      message,
      data: { issues: [{ path: ['newPassword'], message }] }
    })
  }

  const result = await changePassword(useDb(), user.id, parsed.data, { ip: requestIp(event) })
  if (result.kind === 'locked') {
    setResponseHeader(event, 'Retry-After', result.retryAfterMinutes * 60)
    throw createError({
      statusCode: 423,
      message: lockedMessage(result.retryAfterMinutes),
      data: { retryAfterMinutes: result.retryAfterMinutes }
    })
  }
  if (result.kind === 'invalid') {
    throw createError({ statusCode: 400, message: WRONG_CURRENT_PASSWORD_MESSAGE })
  }

  // session id ใหม่ (แถวเก่าถูกลบใน changePassword แล้ว) และข้อมูลผู้ใช้ที่ปลด flag แล้ว
  await replaceUserSession(event, { user: result.user, secure: { sessionId: result.sessionId } })
  return { user: result.user, redirectTo: redirectFor(result.user) }
})
