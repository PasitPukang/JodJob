import { studentIdSchema } from '../../../../../../shared/schemas/advisor'
import { workDateError, type LogResponse } from '../../../../../../shared/schemas/log'
import { useDb } from '../../../../../db'
import { getAdvisedStudentLog } from '../../../../../services/advisor'

// GET /api/advisor/students/:id/logs/:date (ADV-1) บันทึกของวันนั้น ดูได้อย่างเดียว
// ไม่มีบันทึกได้ { entry: null } ไม่ใช่นักศึกษาที่ดูแลได้ 403
export default defineEventHandler(async (event): Promise<LogResponse> => {
  const user = await requireRole(event, 'advisor')
  const id = studentIdSchema.safeParse(getRouterParam(event, 'id'))
  if (!id.success) throw createError({ statusCode: 400, message: id.error.issues[0]!.message })

  const workDate = getRouterParam(event, 'date')
  const error = workDateError(workDate)
  if (error) throw createError({ statusCode: 400, message: error })

  const log = await getAdvisedStudentLog(useDb(), user.id, id.data, workDate!)
  if (!log) throw createError({ statusCode: 403, message: 'ไม่มีสิทธิ์เข้าถึง' })
  return log
})
