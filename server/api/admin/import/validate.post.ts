import { useDb } from '../../../db'
import { checkAgainstDb, readCsvUpload } from '../../../services/import'
import type {
  ImportInvalidResponse,
  ImportPreviewResponse
} from '../../../../shared/schemas/import'

// POST /api/admin/import/validate (ADM-1) ตรวจไฟล์ CSV ทุกแถว ไม่เขียนอะไรลงฐานข้อมูล (multipart field "file")
export default defineEventHandler(
  async (event): Promise<ImportPreviewResponse | ImportInvalidResponse> => {
    // multipart ส่งข้ามเว็บได้ จึงรับเฉพาะ request จากหน้าเว็บเดียวกัน (แบบเดียวกับ attachments.post.ts)
    const site = getRequestHeader(event, 'sec-fetch-site')
    if (site && site !== 'same-origin') {
      throw createError({ statusCode: 403, message: 'ไม่มีสิทธิ์เข้าถึง' })
    }
    await requireRole(event, 'admin')

    const check = await checkAgainstDb(useDb(), await readCsvUpload(event))
    if (check.kind === 'fatal') throw createError({ statusCode: 400, message: check.message })
    if (check.kind === 'invalid') return { ok: false, errors: check.errors }
    return { ok: true, rows: check.rows.map(({ cohortId: _cohortId, ...row }) => row) }
  }
)
