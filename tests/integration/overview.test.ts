// integration test ของ ADM-6 กับ PostgreSQL จริง: รัน `npm run test:integration` (ต้องตั้ง DATABASE_URL)
import { randomUUID } from 'node:crypto'
import { and, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createDb } from '../../server/db'
import {
  cohorts,
  companies,
  holidays,
  logEntries,
  reports,
  students,
  users
} from '../../server/db/schema'
import { countMissing, listAdvisedStudents } from '../../server/services/advisor'
import { listHolidayDates } from '../../server/services/holidays'
import { getOverview } from '../../server/services/overview'
import { getSummary } from '../../server/services/summary'
import { listUsers } from '../../server/services/users-admin'
import { workdaysBetween } from '../../server/utils/workdays'

const databaseUrl = process.env.DATABASE_URL

describe.skipIf(!databaseUrl)('ADM-6 ภาพรวมรุ่นกับฐานข้อมูลจริง', () => {
  let conn: ReturnType<typeof createDb>
  const tag = randomUUID().slice(0, 8)
  // รุ่นเริ่มจันทร์ 2026-12-07 วันนี้ศุกร์ 2026-12-18 = 10 วันทำงาน
  const start = '2026-12-07'
  const today = '2026-12-18'
  const now = new Date('2026-12-18T05:00:00Z')
  let cohortId: string
  const userIds: Record<'s1' | 's2' | 's3' | 's4', string> = {} as never
  const logged: Record<'s1' | 's2' | 's3', string[]> = {} as never

  async function makeStudent(
    key: keyof typeof userIds,
    opts: { advisorId?: string; companyId?: string; isActive?: boolean }
  ) {
    const [u] = await conn.db
      .insert(users)
      .values({
        email: `it-${tag}-${key}@jodjob.test`,
        name: `ทดสอบ ${key}`,
        role: 'student',
        passwordHash: 'not-used',
        mustChangePassword: false,
        isActive: opts.isActive ?? true
      })
      .returning({ id: users.id })
    userIds[key] = u!.id
    const [s] = await conn.db
      .insert(students)
      .values({
        userId: u!.id,
        studentCode: `${tag}${key}`,
        cohortId,
        advisorId: opts.advisorId,
        companyId: opts.companyId
      })
      .returning({ id: students.id })
    return s!.id
  }

  const addLogs = (studentId: string, dates: string[]) =>
    conn.db
      .insert(logEntries)
      .values(dates.map((workDate) => ({ studentId, workDate, hours: 8, did: 'ทดสอบ' })))

  beforeAll(async () => {
    conn = createDb(databaseUrl!, { max: 2, onnotice: () => {} })
    const [advisor] = await conn.db
      .insert(users)
      .values({
        email: `it-${tag}-adv@jodjob.test`,
        name: 'อาจารย์ทดสอบ',
        role: 'advisor',
        passwordHash: 'not-used',
        mustChangePassword: false
      })
      .returning({ id: users.id })
    const [company] = await conn.db
      .insert(companies)
      .values({ name: `it-${tag} Co` })
      .returning({ id: companies.id })
    const [cohort] = await conn.db
      .insert(cohorts)
      .values({ name: `it-${tag}`, startDate: start, endDate: '2027-02-26' })
      .returning({ id: cohorts.id })
    cohortId = cohort!.id
    const days = workdaysBetween(start, today)

    // s1 ครบทุกวัน มีอาจารย์และบริษัท เล่มล่าสุดส่งแล้ว (v1 ร่าง v2 ส่ง)
    const s1 = await makeStudent('s1', { advisorId: advisor!.id, companyId: company!.id })
    logged.s1 = days
    await addLogs(s1, days)
    await conn.db.insert(reports).values([
      { studentId: s1, status: 'draft', version: 1 },
      { studentId: s1, status: 'submitted', version: 2 }
    ])
    // s2 ขาด 3 วันพอดี (ไม่เกิน) ไม่มีอาจารย์และบริษัท ไม่มีเล่ม
    const s2 = await makeStudent('s2', {})
    logged.s2 = days.slice(3)
    await addLogs(s2, logged.s2)
    // s3 เขียน 2 วันทำงาน + วันเสาร์ + วันในอนาคต (ไม่นับ) ขาด 8 เล่มอนุมัติแล้ว
    const s3 = await makeStudent('s3', { advisorId: advisor!.id })
    logged.s3 = [days[0]!, days[1]!, '2026-12-12', '2026-12-21']
    await addLogs(s3, logged.s3)
    await conn.db.insert(reports).values({ studentId: s3, status: 'approved', version: 1 })
    // s4 บัญชีปิดใช้งาน ไม่นับ
    await makeStudent('s4', { isActive: false })
  })

  afterAll(async () => {
    await conn?.client.end()
  })

  it('นับทุกกลุ่มจากข้อมูลจริง ไม่นับบัญชีที่ปิดใช้งาน', async () => {
    const overview = await getOverview(conn.db, cohortId, today)
    expect(overview).toMatchObject({ cohort: { id: cohortId }, students: 3 })
    expect(overview!.groups).toEqual({
      no_advisor: 1,
      no_company: 2,
      missing_logs: 1,
      report_none: 1,
      report_draft: 0,
      report_submitted: 1,
      report_revise: 0,
      report_approved: 1
    })
    expect(await getOverview(conn.db, randomUUID(), today)).toBeNull()
  })

  it('วันขาดใน SQL ตรงกับ countMissing ของ ADV-1', () => {
    const missing = (k: keyof typeof logged) =>
      countMissing(start, '2027-02-26', today, logged[k]).missingDays
    expect([missing('s1'), missing('s2'), missing('s3')]).toEqual([0, 3, 8])
  })

  it('กรองรายชื่อตามกลุ่มได้คนเดียวกับตัวเลข', async () => {
    const idsOf = async (group: 'no_company' | 'missing_logs' | 'report_none' | 'no_advisor') =>
      (await listUsers(conn.db, { cohortId, group, page: 1, limit: 100 }, now)).items
        .map((u) => u.id)
        .sort()
    expect(await idsOf('no_company')).toEqual([userIds.s2, userIds.s3].sort())
    expect(await idsOf('missing_logs')).toEqual([userIds.s3])
    expect(await idsOf('report_none')).toEqual([userIds.s2])
    // s4 ไม่มีอาจารย์แต่ปิดใช้งาน จึงไม่อยู่ในรายชื่อ
    expect(await idsOf('no_advisor')).toEqual([userIds.s2])
  })
})

