// integration test ของ ADM-2 กับ PostgreSQL จริง: รัน `npm run test:integration` (ต้องตั้ง DATABASE_URL)
import { randomUUID } from 'node:crypto'
import { and, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createDb } from '../../server/db'
import { auditLogs, students, users } from '../../server/db/schema'
import {
  assignAdvisor,
  createCohort,
  listCohortStudents,
  updateCohort
} from '../../server/services/cohorts'

const databaseUrl = process.env.DATABASE_URL

describe.skipIf(!databaseUrl)('ADM-2 รุ่นและจับคู่อาจารย์กับฐานข้อมูลจริง', () => {
  let conn: ReturnType<typeof createDb>
  const tag = randomUUID().slice(0, 8)
  const ids = {} as Record<'admin' | 'advisorA' | 'advisorB' | 'inactive' | 'notAdvisor', string>
  let cohortId: string
  let studentIds: string[]

  const makeUser = async (
    key: keyof typeof ids,
    role: 'admin' | 'advisor' | 'student',
    isActive = true
  ) => {
    const [u] = await conn.db
      .insert(users)
      .values({
        email: `it-${tag}-${key}@jodjob.test`,
        name: `ทดสอบ ${key}`,
        role,
        isActive,
        passwordHash: 'not-used',
        mustChangePassword: false
      })
      .returning({ id: users.id })
    ids[key] = u!.id
    return u!.id
  }
  const auditOf = (action: string, targetId: string) =>
    conn.db
      .select()
      .from(auditLogs)
      .where(and(eq(auditLogs.action, action), eq(auditLogs.targetId, targetId)))

  beforeAll(async () => {
    conn = createDb(databaseUrl!, { max: 2, onnotice: () => {} })
    await makeUser('admin', 'admin')
    await makeUser('advisorA', 'advisor')
    await makeUser('advisorB', 'advisor')
    await makeUser('inactive', 'advisor', false)
    await makeUser('notAdvisor', 'student')

    const created = await createCohort(
      conn.db,
      { name: `it-${tag}`, startDate: '2026-11-01', endDate: '2027-02-28' },
      ids.admin,
      '127.0.0.1'
    )
    if (created.kind !== 'ok') throw new Error('สร้างรุ่นสำหรับ test ไม่สำเร็จ')
    cohortId = created.cohort.id

    studentIds = []
    for (const n of [1, 2, 3]) {
      const [u] = await conn.db
        .insert(users)
        .values({
          email: `it-${tag}-s${n}@jodjob.test`,
          name: `นักศึกษา ${n}`,
          role: 'student',
          passwordHash: 'not-used'
        })
        .returning({ id: users.id })
      const [s] = await conn.db
        .insert(students)
        .values({ userId: u!.id, studentCode: `T${tag}${n}`, cohortId })
        .returning({ id: students.id })
      studentIds.push(s!.id)
    }
  })

  afterAll(async () => {
    await conn?.client.end()
  })

  it('สร้างรุ่นแล้วมี audit cohort_created และชื่อซ้ำถูกปฏิเสธ', async () => {
    const [audit] = await auditOf('cohort_created', cohortId)
    expect(audit).toMatchObject({
      actorId: ids.admin,
      targetType: 'cohort',
      detail: { name: `it-${tag}`, startDate: '2026-11-01', endDate: '2027-02-28' }
    })
    const dup = await createCohort(
      conn.db,
      { name: `it-${tag}`, startDate: '2026-11-01', endDate: '2027-02-28' },
      ids.admin,
      null
    )
    expect(dup).toEqual({ kind: 'duplicate' })
  })

  it('แก้รุ่น: audit เก็บค่าก่อน/หลัง ชื่อซ้ำกับรุ่นอื่นหรือไม่พบรุ่นไม่เขียนอะไร', async () => {
    const r = await updateCohort(
      conn.db,
      cohortId,
      { name: `it-${tag}`, startDate: '2026-11-01', endDate: '2027-03-15' },
      ids.admin,
      null
    )
    expect(r.kind).toBe('ok')
    const [audit] = await auditOf('cohort_updated', cohortId)
    expect(audit?.detail).toMatchObject({
      before: { endDate: '2027-02-28' },
      after: { endDate: '2027-03-15' }
    })

    const other = await createCohort(
      conn.db,
      { name: `it-${tag}-other`, startDate: '2026-11-01', endDate: '2027-02-28' },
      ids.admin,
      null
    )
    expect(
      await updateCohort(
        conn.db,
        cohortId,
        { name: `it-${tag}-other`, startDate: '2026-11-01', endDate: '2027-03-15' },
        ids.admin,
        null
      )
    ).toEqual({ kind: 'duplicate' })
    expect(other.kind).toBe('ok')
    expect(
      await updateCohort(
        conn.db,
        randomUUID(),
        { name: 'x', startDate: '2026-11-01', endDate: '2026-11-02' },
        ids.admin,
        null
      )
    ).toEqual({ kind: 'not_found' })
  })

  it('จับคู่หลายคน: บันทึก advisor และ audit จาก→ไป ต่อนักศึกษา', async () => {
    const r = await assignAdvisor(
      conn.db,
      { studentIds: [studentIds[0]!, studentIds[1]!], advisorId: ids.advisorA },
      ids.admin,
      '127.0.0.1'
    )
    expect(r).toEqual({ kind: 'ok', changed: 2, unchanged: 0 })
    const roster = await listCohortStudents(conn.db, cohortId)
    expect(roster.find((s) => s.id === studentIds[0])?.advisorId).toBe(ids.advisorA)
    expect(roster.find((s) => s.id === studentIds[2])?.advisorId).toBeNull()

    const [audit] = await auditOf('advisor_changed', studentIds[0]!)
    expect(audit).toMatchObject({
      actorId: ids.admin,
      targetType: 'student',
      detail: { fromAdvisorId: null, toAdvisorId: ids.advisorA }
    })
  })

  it('เปลี่ยนอาจารย์: audit บอกอาจารย์เดิมกับใหม่ และคนที่มีอาจารย์นี้อยู่แล้วถูกข้ามไม่มี audit', async () => {
    const r = await assignAdvisor(
      conn.db,
      { studentIds: [studentIds[0]!, studentIds[2]!], advisorId: ids.advisorB },
      ids.admin,
      null
    )
    expect(r).toEqual({ kind: 'ok', changed: 2, unchanged: 0 })
    const audits = await auditOf('advisor_changed', studentIds[0]!)
    expect(audits.map((a) => a.detail)).toContainEqual(
      expect.objectContaining({ fromAdvisorId: ids.advisorA, toAdvisorId: ids.advisorB })
    )

    const again = await assignAdvisor(
      conn.db,
      { studentIds: [studentIds[0]!], advisorId: ids.advisorB },
      ids.admin,
      null
    )
    expect(again).toEqual({ kind: 'ok', changed: 0, unchanged: 1 })
    expect(await auditOf('advisor_changed', studentIds[0]!)).toHaveLength(2)
  })

  it('อาจารย์ที่ปิดใช้งาน ไม่ใช่ role advisor หรือไม่มีจริง ถูกปฏิเสธและไม่เปลี่ยนอะไร', async () => {
    for (const advisorId of [ids.inactive, ids.notAdvisor, ids.admin, randomUUID()]) {
      const r = await assignAdvisor(
        conn.db,
        { studentIds: [studentIds[1]!], advisorId },
        ids.admin,
        null
      )
      expect(r).toEqual({ kind: 'advisor_invalid' })
    }
    const [s] = await conn.db.select().from(students).where(eq(students.id, studentIds[1]!))
    expect(s?.advisorId).toBe(ids.advisorA)
  })

  it('มีนักศึกษาที่ไม่พบแม้คนเดียว ย้อนทั้งหมด (ไม่เปลี่ยน advisor ไม่มี audit)', async () => {
    const r = await assignAdvisor(
      conn.db,
      { studentIds: [studentIds[1]!, randomUUID()], advisorId: ids.advisorB },
      ids.admin,
      null
    )
    expect(r).toEqual({ kind: 'students_not_found' })
    const [s] = await conn.db.select().from(students).where(eq(students.id, studentIds[1]!))
    expect(s?.advisorId).toBe(ids.advisorA)
    expect(await auditOf('advisor_changed', studentIds[1]!)).toHaveLength(1)
  })
})
