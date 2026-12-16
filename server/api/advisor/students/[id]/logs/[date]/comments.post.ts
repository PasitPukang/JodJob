import { studentIdSchema } from '../../../../../../../shared/schemas/advisor'
import { commentBodySchema, type Comment } from '../../../../../../../shared/schemas/comment'
import { workDateError } from '../../../../../../../shared/schemas/log'
import { useDb } from '../../../../../../db'
import { addComment, getAdvisedLogId } from '../../../../../../services/comments'

// POST /api/advisor/students/:id/logs/:date/comments (ADV-2) อาจารย์คอมเมนต์ใต้บันทึก
// คอมเมนต์ได้แม้บันทึกถูกล็อก ไม่ใช่นักศึกษาที่ดูแลหรือไม่มีบันทึก ได้ 404
export default defineEventHandler(async (event): Promise<{ comment: Comment }> => {
  // รับเฉพาะ request จากหน้าเว็บเดียวกัน แบบ attachments.post.ts
  const site = getRequestHeader(event, 'sec-fetch-site')
  if (site && site !== 'same-origin') {
    throw createError({ statusCode: 403, message: 'ไม่มีสิทธิ์เข้าถึง' })
  }
  const user = await requireRole(event, 'advisor')
  const id = studentIdSchema.safeParse(getRouterParam(event, 'id'))
  if (!id.success) throw createError({ statusCode: 400, message: id.error.issues[0]!.message })
  const workDate = getRouterParam(event, 'date')
  const error = workDateError(workDate)
  if (error) throw createError({ statusCode: 400, message: error })

  const parsed = commentBodySchema.safeParse(await readBody(event).catch(() => undefined))
  if (!parsed.success) {
    throw createError({ statusCode: 400, message: parsed.error.issues[0]!.message })
  }

  const logId = await getAdvisedLogId(useDb(), user.id, id.data, workDate!)
  if (!logId) throw createError({ statusCode: 404, message: 'ไม่พบบันทึก' })
  setResponseStatus(event, 201)
  return { comment: await addComment(useDb(), logId, user.id, parsed.data.body) }
})
