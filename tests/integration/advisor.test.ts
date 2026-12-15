// integration test ของ ADV-1 กับ PostgreSQL จริง: รัน `npm run test:integration` (ต้องตั้ง DATABASE_URL)
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createDb } from '../../server/db'
import { eq } from 'drizzle-orm'
import { cohorts, logEntries, students, users } from '../../server/db/schema'
import {
  getAdvisedStudentDetail,
  getAdvisedStudentLog,
  listAdvisedStudents
} from '../../server/services/advisor'
import { getSummary } from '../../server/services/summary'

const databaseUrl = process.env.DATABASE_URL

describe.skipIf(!databaseUrl)('ADV-1 รายชื่อนักศึกษาที่อาจารย์ดูแลกับฐานข้อมูลจริง', () => {
  let conn: ReturnType<typeof createDb>
  let advisorId: string
  let otherAdvisorId: string
  let cohortId: string
  const ids: Record<'a' | 'b' | 'c' | 'x', string> = {} as never
  // จันทร์ 2026-12-14 ถึงศุกร์ 2026-12-18
  const today = '2026-12-18'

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
      .returning()
    return row!.id
  }

  async function createStudent(name: string, advisor: string) {
    const [row] = await conn.db
      .insert(students)
      .values({
        userId: await createUser('student', name),
        studentCode: `it${randomUUID().slice(0, 12)}`,
        cohortId,
        advisorId: advisor
      })
      .returning()
    return row!.id
  }

  const log = (studentId: string, workDate: string, hours: number) =>
    conn.db.insert(logEntries).values({ studentId, workDate, hours, did: 'ทดสอบ' })

  beforeAll(async () => {
    conn = createDb(databaseUrl!, { max: 2, onnotice: () => {} })
    advisorId = await createUser('advisor', 'อาจารย์ทดสอบ')
    otherAdvisorId = await createUser('advisor', 'อาจารย์อื่น')
    const [cohort] = await conn.db
      .insert(cohorts)
      .values({ name: `it-${randomUUID()}`, startDate: '2026-12-14', endDate: '2027-03-01' })
      .returning()
    cohortId = cohort!.id
    ids.a = await createStudent('ขาดน้อย', advisorId)
    ids.b = await createStudent('ขาดมาก', advisorId)
    ids.c = await createStudent('ไม่เคยเขียน', advisorId)
    ids.x = await createStudent('ของอาจารย์อื่น', otherAdvisorId)
    await log(ids.a, '2026-12-14', 8)
    await log(ids.a, '2026-12-15', 6.5)
    await log(ids.a, '2026-12-16', 8)
    await log(ids.a, '2026-12-17', 8)
    await log(ids.a, '2026-12-18', 8)
    await log(ids.b, '2026-12-14', 4)
    await log(ids.x, '2026-12-14', 8)
  })

  afterAll(async () => {
    await conn?.client.end()
  })

  it('ได้เฉพาะนักศึกษาของอาจารย์คนนี้ เรียงขาดมากสุดก่อน', async () => {
    const rows = await listAdvisedStudents(conn.db, advisorId, today)
    expect(rows.map((r) => r.id)).toEqual([ids.c, ids.b, ids.a])
    expect(rows.map((r) => r.missingDays)).toEqual([5, 4, 0])
    expect(rows.find((r) => r.id === ids.x)).toBeUndefined()
  })

  it('ชั่วโมงสะสมและบันทึกล่าสุด', async () => {
    const rows = await listAdvisedStudents(conn.db, advisorId, today)
    const a = rows.find((r) => r.id === ids.a)!
    expect(a.totalHours).toBe(38.5)
    expect(a.lastLogDate).toBe('2026-12-18')
    const c = rows.find((r) => r.id === ids.c)!
    expect(c.totalHours).toBe(0)
    expect(c.lastLogDate).toBeNull()
  })

  it('ตรงกับ getSummary (วันขาด ชั่วโมง วันทำงาน) ทุกคน', async () => {
    for (const r of await listAdvisedStudents(conn.db, advisorId, today)) {
      const s = (await getSummary(conn.db, r.id, today))!
      expect({ m: r.missingDays, h: r.totalHours, w: r.workdays }).toEqual({
        m: s.missing.length,
        h: s.totalHours,
        w: s.workdays
      })
    }
  })

  it('อาจารย์ที่ไม่มีนักศึกษาได้ลิสต์ว่าง', async () => {
    expect(await listAdvisedStudents(conn.db, randomUUID(), today)).toEqual([])
  })

  describe('ข้ามอาจารย์: อ่านได้เฉพาะนักศึกษาที่ตัวเองดูแล', () => {
    it('รายละเอียดของนักศึกษาตัวเองได้ ของอาจารย์อื่นได้ null', async () => {
      const own = await getAdvisedStudentDetail(conn.db, advisorId, ids.a, today)
      expect(own?.student.id).toBe(ids.a)
      expect(own?.summary.totalHours).toBe(38.5)
      expect(await getAdvisedStudentDetail(conn.db, advisorId, ids.x, today)).toBeNull()
      expect(await getAdvisedStudentDetail(conn.db, otherAdvisorId, ids.a, today)).toBeNull()
    })

    it('บันทึกรายวันของนักศึกษาตัวเองได้ ของอาจารย์อื่นได้ null', async () => {
      const own = await getAdvisedStudentLog(conn.db, advisorId, ids.a, '2026-12-15')
      expect(own?.entry?.hours).toBe(6.5)
      // ids.x มีบันทึกวันนั้นจริง แต่อาจารย์ที่ไม่ได้ดูแลต้องไม่เห็น
      expect(await getAdvisedStudentLog(conn.db, advisorId, ids.x, '2026-12-14')).toBeNull()
    })

    it('วันที่ไม่มีบันทึกได้ entry null ไม่ใช่ไม่มีสิทธิ์', async () => {
      expect(await getAdvisedStudentLog(conn.db, advisorId, ids.c, '2026-12-14')).toEqual({
        entry: null
      })
    })

    it('นักศึกษาที่ไม่มีอยู่ หรือยังไม่มีอาจารย์ ได้ null', async () => {
      expect(await getAdvisedStudentDetail(conn.db, advisorId, randomUUID(), today)).toBeNull()
      await conn.db.update(students).set({ advisorId: null }).where(eq(students.id, ids.x))
      expect(await getAdvisedStudentLog(conn.db, otherAdvisorId, ids.x, '2026-12-14')).toBeNull()
      await conn.db
        .update(students)
        .set({ advisorId: otherAdvisorId })
        .where(eq(students.id, ids.x))
    })
  })

  it('นักศึกษาที่ถูกปิดบัญชีไม่อยู่ในลิสต์', async () => {
    const [row] = await conn.db
      .select({ userId: students.userId })
      .from(students)
      .where(eq(students.id, ids.b))
    await conn.db.update(users).set({ isActive: false }).where(eq(users.id, row!.userId))
    try {
      const rows = await listAdvisedStudents(conn.db, advisorId, today)
      expect(rows.map((r) => r.id)).toEqual([ids.c, ids.a])
    } finally {
      await conn.db.update(users).set({ isActive: true }).where(eq(users.id, row!.userId))
    }
  })
})
