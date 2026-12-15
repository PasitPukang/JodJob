// integration test ของ LOG-1 กับ PostgreSQL จริง: รัน `npm run test:integration` (ต้องตั้ง DATABASE_URL)
import { randomUUID } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createDb } from '../../server/db'
import { cohorts, logEntries, students, users } from '../../server/db/schema'
import { getLog, getStudentIdForUser, upsertLog } from '../../server/services/logs'

const databaseUrl = process.env.DATABASE_URL

describe.skipIf(!databaseUrl)('LOG-1 บันทึกรายวันกับฐานข้อมูลจริง', () => {
  let conn: ReturnType<typeof createDb>
  let userId: string
  let studentId: string
  const day = '2026-12-01'

  beforeAll(async () => {
    conn = createDb(databaseUrl!, { max: 2, onnotice: () => {} })
    const [user] = await conn.db
      .insert(users)
      .values({
        email: `it-${randomUUID()}@jodjob.test`,
        name: 'นักศึกษาทดสอบ',
        role: 'student',
        passwordHash: 'not-used',
        mustChangePassword: false
      })
      .returning()
    userId = user!.id
    const [cohort] = await conn.db
      .insert(cohorts)
      .values({ name: `it-${randomUUID()}`, startDate: '2026-11-01', endDate: '2027-02-28' })
      .returning()
    const [student] = await conn.db
      .insert(students)
      .values({ userId, studentCode: `it${randomUUID().slice(0, 12)}`, cohortId: cohort!.id })
      .returning()
    studentId = student!.id
  })

  afterAll(async () => {
    await conn?.client.end()
  })

  it('หา students.id จาก user ได้ และ user ที่ไม่มีข้อมูลนักศึกษาได้ null', async () => {
    expect(await getStudentIdForUser(conn.db, userId)).toBe(studentId)
    expect(await getStudentIdForUser(conn.db, randomUUID())).toBeNull()
  })

  it('บันทึกวันซ้ำ: แก้แถวเดิม ไม่สร้างแถวใหม่', async () => {
    expect(await getLog(conn.db, studentId, day)).toBeNull()
    await upsertLog(conn.db, studentId, day, {
      did: 'รอบแรก',
      learned: null,
      problem: null,
      hours: 4
    })
    const second = await upsertLog(conn.db, studentId, day, {
      did: 'รอบสอง',
      learned: 'Drizzle',
      problem: null,
      hours: 7.5
    })
    expect(second).toMatchObject({ workDate: day, did: 'รอบสอง', learned: 'Drizzle', hours: 7.5 })
    const rows = await conn.db.select().from(logEntries).where(eq(logEntries.studentId, studentId))
    expect(rows).toHaveLength(1)
    expect(await getLog(conn.db, studentId, day)).toMatchObject({ did: 'รอบสอง' })
  })

  it('ฐานข้อมูลไม่รับชั่วโมงเกิน 24 แม้ข้าม Zod มา', async () => {
    await expect(
      upsertLog(conn.db, studentId, '2026-12-02', {
        did: 'x',
        learned: null,
        problem: null,
        hours: 25
      })
    ).rejects.toThrow()
  })
})
