import { useDb } from '../../../db'
import { getStudentIdForUser } from '../../../services/logs'
import { exportReport, sendExport } from '../../../services/report-docx'

// GET /api/me/report/export.docx (RPT-2) ดาวน์โหลดฉบับล่าสุดของตัวเองเป็น .docx (studentId จาก session เท่านั้น)
export default defineEventHandler(async (event) => {
  const user = await requireRole(event, 'student')
  const db = useDb()
  const studentId = await getStudentIdForUser(db, user.id)
  if (!studentId) throw createError({ statusCode: 404, message: 'ยังไม่มีข้อมูลนักศึกษาของบัญชีนี้' })
  const file = await exportReport(db, studentId, user.id, 'docx', requestIp(event))
  if (!file) throw createError({ statusCode: 404, message: 'ยังไม่ได้สร้างเล่ม' })
  return sendExport(event, file)
})
