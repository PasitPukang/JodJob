// integration test ของ SYS-4 กับ PostgreSQL จริง: รัน `npm run test:integration` (ต้องตั้ง DATABASE_URL และ migrate ถึง 0005)
import { randomUUID } from 'node:crypto'
import { and, desc, eq, inArray, sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createDb } from '../../server/db'
import { attachments, auditLogs, users } from '../../server/db/schema'
import { getSystemStatus } from '../../server/services/maintenance'
import { clearSettingsCache, getSetting, updateSettings } from '../../server/services/settings'
import pkg from '../../package.json'

const databaseUrl = process.env.DATABASE_URL

describe.skipIf(!databaseUrl)('SYS-4 สถานะระบบและโหมดปิดปรับปรุงกับฐานข้อมูลจริง', () => {
  let conn: ReturnType<typeof createDb>
  let supId: string
  let original: { enabled: boolean; message: string }

  beforeAll(async () => {
    conn = createDb(databaseUrl!, { max: 2, onnotice: () => {} })
    const [row] = await conn.db
      .insert(users)
      .values({
        email: `it-${randomUUID().slice(0, 8)}-sup@jodjob.test`,
        name: 'sup-status',
        role: 'superadmin',
        passwordHash: 'x',
        mustChangePassword: false
      })
      .returning()
    supId = row!.id
    clearSettingsCache()
    original = await getSetting(conn.db, 'maintenance')
  })

  afterAll(async () => {
    if (conn) {
      // คืนค่าเดิม ไม่ให้ฐานข้อมูล dev ค้างอยู่ในโหมดปิดปรับปรุง
      await updateSettings(conn.db, { maintenance: original }, supId, '127.0.0.1')
      await conn.db
        .update(users)
        .set({ isActive: false })
        .where(inArray(users.id, [supId]))
      await conn.client.end()
    }
  })

  it('ตัวเลขสถานะตรงกับฐานข้อมูล', async () => {
    const status = await getSystemStatus(conn.db)
    const [expected] = await conn.db
      .select({
        count: sql<number>`count(*)`.mapWith(Number),
        totalBytes: sql<number>`coalesce(sum(${attachments.sizeBytes}), 0)`.mapWith(Number)
      })
      .from(attachments)
    expect(status.attachments).toEqual(expected)
    expect(status.db.latencyMs).toBeGreaterThanOrEqual(0)
    expect(status.db.version).toMatch(/^\d+/)
    expect(status.app.version).toBe(pkg.version)
  })

  it('เปิดและปิดโหมดปิดปรับปรุงลง audit setting_updated พร้อมค่าก่อน/หลัง', async () => {
    const auditOf = () =>
      conn.db
        .select()
        .from(auditLogs)
        .where(and(eq(auditLogs.actorId, supId), eq(auditLogs.action, 'setting_updated')))
        .orderBy(desc(auditLogs.createdAt))

    const on = { enabled: true, message: `ปิดปรับปรุง ${randomUUID().slice(0, 4)}` }
    expect(await updateSettings(conn.db, { maintenance: on }, supId, '127.0.0.1')).toEqual([
      'maintenance'
    ])
    expect((await getSystemStatus(conn.db)).maintenance).toEqual(on)
    expect((await auditOf())[0]).toMatchObject({
      detail: { key: 'maintenance', before: original, after: on }
    })

    // ค่าเดิมซ้ำ: ไม่เขียน audit เพิ่ม
    await updateSettings(conn.db, { maintenance: on }, supId, '127.0.0.1')
    expect(await auditOf()).toHaveLength(1)

    const off = { enabled: false, message: on.message }
    await updateSettings(conn.db, { maintenance: off }, supId, '127.0.0.1')
    expect(await getSetting(conn.db, 'maintenance')).toEqual(off)
    expect((await auditOf())[0]).toMatchObject({
      detail: { key: 'maintenance', before: on, after: off }
    })
  })
})
