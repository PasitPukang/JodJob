// integration test ของ SLOT-1 กับ PostgreSQL จริง: รัน `npm run test:integration` (ต้องตั้ง DATABASE_URL)
import { randomUUID } from 'node:crypto'
import { and, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createDb } from '../../server/db'
import { auditLogs, cohorts, presentationSlots, students, users } from '../../server/db/schema'
import { bookSlot, createSlot, listStudentSlots } from '../../server/services/slots'

const databaseUrl = process.env.DATABASE_URL

describe.skipIf(!databaseUrl)('SLOT-1 จองรอบพรีเซ็นกับฐานข้อมูลจริง', () => {
  let conn: ReturnType<typeof createDb>
  const tag = randomUUID().slice(0, 8)
  let advisorId: string
  let otherAdvisorId: string
  let cohortId: string
  const stu: { id: string; userId: string }[] = []

  const makeUser = async (key: string, role: 'advisor' | 'student') => {
    const [u] = await conn.db
      .insert(users)
      .values({
        email: `it-${tag}-${key}@jodjob.test`,
        name: `ทดสอบ ${key}`,
        role,
        passwordHash: 'not-used',
        mustChangePassword: false
      })
      .returning({ id: users.id })
    return u!.id
  }
  const future = (day: number) => new Date(Date.now() + day * 86_400_000).toISOString()
  const newSlot = async (day: number, owner = advisorId) => {
    const [s] = await conn.db
      .insert(presentationSlots)
      .values({ cohortId, advisorId: owner, startsAt: new Date(future(day)) })
      .returning({ id: presentationSlots.id })
    return s!.id
  }

  beforeAll(async () => {
    conn = createDb(databaseUrl!, { max: 4, onnotice: () => {} })
    advisorId = await makeUser('advisor', 'advisor')
    otherAdvisorId = await makeUser('advisor2', 'advisor')
    const [cohort] = await conn.db
      .insert(cohorts)
      .values({ name: `it-${tag}`, startDate: '2026-11-01', endDate: '2027-02-28' })
      .returning()
    cohortId = cohort!.id
    for (const key of ['s1', 's2']) {
      const userId = await makeUser(key, 'student')
      const [s] = await conn.db
        .insert(students)
        .values({ userId, studentCode: `${tag}${key}`, cohortId, advisorId })
        .returning({ id: students.id })
      stu.push({ id: s!.id, userId })
    }
  })

  afterAll(async () => {
    await conn?.client.end()
  })

  it('สร้างรอบ: อดีต/รุ่นที่ไม่มีนักศึกษา/เวลาซ้ำ ถูกปฏิเสธ และลง audit', async () => {
    const at = future(30)
    const ok = await createSlot(conn.db, advisorId, { cohortId, startsAt: at }, null)
    expect(ok.kind).toBe('ok')
    expect((await createSlot(conn.db, advisorId, { cohortId, startsAt: at }, null)).kind).toBe(
      'duplicate'
    )
    expect(
      (await createSlot(conn.db, advisorId, { cohortId, startsAt: future(-1) }, null)).kind
    ).toBe('past')
    expect(
      (await createSlot(conn.db, advisorId, { cohortId: randomUUID(), startsAt: future(31) }, null))
        .kind
    ).toBe('bad_cohort')
    if (ok.kind !== 'ok') return
    const audit = await conn.db
      .select()
      .from(auditLogs)
      .where(and(eq(auditLogs.action, 'slot_created'), eq(auditLogs.targetId, ok.slot.id)))
    expect(audit).toHaveLength(1)
  })

  it('นักศึกษา 2 คนกดจองรอบเดียวกันพร้อมกัน: สำเร็จคนเดียว อีกคนได้ taken', async () => {
    const slotId = await newSlot(40)
    const results = await Promise.all(
      stu.map((s) => bookSlot(conn.db, s.id, s.userId, slotId, null))
    )
    expect(results.map((r) => r.kind).sort()).toEqual(['ok', 'taken'])
    const [row] = await conn.db
      .select()
      .from(presentationSlots)
      .where(eq(presentationSlots.id, slotId))
    const winner = stu[results.findIndex((r) => r.kind === 'ok')]!
    expect(row!.studentId).toBe(winner.id)
    const audit = await conn.db
      .select()
      .from(auditLogs)
      .where(and(eq(auditLogs.action, 'slot_booked'), eq(auditLogs.targetId, slotId)))
    expect(audit).toHaveLength(1)
  })

  it('จองได้คนละ 1 รอบ และไม่เห็น/จองรอบของอาจารย์อื่นไม่ได้', async () => {
    const winnerIdx = (await listStudentSlots(conn.db, stu[0]!.id)).mine ? 0 : 1
    const me = stu[winnerIdx]!
    const second = await newSlot(41)
    expect((await bookSlot(conn.db, me.id, me.userId, second, null)).kind).toBe('already_booked')

    const loser = stu[1 - winnerIdx]!
    const foreign = await newSlot(42, otherAdvisorId)
    expect((await bookSlot(conn.db, loser.id, loser.userId, foreign, null)).kind).toBe('not_found')
    const { mine, available } = await listStudentSlots(conn.db, loser.id)
    expect(mine).toBeNull()
    expect(available.map((s) => s.id)).toContain(second)
    expect(available.map((s) => s.id)).not.toContain(foreign)
  })
})