// SYS-3: วันหยุดไม่นับเป็นวันขาด ทั้ง SQL ของภาพรวม (ADM-6) countMissing ของหน้าอาจารย์ (ADV-1)
// และ getSummary ของปฏิทินนักศึกษา (LOG-3) ต้องได้ตัวเลขเดียวกัน
// ใช้ปี 2031 ที่ไม่มี test อื่นใช้ เพราะตาราง holidays ใช้ร่วมทั้งระบบ
describe.skipIf(!databaseUrl)('SYS-3 วันขาดไม่นับวันหยุด ทุกหน้าตรงกัน', () => {
  let conn: ReturnType<typeof createDb>
  const tag = randomUUID().slice(0, 8)
  // จันทร์ 2031-03-03 ถึงศุกร์ 2031-03-14 = 10 วันทำงาน หยุดพุธ 2031-03-05 เหลือ 9
  const start = '2031-03-03'
  const end = '2031-06-30'
  const today = '2031-03-14'
  const holiday = '2031-03-05'
  const now = new Date('2031-03-14T05:00:00Z')
  let cohortId: string
  let advisorId: string
  const ids: Record<'h3' | 'h4', { userId: string; studentId: string }> = {} as never
  const logged: Record<'h3' | 'h4', string[]> = {} as never

  beforeAll(async () => {
    conn = createDb(databaseUrl!, { max: 2, onnotice: () => {} })
    await conn.db
      .insert(holidays)
      .values({ date: holiday, name: `it-${tag}` })
      .onConflictDoNothing()
    const [advisor] = await conn.db
      .insert(users)
      .values({
        email: `it-${tag}-hadv@jodjob.test`,
        name: 'อาจารย์ทดสอบ',
        role: 'advisor',
        passwordHash: 'not-used',
        mustChangePassword: false
      })
      .returning({ id: users.id })
    advisorId = advisor!.id
    const [cohort] = await conn.db
      .insert(cohorts)
      .values({ name: `it-${tag}-h`, startDate: start, endDate: end })
      .returning({ id: cohorts.id })
    cohortId = cohort!.id

    const days = workdaysBetween(start, today, new Set([holiday]))
    // h3 ขาด 3 วันพอดี (ไม่เกินเกณฑ์) ถ้านับวันหยุดเป็นวันขาดจะกลายเป็น 4 และติดกลุ่ม missing_logs
    // h4 ขาด 4 วัน ติดกลุ่ม
    logged.h3 = days.slice(3)
    logged.h4 = days.slice(4)
    for (const key of ['h3', 'h4'] as const) {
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
        .values({ userId: u!.id, studentCode: `${tag}${key}`, cohortId, advisorId })
        .returning({ id: students.id })
      ids[key] = { userId: u!.id, studentId: s!.id }
      await conn.db
        .insert(logEntries)
        .values(
          logged[key].map((workDate) => ({ studentId: s!.id, workDate, hours: 8, did: 'ทดสอบ' }))
        )
    }
  })

  afterAll(async () => {
    if (conn) {
      await conn.db
        .delete(holidays)
        .where(and(eq(holidays.date, holiday), eq(holidays.name, `it-${tag}`)))
      await conn.client.end()
    }
  })

  it('ภาพรวมแอดมินและรายชื่อกลุ่ม missing_logs ไม่นับวันหยุด', async () => {
    const overview = await getOverview(conn.db, cohortId, today)
    expect(overview).toMatchObject({ students: 2, groups: { missing_logs: 1 } })
    const missingIds = (
      await listUsers(conn.db, { cohortId, group: 'missing_logs', page: 1, limit: 100 }, now)
    ).items.map((u) => u.id)
    expect(missingIds).toEqual([ids.h4.userId])
  })

  it('countMissing กับวันหยุดจาก listHolidayDates ตรงกับ SQL', async () => {
    const hs = await listHolidayDates(conn.db, start, today)
    expect(hs.has(holiday)).toBe(true)
    expect([
      countMissing(start, end, today, logged.h3, hs),
      countMissing(start, end, today, logged.h4, hs)
    ]).toEqual([
      { workdays: 9, missingDays: 3 },
      { workdays: 9, missingDays: 4 }
    ])
  })

  it('หน้าอาจารย์และปฏิทินนักศึกษาไม่นับวันหยุด', async () => {
    const advised = await listAdvisedStudents(conn.db, advisorId, today)
    expect(advised.map((s) => [s.id, s.missingDays, s.workdays])).toEqual([
      [ids.h4.studentId, 4, 9],
      [ids.h3.studentId, 3, 9]
    ])
    const summary = await getSummary(conn.db, ids.h3.studentId, today)
    expect(summary).toMatchObject({ workdays: 9 })
    expect(summary!.missing).toHaveLength(3)
    expect(summary!.missing).not.toContain(holiday)
  })
})
