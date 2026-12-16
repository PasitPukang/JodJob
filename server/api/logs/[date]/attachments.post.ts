import {
  ATTACHMENT_TYPE_LABEL,
  LOCKED_MESSAGE,
  isLocked,
  workDateError
} from '../../../../shared/schemas/log'
import { useDb } from '../../../db'
import { detectFileType, saveAttachment, uploadRoot } from '../../../services/attachments'
import { getLogId, getStudentIdForUser } from '../../../services/logs'
import { getSettings } from '../../../services/settings'

// POST /api/logs/:date/attachments (LOG-2) แนบรูปหรือ PDF 1 ไฟล์ (multipart field "file")
// ต้องบันทึกของวันนั้นก่อนจึงแนบได้ ไฟล์ผูกกับบันทึกของนักศึกษาที่ล็อกอินเสมอ
export default defineEventHandler(async (event) => {
  // multipart ส่งข้ามเว็บได้ (เช็ก JSON-only แบบ login ใช้ไม่ได้) จึงรับเฉพาะ request จากหน้าเว็บเดียวกัน
  const site = getRequestHeader(event, 'sec-fetch-site')
  if (site && site !== 'same-origin') {
    throw createError({ statusCode: 403, message: 'ไม่มีสิทธิ์เข้าถึง' })
  }
  const user = await requireRole(event, 'student')
  const workDate = getRouterParam(event, 'date')
  const dateError = workDateError(workDate)
  if (dateError) throw createError({ statusCode: 400, message: dateError })

  // ขนาดและชนิดไฟล์มาจากค่าตั้ง (SYS-2) อ่านใหม่ทุก request
  const settings = await getSettings(useDb())
  const maxBytes = settings.attachmentMaxMb * 1024 * 1024
  const tooLarge = `ไฟล์ต้องไม่เกิน ${settings.attachmentMaxMb} MB`

  // ตัดก่อนอ่าน body ทั้งก้อนเข้า memory (เผื่อ header ของ multipart ไว้ 64 KB)
  const length = Number(getRequestHeader(event, 'content-length'))
  if (!length || length > maxBytes + 64 * 1024) {
    throw createError({ statusCode: 413, message: tooLarge })
  }

  const studentId = await getStudentIdForUser(useDb(), user.id)
  if (!studentId) throw createError({ statusCode: 404, message: 'ยังไม่มีข้อมูลนักศึกษาของบัญชีนี้' })
  const log = await getLogId(useDb(), studentId, workDate!)
  if (!log) throw createError({ statusCode: 404, message: 'กรุณาบันทึกของวันนี้ก่อนแนบไฟล์' })
  if (isLocked(workDate!, log.lockedAt, settings.logLockDays)) {
    throw createError({ statusCode: 403, message: LOCKED_MESSAGE })
  }

  const parts = await readMultipartFormData(event).catch(() => undefined)
  const file = parts?.find((p) => p.name === 'file' && p.filename !== undefined)
  if (!file || file.data.length === 0) {
    throw createError({ statusCode: 400, message: 'กรุณาเลือกไฟล์' })
  }
  if (file.data.length > maxBytes) {
    throw createError({ statusCode: 413, message: tooLarge })
  }
  const type = detectFileType(file.data, settings.attachmentTypes)
  if (!type) {
    const names = settings.attachmentTypes.map((t) => ATTACHMENT_TYPE_LABEL[t] ?? t).join(', ')
    throw createError({ statusCode: 415, message: `แนบได้เฉพาะไฟล์ ${names}` })
  }

  const root = uploadRoot(useRuntimeConfig(event).uploadDir)
  const result = await saveAttachment(useDb(), root, log.id, file.data, type)
  if (result.kind === 'too_many') {
    throw createError({ statusCode: 409, message: 'แนบไฟล์ได้ไม่เกิน 10 ไฟล์ต่อบันทึก' })
  }
  if (result.kind === 'quota') {
    throw createError({ statusCode: 413, message: 'พื้นที่ไฟล์แนบรวมเต็มแล้ว (200 MB)' })
  }
  setResponseStatus(event, 201)
  return { attachment: result.attachment }
})
