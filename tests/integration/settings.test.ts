// integration test ของ SYS-2 กับ PostgreSQL จริง: รัน `npm run test:integration` (ต้องตั้ง DATABASE_URL และ migrate ถึง 0005)
// แก้ค่าตั้งของทั้งระบบ จึงเก็บแถวเดิมไว้แล้วคืนค่าใน afterAll
// shortcut: ไฟล์ integration อื่นที่รันขนานกันอาจเห็นค่าที่แก้ชั่วคราว ถ้าเริ่ม flaky ให้ตั้ง fileParallelism: false
import { randomUUID } from 'node:crypto'
import { hash } from '@node-rs/argon2'
import { and, eq, inArray } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createDb } from '../../server/db'
import {
  auditLogs,
  cohorts,
  sessions,
  students,
  systemSettings,
  users
} from '../../server/db/schema'
import { getSessionUser, login } from '../../server/services/auth'
import { getLog, upsertLog } from '../../server/services/logs'
import { clearSettingsCache, getSettings, updateSettings } from '../../server/services/settings'
import { todayInBangkok } from '../../shared/schemas/log'

const databaseUrl = process.env.DATABASE_URL

describe.skipIf(!databaseUrl)('SYS-2 ค่าตั้งของระบบกับฐานข้อมูลจริง', () => {
  const PASSWORD = 'correct-horse-battery-staple'
  const tag = randomUUID().slice(0, 8)
  let conn: ReturnType<typeof createDb>
  let saved: (typeof systemSettings.$inferSelect)[] = []
  let actorId: string
  let studentUserId: string
  let studentEmail: string
  let studentId: string

  const settingAudits = () =>
    conn.db
      .select()
      .from(auditLogs)
      .where(and(eq(auditLogs.actorId, actorId), eq(auditLogs.action, 'setting_updated')))

  beforeAll(async () => {
    conn = createDb(databaseUrl!, { max: 2, onnotice: () => {} })
    saved = await conn.db.select().from(systemSettings)
    clearSettingsCache()
    const [actor] = await conn.db
      .insert(users)
      .values({
        email: `it-${tag}-sa@jodjob.test`,
        name: 'sa',
        role: 'superadmin',
        passwordHash: 'not-used',
        mustChangePassword: false
      })
      .returning()
    actorId = actor!.id
    studentEmail = `it-${tag}-st@jodjob.test`
    const [st] = await conn.db
      .insert(users)
      .values({
        email: studentEmail,
        name: 'st',
        role: 'student',
        passwordHash: await hash(PASSWORD),
        mustChangePassword: false
      })
      .returning()
    studentUserId = st!.id
    const [cohort] = await conn.db
      .insert(cohorts)
      .values({ name: `it-${tag}`, startDate: '2026-01-01', endDate: '2027-12-31' })
      .returning()
    const [student] = await conn.db
      .insert(students)
      .values({ userId: studentUserId, studentCode: `it${tag}`, cohortId: cohort!.id })
      .returning()
    studentId = student!.id
  })

  afterAll(async () => {
    if (conn) {
      // คืนค่าตั้งเดิมของฐานข้อมูล dev
      await conn.db.delete(systemSettings)
      if (saved.length) await conn.db.insert(systemSettings).values(saved)
      clearSettingsCache()
      await conn.db
        .update(users)
        .set({ isActive: false })
        .where(inArray(users.id, [actorId, studentUserId].filter(Boolean)))
      await conn.client.end()
    }
  })

  it('แก้ค่าแล้วลง audit พร้อมค่าเก่าและค่าใหม่ อ่านค่าใหม่ได้ทันที', async () => {
    const before = await getSettings(conn.db)
    const next = before.logLockDays === 9 ? 10 : 9
    const changed = await updateSettings(
      conn.db,
      { logLockDays: next, facultyName: `คณะ ${tag}` },
      actorId,
      '127.0.0.1'
    )
    expect(changed.sort()).toEqual(['facultyName', 'logLockDays'])
    expect((await getSettings(conn.db)).logLockDays).toBe(next)

    const rows = await settingAudits()
    expect(rows).toHaveLength(2)
    const lock = rows.find((r) => (r.detail as { key: string }).key === 'logLockDays')
    expect(lock).toMatchObject({
      targetType: 'setting',
      detail: { key: 'logLockDays', before: before.logLockDays, after: next }
    })
  })

  it('ค่าเท่าเดิมไม่เขียนและไม่ลง audit', async () => {
    const current = await getSettings(conn.db)
    const countBefore = (await settingAudits()).length
    expect(
      await updateSettings(conn.db, { logLockDays: current.logLockDays }, actorId, null)
    ).toEqual([])
    expect(await settingAudits()).toHaveLength(countBefore)
  })

  it('แถวที่ค่าไม่ผ่าน schema ใช้ค่าเริ่มต้นแทน ระบบไม่ล่ม', async () => {
    await conn.db
      .insert(systemSettings)
      .values({ key: 'attachmentMaxMb', value: 999 })
      .onConflictDoUpdate({ target: systemSettings.key, set: { value: 999 } })
    clearSettingsCache()
    expect((await getSettings(conn.db)).attachmentMaxMb).toBe(5)
    await conn.db.delete(systemSettings).where(eq(systemSettings.key, 'attachmentMaxMb'))
    clearSettingsCache()
  })

  it('maxFailedAttempts ใหม่มีผลกับ login ทันที', async () => {
    await updateSettings(conn.db, { maxFailedAttempts: 3, lockMinutes: 30 }, actorId, null)
    const wrong = { email: studentEmail, password: 'wrong-password' }
    expect((await login(conn.db, wrong)).kind).toBe('invalid')
    expect((await login(conn.db, wrong)).kind).toBe('invalid')
    expect(await login(conn.db, wrong)).toEqual({ kind: 'locked', retryAfterMinutes: 30 })
    await updateSettings(conn.db, { maxFailedAttempts: 5, lockMinutes: 15 }, actorId, null)
    await conn.db
      .update(users)
      .set({ failedAttempts: 0, lockedUntil: null })
      .where(eq(users.id, studentUserId))
  })

  it('logLockDays ใหม่เปลี่ยนสถานะล็อกของบันทึกทันที', async () => {
    const d = new Date(`${todayInBangkok()}T00:00:00Z`)
    d.setUTCDate(d.getUTCDate() - 10)
    const date = d.toISOString().slice(0, 10)
    await upsertLog(conn.db, studentId, date, {
      did: 'งานเก่า',
      learned: null,
      problem: null,
      hours: 8,
      tags: []
    })
    await updateSettings(conn.db, { logLockDays: 7 }, actorId, null)
    expect((await getLog(conn.db, studentId, date))?.locked).toBe(true)
    await updateSettings(conn.db, { logLockDays: 20 }, actorId, null)
    expect((await getLog(conn.db, studentId, date))?.locked).toBe(false)
  })

  it('ลด sessionMaxAgeHours แล้ว session ที่เก่ากว่าค่าใหม่ใช้ไม่ได้ทันที', async () => {
    const now = new Date()
    const [s] = await conn.db
      .insert(sessions)
      .values({
        userId: studentUserId,
        createdAt: new Date(now.getTime() - 2 * 3_600_000),
        expiresAt: new Date(now.getTime() + 6 * 3_600_000)
      })
      .returning({ id: sessions.id })
    await updateSettings(conn.db, { sessionMaxAgeHours: 8 }, actorId, null)
    expect(await getSessionUser(conn.db, s!.id, now)).not.toBeNull()
    await updateSettings(conn.db, { sessionMaxAgeHours: 1 }, actorId, null)
    expect(await getSessionUser(conn.db, s!.id, now)).toBeNull()
  })
})
