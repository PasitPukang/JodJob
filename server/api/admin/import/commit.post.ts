import { useDb } from '../../../db'
import { checkAgainstDb, commitImport, readCsvUpload } from '../../../services/import'
import type { ImportCommitResponse } from '../../../../shared/schemas/import'

// POST /api/admin/import/commit (ADM-1) ตรวจไฟล์ใหม่ทั้งหมดอีกรอบ แล้วสร้างบัญชีใน transaction เดียว
// ส่งไฟล์เดิมซ้ำ (multipart field "file") เพราะ server ไม่เก็บไฟล์ระหว่างขั้นตอน และไม่เชื่อผลตรวจจากฝั่งหน้าเว็บ
export default defineEventHandler(async (event): Promise<ImportCommitResponse> => {
  const site = getRequestHeader(event, 'sec-fetch-site')
  if (site && site !== 'same-origin') {
    throw createError({ statusCode: 403, message: 'ไม่มีสิทธิ์เข้าถึง' })
  }
  const admin = await requireRole(event, 'admin')

  const db = useDb()
  const check = await checkAgainstDb(db, await readCsvUpload(event))
  if (check.kind === 'fatal') throw createError({ statusCode: 400, message: check.message })
  if (check.kind === 'invalid') {
    throw createError({
      statusCode: 422,
      message: 'มีแถวที่ไม่ผ่านการตรวจ ยังไม่ได้บันทึกอะไร',
      data: { errors: check.errors }
    })
  }

  // audit เขียนใน transaction เดียวกับการสร้างบัญชี (writeAudit ใช้ db ตัวนอก จึงใช้ตรงนี้ไม่ได้)
  const result = await commitImport(db, check.rows, admin.id, requestIp(event))
  if (result.kind === 'conflict') {
    throw createError({
      statusCode: 409,
      message: 'อีเมลหรือรหัสนักศึกษาถูกใช้ไปแล้วระหว่างบันทึก ยังไม่ได้บันทึกอะไร กรุณาตรวจไฟล์ใหม่'
    })
  }
  // รหัสผ่านอยู่ใน response นี้เท่านั้น ห้ามให้ browser หรือ proxy เก็บ
  setResponseHeader(event, 'cache-control', 'no-store')
  setResponseStatus(event, 201)
  return { created: result.created }
})
