import { loginSchema } from '../../../shared/schemas/auth'
import { useDb } from '../../db'
import { login, loginResponse } from '../../services/auth'

// POST /api/auth/login (AUTH-1) เปิดให้ทุกคนเรียกได้ เพราะยังไม่มี session
export default defineEventHandler(async (event) => {
  const parsed = loginSchema.safeParse(await readBody(event).catch(() => undefined))
  if (!parsed.success) {
    throw createError({
      statusCode: 400,
      message: 'ข้อมูลไม่ถูกต้อง',
      data: { issues: parsed.error.issues.map((i) => ({ path: i.path, message: i.message })) }
    })
  }

  const result = await login(useDb(), parsed.data, { ip: requestIp(event) })
  const { status, body } = loginResponse(result)

  if (result.kind === 'ok') {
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
