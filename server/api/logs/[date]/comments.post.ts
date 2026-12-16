import { commentBodySchema, type Comment } from '../../../../shared/schemas/comment'
import { workDateError } from '../../../../shared/schemas/log'
import { useDb } from '../../../db'
import { addComment } from '../../../services/comments'
import { getLogId, getStudentIdForUser } from '../../../services/logs'

// POST /api/logs/:date/comments (ADV-2) นักศึกษาตอบคอมเมนต์ในบันทึกของตัวเอง
// ตอบได้แม้บันทึกถูกล็อก (LOG-4 ล็อกแค่การแก้บันทึก)
export default defineEventHandler(async (event): Promise<{ comment: Comment }> => {
  // รับเฉพาะ request จากหน้าเว็บเดียวกัน แบบ attachments.post.ts
  const site = getRequestHeader(event, 'sec-fetch-site')
  if (site && site !== 'same-origin') {
    throw createError({ statusCode: 403, message: 'ไม่มีสิทธิ์เข้าถึง' })
  }
  const user = await requireRole(event, 'student')
  const workDate = getRouterParam(event, 'date')
  const error = workDateError(workDate)
  if (error) throw createError({ statusCode: 400, message: error })

  const parsed = commentBodySchema.safeParse(await readBody(event).catch(() => undefined))
  if (!parsed.success) {
    throw createError({ statusCode: 400, message: parsed.error.issues[0]!.message })
  }

  const studentId = await getStudentIdForUser(useDb(), user.id)
  if (!studentId) throw createError({ statusCode: 404, message: 'ยังไม่มีข้อมูลนักศึกษาของบัญชีนี้' })
  const log = await getLogId(useDb(), studentId, workDate!)
  if (!log) throw createError({ statusCode: 404, message: 'ไม่พบบันทึกของวันนี้' })
  setResponseStatus(event, 201)
  return { comment: await addComment(useDb(), log.id, user.id, parsed.data.body) }
})
