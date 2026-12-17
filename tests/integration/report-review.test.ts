// integration test ของ RPT-3 (ส่งเล่ม/ตรวจเล่ม) กับ PostgreSQL จริง: รัน `npm run test:integration` (ต้องตั้ง DATABASE_URL)
// เรียก service ตรงๆ (route แค่เช็ก role/origin/Zod แล้วเรียก service เดียวกัน)
import { randomUUID } from 'node:crypto'
import { and, eq, inArray } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createDb } from '../../server/db'
import { auditLogs, cohorts, reportReviews, reports, students, users } from '../../server/db/schema'
import { roleCheck } from '../../server/services/auth'
import {
  createReportDraft,
  getReport,
  getReportForAdvisor,
  listReviewQueue,
  reviewReport,
  submitReport,
  updateReportDraft
} from '../../server/services/reports'

const databaseUrl = process.env.DATABASE_URL

describe.skipIf(!databaseUrl)('RPT-3 ส่งเล่มและอาจารย์ตรวจกับฐานข้อมูลจริง', () => {
  let conn: ReturnType<typeof createDb>
  let cohortId: string
  let advisorId: string
  let otherAdvisorId: string
  const stu: { id: string; userId: string }[] = []
  let reportId: string

  async function createUser(role: 'student' | 'advisor', name: string) {
    const [row] = await conn.db
      .insert(users)
      .values({
        email: `it-${randomUUID()}@jodjob.test`,
        name,
        role,
        passwordHash: 'not-used',
        mustChangePassword: false
      })
      .returning({ id: users.id })
    return row!.id
  }

  const auditCount = async (action: string, targetId: string) =>
    (
      await conn.db
        .select()
        .from(auditLogs)
        .where(and(eq(auditLogs.action, action), eq(auditLogs.targetId, targetId)))
    ).length

  beforeAll(async () => {
    conn = createDb(databaseUrl!, { max: 4, onnotice: () => {} })
    advisorId = await createUser('advisor', 'อาจารย์ที่ปรึกษา')
    otherAdvisorId = await createUser('advisor', 'อาจารย์อื่น')
    const [cohort] = await conn.db
      .insert(cohorts)
      .values({ name: `it-rpt3-${randomUUID()}`, startDate: '2026-11-01', endDate: '2027-02-28' })
      .returning()
    cohortId = cohort!.id
    for (const name of ['นักศึกษา A', 'นักศึกษา B']) {
      const userId = await createUser('student', name)
      const [s] = await conn.db
        .insert(students)
        .values({ userId, studentCode: `it${randomUUID().slice(0, 12)}`, cohortId, advisorId })
        .returning({ id: students.id })
      stu.push({ id: s!.id, userId })
    }
  })

  afterAll(async () => {
    if (conn) {
      // audit_logs ลบไม่ได้ (trigger) จึงเก็บแถว users ไว้ ลบผลตรวจ เล่ม นักศึกษา และรุ่น
      const ids = stu.map((s) => s.id)
      const rows = await conn.db
        .select({ id: reports.id })
        .from(reports)
        .where(inArray(reports.studentId, ids))
      if (rows.length) {
        await conn.db.delete(reportReviews).where(
          inArray(
            reportReviews.reportId,
            rows.map((r) => r.id)
          )
        )
      }
      await conn.db.delete(reports).where(inArray(reports.studentId, ids))
      await conn.db.delete(students).where(inArray(students.id, ids))
      await conn.db.delete(cohorts).where(eq(cohorts.id, cohortId))
      await conn.client.end()
    }
  })

  it('ยังไม่สร้างเล่ม: ส่งไม่ได้ (not_found)', async () => {
    const s = stu[1]!
    expect(await submitReport(conn.db, s.id, s.userId, null)).toEqual({ kind: 'not_found' })
  })

  it('ส่งเล่ม draft -> submitted + audit, กดส่งพร้อมกันสำเร็จครั้งเดียว ที่เหลือ 409', async () => {
    const me = stu[0]!
    const created = await createReportDraft(conn.db, me.id, me.userId, null)
    if (!created || 'locked' in created) throw new Error('create failed')
    reportId = created.report.id
    expect(created.report.latestReview).toBeNull()

    const results = await Promise.all([
      submitReport(conn.db, me.id, me.userId, null),
      submitReport(conn.db, me.id, me.userId, null),
      submitReport(conn.db, me.id, me.userId, null)
    ])
    expect(results.filter((r) => r.kind === 'ok')).toHaveLength(1)
    expect(results.filter((r) => r.kind === 'conflict')).toHaveLength(2)
    expect(await auditCount('report_submitted', reportId)).toBe(1)
    expect((await getReport(conn.db, me.id))?.status).toBe('submitted')

    // ส่งซ้ำ / แก้ / สร้างใหม่ หลังส่งแล้วไม่ได้
    expect(await submitReport(conn.db, me.id, me.userId, null)).toEqual({
      kind: 'conflict',
      status: 'submitted'
    })
    const upd = await updateReportDraft(conn.db, me.id, me.userId, { conclusion: 'แอบแก้' }, null)
    expect(upd.kind).toBe('locked')
    expect(await createReportDraft(conn.db, me.id, me.userId, null)).toEqual({ locked: true })
  })

  it('คิวตรวจแสดงเฉพาะเล่ม submitted ของนักศึกษาที่ดูแล', async () => {
    const queue = await listReviewQueue(conn.db, advisorId)
    expect(queue.map((q) => q.id)).toEqual([reportId])
    expect(queue[0]).toMatchObject({ studentId: stu[0]!.id, studentName: 'นักศึกษา A', version: 1 })
    expect(await listReviewQueue(conn.db, otherAdvisorId)).toEqual([])
  })

  it('อาจารย์นอกความดูแลและนักศึกษา: อ่านและตรวจไม่ได้ (404 เหมือนไม่มีเล่ม)', async () => {
    expect(await getReportForAdvisor(conn.db, otherAdvisorId, reportId)).toBeNull()
    expect(
      await reviewReport(conn.db, otherAdvisorId, reportId, { decision: 'approved' }, null)
    ).toEqual({ kind: 'not_found' })
    // นักศึกษาโดน requireRole('advisor') 403 ก่อน และต่อให้หลุดมาก็ไม่ใช่ advisor_id ของใคร
    expect(roleCheck(studentUser(stu[0]!.userId), ['advisor'])).toBe(403)
    expect(
      await reviewReport(conn.db, stu[0]!.userId, reportId, { decision: 'approved' }, null)
    ).toEqual({ kind: 'not_found' })
    expect(await getReportForAdvisor(conn.db, advisorId, randomUUID())).toBeNull()
    expect((await getReport(conn.db, stu[0]!.id))?.status).toBe('submitted')
    expect(
      await conn.db.select().from(reportReviews).where(eq(reportReviews.reportId, reportId))
    ).toHaveLength(0)
  })

  it('อาจารย์ส่งกลับ (revise) -> นักศึกษาเห็นคอมเมนต์ แก้ได้ แล้วส่งใหม่', async () => {
    const me = stu[0]!
    const res = await reviewReport(
      conn.db,
      advisorId,
      reportId,
      { decision: 'revise', comment: 'เพิ่มบทสรุป' },
      null
    )
    if (res.kind !== 'ok') throw new Error(res.kind)
    expect(res.detail.report.status).toBe('revise')
    expect(res.detail.reviews).toHaveLength(1)
    expect(await auditCount('report_reviewed', reportId)).toBe(1)

    // ตรวจซ้ำหลัง revise ไม่ได้
    expect(
      await reviewReport(conn.db, advisorId, reportId, { decision: 'approved' }, null)
    ).toEqual({ kind: 'conflict', status: 'revise' })

    const mine = await getReport(conn.db, me.id)
    expect(mine).toMatchObject({ status: 'revise', editable: true })
    expect(mine?.latestReview).toMatchObject({
      decision: 'revise',
      comment: 'เพิ่มบทสรุป',
      reviewerName: 'อาจารย์ที่ปรึกษา'
    })
    expect(
      (await updateReportDraft(conn.db, me.id, me.userId, { conclusion: 'สรุปใหม่' }, null)).kind
    ).toBe('ok')
    const again = await submitReport(conn.db, me.id, me.userId, null)
    expect(again.kind).toBe('ok')
    expect(await auditCount('report_submitted', reportId)).toBe(2)
    // ยังเป็นเล่มเดิม (ไม่เพิ่ม version)
    expect(await conn.db.select().from(reports).where(eq(reports.studentId, me.id))).toHaveLength(1)
  })

  it('อนุมัติแล้ว: แก้ ส่ง สร้างใหม่ และตรวจซ้ำไม่ได้ ประวัติครบ', async () => {
    const me = stu[0]!
    const res = await reviewReport(
      conn.db,
      advisorId,
      reportId,
      { decision: 'approved', comment: 'เรียบร้อย' },
      null
    )
    if (res.kind !== 'ok') throw new Error(res.kind)
    expect(res.detail.report).toMatchObject({ status: 'approved', editable: false })
    expect(res.detail.reviews.map((r) => r.decision)).toEqual(['approved', 'revise'])

    expect(
      (await updateReportDraft(conn.db, me.id, me.userId, { conclusion: 'แก้หลังอนุมัติ' }, null)).kind
    ).toBe('locked')
    expect(await submitReport(conn.db, me.id, me.userId, null)).toEqual({
      kind: 'conflict',
      status: 'approved'
    })
    expect(await createReportDraft(conn.db, me.id, me.userId, null)).toEqual({ locked: true })
    for (const decision of ['approved', 'revise'] as const) {
      expect(
        await reviewReport(conn.db, advisorId, reportId, { decision, comment: 'อีกรอบ' }, null)
      ).toEqual({ kind: 'conflict', status: 'approved' })
    }
    expect(await auditCount('report_reviewed', reportId)).toBe(2)
    expect((await getReport(conn.db, me.id))?.conclusion).toBe('สรุปใหม่')
    expect(await listReviewQueue(conn.db, advisorId)).toEqual([])
  })

  it('อาจารย์ตรวจพร้อมกันสองคำขอ: สำเร็จครั้งเดียว ผลตรวจมีแถวเดียว', async () => {
    const s = stu[1]!
    const created = await createReportDraft(conn.db, s.id, s.userId, null)
    if (!created || 'locked' in created) throw new Error('create failed')
    const id = created.report.id
    expect((await submitReport(conn.db, s.id, s.userId, null)).kind).toBe('ok')
    const results = await Promise.all([
      reviewReport(conn.db, advisorId, id, { decision: 'approved' }, null),
      reviewReport(conn.db, advisorId, id, { decision: 'revise', comment: 'แก้' }, null)
    ])
    expect(results.filter((r) => r.kind === 'ok')).toHaveLength(1)
    expect(results.filter((r) => r.kind === 'conflict')).toHaveLength(1)
    expect(
      await conn.db.select().from(reportReviews).where(eq(reportReviews.reportId, id))
    ).toHaveLength(1)
  })
})

function studentUser(id: string) {
  return {
    id,
    name: id,
    email: `${id}@jodjob.test`,
    role: 'student' as const,
    mustChangePassword: false
  }
}
