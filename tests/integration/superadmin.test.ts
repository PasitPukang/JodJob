// integration test ของ SYS-1 กับ PostgreSQL จริง: รัน `npm run test:integration` (ต้องตั้ง DATABASE_URL และ migrate ถึง 0004)
import { randomUUID } from 'node:crypto'
import { hash } from '@node-rs/argon2'
import { and, eq, inArray } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Role } from '../../shared/schemas/auth'
import { createDb } from '../../server/db'
import { auditLogs, cohorts, sessions, students, users } from '../../server/db/schema'
import { getSessionUser, login } from '../../server/services/auth'
import {
  changeUserRole,
  createAdminUser,
  createFirstSuperadmin,
  resetUserPassword,
  setUserActive,
  unlockUser,
  updateUser
} from '../../server/services/users-admin'

const databaseUrl = process.env.DATABASE_URL

describe.skipIf(!databaseUrl)('SYS-1 ซูเปอร์แอดมินกับฐานข้อมูลจริง', () => {
  const PASSWORD = 'correct-horse-battery-staple'
  const tag = randomUUID().slice(0, 8)
  let conn: ReturnType<typeof createDb>
  let cohortId: string
  const created: string[] = []
  const as = (actorId: string, actorRole: Role) => ({ actorId, actorRole, ip: '127.0.0.1' })

  // users ลบไม่ได้เพราะ audit_logs อ้างถึง จึงใช้อีเมลสุ่มต่อรอบ
  async function createUser(key: string, role: Role) {
    const [row] = await conn.db
      .insert(users)
      .values({
        email: `it-${tag}-${key}@jodjob.test`,
        name: key,
        role,
        passwordHash: await hash(PASSWORD),
        mustChangePassword: false
      })
      .returning()
    created.push(row!.id)
    return row!
  }

  const auditOf = (targetId: string, action: string) =>
    conn.db
      .select()
      .from(auditLogs)
      .where(and(eq(auditLogs.targetId, targetId), eq(auditLogs.action, action)))
  const roleOf = async (id: string) =>
    (await conn.db.select().from(users).where(eq(users.id, id)))[0]!

  beforeAll(async () => {
    conn = createDb(databaseUrl!, { max: 4, onnotice: () => {} })
    const [cohort] = await conn.db
      .insert(cohorts)
      .values({ name: `it-${tag}`, startDate: '2026-11-01', endDate: '2027-02-28' })
      .returning()
    cohortId = cohort!.id
  })

  afterAll(async () => {
    // ปิดบัญชีทดสอบทั้งหมด ไม่ให้ซูเปอร์แอดมินทดสอบค้างเปิดอยู่ในฐานข้อมูล dev
    if (created.length) {
      await conn.db.update(users).set({ isActive: false }).where(inArray(users.id, created))
    }
    await conn?.client.end()
  })

  it('ซูเปอร์แอดมินเปลี่ยน role แอดมินได้ ลบ session และ audit role_changed', async () => {
    const sup = await createUser('sup-a', 'superadmin')
    const adm = await createUser('adm-a', 'admin')
    const before = await login(conn.db, { email: adm.email, password: PASSWORD })
    expect(before.kind).toBe('ok')
    if (before.kind !== 'ok') return

    const result = await changeUserRole(conn.db, adm.id, 'advisor', as(sup.id, 'superadmin'))
    expect(result).toMatchObject({ kind: 'ok', user: { role: 'advisor' } })
    expect(await getSessionUser(conn.db, before.sessionId)).toBeNull()
    const [audit] = await auditOf(adm.id, 'role_changed')
    expect(audit).toMatchObject({
      actorId: sup.id,
      detail: { before: { role: 'admin' }, after: { role: 'advisor' }, sessionsRevoked: 1 }
    })

    // role เดิมซ้ำ: ไม่เขียน audit เพิ่ม
    await changeUserRole(conn.db, adm.id, 'advisor', as(sup.id, 'superadmin'))
    expect(await auditOf(adm.id, 'role_changed')).toHaveLength(1)
  })

  it('เปลี่ยน role ตัวเองไม่ได้ และปิดใช้งาน/รีเซ็ตรหัส/ปลดล็อกตัวเองไม่ได้', async () => {
    const sup = await createUser('sup-self', 'superadmin')
    const ctx = as(sup.id, 'superadmin')
    expect(await changeUserRole(conn.db, sup.id, 'admin', ctx)).toEqual({ kind: 'self' })
    expect(await setUserActive(conn.db, sup.id, false, ctx)).toEqual({ kind: 'self' })
    expect(await resetUserPassword(conn.db, sup.id, ctx)).toEqual({ kind: 'self' })
    expect(await unlockUser(conn.db, sup.id, ctx)).toEqual({ kind: 'self' })
    expect(await roleOf(sup.id)).toMatchObject({ role: 'superadmin', isActive: true })
    expect(await auditOf(sup.id, 'role_changed')).toHaveLength(0)
  })

  it('แอดมินเปลี่ยน role ไม่ได้ และจัดการบัญชีซูเปอร์แอดมินไม่ได้', async () => {
    const adm = await createUser('adm-b', 'admin')
    const sup = await createUser('sup-b', 'superadmin')
    const adv = await createUser('adv-b', 'advisor')
    const ctx = as(adm.id, 'admin')
    expect(await changeUserRole(conn.db, adv.id, 'admin', ctx)).toEqual({ kind: 'forbidden' })
    expect(await setUserActive(conn.db, sup.id, false, ctx)).toEqual({ kind: 'forbidden' })
    expect(await resetUserPassword(conn.db, sup.id, ctx)).toEqual({ kind: 'forbidden' })
    expect(await updateUser(conn.db, sup.id, { name: 'ถูกแก้' }, ctx)).toEqual({
      kind: 'forbidden'
    })
    expect(await roleOf(adv.id)).toMatchObject({ role: 'advisor' })
    expect(await roleOf(sup.id)).toMatchObject({ isActive: true, name: 'sup-b' })
  })

  it('อ้าง role superadmin แต่ในฐานข้อมูลไม่ใช่ (session เก่า/ถูกลดสิทธิ์) ได้ forbidden', async () => {
    const adm = await createUser('adm-c', 'admin')
    const target = await createUser('adm-c2', 'admin')
    const forged = as(adm.id, 'superadmin')
    expect(await changeUserRole(conn.db, target.id, 'superadmin', forged)).toEqual({
      kind: 'forbidden'
    })
    expect(await setUserActive(conn.db, target.id, false, forged)).toEqual({ kind: 'forbidden' })
    expect(
      await createAdminUser(conn.db, { email: `it-${tag}-x@jodjob.test`, name: 'x' }, forged)
    ).toEqual({ kind: 'forbidden' })
    expect(await roleOf(target.id)).toMatchObject({ role: 'admin', isActive: true })
  })

  it('ซูเปอร์แอดมิน 2 คนปิดกันเองพร้อมกัน: สำเร็จคนเดียว ยังเหลือซูเปอร์แอดมินที่ใช้งานได้', async () => {
    const s1 = await createUser('sup-r1', 'superadmin')
    const s2 = await createUser('sup-r2', 'superadmin')
    const results = await Promise.all([
      setUserActive(conn.db, s2.id, false, as(s1.id, 'superadmin')),
      setUserActive(conn.db, s1.id, false, as(s2.id, 'superadmin'))
    ])
    expect(results.filter((r) => r.kind === 'ok')).toHaveLength(1)
    expect(results.filter((r) => r.kind === 'forbidden')).toHaveLength(1)
    const rows = await conn.db
      .select()
      .from(users)
      .where(inArray(users.id, [s1.id, s2.id]))
    expect(rows.filter((r) => r.isActive)).toHaveLength(1)
  })

  it('ซูเปอร์แอดมินที่ถูกลดสิทธิ์แล้ว ทำงานสิทธิ์ซูเปอร์แอดมินต่อไม่ได้', async () => {
    const s1 = await createUser('sup-d1', 'superadmin')
    const s2 = await createUser('sup-d2', 'superadmin')
    expect(await changeUserRole(conn.db, s2.id, 'admin', as(s1.id, 'superadmin'))).toMatchObject({
      kind: 'ok'
    })
    // s2 ยังถือ session เดิมที่บอกว่าเป็น superadmin
    expect(await changeUserRole(conn.db, s1.id, 'admin', as(s2.id, 'superadmin'))).toEqual({
      kind: 'forbidden'
    })
    expect(await roleOf(s1.id)).toMatchObject({ role: 'superadmin' })
  })

  it('บัญชีนักศึกษาเปลี่ยน role ไม่ได้ และอาจารย์ที่ยังดูแลนักศึกษาเปลี่ยนไม่ได้', async () => {
    const sup = await createUser('sup-e', 'superadmin')
    const adv = await createUser('adv-e', 'advisor')
    const stu = await createUser('stu-e', 'student')
    await conn.db
      .insert(students)
      .values({ userId: stu.id, studentCode: `${tag}e`, cohortId, advisorId: adv.id })
    const ctx = as(sup.id, 'superadmin')
    expect(await changeUserRole(conn.db, stu.id, 'admin', ctx)).toEqual({ kind: 'not_staff' })
    expect(await changeUserRole(conn.db, adv.id, 'admin', ctx)).toEqual({
      kind: 'has_assignments'
    })
    expect(await roleOf(stu.id)).toMatchObject({ role: 'student' })
    expect(await roleOf(adv.id)).toMatchObject({ role: 'advisor' })
  })

  it('ซูเปอร์แอดมินจัดการบัญชีแอดมินได้ (ปิดใช้งาน รีเซ็ตรหัส แก้ชื่อ)', async () => {
    const sup = await createUser('sup-f', 'superadmin')
    const adm = await createUser('adm-f', 'admin')
    const ctx = as(sup.id, 'superadmin')
    expect(await updateUser(conn.db, adm.id, { name: 'ชื่อใหม่' }, ctx)).toMatchObject({
      kind: 'ok'
    })
    expect(await resetUserPassword(conn.db, adm.id, ctx)).toMatchObject({ kind: 'ok' })
    expect(await setUserActive(conn.db, adm.id, false, ctx)).toMatchObject({
      kind: 'ok',
      user: { isActive: false }
    })
    expect(await conn.db.select().from(sessions).where(eq(sessions.userId, adm.id))).toHaveLength(0)
  })

  it('สร้างแอดมิน: ต้องเปลี่ยนรหัสครั้งแรก audit ไม่มีรหัส อีเมลซ้ำได้ email_taken', async () => {
    const sup = await createUser('sup-g', 'superadmin')
    const email = `it-${tag}-new-admin@jodjob.test`
    const result = await createAdminUser(
      conn.db,
      { email, name: 'แอดมินใหม่' },
      as(sup.id, 'superadmin')
    )
    expect(result.kind).toBe('ok')
    if (result.kind !== 'ok') return
    created.push(result.user.id)
    expect(result.user).toMatchObject({ email, role: 'admin', mustChangePassword: true })
    expect((await login(conn.db, { email, password: result.password })).kind).toBe('ok')
    const [audit] = await auditOf(result.user.id, 'user_created')
    expect(audit).toMatchObject({ actorId: sup.id, detail: { after: { email, role: 'admin' } } })
    expect(JSON.stringify(audit!.detail)).not.toContain(result.password)

    expect(await createAdminUser(conn.db, { email, name: 'ซ้ำ' }, as(sup.id, 'superadmin'))).toEqual(
      { kind: 'email_taken' }
    )
    expect(
      await createAdminUser(conn.db, { email: `x${email}`, name: 'x' }, as(sup.id, 'admin'))
    ).toEqual({ kind: 'forbidden' })
  })

  it('สคริปต์สร้างซูเปอร์แอดมินคนแรก: มีซูเปอร์แอดมินแล้วไม่สร้างเพิ่ม', async () => {
    await createUser('sup-h', 'superadmin')
    const email = `it-${tag}-first@jodjob.test`
    expect(await createFirstSuperadmin(conn.db, { email, name: 'คนแรก' })).toEqual({
      kind: 'exists'
    })
    expect(await conn.db.select().from(users).where(eq(users.email, email))).toHaveLength(0)
  })
})
