// integration test ของ ADM-1 กับ PostgreSQL จริง: รัน `npm run test:integration` (ต้องตั้ง DATABASE_URL)
import { randomUUID } from 'node:crypto'
import { verify } from '@node-rs/argon2'
import { eq, inArray } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createDb } from '../../server/db'
import { auditLogs, cohorts, students, users } from '../../server/db/schema'
import { checkAgainstDb, commitImport } from '../../server/services/import'

const databaseUrl = process.env.DATABASE_URL

describe.skipIf(!databaseUrl)('ADM-1 นำเข้า CSV กับฐานข้อมูลจริง', () => {
  let conn: ReturnType<typeof createDb>
  let adminId: string
  const tag = randomUUID().slice(0, 8)
  const cohortName = `it-${tag}`
  const emailA = `it-${tag}-a@jodjob.test`
  const emailB = `it-${tag}-b@jodjob.test`
  const csv = (rows: string[]) => ['email,name,student_code,cohort', ...rows].join('\n')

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
    await conn.db
      .insert(cohorts)
      .values({ name: cohortName, startDate: '2026-11-01', endDate: '2027-02-28' })
  })

  afterAll(async () => {
    await conn?.client.end()
  })

  it('แถวผิด (ไม่พบรุ่น/ซ้ำในไฟล์) ตอบเลขแถวกับเหตุผล และยังไม่มีบัญชีถูกสร้าง', async () => {
    const check = await checkAgainstDb(
      conn.db,
      csv([
        `${emailA},ก,c${tag}1,${cohortName}`,
        `${emailB},ข,c${tag}2,ไม่มีรุ่นนี้`,
        `${emailA},ค,c${tag}3,${cohortName}`
      ])
    )
    expect(check).toMatchObject({
      kind: 'invalid',
      errors: [
        { row: 3, message: expect.stringContaining('cohort: ไม่พบรุ่น') },
        { row: 4, message: expect.stringContaining('ซ้ำกับแถว 2') }
      ]
    })
    const found = await conn.db
      .select()
      .from(users)
      .where(inArray(users.email, [emailA, emailB]))
    expect(found).toHaveLength(0)
  })

  it('commit สร้าง user บังคับเปลี่ยนรหัส + student + audit และรหัสที่คืนตรงกับ hash', async () => {
    const check = await checkAgainstDb(
      conn.db,
      csv([`${emailA},ก,c${tag}1,${cohortName}`, `${emailB},ข,c${tag}2,${cohortName}`])
    )
    expect(check.kind).toBe('ok')
    if (check.kind !== 'ok') return

    const result = await commitImport(conn.db, check.rows, adminId, '127.0.0.1')
    expect(result.kind).toBe('ok')
    if (result.kind !== 'ok') return

    const [a] = await conn.db.select().from(users).where(eq(users.email, emailA))
    expect(a).toMatchObject({ role: 'student', mustChangePassword: true, isActive: true })
    const password = result.created.find((c) => c.email === emailA)!.password
    expect(await verify(a!.passwordHash, password)).toBe(true)
    const linked = await conn.db.select().from(students).where(eq(students.userId, a!.id))
    expect(linked).toHaveLength(1)

    const audits = await conn.db.select().from(auditLogs).where(eq(auditLogs.actorId, adminId))
    expect(audits).toHaveLength(1)
    expect(audits[0]).toMatchObject({ action: 'students_imported', ip: '127.0.0.1' })
    expect(JSON.stringify(audits[0]!.detail)).not.toContain(password)

    // นำเข้าซ้ำ = อีเมลและรหัสนักศึกษาซ้ำกับในระบบ ไม่บันทึกอะไรเพิ่ม
    const again = await checkAgainstDb(conn.db, csv([`${emailA},ก,c${tag}1,${cohortName}`]))
    expect(again).toMatchObject({
      kind: 'invalid',
      errors: [{ row: 2, message: expect.stringContaining('มีบัญชีนี้อยู่ในระบบแล้ว') }]
    })
  })

  it('อีเมลถูกสร้างตัดหน้าระหว่างตรวจกับ commit = conflict และไม่มีบัญชีไหนถูกสร้างเลย', async () => {
    const emailC = `it-${tag}-c@jodjob.test`
    const emailD = `it-${tag}-d@jodjob.test`
    const check = await checkAgainstDb(
      conn.db,
      csv([`${emailC},ค,c${tag}3,${cohortName}`, `${emailD},ง,c${tag}4,${cohortName}`])
    )
    expect(check.kind).toBe('ok')
    if (check.kind !== 'ok') return
    const auditsBefore = await conn.db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.actorId, adminId))

    // จำลอง request อื่นสร้างอีเมลของแถวที่สองไปก่อน
    await conn.db.insert(users).values({
      email: emailD,
      name: 'ตัดหน้า',
      role: 'student',
      passwordHash: 'not-used',
      mustChangePassword: false
    })

    expect(await commitImport(conn.db, check.rows, adminId, null)).toEqual({ kind: 'conflict' })

    // แถวแรกที่ insert ไปแล้วใน transaction ต้องถูกย้อนกลับ
    expect(await conn.db.select().from(users).where(eq(users.email, emailC))).toHaveLength(0)
    expect(
      await conn.db
        .select()
        .from(students)
        .where(inArray(students.studentCode, [`c${tag}3`, `c${tag}4`]))
    ).toHaveLength(0)
    const auditsAfter = await conn.db.select().from(auditLogs).where(eq(auditLogs.actorId, adminId))
    expect(auditsAfter).toHaveLength(auditsBefore.length)
  })
})
