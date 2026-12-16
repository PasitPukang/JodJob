// integration test ของ ADV-2 กับ PostgreSQL จริง: รัน `npm run test:integration` (ต้องตั้ง DATABASE_URL)
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createDb } from '../../server/db'
import { cohorts, logEntries, students, users } from '../../server/db/schema'
import {
  addComment,
  getAdvisedLogId,
  isAdvisedStudent,
  openThread,
  unreadLogDates,
  unreadStudentIds
} from '../../server/services/comments'

const databaseUrl = process.env.DATABASE_URL

describe.skipIf(!databaseUrl)('ADV-2 คอมเมนต์ในบันทึกกับฐานข้อมูลจริง', () => {
  let conn: ReturnType<typeof createDb>
  let advisorUser: string
  let otherAdvisorUser: string
  let studentUser: string
  let studentId: string
  let logId: string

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

  beforeAll(async () => {
    conn = createDb(databaseUrl!, { max: 2, onnotice: () => {} })
    advisorUser = await createUser('advisor', 'อาจารย์ทดสอบ')
    otherAdvisorUser = await createUser('advisor', 'อาจารย์อื่น')
    studentUser = await createUser('student', 'นักศึกษาทดสอบ')
    const [cohort] = await conn.db
      .insert(cohorts)
      .values({ name: `it-${randomUUID()}`, startDate: '2026-12-14', endDate: '2027-03-01' })
      .returning()
    const [student] = await conn.db
      .insert(students)
      .values({
        userId: studentUser,
        studentCode: `it${randomUUID().slice(0, 12)}`,
        cohortId: cohort!.id,
        advisorId: advisorUser
      })
      .returning()
    studentId = student!.id
    // บันทึกที่ถูกล็อกแล้ว คอมเมนต์ต้องยังทำได้
    const [log] = await conn.db
      .insert(logEntries)
      .values({ studentId, workDate: '2026-12-14', hours: 8, did: 'ทดสอบ', lockedAt: new Date() })
      .returning()
    logId = log!.id
  })

  afterAll(async () => {
    await conn?.client.end()
  })

  it('อาจารย์ที่ไม่ได้ดูแล หรือวันที่ไม่มีบันทึก ได้ null', async () => {
    expect(await getAdvisedLogId(conn.db, advisorUser, studentId, '2026-12-14')).toBe(logId)
    expect(await getAdvisedLogId(conn.db, otherAdvisorUser, studentId, '2026-12-14')).toBeNull()
    expect(await getAdvisedLogId(conn.db, advisorUser, studentId, '2026-12-15')).toBeNull()
  })

  it('อาจารย์คอมเมนต์ นักศึกษาเห็นจุดแจ้งเตือน เปิดแล้วหาย', async () => {
    const c = await addComment(conn.db, logId, advisorUser, 'เพิ่มรายละเอียดหน่อย')
    expect(c).toMatchObject({ mine: true, isNew: false, authorRole: 'advisor' })
    // คอมเมนต์ของตัวเองไม่ทำให้ตัวเองมีจุดแจ้งเตือน
    expect(await unreadLogDates(conn.db, advisorUser, studentId)).toEqual([])
    expect(await unreadLogDates(conn.db, studentUser, studentId)).toEqual(['2026-12-14'])

    const thread = await openThread(conn.db, logId, studentUser)
    expect(thread).toHaveLength(1)
    expect(thread[0]).toMatchObject({ body: 'เพิ่มรายละเอียดหน่อย', mine: false, isNew: true })
    expect(await unreadLogDates(conn.db, studentUser, studentId)).toEqual([])
    expect((await openThread(conn.db, logId, studentUser))[0]!.isNew).toBe(false)
  })

  it('นักศึกษาตอบ อาจารย์เห็นจุดแจ้งเตือนที่หน้ารวม', async () => {
    expect(await unreadStudentIds(conn.db, advisorUser)).toEqual([])
    await addComment(conn.db, logId, studentUser, 'เพิ่มแล้วครับ')
    expect(await unreadStudentIds(conn.db, advisorUser)).toEqual([studentId])
    expect(await unreadStudentIds(conn.db, otherAdvisorUser)).toEqual([])
    expect(await unreadLogDates(conn.db, advisorUser, studentId)).toEqual(['2026-12-14'])

    const thread = await openThread(conn.db, logId, advisorUser)
    expect(thread.map((t) => [t.mine, t.isNew])).toEqual([
      [true, false],
      [false, true]
    ])
    expect(await unreadStudentIds(conn.db, advisorUser)).toEqual([])
  })

  it('อาจารย์อีกคนขอข้อมูลนักศึกษาที่ไม่ได้ดูแลไม่ได้', async () => {
    await addComment(conn.db, logId, studentUser, 'ถามเพิ่มครับ')
    expect(await isAdvisedStudent(conn.db, advisorUser, studentId)).toBe(true)
    expect(await isAdvisedStudent(conn.db, otherAdvisorUser, studentId)).toBe(false)
    expect(await isAdvisedStudent(conn.db, advisorUser, randomUUID())).toBe(false)
    expect(await unreadStudentIds(conn.db, otherAdvisorUser)).toEqual([])
    expect(await getAdvisedLogId(conn.db, otherAdvisorUser, studentId, '2026-12-14')).toBeNull()
  })

  it('การนับคอมเมนต์ใหม่อ่านอย่างเดียว ไม่ทำให้จุดแจ้งเตือนหาย', async () => {
    expect(await unreadStudentIds(conn.db, advisorUser)).toEqual([studentId])
    expect(await unreadLogDates(conn.db, advisorUser, studentId)).toEqual(['2026-12-14'])
    expect(await unreadStudentIds(conn.db, advisorUser)).toEqual([studentId])
  })

  it('คอมเมนต์ใหม่หลังเปิดเธรดยังนับเป็นใหม่', async () => {
    await openThread(conn.db, logId, studentUser)
    await addComment(conn.db, logId, advisorUser, 'อีกเรื่อง')
    expect(await unreadLogDates(conn.db, studentUser, studentId)).toEqual(['2026-12-14'])
  })
})
