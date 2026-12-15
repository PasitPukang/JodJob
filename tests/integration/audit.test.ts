// integration test ของ ADM-3 กับ PostgreSQL จริง: รัน `npm run test:integration` (ต้องตั้ง DATABASE_URL)
// audit_logs ลบไม่ได้ จึงใช้ action สุ่มต่อรอบเพื่อแยกข้อมูลของ test นี้ออกจากข้อมูลอื่น
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createDb } from '../../server/db'
import { auditLogs, users } from '../../server/db/schema'
import { listAuditLogs } from '../../server/services/audit-query'
import { auditQuerySchema } from '../../shared/schemas/audit'

const databaseUrl = process.env.DATABASE_URL

describe.skipIf(!databaseUrl)('ADM-3 ดู audit log กับฐานข้อมูลจริง', () => {
  let conn: ReturnType<typeof createDb>
  let actorId: string
  const action = `it-audit-${randomUUID()}`
  const query = (q: Record<string, string>) => auditQuerySchema.parse(q)

  // เวลาไทย = UTC+7: A 01/12 23:59:59, B 02/12 00:00:00, C 02/12 23:59:59, D 03/12 00:00:00
  const times = {
    A: '2026-12-01T16:59:59Z',
    B: '2026-12-01T17:00:00Z',
    C: '2026-12-02T16:59:59Z',
    D: '2026-12-02T17:00:00Z'
  }
  const ids: Record<string, string> = {}

  beforeAll(async () => {
    conn = createDb(databaseUrl!, { max: 2, onnotice: () => {} })
    const [user] = await conn.db
      .insert(users)
      .values({
        email: `it-${randomUUID()}@jodjob.test`,
        name: 'แอดมินทดสอบ',
        role: 'admin',
        passwordHash: 'not-used',
        mustChangePassword: false
      })
      .returning()
    actorId = user!.id
    for (const [key, at] of Object.entries(times)) {
      const [row] = await conn.db
        .insert(auditLogs)
        .values({ actorId, action, targetType: 'user', createdAt: new Date(at) })
        .returning({ id: auditLogs.id })
      ids[key] = row!.id
    }
    await conn.db.insert(auditLogs).values({ actorId, action: `${action}-other` })
  })

  afterAll(async () => {
    await conn?.client.end()
  })

  it('กรองตาม action: ได้เฉพาะ action นั้น พร้อมชื่อผู้ทำ', async () => {
    const r = await listAuditLogs(conn.db, query({ action }))
    expect(r.total).toBe(4)
    expect(r.items.map((i) => i.id).sort()).toEqual(Object.values(ids).sort())
    expect(r.items[0]).toMatchObject({ actorId, actorName: 'แอดมินทดสอบ', targetType: 'user' })
  })

  it('ช่วงวันตามเวลาไทย: รวมทั้งวัน ตัดที่เที่ยงคืนไทย ไม่ใช่ UTC', async () => {
    const day2 = await listAuditLogs(
      conn.db,
      query({ action, from: '2026-12-02', to: '2026-12-02' })
    )
    expect(day2.items.map((i) => i.id).sort()).toEqual([ids.B, ids.C].sort())

    const fromOnly = await listAuditLogs(conn.db, query({ action, from: '2026-12-03' }))
    expect(fromOnly.items.map((i) => i.id)).toEqual([ids.D])

    const toOnly = await listAuditLogs(conn.db, query({ action, to: '2026-12-01' }))
    expect(toOnly.items.map((i) => i.id)).toEqual([ids.A])
  })

  it('แบ่งหน้า: เรียงใหม่สุดก่อน ไม่ซ้ำ ไม่ตกหล่น และหน้าเกินได้ว่าง', async () => {
    const p1 = await listAuditLogs(conn.db, query({ action, limit: '3' }))
    const p2 = await listAuditLogs(conn.db, query({ action, limit: '3', page: '2' }))
    const p3 = await listAuditLogs(conn.db, query({ action, limit: '3', page: '3' }))
    expect(p1.items.map((i) => i.id)).toEqual([ids.D, ids.C, ids.B])
    expect(p2.items.map((i) => i.id)).toEqual([ids.A])
    expect(p3.items).toEqual([])
    expect([p1.total, p2.total, p3.total]).toEqual([4, 4, 4])
    expect(p2).toMatchObject({ page: 2, limit: 3 })
  })

  it('login_failed: detail.email ถูกปิดบัง ไม่ส่งค่าเต็ม', async () => {
    const targetId = randomUUID()
    await conn.db.insert(auditLogs).values({
      action: 'login_failed',
      targetType: 'user',
      targetId,
      detail: { email: 'secret@jodjob.test', reason: 'unknown_email' },
      createdAt: new Date('2020-03-05T05:00:00Z')
    })
    const r = await listAuditLogs(
      conn.db,
      query({ action: 'login_failed', from: '2020-03-05', to: '2020-03-05' })
    )
    const row = r.items.find((i) => i.targetId === targetId)
    expect(row?.detail).toEqual({ email: 'se***', reason: 'unknown_email' })
  })
})
