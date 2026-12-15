import { workDateError, type LogResponse } from '../../../shared/schemas/log'
import { useDb } from '../../db'
import { getLog, getStudentIdForUser } from '../../services/logs'

// GET /api/logs/:date (LOG-1) บันทึกของวันนั้นของนักศึกษาที่ล็อกอิน ไม่มีได้ { entry: null }
export default defineEventHandler(async (event): Promise<LogResponse> => {
  const user = await requireRole(event, 'student')
  const workDate = getRouterParam(event, 'date')
  const error = workDateError(workDate)
  if (error) throw createError({ statusCode: 400, message: error })
  const studentId = await getStudentIdForUser(useDb(), user.id)
  if (!studentId) throw createError({ statusCode: 404, message: 'ยังไม่มีข้อมูลนักศึกษาของบัญชีนี้' })
  return { entry: await getLog(useDb(), studentId, workDate!) }
})
