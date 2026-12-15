// integration test ของ AUTH-2 กับ PostgreSQL จริง: รัน `npm run test:integration` (ต้องตั้ง DATABASE_URL)
import { randomUUID } from 'node:crypto'
import { hash, verify } from '@node-rs/argon2'
import { and, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createDb } from '../../server/db'
import { auditLogs, sessions, users } from '../../server/db/schema'
import { changePassword, getSessionUser, login } from '../../server/services/auth'

const databaseUrl = process.env.DATABASE_URL

describe.skipIf(!databaseUrl)('AUTH-2 เปลี่ยนรหัสครั้งแรกกับฐานข้อมูลจริง', () => {
  const OLD = 'initial-password'
  const NEW = 'brand-new-password'
  let conn: ReturnType<typeof createDb>
  let userId: string
  let email: string

  const loginOk = async (password: string) => {
    const r = await login(conn.db, { email, password })
    if (r.kind !== 'ok') throw new Error(`login ${r.kind}`)
    return r
  }

  beforeAll(async () => {
    conn = createDb(databaseUrl!, { max: 2, onnotice: () => {} })
    email = `it-${randomUUID()}@jodjob.test`
    const [row] = await conn.db
      .insert(users)
      .values({ email, name: 'ผู้ใช้ใหม่', role: 'student', passwordHash: await hash(OLD) })
      .returning()
    userId = row!.id
  })

  afterAll(async () => {
    await conn?.client.end()
  })

  it('บัญชีใหม่ต้องเปลี่ยนรหัส (ค่าเริ่มต้น must_change_password = true)', async () => {
    const r = await loginOk(OLD)
    expect(r.user.mustChangePassword).toBe(true)
  })

  it('รหัสเดิมผิด ไม่เปลี่ยนอะไร', async () => {
    const r = await changePassword(conn.db, userId, {
      currentPassword: 'wrong',
      newPassword: NEW,
      confirmPassword: NEW
    })
    expect(r).toEqual({ kind: 'invalid' })
    const [row] = await conn.db.select().from(users).where(eq(users.id, userId))
    expect(row!.mustChangePassword).toBe(true)
    expect(await verify(row!.passwordHash, OLD)).toBe(true)
  })

  it('เปลี่ยนสำเร็จ: hash ใหม่ ปลด flag หมุน session และเขียน audit', async () => {
    const other = await loginOk(OLD)
    const current = await loginOk(OLD)
    const r = await changePassword(conn.db, userId, {
      currentPassword: OLD,
      newPassword: NEW,
      confirmPassword: NEW
    })
    if (r.kind !== 'ok') throw new Error(r.kind)
    expect(r.user.mustChangePassword).toBe(false)

    const [row] = await conn.db.select().from(users).where(eq(users.id, userId))
    expect(row!.mustChangePassword).toBe(false)
    expect(await verify(row!.passwordHash, NEW)).toBe(true)

    // session เก่าทุกอัน (รวมอันที่ใช้เปลี่ยนรหัส) ใช้ไม่ได้ เหลือแค่ session ใหม่
    expect(await getSessionUser(conn.db, other.sessionId)).toBeNull()
    expect(await getSessionUser(conn.db, current.sessionId)).toBeNull()
    expect((await getSessionUser(conn.db, r.sessionId))?.mustChangePassword).toBe(false)
    expect(await conn.db.select().from(sessions).where(eq(sessions.userId, userId))).toHaveLength(1)
    expect((await login(conn.db, { email, password: OLD })).kind).toBe('invalid')

    const audits = await conn.db
      .select()
      .from(auditLogs)
      .where(and(eq(auditLogs.actorId, userId), eq(auditLogs.action, 'password_changed')))
    expect(audits).toHaveLength(1)
    expect(JSON.stringify(audits[0]!.detail)).not.toContain(NEW)
  })

  it('รหัสเดิมผิดครบ 5 ครั้ง (รวมกับ login) ล็อกบัญชี', async () => {
    // เทสต์ก่อนหน้าลอง login ด้วยรหัสเก่า (นับผิดไป 1) จึงรีเซ็ตตัวนับก่อน
    await conn.db
      .update(users)
      .set({ failedAttempts: 0, lockedUntil: null })
      .where(eq(users.id, userId))
    // ผิดใน login 3 ครั้ง + ผิดใน change-password 1 ครั้ง = 4
    for (let i = 0; i < 3; i++) await login(conn.db, { email, password: 'nope' })
    const body = {
      currentPassword: 'nope',
      newPassword: 'another-pass',
      confirmPassword: 'another-pass'
    }
    expect((await changePassword(conn.db, userId, body)).kind).toBe('invalid')
    expect(await changePassword(conn.db, userId, body)).toEqual({
      kind: 'locked',
      retryAfterMinutes: 15
    })
    // ล็อกอยู่: รหัสเดิมถูกก็เปลี่ยนไม่ได้
    expect((await changePassword(conn.db, userId, { ...body, currentPassword: NEW })).kind).toBe(
      'locked'
    )
  })
})
