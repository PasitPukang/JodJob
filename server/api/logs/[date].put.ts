import {
  LOCKED_MESSAGE,
  isLocked,
  logEntrySchema,
  workDateError,
  type LogResponse
} from '../../../shared/schemas/log'
import { useDb } from '../../db'
import { getStudentIdForUser, upsertLog } from '../../services/logs'
import { getSettings } from '../../services/settings'

// PUT /api/logs/:date (LOG-1) สร้างหรือแก้บันทึกของวันนั้น วันละ 1 บันทึก
// ข้อมูลผูกกับนักศึกษาที่ล็อกอินเสมอ ไม่รับ student_id จาก body
export default defineEventHandler(async (event): Promise<LogResponse> => {
  const user = await requireRole(event, 'student')
  const workDate = getRouterParam(event, 'date')
  const error = workDateError(workDate)
  if (error) throw createError({ statusCode: 400, message: error })
  const { logLockDays } = await getSettings(useDb())
  if (isLocked(workDate!, null, logLockDays)) {
    throw createError({ statusCode: 403, message: LOCKED_MESSAGE })
  }

  const parsed = logEntrySchema.safeParse(await readBody(event).catch(() => undefined))
  if (!parsed.success) {
    throw createError({
      statusCode: 400,
      message: 'ข้อมูลไม่ถูกต้อง',
      data: { issues: parsed.error.issues.map((i) => ({ path: i.path, message: i.message })) }
    })
  }

  const studentId = await getStudentIdForUser(useDb(), user.id)
  if (!studentId) throw createError({ statusCode: 404, message: 'ยังไม่มีข้อมูลนักศึกษาของบัญชีนี้' })
  const entry = await upsertLog(useDb(), studentId, workDate!, parsed.data)
  if (entry === 'locked') throw createError({ statusCode: 403, message: LOCKED_MESSAGE })
  return { entry }
})
