import type { H3Event } from 'h3'
import { getRequestIP } from 'h3'
import { useDb } from '../db'
import { recordAudit, type AuditEntry, type AuditEvent } from '../services/audit'

// IP ของผู้เรียก (ไม่เชื่อ X-Forwarded-For จนกว่าจะตั้ง reverse proxy ที่ไว้ใจได้)
export function requestIp(event: H3Event): string | null {
  return getRequestIP(event) ?? null
}

// เขียน audit log จาก route handler พร้อมเก็บ IP ของ request
export async function writeAudit(
  event: H3Event,
  auditEvent: AuditEvent | string,
  entry: AuditEntry = {}
): Promise<void> {
  await recordAudit(useDb(), auditEvent, entry, requestIp(event))
}
