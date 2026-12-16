// integration test ของ ADM-4 กับ PostgreSQL จริง: รัน `npm run test:integration` (ต้องตั้ง DATABASE_URL)
import { randomUUID } from 'node:crypto'
import { hash, verify } from '@node-rs/argon2'
import { and, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createDb } from '../../server/db'
import { auditLogs, cohorts, sessions, students, users } from '../../server/db/schema'
import { getSessionUser, login } from '../../server/services/auth'
import {
  listUsers,
  resetUserPassword,
  setUserActive,
  unlockUser,
  updateUser
} from '../../server/services/users-admin'

const databaseUrl = process.env.DATABASE_URL

describe.skipIf(!databaseUrl)('ADM-4 จัดการบัญชีผู้ใช้กับฐานข้อมูลจริง', () => {
  const PASSWORD = 'correct-horse-battery-staple'
  const tag = randomUUID().slice(0, 8)
  let conn: ReturnType<typeof createDb>
  let adminId: string
  let cohortId: string
  const ctx = () => ({ actorId: adminId, ip: '127.0.0.1' })

  // users ลบไม่ได้เพราะ audit_logs อ้างถึง จึงใช้อีเมลสุ่มต่อรอบ
  async function createStudent(code: string) {
    const [user] = await conn.db
      .insert(users)
      .values({
        email: `it-${tag}-${code}@jodjob.test`,
        name: `นักศึกษา ${code}`,
        role: 'student',
        passwordHash: await hash(PASSWORD),
        mustChangePassword: false
      })
      .returning()
    await conn.db
      .insert(students)
      .values({ userId: user!.id, studentCode: `${tag}${code}`, cohortId })
    return user!
  }

  const auditOf = (targetId: string, action: string) =>
    conn.db
      .select()
      .from(auditLogs)
      .where(and(eq(auditLogs.targetId, targetId), eq(auditLogs.action, action)))

  beforeAll(async () => {
    conn = createDb(databaseUrl!, { max: 2, onnotice: () => {} })
    const [admin] = await conn.db
      .insert(users)
      .values({
        email: `it-${tag}-admin@jodjob.test`,
        name: 'แอดมินทดสอบ',
        role: 'admin',
        passwordHash: 'not-used',
        mustChangePassword: false
      })
      .returning()
    adminId = admin!.id
    const [cohort] = await conn.db
      .insert(cohorts)
      .values({ name: `it-${tag}`, startDate: '2026-11-01', endDate: '2027-02-28' })
      .returning()
    cohortId = cohort!.id
  })

  afterAll(async () => {
    await conn?.client.end()
  })

  it('ค้นหาด้วยรหัสนักศึกษา กรองตามรุ่น และ % ในคำค้นไม่เป็น wildcard', async () => {
    const s = await createStudent('s1')
    const page = await listUsers(conn.db, { q: `${tag}s1`, cohortId, page: 1, limit: 100 })
    expect(page.items.map((i) => i.id)).toEqual([s.id])
    expect(page.items[0]).not.toHaveProperty('passwordHash')
    const wild = await listUsers(conn.db, { q: `${tag}%`, page: 1, limit: 100 })
    expect(wild.total).toBe(0)
  })

  it('แก้ชื่อ/รหัส/ตำแหน่ง แล้ว audit มีค่าเก่าและค่าใหม่', async () => {
    const s = await createStudent('s2')
    const result = await updateUser(conn.db, s.id, { name: 'ชื่อใหม่', position: 'Dev' }, ctx())
    expect(result).toMatchObject({ kind: 'ok', user: { name: 'ชื่อใหม่', position: 'Dev' } })
    const [audit] = await auditOf(s.id, 'user_updated')
    expect(audit).toMatchObject({
      actorId: adminId,
      detail: {
        before: { name: 'นักศึกษา s2', position: null },
        after: { name: 'ชื่อใหม่', position: 'Dev' }
      }
    })
  })

  it('รหัสนักศึกษาซ้ำได้ conflict', async () => {
    const s = await createStudent('s3')
    expect(await updateUser(conn.db, s.id, { studentCode: `${tag}s1` }, ctx())).toEqual({
      kind: 'conflict'
    })
  })

  it('ปิดใช้งานแล้ว session หายและล็อกอินไม่ได้', async () => {
    const s = await createStudent('s4')
    const before = await login(conn.db, { email: s.email, password: PASSWORD })
    expect(before.kind).toBe('ok')
    if (before.kind !== 'ok') return

    const result = await setUserActive(conn.db, s.id, false, ctx())
    expect(result).toMatchObject({ kind: 'ok', user: { isActive: false } })
    expect(await conn.db.select().from(sessions).where(eq(sessions.userId, s.id))).toHaveLength(0)
    expect(await getSessionUser(conn.db, before.sessionId)).toBeNull()
    expect((await login(conn.db, { email: s.email, password: PASSWORD })).kind).toBe('invalid')

    const [audit] = await auditOf(s.id, 'user_deactivated')
    expect(audit!.detail).toEqual({
      before: { isActive: true },
      after: { isActive: false },
      sessionsRevoked: 1
    })

    await setUserActive(conn.db, s.id, true, ctx())
    expect((await login(conn.db, { email: s.email, password: PASSWORD })).kind).toBe('ok')
  })

  it('รีเซ็ตรหัส: mustChangePassword=true ปลดล็อก ลบ session และ audit ไม่มีรหัส/hash', async () => {
    const s = await createStudent('s5')
    await login(conn.db, { email: s.email, password: PASSWORD })
    await conn.db
      .update(users)
      .set({ failedAttempts: 3, lockedUntil: new Date(Date.now() + 60_000) })
      .where(eq(users.id, s.id))

    const result = await resetUserPassword(conn.db, s.id, ctx())
    expect(result.kind).toBe('ok')
    if (result.kind !== 'ok') return
    expect(result.password).toMatch(/^[A-Za-z0-9]{12}$/)

    const [row] = await conn.db.select().from(users).where(eq(users.id, s.id))
    expect(row).toMatchObject({ mustChangePassword: true, failedAttempts: 0, lockedUntil: null })
    expect(await verify(row!.passwordHash, result.password)).toBe(true)
    expect(await conn.db.select().from(sessions).where(eq(sessions.userId, s.id))).toHaveLength(0)

    const [audit] = await auditOf(s.id, 'password_reset')
    const text = JSON.stringify(audit!.detail)
    expect(text).not.toContain(result.password)
    expect(text).not.toContain(row!.passwordHash)
  })

  it('ปลดล็อก: failedAttempts=0 lockedUntil=null พร้อม audit', async () => {
    const s = await createStudent('s6')
    await conn.db
      .update(users)
      .set({ failedAttempts: 0, lockedUntil: new Date(Date.now() + 60_000) })
      .where(eq(users.id, s.id))
    expect(await unlockUser(conn.db, s.id, ctx())).toMatchObject({
      kind: 'ok',
      user: { locked: false, lockedUntil: null, failedAttempts: 0 }
    })
    expect(await auditOf(s.id, 'account_unlocked')).toHaveLength(1)
  })

  it('บัญชีตัวเอง ปิดใช้งาน/รีเซ็ตรหัส/ปลดล็อกไม่ได้ (SYS-1: self) และ role ไม่เปลี่ยน', async () => {
    const lockedUntil = new Date(Date.now() + 60_000)
    await conn.db.update(users).set({ failedAttempts: 2, lockedUntil }).where(eq(users.id, adminId))
    expect(await setUserActive(conn.db, adminId, false, ctx())).toEqual({ kind: 'self' })
    expect(await resetUserPassword(conn.db, adminId, ctx())).toEqual({ kind: 'self' })
    expect(await unlockUser(conn.db, adminId, ctx())).toEqual({ kind: 'self' })
    const [row] = await conn.db.select().from(users).where(eq(users.id, adminId))
    expect(row).toMatchObject({
      role: 'admin',
      isActive: true,
      passwordHash: 'not-used',
      failedAttempts: 2,
      lockedUntil
    })
    expect(await auditOf(adminId, 'account_unlocked')).toHaveLength(0)
  })

  it('แก้ชื่อแอดมินคนอื่นไม่ได้ แต่แก้ชื่อตัวเองได้', async () => {
    const [other] = await conn.db
      .insert(users)
      .values({
        email: `it-${tag}-admin2@jodjob.test`,
        name: 'แอดมินอีกคน',
        role: 'admin',
        passwordHash: 'not-used',
        mustChangePassword: false
      })
      .returning()
    expect(await updateUser(conn.db, other!.id, { name: 'ถูกแก้' }, ctx())).toEqual({
      kind: 'forbidden'
    })
    expect(await setUserActive(conn.db, other!.id, false, ctx())).toEqual({ kind: 'forbidden' })
    expect(await resetUserPassword(conn.db, other!.id, ctx())).toEqual({ kind: 'forbidden' })
    expect(await auditOf(other!.id, 'user_updated')).toHaveLength(0)
    expect(await updateUser(conn.db, adminId, { name: 'แอดมินชื่อใหม่' }, ctx())).toMatchObject({
      kind: 'ok',
      user: { name: 'แอดมินชื่อใหม่' }
    })
  })

  it('ไม่พบผู้ใช้ได้ not_found', async () => {
    expect(await unlockUser(conn.db, randomUUID(), ctx())).toEqual({ kind: 'not_found' })
  })
})
