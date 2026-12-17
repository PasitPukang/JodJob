// เขียน audit log (ตาราง audit_logs เพิ่มได้อย่างเดียว) ใช้ได้ทั้งใน service และ route
// ห้ามใส่รหัสผ่านหรือ hash ลงใน detail
import type { Db } from '../db'
import { auditLogs } from '../db/schema'

export type AuditEvent =
  | 'login_success'
  | 'login_failed'
  | 'account_locked'
  | 'logout'
  | 'password_changed'
  | 'password_change_failed'
  | 'user_updated'
  | 'user_activated'
  | 'user_deactivated'
  | 'password_reset'
  | 'account_unlocked'
  | 'user_created'
  | 'role_changed'
  | 'setting_updated'
  | 'cohort_created'
  | 'cohort_updated'
  | 'advisor_changed'
  | 'company_created'
  | 'company_updated'
  | 'slot_created'
  | 'slot_booked'
  | 'report_created'
  | 'report_updated'
  | 'holiday_created'
  | 'holiday_deleted'
  | 'holidays_imported'
  | 'report_exported'
  | 'report_submitted'
  | 'report_reviewed'

export interface AuditEntry {
  actorId?: string | null
  action?: string
  targetType?: string | null
  targetId?: string | null
  detail?: Record<string, unknown> | null
}

// ตัด IP ให้พอดีคอลัมน์ varchar(45)
function normalizeIp(ip: string | null | undefined): string | null {
  return ip ? ip.slice(0, 45) : null
}

export async function recordAudit(
  db: Pick<Db, 'insert'>,
  event: AuditEvent | string,
  entry: AuditEntry,
  ip?: string | null
): Promise<void> {
  await db.insert(auditLogs).values({
    actorId: entry.actorId ?? null,
    action: entry.action ?? event,
    targetType: entry.targetType ?? null,
    targetId: entry.targetId ?? null,
    detail: entry.detail ?? null,
    ip: normalizeIp(ip)
  })
}
