import { studentIdSchema, type AdvisorStudentDetail } from '../../../../../shared/schemas/advisor'
import { todayInBangkok } from '../../../../../shared/schemas/log'
import { useDb } from '../../../../db'
import { getAdvisedStudentDetail } from '../../../../services/advisor'

// GET /api/advisor/students/:id (ADV-1) สรุปของนักศึกษาหนึ่งคน เฉพาะอาจารย์ที่ดูแลคนนี้
// แอดมินไม่ใช้ API นี้ (เป็น API ของอาจารย์) ไม่มีสิทธิ์และไม่พบนักศึกษาได้ 403 เหมือนกัน
export default defineEventHandler(async (event): Promise<AdvisorStudentDetail> => {
  const user = await requireRole(event, 'advisor')
  const id = studentIdSchema.safeParse(getRouterParam(event, 'id'))
  if (!id.success) throw createError({ statusCode: 400, message: id.error.issues[0]!.message })

  const detail = await getAdvisedStudentDetail(useDb(), user.id, id.data, todayInBangkok())
  if (!detail) throw createError({ statusCode: 403, message: 'ไม่มีสิทธิ์เข้าถึง' })
  return detail
})
