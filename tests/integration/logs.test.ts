// integration test ของ LOG-1 กับ PostgreSQL จริง: รัน `npm run test:integration` (ต้องตั้ง DATABASE_URL)
import { randomUUID } from 'node:crypto'
import { mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { and, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createDb } from '../../server/db'
import { cohorts, logEntries, students, users } from '../../server/db/schema'
import { findAttachment, readAttachment, saveAttachment } from '../../server/services/attachments'
import { canAccessStudent } from '../../server/services/auth'
import { getSummary } from '../../server/services/summary'
import {
  getLog,
  getLogId,
  getStudentIdForUser,
  searchTags,
  upsertLog
} from '../../server/services/logs'
import type { AuthUser } from '../../shared/schemas/auth'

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
      hours: 4,
      tags: []
    })
    const second = await upsertLog(conn.db, studentId, day, {
      did: 'รอบสอง',
      learned: 'Drizzle',
      problem: null,
      hours: 7.5,
      tags: []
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
        hours: 25,
        tags: []
      })
    ).rejects.toThrow()
  })

  it('แท็ก (LOG-2): สร้างแท็กใหม่ ใช้แท็กเดิมซ้ำ และส่งชุดใหม่แทนที่ชุดเดิม', async () => {
    const tag = `it-${randomUUID().slice(0, 8)}`
    const base = { did: 'แท็ก', learned: null, problem: null, hours: 8 }
    const first = await upsertLog(conn.db, studentId, '2026-12-03', {
      ...base,
      tags: [`${tag}-vue`, `${tag}-sql`]
    })
    expect(first).toMatchObject({ tags: [`${tag}-sql`, `${tag}-vue`] })
    const second = await upsertLog(conn.db, studentId, '2026-12-03', {
      ...base,
      tags: [`${tag}-vue`]
    })
    expect(second).toMatchObject({ tags: [`${tag}-vue`] })
    // -sql ไม่มีบันทึกใช้แล้ว จึงไม่แนะนำ
    expect(await searchTags(conn.db, tag.toUpperCase())).toEqual([`${tag}-vue`])
    expect(await searchTags(conn.db, `${tag}%`)).toEqual([])
  })

  it('ไฟล์แนบ (LOG-2): เก็บด้วยชื่อ uuid อ่านกลับได้ และเช็กสิทธิ์ตามเจ้าของบันทึก', async () => {
    const root = await mkdtemp(join(tmpdir(), 'jodjob-uploads-'))
    try {
      const logId = (await getLogId(conn.db, studentId, day))!.id
      const pdf = new TextEncoder().encode('%PDF-1.7\n')
      const saved = await saveAttachment(conn.db, root, logId, pdf, {
        mime: 'application/pdf',
        ext: 'pdf'
      })
      if (saved.kind !== 'ok') throw new Error('save failed')
      expect(saved.attachment).toMatchObject({ mime: 'application/pdf', sizeBytes: pdf.length })
      expect((await getLog(conn.db, studentId, day))?.attachments).toHaveLength(1)

      const row = (await findAttachment(conn.db, saved.attachment.id))!
      expect(row.filePath).toMatch(/^[0-9a-f-]{36}\.pdf$/)
      expect(await readdir(root)).toEqual([row.filePath])
      expect(await readAttachment(root, row.filePath)).toEqual(Buffer.from(pdf))

      const owner: AuthUser = {
        id: userId,
        email: '',
        name: '',
        role: 'student',
        mustChangePassword: false
      }
      expect(await canAccessStudent(conn.db, owner, row.studentId)).toBe(true)
      expect(await canAccessStudent(conn.db, { ...owner, id: randomUUID() }, row.studentId)).toBe(
        false
      )
      expect(await findAttachment(conn.db, randomUUID())).toBeNull()
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  it('สรุปปฏิทิน (LOG-3): ชั่วโมงสะสมเท่ากับ SUM ในฐานข้อมูล และวันขาดไม่รวมวันที่เขียนแล้ว', async () => {
    const summary = (await getSummary(conn.db, studentId, '2026-12-04'))!
    const rows = await conn.db.select().from(logEntries).where(eq(logEntries.studentId, studentId))
    expect(summary.totalHours).toBe(rows.reduce((a, r) => a + r.hours, 0))
    // รุ่นเริ่ม 2026-11-01 (อาทิตย์) ถึง 2026-12-04 (ศุกร์) = 25 วันทำงาน
    expect(summary.workdays).toBe(25)
    expect(summary.missing).not.toContain(day)
    expect(summary.missing).not.toContain('2026-12-03')
    expect(summary.missing).toContain('2026-12-02')
    expect(summary.missing).toHaveLength(25 - 2)
    expect(await getSummary(conn.db, randomUUID(), '2026-12-04')).toBeNull()
  })

  it('ล็อกบันทึก (LOG-4): แถวที่ locked_at ไม่ว่าง upsert ไม่แก้ และคืน locked', async () => {
    const date = '2026-12-07'
    const base = { did: 'ก่อนล็อก', learned: null, problem: null, hours: 8, tags: [] }
    await upsertLog(conn.db, studentId, date, base)
    await conn.db
      .update(logEntries)
      .set({ lockedAt: new Date() })
      .where(and(eq(logEntries.studentId, studentId), eq(logEntries.workDate, date)))
    expect(await upsertLog(conn.db, studentId, date, { ...base, did: 'แก้หลังล็อก' })).toBe('locked')
    expect(await getLog(conn.db, studentId, date)).toMatchObject({ did: 'ก่อนล็อก', locked: true })
  })
})
