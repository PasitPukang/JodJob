import { auditQuerySchema, type AuditLogPage } from '../../../shared/schemas/audit'
import { useDb } from '../../db'
import { listAuditLogs } from '../../services/audit-query'

// GET /api/admin/audit-logs (ADM-3) ดู audit log กรองตาม action และช่วงวัน แบ่งหน้า
// มีแค่ GET: audit_logs เพิ่มได้อย่างเดียว ห้ามเพิ่ม API แก้หรือลบ
export default defineEventHandler(async (event): Promise<AuditLogPage> => {
  await requireRole(event, 'admin')
  const parsed = auditQuerySchema.safeParse(getQuery(event))
  if (!parsed.success) {
    throw createError({
      statusCode: 400,
      message: 'ข้อมูลไม่ถูกต้อง',
      data: { issues: parsed.error.issues.map((i) => ({ path: i.path, message: i.message })) }
    })
  }
  return listAuditLogs(useDb(), parsed.data)
})
