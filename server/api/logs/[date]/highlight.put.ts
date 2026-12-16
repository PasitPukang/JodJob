import { workDateError } from '../../../../shared/schemas/log'
import { highlightSchema, type HighlightResponse } from '../../../../shared/schemas/presentation'
import { useDb } from '../../../db'
import { getStudentIdForUser } from '../../../services/logs'
import { setLogHighlight } from '../../../services/presentation'

// PUT /api/logs/:date/highlight (PRE-1) ติดดาวหรือเอาดาวออกจากบันทึกของตัวเอง
// อนุญาตแม้บันทึกจะถูกล็อกแล้ว เพราะเป็นการเลือกงานเด่น ไม่ได้แก้เนื้อหาบันทึก
export default defineEventHandler(async (event): Promise<HighlightResponse> => {
  const user = await requireRole(event, 'student')
  const workDate = getRouterParam(event, 'date')
  const error = workDateError(workDate)
  if (error) throw createError({ statusCode: 400, message: error })

  const parsed = highlightSchema.safeParse(await readBody(event).catch(() => undefined))
  if (!parsed.success) {
    throw createError({
      statusCode: 400,
      message: 'ข้อมูลไม่ถูกต้อง',
      data: { issues: parsed.error.issues.map((i) => ({ path: i.path, message: i.message })) }
    })
  }

  const studentId = await getStudentIdForUser(useDb(), user.id)
  if (!studentId) throw createError({ statusCode: 404, message: 'ยังไม่มีข้อมูลนักศึกษาของบัญชีนี้' })

  const updated = await setLogHighlight(useDb(), studentId, workDate!, parsed.data.isHighlight)
  if (!updated) throw createError({ statusCode: 404, message: 'ยังไม่มีบันทึกของวันนี้' })
  return updated
})
