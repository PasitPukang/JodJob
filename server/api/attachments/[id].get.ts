import { z } from 'zod'
import { useDb } from '../../db'
import { findAttachment, readAttachment, uploadRoot } from '../../services/attachments'

// GET /api/attachments/:id (LOG-2) ดาวน์โหลดไฟล์แนบ เฉพาะคนที่มีสิทธิ์ดูนักศึกษาเจ้าของบันทึก
// ไม่มีไฟล์หรือไม่มีสิทธิ์ได้ 403 เหมือนกัน (ไม่บอกว่ามีไฟล์นั้นหรือไม่)
export default defineEventHandler(async (event) => {
  await requireRole(event)
  const id = getRouterParam(event, 'id')
  const row = z.uuid().safeParse(id).success ? await findAttachment(useDb(), id!) : null
  if (!row) throw createError({ statusCode: 403, message: 'ไม่มีสิทธิ์เข้าถึง' })
  await requireStudentAccess(event, row.studentId)

  const data = await readAttachment(uploadRoot(useRuntimeConfig(event).uploadDir), row.filePath)
  setResponseHeaders(event, {
    'Content-Type': row.mime,
    'Content-Disposition': `attachment; filename="${row.filePath}"`,
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "sandbox; default-src 'none'",
    'Cache-Control': 'private, no-store'
  })
  return data
})
