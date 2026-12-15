// integration test ของ AUTH-1 กับ PostgreSQL จริง: รัน `npm run test:integration`
// ต้องตั้ง DATABASE_URL และรัน db:migrate ก่อน (ใน CI คือ job `db`) ถ้าไม่ตั้งจะข้ามทั้งไฟล์
import { randomUUID } from 'node:crypto'
import { hash } from '@node-rs/argon2'
import { asc, eq, sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createDb } from '../../server/db'
import { auditLogs, sessions, users } from '../../server/db/schema'
import {
  INVALID_CREDENTIALS_MESSAGE,
  deleteSession,
  getSessionUser,
  login,
  loginResponse
} from '../../server/services/auth'

const databaseUrl = process.env.DATABASE_URL

if (!databaseUrl) {
  // เขียนตรงไปที่ stderr เพราะ vitest ซ่อน console ของไฟล์ที่ถูกข้าม
  process.stderr.write(
    '[integration] ข้าม tests/integration/auth.test.ts เพราะไม่ได้ตั้ง DATABASE_URL\n'
  )
}

describe.skipIf(!databaseUrl)('AUTH-1 login กับฐานข้อมูลจริง', () => {
  const PASSWORD = 'correct-horse-battery-staple'
  const ip = '203.0.113.7'
  let conn: ReturnType<typeof createDb>
  let userId: string
  let email: string

  // users ลบไม่ได้เพราะ audit_logs อ้างถึง (restrict) จึงใช้อีเมลสุ่มต่อรอบแทนการลบ
  async function createUser(overrides: Partial<typeof users.$inferInsert> = {}) {
    const [row] = await conn.db
      .insert(users)
      .values({
        email: `it-${randomUUID()}@jodjob.test`,
        name: 'ผู้ใช้ทดสอบ',
        role: 'student',
        passwordHash: await hash(PASSWORD),
        mustChangePassword: false,
        ...overrides
      })
      .returning()
    return row!
  }

  const attempt = async (password: string, who = email) =>
    loginResponse(await login(conn.db, { email: who, password }, { ip }))

  beforeAll(async () => {
    conn = createDb(databaseUrl!, { max: 2, onnotice: () => {} })
    const user = await createUser()
    userId = user.id
    email = user.email
  })

  afterAll(async () => {
    await conn?.client.end()
  })

  it('ผิด 4 ครั้งได้ 401 ครั้งที่ 5 ได้ 423 และล็อก 15 นาที', async () => {
    for (let i = 0; i < 4; i++) {
      const res = await attempt('wrong-password')
      expect(res).toEqual({ status: 401, body: { message: INVALID_CREDENTIALS_MESSAGE } })
    }
    const fifth = await attempt('wrong-password')
    expect(fifth.status).toBe(423)
    expect(fifth.body).toEqual({
      message: 'บัญชีถูกล็อกชั่วคราว ลองใหม่ใน 15 นาที',
      retryAfterMinutes: 15
    })

    const [row] = await conn.db.select().from(users).where(eq(users.id, userId))
    expect(row!.failedAttempts).toBe(0)
    expect(row!.lockedUntil!.getTime()).toBeGreaterThan(Date.now() + 14 * 60_000)
  })

  it('รหัสถูกแต่ยังถูกล็อก ได้ 423', async () => {
    const res = await attempt(PASSWORD)
    expect(res.status).toBe(423)
  })

  it('หลังหมดเวลาล็อก ล็อกอินได้ 200 และรีเซ็ตตัวนับ', async () => {
    await conn.db
      .update(users)
      .set({ lockedUntil: sql`now() - interval '1 minute'` })
      .where(eq(users.id, userId))

    const result = await login(conn.db, { email: email.toUpperCase(), password: PASSWORD }, { ip })
    expect(result.kind).toBe('ok')
    const res = loginResponse(result)
    expect(res).toEqual({
      status: 200,
      body: {
        user: { id: userId, name: 'ผู้ใช้ทดสอบ', email, role: 'student', mustChangePassword: false },
        redirectTo: '/student'
      }
    })

    const [row] = await conn.db.select().from(users).where(eq(users.id, userId))
    expect(row!.failedAttempts).toBe(0)
    expect(row!.lockedUntil).toBeNull()

    // แถว sessions ถูกสร้าง ใช้ได้จนกว่า logout
    if (result.kind !== 'ok') throw new Error('unreachable')
    const [session] = await conn.db.select().from(sessions).where(eq(sessions.id, result.sessionId))
    expect(session!.userId).toBe(userId)
    expect(session!.ip).toBe(ip)
    expect(await getSessionUser(conn.db, result.sessionId)).toMatchObject({ id: userId })
    expect(await deleteSession(conn.db, result.sessionId)).toBe(true)
    expect(await getSessionUser(conn.db, result.sessionId)).toBeNull()
    // ลบซ้ำได้ false เพื่อไม่ให้เขียน audit logout ซ้ำ
    expect(await deleteSession(conn.db, result.sessionId)).toBe(false)
  })

  it('อีเมลที่ไม่มีในระบบได้ 401 ข้อความเดียวกับรหัสผิด', async () => {
    const res = await attempt('whatever', `nobody-${randomUUID()}@jodjob.test`)
    expect(res).toEqual({ status: 401, body: { message: INVALID_CREDENTIALS_MESSAGE } })
  })

  it('ผู้ใช้ที่ปิดใช้งานได้ 401 แม้รหัสถูก', async () => {
    const inactive = await createUser({ isActive: false })
    const res = await attempt(PASSWORD, inactive.email)
    expect(res).toEqual({ status: 401, body: { message: INVALID_CREDENTIALS_MESSAGE } })
  })

  it('เขียน audit log ครบ และไม่มีรหัสผ่านใน detail', async () => {
    const rows = await conn.db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.actorId, userId))
      .orderBy(asc(auditLogs.createdAt))
    const actions = rows.map((r) => r.action)
    expect(actions.filter((a) => a === 'login_failed')).toHaveLength(6) // ผิด 5 + ล็อกอยู่ 1
    expect(actions.filter((a) => a === 'account_locked')).toHaveLength(1)
    expect(actions.filter((a) => a === 'login_success')).toHaveLength(1)
    expect(rows.every((r) => r.ip === ip && r.targetId === userId)).toBe(true)

    const serialized = JSON.stringify(rows)
    expect(serialized).not.toContain(PASSWORD)
    expect(serialized).not.toContain('wrong-password')
  })
})
