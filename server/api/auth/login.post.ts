import { loginSchema } from '../../../shared/schemas/auth'
import { useDb } from '../../db'
import { deleteSession, isJsonContentType, login, loginResponse } from '../../services/auth'
import { enforceRateLimit, loginEmailLimiter, loginIpLimiter } from '../../services/rate-limit'

// POST /api/auth/login (AUTH-1) เปิดให้ทุกคนเรียกได้ เพราะยังไม่มี session
export default defineEventHandler(async (event) => {
  // กัน login CSRF: ฟอร์มจากเว็บอื่นส่งได้แค่ form-urlencoded
  if (!isJsonContentType(getRequestHeader(event, 'content-type'))) {
    throw createError({ statusCode: 415, message: 'ต้องส่งข้อมูลเป็น JSON' })
  }
  // rate limit ก่อนแตะ DB หรือ argon2 (แยกจากการล็อกบัญชีใน DB ซึ่งยังทำงานเหมือนเดิม)
  const ip = requestIp(event)
  enforceRateLimit(event, loginIpLimiter, ip ?? 'unknown')
  const parsed = loginSchema.safeParse(await readBody(event).catch(() => undefined))
  if (!parsed.success) {
    throw createError({
      statusCode: 400,
      message: 'ข้อมูลไม่ถูกต้อง',
      data: { issues: parsed.error.issues.map((i) => ({ path: i.path, message: i.message })) }
    })
  }

  enforceRateLimit(event, loginEmailLimiter, parsed.data.email.trim().toLowerCase())

  const result = await login(useDb(), parsed.data, { ip })
  const { status, body } = loginResponse(result)

  if (result.kind === 'ok') {
    // ล็อกอินซ้ำในเบราว์เซอร์เดิม: ยกเลิกแถว sessions เก่าก่อนออก cookie ใหม่
    const previous = (await getUserSession(event)).secure?.sessionId
    if (previous) {
      await deleteSession(useDb(), previous)
    }
    // เก็บเฉพาะข้อมูลที่จำเป็นใน cookie (sealed, httpOnly) และ id แถว sessions ไว้ฝั่ง server
    await replaceUserSession(event, {
      user: result.user,
      secure: { sessionId: result.sessionId }
    })
  } else if (result.kind === 'locked') {
    setResponseHeader(event, 'Retry-After', result.retryAfterMinutes * 60)
  }

  setResponseStatus(event, status)
  return body
})
