// integration test ของ PRE-1 กับ PostgreSQL จริง: รัน `npm run test:integration` (ต้องตั้ง DATABASE_URL)
import { randomUUID } from 'node:crypto'
import { and, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createDb } from '../../server/db'
import { cohorts, logEntries, students, users } from '../../server/db/schema'
import { upsertLog } from '../../server/services/logs'
import { getPresentationSummary, setLogHighlight } from '../../server/services/presentation'

const databaseUrl = process.env.DATABASE_URL

describe.skipIf(!databaseUrl)('PRE-1 สรุปงานพรีเซ็นและติดดาวกับฐานข้อมูลจริง', () => {
  let conn: ReturnType<typeof createDb>
  let studentId: string
  let otherStudentId: string

  beforeAll(async () => {
    conn = createDb(databaseUrl!, { max: 2, onnotice: () => {} })
    const [cohort] = await conn.db
      .insert(cohorts)
      .values({ name: `it-pre-${randomUUID()}`, startDate: '2026-11-01', endDate: '2027-02-28' })
      .returning()

    const makeStudent = async () => {
      const [u] = await conn.db
        .insert(users)
        .values({
          email: `it-pre-${randomUUID()}@jodjob.test`,
          name: 'นศ. ทดสอบพรีเซ็น',
          role: 'student',
          passwordHash: 'not-used',
          mustChangePassword: false
        })
        .returning()
      const [s] = await conn.db
        .insert(students)
        .values({
          userId: u!.id,
          studentCode: `pre${randomUUID().slice(0, 12)}`,
          cohortId: cohort!.id
        })
        .returning()
      return s!.id
    }

    studentId = await makeStudent()
    otherStudentId = await makeStudent()
  })

  afterAll(async () => {
    await conn?.client.end()
  })

  it('ติดดาวบันทึกของตัวเองได้แม้ถูกล็อก และแก้ของคนอื่นไม่ได้', async () => {
    await upsertLog(conn.db, studentId, '2026-12-01', {
      did: 'งานที่ถูกล็อก',
      learned: 'เรียนรู้เรื่อง SQL',
      problem: null,
      hours: 8,
      tags: ['SQL']
    })
    await conn.db
      .update(logEntries)
      .set({ lockedAt: new Date() })
      .where(and(eq(logEntries.studentId, studentId), eq(logEntries.workDate, '2026-12-01')))

    // ติดดาวบันทึกของคนอื่นต้องได้ null
    expect(await setLogHighlight(conn.db, otherStudentId, '2026-12-01', true)).toBeNull()
    // วันที่ยังไม่มีบันทึกต้องได้ null
    expect(await setLogHighlight(conn.db, studentId, '2026-12-02', true)).toBeNull()

    // ติดดาวบันทึกที่ถูกล็อกของตัวเองได้
    expect(await setLogHighlight(conn.db, studentId, '2026-12-01', true)).toEqual({
      workDate: '2026-12-01',
      isHighlight: true
    })

    const summary = await getPresentationSummary(conn.db, studentId)
    expect(summary.totalLogs).toBe(1)
    expect(summary.highlights).toHaveLength(1)
    expect(summary.highlights[0]!.workDate).toBe('2026-12-01')
    expect(summary.skills).toEqual([{ tag: 'SQL', hours: 8, count: 1 }])

    // เอาดาวออกได้
    expect(await setLogHighlight(conn.db, studentId, '2026-12-01', false)).toEqual({
      workDate: '2026-12-01',
      isHighlight: false
    })
  })
})
