import { studentIdSchema } from '../../../../../../../shared/schemas/advisor'
import type { CommentsResponse } from '../../../../../../../shared/schemas/comment'
import { workDateError } from '../../../../../../../shared/schemas/log'
import { useDb } from '../../../../../../db'
import { getAdvisedLogId, openThread } from '../../../../../../services/comments'

// GET /api/advisor/students/:id/logs/:date/comments (ADV-2) เธรดคอมเมนต์ในบันทึกของนักศึกษาที่ดูแล
// ไม่ใช่นักศึกษาที่ดูแลหรือไม่มีบันทึกวันนั้น ได้ 404 เหมือนกัน (ไม่บอกว่ามีอยู่)
export default defineEventHandler(async (event): Promise<CommentsResponse> => {
  const user = await requireRole(event, 'advisor')
  const id = studentIdSchema.safeParse(getRouterParam(event, 'id'))
  if (!id.success) throw createError({ statusCode: 400, message: id.error.issues[0]!.message })
  const workDate = getRouterParam(event, 'date')
  const error = workDateError(workDate)
  if (error) throw createError({ statusCode: 400, message: error })

  const logId = await getAdvisedLogId(useDb(), user.id, id.data, workDate!)
  if (!logId) throw createError({ statusCode: 404, message: 'ไม่พบบันทึก' })
  return { comments: await openThread(useDb(), logId, user.id) }
})
