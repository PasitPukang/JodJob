import type { StudentSlotsResponse } from '../../../../shared/schemas/slot'
import { useDb } from '../../../db'
import { getStudentIdForUser } from '../../../services/logs'
import { listStudentSlots } from '../../../services/slots'

// GET /api/me/slots (SLOT-1) รอบที่จองแล้ว + รอบว่างของอาจารย์ที่ปรึกษาและรุ่นตัวเอง
export default defineEventHandler(async (event): Promise<StudentSlotsResponse> => {
  const user = await requireRole(event, 'student')
  const studentId = await getStudentIdForUser(useDb(), user.id)
  if (!studentId) throw createError({ statusCode: 404, message: 'ยังไม่มีข้อมูลนักศึกษาของบัญชีนี้' })
  return listStudentSlots(useDb(), studentId)
})
