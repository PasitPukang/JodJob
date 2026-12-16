// integration test ของ RPT-2 กับ PostgreSQL จริง: รัน `npm run test:integration` (ต้องตั้ง DATABASE_URL)
// เรียก service ตรงๆ (route แค่ resolve studentId จาก session แล้วเรียก exportReport ตัวเดียวกัน)
// PDF ใช้ตัวแปลงปลอม จึงไม่ต้องมี LibreOffice ในเครื่องที่รันเทสต์
import { randomUUID } from 'node:crypto'
import { and, eq, inArray } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createDb } from '../../server/db'
import { auditLogs, cohorts, reports, students, users } from '../../server/db/schema'
import { exportReport } from '../../server/services/report-docx'
import { createReportDraft, updateReportDraft } from '../../server/services/reports'

const databaseUrl = process.env.DATABASE_URL

describe.skipIf(!databaseUrl)('RPT-2 export เล่มกับฐานข้อมูลจริง', () => {
  let conn: ReturnType<typeof createDb>
  const tag = randomUUID().slice(0, 8)
  let cohortId: string
  const stu: { id: string; userId: string }[] = []

  beforeAll(async () => {
    conn = createDb(databaseUrl!, { max: 4, onnotice: () => {} })
    const [cohort] = await conn.db
      .insert(cohorts)
      .values({ name: `it-rptx-${tag}`, startDate: '2026-11-01', endDate: '2027-02-28' })
      .returning()
    cohortId = cohort!.id
    for (const key of ['s1', 's2']) {
      const [u] = await conn.db
        .insert(users)
        .values({
          email: `it-${tag}-x${key}@jodjob.test`,
          name: `ส่งออก ${key}`,
          role: 'student',
          passwordHash: 'not-used',
          mustChangePassword: false
        })
        .returning({ id: users.id })
      const [s] = await conn.db
        .insert(students)
        .values({ userId: u!.id, studentCode: `${tag}x${key}`, cohortId })
        .returning({ id: students.id })
      stu.push({ id: s!.id, userId: u!.id })
    }
  })

  afterAll(async () => {
    if (conn) {
      // audit_logs ลบไม่ได้ (trigger) จึงเก็บแถว users ไว้ ลบเฉพาะเล่ม นักศึกษา และรุ่น
      const ids = stu.map((s) => s.id)
      await conn.db.delete(reports).where(inArray(reports.studentId, ids))
      await conn.db.delete(students).where(inArray(students.id, ids))
      await conn.db.delete(cohorts).where(eq(cohorts.id, cohortId))
      await conn.client.end()
    }
  })

  it('ยังไม่สร้างเล่ม: export ได้ null (route ตอบ 404)', async () => {
    const s = stu[0]!
    expect(await exportReport(conn.db, s.id, s.userId, 'docx', null)).toBeNull()
  })

  it('export .docx ของตัวเองได้ไฟล์ zip (PK) และเขียน audit report_exported', async () => {
    const me = stu[0]!
    const created = await createReportDraft(conn.db, me.id, me.userId, null)
    expect(created && 'report' in created).toBe(true)
    await updateReportDraft(conn.db, me.id, me.userId, { conclusion: 'สรุปผลของฉัน' }, null)
    const file = await exportReport(conn.db, me.id, me.userId, 'docx', '127.0.0.1')
    expect(file!.data.subarray(0, 2).toString()).toBe('PK')
    expect(file!.filename).toBe(`report-${tag}xs1-v1.docx`)
    const reportId = (await conn.db.select().from(reports).where(eq(reports.studentId, me.id)))[0]!
      .id
    const audit = await conn.db
      .select()
      .from(auditLogs)
      .where(and(eq(auditLogs.action, 'report_exported'), eq(auditLogs.targetId, reportId)))
    expect(audit).toHaveLength(1)
    expect(audit[0]).toMatchObject({ actorId: me.userId, detail: { format: 'docx', version: 1 } })
  })

  it('PDF แปลงจาก docx ของตัวเอง (ตัวแปลงปลอม) และ audit format pdf', async () => {
    const me = stu[0]!
    const file = await exportReport(conn.db, me.id, me.userId, 'pdf', null, async (docx) => {
      expect(docx.subarray(0, 2).toString()).toBe('PK')
      return Buffer.from('%PDF-1.7')
    })
    expect(file).toMatchObject({ contentType: 'application/pdf' })
    const rows = await conn.db
      .select()
      .from(auditLogs)
      .where(and(eq(auditLogs.action, 'report_exported'), eq(auditLogs.actorId, me.userId)))
    expect(rows.map((r) => (r.detail as { format: string }).format).sort()).toEqual(['docx', 'pdf'])
  })

  it('นักศึกษาอีกคนไม่ได้เล่มของเรา (export ผูกกับ studentId ของ session)', async () => {
    const other = stu[1]!
    expect(await exportReport(conn.db, other.id, other.userId, 'docx', null)).toBeNull()
    const rows = await conn.db
      .select()
      .from(auditLogs)
      .where(and(eq(auditLogs.action, 'report_exported'), eq(auditLogs.actorId, other.userId)))
    expect(rows).toHaveLength(0)
  })
})
