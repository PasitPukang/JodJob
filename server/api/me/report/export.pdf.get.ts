import { useDb } from '../../../db'
import { getStudentIdForUser } from '../../../services/logs'
import { exportReport, sendExport } from '../../../services/report-docx'
import {
  createSofficeConverter,
  PdfBusyError,
  PdfConvertError,
  PdfTimeoutError,
  PdfUnavailableError,
  pdfLimiter
} from '../../../services/report-pdf'

// GET /api/me/report/export.pdf (RPT-2) แปลง .docx ฉบับล่าสุดของตัวเองเป็น PDF ด้วย LibreOffice
// คนละ 1 งานพร้อมกัน (429) และทั้ง process ไม่เกิน 2 งาน (503) ไม่มี LibreOffice = 503
export default defineEventHandler(async (event) => {
  const user = await requireRole(event, 'student')
  const db = useDb()
  const studentId = await getStudentIdForUser(db, user.id)
  if (!studentId) throw createError({ statusCode: 404, message: 'ยังไม่มีข้อมูลนักศึกษาของบัญชีนี้' })
  const toPdf = createSofficeConverter({ binary: useRuntimeConfig(event).sofficePath })
  try {
    const file = await pdfLimiter(studentId, () =>
      exportReport(db, studentId, user.id, 'pdf', requestIp(event), toPdf)
    )
    if (!file) throw createError({ statusCode: 404, message: 'ยังไม่ได้สร้างเล่ม' })
    return sendExport(event, file)
  } catch (e) {
    if (e instanceof PdfBusyError) {
      setResponseHeader(event, 'Retry-After', 10)
      throw e.scope === 'student'
        ? createError({ statusCode: 429, message: 'กำลังสร้าง PDF อยู่ รอสักครู่แล้วลองใหม่' })
        : createError({ statusCode: 503, message: 'ระบบกำลังสร้าง PDF ให้ผู้ใช้อื่น ลองใหม่อีกครั้ง' })
    }
    if (e instanceof PdfUnavailableError) {
      throw createError({ statusCode: 503, message: 'ระบบแปลง PDF ยังไม่พร้อมใช้งาน' })
    }
    if (e instanceof PdfTimeoutError) {
      console.error('[report-pdf]', e.message)
      throw createError({ statusCode: 504, message: 'สร้าง PDF นานเกินไป ลองใหม่อีกครั้ง' })
    }
    if (e instanceof PdfConvertError) {
      console.error('[report-pdf]', e.message)
      throw createError({ statusCode: 500, message: 'สร้าง PDF ไม่สำเร็จ ลองใหม่อีกครั้ง' })
    }
    throw e
  }
})
