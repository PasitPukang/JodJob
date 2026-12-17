// Zod schema ของหน้าดู audit log (ADM-3) ใช้ร่วมกันทั้งหน้า /admin/audit และ server
// สัญญา API ดู docs/api/admin-audit.md
import { z } from 'zod'

export const AUDIT_MAX_LIMIT = 100
export const AUDIT_DEFAULT_LIMIT = 50
export const AUDIT_MAX_PAGE = 1000

// action ที่ตัวกรองบนหน้าเว็บเลือกได้ (ตรงกับ AuditEvent ใน server/services/audit.ts)
// API รับ action อะไรก็ได้ เพราะ action ใหม่ (เช่นเปลี่ยนสิทธิ์ อนุมัติเล่ม) จะเพิ่มทีหลัง
export const AUDIT_ACTION_FILTERS = [
  'login_success',
  'login_failed',
  'account_locked',
  'logout',
  'password_changed',
  'password_change_failed',
  'user_updated',
  'user_activated',
  'user_deactivated',
  'password_reset',
  'account_unlocked',
  'user_created',
  'role_changed',
  'setting_updated',
  'cohort_created',
  'cohort_updated',
  'advisor_changed',
  'company_created',
  'company_updated',
  'slot_created',
  'slot_booked',
  'report_created',
  'report_updated',
  'holiday_created',
  'holiday_deleted',
  'holidays_imported',
  'report_exported',
  'report_submitted',
  'report_reviewed'
] as const

const dateParam = z.iso.date({ error: 'วันที่ไม่ถูกต้อง' })

// query string ของ GET /api/admin/audit-logs
export const auditQuerySchema = z
  .object({
    action: z
      .string()
      .trim()
      .min(1, { error: 'action ว่างไม่ได้' })
      .max(100, { error: 'action ยาวเกินไป' })
      .optional(),
    // ช่วงวันตามเวลาไทย รวมทั้งวันเริ่มและวันสิ้นสุด
    from: dateParam.optional(),
    to: dateParam.optional(),
    page: z.coerce
      .number({ error: 'หน้าไม่ถูกต้อง' })
      .int({ error: 'หน้าไม่ถูกต้อง' })
      .min(1, { error: 'หน้าไม่ถูกต้อง' })
      .max(AUDIT_MAX_PAGE, { error: `หน้าต้องไม่เกิน ${AUDIT_MAX_PAGE}` })
      .default(1),
    limit: z.coerce
      .number({ error: 'จำนวนต่อหน้าไม่ถูกต้อง' })
      .int({ error: 'จำนวนต่อหน้าไม่ถูกต้อง' })
      .min(1, { error: 'จำนวนต่อหน้าไม่ถูกต้อง' })
      .max(AUDIT_MAX_LIMIT, { error: `จำนวนต่อหน้าต้องไม่เกิน ${AUDIT_MAX_LIMIT}` })
      .default(AUDIT_DEFAULT_LIMIT)
  })
  .refine((v) => !v.from || !v.to || v.from <= v.to, {
    path: ['to'],
    error: 'วันสิ้นสุดต้องไม่ก่อนวันเริ่ม'
  })

export type AuditQuery = z.output<typeof auditQuerySchema>

// ช่วงเวลาครึ่งเปิด [from, to) ของวันตามเวลาไทย (UTC+7 ไม่มี DST) null = ไม่จำกัดด้านนั้น
export function auditDateRange(q: Pick<AuditQuery, 'from' | 'to'>): {
  from: Date | null
  to: Date | null
} {
  const from = q.from ? new Date(`${q.from}T00:00:00+07:00`) : null
  const to = q.to ? new Date(new Date(`${q.to}T00:00:00+07:00`).getTime() + 86_400_000) : null
  return { from, to }
}

export interface AuditLogItem {
  id: string
  createdAt: string
  action: string
  actorId: string | null
  actorName: string | null
  actorEmail: string | null
  targetType: string | null
  targetId: string | null
  detail: Record<string, unknown> | null
  ip: string | null
}

export interface AuditLogPage {
  items: AuditLogItem[]
  total: number
  page: number
  limit: number
}
