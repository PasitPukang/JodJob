import type { CommentsResponse } from '../../../../shared/schemas/comment'
import { workDateError } from '../../../../shared/schemas/log'
import { useDb } from '../../../db'
import { openThread } from '../../../services/comments'
import { getLogId, getStudentIdForUser } from '../../../services/logs'

// GET /api/logs/:date/comments (ADV-2) เธรดคอมเมนต์ในบันทึกของนักศึกษาที่ล็อกอิน
// เปิดเธรด = อ่านแล้ว (อัปเดต last_seen_at) จุดแจ้งเตือนของบันทึกนี้จึงหายไป
export default defineEventHandler(async (event): Promise<CommentsResponse> => {
  const user = await requireRole(event, 'student')
  const workDate = getRouterParam(event, 'date')
  const error = workDateError(workDate)
  if (error) throw createError({ statusCode: 400, message: error })
  const studentId = await getStudentIdForUser(useDb(), user.id)
  if (!studentId) throw createError({ statusCode: 404, message: 'ยังไม่มีข้อมูลนักศึกษาของบัญชีนี้' })
  const log = await getLogId(useDb(), studentId, workDate!)
  if (!log) throw createError({ statusCode: 404, message: 'ไม่พบบันทึกของวันนี้' })
  return { comments: await openThread(useDb(), log.id, user.id) }
})
