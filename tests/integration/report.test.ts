// integration test ของ RPT-1 กับ PostgreSQL จริง: รัน `npm run test:integration` (ต้องตั้ง DATABASE_URL)
// เรียก service ตรงๆ (route แค่ resolve studentId จาก session แล้วเรียก service เดียวกัน)
import { randomUUID } from 'node:crypto'
import { and, eq, inArray } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createDb } from '../../server/db'
import { auditLogs, cohorts, reports, students, users } from '../../server/db/schema'
import { createReportDraft, getReport, updateReportDraft } from '../../server/services/reports'
import { reportUpdateSchema } from '../../shared/schemas/report'

const databaseUrl = process.env.DATABASE_URL

describe.skipIf(!databaseUrl)('RPT-1 เล่มฉบับร่างกับฐานข้อมูลจริง', () => {
  let conn: ReturnType<typeof createDb>
  const tag = randomUUID().slice(0, 8)
  let cohortId: string
  const stu: { id: string; userId: string }[] = []

  beforeAll(async () => {
    conn = createDb(databaseUrl!, { max: 4, onnotice: () => {} })
    const [cohort] = await conn.db
      .insert(cohorts)
      .values({ name: `it-rpt-${tag}`, startDate: '2026-11-01', endDate: '2027-02-28' })
      .returning()
    cohortId = cohort!.id
    for (const key of ['s1', 's2']) {
      const [u] = await conn.db
        .insert(users)
        .values({
          email: `it-${tag}-${key}@jodjob.test`,
          name: `ทดสอบ ${key}`,
          role: 'student',
          passwordHash: 'not-used',
          mustChangePassword: false
        })
        .returning({ id: users.id })
      const [s] = await conn.db
        .insert(students)
        .values({ userId: u!.id, studentCode: `${tag}${key}`, cohortId })
        .returning({ id: students.id })
      stu.push({ id: s!.id, userId: u!.id })
    }
  })

  afterAll(async () => {
    if (conn) {
      // audit_logs ลบไม่ได้ (trigger) จึงเก็บแถว users ไว้ ลบเฉพาะเล่ม นักศึกษา และรุ่น
      await conn.db.delete(reports).where(
        inArray(
          reports.studentId,
          stu.map((s) => s.id)
        )
      )
      await conn.db.delete(students).where(
        inArray(
          students.id,
          stu.map((s) => s.id)
        )
      )
      await conn.db.delete(cohorts).where(eq(cohorts.id, cohortId))
      await conn.client.end()
    }
  })

  it('ยังไม่สร้างเล่ม: อ่านได้ null และแก้ไม่ได้ (not_found)', async () => {
    const s = stu[1]!
    expect(await getReport(conn.db, s.id)).toBeNull()
    const r = await updateReportDraft(conn.db, s.id, s.userId, { conclusion: 'x' }, null)
    expect(r.kind).toBe('not_found')
  })

  it('สร้างฉบับร่าง version 1 + audit และกดซ้ำพร้อมกันได้แถวเดียว', async () => {
    const me = stu[0]!
    const results = await Promise.all([
      createReportDraft(conn.db, me.id, me.userId, null),
      createReportDraft(conn.db, me.id, me.userId, null),
      createReportDraft(conn.db, me.id, me.userId, null)
    ])
    expect(results.filter((r) => r?.created)).toHaveLength(1)
    const rows = await conn.db.select().from(reports).where(eq(reports.studentId, me.id))
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ version: 1, status: 'draft' })
    const audit = await conn.db
      .select()
      .from(auditLogs)
      .where(and(eq(auditLogs.action, 'report_created'), eq(auditLogs.targetId, rows[0]!.id)))
    expect(audit).toHaveLength(1)
    expect(results[0]!.report.cover.studentName).toBe('ทดสอบ s1')
  })

  it('แก้ฉบับร่างในแถวเดิม แล้วสร้างอีกครั้งได้ฉบับเดิม', async () => {
    const me = stu[0]!
    const upd = await updateReportDraft(
      conn.db,
      me.id,
      me.userId,
      { acknowledgement: 'ขอบคุณ', conclusion: 'สรุปผล' },
      null
    )
    expect(upd.kind).toBe('ok')
    const again = await createReportDraft(conn.db, me.id, me.userId, null)
    expect(again?.created).toBe(false)
    expect(again?.report).toMatchObject({
      version: 1,
      acknowledgement: 'ขอบคุณ',
      conclusion: 'สรุปผล'
    })
    const rows = await conn.db.select().from(reports).where(eq(reports.studentId, me.id))
    expect(rows).toHaveLength(1)
    const audit = await conn.db
      .select()
      .from(auditLogs)
      .where(and(eq(auditLogs.action, 'report_updated'), eq(auditLogs.targetId, rows[0]!.id)))
    expect(audit).toHaveLength(1)
  })

  it('เล่มที่ส่งแล้วแก้ไม่ได้และสร้างใหม่ไม่ได้ จนกว่าอาจารย์ส่งกลับ (revise)', async () => {
    const me = stu[0]!
    await conn.db.update(reports).set({ status: 'submitted' }).where(eq(reports.studentId, me.id))
    const r = await updateReportDraft(conn.db, me.id, me.userId, { conclusion: 'แก้' }, null)
    expect(r.kind).toBe('locked')
    expect((await getReport(conn.db, me.id))?.conclusion).toBe('สรุปผล')
    expect(await createReportDraft(conn.db, me.id, me.userId, null)).toEqual({ locked: true })
    expect(await conn.db.select().from(reports).where(eq(reports.studentId, me.id))).toHaveLength(1)
    await conn.db.update(reports).set({ status: 'revise' }).where(eq(reports.studentId, me.id))
    const again = await createReportDraft(conn.db, me.id, me.userId, null)
    expect(again).toMatchObject({ created: false, report: { version: 1, status: 'revise' } })
    expect(
      (await updateReportDraft(conn.db, me.id, me.userId, { conclusion: 'แก้รอบสอง' }, null)).kind
    ).toBe('ok')
  })

  it('นักศึกษาอีกคนไม่เห็นเล่มของเรา และ schema ไม่รับ studentId', async () => {
    const other = stu[1]!
    expect(await getReport(conn.db, other.id)).toBeNull()
    expect(reportUpdateSchema.safeParse({ conclusion: 'x', studentId: stu[0]!.id }).success).toBe(
      false
    )
  })
})
