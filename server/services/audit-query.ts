// อ่าน audit log (ADM-3) อ่านอย่างเดียว ห้ามเพิ่มฟังก์ชันแก้หรือลบที่นี่ (ตารางเพิ่มได้อย่างเดียวอยู่แล้ว)
// ฝั่งเขียนอยู่ที่ server/services/audit.ts
import { and, count, desc, eq, gte, lt } from 'drizzle-orm'
import type { Db } from '../db'
import { auditLogs, users } from '../db/schema'
import { auditDateRange, type AuditLogPage, type AuditQuery } from '../../shared/schemas/audit'

const SENSITIVE_KEY = /session|token|password|secret|hash|cookie/i

// key ที่ดูอ่อนไหว (sessionId, token ฯลฯ) เหลือ 4 ตัวแรก + *** ไล่ลึกใน object/array ซ้อน
function redact(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redact)
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [
        k,
        SENSITIVE_KEY.test(k) ? (typeof v === 'string' ? `${v.slice(0, 4)}***` : '***') : redact(v)
      ])
    )
  }
  return value
}

// ไม่ส่งค่าอ่อนไหวใน detail ให้หน้าเว็บ (ค่าเต็มยังอยู่ใน DB)
// login_failed เก็บสิ่งที่พิมพ์ในช่องอีเมลไว้ใน detail.email (อาจเป็นรหัสผ่านที่พิมพ์ผิดช่อง) เหลือ 2 ตัวแรก + ***
export function maskAuditDetail(
  action: string,
  detail: Record<string, unknown> | null
): Record<string, unknown> | null {
  if (!detail) return detail
  const out = redact(detail) as Record<string, unknown>
  if (action === 'login_failed' && 'email' in out) {
    out.email = typeof out.email === 'string' ? `${out.email.slice(0, 2)}***` : '***'
  }
  return out
}

export async function listAuditLogs(db: Db, query: AuditQuery): Promise<AuditLogPage> {
  const { from, to } = auditDateRange(query)
  const where = and(
    query.action ? eq(auditLogs.action, query.action) : undefined,
    from ? gte(auditLogs.createdAt, from) : undefined,
    to ? lt(auditLogs.createdAt, to) : undefined
  )

  const [{ total } = { total: 0 }] = await db
    .select({ total: count() })
    .from(auditLogs)
    .where(where)
  const rows = await db
    .select({
      id: auditLogs.id,
      createdAt: auditLogs.createdAt,
      action: auditLogs.action,
      actorId: auditLogs.actorId,
      actorName: users.name,
      actorEmail: users.email,
      targetType: auditLogs.targetType,
      targetId: auditLogs.targetId,
      detail: auditLogs.detail,
      ip: auditLogs.ip
    })
    .from(auditLogs)
    .leftJoin(users, eq(users.id, auditLogs.actorId))
    .where(where)
    // id เป็นตัวตัดสินเมื่อเวลาเท่ากัน ให้แบ่งหน้าไม่ซ้ำ/ไม่ตกหล่น
    .orderBy(desc(auditLogs.createdAt), desc(auditLogs.id))
    .limit(query.limit)
    .offset((query.page - 1) * query.limit)

  return {
    items: rows.map((r) => ({
      ...r,
      createdAt: r.createdAt.toISOString(),
      detail: maskAuditDetail(r.action, r.detail)
    })),
    total,
    page: query.page,
    limit: query.limit
  }
}
